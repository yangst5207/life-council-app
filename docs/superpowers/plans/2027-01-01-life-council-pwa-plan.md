# 人生选择智囊团 PWA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `personal-advisory-council` Skill 变成一个手机和电脑都能安装、无 API Key 也可离线整理、填入 DeepSeek Key 后可 AI 推演的 GitHub Pages PWA。

**Architecture:** 零构建原生 HTML/CSS/ES Modules 纯静态应用；`offline-engine.js` 是无副作用的规则/题库/报告/导出核心，`ai.js` 负责浏览器直连 OpenAI 兼容接口与 SSE 流式解析，`db.js` 用 IndexedDB 存决策、localStorage 存设置，`app.js` 做 hash 路由与页面渲染；`sw.js` 预缓存全部 shell 资源。数据只存在设备浏览器。

**Tech Stack:** HTML5、CSS custom properties、原生 ES Modules、IndexedDB、localStorage、Service Worker、Web App Manifest、Node 内置测试运行器（`node --test`）、Python Pillow（只用于生成图标）、GitHub Pages。

**Spec:** `docs/superpowers/specs/2027-01-01-life-council-pwa-design.md`

## Global Constraints

- 目标目录：`E:\图片生成\personal-advisory-council-app\`；GitHub Pages 可能部署在子路径 `/<repo>/`，所有静态资源使用相对路径，路由使用 `#/...` hash。
- 零第三方运行时依赖、零 CDN、零外部字体；不引入 npm 包或构建步骤；运行时只有 HTML/CSS/ES Modules。
- 默认顾问固定四席：曹操（resources 资源与权责）、诸葛亮（path 路径与条件）、马斯克（options 选项与验证）、巴菲特（cost 长期代价）。
- 离线模式绝不调用模型、不编造概率、票数、名言；界面必须标注“离线规则整理 · 不是 AI 推演”。
- API Key 只能保存在当前浏览器 localStorage，不能写进代码仓库、导出 JSON、URL 或日志；发给 AI 的请求只能发往用户设置的 endpoint。
- 每个决策创建时保存 roster 快照；改默认名单不影响旧决策。备份含 decisions + 自定义默认 roster，不含设置/Key；“删除全部记录”只删决策，“清除本机全部数据”删除决策 + 自定义默认 roster + AI 设置/Key；导入只追加新 id，不覆盖。
- 换人时不联网检索；新顾问方法由用户填写，留空必须显示“未提供方法资料，仅占位”；私人亲友不编造口吻。
- 测试命令用 `NODE=/c/Users/admin/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe`。

## Review Focus

1. **没有 API Key 的首次使用**：用户打开 App 后不应被设置页拦住，能完成“描述→问答→整理报告→历史→导出”的完整离线闭环。
2. **GitHub Pages 子路径与离线刷新**：https://user.github.io/repo/ 下 manifest、icons、SW 作用域、hash 深链、断网后刷新都要正常；不能出现绝对 `/js/...` 路径导致 404。
3. **不可信文本渲染**：用户输入、AI 返回、导入 JSON、自定义顾问名里的 `<script>`、事件属性必须被转义；Markdown 链接只用 http(s)/mailto，不允许 javascript:。
4. **数据生命周期与快照**：刷新后草稿/回答/AI 对话/行动勾选都在；修改默认顾问不改旧决策；清空范围严格区分；导入重复数据不覆盖。
5. **手机端与流式边界**：390px 宽度无横向溢出、按钮可点、底部安全区正确；AI 流在分块边界、网络中断、用户点停止、401/402/429 时都给出可理解状态且不丢失已有内容。

---

### Task 1: 项目骨架、静态服务、图标与基础 PWA 外壳

**Files:**
- Create: `index.html`, `css/styles.css`, `manifest.webmanifest`, `sw.js`, `.nojekyll`, `favicon.svg`
- Create: `scripts/serve.mjs`, `scripts/make_icons.py`
- Create: `icons/icon-192.png`, `icons/icon-512.png`, `icons/maskable-512.png`, `icons/apple-touch-icon.png`
- Test: 本地服务 HTTP 检查与手动页面加载

