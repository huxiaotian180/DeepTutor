# Tasks

## 1. 适配器脚本骨架

- [x] 1.1 新建 `openspec/changes/chapters-to-portal-adapter/adapter.mjs`（仅 Node 标准库，Node 16+）：扫描根目录两个章节包，逐书执行转换
- [x] 1.2 实现清理重建：删除 D1 清单中的生成物（`<base>.page.json`、`<base>.md`、`<base>.methodology.md`、`<base>.html`、`<base>.learnkb/`）后重新生成；不触碰 chapters/、SKILL.md、glossary.md、patterns.md、cheatsheet.md
- [x] 1.3 幂等自检：连跑两次，生成物除时间戳字段外逐字节一致（脚本内置 diff 自检并打印结果）
- [x] 1.4 章节解析器：`chapters/ch(\d+)-*.md` 按数字升序 → `u01…`；按 8 个 `##` 段落标题切分（Core Idea / Frameworks Introduced / Key Concepts / Mental Models / Anti-patterns / Worked Example / Key Takeaways / Connects To），缺段落警告不中断

## 2. 每书配置（D4）

- [x] 2.1 新建 `config/operating-logic-customer-value.json`：meta（title/creator/sourceType/mode/pageId/learningDepth/language/initialTheme）+ hero（eyebrow/lede/thesis）+ methodChapters（patterns.md 方法 → 章号映射，逐方法核对）
- [x] 2.2 新建 `config/rumelt-good-strategy-bad-strategy.json`：同上（rumelt 方法逐一核对章节归属；无把握的方法留空，按 D3 挂首章 + warn）
- [x] 2.3 配置校验：methodChapters 引用的章号必须存在；hero/meta 必填字段缺失即报错退出

## 3. unit-records 生成（spec R5/R6）

- [x] 3.1 `unit` 块：id/label（`单元 N`）/title（章 H1）/source（`《书名》第 N 章`）/core.text ← Core Idea /takeaways[].text ← Key Takeaways
- [x] 3.2 段落映射：frameworks ← Frameworks Introduced（id 按序 `fw-<unitId>-<n>`）；mentalModels / antiPatterns / workedExamples / connections ← 对应段落逐条
- [x] 3.3 glossary：解析书级 glossary.md 的 `- **term** — definition（ChN…）`，按 Ch 标注归入对应单元 `glossary[]`（id `gl-<unitId>-<n>`），definition 逐字
- [x] 3.4 claims 合成：Key Concepts → `kind=definition`；Key Takeaways → `kind=conclusion`；Anti-patterns → `kind=limitation`；id `c-<unitId>-<n>`，source 同 unit.source
- [x] 3.5 patterns.md 接线（D3）：每方法 → 一条 frameworks 条目（name/oneLine←How 首句/when←When to use 逐字）挂到 methodChapters 指定章节的 record，firstUnitId = 该章 unitId；无映射挂首章 + warn
- [x] 3.6 输出 `.learnkb/unit-records/uNN.json`，schemaVersion `learn-from-materials/unit-record-v2`

## 4. page.json 生成（spec R2/R4/R7）

- [x] 4.1 meta/hero ← 配置；contentUnits ← 章节顺序（id/label/title/source）
- [x] 4.2 glossary[]：全书术语（id `glNN`、units/firstUnitId 按章节标注、definition/context 逐字、related 留空数组）
- [x] 4.3 frameworks[]：章节 Frameworks Introduced 条目（id/name/oneLine/firstUnitId/source）+ patterns 方法条目（含 when）
- [x] 4.4 decisionRules[]（D7）：每条 Anti-pattern → {when←描述正文, do←同章 Key Takeaways 术语重合度最高者（最长公共术语数 + 顺序破平，确定性）, because←反模式名, source}
- [x] 4.5 relationships[]（D6）：每条 Connects To → {from←本章首框架 id, to←目标章首框架 id, type=relates, explanation←条目原文, source}
- [x] 4.6 methodLibrary：title/note ← 配置或空串；methods ← patterns.md 逐字映射（when/summary/steps ①②③ 切分/limits←Trade-offs）
- [x] 4.7 methodology 键：problem/outcome ← 配置，其余引用 methodology.json（D5）
- [x] 4.8 输出 `<base>.page.json`，字段结构与 `dist/books/jingying-luoji-learning/*.page.json` 参照一致

