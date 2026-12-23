# Tasks

## 1. 复习卡生成（review-cards 数据层）

- [x] 1.1 在 `portal/build.mjs` 新增 `buildReviews(books)`：遍历有 `learnkb/unit-records/*.json` 的书，无 learnkb 的书跳过（`ai-career-competition`，计入 `skipped.noRecord`）
- [x] 1.2 实现 `loadUnitRecord` 等价逻辑：`readJsonSafe` 读单条记录，缺 `unit`/`unit.id` 即跳过并 warn；`core`/`takeaways`/`conclusions` 全部按 `unit.*` 取（见 design D10）
- [x] 1.2.1 实现 `splitCitation(text)`：**未用 D9 原正则**——实测存在「AI 重塑商业10讲.pdf」这种带空格的文件名，`[^\s]+\.pdf` 会把出处留在正文里（首版因此丢了 17 个段落）。改为「先定位 `.pdf ·` 扩展名，再回退到它之前最后一个句末标点」切分；拆不出的整条丢弃
- [x] 1.3 实现 `buildClozeCards` 等价逻辑：`claims` 中 kind ∈ {definition, mechanism, method, conclusion}，命中本书术语最长优先最多 2 个，未命中不出卡
- [x] 1.4 实现 `buildRecallBlocks(record)`：9 个段位按 `core → frameworks → glossary → mentalModels → antiPatterns → workedExamples → connections → takeaways → conclusions` 顺序，答案保留原文、出处按段聚合（多出处时标「等 N 处」）
- [x] 1.5 实现 `buildApplyCards` 等价逻辑：仅顶层 `frameworks` 且 `when` 与 `source` 非空、`firstUnitId === unit.id`；`seenFrameworks` 集合兜底，一个框架只出 1 张
- [x] 1.6 实现 `buildBoundaryCards` 等价逻辑：`claims[kind === 'limitation']`，每单元上限 3
- [x] 1.7 实现 `reviewCardId(slug, unitId, type, anchorKey)` 严格按 D3 拼接；新增 `portal/scripts/check-review-ids.mjs`，实测连跑两次构建 **8 本书 id 序列 0 漂移**
- [x] 1.8 卡片统一字段 11 项全部齐备（脚本校验：字段缺失 0 / 重复 id 0 / 唯一 id 1278）；`source` 为空的卡不生成并计入 `skipped.noSource`（实测 0）
- [x] 1.9 `level` 由卡型映射（记忆/解释/应用/迁移）；`objectiveIds` 取该单元 `focusAreas` 中 `abilities` 命中该 level 的项，无命中则回落到全部
- [x] 1.10 输出 `dist/data/review/<slug>.json`（8 本）与 `dist/data/review-index.json`（`total / books[].units/cards/unitCards / skipped`）
- [x] 1.11 主流程串联并打印摘要：`Review cards: 1278 (recall 619 / apply 358 / cloze 250 / boundary 51)`
- [x] 1.12 单个 unit-record 解析失败只 warn 并跳过该单元，不扩散（`readJsonSafe` 兜底 + `unit.id` 守卫）
- [x] 1.13 **实测追加：答案可溯源性 100%**（5933 条答案/标签逐条回查 `unit-records` 全部命中，脚本 `.tmp-check-trace.mjs`，验收后删除）
- [x] 1.14 **实施偏差：取消 D2 的「单单元合计上限 12」**。该上限会在截断时先丢末尾段位（takeaways/conclusions 恰是行动价值最高的两段），且与离线预演 1263 张的算法不一致；只保留分卡型上限（3/4/3/6），实测 1278 张、单单元最多 11 张，从未触及 12

## 2. 复习会话状态（review-session 状态层）