**Interfaces:**
- `scripts/serve.mjs`: `node scripts/serve.mjs [port]` 监听 `127.0.0.1`，MIME 支持 `.html/.css/.js/.mjs/.json/.webmanifest/.png/.svg/.ico`，目录默认 `index.html`，未知路径 404。
- `index.html` 提供 `<div id="app">`、`<script type="module" src="./js/app.js">`、manifest、图标与 iOS meta。

- [ ] **Step 1:** 写 `scripts/serve.mjs` 和最小可加载的 `index.html`，运行本地服务，用 `curl -sI` 确认 `200` 与 `Content-Type: text/html`；确认不存在的资源返回 404。
- [ ] **Step 2:** 运行 Python 图标脚本生成四张 PNG（深蓝底、四色罗盘/星芒、中文“智”或抽象符号；用本机 `msyhbd.ttc` 字体），确认尺寸分别为 192、512、512、180。
- [ ] **Step 3:** 写 `manifest.webmanifest`（`name` 人生选择智囊团、`short_name` 智囊团、`start_url:"."`/`"./"`、`scope:"./"`、`display:"standalone"`、`theme_color/background_color:"#071018"`、192/512/maskable 图标、`lang:"zh-CN"`）与最小 `sw.js`、`.nojekyll`、`favicon.svg`。
- [ ] **Step 4:** 验证 manifest 是合法 JSON，index 内所有资源为相对路径；截图确认页面外壳可打开。

### Task 2: 离线引擎——题库、分类、规则、报告、导出、导入校验（TDD）

**Files:**
- Create: `js/offline-engine.js`
- Test: `tests/offline-engine.test.mjs`

**Interfaces:**
- 导出：`DIMENSIONS`（`{ resources:'资源与权责', path:'路径与条件', options:'选项与验证', cost:'长期代价' }`）。
- `DEFAULT_ROSTER: RosterSlot[]`，每项 `{ id, name, title, dimension, glyph, accent, coreQuestion, prompts: string[], notes: string, isCustom?: boolean }`；默认顺序曹操/诸葛亮/马斯克/巴菲特。
- `CATEGORIES: {id,label,emoji,keywords}[]`，id 为 `career|venture|spend|study|generic`。
- `detectCategory(text): string`（关键词命中最多者，平手/无命中返回 `generic`）。
- `getQuestions(categoryId): Question[]`，每类 5–6 题，覆盖全部四个 dimension；`Question = { id, dimension, type:'single'|'yesno'|'number'|'text', prompt, hint?, options?: {value,label}[], min?, max?, unit?, placeholder? }`。
- 答案存储为 `answers[qid] = { value: string, label: string }`；数字题 `value` 为数字字符串并从 `{value,label}` 读取，未知/跳过统一存 `{ value:'unsure', label:'不确定 / 先跳过' }`。
- `buildReport(decision, roster): Report`，其中 `Report = { stage:{code:'pause'|'validate'|'small_step', label, summary, reasons:string[]}, flags:{level:'high'|'medium'|'info', dimension, text:string}[], unknowns:{qid, prompt, dimension}[], perspectives:{slotId, name, title, dimension, facts:{prompt,answer}[], prompts:string[], customNote?:string}[], actions:{id,text}[], review:{when, exit} }`。
- `createInitialMessage(decision): string`（给 AI 的 first user message，含困境、类型、全部问答/未答）。
- `exportDecisionMarkdown(decision, roster): string`（含日期、类型、困境、问答、离线整理：阶段判断/红旗/待核实/四视角/下一步/复盘条件、AI 对话全文；不出现任何设置或 Key）。
- `validateBackup(data): { decisions: Decision[], customRoster: RosterSlot[]|null, skippedInvalid: number }`，要求 `data.schemaVersion===1` 且 `Array.isArray(data.decisions)`，否则抛 `Error('备份文件格式不正确')`；无效条目跳过并计数，不污染数据。
- `makeDecision(input): Decision`、`withNewIds(decisions, makeId): Decision[]`（导入追加用；克隆并分配新 id，保留内部字段）。
- `sanitizeRoster(roster): RosterSlot[]`（必须四席、dimension 唯一且顺序固定；非法回退默认）。