## 5. 其余生成物

- [x] 5.1 `.learnkb/units/uNN.md`：章节 md 逐字复制；`.learnkb/` 内原样复制源包 glossary.md / patterns.md / cheatsheet.md
- [x] 5.2 `.learnkb/INDEX.md`：从 SKILL.md 章节索引表机械生成
- [x] 5.3 `.learnkb/methodology.json`（D5）：一章一节点 + 顺序边（condition/handoff ← Connects To 指向下一章的条目），entryNodes/mainPath/problem/outcome 按设计
- [x] 5.4 `<base>.methodology.md`：methodology.json 节点/边的 Markdown 化（标题 + 逐字字段）
- [x] 5.5 `<base>.md`：SKILL.md 去 YAML frontmatter 后逐字
- [x] 5.6 `<base>.html`（D8）：meta refresh + `<a>` 兜底跳 `/book/<slug>/read/`

## 6. 门户配置

- [x] 6.1 `portal/tags.json` 补两个 slug 的标签（经营逻辑：经营/客户价值/盈利模式类；好战略：战略/决策/商业思维——对齐旧 good-strategy 条目风格），既有条目不动

## 7. 构建与验收

- [x] 7.1 跑 `node portal/build.mjs`：构建成功、书架 2 本、无 `page.json.meta/hero 缺失` 告警；记录路线剔除警告属预期
- [x] 7.2 复习卡：`review-index.json` 每本书 cloze/recall/apply/boundary 四类计数均 > 0；抽 20 张卡验证 answer 逐字回查到章节源文件
- [x] 7.3 id 稳定：`node portal/scripts/check-review-ids.mjs` 连跑两次构建，漂移 = 0
- [x] 7.4 阅读页：`/book/<slug>/read/` 13/19 单元可读、hash 深链、上/下一章可用（起 8099 静态服务浏览器验证）
- [x] 7.5 各页数据非空：书架（封面/标签）、门面页（hero/术语/框架/规则/方法论区）、搜索（两书条目命中）、图谱、方法库（patterns 卡 when/steps/limits 与源一致）、规则库、自检复习、方法论图（节点渲染、无 JS 异常）
- [x] 7.6 路线页 `/paths/`：正常渲染、旧 slug 步骤已剔除、无报错
- [x] 7.7 门面页「打开完整阅读」：点击落到内联阅读页（重定向 stub 生效）
- [x] 7.8 零侵入复核：`portal/build.mjs`、`portal/src/**` 与转换前逐字节一致；两个源包的既有文件未被修改
- [x] 7.9 规则配对抽查（D7 风险项）：每书抽 10 条 decisionRule 人工判读 when/do 语义配对，错位 > 2 条则收紧为「≥2 共享术语才配对，否则不出 do」并重新生成（实测术语重合信号为 0，保持 do ← 同章 takeaway[0]，偏差已记录进 design.md Risks）

## 8. 收尾

- [x] 8.1 跑 `openspec` 归档流程可用性检查（CLI 缺失则按项目约定手动归档到 `openspec/changes/archive/`）：CLI 不可用，已手动归档——delta spec 同步至 `openspec/specs/chapters-to-portal-adapter/spec.md`，change 目录移至 `openspec/changes/archive/2026-11-19-chapters-to-portal-adapter/`
- [x] 8.2 更新 `portal/README.md` 的「加新书」一节：补一段「章节格式书包走适配器」的说明（唯一允许的文档改动）