- [x] 2.1 新增 `portal/src/scripts/review-store.js`（231 行）：读写 `knowledge-learning-assistant-portal-review:v1`，导出 `load / grade / pickSession / pickAudit / stats / nextDueDate / exportJson / reset / persistAvailable`。**偏差**：`dueCards()` 被 `pickSession(cards, opts)` 取代——到期筛选必须与「新卡补足 + 确定性打散」一起算，拆成两个函数会让调用方重复实现排序
- [x] 2.2 实现 `grade()` 的间隔规则：`good` → `[1,3,7,14,30,60][min(n,5)]` 且 n+1；`hard` → +3 且 n 不变；`again` → +1、n=0、lapses+1；均写 `last` / `due`（`YYYY-MM-DD`）。实测三条记录：`good/n=1/due=次日`、`hard/due=+3 天`、`again/n=0/lapses=1`
- [x] 2.3 实现到期筛选：`due <= today` 视为到期，无记录的新卡也进候选池。实测刷新后已评 3 张不再出现（`pickSession` 取 20 张与已评 id 交集为空）
- [x] 2.4 实现确定性打散：`seededShuffle` 以 `today + cardId` 做 FNV-1a 变体种子，同一天多次进入顺序一致
- [x] 2.5 实现新卡补足：到期不足 `n`（默认 20）时按 `book → unit → 卡型优先级` 补新卡；追加 `&force=1` 可忽略间隔把已评卡拉回（连对最少、到期最早的优先）
- [x] 2.6 localStorage 不可用时降级内存态并显示 `.store-notice`「⚠️ 浏览器禁用了本地存储，本次进度不会保存」。实测把 `setItem` 覆盖为抛异常后仍可完整复习、`localStorage` 全程为空、无未捕获异常
- [x] 2.7 实现 `stats()`：纯本地遍历状态算出 `{ total, due, mastered, lapses, byBook }`，首页与门面页**不 fetch 任何 review 数据**。实测 `{total:3, due:0, lapses:1}` 与 localStorage 完全自洽
- [x] 2.8 实现抽检插入（D6）：每 10 张评分后插 1 张 `n >= 2` 且未到期的旧卡；评为 `again` 时置 `n=0` 并计入 `auditLapsed`

## 3. 复习页 `/review`

- [x] 3.1 `build.mjs` 的 `copyPortalShell()` 增加生成 `dist/review/index.html`（与阅读页同机制，产物实测 1053 B）
- [x] 3.2 新增 `portal/src/pages/review.html`（32 行）+ `src/scripts/review.js`（421 行）+ `src/styles/review.css`（326 行）；复用 `base.css` / `tokens.css`
- [x] 3.3 首屏 fetch `review-index.json` 渲染按书分组列表（实测 8 本书、合计 1278 张）；`?slug=` 直入该书会话
- [x] 3.4 会话视图四段齐备：卡头（`从优秀到卓越 · 第一章… · 段落复述 · 解释 · u01`）→ 大字问题 → `[ 看答案 ]` → 答案区（`<ol>` 逐条编号、`pre-wrap` 纯文本）→ 溯源行（`…吉姆柯林斯.pdf · 第一章 · PDF第25页` + 「回到原文 →」指向 `/book/good-to-great/read/#u01`）
- [x] 3.5 三档评分（没答上 / 勉强 / 说清了）：答案未展开时三个按钮 `disabled=true`，展开后可用；点击立即写状态、切下一张并自动收起答案
- [x] 3.6 键盘操作 `Space` / `1` / `2` / `3` / `←` / `→` 已实现（`document` 级监听，输入框内不拦截）。**验收说明**：浏览器注入环境无法派发真实按键（`keydown` 计数 0），故以点击路径走通同一套逻辑，键盘分支属代码级确认
- [x] 3.7 会话头部「本次 x / N」实测 1/20 → 2/20 → 3/20 → 4/20；结束页显示今日完成 / 下一次到期日期，并提供「导出进度 JSON」
- [x] 3.8 筛选参数全部生效：`?type=cloze&n=5` → 术语填空 / 记忆 / 本次 1/5；`?unit=u02` → 第二章 9 张；无到期时给 `&force=1` 出口
- [x] 3.9 空状态：`?slug=ai-career-competition` 显示「本书为精简包，暂无自检卡」+ 原生 HTML 链接 + 回到自检首页，非白屏（`#review-main` 412 字符）
- [x] 3.10 移动端：375×812 下 `scrollWidth == innerWidth == 375`（无横向滚动）、评分条 `position:fixed; bottom:0` 贴底、卡片单列 317px、`.card-shell` 预留 96px 不被遮挡

