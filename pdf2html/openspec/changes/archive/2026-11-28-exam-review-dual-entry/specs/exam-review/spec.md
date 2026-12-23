# exam-review Specification

## Purpose

定义以书根 `exam.md` 为策展源的自检能力：构建期确定性解析试卷，派生 `exam-term / exam-short / exam-essay` 三类自检卡，并提供整套试卷浏览入口。试卷答案标注为参考答案，不承诺与原文逐字一致。

## Requirements

### Requirement: 解析 exam.md

构建脚本 MUST 逐本读取书根目录的 `exam.md` 并确定性解析，MUST NOT 依赖新增的 `exam.json` 或登记文件。

#### Scenario: 正常试卷
- **WHEN** 某书 `exam.md` 含考点速查、试题与答案要点
- **THEN** 解析出卷标题、章节、题型小节、每题的题干/题型/分值/答案
- **AND** 通过「对应试题」建立题目到章节的映射
- **AND** 每题生成一张卡，不丢失题目

#### Scenario: 无 exam.md
- **WHEN** 某书根目录没有 `exam.md`
- **THEN** 该书不生成试卷卡
- **AND** `review-index.json` 的 `skipped.noExam` 加一
- **AND** 构建不报错、不阻断

#### Scenario: 模板异常
- **WHEN** 题目缺答案、答案无题目、题号重复或未映射章节
- **THEN** 构建输出对应 warning，并尽量保留可生成的卡片
- **AND** 不因单条异常中断整本书

### Requirement: 试卷卡派生

构建 MUST 将每道题映射为一张卡，类型限定为 `exam-term`、`exam-short`、`exam-essay`，并固定题型、等级与题干模板。

| 题型 | type | level | prompt |
|---|---|---|---|
| 名词解释 | `exam-term` | 记忆 | `解释术语：<题干>` |
| 简答 | `exam-short` | 解释 | 题干原文 |
| 论述 | `exam-essay` | 迁移 | 题干原文 |

#### Scenario: 名词解释
- **WHEN** 题目属于「名词解释」小节
- **THEN** 卡片 type 为 `exam-term`，level 为 `记忆`
- **AND** prompt 为 `解释术语：<题干>`，answer 为答案要点整段

#### Scenario: 简答与论述
- **WHEN** 题目属于「简答」或「论述」小节
- **THEN** type 分别为 `exam-short` / `exam-essay`，level 为 `解释` / `迁移`
- **AND** answer 按全角 `；` 拆成要点；拆不出多段时保留整段

#### Scenario: 章节映射
- **WHEN** 考点速查给出 `对应试题：Q7`
- **THEN** Q7 的卡片 `unit` 为对应章节 id，`unitTitle` 为该章标题
- **AND** `readHref` 为 `/book/<slug>/read/#<unitId>`
- **AND** 未映射的题归入 `u00 / 未归章` 并告警

#### Scenario: id 稳定
- **WHEN** 连续两次构建且源数据不变
- **THEN** 卡片 id 均为 `<slug>::<unitId>::<type>::Q<n>`，集合与顺序完全一致
- **AND** 不使用数组下标、时间戳或随机数

### Requirement: 数据契约

构建 MUST 在既有自检数据中补充试卷信息，不新增独立的试卷数据文件。

#### Scenario: 单书卡片包
- **WHEN** 构建产出 `dist/data/review/<slug>.json`
- **THEN** 顶层含 `slug`、`title`、`exam`、`cards`
- **AND** `exam` 含 `title`、`declaredTotal`、`computedTotal`、`questions`、`sections[]`、`chapters[]`
- **AND** 每张卡含 `id / unit / unitTitle / type / level / prompt / answer[] / answerKind / source / readHref / objectiveIds[]`

#### Scenario: 索引摘要
- **WHEN** 构建产出 `dist/data/review-index.json`
- **THEN** `byType` 包含 `exam-term / exam-short / exam-essay` 计数
- **AND** 每本书含 `exam` 摘要（题数、累计分、三类型数量）
- **AND** `skipped` 含 `noExam`

#### Scenario: 同源
- **WHEN** 自检卡与整套试卷展示同一道题
- **THEN** 题干与答案来自同一份 pack
- **AND** 不出现两份独立维护的答案文本

#### Scenario: 总分不一致
- **WHEN** 卷头声明总分与题目分值累计不一致
- **THEN** 分别保留 `declaredTotal` 与 `computedTotal`
- **AND** 构建输出 warning，不修改源数据

### Requirement: 整套试卷页

门户 MUST 提供 `/exam/` 路由，用与自检卡同源的数据展示整套试卷。

#### Scenario: 默认与选择书目
- **WHEN** 用户访问 `/exam/`
- **THEN** 默认展示第一本有试卷的书
- **AND** 有多本时提供书目选择，状态写入 `?book=<slug>`

#### Scenario: 分区与答案
- **WHEN** 页面渲染试卷
- **THEN** 按名词解释 / 简答 / 论述分区，显示题号、题干、分值与章节链接
- **AND** 答案默认隐藏，单题可展开，支持展开全部与收起全部
- **AND** 答案明确标注为「参考答案」

#### Scenario: 打印与跳转
- **WHEN** 用户打印或点击「用自检卡逐题复习」
- **THEN** 打印样式隐藏工具栏与按钮，保留题干与已展开答案
- **AND** 跳转链接指向 `/review/?slug=<slug>&n=<题数>&force=1`

### Requirement: 自动书目生命周期

自检卡与整套试卷 MUST 随书目增删自动更新，不依赖任何登记文件。

#### Scenario: 新增书
- **WHEN** 新增一本含 `exam.md` 的书并重新构建
- **THEN** 该书卡片包、索引条目、`/exam/` 书目与入口自动出现
- **AND** 无需修改代码或配置

#### Scenario: 删除书
- **WHEN** 删除一本书并重新构建
- **THEN** 该书卡片包、索引条目、试卷入口全部消失
- **AND** `dist/` 中不残留旧数据

### Requirement: 信任边界

试卷卡 MUST 标注为参考答案，MUST NOT 声称答案与原文逐字一致。

#### Scenario: 不承诺逐字溯源
- **WHEN** 展示或导出试卷卡
- **THEN** 不显示「答案可在原文检索」的承诺
- **AND** 不生成基于答案文本的原文高亮定位
- **AND** `readHref` 仅用于回到对应章节

### Requirement: 可复现

构建 MUST 在源数据不变时产出字节一致的试卷数据。

#### Scenario: 连续两次构建
- **WHEN** 源数据与 `SOURCE_DATE_EPOCH` 不变，连续构建两次
- **THEN** `dist/data/review-index.json` 与 `dist/data/review/<slug>.json` 字节一致
- **AND** 不新增独立时间戳，复用统一 `BUILD_TIME`