- [ ] **Step 1:** 先写 `tests/offline-engine.test.mjs`，至少覆盖：
  - `detectCategory('想转行，但怕收入下降') === 'career'`，`detectCategory('朋友拉我合伙开店') === 'venture'`，`detectCategory('家里要换车，预算二十万') === 'spend'`，`detectCategory('想读一个两年的硕士') === 'study'`，普通文本 `'要不要搬家' === 'generic'`。
  - 五个分类题库都有 5–6 题、id 唯一、覆盖四个 dimension；每个 `single/yesno` 题有选项。
  - 职业高风险（新方向只知道听说 `career_understanding=heard`、`career_test=no`、`career_runway='2'`）→ `stage.code==='pause'`，`flags` 含“应急储备不足 3 个月”。
  - 职业条件基本具备（`deep`/`yes`/`runway:'12'`/`drop:'none'`）→ `stage.code==='small_step'`；全部未答 → `stage.code==='validate'` 且 `unknowns.length>=3`。
  - 创业（`stake:'over'`、`loss:'cannot'`、`validate:'no'`）→ `pause`；`stake:'low'`、`loss:'fine'`、`role:'side'`、`partner:'tested_clear'`、`validate:'yes'` → `small_step`。
  - 大额支出（`emergency:'1'`、`finance:'debt'`）→ `pause`；学习（`cost:'high'`、`quit:'no_exit'`）→ `pause`。
  - 替换第四席为 `{id:'munger',name:'查理·芒格',title:'长期代价',dimension:'cost',...}` 时报告第四张卡 `name` 为新名字且仍为 4 张；修改默认 roster 后旧 `decision.rosterSnapshot` 不变（由 app 保留）。
  - 导出 Markdown 含“离线规则整理”“四个视角”“下一步”和用户原文，不含测试 API key 字段；`validateBackup` 拒绝 `schemaVersion!==1`，坏条目计入 `skippedInvalid`；`withNewIds` 不修改原数组 id；`sanitizeRoster` 对缺席/重复维度回退默认。
- [ ] **Step 2:** 用 `NODE --test tests/offline-engine.test.mjs` 运行，确认因模块/函数不存在而失败。
- [ ] **Step 3:** 实现 `js/offline-engine.js`：分类关键词、五套 5–6 题题库、规则（阈值：职业储备 <3 个月为 high、3–5 个月为 medium；创业 stake over/loss cannot/validate no 为 high；支出花完后应急金 <3 个月或需借钱分期 high；学习 cost high 等），四视角 `facts` 由同 dimension 的已回答问题生成，`prompts` 来自 roster，行动按分类/高风险/缺失条件生成 1–3 条，复盘条件固定含“关键前提被证伪或承受力恶化就暂停”。
- [ ] **Step 4:** 重跑测试直到全部 PASS；如有规则口径变化，先改测试期望再改实现。

