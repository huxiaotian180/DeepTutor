# Design

## Context

**源格式（book-to-skill 章节包，两本，段落结构实测完全一致）**

```
<包名>/
├── SKILL.md                 元信息（title/author/pages/chapters）+ 13~18 条核心框架（带 ChN 标注）+ 章节索引表
├── chapters/chNN-*.md       一章一文件，8 段固定结构：
│                            Core Idea / Frameworks Introduced / Key Concepts / Mental Models /
│                            Anti-patterns / Worked Example / Key Takeaways / Connects To
├── glossary.md              - **术语** — 定义（ChN、ChM）   ← 带章节标注
├── patterns.md              ## 方法名 / **When to use** / **How**（①②③）/ **Trade-offs**
└── cheatsheet.md            速查清单
```

**目标契约（build.mjs 实测消费的字段，多余文件不复制不报错）**

- 包根：`<base>.page.json`（meta/hero/contentUnits/frameworks/glossary/decisionRules/relationships/methodLibrary/methodology）、`<base>.md`（摘要）、`<base>.methodology.md`、`<base>.html`（均为 exists-check 复制，缺哪个跳哪个）
- `.learnkb/`：`units/*.md`（H1 标题 + H2 段落 → 阅读页与 units.json）、`unit-records/*.json`（unit-record-v2 → 复习卡四类派生）、`glossary.md` / `patterns.md` / `cheatsheet.md` / `INDEX.md` / `methodology.json`（白名单复制，patterns/cheatsheet 进门面与方法库页）
- 书包识别：build.mjs 扫工作区根，含 `*.page.json` 的目录即为书包；slug 默认 = page.json 文件基名
- 复习卡派生（既有逻辑，零改动）：boundary ← `claims[kind=limitation]`；apply ← `frameworks[when+firstUnitId]`；cloze ← `claims[kind∈definition/mechanism/method/conclusion]` 命中本书术语；recall ← 9 类锚点区块

**旧包参照**：`dist/books/jingying-luoji-learning/` 保留了完整的 page.json / unit-records / methodology.json 样例，字段结构以此为准。

## Goals / Non-Goals

**Goals**

- 两个章节包 → 两个合法书包，`node build.mjs` 零改动跑通
- 全部实质文案逐字可溯源到章节包源文件
- 复习卡 id 稳定（连跑零漂移），四类卡每本非零
- 适配器可清理重建（生成物清单固定，删掉重跑结果一致）

**Non-Goals**

- 不生成原生阅读页（full-fidelity HTML），只保证内联阅读完整
- 不重建证据层（无 PDF 页码，「看原文」自然不出现）
- 不重策展问题路线 / 跨书 contrasts（后续 change）
- 不回填已删的 7 本旧书

## Decisions

### D1: 生成物写入源包目录内，与 chapters/ 平级

**决定**：每个源包目录内追加固定清单：`<包名>.page.json`、`<包名>.md`、`<包名>.methodology.md`、`<包名>.html`、`<包名>.learnkb/`。base = slug = 目录名，零 slug-map 改动；build.mjs 对目录内多余文件（chapters/、SKILL.md 等）天然忽略（白名单复制）。

**理由**：唯一替代方案是根级独立目录，但 build.mjs 只扫工作区根一层，独立目录要么占两个根级目录位、要么改 slug-map——都比「源包内追加」贵。源包既有文件的不可触碰由 spec R1 保证（追加新文件 ≠ 修改既有文件）；清理重建 = 删除这 5 项生成物。

**对 proposal 措辞的修正**：proposal 写了「输出到独立目录」，本决策改为「源包内固定路径追加」——spec R2 已授权 design 决定位置，此处显式记录该偏差及理由。

### D2: unitId 按章节文件名数字后缀排序分配

**决定**：`chapters/ch(\d+)-*.md` 按数字升序 → `u01, u02, …`。经营逻辑 ch01–ch13 → u01–u13；好战略 ch00（引言）–ch18 → u01–u19（引言排最前，与书的物理顺序一致）。

**理由**：确定性规则，无配置、无歧义；重跑不漂移是复习卡 id 稳定的前提。

### D3: apply 卡经 patterns.md 接线，方法→章节映射放适配器配置

**决定**：patterns.md 每个方法整体作为一条 unit-record `frameworks[]` 条目（挂到映射章节的 record 上）：`name` ← 方法名、`oneLine` ← How 首句、`when` ← When to use（逐字）、`firstUnitId` ← 配置表给定的章节。方法→章节映射写在 change 目录的每书配置里（约 10 条/书）；无映射的方法挂首章并 warn。

**理由**：apply 卡的既有派生条件是 `frameworks[].when && firstUnitId === unitId`；章节 Frameworks Introduced 没有 when，唯一逐字可得的 when 来源是 patterns.md。映射表是结构性配置（章节号），不是文案。

### D4: 每书一份适配器配置，lede / thesis 是仅有的手写文案

**决定**：`openspec/changes/chapters-to-portal-adapter/config/<slug>.json` 含：`meta`（title/creator/sourceType/mode/pageId/learningDepth/language/initialTheme）、`hero`（eyebrow/lede/thesis）、`methodChapters`（D3 映射表）。适配器读取配置，不进源包。

**理由**：SKILL.md 无法机械抽出 lede/thesis 这类「一句话卖点」；与其用规则硬拼（必然改写原文），不如承认这是少量人工策展，收拢在 change 目录里显式可见。

### D5: methodology.json 一章一节点，字段逐字映射

