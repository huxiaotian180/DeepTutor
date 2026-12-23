# Proposal: 自检进度对账 · 内容治理 · 闭卷演练（review-progress-and-mock-mode）

## Why

自检模块已经能出题、能评分、能看整卷，但有三处缺口：

1. **统计会说谎**：`stats()` 遍历 localStorage 里的全部记录，从不校验这张卡是否还存在于当前书目。删书、`exam.md` 改题号之后，幽灵卡仍会进入「今日到期 N 张」，而会话只从现有 pack 取卡，数字兑现不了。首页与 `/review/` 因此会给出不一致、甚至无法执行的计数。
2. **试卷页只能看，不能练**：`/exam/` 没有自评、没有回写、没有计时，浏览答案不影响间隔重复；同一道题在 `/review/` 会更新进度，在试卷页却什么都不留下。
3. **内容层还停在「能用」**：`exam.md` 卷头写「150 分」，按题累计为 170 分；构建摘要仍在打印已废弃的 `probe` 卡型；页面残留 `probe/tension` 与三处误导空态；`reset()` 是实现完却没人调用的死代码。

## What Changes

- `review-index.json` 每本书增加 `cardKeys`（卡片 id 去掉 `<slug>::` 前缀后的后缀），构建期确定性生成
- `stats()` / `nextDueDate()` / 列表计数只统计当前仍存在的卡；孤儿记录不删除、只排除，并提供「清理 N 条失效进度」
- 首页待复习条改为按索引对账：仅当本地已有记录时请求一次 `review-index.json`；请求失败回退本地计数
- 补齐进度管理：导入进度 JSON、清空进度；`reset()` 接上界面入口
- `/exam/` 新增闭卷演练：`?book=<slug>&mode=mock`，逐题先自评再看答案，正向计时，结束只给三档统计与用时
- 闭卷评分写回同一个 localStorage 键，`/review/` 与首页立即反映
- `exam.md` 卷头「150 分」修正为「170 分」
- 构建摘要修正卡型计数，新增「试卷覆盖 x/y 本」；清理 `probe/tension` 与误导空态

## Impact

- 修改：`portal/build.mjs`、`portal/src/scripts/review.js`、`portal/src/scripts/review-store.js`、`portal/src/scripts/exam.js`、`portal/src/scripts/home.js`、`portal/src/pages/exam.html`、`portal/src/styles/exam.css`、`portal/src/styles/review.css`
- 数据：`dist/data/review-index.json` 增加 `cardKeys`；单书 pack 不变
- 源数据：`he-ai-business-10-lectures/exam.md` 仅改卷头总分一处
- 规范：`review-cards`（索引契约）、`review-session`（计数与进度管理）、`exam-review`（闭卷演练）

## Non-Goals

- 不自动判分、不折算分数、不做倒计时
- 不改 `grade()` 的间隔重复规则与抽检规则
- 不自动删除孤儿进度——书加回来时进度还能接上
- 不引入后端、账号或跨设备同步；导入/导出仍是手动
- 不恢复旧的 unit-records 出题逻辑

## Rollout

1. 数据契约与进度对账（先让数字可信）
2. 文案与构建摘要清理（不依赖 1）
3. `exam.md` 修正与试卷覆盖展示
4. `/exam/` 闭卷演练（依赖 1 的 id 稳定性与 2 之后的空态文案）