**题库要点（实现时按此写入）：**
- career（6）：`career_reason`(path single：离开公司/反感行业/追求成长/说不清)、`career_understanding`(options single：deep/talked/heard/unsure)、`career_transfer`(resources text：能带走的经验作品人脉资金)、`career_test`(options yesno：能否不辞职先试)、`career_runway`(cost number：储备可覆盖月数，0–120)、`career_drop`(cost single：none/mild/large/severe/unsure)。
- venture（6）：`venture_role`(path single：全职/兼职试水/合伙人/unsure)、`venture_stake`(cost single：low/mid/high/over/unsure)、`venture_loss`(cost single：fine/tight/cannot/unsure)、`venture_partner`(resources single：tested_clear/new_unclear/solo/unsure)、`venture_validate`(options single：yes/no/unsure)、`venture_skills`(resources text：已有技能资源客源渠道)。
- spend（6）：`spend_need`(path single：must/important/want/unsure)、`spend_alternative`(options single：yes/no/unsure)、`spend_emergency`(cost number：剩余应急金覆盖月数 0–120)、`spend_finance`(cost single：none/emergency/debt/unsure)、`spend_regret`(cost single：yes/no/unsure)、`spend_resource`(resources text：钱/资源真正由你支配还是需家人共担)。
- study（6）：`study_goal`(path single：career/interest/cert/unsure)、`study_trial`(options single：yes/no/unsure)、`study_time`(resources number：每周小时 0–168)、`study_cost`(cost single：low/mid/high/unsure)、`study_apply`(options text：如何检验学会了)、`study_quit`(cost single：clear/vague/no_exit/unsure)。
- generic（6）：`generic_irreversible`(path single：easy/somewhat/hard/unsure)、`generic_goal`(path text：目标与期限)、`generic_resources`(resources text：真正能调动的资源)、`generic_assumptions`(options single：yes/no/unsure)、`generic_third`(options text：第三条路/更小试验)、`generic_cost`(cost single：fine/tight/cannot/unsure)。

### Task 3: 内置 Skill 内容与 AI 客户端（TDD）

**Files:**
- Create: `scripts/build-assets.mjs`，生成 `js/skill-content.js`
- Create: `js/ai.js`
- Test: `tests/ai.test.mjs`

**Interfaces:**
- `scripts/build-assets.mjs` 读取 `../personal-advisory-council/SKILL.md`，去掉 YAML frontmatter 后以 `export const SKILL_MD = "...";` JSON 转义写入 `js/skill-content.js`（文件头注释说明由脚本生成）；不拷贝用户数据。
- `ai.js` 导出：
  - `normalizeEndpoint(endpoint: string): string`：trim、去尾部 `/`；为空抛 `AiError`；未带 `/chat/completions` 时补 `/chat/completions`。
  - `buildSystemPrompt(roster): string`：`SKILL_MD` + 四个席位的固定功能与当前名单；若某席 `isCustom`/修改过且 `notes` 为空，明确加入“未提供方法资料，仅占位，不得编造其观点/口吻/公开言论”；加入“当前无联网工具，实时信息标待核实”。
  - `testConnection({endpoint,apiKey,model,fetchImpl=fetch}): Promise<{ok:true}>`：POST 非流式 `messages=[{role:'user',content:'只回复：连接成功'}]`、`max_tokens:16,stream:false`，解析 `choices[0].message.content` 或 `choices[0].message.reasoning_content`，任何错误抛 `AiError`。
  - `streamChat({endpoint,apiKey,model,messages,signal,onDelta,fetchImpl=fetch,maxTokens?}): Promise<{content:string}>`：POST `{model,messages,stream:true,temperature:0.6,max_tokens?}`；Header `Authorization: Bearer <key>`、`Content-Type: application/json`、`Accept: text/event-stream`；用 `TextDecoder(...,{stream:true})` 缓冲按 `data:` 行解析 SSE，拼接 `choices[0].delta.content`，遇 `[DONE]` 结束；同时兼容非 SSE `application/json` 响应；每增量调用 `onDelta(text)`；HTTP 非 2xx 读 body 后抛 `AiError`，映射 401“API Key 无效或已过期”、402“账户余额不足”、429“请求太频繁，请稍后再试”，其余带状态码与服务器 message；网络错误转“无法连接 AI 服务，请检查接口地址和网络或浏览器跨域限制”。
  - `AI_ERROR` 或 `AiError` 带 `code`；导出 `AI_PRESETS = [{label:'DeepSeek', endpoint:'https://api.deepseek.com', model:'deepseek-chat'}, {label:'DeepSeek Reasoner', endpoint:'https://api.deepseek.com', model:'deepseek-reasoner'}]`。
