# 人生选择智囊团

> 把重大选择放进曹操、诸葛亮、马斯克、巴菲特四重视角里，想清楚再决定。

一个可以离线使用的本地优先网页应用（PWA）。不配置任何 Key 也能完成“选类型 → 补关键信息 → 得到离线分析报告”；想进一步推演时，填入自己的 DeepSeek 或其他 OpenAI 兼容 API Key，即可让四个视角按 Skill 流程流式对话。

> **公网版已上线（GitHub Pages）**：<https://yangst5207.github.io/life-council-app/> · 仓库：<https://github.com/yangst5207/life-council-app>。浏览器打开后可“安装应用 / 添加到主屏幕”，首次加载完成后离线可用。
>
> **Windows 本地版**：双击桌面快捷方式「人生选择智囊团」，或双击项目里的 `启动人生选择智囊团.bat`，会自动启动本地服务并用 Edge 以应用窗口打开。无需登录、无需联网、数据只保存在本机浏览器。

![首页桌面版](docs/screenshots/home-desktop.png)

<p align="center">
  <img src="docs/screenshots/home-mobile.png" alt="首页手机版" width="280" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/decision-mobile.png" alt="离线分析报告手机版" width="280" />
</p>

## 它解决什么问题

换工作、转行、创业合伙、大额支出、长期学习……重大选择常常卡在“想不清楚”，而不是“没有选项”。这个应用把四个互补视角固定下来，按顺序帮你看清：

| 顾问 | 维度 | 他会问你什么 |
| --- | --- | --- |
| 曹操 | 资源与权责 | 机会之外，先盘点手里有什么：能力、伙伴、资源、实际控制力 |
| 诸葛亮 | 路径与条件 | 眼前一步之外，还要看后面几步和条件变化，哪里可能失效 |
| 马斯克 | 选项与验证 | 先检查限制，再找第三条路；用事实和目标检验假设，小规模验证 |
| 巴菲特 | 长期代价 | 收益之外算清代价：长期价值、机会成本、能力边界、最坏损失能否承受 |

## 功能

- **引导式决策向导**：5 种类型（换工作/转行、创业合伙、大额支出、长期学习、其他），先给 5 道通用题，再按选择出现条件题
- **信息不足时先补问**：不硬推结论，也可以跳过或选“不确定”
- **离线规则报告**：不联网、不配 Key 也能生成结构化分析，明确标注“离线规则整理 · 不是 AI 推演”
- **AI 推演（可选）**：支持 DeepSeek 预设或任意 OpenAI 兼容 `/chat/completions` 端点，SSE 流式生成，可停止/重试
- **换人可管理**：
  - 默认智囊团可编辑 / 恢复默认
  - 单条决策可单独“调整本决策顾问”，快照独立，互不影响
  - 修改顾问后，离线报告与 AI 提示词都使用该决策的当前名单
- **本地优先存储**：决策与聊天存 IndexedDB，设置与自定义顾问存 localStorage
- **备份与迁移**：导出 JSON 备份（**不包含 API Key**）；导入追加并重新生成 ID；一键清空全部本机数据
- **PWA 离线可用**：Service Worker 缓存应用壳与全部静态资源，可添加到主屏幕
- **响应式**：桌面侧边栏，手机底部导航；支持安全区与减少动效

## 快速开始（本地预览）

ES Module 需要通过 HTTP 访问，不能直接双击 `index.html`。

### Windows 一键启动（推荐）

双击 `启动人生选择智囊团.bat`，或在桌面双击「人生选择智囊团」快捷方式。启动脚本会：

1. 在后台启动本地静态服务 `http://127.0.0.1:4173/`
2. 用 Edge 的 `--app` 模式打开，像桌面应用一样使用
3. 下次再打开时若服务已在运行，直接打开窗口

> 进入应用后，可在 Edge 地址栏/菜单里选择“将此站点作为应用安装”（应用内也有安装按钮），即可获得独立窗口与离线启动。

### 手动启动

```bash
cd personal-advisory-council-app
python -m http.server 4173 --bind 127.0.0.1
```

浏览器打开：<http://127.0.0.1:4173/>

也可以用 Node：

```bash
npx serve . -l 4173
```

