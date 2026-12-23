# Tasks

## 1. 路线内容（`portal/paths.json`）

- [x] 1.1 18 条路线已写成 `openspec/changes/add-reading-paths/paths.json`（含 `version` / `question` / `cluster` / `audience` / `confidence` / `steps[]` / `conflict` / `action`）；实施时整体复制为 `portal/paths.json`，不改文字
- [x] 1.2 引用校验：72 处 `slug/uXX` 逐一比对 `dist/data/units.json.byBook[*].units[].id`，invalid = 0（注意 `byBook[slug]` 是对象 `{base,title,learnkb,units[]}`，不是数组）
- [x] 1.3 `why` 最长 31 字（< 40），全部写“这一步解决什么问题”
- [x] 1.4 `conflict.boundary` 全部非空（26~39 字），均给出成立条件
- [x] 1.5 `action` 全部为可交付产出（27~45 字，均以句号结尾），无“深入思考/重新审视”类不可验收动作
- [x] 1.6 `confidence` 已分配：`high` 7 条（P01/P02/P03/P05/P10/P12/P14）、`medium` 11 条

- [x] 1.7 把 `openspec/changes/add-reading-paths/validate-paths.mjs` 的 `SOURCE` 改为 `portal/paths.json`，作为内容回归测试（已切源并重跑：18 条 / 72 步 / 引用成功 72 / core 分钟全部 25~49 / `NO PROBLEMS`）

## 2. 构建（`portal/build.mjs`）

- [x] 2.1 新增 `buildPaths(unitsIndex)`：读 `portal/paths.json`，用 `unitsIndex.byBook[slug].units[]` 建索引做校验
- [x] 2.2 校验失败处理：单步失效 → 整条路线不发布（`blocked++`）+ warn，不阻断其它路线
- [x] 2.3 补算 `minutes`（`estimateMinutes()` 同公式）、`totalMinutes`（含可选）、`coreMinutes`（仅 core）、`stepCount`、`books[]`
- [x] 2.4 补 `bookTitle` / `unitTitle`（取自 `units.json`）、`readHref`、`reviewHref`；就绪信号改为探测 `src/scripts/review.js` 是否存在（dist 每次重建，用 `dist/data/review-index.json` 判断不可靠）
- [x] 2.5 生成 `booksIndex`：`{ slug: { title, paths: [...], unitCount } }`
- [x] 2.6 输出 `dist/data/paths.json`；构建摘要新增 `Paths: 18 routes, 72 steps`（含拦截数与总步数）
- [x] 2.7 新增 `copyPathShell()`：生成 `dist/paths/index.html` + 18 个 `dist/paths/<id>/index.html`（注入 `window.PATH_ID`）
- [x] 2.8 清理逻辑无需改动：既有实现逐个删除 `dist/` 子目录，`paths/` 自动覆盖

## 3. 页面

- [x] 3.1 新增 `portal/src/pages/paths.html`（列表）与 `paths-detail.html`（详情模板，只留 `#path-main` 容器由 JS 渲染）
- [x] 3.2 新增 `portal/src/scripts/paths.js`：同一文件兼顾列表与详情（按 `window.PATH_ID` / URL 前缀分流），列表按 `cluster` 分组渲染
- [x] 3.3 详情页渲染顺序：`.path-crumb` → `.path-head`（问题 + 时长 + 读者）→ `.action-box`（动作）→ `.path-steps`（进度条 + 编号证据链）→ `.conflict-box` → `.path-foot`（上/下一条）
- [x] 3.4 `role: optional` 的步显示「可跳过」+ 虚线边框；头部时长文案变为「核心 N 分钟 · 含可选 M 分钟」
- [x] 3.5 新增 `portal/src/styles/paths.css`；375px 下证据链单列、无横向滚动、按钮 44px
- [x] 3.6 空态（`paths` 为空 / 未找到路线 / 数据加载失败）均已实现

## 4. 进度与联动

