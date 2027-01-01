/**
 * 人生选择智囊团 — 离线规则引擎（无 DOM / 无网络依赖）。
 * 负责：分类、题库、名单校验、规则整理、AI 首条消息、Markdown 导出、备份校验。
 */

export const DIMENSIONS = Object.freeze({
  resources: '资源与权责',
  path: '路径与条件',
  options: '选项与验证',
  cost: '长期代价',
});

const DIM_ORDER = ['resources', 'path', 'options', 'cost'];

const clone = (value) => JSON.parse(JSON.stringify(value));
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const textOf = (v) => (typeof v === 'string' ? v.trim() : '');

export const DEFAULT_ROSTER = Object.freeze([
  Object.freeze({
    id: 'caocao',
    name: '曹操',
    title: '资源与权责',
    dimension: 'resources',
    glyph: '曹',
    accent: '#e07b5a',
    coreQuestion: '机会之外，我先盘点真正能调动什么？',
    prompts: Object.freeze([
      '哪些资源、能力、人脉和渠道是我真正能调动的？',
      '名义上的职权、合作方和实际控制力匹配吗？',
      '执行的人到位了吗？最弱的一环在哪里？',
    ]),
    notes: '看能力、合作方、可用资源、实际控制力与权责是否匹配；警惕把“认识的人”算成自己的筹码。',
    isCustom: false,
  }),
  Object.freeze({
    id: 'zhuge',
    name: '诸葛亮',
    title: '路径与条件',
    dimension: 'path',
    glyph: '亮',
    accent: '#5ea9ff',
    coreQuestion: '走出这一步之后，后面的路怎么接？',
    prompts: Object.freeze([
      '这一步成立依赖哪些前提条件？',
      '如果没有这些条件，或者关键条件变了，下一步怎么办？',
      '每个阶段用什么信号判断该继续、暂停还是调整？',
    ]),
    notes: '看全局局势、所处位置、发展路径、阶段条件与计划失效点；提醒不要用今天的条件推演三年后的路。',
    isCustom: false,
  }),
  Object.freeze({
    id: 'musk',
    name: '马斯克',
    title: '选项与验证',
    dimension: 'options',
    glyph: '马',
    accent: '#3dd6c6',
    coreQuestion: '除了眼前两个选项，还有没有第三条路？',
    prompts: Object.freeze([
      '目标是真的目标，还是别人给的默认答案？',
      '哪些限制只是假设，哪些才是真实约束？',
      '能不能用更小的成本、更短的时间先验证？',
    ]),
    notes: '看真实目标、事实和假设、替代选项与小规模验证；警惕把“很努力”当成“方向正确”。',
    isCustom: false,
  }),
  Object.freeze({
    id: 'buffett',
    name: '巴菲特',
    title: '长期代价',
    dimension: 'cost',
    glyph: '巴',
    accent: '#e6bb72',
    coreQuestion: '收益之外，最坏的情况我扛得住吗？',
    prompts: Object.freeze([
      '长期价值、机会成本和能力边界分别是什么？',
      '最坏损失能扛住吗？安全余地在哪？',
      '如果三年后回看，今天省下的成本会不会更贵？',
    ]),
    notes: '看长期价值、机会成本、能力边界、损失承受力与安全余地；提醒“不亏钱”和“睡得着”同样重要。',
    isCustom: false,
  }),
]);

export const CATEGORIES = Object.freeze([
  {
    id: 'career',
    label: '换工作 / 转行',
    emoji: '🧭',
    keywords: ['转行', '辞职', '跳槽', '换工作', '换行业', '职业', '工作', '上班', '岗位', '公司', '收入', '老板', '裸辞', '离职', '升职', '加薪'],
  },
  {
    id: 'venture',
    label: '创业 / 合伙',
    emoji: '🚀',
    keywords: ['创业', '合伙', '开店', '开公司', '做生意', '股东', '加盟', '融资', '股份', '品牌', '客户', '启动资金'],
  },
  {
    id: 'spend',
    label: '大额支出',
    emoji: '⚖️',
    keywords: ['买房', '换车', '买车', '预算', '大额', '支出', '贷款', '装修', '消费', '购买', '租房', '首付', '月供', '价格', '多少钱'],
  },
  {
    id: 'study',
    label: '长期学习',
    emoji: '📚',
    keywords: ['硕士', '读研', '留学', '课程', '学习', '进修', '博士', '考证', '学历', '培训', '上课', '读书', '学位', 'MBA'],
  },
  { id: 'generic', label: '其他重大选择', emoji: '🧩', keywords: [] },
]);

const opt = (value, label) => ({ value, label });
const YES_NO = [
  opt('yes', '能 / 可以'),
  opt('no', '不能 / 没有'),
  opt('unsure', '不确定 / 先跳过'),
];
const UNSURE_OPT = opt('unsure', '不确定 / 先跳过');

