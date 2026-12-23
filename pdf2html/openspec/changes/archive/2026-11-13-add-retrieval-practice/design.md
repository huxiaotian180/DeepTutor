# Design

## Context

`learnkb/unit-records/<unitId>.json` 是 `learn-from-materials` 产出的**结构化单元记录**（v2 schema），已随构建复制到 `dist/books/:slug/`，但门户前端从未引用。实测字段：

```
unit-records/u05.json
├── unit        { id, label, title, source,
│                 core:{ text },                        核心思想（1 条）
│                 takeaways:[{ id, text }],              行动要点
│                 conclusions:[{ title, source, summary:{ text }, points }],  完整展开结论
│                 frameworks:[{ name, … }] }           ← 仅展示用，不含 when
├── frameworks  [{ id, name, oneLine, when, firstUnitId, source }]   富字段版（唯一可用）
├── glossary    [{ id, term, definition, context, related, source }]
├── claims      [{ id, kind, text, source, sourceIds[], … }]   ★ 主张
├── sections    { mentalModels[], antiPatterns[], workedExamples[], connections[] }   值为"正文 + 内联出处"字符串
└── focusAreas  [{ id, title, unitId, abilities[], source }]   ★ 自检考点，abilities⊆{记忆,解释,应用,迁移}
```

**字段位置已全库审计（2026-11-13）**：`core` / `takeaways` / `conclusions` **全部在 `unit` 之下，非顶层**（覆盖率 116/116）；顶层 `frameworks` 486/486 条目均带 `when` 与 `source`；`sections.*` 共 1679 个值，**全部**为带内联出处的字符串（初稿写的 1260/1192 是只统计到 94 个单元时的数字，漏了 the-crux）。

全项目实测规模：`claims` 3769 条（其中 `limitation` 53 条）、`focusAreas` 598 条、`frameworks` 486 个、`glossary` 781 条、单元 116 篇（8 本书；`ai-career-competition` 无 `learnkb/`）。

关键事实：**8 本书的 `question-bank.json` 全为 0 条**。素材里没有"题目"，只有"主张"和"考点"。

## Goals / Non-Goals

**Goals**
- 让读者不离开门户就能被追问：读一章 → 答一组卡 → 看到与原文的差距
- 每张卡的答案都能点回原文页码与单元，杜绝"看起来对"的内容
- 复习状态可跨书累计、可刷新保留、可导出，零后端
- 加新书 = 跑构建，自动获得该书的复习卡，零改代码

**Non-Goals**
- 不生成任何新的知识性文本（不改写、不扩写、不合成答案）
- 不做自动判分、不做 LLM 出题、不做在线题库
- 不做跨书学习仪表盘（读取原生 `mistakes`/`notes` 键）——留给 `add-learning-dashboard`
- 不做移动端手势、不做推送提醒、不做账户

## Decisions

### D1: 不编题库，用"遮住原文"代替"另写一题"

**决定**：所有卡片由素材机械派生，问题只是"线索 + 模板"，答案一律是该单元素材里的原文条目 + `source`。

**理由**：
- `question-bank.json` 全空说明上游流水线**刻意**没编题；门户若自行编题，就等于引入一层无法溯源的二手内容，与整个项目"每条结论带 PDF 页码"的纪律冲突。
- 机械派生的卡可以审计：任何一张卡的答案都能在 `unit-records` 里 grep 到。
- 检索练习的有效性来自"先回忆再对照"，不来自题面是否精巧。

**替代方案**：
- 用模型为每章生成 5 道选择题：题面质量高但答案不可溯源、易出现"看似正确"的幻觉，且每次重建结果不稳定（会破坏复习状态），被拒绝。
- 直接暴露 `practice.md` 的考点列表当题目：考点是"要会什么"（解释 X、应用 Y），不是"问什么"，读者仍然无话可说，被拒绝。

### D2: 四种卡型，全部锚定到素材结构

