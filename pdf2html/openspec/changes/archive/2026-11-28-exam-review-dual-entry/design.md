# Design: exam.md → 自检卡 + 整套试卷

## Context

现有自检链路完整：`review-index.json` 列表、`review/<slug>.json` 卡片包、随机/按书会话、评分与间隔重复、搜索。缺的是卡片数据，因为旧出题逻辑已暂停。

`exam.md` 固定在书根目录，与 `*.page.json` 同级。构建已按目录扫描书，读取它不需要新增登记，也不会进入 learnkb 白名单。

## D1 源与解析：构建期确定性解析 markdown

- 读取 `<book.dir>/exam.md`，可选；不存在则跳过该书，`skipped.noExam++`
- 纯函数 `parseExamMarkdown(md)`，不引入第三方依赖
- 解析四类信息：
  - 卷标题：首个 `# `
  - 章节：`### chNN <标题>`，以及其下的 `对应试题：Q7、Q15`
  - 题目：`Qn. <题干>`，题型取最近的 `### A. 名词解释（每题 5 分）` 小节，分值取括号
  - 答案：`Qn：<答案>`，支持后续行续写，直到下一个 `Qn：` 或 `##`
- 章节映射优先用「对应试题」；缺失时按 `chNN → contentUnits[NN-1]` 兜底并告警
- 不信任卷头总分：以题目分值累加为 `computedTotal`，与声明的 `declaredTotal` 不一致时告警

**选择理由**：源数据就是 md，解析成本低于改造上游生成流程；固定模板 + 告警可在模板漂移时暴露问题。

## D2 卡片映射

| exam.md 题型 | 卡片 type | 标签 | level | prompt |
|---|---|---|---|---|
| 名词解释 | `exam-term` | 名词解释 | 记忆 | `解释术语：<题干>` |
| 简答 | `exam-short` | 简答 | 解释 | 题干原文 |
| 论述 | `exam-essay` | 论述 | 迁移 | 题干原文 |

- `answer`：名词解释保留整段；简答/论述按全角 `；` 拆分要点，拆不出多段则保留整段
- `source`：`模拟试卷 · <题型> · Q<n> · <分值> 分`
- `readHref`：`/book/<slug>/read/#<unitId>`
- `answerKind: "text"`，`objectiveIds: []`，不写 `quote` / `pages`，不承诺原文高亮
- 卡片 id：`<slug>::<unitId>::<type>::Q<n>`，跨重建稳定；`Q<n>` 作为第四段，现有锚点校正逻辑会安全跳过

## D3 数据契约

`review/<slug>.json`：

```json
{
  "slug": "...",
  "title": "...",
  "exam": {
    "title": "AI 重塑商业10讲 · 模拟试卷（长答版）",
    "declaredTotal": 150,
    "computedTotal": 170,
    "questions": 17,
    "sections": [{ "kind": "名词解释", "type": "exam-term", "points": 5, "count": 6 }],
    "chapters": [{ "id": "u01", "code": "ch01", "title": "三个逻辑与 AI 时代判断力", "questionIds": ["Q7"] }]
  },
  "cards": ["..."]
}
```

`review-index.json` 的每本书增加：

```json
{
  "exam": { "questions": 17, "points": 170, "term": 6, "short": 8, "essay": 3 },
  "unitCards": [{ "id": "u01", "title": "三个逻辑与 AI 时代判断力", "cards": 2 }]
}
```

`skipped` 增加 `noExam`；`byType` 增加三个键。试卷页与自检卡共用同一份 pack，避免答案双写。

## D4 整套试卷页

- 路由 `/exam/`，`?book=<slug>` 选择书；默认第一本有试卷的书
- 数据：`exam-index` 由 `review-index.json` 派生，页面只 fetch 索引 + 单书 pack
- 结构：卷头（标题、题数、累计分值、声明分值不一致提示）→ 按题型分区 → 每题题干、章节链接、「查看答案」
- 操作：单题展开/收起、展开全部答案、收起全部答案、打印（`window.print`）
- 入口：自检首页每本书的「整套试卷」按钮；试卷页提供「用自检卡逐题复习」回到 `/review/?slug=<slug>&n=<题数>&force=1`
- 打印样式：隐藏工具栏与按钮，保留题干与已展开的答案；默认不自动展开答案

## D5 构建与书目生命周期

- `buildReviews` 的暂停分支替换为 exam 构建；旧的 unit-records 生成函数保留但不再调用
- 逐本扫描：有 `exam.md` 出卡，无则跳过；不新增 registry
- `dist/` 每次清空重建，删除书后卡片包、索引条目、试卷入口自动消失
- 构建日志输出：总卡数、三类型计数、试卷题数、跳过无 exam 的书数

## D6 信任边界

`exam.md` 是策展源，不是原文摘录：

- 试卷卡在 UI 与规格中标为「参考答案」
- 不提供「答案可在原文逐字检索」的承诺，也不做答案高亮
- `readHref` 只用于回到对应讲，不代表答案逐字出现在该讲
- `review-cards` 原有机械派生与逐字溯源约束只约束非 exam 卡型

## D7 校验

构建告警，不阻断：

- `declaredTotal !== computedTotal`
- 题目无答案（跳过该卡）
- 答案无对应题目
- 题号重复（保留首个）
- 题目未映射到章节（落 `u00 / 未归章`）
- 解析出 0 题

## D8 可复现

- 卡片与试卷顺序固定为：题型小节顺序 → 题号升序
- id 不含下标、时间或随机数
- 复用统一 `BUILD_TIME`，不新增独立时间戳
- 源数据不变时，连续两次构建的 `review` 数据字节一致

## Alternatives

- **只做整套试卷**：更像考试，但失去间隔重复；已选双入口
- **让上游产出 exam.json**：最稳，但需改生成流程，本次不引入
- **恢复 unit-records 出题**：与目标相反，且旧逻辑已暂停
- **单一 exam 卡型**：实现更少，但无法按题型筛选、标签失真；已选三种类型