## 4. 入口接入

- [x] 4.1 `home.js`：书架顶部「今日待复习 N 张 · 开始复习」条（`stats()` 本地计算；N=0 隐藏）。实测初始 `hidden` + `display:none` + 0×0；把一条 due 改到当天后变 `display:flex` 609×109、文案「今日待复习 1 张」
- [x] 4.2 `book.js`：门面页 hero 加「🧠 本书自检 N 张」→ `/review/?slug=<slug>`；该书 `cards=0` 时不渲染
- [x] 4.3 `read.js`：单元底部新增 `.chapter-review` → `/review/?slug=<slug>&unit=<unitId>`；门面页 `practice.md` 说明改为「自检考点（原始清单）」。**顺带修复**：原来只滚到正文导致章名被推出视口，改为 `scrollToEl(els.head)`，实测 `#reader-head` top=72、H1 top=104 均在视口内
- [x] 4.4 顶部导航补 `/review` 链接：9 个门面页 + 9 个阅读页 + 首页共 **19 个页面**勾选验证通过

## 5. 验证

- [x] 5.1 构建验证：`node --input-type=module --check` 全部通过；实跑构建得 **1278 张**（`recall 619 / apply 358 / cloze 250 / boundary 51`），与预演 1263 的偏差 **1.2%**（< ±5%），差异来自 D9 切分修正（找回 17 个带空格文件名的段落），已回写 design「实测对照」
- [x] 5.2 id 稳定性验证：`portal/scripts/check-review-ids.mjs` 连跑两次构建，比对 8 本书 id 序列 **0 漂移**
- [x] 5.3 答案可溯源性：**升级为全量而非抽检**——5933 条 `answer` / `answerLabels` 逐条回查 `unit-records/*.json`，命中 **5933/5933 = 100%**
- [x] 5.4 浏览器验证：`/review/` → `?slug=good-to-great` 进会话 → 看答案 → 三档评分 → 刷新后进度保留且已评卡不重复 → 「回到原文」落到 `#u01` / `#u05`，章名可见
- [x] 5.5 浏览器验证：首页计数与 localStorage 自洽；清空 localStorage 后 `#review-strip` 归零隐藏且 console 0 error；模拟 `setItem` 抛异常时出现「本次进度不会保存」提示且仍能完整复习
- [x] 5.6 浏览器验证：375px 单列、无横向滚动、评分条贴底；`?slug=` / `?type=` / `?unit=` 三种组合均生效
- [x] 5.7 全站路由冒烟：25 个页面（首页 + 9 门面 + 9 阅读 + `/graph` `/search` `/methods` `/rules` `/review` `/paths` + 18 条路线页）+ 5 个数据/静态资源全部 **HTTP 200**，浏览器 console **0 error / 0 失败请求**

## 6. 工件与文档同步

- [x] 6.1 `portal/README.md` 已更新：设计契约补本 change 描述、核心决策新增「检索练习」小节（6 条）、目录树补 `review.html / review.js / review.css / review-store.js / scripts/check-review-ids.mjs / review/index.html / data/review-index.json / data/review/:slug.json`、阶段进度新增「阶段 8 自检闭环」并更新 dist 体积为 77MB
- [x] 6.2 `portal/README.md`「已知限制」已更新：复习进度仅存本浏览器且无导入、抽检为概率机制、首页条在 `due=0` 时不显示（设计行为）、键盘验收受自动化环境限制、路线「自检 →」已接通（不再降级）
- [x] 6.3 实施偏差回写本 change 的 `design.md`：Context 审计数字（116 单元 / 1679 条 sections）、D2 取消单元总上限 12、D4 单书体积实测、D9 原正则被否决、Data Contract 的 `total / skipped / answerLabels`、预演后的「实测对照」段落