| 卡型 | 来源字段 | 问题形态 | 答案 | 生成条件 | 每单元上限 |
|---|---|---|---|---|---|
| `cloze` 术语填空 | `claims[].text` × 本书 `glossary` 词条 | claim 原文中把命中的术语挖空为 `____` | 被挖空的术语（含 definition 首句） | claim.kind ∈ {definition, mechanism, method, conclusion} 且正文命中 ≥1 个本书术语 | 3 |
| `recall` 段落复述 | `unit.core.text` / 顶层 `frameworks` / `glossary` / `sections.*` / `unit.takeaways[].text` / `unit.conclusions[].summary.text` | "本章的〈段名〉说了什么？合上原文先自己说一遍" | 该段全部条目原文（已剥离内联出处） | 该段非空 | 6 |
| `apply` 框架应用 | `frameworks[]`（`firstUnitId` 去重） | "当……（`when` 原文）时，应该用什么框架、怎么下手？" | `name` + `oneLine` | `when` 非空 | 4 |
| `boundary` 边界承认 | `claims[kind == 'limitation']` | "作者在哪里承认了这套说法的边界或失效条件？" | claim 原文 + `source` | 存在 limitation claim | 3 |

**理由**：四种卡型分别对应 Bloom 四层——cloze≈记忆、recall≈解释、apply≈应用、boundary≈判断（迁移的前置）。`recall` 是主力（每单元 6 张，覆盖 9 个段位），`boundary` 数量最少（全书 53 条）但价值最高，因为它训练"这套方法什么时候不成立"。

**排序与截断**：单元内按 `boundary > apply > cloze > recall` 优先，逐类生成后按上表上限截断。按 D2 规则做的离线预演产出 **1263 张**（见「数据预演」）。

> **实施偏差：已取消「单元总数上限 12」**。落地时确认它与离线预演的算法并不一致——加上该上限只得 1213 张（`recall` 少 48 张）。因为截断按卡型优先级执行，先被砍掉的永远是末尾段位 `takeaways` / `conclusions`，而这两段恰是行动价值最高的。最终只保留分卡型上限（cloze 3 / recall 6 / apply 4 / boundary 3），实测单单元最多 11 张，从未触及 12。

### D3: 卡片 id 必须跨重建稳定

**决定**：id 一律由内容锚点派生，禁止使用数组下标或时间戳：

```
<slug>::<unitId>::recall::<anchor>          anchor ∈ core|frameworks|glossary|mentalModels|antiPatterns|workedExamples|takeaways|conclusions|connections
<slug>::<unitId>::apply::<frameworkId>
<slug>::<unitId>::cloze::<claimId>
<slug>::<unitId>::boundary::<claimId>
```

**理由**：复习状态（何时到期、连对几次）以 id 为键存在 localStorage。若 id 随重建漂移（下标、随机、排序变化），下次 `node build.mjs` 后所有进度归零——这是最容易埋下的自毁式设计。

**验收**：连续两次构建，`review/<slug>.json` 的 id 集合与顺序完全一致（见 spec 场景）。

### D4: 按书分文件，禁止一次性加载全站卡片

**决定**：
- `dist/data/review-index.json`：`{ books: [{ slug, title, units: count, cards: count }], total }`，约 10KB，供首页/门面页显示计数与入口。
- `dist/data/review/<slug>.json`：单书全量卡片（预计 60~150KB，实测 84~365KB，最大 `the-crux-learning` 365KB、gzip 后 72KB），复习会话按需 fetch。

**理由**：全站 1100+ 张卡合成一个文件约 1MB+，会让复习页首屏变成第二个 `graph.json`（1.65MB 的前车之鉴）。单次会话只需要一本书。

**跨书计数怎么办**：`localStorage` 里的复习状态条目自带 `slug` 字段，首页统计"今日待复习 N 张"直接遍历本地状态计算，**不加载任何 review 数据文件**——首页 payload 零增长。

**替代方案**：单文件 + 首屏 gzip（约 250KB）——省一次请求但拖慢首页，且违背"首页只读 manifest"的既有边界，被拒绝。

