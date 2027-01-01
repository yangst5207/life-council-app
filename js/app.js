// 人生选择智囊团 — 主应用：状态、路由、视图、事件委托与 AI 对话。
import {
  DEFAULT_ROSTER,
  DIMENSIONS,
  CATEGORIES,
  detectCategory,
  getQuestions,
  buildReport,
  createInitialMessage,
  makeDecision,
  exportDecisionMarkdown,
  deriveTitle,
  sanitizeRoster,
} from './offline-engine.js';
import {
  AI_PRESETS,
  AiError,
  normalizeEndpoint,
  buildSystemPrompt,
  testConnection,
  streamChat,
} from './ai.js';
import {
  listDecisions,
  saveDecision,
  deleteDecision,
  clearDecisions,
  getSettings,
  saveSettings,
  getCustomRoster,
  saveCustomRoster,
  clearCustomRoster,
  exportBackup,
  importBackup,
  clearAll,
} from './db.js';
import { renderMarkdown, escapeHtml } from './markdown.js';
import { toast, openConfirm, downloadText, copyText, navigate, formatDate } from './ui.js';

const APP_VERSION = '1.0.0';
const DIM_ORDER = ['resources', 'path', 'options', 'cost'];
const STAGE_ICON = { pause: '!', validate: '?', small_step: '✓' };

const EXAMPLES = [
  {
    category: 'career',
    tag: '职业选择',
    title: '要不要辞职转行？',
    description:
      '我在某行业干了 8 年，收入还算稳定，但越来越看不到前景。想转行，又怕过去的经验白费，收入还要降一大截，到底应不应该转？',
  },
  {
    category: 'venture',
    tag: '创业合伙',
    title: '朋友邀我辞职合伙开店',
    description:
      '朋友邀我辞职合伙开店，需要投入我一半的可支配积蓄。他负责日常运营，我负责出资和部分管理，但我们还没写清分工、决策权和退出机制。这个机会值得去吗？',
  },
  {
    category: 'spend',
    tag: '大额支出',
    title: '要不要换一辆三十万的车？',
    description:
      '我很想换一辆 30 万左右的车。手里存款够付首付，但需要分期，家里还有房贷，买了会让应急储备明显变少。我该不该现在买？',
  },
];

const NAV_ITEMS = [
  { key: 'home', href: '#/home', label: '首页', iconName: 'home' },
  { key: 'new', href: '#/decision/new', label: '新建', iconName: 'plus' },
  { key: 'advisers', href: '#/advisers', label: '智囊团', iconName: 'council' },
  { key: 'settings', href: '#/settings', label: '设置', iconName: 'settings' },
];

const state = {
  ready: false,
  loadError: null,
  decisions: [],
  settings: { endpoint: '', model: '', apiKey: '' },
  customRoster: null,
  defaultRoster: sanitizeRoster(null),
  route: { name: 'home' },
  wizard: null,
  decisionTab: 'offline',
  decisionViewId: null,
  chatStreaming: false,
  chatDecisionId: null,
  chatContent: '',
  chatError: null,
  chatController: null,
  chatDraft: '',
  rosterModal: null,
  installPrompt: null,
};

const safeClone = (value) => {
  try {
    if (typeof structuredClone === 'function') return structuredClone(value);
  } catch {
    // fall through
  }
  return JSON.parse(JSON.stringify(value));
};

function icon(name, extraClass = '') {
  const paths = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    council: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 20a5 5 0 0 1 10 0M11 20a5 5 0 0 1 10 0"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M5 21h14"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    play: '<path d="m8 5 11 7-11 7V5Z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    sparkles: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/>',
    alert: '<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5M12 17v.5"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 8.5A7 7 0 0 1 19 10M17.9 15.5A7 7 0 0 1 5 14"/>',
    shield: '<path d="M12 3 4.5 6v6c0 4.5 3.2 7.5 7.5 9 4.3-1.5 7.5-4.5 7.5-9V6L12 3Z"/><path d="m9 12 2 2 4-4"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2 2M14 9l2 2"/>',
    install: '<path d="M12 3v11M8 10l4 4 4-4"/><path d="M4 17v3h16v-3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    edit: '<path d="M4 20h4L20 8l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
  };
  const content = paths[name] || '';
  return `<svg class="icon ${extraClass}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${content}</svg>`;
}

function safeAccent(value, fallback = '#e6bb72') {
  return /^#[0-9a-fA-F]{3,8}$/.test(String(value || '')) ? value : fallback;
}

function catInfo(id) {
  return CATEGORIES.find((c) => c.id === id) || CATEGORIES.find((c) => c.id === 'generic');
}

function aiConfigured() {
  return Boolean(String(state.settings.apiKey || '').trim());
}

function brandMark(compact = false) {
  return `<a class="brand" href="#/home" aria-label="人生选择智囊团 首页"><span class="brand-mark" aria-hidden="true"><img src="icons/icon-192.png" alt=""></span><span class="brand-text"><strong>人生选择智囊团</strong>${compact ? '' : '<small>4 人智囊团 · 想清楚再决定</small>'}</span></a>`;
}