- [ ] **Step 1:** 写 `tests/ai.test.mjs` 失败测试：
  - `normalizeEndpoint('https://api.deepseek.com/') === 'https://api.deepseek.com/chat/completions'`；已带路径不重复拼。
  - `buildSystemPrompt(DEFAULT_ROSTER)` 含“四人智囊团”与四个名字；替换第四席且无 notes 时含“未提供方法资料，仅占位”。
  - Mock fetch 返回 ReadableStream 分块 SSE（把 `data: {"choices":[{"delta":{"content":"你"}}]}\n\n...` 在任意字节/多字节边界切开），断言 `streamChat` 返回“你好，先别急”、`onDelta` 收集到增量、请求 URL/headers/body 正确。
  - Mock 401/402/429 与 `fetch` reject，断言 `AiError.code` 及中文提示。
  - `AbortController` 在收到第一个增量后 abort，断言 reject 为 `AbortError` 或 `AiError('aborted')`，已收到的内容不回滚。
  - Mock 非流式 JSON 响应，`streamChat` 也能返回 `choices[0].message.content`。
- [ ] **Step 2:** 运行 `NODE scripts/build-assets.mjs` 生成 `js/skill-content.js`；运行 AI 测试确认先失败。
- [ ] **Step 3:** 实现 `js/ai.js` 的 endpoint、prompt、fetch/SSE/错误处理；不要吞掉 AbortError，不以字符串拼接绕过 `TextDecoder` 的流状态。
- [ ] **Step 4:** 重跑 `NODE --test tests/ai.test.mjs` 至 PASS；再运行全量测试。

### Task 4: 存储层（IndexedDB + localStorage 设置）

**Files:**
- Create: `js/db.js`

**Interfaces:**
- 常量 keys：`SETTINGS_KEY='life-council.settings.v1'`、`ROSTER_KEY='life-council.roster.v1'`；IndexedDB 名 `life-council-db`，store `decisions`，keyPath `id`。
- 导出 async：`openDB(): Promise<IDBDatabase>`；`listDecisions(): Promise<Decision[]>`（按 updatedAt desc）；`getDecision(id)`；`saveDecision(decision)`；`deleteDecision(id)`；`clearDecisions()`；`getSettings(): {endpoint,model,apiKey}`（localStorage，缺省 DeepSeek 预设，解析失败回退默认）；`saveSettings(settings)`；`getCustomRoster(): RosterSlot[]|null`；`saveCustomRoster(roster)`；`clearCustomRoster()`；`exportBackup(): Promise<{schemaVersion:1, exportedAt, decisions, customRoster}>`（绝不读 settings）；`importBackup(data)`（调用 `validateBackup`/`withNewIds` 后 put 新记录，返回 `{imported, skipped}`）；`clearAll(): Promise<void>`（清 decisions + 两个 localStorage key）。
- 数据库不可用（隐私模式等）时降级到内存 Map 并仍可工作，但要在控制台警告；`getSettings` 的 JSON 损坏时不得崩溃。

- [ ] **Step 1:** 实现 `js/db.js`，用原生 `indexedDB` Promise 封装（不使用外部库），包装 `onupgradeneeded`、事务 `oncomplete/onerror/onabort`。
- [ ] **Step 2:** 写一个临时 Node 烟雾脚本检查模块可导入（`getSettings` 在无 localStorage 环境要安全回退）；真正读写交互留给 Task 8 浏览器 E2E 验证。
- [ ] **Step 3:** 检查 `exportBackup` 返回对象键里绝无 `apiKey`/`settings`；`importBackup` 对无效文件抛中文错误且不写库。

### Task 5: 安全 Markdown 渲染与 UI 辅助函数（TDD）