### D5: 三档自评 + 简化间隔重复，不做判分

**决定**：
- 三档：`again`（没答上）/ `hard`（勉强答到要点）/ `good`（说清了）
- 间隔：`good` 走序列 `[1, 3, 7, 14, 30, 60]` 天（按连对次数取索引，到顶后固定 60 天）；`hard` 固定 +3 天且连对次数不变；`again` → +1 天、连对次数归零、`lapses+1`
- 到期判定：`due <= 当天日期`（按本地时区，只比 `YYYY-MM-DD`，不做时分）
- 新卡：未评过的卡视为"已到期"，单次会话新卡补足到 **20 张**，按 `book → unit 顺序 → 卡型优先级` 取，并做一次稳定的确定性打散（种子 = 日期，保证同一天多次进入顺序一致）

**理由**：自动判分对开放式复述只能靠关键词匹配，会把"用自己的话讲对了"判错，制造挫败感；三档自评 + 抽检（D6）在成本与可信度之间更划算。SM-2 的 ease factor 对 1100 张卡的个人使用是过度设计。

**存储**：单键 `knowledge-learning-assistant-portal-review:v1`，一个 JSON blob：

```json
{ "v": 1, "updatedAt": "2026-11-13",
  "cards": { "<cardId>": { "slug": "good-to-great", "s": "good", "due": "2026-11-20", "n": 2, "lapses": 0, "last": "2026-11-13" } } }
```

1100 张 × ~90B ≈ 100KB，远低于 localStorage 5MB 限额；写入失败（隐私模式/配额）时降级为内存态并提示"本次进度不保存"，不阻塞复习。

### D6: 抽检防自欺

**决定**：每完成 10 张评分，随机插入 1 张"连对次数 ≥2 且未到期"的旧卡；若该卡被评为 `again`，连对次数归零、按 `again` 重新计时，并在会话统计里标记为"抽检失效"。

**理由**：自评机制最大的敌人是自我宽容——一路点"答对了"，卡片会以 60 天为周期永久消失。抽检用极低成本恢复校准。

### D7: 复习页不引入 marked，答案按纯文本渲染

**决定**：答案区用纯文本 + 换行分行（`white-space: pre-wrap`），不解析 Markdown，不引 CDN。

**理由**：`unit-records` 的答案都是短句/条目，不含复杂 Markdown；而 `read.js` 已有的 CDN 依赖（marked）是已知的离线风险项（README「已知限制」）。复习页要能在断网/内网用，否则"每天 5 分钟"的习惯会被第一次加载失败杀死。

### D8: 复习入口三处，但只做一处主线

- `/review`（全站）：默认"混合"模式，按书分组显示到期数量，进入后以书为作用域开始会话；支持 `?slug=`、`?type=`、`?n=` 参数
- 首页：书架顶部一条"今日待复习 N 张 · 开始复习"（N=0 时不显示该条）
- 门面页 / 阅读页：本书"自检 N 张"入口 → `/review?slug=<slug>`；阅读页在单元底部追加"复习本章"→ `/review?slug=<slug>&unit=<id>`

**理由**：阅读页底部的入口把"读完"和"自检"接在一起，这是唯一能形成闭环的位置；首页承担"回来"的理由；门面页只做书级入口，不额外造页面。

## Data Contract

`dist/data/review-index.json`：

```json
{
  "generatedAt": "2026-11-13T…",
  "total": 1278,
  "books": [
    { "slug": "good-to-great", "title": "从优秀到卓越", "units": 12, "cards": 131,
      "unitCards": [{ "id": "u00", "title": "前言：从优秀到卓越的研究缘起", "cards": 11 }] }
  ],
  "skipped": { "noSource": 0, "emptyAnchor": 0, "noRecord": 1 }
}
```

`dist/data/review/<slug>.json`：

