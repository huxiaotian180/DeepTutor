# 主题策略支持降级：删书后构建自动通过

## Why

主题由 `portal/topic-strategy.json` 全量生成，但校验把「书库变化」当成错误：

- `assertTopicLibraryScope()` 遇到映射里的 slug / unit 不在书库、正文出现库外《书名》时直接抛错；
- `buildTopics()` 要求每个镜头覆盖当前书库的每一本书、且每主题至少 2 个证据格，否则抛错。

结果是删掉一本书、或新增一本书后忘改策略，整个构建失败，主题与其它页面一起无法产出。向导已经采用「降级保留 + 兜底」策略，主题需要同一套纪律：**书库变化降级，真正的策略格式错误才失败**。

## What Changes

- `assertTopicLibraryScope()` 改为审计函数，返回 `problems / warnings / suspended / degraded / missing`：
  - 映射或段落归属指向已不在书库的 slug / unit → 剔除并标记降级，不失败；
  - 正文出现库外《书名》→ 该主题下线（正文无法自动改写），构建不失败；
  - `_retiredBooks` 命中、段落写成字符串、缺 `text` / `books`、在库书未映射却出现在段落归属 → 仍构建失败（策略格式错误）。
- `buildTopics()` 按降级结果发布：
  - 证据格只保留当前书库的书；
  - 段落引用的书被过滤，引用为空则丢弃该段；
  - 有效证据少于 2 本的主题下线，构建告警；
  - 策略未覆盖的新书只告警，不再判定「缺证据格」失败。
- `topics.json` 升级为 `version: 2`，主题新增 `degraded` 与 `missing[]`，供页面与排查使用。
- 全部主题下线时发布 `topics: []`，构建通过；首页「本期主题」整块隐藏，`/topics/` 走既有空态。
- 确定性双跑、镜头顺序、单元重复引用告警保持不变。

## Non-goals

- 不自动改写主题正文：正文点名了已删的书，就下线该主题，不做静默替换。
- 不放宽 `_retiredBooks`：明确下架的书名仍让构建失败。
- 不改变证据格「explain 派生自 core、rule 派生自 takeaways[0]」的统一规则。
- 不引入单书主题：少于 2 本证据仍视为不成立。

## Impact

- 源文件：`portal/build.mjs`（主题审计与发布）、`portal/src/scripts/home.js`（0 主题时隐藏本期主题）。
- 产物：`dist/data/topics.json` 版本与字段变化；主题数量可能因降级减少甚至为 0。
- 规格：`cross-book-topics` 的「主题只能引用当前书库」改为「库外引用降级、格式错误才失败」，新增「降级与空态」要求。
- 交互：删书后 `node portal/build.mjs` 自动通过；向导由兜底主线和策略降级保证不空。