**Files:**
- Create: `js/markdown.js`, `js/ui.js`
- Test: `tests/markdown.test.mjs`

**Interfaces:**
- `markdown.js`: `renderMarkdown(md: string): string` —— 先整体 HTML 转义；支持 `#/##/###` 标题、`**bold**`、`*italic*`、行内/围栏代码、`-`/`1.` 列表、`>` 引用、`---`、普通段落与换行；链接只允许 `http(s):` 与 `mailto:`，输出 `target="_blank" rel="noopener noreferrer"`；不渲染原始 HTML。
- `ui.js`: `escapeHtml(value)`, `toast(message, tone='info')`, `openConfirm({title, message, confirmText, danger}) -> Promise<boolean>`（用原生 `<dialog>` 或自建遮罩，可键盘 Esc 关闭）, `downloadText(filename, text, mime)`, `copyText(text) -> Promise<boolean>`, `navigate(hash)`, `formatDate(ts)`。
- [ ] **Step 1:** 写 `tests/markdown.test.mjs`：XSS 输入 `<script>alert(1)</script>` 和 `<img src=x onerror=alert(1)>` 必须输出转义文本且不含 `<script`/`onerror=` 标签；`**加粗**`、列表、标题、`https://example.com` 链接、`javascript:alert(1)` 不生成 href；空输入返回 `''`。
- [ ] **Step 2:** 运行测试确认失败；实现 `js/markdown.js` 和 `js/ui.js`；重跑 PASS。

### Task 6: 主应用壳、路由、首页、历史、智囊团、设置

**Files:**
- Create: `js/app.js`, `js/views-home.js`（或同文件合理分组）
- Modify: `css/styles.css`, `index.html`

**Interfaces:**
- `app.js` 初始化：加载 store 数据（decisions、settings、customRoster）；初始化 `state = { decisions, settings, customRoster, defaultRoster: sanitizeRoster(customRoster ?? DEFAULT_ROSTER), route, ... }`；监听 `hashchange`；`renderApp()` 写 `#app`。
- 路由：`#/home`（默认）、`#/decision/new`、`#/decision/:id`、`#/advisers`、`#/settings`。
- 首页：问候/标题、主 CTA“新建决策”、三个示例按钮（点击预填描述并跳新建）、最近决策列表（标题、类型、更新时间、AI/离线状态）；空态提示。
- 智囊团页：四张卡展示名称/标签/核心问题/重点/盲点/边界提示；按钮“编辑默认智囊团”“恢复默认”；编辑页表单四行（名称、标题/功能名、方法资料 notes），保存写入 customRoster；修改不留空名；恢复默认二次确认。
- 设置页：AI 连接表单（endpoint、model、key password 输入 + 显示隐藏、测试连接按钮、保存）、状态 toast；安装 PWA 说明（beforeinstallprompt 捕获的“安装到桌面”按钮，iOS 提示 Safari 分享→添加到主屏幕）；数据导出 JSON/导入 JSON（file input、确认、toast 导入数量）；“删除全部记录”“清除本机全部数据”分别二次确认；隐私说明文本；版本与免责声明。
- 移动底部导航四项（首页/新建/智囊团/设置），桌面侧边栏；未保存表单离开前不强制。`app.js` 提供全局 `window.__app` 仅用于测试调试（可选）。

- [ ] **Step 1:** 写首页/导航/设置/智囊团静态渲染与样式，保证 `#/home` 可加载、点击导航切换 hash；手机宽度导航固定底部，桌面 >=960px 变成左侧栏。
- [ ] **Step 2:** 接入 db：启动加载、保存默认 roster、导出/导入、清空；所有用户提供的名称/标题/描述经 `escapeHtml` 插入模板，事件绑定用 `data-action` 委托，避免内联 `onclick` 拼接用户文本。
- [ ] **Step 3:** 实现 toast/confirm dialog，并用本地浏览器手动走通：修改默认 roster 保存后刷新仍在；导出 JSON 后清空再导入恢复数量；确认清空范围。