function parseRoute(hash = typeof location !== 'undefined' ? location.hash : '') {
  const raw = String(hash || '').replace(/^#/, '');
  const parts = raw.split('/').filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  if (!parts.length || parts[0] === 'home') return { name: 'home' };
  if (parts[0] === 'advisers') return parts[1] === 'edit' ? { name: 'advisers-edit' } : { name: 'advisers' };
  if (parts[0] === 'settings') return { name: 'settings' };
  if (parts[0] === 'decision') {
    if (parts[1] === 'new') return { name: 'new' };
    if (parts[1] === 'edit' && parts[2]) return { name: 'edit', id: parts[2] };
    if (parts[1]) return { name: 'decision', id: parts[1] };
  }
  return { name: 'home' };
}

function scrollTop() {
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

function shell(content, activeKey, pageTitle = '') {
  const aiReady = aiConfigured();
  const nav = (className) =>
    NAV_ITEMS.map((item) => {
      const active = activeKey === item.key;
      return `<a class="${className} ${active ? 'is-active' : ''}" href="${item.href}" ${active ? 'aria-current="page"' : ''} data-nav="${item.key}">${icon(item.iconName, 'nav-icon')}<span>${item.label}</span></a>`;
    }).join('');
  return `<div class="app-shell">
  <aside class="sidebar" aria-label="侧边栏">
    ${brandMark()}
    <nav class="side-nav" aria-label="主导航">${nav('side-nav__item')}</nav>
    <div class="side-foot">
      <span class="status-pill ${aiReady ? 'status-pill--ai' : ''}">${icon(aiReady ? 'sparkles' : 'shield')} ${aiReady ? 'AI 推演已就绪' : '离线也能用'}</span>
      <p>选择想清楚，<br>决定留给自己。</p>
      <span class="version-tag">v${APP_VERSION}</span>
    </div>
  </aside>
  <div class="app-body">
    <header class="mobile-top">
      ${brandMark()}
      <span class="status-pill ${aiReady ? 'status-pill--ai' : ''}">${aiReady ? 'AI 就绪' : '离线可用'}</span>
    </header>
    <main id="main" class="page" tabindex="-1">${content}</main>
    <nav class="bottom-nav" aria-label="底部导航">${nav('bottom-nav__item')}</nav>
  </div>
</div>`;
}

// ---------------------------------------------------------------------------
// 首页 / 智囊团 / 设置视图
// ---------------------------------------------------------------------------

function renderHome() {
  const decisions = state.decisions;
  const examplesHtml = EXAMPLES.map(
    (ex, index) => `<button type="button" class="example-card" data-action="use-example" data-example="${index}">
      <span class="example-tag">${escapeHtml(ex.tag)}</span>
      <h3>${escapeHtml(ex.title)}</h3>
      <p>${escapeHtml(ex.description)}</p>
      <span class="example-cta">用这个例子开始 ${icon('arrowRight')}</span>
    </button>`,
  ).join('');

  const recentHtml = decisions.length
    ? `<div class="decision-list">${decisions
        .map((d) => {
          const cat = catInfo(d.category);
          const hasAi = Array.isArray(d.messages) && d.messages.length > 0;
          return `<article class="decision-card">
            <a class="decision-card__link" href="#/decision/${encodeURIComponent(d.id)}">
              <span class="decision-card__emoji" aria-hidden="true">${cat.emoji}</span>
              <span class="decision-card__body">
                <span class="decision-card__title">${escapeHtml(d.title || deriveTitle(d.description))}</span>
                <span class="decision-card__meta">${escapeHtml(cat.label)} · ${escapeHtml(formatDate(d.updatedAt))}</span>
              </span>
              <span class="decision-card__right">
                <span class="badge ${hasAi ? 'badge--ai' : 'badge--offline'}">${hasAi ? `${icon('sparkles')} 已有 AI 推演` : '仅离线整理'}</span>
                ${icon('arrowRight', 'decision-card__arrow')}
              </span>
            </a>
          </article>`;
        })
        .join('')}</div>`
    : `<div class="empty-card">
        <div class="empty-icon" aria-hidden="true">${icon('council')}</div>
        <h3>还没有决策记录</h3>
        <p>无论是一次转行、一笔大钱，还是一个拖了很久的选择，都可以从写下它开始。</p>
        <a class="btn btn--primary" href="#/decision/new">${icon('plus')} 新建第一个决策</a>
      </div>`;

  return `<section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">PRIVATE DECISION COUNCIL · 离线可用</p>
        <h1>把重大选择，<br><span class="gradient-text">想得再周全一点。</span></h1>
        <p class="hero-lead">曹操看资源，诸葛亮看路径，马斯克看其他可能，巴菲特看长期代价。四个互补的视角，帮你把纠结摊开，再走下一步。</p>
        <div class="hero-actions">
          <a class="btn btn--primary btn--lg" href="#/decision/new">${icon('plus')} 新建决策</a>
          <a class="btn btn--ghost btn--lg" href="#/advisers">先认识四位顾问 ${icon('arrowRight')}</a>
        </div>
        <div class="hero-trust">
          <span>${icon('shield')} 默认完全离线</span>
          <span>${icon('lock')} 记录只存本机</span>
          <span>${icon('sparkles')} AI 推演可选</span>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true">
        <div class="orbit-ring orbit-ring--one"></div>
        <div class="orbit-ring orbit-ring--two"></div>
        <div class="hero-mark"><img src="icons/icon-512.png" alt=""><small>想清楚<br>再决定</small></div>
        <div class="orbit-card orbit-card--a" style="--accent:#e07b5a"><b>曹操</b><span>资源与权责</span></div>
        <div class="orbit-card orbit-card--b" style="--accent:#5ea9ff"><b>诸葛亮</b><span>路径与条件</span></div>
        <div class="orbit-card orbit-card--c" style="--accent:#3dd6c6"><b>马斯克</b><span>选项与验证</span></div>
        <div class="orbit-card orbit-card--d" style="--accent:#e6bb72"><b>巴菲特</b><span>长期代价</span></div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <div><p class="eyebrow">不知道从哪开始？</p><h2>试试三个真实困境</h2></div>
        <span class="section-note">点一下就能带入，也可以全部改成你自己的情况</span>
      </div>
      <div class="example-grid">${examplesHtml}</div>
    </section>

    <section class="section">
      <div class="section-head">
        <div><p class="eyebrow">你的记录</p><h2>最近的决策</h2></div>
        ${decisions.length ? `<span class="section-note">共 ${decisions.length} 条 · 全部保存在本机</span>` : ''}
      </div>
      ${recentHtml}
    </section>

    <footer class="page-footer">
      <p>${icon('info')} 智囊团是帮你整理思路的工具，理解与判断由你决定；重要健康、法律、投资问题请咨询相应专业人士。</p>
    </footer>`;
}

function renderAdvisers() {
  const roster = state.defaultRoster;
  const cards = roster
    .map((slot) => {
      const accent = safeAccent(slot.accent, '#e6bb72');
      const notes = String(slot.notes || '').trim();
      return `<article class="adviser-card" style="--accent:${accent}">
        <div class="adviser-card__top">
          <span class="adviser-glyph" aria-hidden="true">${escapeHtml(slot.glyph || Array.from(slot.name)[0] || '?')}</span>
          <div class="adviser-card__heading">
            <p class="adviser-dim">${escapeHtml(DIMENSIONS[slot.dimension] || slot.title)}</p>
            <h2>${escapeHtml(slot.name)}</h2>
            <p class="adviser-title">${escapeHtml(slot.title)}</p>
          </div>
          ${slot.isCustom ? '<span class="badge badge--ai">已自定义</span>' : ''}
        </div>
        <blockquote class="adviser-question">“${escapeHtml(slot.coreQuestion || '')}”</blockquote>
        <div class="adviser-block">
          <h3>${icon('info')} 他会看什么</h3>
          ${notes ? `<p>${escapeHtml(notes)}</p>` : '<p class="placeholder-note">未提供方法资料，仅占位，不会编造其观点。</p>'}
        </div>
        <div class="adviser-block">
          <h3>${icon('users')} 会继续追问</h3>
          <ul class="adviser-prompts">${(slot.prompts || []).map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
        </div>
      </article>`;
    })
    .join('');

  return `<section class="page-head page-head--row">
      <div>
        <p class="eyebrow">THE COUNCIL</p>
        <h1>四人智囊团</h1>
        <p class="lead">四种互补的分工：先盘资源，再看路径，然后跳出选项，最后算清代价。他们不是来替你投票的，而是把不同的判断一起摆到桌面上。</p>
      </div>
      <div class="head-actions">
        <a class="btn btn--primary" href="#/advisers/edit">${icon('edit')} 编辑默认智囊团</a>
        <button type="button" class="btn btn--ghost" data-action="restore-default-roster">${icon('refresh')} 恢复默认</button>
      </div>
    </section>
    <div class="notice notice--info">${icon('info')} <span class="notice-copy">四人是基于公开思想设计的分析视角，不代表本人、授权或背书；不模仿口头禅、不编造名言。允许有不同意见，分歧反而能让选择更具体。</span></div>
    <div class="adviser-grid">${cards}</div>
    <section class="panel guide-panel">
      <h2>${icon('refresh')} 想换人，记住三件事</h2>
      <ol class="guide-list">
        <li><strong>重新查资料。</strong>先了解新人物关注什么、在什么条件下有效、什么时候会误判，也看失败和反例。</li>
        <li><strong>重新分工。</strong>换人不只是改名字，要给新的人物一个互补的席位；每种功能仍然由四席中的一席负责。</li>
        <li><strong>诚实说不知道。</strong>没有提供方法资料的新顾问会显示“占位”，AI 不得编造其观点、口吻或公开言论。</li>
      </ol>
    </section>`;
}

function renderRosterFields(roster) {
  return DIM_ORDER.map(
    (dim) => {
      const slot = roster.find((s) => s.dimension === dim) || DEFAULT_ROSTER.find((s) => s.dimension === dim);
      const def = DEFAULT_ROSTER.find((s) => s.dimension === dim);
      const accent = safeAccent(slot.accent, def.accent);
      return `<fieldset class="roster-row" style="--accent:${accent}">
        <legend><span class="roster-row__mark" aria-hidden="true">${escapeHtml(slot.glyph || Array.from(slot.name || def.name)[0] || '?')}</span><span><strong>${escapeHtml(DIMENSIONS[dim])}</strong><small>${escapeHtml(def.coreQuestion)}</small></span></legend>
        <div class="field-grid">
          <label class="field"><span>显示名称 *</span><input type="text" data-roster-field="name" data-dim="${dim}" value="${escapeHtml(slot.name)}" maxlength="24" required autocomplete="off"></label>
          <label class="field"><span>功能标题</span><input type="text" data-roster-field="title" data-dim="${dim}" value="${escapeHtml(slot.title)}" maxlength="24" autocomplete="off"></label>
        </div>
        <label class="field"><span>方法资料 / 他会重点关注什么</span><textarea data-roster-field="notes" data-dim="${dim}" rows="3" maxlength="600" placeholder="例如：核心判断规则、在什么条件下有效、常见盲点……留空会标记为占位，AI 不会编造。">${escapeHtml(slot.notes || '')}</textarea></label>
      </fieldset>`;
    },
  ).join('');
}

function renderAdvisersEdit() {
  return `<section class="wizard-wrap">
    <div class="wizard-top"><a class="back-link" href="#/advisers">${icon('arrowLeft')} 返回智囊团</a><span class="wizard-step-label">默认名单</span></div>
    <div class="page-head page-head--compact">
      <p class="eyebrow">CUSTOMIZE THE COUNCIL</p>
      <h1>编辑默认智囊团</h1>
      <p class="lead">改动会作为之后新建决策的默认名单；已经创建的决策保留它们当时的顾问名单快照。名称不能留空；如果换了人，请把方法资料改写清楚，或留空让系统标为占位。</p>
    </div>
    <form class="panel roster-form" data-form="roster" novalidate>
      ${renderRosterFields(state.defaultRoster)}
      <div class="form-actions">
        <span class="privacy-note">${icon('shield')} 不编造、不角色扮演，只做诚实的视角整理</span>
        <div class="form-actions-group"><a class="btn btn--ghost" href="#/advisers">取消</a><button type="submit" class="btn btn--primary">${icon('check')} 保存默认智囊团</button></div>
      </div>
    </form>
  </section>`;
}

function renderSettings() {
  const settings = state.settings;
  const standalone =
    typeof window !== 'undefined' &&
    ((typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
      (typeof navigator !== 'undefined' && navigator.standalone === true));
  const installArea = state.installPrompt
    ? `<div class="install-ready"><p>当前浏览器支持直接安装这个应用。</p><button type="button" class="btn btn--primary" data-action="install-app">${icon('install')} 安装到桌面</button></div>`
    : `<p class="muted">Android / Windows / macOS 浏览器：在地址栏或浏览器菜单里选择“安装应用”或“添加到主屏幕”。</p>
       <p class="muted">iPhone / iPad：用 Safari 打开本页 → 点击底部分享按钮 → 选择“添加到主屏幕”。</p>`;

  return `<section class="page-head page-head--compact">
      <p class="eyebrow">SETTINGS</p>
      <h1>设置</h1>
      <p class="lead">不配置 AI 也能完成离线整理。需要更进一步的推演时，再填入你自己的 AI 接口和 Key。</p>
    </section>
    <div class="settings-grid">
      <section class="panel settings-panel">
        <div class="panel-head"><span class="panel-icon">${icon('sparkles')}</span><div><h2>AI 推演（可选）</h2><p>浏览器直接调用 OpenAI 兼容的聊天接口，不经过我们的服务器。</p></div></div>
        <form id="settings-ai-form" class="form-stack" data-form="settings-ai" novalidate>
          <div class="preset-row"><span>快速预设</span><div class="chip-row">${AI_PRESETS.map((preset, index) => `<button type="button" class="chip" data-action="apply-preset" data-preset="${index}">${escapeHtml(preset.label)}</button>`).join('')}</div></div>
          <label class="field"><span>接口地址 endpoint</span><input id="settings-endpoint" name="endpoint" type="url" inputmode="url" autocomplete="off" spellcheck="false" value="${escapeHtml(settings.endpoint)}" placeholder="https://api.deepseek.com"></label>
          <label class="field"><span>模型 model</span><input id="settings-model" name="model" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(settings.model)}" placeholder="deepseek-chat"></label>
          <label class="field"><span>API Key</span><div class="key-field"><input id="settings-api-key" name="apiKey" type="password" autocomplete="off" spellcheck="false" value="${escapeHtml(settings.apiKey)}" placeholder="sk-..."><button type="button" class="btn btn--ghost btn--sm" data-action="toggle-key" aria-label="显示或隐藏 API Key">显示</button></div></label>
          <p class="field-hint">${icon('lock')} Key 只保存在本机浏览器的 localStorage 中，不会写入备份文件，也不会发送给本应用以外的任何服务器（只会发给你填写的接口地址）。公共电脑用完请点“清除本机全部数据”。</p>
          <p id="ai-test-status" class="form-status" role="status" aria-live="polite"></p>
          <div class="form-actions">
            <span class="privacy-note">默认 DeepSeek；也支持其他 OpenAI 兼容接口</span>
            <div class="form-actions-group"><button type="button" class="btn btn--ghost" data-action="test-ai">${icon('key')} 测试连接</button><button type="submit" class="btn btn--primary">${icon('check')} 保存设置</button></div>
          </div>
        </form>
      </section>

      <div class="settings-side">
        <section class="panel settings-panel">
          <div class="panel-head"><span class="panel-icon">${icon('install')}</span><div><h2>安装到桌面</h2><p>像普通 App 一样从主屏幕打开，离线也能用。</p></div></div>
          ${standalone ? `<p class="install-ready">你当前已经在独立窗口 / 安装版中打开。</p>` : installArea}
        </section>

        <section class="panel settings-panel">
          <div class="panel-head"><span class="panel-icon">${icon('download')}</span><div><h2>数据备份</h2><p>备份包含全部决策与自定义智囊团，不包含设置和 API Key。</p></div></div>
          <div class="data-actions">
            <button type="button" class="btn btn--ghost" data-action="export-backup">${icon('download')} 导出备份 JSON</button>
            <button type="button" class="btn btn--ghost" data-action="choose-import">${icon('upload')} 导入备份 JSON</button>
            <input type="file" id="import-file" accept=".json,application/json" class="visually-hidden" aria-label="选择备份 JSON 文件">
          </div>
          <p class="field-hint">导入会把备份中的记录当作新决策追加进来，不会覆盖现有记录。</p>
        </section>

        <section class="panel settings-panel danger-panel">
          <div class="panel-head"><span class="panel-icon panel-icon--danger">${icon('trash')}</span><div><h2>清理本机数据</h2><p>两个操作的清理范围不同，请留意确认框里的说明。</p></div></div>
          <div class="data-actions">
            <button type="button" class="btn btn--ghost btn--danger-text" data-action="delete-all-decisions">${icon('trash')} 删除全部记录</button>
            <button type="button" class="btn btn--danger" data-action="clear-all-data">${icon('alert')} 清除本机全部数据</button>
          </div>
          <p class="field-hint">“删除全部记录”只删除决策；“清除本机全部数据”会同时清除 AI 设置和自定义智囊团，无法恢复。</p>
        </section>
      </div>
    </div>

    <section class="panel privacy-panel">
      <div class="panel-head"><span class="panel-icon">${icon('shield')}</span><div><h2>隐私与边界</h2><p>把边界说清楚，才能放心使用。</p></div></div>
      <ul class="privacy-list">
        <li><strong>本地优先：</strong>决策记录存在本机 IndexedDB；自定义智囊团和 AI 设置在 localStorage。没有账号，没有云端同步。</li>
        <li><strong>AI 是可选增强：</strong>启用 AI 推演时，你填写的决策描述、问答记录、当前智囊团名单和对话会由浏览器直接发送给你设置的接口地址；发送前请自行确认该服务的隐私政策。</li>
        <li><strong>不替你做决定：</strong>离线整理是固定规则，AI 也会出错；不承诺结果，不编造概率、名言或投票，也不构成医疗、法律、投资等专业意见。</li>
      </ul>
      <p class="version-line">人生选择智囊团 v${APP_VERSION} · 纯前端 PWA · 无后端、无追踪、无外部字体或脚本</p>
    </section>`;
}

// ---------------------------------------------------------------------------
// 新建 / 修改向导
// ---------------------------------------------------------------------------

function freshWizard(prefill = {}) {
  return {
    editingId: null,
    description: prefill.description || '',
    category: prefill.category || 'generic',
    categoryTouched: Boolean(prefill.categoryTouched || prefill.category),
    title: prefill.title || '',
    step: 'describe',
    qIndex: 0,
    answers: prefill.answers ? safeClone(prefill.answers) : {},
  };
}

function loadWizardForEdit(id) {
  const decision = state.decisions.find((d) => d.id === id);
  if (!decision) return false;
  state.wizard = {
    editingId: decision.id,
    description: decision.description || '',
    category: decision.category || 'generic',
    categoryTouched: true,
    title: decision.title || '',
    step: 'describe',
    qIndex: 0,
    answers: safeClone(decision.answers || {}),
  };
  return true;
}

function categoryHintText() {
  const wizard = state.wizard;
  if (!wizard) return '';
  if (wizard.categoryTouched) return `当前分类：${catInfo(wizard.category).label}（可以随时点上面的标签修改）`;
  if (String(wizard.description || '').trim()) return `已自动识别：${catInfo(wizard.category).label}（选得不对可以点上面修改）`;
  return '写出你的处境后，会自动识别分类；也可以直接点选。';
}

function updateCategoryChipsUI() {
  if (typeof document === 'undefined' || !state.wizard) return;
  document.querySelectorAll('[data-action="wizard-category"]').forEach((chip) => {
    const active = chip.dataset.category === state.wizard.category;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-pressed', String(active));
  });
  const hint = document.getElementById('wizard-category-hint');
  if (hint) hint.textContent = categoryHintText();
}

function renderWizardDescribe(wizard) {
  const isEdit = Boolean(wizard.editingId);
  return `<section class="wizard-wrap">
    <div class="wizard-top"><a class="back-link" href="${isEdit ? `#/decision/${encodeURIComponent(wizard.editingId)}` : '#/home'}">${icon('arrowLeft')} ${isEdit ? '返回决策' : '返回首页'}</a><span class="wizard-step-label">${isEdit ? '修改决策' : '新建决策'} · 第 1 步</span></div>
    <div class="page-head page-head--compact">
      <p class="eyebrow">${isEdit ? 'REFINE THE DECISION' : 'START WITH THE REAL QUESTION'}</p>
      <h1>${isEdit ? '把情况改成现在的样子' : '你正在纠结什么选择？'}</h1>
      <p class="lead">用大白话写下来。越具体，后面的问题越贴近你的处境；不需要文采，也不需要先想好答案。</p>
    </div>
    <form class="panel wizard-panel form-stack" data-form="wizard-describe" novalidate>
      <label class="field"><span>你的处境与选择 *</span><textarea id="wizard-description" rows="6" maxlength="3000" placeholder="例如：我在某行业干了 8 年，收入还算稳定，但越来越看不到前景。想转行，又怕过去的经验白费、收入还要降一大截，到底应不应该转？" required>${escapeHtml(wizard.description)}</textarea></label>
      <div class="field">
        <span class="field-label">它更像哪一类选择？</span>
        <div class="chip-row" role="group" aria-label="选择类型">
          ${CATEGORIES.map((cat) => `<button type="button" class="chip ${wizard.category === cat.id ? 'is-active' : ''}" data-action="wizard-category" data-category="${cat.id}" aria-pressed="${wizard.category === cat.id}">${cat.emoji} ${escapeHtml(cat.label)}</button>`).join('')}
        </div>
        <p class="field-hint" id="wizard-category-hint">${escapeHtml(categoryHintText())}</p>
      </div>
      <label class="field"><span>给这个决定起个标题（可选）</span><input id="wizard-title" type="text" maxlength="60" value="${escapeHtml(wizard.title)}" placeholder="留空会自动截取第一句话"></label>
      <div class="form-actions">
        <span class="privacy-note">${icon('lock')} 内容只保存在本机浏览器</span>
        <button type="submit" class="btn btn--primary">开始补全 ${icon('arrowRight')}</button>
      </div>
    </form>
    <div class="wizard-hint-row">${icon('info')} 接下来会按类型问你 5–6 个关键问题，每题都可以跳过；回答不用完美，真实就好。</div>
  </section>`;
}

function renderQuestionControl(q, current) {
  const answerValue = current && typeof current === 'object' ? String(current.value) : '';
  if (q.type === 'single' || q.type === 'yesno') {
    return `<div class="choice-list" role="radiogroup" aria-label="${escapeHtml(q.prompt)}">
      ${q.options
        .map(
          (opt) => `<label class="choice ${answerValue === opt.value ? 'is-selected' : ''}">
            <input type="radio" name="wizard-answer" value="${escapeHtml(opt.value)}" data-option-label="${escapeHtml(opt.label)}" ${answerValue === opt.value ? 'checked' : ''}>
            <span class="choice-dot" aria-hidden="true"></span>
            <span class="choice-label">${escapeHtml(opt.label)}</span>
          </label>`,
        )
        .join('')}
    </div>`;
  }
  if (q.type === 'number') {
    const val = answerValue && answerValue !== 'unsure' ? answerValue : '';
    return `<div class="number-field">
      <input id="wizard-answer-number" type="number" inputmode="decimal" min="${escapeHtml(q.min ?? '')}" max="${escapeHtml(q.max ?? '')}" step="any" value="${escapeHtml(val)}" placeholder="${escapeHtml(q.placeholder || '输入数字')}">
      <span class="number-unit">${escapeHtml(q.unit || '')}</span>
    </div>`;
  }
  const val = answerValue && answerValue !== 'unsure' ? answerValue : '';
  return `<label class="field"><span class="visually-hidden">${escapeHtml(q.prompt)}</span><textarea id="wizard-answer-text" rows="5" maxlength="1000" placeholder="${escapeHtml(q.placeholder || '用大白话写几句即可，也可以留空跳过')}">${escapeHtml(val)}</textarea></label>`;
}

function currentQuestion() {
  const wizard = state.wizard;
  if (!wizard) return null;
  const qs = getQuestions(wizard.category);
  return qs[wizard.qIndex] || null;
}

function renderWizardQuestion(wizard) {
  const qs = getQuestions(wizard.category);
  if (wizard.qIndex >= qs.length) wizard.qIndex = qs.length - 1;
  if (wizard.qIndex < 0) wizard.qIndex = 0;
  const q = qs[wizard.qIndex];
  const current = wizard.answers ? wizard.answers[q.id] : null;
  const isLast = wizard.qIndex === qs.length - 1;
  const pct = Math.round((wizard.qIndex / qs.length) * 100);
  return `<section class="wizard-wrap">
    <div class="wizard-top"><button type="button" class="back-link" data-action="wizard-back-describe">${icon('arrowLeft')} 修改描述</button><span class="wizard-step-label">第 ${wizard.qIndex + 1} / ${qs.length} 问</span></div>
    <div class="progress" role="progressbar" aria-label="问题进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
    <div class="panel question-panel">
      <div class="question-kicker"><span class="dim-tag">${escapeHtml(DIMENSIONS[q.dimension] || '')}</span><span class="question-kind">${q.critical ? '关键问题' : '可以补充'}</span></div>
      <h1 class="question-title">${escapeHtml(q.prompt)}</h1>
      ${q.hint ? `<p class="question-hint">${escapeHtml(q.hint)}</p>` : ''}
      ${renderQuestionControl(q, current)}
      <div class="wizard-actions">
        <button type="button" class="btn btn--ghost" data-action="wizard-prev">${icon('arrowLeft')} 上一题</button>
        <div class="wizard-actions-right">
          <button type="button" class="btn btn--ghost" data-action="wizard-skip">不确定 / 跳过</button>
          <button type="button" class="btn btn--primary" data-action="wizard-next">${isLast ? `生成整理报告 ${icon('check')}` : `下一题 ${icon('arrowRight')}`}</button>
        </div>
      </div>
    </div>
    <p class="wizard-footer-note">${icon('shield')} 按真实情况选择即可；不知道的就跳过，报告会如实标为“待核实”。</p>
  </section>`;
}

function renderWizard() {
  const wizard = state.wizard;
  if (!wizard) return renderHome();
  return wizard.step === 'describe' ? renderWizardDescribe(wizard) : renderWizardQuestion(wizard);
}

function captureWizardAnswer() {
  const wizard = state.wizard;
  if (!wizard) return null;
  const q = currentQuestion();
  if (!q) return null;
  let answer = null;
  if (q.type === 'single' || q.type === 'yesno') {
    const checked = document.querySelector('input[name="wizard-answer"]:checked');
    if (checked) answer = { value: checked.value, label: checked.dataset.optionLabel || checked.value };
  } else if (q.type === 'number') {
    const el = document.getElementById('wizard-answer-number');
    const raw = el ? el.value.trim() : '';
    if (raw !== '' && Number.isFinite(Number(raw))) {
      answer = { value: String(Number(raw)), label: `${raw}${q.unit ? ` ${q.unit}` : ''}`.trim() };
    }
  } else if (q.type === 'text') {
    const el = document.getElementById('wizard-answer-text');
    const raw = el ? el.value.trim() : '';
    if (raw !== '') answer = { value: raw, label: raw };
  }
  if (answer) wizard.answers[q.id] = answer;
  else delete wizard.answers[q.id];
  return q;
}

function updateWizardAnswerFromInput(target) {
  const wizard = state.wizard;
  if (!wizard) return;
  const q = currentQuestion();
  if (!q) return;
  if (q.type === 'number' && target.id === 'wizard-answer-number') {
    const raw = target.value.trim();
    if (raw !== '' && Number.isFinite(Number(raw))) {
      wizard.answers[q.id] = { value: String(Number(raw)), label: `${raw}${q.unit ? ` ${q.unit}` : ''}`.trim() };
    } else delete wizard.answers[q.id];
  } else if (q.type === 'text' && target.id === 'wizard-answer-text') {
    const raw = target.value.trim();
    if (raw !== '') wizard.answers[q.id] = { value: raw, label: raw };
    else delete wizard.answers[q.id];
  }
}

async function finalizeWizard() {
  const wizard = state.wizard;
  if (!wizard) return;
  const description = String(wizard.description || '').trim();
  if (!description) {
    toast('先把你的处境写下来再生成报告。', 'error');
    wizard.step = 'describe';
    renderApp();
    return;
  }
  const qs = getQuestions(wizard.category);
  const cleanAnswers = {};
  for (const q of qs) {
    if (wizard.answers[q.id]) cleanAnswers[q.id] = safeClone(wizard.answers[q.id]);
    else if (q.critical) cleanAnswers[q.id] = { value: 'unsure', label: '不确定 / 先跳过' };
  }
  const title = String(wizard.title || '').trim() || deriveTitle(description);
  let saved;
  const wasEdit = Boolean(wizard.editingId);
  if (wasEdit) {
    const existing = state.decisions.find((d) => d.id === wizard.editingId);
    if (!existing) throw new Error('找不到要修改的决策');
    existing.description = description;
    existing.title = title;
    existing.category = wizard.category;
    existing.answers = cleanAnswers;
    existing.updatedAt = Date.now();
    saved = await saveDecision(existing);
  } else {
    const decision = makeDecision({
      description,
      title,
      category: wizard.category,
      answers: cleanAnswers,
      rosterSnapshot: safeClone(state.defaultRoster),
    });
    saved = await saveDecision(decision);
  }
  state.decisions = await listDecisions();
  state.wizard = null;
  state.decisionTab = 'offline';
  state.decisionViewId = saved.id;
  state.chatError = null;
  state.chatContent = '';
  state.chatStreaming = false;
  state.chatController = null;
  state.chatDecisionId = null;
  navigate(`#/decision/${encodeURIComponent(saved.id)}`);
  renderApp();
  scrollTop();
  toast(wasEdit ? '已更新决策' : '整理报告已生成', 'success');
}

async function startWizardFromDescribe() {
  const wizard = state.wizard;
  if (!wizard) return;
  const descEl = document.getElementById('wizard-description');
  const titleEl = document.getElementById('wizard-title');
  const description = descEl ? descEl.value.trim() : String(wizard.description || '').trim();
  if (!description) {
    toast('先写下你正在纠结的选择吧。', 'error');
    if (descEl) descEl.focus();
    return;
  }
  wizard.description = description;
  wizard.title = titleEl ? titleEl.value.trim() : wizard.title;
  if (!wizard.categoryTouched) wizard.category = detectCategory(description);
  wizard.step = 'questions';
  wizard.qIndex = 0;
  renderApp();
  scrollTop();
}

async function wizardNext() {
  const wizard = state.wizard;
  if (!wizard) return;
  const q = captureWizardAnswer();
  if (!q) return;
  const hasAnswer = Boolean(wizard.answers[q.id]);
  if (!hasAnswer && q.critical) {
    toast('先选一个答案；不确定可以点“不确定 / 跳过”。', 'warn');
    return;
  }
  const qs = getQuestions(wizard.category);
  if (wizard.qIndex >= qs.length - 1) {
    await finalizeWizard();
  } else {
    wizard.qIndex += 1;
    renderApp();
    scrollTop();
  }
}

async function wizardSkip() {
  const wizard = state.wizard;
  if (!wizard) return;
  const q = currentQuestion();
  if (!q) return;
  wizard.answers[q.id] = { value: 'unsure', label: '不确定 / 先跳过' };
  const qs = getQuestions(wizard.category);
  if (wizard.qIndex >= qs.length - 1) await finalizeWizard();
  else {
    wizard.qIndex += 1;
    renderApp();
    scrollTop();
  }
}

// ---------------------------------------------------------------------------
// 决策详情 / 离线报告 / AI 推演
// ---------------------------------------------------------------------------

function findCurrentDecision(id) {
  return state.decisions.find((d) => d.id === id) || null;
}

function isViewingDecision(id) {
  return state.route && state.route.name === 'decision' && state.route.id === id;
}

async function persistDecision(decision) {
  await saveDecision(decision);
  state.decisions = await listDecisions();
}

function renderDecision(decision) {
  if (!decision) {
    return `<section class="page-head page-head--compact"><p class="eyebrow">NOT FOUND</p><h1>找不到这条决策</h1><p class="lead">它可能已经被删除，或者不在这个浏览器里。</p><a class="btn btn--primary" href="#/home">${icon('arrowLeft')} 返回首页</a></section>`;
  }
  const cat = catInfo(decision.category);
  const hasAi = Array.isArray(decision.messages) && decision.messages.length > 0;
  const tab = state.decisionTab === 'ai' ? 'ai' : 'offline';
  return `<section class="decision-head">
      <a class="back-link" href="#/home">${icon('arrowLeft')} 返回首页</a>
      <div class="decision-head__main">
        <div class="decision-title-row">
          <h1>${escapeHtml(decision.title || deriveTitle(decision.description))}</h1>
          <span class="badge ${hasAi ? 'badge--ai' : 'badge--offline'}">${hasAi ? `${icon('sparkles')} 已有 AI 推演` : '离线整理'}</span>
        </div>
        <p class="decision-meta"><span class="decision-cat">${cat.emoji} ${escapeHtml(cat.label)}</span><span>·</span><span>更新于 ${escapeHtml(formatDate(decision.updatedAt))}</span></p>
      </div>
      <div class="decision-actions">
        <a class="btn btn--ghost btn--sm" href="#/decision/edit/${encodeURIComponent(decision.id)}">${icon('edit')} 继续修改</a>
        <button type="button" class="btn btn--ghost btn--sm" data-action="edit-decision-roster">${icon('users')} 调整本决策顾问</button>
        <button type="button" class="btn btn--ghost btn--sm btn--danger-text" data-action="delete-decision">${icon('trash')} 删除</button>
      </div>
    </section>
    <div class="tabs" role="tablist" aria-label="决策视图">
      <button type="button" class="tab ${tab === 'offline' ? 'is-active' : ''}" role="tab" aria-selected="${tab === 'offline'}" data-action="switch-tab" data-tab="offline">${icon('shield')} 离线整理</button>
      <button type="button" class="tab ${tab === 'ai' ? 'is-active' : ''}" role="tab" aria-selected="${tab === 'ai'}" data-action="switch-tab" data-tab="ai">${icon('sparkles')} AI 推演</button>
    </div>
    ${tab === 'ai' ? renderAiTab(decision) : renderOfflineTab(decision)}`;
}

function renderOfflineTab(decision) {
  const report = buildReport(decision, decision.rosterSnapshot);
  const stage = report.stage;
  const stageClass = ['pause', 'validate', 'small_step'].includes(stage.code) ? stage.code : 'validate';
  const flagsHtml = [...report.flags.map((f) => ({ ...f, kind: 'flag' })), ...report.unknowns.map((u) => ({ ...u, kind: 'unknown' }))];
  const attentionHtml = flagsHtml.length
    ? `<ul class="flag-list">${report.flags
        .map((f) => `<li class="flag flag--${f.level === 'high' ? 'high' : 'medium'}"><span class="flag-icon" aria-hidden="true">${f.level === 'high' ? '!' : '·'}</span><span><strong>${f.level === 'high' ? '需要优先排除' : '值得留意'}</strong>：${escapeHtml(f.text)}</span></li>`)
        .join('')}${report.unknowns
        .map((u) => `<li class="flag flag--unknown"><span class="flag-icon" aria-hidden="true">?</span><span><strong>待核实</strong>：${escapeHtml(u.prompt)}</span></li>`)
        .join('')}</ul>`
    : `<div class="all-clear">${icon('check')} 目前没有触发高风险信号，也没有未回答的关键问题。</div>`;

  const perspectivesHtml = report.perspectives
    .map((p) => {
      const slot = (decision.rosterSnapshot || []).find((s) => s.dimension === p.dimension) || {};
      const accent = safeAccent(slot.accent, '#e6bb72');
      const factsHtml = p.facts.length
        ? `<ul class="fact-list">${p.facts.map((f) => `<li><span class="fact-q">${escapeHtml(f.prompt)}</span><span class="fact-a">${escapeHtml(f.answer)}</span></li>`).join('')}</ul>`
        : `<p class="muted small">你还没有填写与这个视角直接相关的信息。</p>`;
      return `<article class="perspective-card" style="--accent:${accent}">
        <div class="perspective-head"><span class="adviser-glyph adviser-glyph--sm" aria-hidden="true">${escapeHtml(slot.glyph || Array.from(p.name)[0] || '?')}</span><div><p class="adviser-dim">${escapeHtml(DIMENSIONS[p.dimension] || p.title)}</p><h3>${escapeHtml(p.name)} · ${escapeHtml(p.title)}</h3></div></div>
        <div class="perspective-block"><h4>你填写的相关信息</h4>${factsHtml}</div>
        ${p.customNote ? `<div class="placeholder-note">${icon('info')} ${escapeHtml(p.customNote)}</div>` : ''}
        <div class="perspective-block"><h4>这个视角会继续追问</h4><ul class="question-list">${(p.prompts || []).map((question) => `<li>${escapeHtml(question)}</li>`).join('')}</ul></div>
      </article>`;
    })
    .join('');

  const actionsHtml = report.actions
    .map((a) => {
      const checked = Boolean(decision.actionChecks && decision.actionChecks[a.id]);
      return `<label class="action-item ${checked ? 'is-checked' : ''}">
        <input type="checkbox" data-action="toggle-action" data-action-id="${escapeHtml(a.id)}" ${checked ? 'checked' : ''}>
        <span class="action-box" aria-hidden="true">${icon('check')}</span>
        <span class="action-text">${escapeHtml(a.text)}</span>
      </label>`;
    })
    .join('');

  return `<div class="offline-tab">
    <div class="notice notice--offline">${icon('info')} <span class="notice-copy"><strong>离线规则整理 · 不是 AI 推演</strong>：以下内容仅依据你填写的信息，按固定规则整理，不替代专业建议；也建议继续做 AI 推演与事实验证。</span></div>

    <section class="stage-card stage-card--${stageClass}">
      <div class="stage-icon" aria-hidden="true">${STAGE_ICON[stage.code] || '?'}</div>
      <div class="stage-copy">
        <p class="eyebrow">规则结论</p>
        <h2>${escapeHtml(stage.label)}</h2>
        <p>${escapeHtml(stage.summary)}</p>
        ${stage.reasons.length ? `<ul class="stage-reasons">${stage.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>` : ''}
        <div class="stage-actions">
          <button type="button" class="btn btn--ghost btn--sm" data-action="switch-tab" data-tab="ai">${icon('sparkles')} 看 AI 推演</button>
          <a class="btn btn--ghost btn--sm" href="#/decision/edit/${encodeURIComponent(decision.id)}">${icon('edit')} 继续修改</a>
        </div>
      </div>
    </section>

    <section class="report-section">
      <div class="section-head section-head--compact"><div><p class="eyebrow">CHECK FIRST</p><h2>需要留意 / 待核实</h2></div></div>
      ${attentionHtml}
    </section>

    <section class="report-section">
      <div class="section-head section-head--compact"><div><p class="eyebrow">FOUR LENSES</p><h2>四个视角，各看一层</h2></div><span class="section-note">这是按规则整理的关注点，不是顾问本人的发言</span></div>
      <div class="perspective-grid">${perspectivesHtml}</div>
    </section>

    <section class="report-section">
      <div class="section-head section-head--compact"><div><p class="eyebrow">NEXT STEPS</p><h2>下一步行动</h2></div><span class="section-note">勾选会自动保存在本机</span></div>
      <div class="action-list">${actionsHtml}</div>
    </section>

    <section class="report-section">
      <div class="section-head section-head--compact"><div><p class="eyebrow">REVIEW & EXIT</p><h2>什么时候复盘，什么时候退出</h2></div></div>
      <div class="review-grid">
        <article class="review-card"><span class="review-tag">复盘时间</span><p>${escapeHtml(report.review.when)}</p></article>
        <article class="review-card"><span class="review-tag">退出条件</span><p>${escapeHtml(report.review.exit)}</p></article>
      </div>
    </section>

    <div class="decision-footer-actions">
      <button type="button" class="btn btn--ghost" data-action="copy-md">${icon('copy')} 复制 Markdown</button>
      <button type="button" class="btn btn--ghost" data-action="export-md">${icon('download')} 导出 Markdown</button>
    </div>
  </div>`;
}

function renderChatBubble(message) {
  const isUser = message.role === 'user';
  return `<div class="msg msg--${isUser ? 'user' : 'assistant'}">
    <span class="msg-role">${isUser ? '你' : '智囊团'}</span>
    <div class="msg-body">${isUser ? escapeHtml(message.content).replace(/\n/g, '<br>') : renderMarkdown(message.content)}</div>
  </div>`;
}

function renderAiTab(decision) {
  if (!aiConfigured()) {
    return `<section class="panel ai-empty">
      <div class="ai-empty-icon" aria-hidden="true">${icon('lock')}</div>
      <p class="eyebrow">可选增强</p>
      <h2>配置 AI Key，让四位顾问开始推演</h2>
      <p>不配置也能使用离线整理。配置后，浏览器会把你填写的处境、问答与当前智囊团名单，直接发送到你选择的 AI 接口，让对话更有针对性。</p>
      <a class="btn btn--primary" href="#/settings">${icon('key')} 去设置里填写 Key</a>
      <p class="muted small">支持 OpenAI 兼容的 /chat/completions 接口，默认预设 DeepSeek。</p>
    </section>`;
  }
  const messages = Array.isArray(decision.messages) ? decision.messages : [];
  const here = state.chatDecisionId === decision.id;
  const streamingHere = here && state.chatStreaming;
  const errorHere = here ? state.chatError : null;
  const partialHere = here && (streamingHere || (errorHere && state.chatContent)) && state.chatContent;
  const showStart = messages.length === 0 && !streamingHere && !errorHere;
  const modelLabel = state.settings.model || 'AI 模型';
  return `<section class="ai-panel">
    <div class="ai-panel-head">
      <div><p class="eyebrow">${icon('sparkles')} AI 推演</p><h2>把纠结摊开，让四个视角对话</h2><p class="muted small">当前模型：${escapeHtml(modelLabel)} · Key 只保存在本机 · AI 也可能出错，请核对重要事实</p></div>
      <span class="badge badge--ai">${icon('sparkles')} 已配置 AI</span>
    </div>
    <div id="chat-messages" class="chat-messages">
      ${messages.map(renderChatBubble).join('')}
      ${partialHere ? `<div class="msg msg--assistant"><span class="msg-role">智囊团</span><div class="msg-body" id="stream-bubble">${renderMarkdown(state.chatContent)}${streamingHere ? '<span class="stream-cursor" aria-hidden="true"></span>' : ''}</div></div>` : ''}
      ${errorHere ? `<div class="error-bubble" role="alert"><span>${icon('alert')} ${escapeHtml(errorHere)}</span><button type="button" class="btn btn--sm btn--danger" data-action="retry-ai">${icon('refresh')} 重试</button></div>` : ''}
      ${showStart ? `<div class="chat-start-card">
        <div class="chat-start-mark" aria-hidden="true">${icon('sparkles')}</div>
        <h3>信息已经整理好，可以开始了</h3>
        <p>点击后，会把你的描述、问答和当前顾问名单发给 AI。AI 会按 Skill 的工作方式先检查信息，再给出推演；不确定的地方应该如实说明。</p>
        <button type="button" class="btn btn--primary btn--lg" data-action="start-ai">${icon('play')} 让智囊团开始推演</button>
      </div>` : ''}
    </div>
    ${messages.length > 0 || streamingHere || errorHere ? `<form id="chat-form" class="chat-form" data-form="chat">
      <label class="visually-hidden" for="chat-input">继续追问</label>
      <textarea id="chat-input" rows="2" maxlength="2000" placeholder="继续追问…（Enter 发送，Shift+Enter 换行）" ${streamingHere ? 'disabled' : ''}>${escapeHtml(state.chatDraft || '')}</textarea>
      <div class="chat-form__actions">
        <button type="submit" class="btn btn--primary btn--sm" ${streamingHere ? 'disabled' : ''}>${icon('arrowRight')} 发送</button>
        ${streamingHere ? `<button type="button" class="btn btn--danger btn--sm" data-action="stop-ai">${icon('stop')} 停止生成</button>` : ''}
      </div>
    </form>` : ''}
  </section>`;
}

function renderDecisionRosterModal(decision) {
  return `<div class="confirm-overlay roster-modal" data-overlay="decision-roster">
    <div class="roster-modal-card" role="dialog" aria-modal="true" aria-label="调整本决策顾问">
      <div class="modal-head"><div><p class="eyebrow">仅影响本决策</p><h2>调整本决策顾问</h2></div><button type="button" class="icon-btn" data-action="cancel-decision-roster" aria-label="关闭">${icon('close')}</button></div>
      <p class="modal-lead">改动只会写入这条决策的顾问名单快照，不会改动本机默认智囊团，也不会改写已经生成的对话。如果换人，请重写方法资料；留空会标为占位，AI 不会编造。</p>
      <form class="roster-form roster-form--modal" data-form="decision-roster" novalidate>
        ${renderRosterFields(decision.rosterSnapshot || state.defaultRoster)}
        <div class="form-actions form-actions--modal">
          <button type="button" class="btn btn--ghost btn--sm" data-action="fill-default-roster">${icon('refresh')} 恢复默认四人</button>
          <div class="form-actions-group"><button type="button" class="btn btn--ghost" data-action="cancel-decision-roster">取消</button><button type="submit" class="btn btn--primary">${icon('check')} 保存本决策顾问</button></div>
        </div>
      </form>
    </div>
  </div>`;
}

function renderApp() {
  const root = document.getElementById('app');
  if (!root) return;
  if (!state.ready) {
    root.innerHTML = `<main id="main" class="boot-screen"><div class="boot-mark" aria-hidden="true">智</div><p class="boot-title">人生选择智囊团</p><p class="boot-hint">正在打开你的私人智囊团…</p></main>`;
    return;
  }
  const route = parseRoute();
  state.route = route;
  let content = '';
  let activeKey = 'home';
  let pageTitle = '';
  if (route.name === 'home') {
    content = renderHome();
    pageTitle = '首页';
  } else if (route.name === 'new') {
    if (!state.wizard || state.wizard.editingId) state.wizard = freshWizard();
    content = renderWizard();
    activeKey = 'new';
    pageTitle = '新建决策';
  } else if (route.name === 'edit') {
    if (!state.wizard || state.wizard.editingId !== route.id) loadWizardForEdit(route.id);
    content = renderWizard();
    pageTitle = '修改决策';
  } else if (route.name === 'decision') {
    if (state.decisionViewId !== route.id) {
      state.decisionViewId = route.id;
      state.decisionTab = 'offline';
      state.chatError = null;
      state.chatContent = '';
      state.chatDraft = '';
    }
    const decision = findCurrentDecision(route.id);
    content = renderDecision(decision);
    pageTitle = decision ? decision.title : '找不到决策';
  } else if (route.name === 'advisers') {
    content = renderAdvisers();
    activeKey = 'advisers';
    pageTitle = '智囊团';
  } else if (route.name === 'advisers-edit') {
    content = renderAdvisersEdit();
    activeKey = 'advisers';
    pageTitle = '编辑智囊团';
  } else if (route.name === 'settings') {
    content = renderSettings();
    activeKey = 'settings';
    pageTitle = '设置';
  }
  let modalHtml = '';
  if (state.rosterModal) {
    const modalDecision = findCurrentDecision(state.rosterModal);
    if (modalDecision && route.name === 'decision' && route.id === modalDecision.id) {
      modalHtml = renderDecisionRosterModal(modalDecision);
    } else {
      state.rosterModal = null;
    }
  }
  root.innerHTML = shell(content, activeKey, pageTitle) + modalHtml;
  document.title = `${pageTitle} · 人生选择智囊团`;
  if (route.name === 'decision' && state.decisionTab === 'ai') scrollChatToBottom();
}

function scrollChatToBottom() {
  const container = document.getElementById('chat-messages');
  if (container) container.scrollTop = container.scrollHeight;
}

// ---------------------------------------------------------------------------
// 事件处理
// ---------------------------------------------------------------------------

function abandonChatOnLeave(newRoute) {
  if (!state.chatController || !state.chatDecisionId) return;
  if (newRoute.name === 'decision' && newRoute.id === state.chatDecisionId) return;
  try {
    state.chatController.abort();
  } catch {
    // 忽略
  }
}

function discardActiveStream() {
  const controller = state.chatController;
  state.chatController = null;
  state.chatStreaming = false;
  state.chatDecisionId = null;
  state.chatContent = '';
  state.chatError = null;
  if (controller) {
    try {
      controller.abort();
    } catch {
      // 忽略
    }
  }
}

function updateStreamBubble() {
  const el = document.getElementById('stream-bubble');
  if (!el) return;
  el.innerHTML = `${renderMarkdown(state.chatContent)}<span class="stream-cursor" aria-hidden="true"></span>`;
  scrollChatToBottom();
}

async function runChat(decision, controller) {
  state.chatController = controller;
  state.chatDecisionId = decision.id;
  state.chatStreaming = true;
  state.chatContent = '';
  state.chatError = null;
  state.chatDraft = '';
  if (isViewingDecision(decision.id) && state.decisionTab === 'ai') renderApp();
  try {
    const payload = [
      { role: 'system', content: buildSystemPrompt(decision.rosterSnapshot) },
      ...decision.messages.map((m) => ({ role: m.role, content: m.content })),
    ];
    const result = await streamChat({
      endpoint: state.settings.endpoint,
      apiKey: state.settings.apiKey,
      model: state.settings.model,
      messages: payload,
      signal: controller.signal,
      onDelta: (delta) => {
        if (state.chatController !== controller) return;
        state.chatContent += delta;
        updateStreamBubble();
      },
    });
    if (state.chatController !== controller) return;
    const content = result.content || state.chatContent;
    if (!content.trim()) throw new AiError('AI 没有返回内容，请重试。', 'empty');
    decision.messages.push({ role: 'assistant', content });
    decision.updatedAt = Date.now();
    await persistDecision(decision);
    if (state.chatController !== controller) return;
    state.chatStreaming = false;
    state.chatController = null;
    state.chatContent = '';
    state.chatError = null;
  } catch (err) {
    if (state.chatController !== controller) return;
    const aborted =
      (err && (err.name === 'AbortError' || err.code === 'aborted')) || (controller && controller.signal && controller.signal.aborted);
    if (aborted) {
      const partial = state.chatContent;
      if (partial.trim()) {
        decision.messages.push({ role: 'assistant', content: partial });
        decision.updatedAt = Date.now();
        await persistDecision(decision);
        state.chatStreaming = false;
        state.chatController = null;
        state.chatContent = '';
        state.chatError = null;
        toast('已停止生成，已保留已生成的内容', 'info');
      } else {
        state.chatStreaming = false;
        state.chatController = null;
        state.chatContent = '';
        state.chatError = '已停止生成。可以点“重试”重新请求。';
      }
    } else {
      state.chatStreaming = false;
      state.chatController = null;
      state.chatError = (err && err.message) || '请求失败，请稍后重试。';
    }
  }
  if (isViewingDecision(decision.id) && state.decisionTab === 'ai') {
    renderApp();
    scrollChatToBottom();
  }
}

async function startAi() {
  const decision = findCurrentDecision(state.route.id);
  if (!decision || state.chatStreaming) return;
  decision.messages = Array.isArray(decision.messages) ? decision.messages : [];
  decision.messages.push({ role: 'user', content: createInitialMessage(decision) });
  decision.updatedAt = Date.now();
  await persistDecision(decision);
  const controller = new AbortController();
  await runChat(decision, controller);
}

async function sendChat() {
  const decision = findCurrentDecision(state.route.id);
  if (!decision || state.chatStreaming) return;
  const input = document.getElementById('chat-input');
  const text = (input ? input.value : state.chatDraft || '').trim();
  if (!text) {
    toast('先写几句想追问的内容。', 'warn');
    if (input) input.focus();
    return;
  }
  decision.messages = Array.isArray(decision.messages) ? decision.messages : [];
  decision.messages.push({ role: 'user', content: text });
  decision.updatedAt = Date.now();
  state.chatDraft = '';
  await persistDecision(decision);
  const controller = new AbortController();
  await runChat(decision, controller);
}

async function retryAi() {
  const decision = findCurrentDecision(state.route.id);
  if (!decision || state.chatStreaming) return;
  const last = decision.messages[decision.messages.length - 1];
  if (!last || last.role !== 'user') {
    toast('没有可以重试的提问。', 'info');
    return;
  }
  state.chatError = null;
  state.chatContent = '';
  const controller = new AbortController();
  await runChat(decision, controller);
}

function readRosterFieldsFromForm() {
  const values = {};
  for (const dim of DIM_ORDER) {
    const get = (field) => document.querySelector(`[data-roster-field="${field}"][data-dim="${dim}"]`);
    const nameEl = get('name');
    const titleEl = get('title');
    const notesEl = get('notes');
    values[dim] = {
      name: nameEl ? nameEl.value.trim() : '',
      title: titleEl ? titleEl.value.trim() : '',
      notes: notesEl ? notesEl.value.trim() : '',
    };
  }
  return values;
}

function buildRosterFromFields(fields, existingRoster) {
  const items = [];
  for (let index = 0; index < DIM_ORDER.length; index += 1) {
    const dim = DIM_ORDER[index];
    const def = DEFAULT_ROSTER.find((d) => d.dimension === dim);
    const raw = fields[dim] || { name: '', title: '', notes: '' };
    if (!raw.name) throw new Error(`第 ${index + 1} 席（${DIMENSIONS[dim]}）的显示名称不能为空。`);
    let notes = raw.notes;
    // 换了人却没有重写方法资料时，不把旧人的资料套到新人身上
    if (raw.name !== def.name && notes === def.notes) notes = '';
    const prev = Array.isArray(existingRoster) ? existingRoster.find((s) => s.dimension === dim) : null;
    const title = raw.title || def.title;
    const changed = raw.name !== def.name || title !== def.title || notes !== def.notes;
    const glyph = raw.name !== def.name ? Array.from(raw.name)[0] : prev?.glyph || def.glyph;
    items.push({
      ...def,
      id: changed && prev?.id ? prev.id : def.id,
      name: raw.name,
      title,
      notes,
      glyph,
      accent: prev?.accent || def.accent,
      coreQuestion: prev?.coreQuestion || def.coreQuestion,
      prompts: prev && Array.isArray(prev.prompts) && prev.prompts.length ? [...prev.prompts] : [...def.prompts],
      isCustom: changed,
    });
  }
  return sanitizeRoster(items);
}

function fillRosterFields(roster) {
  for (const dim of DIM_ORDER) {
    const slot = roster.find((s) => s.dimension === dim) || DEFAULT_ROSTER.find((s) => s.dimension === dim);
    const set = (field, value) => {
      const el = document.querySelector(`[data-roster-field="${field}"][data-dim="${dim}"]`);
      if (el) el.value = value;
    };
    set('name', slot.name);
    set('title', slot.title);
    set('notes', slot.notes || '');
  }
}

async function saveDefaultRosterForm() {
  const fields = readRosterFieldsFromForm();
  const roster = buildRosterFromFields(fields, state.defaultRoster);
  const saved = await saveCustomRoster(roster);
  state.customRoster = saved;
  state.defaultRoster = sanitizeRoster(saved);
  toast('默认智囊团已保存', 'success');
  navigate('#/advisers');
  renderApp();
}

async function restoreDefaultRoster() {
  if (!state.customRoster) {
    toast('当前已经是默认智囊团。', 'info');
    return;
  }
  const ok = await openConfirm({
    title: '恢复默认四人？',
    message: '会清除你保存的自定义默认智囊团，恢复到曹操、诸葛亮、马斯克、巴菲特。已有决策保存的顾问名单不受影响，仍可在决策详情里调整。',
    confirmText: '恢复默认',
  });
  if (!ok) return;
  clearCustomRoster();
  state.customRoster = null;
  state.defaultRoster = sanitizeRoster(DEFAULT_ROSTER);
  toast('已恢复默认智囊团', 'success');
  renderApp();
}

async function saveDecisionRosterForm() {
  const decision = findCurrentDecision(state.route.id);
  if (!decision) return;
  const fields = readRosterFieldsFromForm();
  const roster = buildRosterFromFields(fields, decision.rosterSnapshot);
  decision.rosterSnapshot = roster;
  decision.updatedAt = Date.now();
  await persistDecision(decision);
  state.rosterModal = null;
  toast('本决策的顾问名单已更新', 'success');
  renderApp();
}

function openDecisionRosterModal() {
  const decision = findCurrentDecision(state.route.id);
  if (!decision) return;
  state.rosterModal = decision.id;
  renderApp();
  const firstInput = document.querySelector('.roster-modal input');
  if (firstInput) firstInput.focus();
}

function closeDecisionRosterModal() {
  if (!state.rosterModal) return;
  state.rosterModal = null;
  renderApp();
}

async function saveAiSettingsForm() {
  const endpointEl = document.getElementById('settings-endpoint');
  const modelEl = document.getElementById('settings-model');
  const keyEl = document.getElementById('settings-api-key');
  const endpoint = endpointEl ? endpointEl.value.trim() : '';
  const model = modelEl ? modelEl.value.trim() : '';
  const apiKey = keyEl ? keyEl.value.trim() : '';
  if (!endpoint) {
    toast('请先填写接口地址。', 'error');
    if (endpointEl) endpointEl.focus();
    return;
  }
  if (!model) {
    toast('请填写模型名称。', 'error');
    if (modelEl) modelEl.focus();
    return;
  }
  try {
    normalizeEndpoint(endpoint);
  } catch (err) {
    toast(err.message || '接口地址格式不正确', 'error');
    if (endpointEl) endpointEl.focus();
    return;
  }
  state.settings = saveSettings({ endpoint, model, apiKey });
  toast('设置已保存', 'success');
  renderApp();
}

async function handleTestAi() {
  const endpointEl = document.getElementById('settings-endpoint');
  const modelEl = document.getElementById('settings-model');
  const keyEl = document.getElementById('settings-api-key');
  const status = document.getElementById('ai-test-status');
  const button = document.querySelector('[data-action="test-ai"]');
  const endpoint = endpointEl ? endpointEl.value.trim() : '';
  const model = modelEl ? modelEl.value.trim() : '';
  const apiKey = keyEl ? keyEl.value.trim() : '';
  if (status) {
    status.textContent = '正在测试连接…';
    status.dataset.tone = 'info';
  }
  if (button) button.disabled = true;
  try {
    await testConnection({ endpoint, apiKey, model });
    if (status) {
      status.textContent = '连接成功，模型可以使用。';
      status.dataset.tone = 'success';
    }
    toast('连接成功', 'success');
  } catch (err) {
    const message = (err && err.message) || '连接失败，请检查接口、Key 和网络。';
    if (status) {
      status.textContent = message;
      status.dataset.tone = 'error';
    }
    toast(message, 'error');
  } finally {
    if (button) button.disabled = false;
  }
}

async function exportBackupFile() {
  const backup = await exportBackup();
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  downloadText(`life-council-backup-${stamp}.json`, JSON.stringify(backup, null, 2), 'application/json;charset=utf-8');
  toast('备份已导出（不包含设置和 API Key）', 'success');
}

async function handleImportFile(file) {
  if (!file) return;
  try {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw new Error('这个文件不是有效的 JSON，无法导入。');
    }
    const count = data && Array.isArray(data.decisions) ? data.decisions.length : 0;
    const ok = await openConfirm({
      title: '导入备份文件？',
      message: `将把备份里的 ${count} 条决策作为新记录追加到本机，不会覆盖已有记录；自定义智囊团也会一并恢复。是否继续？`,
      confirmText: '导入',
    });
    if (!ok) return;
    const result = await importBackup(data);
    state.decisions = await listDecisions();
    state.customRoster = getCustomRoster();
    state.defaultRoster = sanitizeRoster(state.customRoster || DEFAULT_ROSTER);
    toast(`已导入 ${result.imported} 条决策${result.skipped ? `，跳过 ${result.skipped} 条无效记录` : ''}`, 'success');
    renderApp();
  } catch (err) {
    toast((err && err.message) || '导入失败，请检查文件。', 'error');
  } finally {
    const input = document.getElementById('import-file');
    if (input) input.value = '';
  }
}

async function deleteAllDecisionsAction() {
  const ok = await openConfirm({
    title: '删除全部决策记录？',
    message: '这会删除本机全部决策记录，但保留 AI 设置和自定义智囊团。删除后无法恢复，建议先导出备份。',
    confirmText: '删除全部记录',
    danger: true,
  });
  if (!ok) return;
  discardActiveStream();
  await clearDecisions();
  state.decisions = [];
  state.wizard = null;
  state.rosterModal = null;
  toast('已删除全部决策记录', 'success');
  renderApp();
}

async function clearAllDataAction() {
  const ok = await openConfirm({
    title: '清除本机全部数据？',
    message: '会同时清除全部决策记录、AI 设置（含 API Key）和自定义智囊团，且无法恢复。确定要继续吗？',
    confirmText: '清除全部数据',
    danger: true,
  });
  if (!ok) return;
  discardActiveStream();
  await clearAll();
  state.decisions = [];
  state.settings = getSettings();
  state.customRoster = null;
  state.defaultRoster = sanitizeRoster(DEFAULT_ROSTER);
  state.wizard = null;
  state.rosterModal = null;
  state.chatError = null;
  state.chatContent = '';
  state.chatDraft = '';
  toast('已清除本机全部数据', 'success');
  renderApp();
}

async function deleteDecisionAction() {
  const decision = findCurrentDecision(state.route.id);
  if (!decision) return;
  const ok = await openConfirm({
    title: '删除这条决策？',
    message: `“${decision.title}” 及其离线报告、AI 对话都会被删除，无法恢复。`,
    confirmText: '删除',
    danger: true,
  });
  if (!ok) return;
  if (state.chatDecisionId === decision.id) discardActiveStream();
  await deleteDecision(decision.id);
  state.decisions = await listDecisions();
  state.rosterModal = null;
  toast('决策已删除', 'success');
  navigate('#/home');
  renderApp();
}

async function copyDecisionMarkdown() {
  const decision = findCurrentDecision(state.route.id);
  if (!decision) return;
  const md = exportDecisionMarkdown(decision, decision.rosterSnapshot);
  const ok = await copyText(md);
  if (ok) toast('Markdown 已复制', 'success');
  else toast('复制失败，请改用“导出 Markdown”。', 'error');
}

function exportDecisionFile() {
  const decision = findCurrentDecision(state.route.id);
  if (!decision) return;
  const md = exportDecisionMarkdown(decision, decision.rosterSnapshot);
  const safeTitle = String(decision.title || '决策').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
  downloadText(`${safeTitle}.md`, md, 'text/markdown;charset=utf-8');
  toast('Markdown 已导出', 'success');
}

async function toggleActionCheckbox(input) {
  const decision = findCurrentDecision(state.route.id);
  if (!decision) return;
  const id = input.dataset.actionId;
  if (!id) return;
  decision.actionChecks = decision.actionChecks && typeof decision.actionChecks === 'object' ? decision.actionChecks : {};
  decision.actionChecks[id] = Boolean(input.checked);
  decision.updatedAt = Date.now();
  const label = input.closest('.action-item');
  if (label) label.classList.toggle('is-checked', input.checked);
  try {
    await persistDecision(decision);
  } catch (err) {
    toast(err && err.message ? err.message : '保存失败', 'error');
  }
}

async function handleAction(action, target) {
  switch (action) {
    case 'skip-main': {
      const main = document.getElementById('main');
      if (main) main.focus();
      return;
    }
    case 'use-example': {
      const example = EXAMPLES[Number(target.dataset.example)];
      if (!example) return;
      state.wizard = freshWizard({
        description: example.description,
        category: example.category,
        categoryTouched: true,
      });
      navigate('#/decision/new');
      renderApp();
      scrollTop();
      return;
    }
    case 'wizard-category': {
      if (!state.wizard) return;
      state.wizard.category = target.dataset.category || 'generic';
      state.wizard.categoryTouched = true;
      state.wizard.qIndex = 0;
      updateCategoryChipsUI();
      return;
    }
    case 'wizard-back-describe': {
      if (!state.wizard) return;
      captureWizardAnswer();
      state.wizard.step = 'describe';
      renderApp();
      scrollTop();
      return;
    }
    case 'wizard-prev': {
      if (!state.wizard) return;
      captureWizardAnswer();
      if (state.wizard.qIndex > 0) state.wizard.qIndex -= 1;
      else state.wizard.step = 'describe';
      renderApp();
      scrollTop();
      return;
    }
    case 'wizard-next':
      await wizardNext();
      return;
    case 'wizard-skip':
      await wizardSkip();
      return;
    case 'switch-tab': {
      const tab = target.dataset.tab === 'ai' ? 'ai' : 'offline';
      state.decisionTab = tab;
      renderApp();
      if (tab === 'ai') scrollChatToBottom();
      scrollTop();
      return;
    }
    case 'start-ai':
      await startAi();
      return;
    case 'stop-ai': {
      if (state.chatController) state.chatController.abort();
      return;
    }
    case 'retry-ai':
      await retryAi();
      return;
    case 'copy-md':
      await copyDecisionMarkdown();
      return;
    case 'export-md':
      exportDecisionFile();
      return;
    case 'delete-decision':
      await deleteDecisionAction();
      return;
    case 'edit-decision-roster':
      openDecisionRosterModal();
      return;
    case 'cancel-decision-roster':
      closeDecisionRosterModal();
      return;
    case 'fill-default-roster':
      fillRosterFields(DEFAULT_ROSTER.map((s) => ({ ...s, prompts: [...s.prompts] })));
      toast('已填入默认四人，点击“保存本决策顾问”生效', 'info');
      return;
    case 'restore-default-roster':
      await restoreDefaultRoster();
      return;
    case 'test-ai':
      await handleTestAi();
      return;
    case 'toggle-key': {
      const el = document.getElementById('settings-api-key');
      if (!el) return;
      const showing = el.type === 'text';
      el.type = showing ? 'password' : 'text';
      target.textContent = showing ? '显示' : '隐藏';
      target.setAttribute('aria-label', showing ? '显示 API Key' : '隐藏 API Key');
      return;
    }
    case 'apply-preset': {
      const preset = AI_PRESETS[Number(target.dataset.preset)];
      if (!preset) return;
      const endpointEl = document.getElementById('settings-endpoint');
      const modelEl = document.getElementById('settings-model');
      if (endpointEl) endpointEl.value = preset.endpoint;
      if (modelEl) modelEl.value = preset.model;
      const status = document.getElementById('ai-test-status');
      if (status) status.textContent = '';
      toast(`已填入 ${preset.label} 预设，记得保存`, 'info');
      return;
    }
    case 'export-backup':
      await exportBackupFile();
      return;
    case 'choose-import': {
      const input = document.getElementById('import-file');
      if (input) input.click();
      return;
    }
    case 'delete-all-decisions':
      await deleteAllDecisionsAction();
      return;
    case 'clear-all-data':
      await clearAllDataAction();
      return;
    case 'install-app': {
      if (!state.installPrompt) {
        toast('当前浏览器没有弹出安装提示，请用浏览器菜单“安装应用”或“添加到主屏幕”。', 'info');
        return;
      }
      const promptEvent = state.installPrompt;
      state.installPrompt = null;
      promptEvent.prompt();
      try {
        await promptEvent.userChoice;
      } catch {
        // 忽略用户取消
      }
      renderApp();
      return;
    }
    default:
  }
}

async function onClick(event) {
  // 点击弹窗遮罩关闭“调整本决策顾问”
  if (
    state.rosterModal &&
    event.target instanceof Element &&
    event.target.matches('[data-overlay="decision-roster"]')
  ) {
    closeDecisionRosterModal();
    return;
  }
  const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!target) return;
  const action = target.dataset.action;
  if (!action) return;
  if (target.tagName === 'A' || target.tagName === 'BUTTON') {
    if (action !== 'skip-main') event.preventDefault();
  }
  try {
    await handleAction(action, target);
  } catch (err) {
    console.error('[life-council] action failed:', err);
    toast((err && err.message) || '操作没有完成，请重试。', 'error');
  }
}

async function onSubmit(event) {
  const form = event.target instanceof Element ? event.target.closest('form[data-form]') : null;
  if (!form) return;
  event.preventDefault();
  const formType = form.dataset.form;
  try {
    if (formType === 'wizard-describe') await startWizardFromDescribe();
    else if (formType === 'roster') await saveDefaultRosterForm();
    else if (formType === 'decision-roster') await saveDecisionRosterForm();
    else if (formType === 'chat') await sendChat();
    else if (formType === 'settings-ai') await saveAiSettingsForm();
  } catch (err) {
    console.error('[life-council] form submit failed:', err);
    toast((err && err.message) || '提交失败，请检查输入后重试。', 'error');
  }
}

function onChange(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.name === 'wizard-answer' && target.type === 'radio' && state.wizard) {
    const q = currentQuestion();
    if (q) {
      state.wizard.answers[q.id] = {
        value: target.value,
        label: target.dataset.optionLabel || target.value,
      };
      document.querySelectorAll('.choice').forEach((label) => {
        const input = label.querySelector('input[name="wizard-answer"]');
        label.classList.toggle('is-selected', Boolean(input && input.checked));
      });
    }
    return;
  }
  if (target.matches('input[data-action="toggle-action"]')) {
    toggleActionCheckbox(target).catch((err) => toast((err && err.message) || '保存失败', 'error'));
    return;
  }
  if (target.id === 'import-file') {
    const file = target.files && target.files[0];
    handleImportFile(file);
  }
}

function onInput(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.id === 'wizard-description' && state.wizard) {
    state.wizard.description = target.value;
    if (!state.wizard.categoryTouched) {
      state.wizard.category = detectCategory(target.value);
      updateCategoryChipsUI();
    }
    return;
  }
  if (target.id === 'wizard-title' && state.wizard) {
    state.wizard.title = target.value;
    return;
  }
  if (target.id === 'wizard-answer-number' || target.id === 'wizard-answer-text') {
    updateWizardAnswerFromInput(target);
    return;
  }
  if (target.id === 'chat-input') {
    state.chatDraft = target.value;
  }
}

