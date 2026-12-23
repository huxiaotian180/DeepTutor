# cross-book-topics Specification

## MODIFIED Requirements

### Requirement: 主题只能引用当前书库

跨书主题的 `books[]`、`cells[]` 与全部展示文案 MUST 只引用当前书库中的书。

引用库外书目的处理 MUST 区分「书库变化」与「策略错误」：

- 映射的 slug / unit 已不在书库、段落归属含已删书 → 剔除对应证据与引用，标记该主题降级，构建 MUST NOT 失败；
- 正文出现当前书库之外的《书名》→ 该主题下线，构建 MUST NOT 失败；
- 文案命中 `_retiredBooks`、段落写成字符串、缺 `text` / `books`、在库书未映射却出现在段落归属 → 构建 MUST 失败。

#### Scenario: 结构字段指向已删的书
- **WHEN** 某镜头 `books` 里的 slug 已不在当前书库
- **THEN** 该书不再出现在证据格，主题 `degraded` 为 `true`
- **AND** 构建通过，告警指出镜头 id 与被剔除的 slug

#### Scenario: 映射的单元已不存在
- **WHEN** 某镜头映射的 `slug/unit` 在当前书库中找不到该单元
- **THEN** 该证据格被剔除，`missing[]` 记录原因
- **AND** 构建通过

#### Scenario: 正文提到已下架的书
- **WHEN** 某主题的 `verdict`、`consensus`、`divergence`、`complement` 或 `cells` 文案包含 `_retiredBooks` 中的书名
- **THEN** 构建失败并输出 `主题.字段 提到已下架书目「书名」`

#### Scenario: 正文引用库外书名
- **WHEN** 文案出现《书名》，且该书名不在当前书库
- **THEN** 该主题下线，构建通过
- **AND** 告警指出主题 id、字段与书名

#### Scenario: 当前书库内引用不受影响
- **WHEN** 文案只提到当前书库的书名或其 `books[].label` 简称
- **THEN** 构建通过
- **AND** 主题页正常渲染证据格与段落引用

#### Scenario: 策略格式错误仍然失败
- **WHEN** 某镜头段落写成字符串、缺少 `text` 或 `books`，或在库书未映射却出现在段落归属
- **THEN** 构建以非零状态退出并指出段落位置

## ADDED Requirements

### Requirement: 主题降级与空态

主题 MUST 能在书库增减时自动降级，构建 MUST NOT 因为书被删除或新增而失败。

- 每主题的有效证据书数少于 2 时，该主题 MUST 下线并告警；
- 段落引用的书被剔除后引用为空时，该段落 MUST 丢弃；
- 策略未覆盖的新书 MUST 只告警，不影响已有主题发布；
- 全部主题下线时 `topics.json` MUST 发布空数组，首页「本期主题」MUST 隐藏，`/topics/` MUST 展示空态；
- `topics.json` MUST 标记 `degraded` 与 `missing[]`，供排查使用。

#### Scenario: 删书后主题降级
- **WHEN** 一本书被移出书库且其余主题仍有至少 2 本证据
- **THEN** 受影响的主题剔除该书证据与引用，`degraded` 为 `true`
- **AND** 构建成功

#### Scenario: 证据不足的主题下线
- **WHEN** 某主题剔除失效证据后只剩 1 本书
- **THEN** 该主题不出现在 `topics.json`
- **AND** 构建输出下线告警

#### Scenario: 新增书未映射
- **WHEN** 书库新增一本 `topic-strategy.json` 未覆盖的书
- **THEN** 构建成功，已有主题照常发布
- **AND** 告警提示该书缺少主题映射

#### Scenario: 主题全部下线
- **WHEN** 书库只剩一本书，所有主题的有效证据都不足 2 本
- **THEN** `topics.json` 的 `topics` 为空数组，构建成功
- **AND** 首页不渲染「本期主题」，`/topics/` 显示空态