```json
{
  "slug": "good-to-great", "title": "从优秀到卓越",
  "cards": [
    {
      "id": "good-to-great::u05::apply::f-hedgehog",
      "unit": "u05", "unitTitle": "第五章：刺猬理念（三环内部的简化）",
      "type": "apply", "level": "应用",
      "prompt": "当组织需要确定长期战略方向、聚焦核心、避免盲目多元扩张时，应该用什么框架、怎么下手？",
      "answer": ["刺猬理念（三环理论）：把复杂世界简化为对三环交叉处的深刻理解，并据此指导所有决策。"],
      "answerKind": "framework",
      "source": "从优秀到卓越：吉姆柯林斯.pdf · 第五章… · PDF第122–125页",
      "readHref": "/book/good-to-great/read/#u05",
      "objectiveIds": ["fa-u05"],
      "answerLabels": ["刺猬理念（三环理论）"]
    }
  ]
}
```

`answerLabels` 为**可选**字段，与 `answer` 逐项对应，只在答案需要标签时出现：`cloze` 卡输出被挖空的术语、`recall` 卡输出 `conclusions[].title` 这类条目名。前端遇到标签与正文相同时不重复渲染。

`level` 由该单元的 `focusAreas[].abilities` 推导（取卡型对应的能力标签：cloze→记忆、recall→解释、apply→应用、boundary→迁移），用于 D8 的 `?type=` 筛选与后续按能力统计。`objectiveIds` 让卡片能反查"这张卡对应哪个考点"。

## 数据预演（2026-11-13，按 D2/D3 规则离线模拟，未落代码）

```
book                                        units cards  boundary apply cloze recall
ai-reshapes-business-10-lectures-learning      10   120        1    40    30     49
good-strategy-bad-strategy-learning            19   217        7    48    55    107
good-to-great 2（the-crux）                    22   240       16    86    30    108
good-to-great                                  12   108        0    12    24     72
leadership-challenge-7-learning                15   172        7    48    42     75
storm-learning                                 14   129        1    36     9     83
toad-counseling                                17   193        9    62    39     83
zhineng-ai-era-learning                         7    84       10    26    21     27
TOTAL                                        116  1263       51   358   250    604
```

三个结论：

1. **总量 1263 张**，落在 1100~1400 的预估区间内；单书最大 240 张（the-crux），单书 JSON 预计 < 100KB —— D4 的分文件决策成立。
2. **`recall` 是主力（604 张，48%）**，符合「复述优先」的设计意图；`cloze` 仅 250 张，因为多数 claim 正文里并不出现本书术语（这也验证了「术语填空不能当主力卡型」）。
3. **`boundary` 只有 51 张且高度不均**：`good-to-great` 为 0，`ai-reshapes`/`storm` 各 1，而 the-crux 有 16。因此「判断力」不能做成独立栏目（Open Question 3 维持「不做」），且 `good-to-great` 的门面页不应承诺「边界卡」这种卖点。

**实测对照（2026-11-13 落地后）**：总量 **1278 张**——`recall 619 / apply 358 / cloze 250 / boundary 51`。三型与预演精确一致；`recall` 多 15 张，来源是 D9 切分修正（首版实现因原正则缺陷丢掉 17 个带空格文件名的段落，即 1261 张，修好后全部找回）。残余 2 张差额来自预演脚本与实现细节的差异，未逐条追平，总偏差 1.2%，在任务 5.1 允许的 ±5% 内。

### D9: 内联出处必须拆成 answer + source

**决定**：`sections.*` 的值形如 `"〈正文〉 〈文件名〉.pdf · 第X章… · PDF第n页"`，生成卡片时 MUST 用“最后一个空白 + 以 `.pdf|.epub|.docx|.mobi` 开头的片段”作为分隔点切开：前半进 `answer`，后半进 `source`。切不开的项整条进 `answer` 且 `source` 留空（随后按 D1 被丢弃）。

**理由**：不拆就会把 PDF 页码渲染进答案正文，读者看到的是“答案里夹着出处”，复习体验与溯源纪律同时崩坏；而 `source` 为空则无法满足“每张卡可点回原文”的要求，宁可不出卡。