const QUESTIONS = {
  career: [
    {
      id: 'career_reason',
      dimension: 'path',
      type: 'single',
      critical: false,
      prompt: '你现在最想离开的是什么？',
      hint: '先分清：是这家公司不合适，还是整个方向都不想要了。',
      options: [
        opt('stay_role', '只是这家公司、领导或岗位不合适'),
        opt('industry', '整个行业或职业方向都不想要了'),
        opt('growth', '想更快成长，或者获得更高收入'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'career_understanding',
      dimension: 'options',
      type: 'single',
      critical: true,
      prompt: '你对新方向的实际了解有多少？',
      hint: '不是“听过别人说”，而是你真正接触过多少。',
      options: [
        opt('deep', '做过相关项目，或长期研究过'),
        opt('talked', '和行内人聊过，但没亲自做过'),
        opt('heard', '只听说过或看过网上的说法'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'career_transfer',
      dimension: 'resources',
      type: 'text',
      critical: false,
      prompt: '你已有的经验、作品、人脉或资金，哪些能带过去？',
      hint: '写具体一点：能拿得出手的作品、客户、证书、存款都算。',
      placeholder: '例如：有 3 年项目管理经验、带过 5 人团队、有 6 个月存款…',
    },
    {
      id: 'career_test',
      dimension: 'options',
      type: 'yesno',
      critical: true,
      prompt: '能不能先不辞职，用兼职、项目或课程小范围验证？',
      options: [
        opt('yes', '可以，有具体办法'),
        opt('no', '很难，必须辞职后才能试'),
        opt('unsure', '不确定 / 先跳过'),
      ],
    },
    {
      id: 'career_runway',
      dimension: 'cost',
      type: 'number',
      critical: true,
      prompt: '如果收入下降或中断，现有储蓄能覆盖基本生活几个月？',
      hint: '只算基本生活费：房租房贷、吃饭、交通、保险、家庭固定支出。',
      min: 0,
      max: 120,
      unit: '个月',
      placeholder: '例如 6',
    },
    {
      id: 'career_drop',
      dimension: 'cost',
      type: 'single',
      critical: true,
      prompt: '新方向起步期，你预估收入可能下降多少？',
      options: [
        opt('none', '基本不降，或略有上升'),
        opt('mild', '下降 20% 以内'),
        opt('large', '下降 20%–50%'),
        opt('severe', '下降超过 50%，或短期归零'),
        UNSURE_OPT,
      ],
    },
  ],
  venture: [
    {
      id: 'venture_role',
      dimension: 'path',
      type: 'single',
      critical: true,
      prompt: '你准备以什么方式参与？',
      options: [
        opt('founder_fulltime', '全职创业 / 当大股东'),
        opt('side', '先兼职 / 副业试水'),
        opt('partner', '作为合伙人出资或出力'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'venture_stake',
      dimension: 'cost',
      type: 'single',
      critical: true,
      prompt: '需要投入的资金，占你可支配积蓄的比例是？',
      hint: '包括现金、押金、装修、进货，以及你愿意追加的钱。',
      options: [
        opt('low', '10% 以内'),
        opt('mid', '10%–30%'),
        opt('high', '30%–50%'),
        opt('over', '超过 50%，或要借钱、抵押'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'venture_loss',
      dimension: 'cost',
      type: 'single',
      critical: true,
      prompt: '如果这笔钱全部损失，会影响基本生活和家庭责任吗？',
      options: [
        opt('fine', '扛得住，不影响基本生活'),
        opt('tight', '会很紧，但还能撑'),
        opt('cannot', '扛不住'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'venture_partner',
      dimension: 'resources',
      type: 'single',
      critical: true,
      prompt: '合伙人之间：一起共事过吗？分工、出资、决策权、退出写清了吗？',
      options: [
        opt('tested_clear', '合作过，而且书面写清了'),
        opt('new_unclear', '新搭档，或者还没谈清'),
        opt('solo', '没有合伙人，我自己做'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'venture_validate',
      dimension: 'options',
      type: 'yesno',
      critical: true,
      prompt: '正式投入前，有没有低成本验证需求的办法？',
      hint: '比如先试卖、预售、小范围试运营、找真实付费客户。',
      options: [
        opt('yes', '有：先小范围试卖 / 试运营 / 找真实付费客户'),
        opt('no', '没有，只能先投钱再说'),
        opt('unsure', '不确定 / 先跳过'),
      ],
    },
    {
      id: 'venture_skills',
      dimension: 'resources',
      type: 'text',
      critical: false,
      prompt: '你在这个方向已有的技能、资源、客源或渠道是什么？',
      placeholder: '例如：做过 2 年销售、有 50 个老客户、认识供应商…',
    },
  ],
  spend: [
    {
      id: 'spend_need',
      dimension: 'path',
      type: 'single',
      critical: true,
      prompt: '如果现在不花这笔钱，最直接的后果是什么？',
      options: [
        opt('must', '不花会立刻影响基本生活、安全或健康'),
        opt('important', '能解决长期重要问题，但有替代方案'),
        opt('want', '主要为了体验、面子或提前享受'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'spend_alternative',
      dimension: 'options',
      type: 'yesno',
      critical: true,
      prompt: '有没有更便宜的替代方案，比如租用、买小规格或二手？',
      options: [
        opt('yes', '有，而且能满足大部分需求'),
        opt('no', '仔细想过，没有'),
        opt('unsure', '不确定 / 先跳过'),
      ],
    },
    {
      id: 'spend_emergency',
      dimension: 'cost',
      type: 'number',
      critical: true,
      prompt: '花掉这笔钱后，剩下的应急储备还能覆盖几个月基本支出？',
      min: 0,
      max: 120,
      unit: '个月',
      placeholder: '例如 6',
    },
    {
      id: 'spend_finance',
      dimension: 'cost',
      type: 'single',
      critical: true,
      prompt: '这笔钱需要动用应急金、借钱、分期或长期投资吗？',
      options: [
        opt('none', '不用，完全不影响'),
        opt('emergency', '会动到一部分应急金或长期投资'),
        opt('debt', '需要借钱或长期分期'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'spend_regret',
      dimension: 'cost',
      type: 'yesno',
      critical: true,
      prompt: '如果三个月后发现自己并不需要它，能承受这个损失吗？',
      options: [
        opt('yes', '能承受'),
        opt('no', '会明显心疼，影响生活'),
        opt('unsure', '不确定 / 先跳过'),
      ],
    },
    {
      id: 'spend_resource',
      dimension: 'resources',
      type: 'text',
      critical: false,
      prompt: '这笔开销要动用的钱，真正由你支配吗？还是需要家人共同承担？',
      placeholder: '例如：全部是自己存款 / 需要和伴侣一起还月供…',
    },
  ],
  study: [
    {
      id: 'study_goal',
      dimension: 'path',
      type: 'single',
      critical: true,
      prompt: '你希望学完解决什么具体问题？',
      options: [
        opt('career', '换工作 / 升职 / 接项目'),
        opt('interest', '兴趣和长期成长'),
        opt('cert', '拿证书 / 学历 / 资格'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'study_trial',
      dimension: 'options',
      type: 'yesno',
      critical: true,
      prompt: '报名前能不能先试学一节、一个模块或读读教材？',
      options: YES_NO,
    },
    {
      id: 'study_time',
      dimension: 'resources',
      type: 'number',
      critical: true,
      prompt: '每周你能稳定投入多少小时？',
      hint: '按真实日程算，不要按“理想中很自律的自己”算。',
      min: 0,
      max: 168,
      unit: '小时',
      placeholder: '例如 5',
    },
    {
      id: 'study_cost',
      dimension: 'cost',
      type: 'single',
      critical: true,
      prompt: '学费加时间成本，会影响你的应急金、基本生活或家庭时间吗？',
      options: [
        opt('low', '轻松承担，基本没影响'),
        opt('mid', '有压力，但不影响基本生活'),
        opt('high', '会影响应急金、基本生活，或严重挤占家庭时间'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'study_apply',
      dimension: 'options',
      type: 'text',
      critical: false,
      prompt: '学完后，你准备用什么作品、项目或场景检验自己真的学会了？',
      placeholder: '例如：做出一个能上线的作品 / 用新技能完成工作里的一个项目…',
    },
    {
      id: 'study_quit',
      dimension: 'cost',
      type: 'single',
      critical: true,
      prompt: '如果学了 4 周发现不适合，你的退出条件是什么？',
      options: [
        opt('clear', '已经想好何时停、如何退费或调整'),
        opt('vague', '还没想清楚，但知道可以停'),
        opt('no_exit', '已经全款且不能退，只能硬着头皮学完'),
        UNSURE_OPT,
      ],
    },
  ],
  generic: [
    {
      id: 'generic_irreversible',
      dimension: 'path',
      type: 'single',
      critical: true,
      prompt: '这个决定如果选错，有多难回头？',
      options: [
        opt('easy', '很容易调整（可逆）'),
        opt('somewhat', '要付一些代价才能回头'),
        opt('hard', '几乎不可逆，比如辞职、搬家、大额投入'),
        UNSURE_OPT,
      ],
    },
    {
      id: 'generic_goal',
      dimension: 'path',
      type: 'text',
      critical: false,
      prompt: '你最想通过这个决定得到什么？期限是什么时候？',
      placeholder: '例如：想在未来一年内拥有更自由的工作方式…',
    },
    {
      id: 'generic_resources',
      dimension: 'resources',
      type: 'text',
      critical: false,
      prompt: '你手里真正能调动的资源是什么？',
      hint: '包括时间、钱、人脉、能力，以及能帮你分担的人。',
      placeholder: '例如：每周 10 小时空闲、有 3 个月存款、伴侣支持…',
    },
    {
      id: 'generic_assumptions',
      dimension: 'options',
      type: 'yesno',
      critical: true,
      prompt: '你最担心或最依赖的那个前提，有没有办法先小范围验证？',
      options: [
        opt('yes', '有，能先试一下'),
        opt('no', '没有，只能直接赌'),
        opt('unsure', '不确定 / 先跳过'),
      ],
    },
    {
      id: 'generic_third',
      dimension: 'options',
      type: 'text',
      critical: false,
      prompt: '除了眼前两个选项，有没有第三条路，或更小的试验？',
      placeholder: '例如：先并行做 3 个月，设一个回头检查的期限…',
    },
    {
      id: 'generic_cost',
      dimension: 'cost',
      type: 'single',
      critical: true,
      prompt: '最坏结果发生时，你能承受吗？会影响谁？',
      options: [
        opt('fine', '能承受，也有备选'),
        opt('tight', '很紧，但还能撑'),
        opt('cannot', '扛不住'),
        UNSURE_OPT,
      ],
    },
  ],
};

/** 从自然语言粗略识别选择类型；命中数最高且唯一才采用，否则 generic。 */
export function detectCategory(text) {
  const source = String(text || '');
  let best = 'generic';
  let bestHits = 0;
  let tied = false;
  for (const cat of CATEGORIES) {
    if (cat.id === 'generic' || !cat.keywords.length) continue;
    let hits = 0;
    for (const kw of cat.keywords) {
      if (source.includes(kw)) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      best = cat.id;
      tied = false;
    } else if (hits > 0 && hits === bestHits) {
      tied = true;
    }
  }
  return bestHits > 0 && !tied ? best : 'generic';
}

export function getQuestions(categoryId) {
  const key = Object.prototype.hasOwnProperty.call(QUESTIONS, categoryId) ? categoryId : 'generic';
  return QUESTIONS[key].map((q) => clone(q));
}

export function categoryLabel(categoryId) {
  return (CATEGORIES.find((c) => c.id === categoryId) || CATEGORIES.find((c) => c.id === 'generic')).label;
}

function defaultRosterClone() {
  return DEFAULT_ROSTER.map((s) => ({ ...s, prompts: [...s.prompts] }));
}

/** 校验并规范化四席名单；缺失/重复维度或其他结构错误都回退默认。 */
export function sanitizeRoster(roster) {
  if (!Array.isArray(roster) || roster.length !== 4) return defaultRosterClone();
  const byDim = new Map();
  for (const item of roster) {
    if (!isObject(item) || !DIM_ORDER.includes(item.dimension) || byDim.has(item.dimension)) {
      return defaultRosterClone();
    }
    byDim.set(item.dimension, item);
  }
  const result = [];
  for (const dim of DIM_ORDER) {
    const item = byDim.get(dim);
    const def = DEFAULT_ROSTER.find((s) => s.dimension === dim);
    if (!item || !textOf(item.name)) return defaultRosterClone();
    const name = textOf(item.name);
    const prompts = Array.isArray(item.prompts)
      ? item.prompts.map((p) => String(p || '').trim()).filter(Boolean)
      : [];
    const isCustom = item.isCustom === true;
    result.push({
      id: textOf(item.id) || def.id,
      name,
      title: textOf(item.title) || def.title,
      dimension: dim,
      glyph: textOf(item.glyph) ? Array.from(textOf(item.glyph)).slice(0, 2).join('') : Array.from(name)[0],
      accent: textOf(item.accent) || def.accent,
      coreQuestion: textOf(item.coreQuestion) || def.coreQuestion,
      prompts: prompts.length ? prompts : [...def.prompts],
      notes: typeof item.notes === 'string' ? item.notes.trim() : isCustom ? '' : def.notes,
      isCustom,
    });
  }
  return result;
}

function generateId() {
  return `d_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function deriveTitle(description) {
  const line = String(description || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || '未命名决策';
  return line.length > 26 ? `${line.slice(0, 26)}…` : line;
}

function normalizeAnswers(raw) {
  if (!isObject(raw)) return {};
  const result = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!isObject(value)) continue;
    if (value.value === undefined || value.value === null) continue;
    result[key] = {
      value: String(value.value),
      label: value.label === undefined || value.label === null ? String(value.value) : String(value.label),
    };
  }
  return result;
}

export function makeDecision(input = {}) {
  const description = String(input.description || '').trim();
  const category = Object.prototype.hasOwnProperty.call(QUESTIONS, input.category)
    ? input.category
    : detectCategory(description);
  const now = Date.now();
  return {
    id: generateId(),
    title: textOf(input.title) || deriveTitle(description),
    description,
    category,
    answers: normalizeAnswers(input.answers),
    rosterSnapshot: sanitizeRoster(input.rosterSnapshot || DEFAULT_ROSTER),
    messages: [],
    actionChecks: {},
    createdAt: Number.isFinite(Number(input.createdAt)) ? Number(input.createdAt) : now,
    updatedAt: Number.isFinite(Number(input.updatedAt)) ? Number(input.updatedAt) : now,
  };
}

function normalizeDecision(raw) {
  const description = String(raw.description || '').trim();
  const category = Object.prototype.hasOwnProperty.call(QUESTIONS, raw.category)
    ? raw.category
    : detectCategory(description);
  const created = Number(raw.createdAt);
  const updated = Number(raw.updatedAt);
  const messages = Array.isArray(raw.messages)
    ? raw.messages
        .filter((m) => isObject(m) && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .map((m) => ({ role: m.role, content: m.content }))
    : [];
  const actionChecks = {};
  if (isObject(raw.actionChecks)) {
    for (const [k, v] of Object.entries(raw.actionChecks)) actionChecks[String(k)] = Boolean(v);
  }
  return {
    id: String(raw.id),
    title: textOf(raw.title) || deriveTitle(description),
    description,
    category,
    answers: normalizeAnswers(raw.answers),
    rosterSnapshot: sanitizeRoster(raw.rosterSnapshot),
    messages,
    actionChecks,
    createdAt: Number.isFinite(created) && created > 0 ? created : Date.now(),
    updatedAt: Number.isFinite(updated) && updated > 0 ? updated : Date.now(),
  };
}

/**
 * 备份校验：返回可用决策与自定义名单，坏条目跳过；整体格式错误抛中文 Error。
 */
export function validateBackup(data) {
  if (!isObject(data) || data.schemaVersion !== 1 || !Array.isArray(data.decisions)) {
    throw new Error('备份文件格式不正确');
  }
  const decisions = [];
  let skippedInvalid = 0;
  for (const item of data.decisions) {
    const looksValid =
      isObject(item) &&
      typeof item.id === 'string' &&
      item.id.trim() !== '' &&
      typeof item.description === 'string' &&
      item.description.trim() !== '' &&
      (item.answers === undefined || isObject(item.answers));
    if (!looksValid) {
      skippedInvalid += 1;
      continue;
    }
    decisions.push(normalizeDecision(item));
  }
  let customRoster = null;
  if (Array.isArray(data.customRoster) && data.customRoster.length === 4) {
    const dims = new Set(data.customRoster.map((s) => (isObject(s) ? s.dimension : null)));
    const namesOk = data.customRoster.every((s) => isObject(s) && textOf(s.name));
    if (namesOk && dims.size === 4 && DIM_ORDER.every((d) => dims.has(d))) {
      customRoster = sanitizeRoster(data.customRoster);
    }
  }
  return { decisions, customRoster, skippedInvalid };
}

export function withNewIds(decisions, makeId) {
  const generator = typeof makeId === 'function' ? makeId : () => generateId();
  return (Array.isArray(decisions) ? decisions : []).map((decision, index) => {
    const copy = clone(decision);
    copy.id = String(generator(decision, index));
    copy.updatedAt = Date.now();
    return copy;
  });
}

// ---------------------------------------------------------------------------
// 规则整理
// ---------------------------------------------------------------------------

const STAGE_TEXT = {
  pause: {
    label: '先暂缓不可逆动作',
    summary: '按你目前填写的信息，存在需要优先排除的风险。先把最坏情况和关键缺口处理掉，再决定要不要迈出不可逆的一步。',
  },
  validate: {
    label: '先做小规模验证',
    summary: '按你目前填写的信息，还不足以直接下结论。先补上关键信息，或用低成本的小实验验证最重要的假设。',
  },
  small_step: {
    label: '可以小步推进',
    summary: '按你目前填写的信息，关键条件基本具备。可以小步推进，同时保留复盘节点和退出条件。',
  },
};

function answerValue(answers, qid) {
  const a = answers && answers[qid];
  if (!a || typeof a !== 'object' || a.value === undefined || a.value === null) return null;
  const value = String(a.value);
  return value === '' || value === 'unsure' ? null : value;
}

function answerNumber(answers, qid) {
  const value = answerValue(answers, qid);
  if (value === null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function answerLabel(question, answers) {
  const a = answers && answers[question.id];
  if (!a || typeof a !== 'object') return null;
  if (a.value === undefined || a.value === null) return null;
  if (String(a.value) === 'unsure' || String(a.value) === '') return null;
  let label = a.label === undefined || a.label === null ? String(a.value) : String(a.label);
  if (question.type === 'number' && question.unit && !label.includes(question.unit)) {
    label = `${label} ${question.unit}`;
  }
  return label;
}

function buildPerspectives(roster, questions, answers) {
  return roster.map((slot) => {
    const facts = [];
    for (const q of questions) {
      if (q.dimension !== slot.dimension) continue;
      const label = answerLabel(q, answers);
      if (label !== null) facts.push({ prompt: q.prompt, answer: label });
    }
    const customNote = slot.isCustom
      ? slot.notes || '未提供方法资料，仅占位'
      : undefined;
    return {
      slotId: slot.id,
      name: slot.name,
      title: slot.title,
      dimension: slot.dimension,
      facts,
      prompts: [...slot.prompts],
      ...(customNote ? { customNote } : {}),
    };
  });
}

function buildFlags(category, answers) {
  const flags = [];
  const add = (level, dimension, text) => {
    if (!flags.some((f) => f.text === text)) flags.push({ level, dimension, text });
  };
  const v = (id) => answerValue(answers, id);

  if (category === 'career') {
    const understanding = v('career_understanding');
    if (understanding === 'heard') add('medium', 'options', '对新方向的了解还只停留在听说，先做真实接触再决定');
    else if (understanding === 'talked') add('medium', 'options', '只和行内人聊过还不够，最好亲自做一个小项目验证');
    if (v('career_test') === 'no') add('medium', 'options', '暂时没有不辞职也能试的办法，先找低成本验证路径');
    const runway = answerNumber(answers, 'career_runway');
    if (runway !== null) {
      if (runway < 3) add('high', 'cost', '应急储备不足 3 个月，先别裸辞');
      else if (runway < 6) add('medium', 'cost', '应急储备只有 3–5 个月，缓冲偏薄');
    }
    const drop = v('career_drop');
    if (drop === 'severe') {
      add('high', 'cost', '新方向收入可能下降超过 50% 或短期归零，先按最坏情况做预案');
    } else if (drop === 'large') {
      if (runway !== null && runway < 6) add('high', 'cost', '收入可能下降 20%–50%，而储备不足 6 个月，先别裸辞');
      else add('medium', 'cost', '收入可能下降 20%–50%，要提前准备过渡现金流');
    }
  } else if (category === 'venture') {
    const stake = v('venture_stake');
    if (stake === 'over') add('high', 'cost', '投入超过可支配积蓄的 50% 或需要借钱、抵押，超出可承受范围');
    else if (stake === 'high') add('medium', 'cost', '投入占积蓄 30%–50%，先确认最坏损失能扛住');
    const loss = v('venture_loss');
    if (loss === 'cannot') add('high', 'cost', '最坏损失会影响基本生活和家庭责任，先别投入');
    else if (loss === 'tight') add('medium', 'cost', '最坏损失会让生活很紧，先设止损和备用金');
    if (v('venture_partner') === 'new_unclear') {
      add('medium', 'resources', '合伙分工、出资、决策权、退出还没写清，先谈清再投入');
    }
    if (v('venture_validate') === 'no') add('high', 'options', '没有低成本验证需求的办法，先不要投入大额资金');
  } else if (category === 'spend') {
    const emergency = answerNumber(answers, 'spend_emergency');
    if (emergency !== null) {
      if (emergency < 3) add('high', 'cost', '花完后应急储备不足 3 个月，先提高安全垫');
      else if (emergency < 6) add('medium', 'cost', '花完后应急储备只剩 3–5 个月，安全垫偏薄');
    }
    const finance = v('spend_finance');
    if (finance === 'debt') add('high', 'cost', '需要借钱或长期分期，先别让负债替你做决定');
    else if (finance === 'emergency') add('medium', 'cost', '会动到应急金或长期投资，先确认是否值得');
    if (v('spend_regret') === 'no') add('high', 'cost', '如果三个月后发现不需要，损失会明显影响生活，先冷静 7 天');
    if (v('spend_need') === 'want' && v('spend_alternative') === 'no') {
      add('medium', 'options', '更像改善型需求且没有更便宜的替代，先分清“想要”和“需要”');
    }
  } else if (category === 'study') {
    if (v('study_trial') === 'no') add('medium', 'options', '报名前没有安排试学或试读，先用一节课验证');
    const hours = answerNumber(answers, 'study_time');
    if (hours !== null && hours < 2) add('medium', 'resources', '每周稳定投入不足 2 小时，目标可能很难推进');
    const cost = v('study_cost');
    if (cost === 'high') add('high', 'cost', '学费或时间投入会影响应急金、基本生活或严重挤占家庭时间，先降低投入');
    else if (cost === 'mid') add('medium', 'cost', '学费或时间投入有一定压力，先确认不会挤压基本生活和应急金');
    const quit = v('study_quit');
    if (quit === 'no_exit') add('medium', 'cost', '已经全款且不能退，退出成本太高，开始前先设停损点');
    else if (quit === 'vague') add('medium', 'cost', '退出条件还不明确，开始前先设一个停损点');
  } else {
    const irr = v('generic_irreversible');
    const assumptions = v('generic_assumptions');
    const cost = v('generic_cost');
    if (cost === 'cannot') add('high', 'cost', '最坏结果你扛不住，先暂停不可逆的一步');
    else if (cost === 'tight') add('medium', 'cost', '最坏结果会很紧，先设止损和备选');
    if (assumptions === 'no') {
      if (irr === 'hard') add('high', 'options', '几乎不可逆，又没有先验证关键前提的办法，先别一步到位');
      else add('medium', 'options', '关键前提暂时没有验证办法，先找小范围试验');
    }
  }
  return flags;
}

function buildActions(category, answers, unknowns) {
  const actions = [];
  const add = (id, text) => {
    if (!actions.some((a) => a.id === id)) actions.push({ id, text });
  };
  const v = (id) => answerValue(answers, id);
  if (unknowns.length) {
    add('fill-unknown', `先补上最关键的一条信息：${unknowns[0].prompt}（不确定也可以先写个大概范围）`);
  }

  if (category === 'career') {
    const runway = answerNumber(answers, 'career_runway');
    const understanding = v('career_understanding');
    const test = v('career_test');
    const drop = v('career_drop');
    if (runway !== null && runway < 6) {
      add('cash-safety', '先算清每月基本开支和可动用储备，设一条不裸辞的现金安全线（至少准备 6 个月基本生活费）。');
    }
    if (understanding === 'heard' || understanding === 'talked') {
      add('talk-insiders', '找 3 位在新方向做了至少 1 年的人聊，重点问：每天实际做什么、最难的是什么、什么人不适合。');
    }
    if (test === 'yes') {
      add('micro-test', '用 2–4 周做一个不辞职的小验证：接一个小项目、做一份作品或完成一节试学课，再决定要不要投入更多。');
    } else if (test === 'no') {
      add('find-test', '先找一个不辞职也能做的小验证（兼职项目、短期课程、真实用户访谈），找不到之前先别裸辞。');
    }
    if (drop === 'large' || drop === 'severe' || (runway !== null && runway < 6)) {
      add('transition-budget', '为新方向准备至少 6 个月生活费的过渡预算，或者先谈好过渡期的兼职收入。');
    }
    if (!actions.length) {
      add('small-step-plan', '给自己设一个 30 天小步计划，每周记录一次真实反馈，到期复盘后再决定是否加码。');
    }
  } else if (category === 'venture') {
    const role = v('venture_role');
    const stake = v('venture_stake');
    const loss = v('venture_loss');
    const partner = v('venture_partner');
    const validate = v('venture_validate');
    if (validate === 'no' || validate === 'unsure') {
      add('validate-demand', '投入前先做一周低成本验证：找 5 位真实目标客户，问他们是否愿意付费或预订，而不是只问朋友“好不好”。');
    }
    if (partner === 'new_unclear') {
      add('partner-agreement', '把出资、分工、决策权、分红、退出机制写成 1 页纸，和合伙人逐条确认后再投钱。');
    }
    if (stake === 'high' || stake === 'over' || loss === 'cannot' || loss === 'tight') {
      add('worst-case', '把最坏损失（本金全没、还要补多少钱、多久能恢复）写下来，只投入即使全损也不影响基本生活的金额。');
    }
    if (role === 'founder_fulltime' && (stake === 'over' || loss === 'cannot')) {
      add('runway-buffer', '全职之前先留出至少 6 个月生活费，并设一个明确的止损日期。');
    }
    if (!actions.length) {
      add('small-pilot', '设计一个 2–4 周的小规模试运营，提前写好止损线、预算上限和复盘日期。');
    }
  } else if (category === 'spend') {
    const emergency = answerNumber(answers, 'spend_emergency');
    const finance = v('spend_finance');
    const alt = v('spend_alternative');
    const need = v('spend_need');
    const regret = v('spend_regret');
    if ((emergency !== null && emergency < 6) || (finance && finance !== 'none')) {
      add('cooling-off', '先别下单或签字，给自己 7 天冷静期；把总价、每月真实成本（含维护/利息/机会成本）写在同一张纸上。');
    }
    if (alt === 'no') {
      add('alternatives', '再找一个更便宜的替代方案：租用、买小规格或二手，或者延后 3 个月再买，看看是否仍然需要。');
    }
    if (need === 'want' || regret === 'no') {
      add('budget-exit', '设定预算上限和退出方式（退货期、转卖价），超出预算就不买。');
    }
    if (!actions.length) {
      add('confirm-and-review', '确认预算上限和售后/退货条件，买完后 30 天复盘它是否真的带来了预期价值。');
    }
  } else if (category === 'study') {
    const trial = v('study_trial');
    const hours = answerNumber(answers, 'study_time');
    const cost = v('study_cost');
    const quit = v('study_quit');
    if (trial === 'no') {
      add('trial-lesson', '报名前先试学 1 节或看前两章并做一次小练习；不喜欢就立刻停。');
    }
    if (hours !== null && hours < 2) {
      add('schedule', '先看你的日程表，圈出每周能稳定学习的 2–3 个时段，再决定是否报名。');
    }
    if (cost === 'high' || cost === 'mid' || quit === 'no_exit' || quit === 'vague') {
      add('cost-and-exit', '把总学费加上时间成本算出来，设好 4 周复盘点和退费/退出条件，不要因为已经付费就硬撑。');
    }
    if (!actions.length) {
      add('four-week-check', '先按每周计划学 2 周，第 4 周用一个作品或项目检验是否学会，再决定要不要继续投入。');
    }
  } else {
    const irr = v('generic_irreversible');
    const assumptions = v('generic_assumptions');
    const cost = v('generic_cost');
    if (irr === 'hard') {
      add('split-irreversible', '先找出这个决定里唯一不可逆的部分，把它拆成可撤回的小步骤。');
    }
    if (assumptions === 'no') {
      add('test-assumption', '写下一个你最担心的假设，用 1–2 周做一个几乎不花钱的小实验去验证它。');
    }
    if (cost === 'cannot' || cost === 'tight') {
      add('worst-case', '按最坏情况列出现金、时间和关系上的损失，只推进你扛得住的那部分。');
    }
    if (!actions.length) {
      add('small-step-review', '给自己设一个复盘日期和退出条件，小步推进，不一次押上全部资源。');
    }
  }
  return actions.slice(0, 3);
}

export function buildReport(decision, roster) {
  const safeDecision = decision && typeof decision === 'object' ? decision : {};
  const category = Object.prototype.hasOwnProperty.call(QUESTIONS, safeDecision.category)
    ? safeDecision.category
    : 'generic';
  const answers = isObject(safeDecision.answers) ? safeDecision.answers : {};
  const safeRoster = sanitizeRoster(roster || safeDecision.rosterSnapshot || DEFAULT_ROSTER);
  const questions = getQuestions(category);

  const unknowns = [];
  for (const q of questions) {
    if (!q.critical) continue;
    if (answerValue(answers, q.id) === null) {
      unknowns.push({ qid: q.id, prompt: q.prompt, dimension: q.dimension });
    }
  }

  const flags = buildFlags(category, answers);
  const high = flags.some((f) => f.level === 'high');
  const medium = flags.some((f) => f.level === 'medium');
  const stageCode = high ? 'pause' : medium || unknowns.length > 0 ? 'validate' : 'small_step';
  const reasons = [
    ...flags.filter((f) => f.level === 'high').map((f) => f.text),
    ...flags.filter((f) => f.level === 'medium').map((f) => f.text),
  ];
  if (!reasons.length && unknowns.length) {
    reasons.push(`还有 ${unknowns.length} 个关键问题没有回答，先补齐信息或做小范围验证`);
  }
  if (!reasons.length) reasons.push('关键问题已有答案，目前没有触发高风险信号');

  return {
    stage: { code: stageCode, ...STAGE_TEXT[stageCode], reasons },
    flags,
    unknowns,
    perspectives: buildPerspectives(safeRoster, questions, answers),
    actions: buildActions(category, answers, unknowns),
    review: {
      when: '建议在 7–30 天内复盘一次，或在你设定的答复期限前复盘。',
      exit: '如果关键前提被证伪、现金流或家庭承受力恶化、或验证成本超过你能承受的上限，就暂停并重新评估。',
    },
  };
}

export function createInitialMessage(decision) {
  const category = decision.category && QUESTIONS[decision.category] ? decision.category : 'generic';
  const qs = getQuestions(category);
  const answers = isObject(decision.answers) ? decision.answers : {};
  const roster = sanitizeRoster(decision.rosterSnapshot || DEFAULT_ROSTER);
  const answeredLines = [];
  const unanswered = [];
  for (const q of qs) {
    const label = answerLabel(q, answers);
    if (label !== null) answeredLines.push(`- ${q.prompt}：${label}`);
    else if (q.critical) unanswered.push(q.prompt);
  }
  return [
    '请用「人生选择智囊团」帮我分析下面这个重大选择。',
    '',
    `【选择类型】${categoryLabel(category)}`,
    '【我的处境】',
    String(decision.description || '').trim(),
    '',
    '【我已补充的关键信息】',
    answeredLines.length ? answeredLines.join('\n') : '（暂未补充）',
    '',
    '【还没有回答的关键问题】',
    unanswered.length ? unanswered.map((p) => `- ${p}`).join('\n') : '（无）',
    '',
    '【智囊团名单】',
    roster.map((s) => `${s.name}（${s.title}）`).join('、'),
    '',
    '请按 Skill 的工作方式开始：先检查信息是否足够；如果不足，先一句话复述我的情况，再集中一轮问我 3–6 个最影响判断的短问题（不要逐题盘问）；如果信息足够，就不要重复追问，直接分析。不要编造概率、名言、投票或排名。',
  ].join('\n');
}

function formatDateTime(ts) {
  const date = new Date(Number(ts) || Date.now());
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function exportDecisionMarkdown(decision, roster) {
  const category = decision.category && QUESTIONS[decision.category] ? decision.category : 'generic';
  const expectedRoster = sanitizeRoster(roster || decision.rosterSnapshot || DEFAULT_ROSTER);
  const report = buildReport(decision, expectedRoster);
  const qs = getQuestions(category);
  const answers = isObject(decision.answers) ? decision.answers : {};
  const lines = [];
  lines.push(`# ${decision.title || deriveTitle(decision.description)}`);
  lines.push('');
  lines.push(`- 类型：${categoryLabel(category)}`);
  lines.push(`- 时间：${formatDateTime(decision.createdAt)}`);
  lines.push('');
  lines.push('> 说明：以下“离线规则整理”只依据你填写的信息，按固定规则整理，不是 AI 推演，也不构成医疗、法律或投资建议。');
  lines.push('');
  lines.push('## 我的处境');
  lines.push('');
  lines.push(String(decision.description || '').trim() || '（未填写）');
  lines.push('');
  lines.push('## 问答记录');
  lines.push('');
  for (const q of qs) {
    const a = answers[q.id];
    const label = answerLabel(q, answers);
    const raw = a && a.value === 'unsure' ? '不确定 / 先跳过' : label;
    lines.push(`- **${q.prompt}** ${raw !== null ? raw : '未回答'}`);
  }
  lines.push('');
  lines.push('## 离线规则整理');
  lines.push('');
  lines.push(`### ${report.stage.label}`);
  lines.push('');
  lines.push(report.stage.summary);
  lines.push('');
  if (report.stage.reasons.length) {
    for (const reason of report.stage.reasons) lines.push(`- ${reason}`);
    lines.push('');
  }
  lines.push('### 需要留意 / 待核实');
  lines.push('');
  if (!report.flags.length && !report.unknowns.length) {
    lines.push('- 目前没有触发高风险信号，也没有未回答的关键问题。');
  } else {
    for (const flag of report.flags) {
      lines.push(`- ${flag.level === 'high' ? '【高风险】' : '【留意】'} ${flag.text}`);
    }
    for (const u of report.unknowns) lines.push(`- 【待核实】 ${u.prompt}`);
  }
  lines.push('');
  lines.push('## 四个视角');
  lines.push('');
  for (const p of report.perspectives) {
    lines.push(`### ${p.name} · ${p.title}`);
    lines.push('');
    if (p.customNote) {
      lines.push(`- 顾问资料：${p.customNote}`);
    }
    if (p.facts.length) {
      lines.push('- 你填写的相关信息：');
      for (const fact of p.facts) lines.push(`  - ${fact.prompt}：${fact.answer}`);
    } else {
      lines.push('- 你还没有填写与这个视角直接相关的信息。');
    }
    if (p.prompts.length) {
      lines.push('- 这个视角会继续追问：');
      for (const prompt of p.prompts) lines.push(`  - ${prompt}`);
    }
    lines.push('');
  }
  lines.push('## 下一步行动');
  lines.push('');
  for (const action of report.actions) {
    const checked = decision.actionChecks && decision.actionChecks[action.id] ? 'x' : ' ';
    lines.push(`- [${checked}] ${action.text}`);
  }
  lines.push('');
  lines.push('## 复盘与退出条件');
  lines.push('');
  lines.push(`- 何时复盘：${report.review.when}`);
  lines.push(`- 退出条件：${report.review.exit}`);
  lines.push('');
  lines.push('## AI 对话');
  lines.push('');
  const messages = Array.isArray(decision.messages) ? decision.messages : [];
  if (!messages.length) {
    lines.push('暂无 AI 对话。');
  } else {
    for (const msg of messages) {
      lines.push(`### ${msg.role === 'user' ? '我' : '智囊团'}`);
      lines.push('');
      lines.push(String(msg.content || ''));
      lines.push('');
    }
  }
  lines.push('');
  return lines.join('\n');
}