### Task 7: 新建向导、离线报告页、AI 推演聊天

**Files:**
- Modify: `js/app.js`, `css/styles.css`
- 可能新增: `js/views-decision.js`

**Interfaces:**
- 新建流程状态 `wizard = { description, category, title, step:'describe'|'questions'|'review', qIndex, answers }`；点击“开始补全”自动 `detectCategory`，允许用户改分类，进入题目；每题显示进度 `第 i / n 问`、上一题、跳过/不确定；最后一题后“生成整理报告”创建 decision：`id = 'd_' + Date.now().toString(36) + random`、`rosterSnapshot = deepClone(state.defaultRoster)`、`messages:[]`、`actionChecks:{}`；保存后跳 `#/decision/:id`。
- 已有决策：load by id；顶部标题、类型、时间、返回；两 Tab“离线整理”/“AI 推演”；离线 Tab 用 `buildReport(decision, decision.rosterSnapshot)` 渲染阶段卡、待核实/红旗、四视角、下一步行动（checkbox 绑定 actionChecks 保存）、复盘条件、按钮“继续修改”（回到问卷编辑）、“复制 Markdown”“导出 Markdown”“删除”；“AI 推演”Tab：无 Key 显示引导卡 + 去设置按钮；有 Key 且 `messages.length===0` 显示“让智囊团开始推演”按钮，点击后追加 `createInitialMessage(decision)` 为用户消息并调用 AI；聊天视图气泡（用户右/AI 左），Markdown 渲染 AI；输入框可继续追问，发送按钮、停止生成按钮；每次完成后保存 decision；错误在聊天中显示 `.error-bubble` 并提供重试；请求中禁用重复发送，切走页面 AbortController 中止且保留已完成内容。
- 临时换人：决策详情“调整本决策顾问”打开表单四席，可改名称/说明；保存后写入 `decision.rosterSnapshot`（只影响本决策），提供“恢复为本机默认（新建时）”？至少提供“恢复默认四人”与修改本决策。新决策默认用当前 `state.defaultRoster`。
- 导出按钮调用 `exportDecisionMarkdown(decision, decision.rosterSnapshot)` + `downloadText`；复制用 `copyText`。

- [ ] **Step 1:** 实现新建描述页 + 示例预填、分类 chips、title 自动截取；保存草稿到 localStorage `life-council.wizard.v1`（可选，若加则刷新可恢复）。
- [ ] **Step 2:** 实现逐题向导，所有题型控件（单选 radio 卡片、是/否/不确定按钮、number、text、跳过）；答案写入 answers；上一题回显；最终保存 decision 并进入详情报告。
- [ ] **Step 3:** 实现报告页视图与 action checkbox 持久化、复制/导出/删除、继续修改（复用向导，已有答案预填）。
- [ ] **Step 4:** 实现 AI 设置保存与测试连接、首次推演发送、流式更新、停止、多轮追问、错误 Retry、保存聊天；未配置 Key 的无阻塞引导。
- [ ] **Step 5:** 本地浏览器走通两条完整路径：离线转行 6 问生成报告；在设置填入假 key 测试连接应显示“API Key 无效/无法连接”类错误而不是未捕获异常；清理假 key。

### Task 8: PWA 离线、响应式与安装验收

**Files:**
- Modify: `sw.js`, `manifest.webmanifest`, `css/styles.css`, `index.html`
- Create: `docs/验证记录.md`

