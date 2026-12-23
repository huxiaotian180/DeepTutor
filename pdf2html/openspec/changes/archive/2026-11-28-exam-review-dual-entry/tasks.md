# Tasks

## 1. exam.md 解析与构建数据（`portal/build.mjs`）

- [x] 1.1 新增纯函数 `parseExamMarkdown(md)`：卷标题、chNN 章节、`对应试题` 映射、题型小节与分值、`Qn.` 题干、`Qn：` 答案
- [x] 1.2 章节映射：优先「对应试题」；缺失时按 `chNN → contentUnits[NN-1]` 兜底并告警
- [x] 1.3 生成卡片：`exam-term / exam-short / exam-essay`，level 记忆/解释/迁移，id `<slug>::<unitId>::<type>::Q<n>`
- [x] 1.4 答案处理：名词解释整段；简答/论述按全角 `；` 拆要点，失败则整段
- [x] 1.5 组装 `review/<slug>.json` 的 `exam` 元数据：声明总分、累计总分、题型分值、章节映射
- [x] 1.6 更新 `review-index.json`：`byType` 三个新键、`skipped.noExam`、书目 `exam` 摘要
- [x] 1.7 校验告警：总分不一致、缺答案、答案无题目、题号重复、未映射章节、解析 0 题
- [x] 1.8 替换 `buildReviews` 的暂停分支；逐本读取 `exam.md`，无文件跳过；构建日志输出题数与类型计数

## 2. 自检卡接入（`portal/src`）

- [x] 2.1 `review.js` 的 `TYPE_LABEL` 增加 名词解释 / 简答 / 论述
- [x] 2.2 `review.css` 增加 `.type-exam-term / .type-exam-short / .type-exam-essay` 徽章配色
- [x] 2.3 首页文案从「原文机械派生」改为「模拟试卷题 + 间隔重复」，保留搜索与会话说明
- [x] 2.4 精简包空态文案改为「这本书没有 exam.md，暂无自检卡」
- [x] 2.5 书目条目在有 `exam` 摘要时显示「整套试卷」入口，链接 `/exam/?book=<slug>`
- [x] 2.6 确认会话、评分、搜索、按书筛选对三种新类型无白名单阻断

## 3. 整套试卷页（`portal/src`）

- [x] 3.1 新增 `pages/exam.html`：卷头、书目选择、分区容器、工具栏（展开全部 / 收起全部 / 打印）
- [x] 3.2 新增 `scripts/exam.js`：读取 `review-index.json` 与 `review/<slug>.json`，按 `exam.sections` 分区渲染
- [x] 3.3 单题「查看答案」与批量展开/收起；答案标注「参考答案」
- [x] 3.4 每题显示题号、分值、章节链接、`readHref`；卷头显示声明总分与实际累计不一致提示
- [x] 3.5 「用自检卡逐题复习」链接到 `/review/?slug=<slug>&n=<题数>&force=1`
- [x] 3.6 新增 `styles/exam.css`：桌面/移动布局与打印样式（隐藏工具栏，保留已展开答案）
- [x] 3.7 `build.mjs` 生成 `/exam/index.html`，`PAGE_ROUTE_RE` 加入 `exam`

## 4. 验证

- [x] 4.1 构建通过，`review-index.json` 显示 17 题、三类型计数正确、`skipped.noExam` 合理
- [x] 4.2 单书 pack 的 17 张卡 id 唯一、顺序稳定，答案与 exam.md 逐条对应
- [x] 4.3 浏览器验证 `/review/`：列表出现书目，随机与按书会话可答三类型卡，评分正常，0 console error
- [x] 4.4 浏览器验证 `/exam/`：分区、单题展开、展开全部、打印视图、跳回自检卡正常
- [x] 4.5 375px 宽度无横向溢出，试卷页与自检卡均可读
- [x] 4.6 连续两次构建，`dist/data/review*` 字节一致（复用 `BUILD_TIME`）
- [x] 4.7 模拟新增/删除含 `exam.md` 的书：卡片、索引、试卷入口随构建自动增减，无残留文件
