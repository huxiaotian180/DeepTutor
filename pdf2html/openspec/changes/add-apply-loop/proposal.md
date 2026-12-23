# Add Apply Loop（我的准则 / 本周在试）

## Why

门户已经建好了「读」（122 单元）、「练」（1263 张复习卡）、「连」（18 条路线、609 条关系）三层，唯独「**用**」这一层是空的——而这三套书系（战略、领导力、AI 时代定位）的全部价值都在「做了没有」。

实测证据（2026-11-14 核查）：

- `portal/src/scripts/rules.js` / `methods.js` **零 localStorage**：521 条规则、365 个方法、615 个 focusAreas 全部是只读目录，用户看完系统对他一无所知。
- 路线里的 `action` 只有一句验收标准（`paths.json` 的 `action` 字段），步级进度只记录「读没读」，**没有任何地方记录「用没用、结果如何」**。
- 自检层考的是记忆（`review-cards` 的四类卡都是「回忆/复述/应用提问/边界承认」），**没有任何机制考「这一周你有没有真的按这条规则做」**。
- 素材形态天生适合做试验单：规则是 `when / do / because / source` 四段式（如「面对只提出结果、没有行动方案的"战略"时 → 追问'要实现这个目标，你们准备做些什么'」），方法是 `when / steps[] / limits` 流程卡。

也就是说：**门户能让你「知道」，但无法让你「做到」，也看不见自己做了什么。**

## What Changes

新增能力 **`playbook`**：

- **构建期**：输出 `dist/data/playbook-catalog.json`（规则与方法的轻量快照：`id / slug / bookTitle / when / do|summary / source`），避免试验页拉 842KB 的 `methods.json`。
- **状态层**：新增 `portal/src/scripts/playbook-store.js`，独立键 `knowledge-learning-assistant-portal-playbook:v1`，管理「在试 / 待复盘 / 我的准则」三态。
- **入口**：规则库卡片、方法库卡片新增「纳入本周试验」；路线详情页的 action 区新增「把这条动作记为试验」；首页新增 `playbook-strip`（有数据才出现）。
- **页面**：新增 `/playbook/`，三段式工作台：在试（含天数进度与「用了一次」）→ 待复盘（到期条）→ 我的准则（按书分组，可导出 md）。

**不做的事**：

- 不打分、不排行、不做「哪条规则更好」的自动评价
- 不引入 AI 评估试用结果；所有结论由用户自己写
- 不做提醒推送 / 不做账户 / 不做后端
- 不写入 `review` / `paths` / 原生 HTML 的任何 localStorage 键
- 不自动推荐「你该试哪条」（跨书配给已由人工策展路线承担）

## Impact

- **新增能力**：`playbook`
- **新增路由**：`/playbook/`（`dist/playbook/index.html`）；**不占顶部导航位**，从规则卡/方法卡/首页 strip 进入
- **新增产物**：`dist/data/playbook-catalog.json`（约 250KB）
- **新增存储键**：`knowledge-learning-assistant-portal-playbook:v1`
- **改动文件**：`portal/build.mjs`（新增 `buildPlaybookCatalog()`）、`portal/src/scripts/rules.js` / `methods.js` / `paths.js` / `home.js`，新增 `playbook.js` / `playbook-store.js` / `playbook.html` / `playbook.css`
- **不改动**：既有 6 份 `dist/data/*.json` 契约、`paths.json`、所有原始素材、原生 HTML
- **体积**：`dist/` 净增约 250KB
- **依赖**：零新增