**决定**：节点 = 章：`title` ← 章标题、`input` ← Core Idea 首句、`action` ← Core Idea 全文、`output` ← Key Takeaways[0]、`check` ← 空串、`role` ← `concept`、`unitIds` ← [本章 unitId]、`methodIds` ← 本章框架 id、`sources` ← 《书名》第 N 章。边 = 相邻章顺序边（`kind: main`）：`condition` / `handoff` ← 本章 Connects To 中指向下一章的条目原文（无则空串）。`entryNodes` = [首节点]，`mainPath` = 全部节点按序。`problem` / `outcome` ← D4 配置。

**理由**：方法论图渲染器消费 nodes/edges，字段缺口（如 check）渲染为空即可；所有非空文字逐字可溯源。一章一节点粒度粗于旧包（旧书 6 节点 / 13 单元），但结构成立、信息不编造。

### D6: relationships 从 Connects To 派生

**决定**：每条 Connects To 条目 → 一条 relationship：`from` ← 本章首个 framework id、`to` ← 目标章首个 framework id、`type` ← `relates`、`explanation` ← 条目原文、`source` ← 《书名》第 N 章。图谱页的 glossary / 决策规则节点由 build.mjs 自动聚合，无需额外处理。

**理由**：Connects To 是章节包里唯一的显式关系数据；`relates` 是最弱语义，不为凑 contrasts/causes 而升格解释。

### D7: decisionRules 从 Anti-patterns 派生，正向做法按术语重合度配对

**决定**：每条 Anti-pattern → 一条 rule：`when` ← 反模式描述（去名称后的正文）、`do` ← 同章 Key Takeaways 中与该描述共享本书术语最多的一条（并列取先出现者）、`because` ← 反模式名称、`source` ← 《书名》第 N 章。术语集 = 书级 glossary.md 的术语表；匹配完全确定性（最长公共术语数 + 顺序破平）。

**理由**：反模式天然是「when 不该这样」，同章 takeaway 常有对应正解（实测 ch09「先效率后稀缺」↔「先问我有什么别人学不会的」）；配对规则确定性，全部文字逐字。语义错位的风险由 source 指回章节兜底（读者可回查），并在 Risks 记录。

### D8: `<base>.html` 生成 5 行重定向 stub

**决定**：`<base>.html` = `meta refresh` + `<a>` 兜底，跳转 `/book/<slug>/read/`。门面页「打开完整阅读」链接因此不 404，落在内联阅读页。

**理由**：这是结构性胶水（无内容文案），不属于「生成原生阅读页」；比留着死链好，比改前端按钮便宜。

### D9: 明确不生成的文件

**决定**：`full_text.md`（证据层自动跳过，卡无「看原文」）、`page_map.json` / `source_map.json` / `source_manifest.json`（仅证据层消费）、`relation-ledger.json` / `action-rule-ledger.json` / `summary-ledger.json` / `unit-dependency-map.json` / `metadata.json`（build.mjs 不消费，白名单复制而已）、`practice.md`（无对应物）。

**理由**：生成物最小化 = 维护面最小化；缺哪个构建都有既定降级路径（exists-check / 精简包告警）。

## 待你否决的预定决策

| 编号 | 我替你拍的决定 | 若否决，改法是 |
|---|---|---|
| D1 | 生成物放源包内（与 chapters/ 平级） | 根级独立目录 + slug-map 补映射（多占根目录、多一份配置） |
| D3 | apply 卡挂 patterns.md 方法（一章可挂多个） | 不出 apply 卡（四类缺一，违背 spec R6） |
| D5 | 方法论图一章一节点 | 按 Frameworks Introduced 逐框架出节点（更细但边全靠顺序边，信息增量低） |
| D7 | 反模式↔takeaway 术语重合配对 | 反模式只进 boundary 卡，decisionRules 留空（规则库两本书为空） |
| D8 | html 用重定向 stub | 不生成，接受门面页死链（等后续 change 改前端） |

## Risks

- **配对语义错位（D7）——已验收（任务 7.9）**：实测两书术语重合度几乎全为 0（经营逻辑 49/56、好战略 77/78 的反模式↔takeaway 共享 glossary 术语数为 0；即使把术语池扩到各章 Key Concepts 概念名，≥2 重合仍为 0 条）。「共享最多」因此退化为「取同章第一条 takeaway」。抽 10 条/书判读：好战略错位 0 条，经营逻辑错位约 4/9 条。**处置**：不执行「≥2 才配对」预案（会让全部 134 条规则 do 为空，规则库退化，违背 R7 精神）；保持 do ← 同章 takeaway[0]（章主旨、逐字、source 可回查），错位风险由 source 指回章节兜底。此为 D7 机制实测失效后的记录性偏差。
- **方法论图信息量低于旧包（D5）**：一章一节点、check 为空，右栏说明可能偏薄。缓解：验收看渲染结果；不满意再按框架粒度加密（见待否决表）。
- **复习卡量级变化**：旧 2 书 1278 张的构成与新生成不同（caps 上限相同，素材条数不同），进度localStorage 里旧卡 id 全部失效属预期（书都换了）。
- **rumelt 引言章（u01）内容偏薄**：引言多为导览性文字，boundary/cloze 产出可能稀少。缓解：spec R6 是「每本书四类非零」不是「每章非零」，可接受。
- **vendor 指纹校验**：`lfm-graph-studio.js` 快照与「原书」绑定，而原书已删——但快照在 portal/src/vendor/ 本地存在，构建只比对本地文件，不受源包删除影响。
