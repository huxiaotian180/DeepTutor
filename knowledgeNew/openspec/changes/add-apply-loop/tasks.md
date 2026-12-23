# Tasks

## 1. 素材目录（build.mjs）

- [ ] 1.1 新增 `buildPlaybookCatalog(books, rules, methods, paths)`：把 521 条规则与 365 个方法压成轻量条目
- [ ] 1.2 条目字段固定：`{ type: 'rule'|'method'|'route', id, slug, bookTitle, title, when, do, source }`
  - 规则：`id = rules.json 的 id`、`title = when 截断 24 字`、`do = do`
  - 方法：`id = "<slug>::<method.id>"`、`title = method.title`、`do = method.summary`
  - 路线：`id = path.id`、`title = path.question`、`do = path.action`、`when = path.cluster`
- [ ] 1.3 校验 `id` 全局唯一；重复则 warn 并追加 `#2` 后缀（不静默覆盖）
- [ ] 1.4 输出 `dist/data/playbook-catalog.json`，`schemaVersion: "portal/playbook-catalog-v1"`
- [ ] 1.5 摘要打印：`Playbook catalog: 904 entries (rule 521 / method 365 / route 18)`

## 2. 状态层（playbook-store.js）

- [ ] 2.1 新增 `portal/src/scripts/playbook-store.js`，键 `knowledge-learning-assistant-portal-playbook:v1`
- [ ] 2.2 导出 `load / list(status) / start(ref) / due() / use(id) / resolve(id, {outcome, outcomeNote}) / retry(id) / setNote(id, note) / stats() / exportMd() / remove(id) / persistAvailable`
- [ ] 2.3 `start(ref)`：写入素材快照（D5）；若该 `refId` 已有 `trial` 条目则直接返回该条（幂等）；`trial` 数 ≥ 3 时返回 `{ blocked: true, reason: 'limit' }`
- [ ] 2.4 `due()` 为派生计算：`status === 'trial' && dueAt <= today`，**不持久化 `due` 状态**
- [ ] 2.5 `resolve()`：`kept | dropped` 写入 `status` + `outcomeNote`；`retry` 重置 `startedAt/dueAt`、`round+1`、`status='trial'`
- [ ] 2.6 `history[]` 保留每次结局（`{outcome, at, outcomeNote}`），`dropped` 后重新起试不清空历史
- [ ] 2.7 localStorage 不可用：降级内存态并显示「⚠️ 浏览器禁用了本地存储，本次试验记录不会保存」
- [ ] 2.8 断言隔离：模块内只读写本键；不得出现 `review` / `paths` / `-notes` / `-mistakes` 键名

## 3. 入口接入

- [ ] 3.1 `rules.js`：卡片展开区新增「纳入本周试验」按钮；命中上限时按钮文案变为「先复盘手头的 3 条」并 `disabled`
- [ ] 3.2 `methods.js`：卡片展开区同样接入（`refType = 'method'`）
- [ ] 3.3 `paths.js`：路线详情 `action-box` 内新增「把这条动作记为试验」（`refType = 'route'`，`refId = path.id`）
- [ ] 3.4 三处按钮点击后就地反馈（`已纳入 · 第 1 天`），不跳页、不打断浏览
- [ ] 3.5 `home.js`：新增 `playbook-strip`，仅当 `stats().trial + stats().due > 0` 时渲染；文案 `本周在试 N 条 · M 条待复盘`
- [ ] 3.6 strip 位置在 `review-strip` 之后、`home-paths` 之前；无数据时 `hidden` 且不占高度

## 4. 页面 `/playbook/`

- [ ] 4.1 `build.mjs` 的 `copyPortalShell()` 增加生成 `dist/playbook/index.html`
- [ ] 4.2 新增 `portal/src/pages/playbook.html` + `src/scripts/playbook.js` + `src/styles/playbook.css`（复用 `base.css` / `tokens.css`）
- [ ] 4.3 三段结构：`待复盘`（到期条目置顶，显示「到期 N 天」）→ `在试`（第 N 天 / 7 + 用了一次 + 改备注）→ `我的准则`（按书分组，kept / dropped 可筛选）
- [ ] 4.4 在试卡片**不显示完成度进度条**（见 design Risks），只显示 `第 N 天 / 7` 与 `用了一次`
- [ ] 4.5 复盘交互：三选一 `有效 → 我的准则` / `不合适 → 归档` / `调整后再试 7 天`，必填可选的「一句话结论」
- [ ] 4.6 空状态：无任何记录时显示「从规则库挑一条，纳入本周试验」+ 规则库/方法库两个入口
- [ ] 4.7 「导出 Markdown」按钮：按 design D9 格式生成并下载 `my-playbook-YYYY-MM-DD.md`
- [ ] 4.8 键盘与可访问性：状态切换后焦点保持在原卡片；`aria-live` 播报「已纳入 / 已复盘」

## 5. 验收

- [ ] 5.1 catalog 条目数 = 521 + 365 + 18 = 904，且 id 无重复
- [ ] 5.2 规则卡「纳入」→ 首页 strip 出现 → `/playbook/` 在试区出现，三步联通
- [ ] 5.3 把 `dueAt` 手工改到昨天 → 刷新后该条进入「待复盘」置顶，`due` 未被写入 localStorage
- [ ] 5.4 `trial` 满 3 条后第 4 条被拦截，提示文案正确，未产生第 4 条记录
- [ ] 5.5 复盘为 `kept` 后出现在「我的准则」，导出 md 内容与页面一致
- [ ] 5.6 `setItem` 抛异常时页面可用、提示可见、无未捕获异常
- [ ] 5.7 检查 localStorage 全量键：仅新增 playbook 键，`review` / `paths` 键内容未被改动
- [ ] 5.8 CDP 截图：规则卡按钮态、首页 strip、`/playbook/` 三段、导出结果
