# Tasks

## 1. 索引契约与进度对账

- [x] 1.1 `build.mjs`：`review-index.json` 每本书增加 `cardKeys`（卡片 id 去掉 `<slug>::` 前缀，顺序同 `pack.cards`）
- [x] 1.2 `review-store.js`：`stats(validIds?)`、`nextDueDate(validIds?)` 支持传入有效 id 集合，缺省保持现有行为
- [x] 1.3 `review-store.js`：新增孤儿记录计算与「只删孤儿」的清理函数
- [x] 1.4 `review.js`：列表页用 `index.books[].cardKeys` 还原 `validIds`，传入 `stats` / `nextDueDate`
- [x] 1.5 `review.js`：孤儿数大于 0 时显示「清理 N 条失效进度」，确认后清理并刷新计数
- [x] 1.6 `home.js`：本地有记录时请求 `review-index.json` 对账；无记录不请求；请求失败回退本地计数
- [x] 1.7 旧索引缺少 `cardKeys` 时跳过对账，计数不得归零

## 2. 进度管理入口

- [x] 2.1 列表页新增「进度管理」行：导出 / 导入 / 清理失效 / 清空
- [x] 2.2 导入：读取 JSON，校验 `v === 1` 且 `cards` 为对象，确认后整体替换；失败就地报错且不改动现有记录
- [x] 2.3 清空：二次确认后删除存储键，接上现有 `reset()`
- [x] 2.4 `review.css`：进度管理行的布局、按钮与移动端换行

## 3. 文案与构建摘要

- [x] 3.1 `review.js`：删除 `TYPE_LABEL` / `TYPE_TIP` 中永不出现的 `probe`、`tension`
- [x] 3.2 `review.js`：单元空态改为「这个单元没有对应试题」；无卡与精简包空态统一为「没有 exam.md」；随机会话空态去掉「暂停中」
- [x] 3.3 `build.mjs`：`byType` 与构建摘要移除 `probe` / `tension`，改为 `exam-term / exam-short / exam-essay`
- [x] 3.4 `build.mjs`：构建摘要新增「试卷覆盖 x / y 本」
- [x] 3.5 `exam.js`：空态文案与覆盖信息同步

## 4. 源数据与覆盖展示

- [x] 4.1 `he-ai-business-10-lectures/exam.md` 卷头「共 17 题 150 分」改为「共 17 题 170 分」
- [x] 4.2 重新构建确认总分不一致的 warning 消失，告警逻辑保留

## 5. 闭卷演练（`/exam/`）

- [x] 5.1 `exam.html`：工具栏增加「闭卷演练 / 退出闭卷」、正向计时、`已评 x / N` 与结束区容器
- [x] 5.2 `exam.js`：解析 `mode=mock`，用 `replaceState` 切换 URL；退出时移除参数
- [x] 5.3 `exam.js`：闭卷模式下每题渲染三档按钮；评分调用 `grade()` 写回本地状态
- [x] 5.4 `exam.js`：评分后自动展开答案、按钮置灰并保留所选档位、显示下次到期日期；不自动滚动
- [x] 5.5 `exam.js`：提供「偷看参考答案」，只展开不写进度，题目保持未评
- [x] 5.6 `exam.js`：正向计时使用 `sessionStorage` 键 `review-mock-timer:<slug>`，刷新续算；退出、结束、切书时清除
- [x] 5.7 `exam.js`：评完或「结束演练」时渲染三档计数、未评数量、总用时与三个动作；不出现折算分
- [x] 5.8 `exam.css`：评分条内联布局、计时与进度样式、375px 换行、打印隐藏评分与操作按钮

## 6. 验证

- [x] 6.1 构建通过，`cardKeys` 与 17 张卡一一对应，索引体积仍小于 30KB
- [x] 6.2 模拟删书后重新构建：首页与 `/review/` 到期数一致且可兑现，清理后孤儿归零
- [x] 6.3 导入合法/非法 JSON 各一次：合法整体替换，非法报错且原记录不变；清空后计数归零
- [x] 6.4 浏览器验证 `/exam/?mode=mock`：先自评后看答案、偷看不计分、计时刷新续算、结束统计正确
- [x] 6.5 闭卷评分后回到 `/review/` 与首页，计数与到期状态同步
- [x] 6.6 375px 宽度无横向溢出；打印不出现评分与操作按钮
- [x] 6.7 连续两次构建 `dist/data/review*` 字节一致
- [x] 6.8 全流程 0 console error