## 怎么用

1. 打开首页，点「新建决策」（或直接点示例带入）。
2. 按向导回答；不确定的可以选“不确定”或跳过。
3. 得到离线规则报告：结论、待核实项、四个视角、下一步行动、止损信号、备选方向、复盘节点。
4. 想更深入时，到「设置」填入 AI 接口与 Key，再回到决策页切到「AI 推演」点「让智囊团开始推演」。
5. 若想换人：到「智囊团」编辑默认名单，或在具体决策里「调整本决策顾问」。

### 配置 AI（可选）

- 设置页「快速预设」：DeepSeek（`https://api.deepseek.com` / `deepseek-chat`）或 DeepSeek Reasoner
- 也可以填其他 OpenAI 兼容的接口域名与模型
- API Key 只保存在当前浏览器的 localStorage 中
- 浏览器会**直接**从你的设备请求你填写的接口；本项目没有后端服务器，不会把 Key 或内容发给我们
- 不配置 Key 时，所有离线功能仍可正常使用

## 数据与隐私

- 所有决策、问答、AI 聊天记录都只存在当前浏览器本地
- 导出的备份文件不包含 AI 设置与 API Key
- 导入备份会追加记录并生成新 ID，不会覆盖现有决策
- 「清空全部本机数据」会删除本机所有决策、设置、自定义顾问与聊天记录
- 换设备、换浏览器或清理浏览器站点数据不会自动同步；重要决定请先导出备份
- AI 请求会发给你配置的第三方接口，请注意不要输入你不想发送给该服务的敏感信息

## 测试

需要 Node.js（开发时使用 v24）：

```bash
node --test tests/*.test.mjs
node --check js/app.js
```

当前 26 个单元测试全部通过。浏览器端到端、离线、响应式与未测边界见 [docs/验证记录.md](docs/验证记录.md)。

## 部署到 GitHub Pages

本项目已部署完成：

- **公网地址**：<https://yangst5207.github.io/life-council-app/>
- **公开仓库**：<https://github.com/yangst5207/life-council-app>
- **部署配置**：`main` 分支根目录 / GitHub Pages `Deploy from a branch`（`build_type: legacy`）
- **更新方式**：修改后 `git add` → `git commit` → `git push origin main`，等待 Pages 构建（通常几十秒到几分钟）。

如需迁移到自己的账号：新建公开仓库 `life-council-app` → 把本目录推送到 `main`（`index.html` 在根目录）→ **Settings → Pages** 选择 `main` / `/(root)` → 访问 `https://<用户名>.github.io/life-council-app/`。本项目所有路径均为相对路径，已验证子路径下可离线加载。

> 国内网络访问 GitHub Pages 的稳定性取决于网络环境；首次打开可能需要几十秒。

## 已实现范围与已知边界

- 离线规则报告是基于表单的固定规则整理，**不是 AI 结论**，不替代医生、律师、财务等专业建议
- AI 输出可能出错或有偏见；四个顾问是基于公开思想设计的分析视角，不代表本人、授权或背书
- 未配置 Key 时不能使用 AI 推演；离线时 AI 接口不可用
- 无跨设备同步、无账号系统
- 导出/导入为手动 JSON 备份，不包含 API Key
- 已在 Chromium 桌面 1440×900、手机 390×844 与子路径离线场景验证；未使用真实 API Key 公测，未在 Firefox/Safari/真实手机系统上实测

## 目录结构

```text
personal-advisory-council-app/
├── index.html
├── manifest.webmanifest
├── sw.js
├── favicon.svg
├── css/styles.css
├── js/
│   ├── app.js                # 视图与交互控制器
│   ├── ui.js                 # 图标、弹窗、表单辅助
│   ├── offline-engine.js     # 题库、离线规则报告引擎
│   ├── markdown.js           # 安全 Markdown 渲染
│   ├── ai.js                 # OpenAI 兼容流式客户端
│   ├── db.js                 # IndexedDB 存储
│   └── skill-content.js      # 内嵌 Skill 全文（作为 AI system prompt）
├── icons/
├── tests/
└── docs/
```

## 说明

本项目是对「4 人智囊团」视频思路的独立产品化实现，不是原视频作者的官方出品。