- [ ] **Step 1:** 完成 `sw.js`：`CACHE_NAME='life-council-v1'`；`ASSETS` 列出 `./`、`./index.html`、`./manifest.webmanifest`、`./css/styles.css` 及全部 `js/*.js`、`./favicon.svg`、四张 icons；install `cache.addAll(ASSETS)` + `skipWaiting()`；activate 清旧缓存 + `clients.claim()`；fetch 仅处理同源 GET：导航请求 network-first 失败回落 `./index.html`，静态资源 cache-first 回源并写入；跨域请求（AI API）直接网络，不缓存。
- [ ] **Step 2:** 本地服务（端口 4173）在 Edge 浏览器：确认 Service Worker 注册/激活、缓存列表包含所有资源；断网后 reload，首页仍显示；新建/查看离线决策仍可用；无控制台错误。
- [ ] **Step 3:** 手机 390×844 与桌面 1440×900 截图检查：无横向溢出、底部导航不遮挡内容、安全区 padding、文字可读、按钮 >=44px；测试键盘焦点与 Esc 关闭弹窗；`prefers-reduced-motion`。
- [ ] **Step 4:** 验收清单：manifest JSON 合法且图标路径 200；hash 深链刷新正常；导出/导入/清空范围；换人快照；XSS 渲染检查；模拟 API 错误。把实际命令、结果和未测边界（无真实 API Key）写入 `docs/验证记录.md`。

### Task 9: README、部署 GitHub Pages 与上线验证

**Files:**
- Create: `README.md`, 可能 `.github` 无需
- 操作：GitHub 登录后创建公开仓库 `life-council-app` 并推送当前目录（不含任何用户数据/密钥；可初始化 git）。
- Test: 公网 URL `https://<username>.github.io/life-council-app/` 在浏览器和 `curl -I` 验证。

- [ ] **Step 1:** 写 `README.md`：产品说明、功能、本地预览（NODE/ `python -m http.server` 亦可）、测试命令、部署方式、数据与隐私、换人/AI 说明、已知边界（无 API Key 时离线、无跨设备同步、GitHub Pages 国内访问视网络而定）。
- [ ] **Step 2:** 检查工作目录无敏感文件：`git status`、搜索 `sk-`/密钥/个人数据；`.nojekyll` 存在；所有路径相对；`icons/` 完整。
- [ ] **Step 3:** 打开浏览器登录 GitHub（用户扫码/输入完成），创建仓库 `life-council-app`（public），推送默认分支 `main`；在仓库 Settings → Pages 选择 Deploy from a branch: `main` / `(root)`；等待 Pages 构建。
- [ ] **Step 4:** 用公网 URL 验证：页面 200、manifest/icons/sw 200、手机 UA/视口下可操作、Service Worker 激活、离线访问；记录最终 URL 与仓库链接到 `docs/验证记录.md` 和 README。若 GitHub 登录/Pages 不可用，明确报告阻塞，不伪造上线成功。

---

## Self-Review（写完计划后的检查）

- **Spec coverage:** §2 目标 1–6 分别对应 Task 8/7/7/4+6/6+7/8–9；§7 信息架构对应 Task 6–7；§7.3 离线规则对应 Task 2；§7.4 AI 协议对应 Task 3+7；§7.5 换人对应 Task 2+6+7；§7.6 数据备份对应 Task 2+4+6；§9 结构、§10 验证、§13 决定（换人资料、快照、备份范围、导入追加）均在任务中覆盖。
- **Step scan:** 每个测试任务先写失败测试再实现；发现类步骤不写“适当处理”等空话；界面文案/样式留合理自主空间。
- **Type consistency:** `RosterSlot` 的 `dimension`、`Decision.answers`、`buildReport` 字段、`AiError` 在任务间统一；Task 3 的 `streamChat` 参数与 Task 7 调用一致；Task 4 的 `importBackup` 依赖 Task 2 的 `validateBackup`/`withNewIds`。
- **Review Focus:** 5 项分别由 Task 7（无 Key 主路径）、Task 8（子路径/离线）、Task 5（XSS）、Task 4/6/7（快照与清空/导入）、Task 7/8（流式与手机）覆盖测试。
- **Proportion:** 计划聚焦接口、题库关键字段、测试断言和验收，不复写整份实现。