function onKeyDown(event) {
  if (event.key === 'Escape' && state.rosterModal) {
    event.preventDefault();
    closeDecisionRosterModal();
    return;
  }
  const target = event.target;
  if (target instanceof Element && target.id === 'chat-input' && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    const form = target.closest('form');
    if (form && typeof form.requestSubmit === 'function') form.requestSubmit();
    else if (form) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }
}

function onHashChange() {
  const next = parseRoute();
  // 离开正在推演的决策页面时中止请求；已生成的部分会在 runChat 中保存。
  abandonChatOnLeave(next);
  if (next.name === 'new') {
    if (!state.wizard || state.wizard.editingId) state.wizard = freshWizard();
  } else if (next.name === 'edit') {
    if (!state.wizard || state.wizard.editingId !== next.id) loadWizardForEdit(next.id);
  } else {
    state.wizard = null;
  }
  state.rosterModal = null;
  renderApp();
  scrollTop();
}

async function init() {
  if (typeof document !== 'undefined') {
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('keydown', onKeyDown);
  }
  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.installPrompt = event;
    if (state.route.name === 'settings') renderApp();
  });
  window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    toast('已安装到桌面', 'success');
    if (state.route.name === 'settings') renderApp();
  });
  try {
    const [decisions, settings, customRoster] = await Promise.all([
      listDecisions(),
      Promise.resolve(getSettings()),
      Promise.resolve(getCustomRoster()),
    ]);
    state.decisions = decisions;
    state.settings = settings;
    state.customRoster = customRoster;
    state.defaultRoster = sanitizeRoster(customRoster || DEFAULT_ROSTER);
    state.ready = true;
  } catch (err) {
    console.error('[life-council] init failed:', err);
    state.ready = true;
    state.loadError = (err && err.message) || '加载失败';
    toast('读取本机数据时遇到问题，部分功能可能不可用。', 'error');
  }
  if (!location.hash) {
    try {
      history.replaceState(null, '', '#/home');
    } catch {
      // 某些环境不能 replaceState，直接按默认路由渲染
    }
  }
  window.__app = {
    state,
    getRoute: () => parseRoute(),
    render: renderApp,
    navigate,
  };
  renderApp();
}

init();