- [x] 4.1 新增 `portal/src/scripts/paths-store.js`：key `knowledge-learning-assistant-portal-paths:v1`，步键 `<slug>::<unit>`，导出 `isDone / markDone / unmark / pathProgress / persistAvailable`
- [x] 4.2 localStorage 不可用时降级内存态，并在证据链顶部提示「本次勾选的进度不会保存」
- [x] 4.3 步骤「自检 →」指向 `reviewHref`；`reviewHref === readHref` 时不渲染。**状态更新（2026-11-13）**：`add-retrieval-practice` 落地后 `src/scripts/review.js` 已存在，构建实测 72 步全部产出 `/review/?slug=…&unit=…`（与 `readHref` 相同者 0），即全部渲染「自检 →」；降级分支保留在 `paths.js:104` 作为容错
- [x] 4.4 勾选后就地 flash 提示（不强制跳转）；有 `reviewHref` 时不弹提示，避免噪音

## 5. 入口调整（5.1 已决策维持现状，5.2 / 5.3 已完成）

- [x] 5.1 `index.html` / `home.js`：入口区第一项改为"按问题开始"→ `/paths/`，图谱移到探索位——**产品决策（2026-11-13）：维持现状**。首页仍以书架为首屏（9 本书是确定的内容资产，新用户先看到"有什么可读"），路线通过导航「路线」与首页 `#home-paths` 区块进入；不改首屏排序
- [x] 5.2 首页新增「从问题开始」区块：`confidence: high` 先按簇去重再补齐，最多 6 条（实测 6 卡：35/49/33/46/37/34 分钟）；`paths.json` 缺失时区块保持 hidden
- [x] 5.3 `book.js`：门面页新增 `#book-paths`区块「这本书出现在 N 条问题路线」；`N=0` 时不渲染（`ai-career-competition` 已验）

## 6. 验证

- [x] 6.1 构建验证：`node --input-type=module --check < build.mjs` 通过（Node 16 下 `node --check build.mjs` 会误报 ESM 错误）；路线 18 / 步 72 / invalid 0 / `coreMinutes` 25~49
- [x] 6.2 文案一致性：逐字比对 `question/cluster/action/conflict.*/steps[].why` 全部相同，`unitTitle` 均已解析，`readHref` / `reviewHref` 形态全对（`validate-paths.mjs` 输出 NO PROBLEMS）。**状态更新（2026-11-13）**：自检已就绪，`reviewHref` 72/72 为 `/review/?slug=…&unit=…`，不再走降级分支
- [x] 6.3 深链验证：`/paths/`、2 条路线页、`/data/paths.json`、`/scripts/paths.js`、`/styles/paths.css` 均 200；点「读这一章」落到 `/book/the-crux-learning/read/#u05`，scrollY=441.5，正文 h1 = 第4章《玩你能赢的游戏》
- [x] 6.4 浏览器验证：5 个分组 / 18 张卡 / 筛选点「领导力与组织」→ 4 卡 1 组；标记读完 → `1 / 4`、刷新保留；共享单元（crux/u15）在 `goal-vs-strategy` 第 1 步显示 done
- [x] 6.5 浏览器验证：`/review` 未就绪时「自检」按钮与 `href*=review` 链接均为 0 个（降级分支验于自检落地前）。**状态更新（2026-11-13）**：现 `/review/` 已就绪，72 个步骤页均渲染「自检 →」且落地正常
- [x] 6.6 375px 已验：首页与详情页 `scrollWidth`=375、溢出元素 0 个；首页主入口顺序未改（依赖 5.1）
- [x] 6.7 全站冒烟：`/` `/paths/` 路线页 `/book/:slug/` 阅读页 `/graph/` `/search/` `/methods/` `/rules/` 均 200，console error 均为 0

## 7. 工件与文档同步

- [x] 7.1 `portal/README.md`：设计契约补三个 change、核心决策补路线五条、目录树补 `paths.json` / `paths*.html` / `paths.js` / `paths-store.js` / `paths.css` / `dist/paths/`、阶段进度补「阶段 9 问题路线」
- [x] 7.2 `portal/README.md`「已知限制」补：路线人工策展、进度仅存本浏览器、无全局完成度、自检降级、`#uXX` 无 DOM id
- [x] 7.3 实施偏差已回写 `design.md`（reviewHref 就绪信号改为探测 `review.js`；3.6 空态实现口径）