**已验证（原正则被否决）**：`^(.*?)\s+([^\s]+\.(?:pdf|PDF|epub|docx|mobi)\s*·.*)$` 里的 `[^\s]+` 匹配不了带空格的文件名——本书库真实存在 `AI 重塑商业10讲.pdf`，该正则会把出处留在答案正文里（首版因此整条丢弃了 17 个段落）。落地改为「先定位 `\.(pdf|epub|docx|mobi)\s*·` 的位置，再回退到它之前最后一个句末标点（`。！？；」』.!?;`）」切分，拆不出的整条丢弃。修复后 1679 个 `sections.*` 值全部正确处理。

### D10: 只用顶层 `frameworks`，忽略 `unit.frameworks`

**决定**：`apply` 卡与 `recall/frameworks` 段一律读顶层 `frameworks`（含 `id/when/oneLine/source`）；`unit.frameworks` 只有展示字段、无 `when`，不参与生成。

**理由**：两处同名字段并存，若混用会导致同一框架既出不了 `apply` 卡（缺 `when`）又被重复计入段位，卡数与去重逻辑都会失控。

## Risks / Trade-offs

| 风险 | 影响 | 缓解 |
|---|---|---|
| 复述卡问题过于通用（"本章要点是什么"），读者容易自欺 | 高 | D6 抽检；recall 卡的问题绑定具体段名（"反例与错误做法"而不是"要点"）；统计里显示"抽检失效 N 次" |
| 卡片 id 漂移导致进度归零 | 高 | D3 内容锚点 id + spec 里"两次构建 id 一致"的硬验收 |
| `cloze` 挖空后变成送分题（术语在上下文里被重复提示） | 中 | 挖空最多 2 个、优先选最长术语、挖空后若剩余可推理线索过强（同段出现 definition 关键词）则降级为 recall |
| 1100~1400 张卡对个人是"又一个做不完的清单" | 高 | 单次会话上限 20 张、支持按书/按卡型/按能力筛选、明确展示"今日到期 N 张"而不是总量；不做"完成度百分比" |
| `ai-career-competition` 无 `learnkb/`，复习页出现空书 | 低 | `review-index.json` 不含该书；`/review?slug=ai-career-competition` 显示"本书为精简包，暂无自检卡" + 原生 HTML 链接（与阅读页回退口径一致） |
| localStorage 被用户清空 / 换浏览器 | 中 | 会话结束提供"导出进度 JSON"；导入留给后续 change，不在此次范围 |
| 三档自评没有反作弊，仍可能整本刷成 60 天 | 中 | 抽检 + `lapses` 可见；不追求"杜绝"，只追求"可见" |
| `boundary` 卡分布不均（51 张，`good-to-great` 为 0） | 中 | 仅作混合流中的卡型标签，不做独立栏目；按书显示卡型分布，不承诺每本都有全部四型 |
| `cloze` 卡在部分书占比过低（storm 9 张 / 129） | 低 | 卡型按实际产出展示，不强行凑数；缺失的卡型在筛选器中隐藏而非置灰 |

## Migration Plan

纯新增，无迁移。

1. `buildReviewIndex()` 接入 `build.mjs` 主流程（失败只 warn，不阻断其它产物：这类书跳过并计入 `skipped`）
2. `/review` 路由与页面
3. 三处入口接入
4. 浏览器验收（含 localStorage 持久化、深链回阅读页、375px）

## Open Questions

1. **要不要把"答对"的卡也回写进原生 HTML 的错题本？**（倾向不做：原生 `mistakes` 是手工录入结构，写入会造成 schema 污染；跨书聚合改为只读，见 `add-learning-dashboard`）
2. **recall 卡是否要把答案拆成"条目 1/2/3"逐条自评？**（倾向不做：逐条会把 5 分钟会话拖成 15 分钟，且条目粒度不一致）
3. **是否给 boundary 卡单独一个"判断力"入口？**（倾向暂不做：53 张卡撑不起一个栏目，先进混合流）
