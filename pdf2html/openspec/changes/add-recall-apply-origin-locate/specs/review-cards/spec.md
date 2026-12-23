# review-cards Specification

## ADDED Requirements

### Requirement: recall / apply 卡的原文定位锚点

`recall` / `apply` 两类卡 MUST 在能定位时携带 `locate` 文本锚点并写入 `readHref`，规则与已有三类一致：

- 片段 MUST 在该卡所属单元 md（剥离 Markdown 后）逐字命中
- 匹配 MUST 先尝试整段命中；全部失败时，取最长可命中子串，长度 ≥ 12 字，并去掉首尾标点
- 无法命中时 MUST NOT 写 `locate`，`readHref` 保持 `#<unitId>`

候选顺序：

| 卡型 | 候选 |
|---|---|
| `recall` | `answer[]` 各条目 |
| `apply` | 框架名 → `when` → `oneLine` |

#### Scenario: recall 整段命中
- **WHEN** 某 recall 卡的某个答案条目在单元 md 中逐字存在
- **THEN** 卡片带 `locate`，`readHref` 以 `#<unitId>@q` 结尾

#### Scenario: recall 最长子串回退
- **WHEN** recall 卡答案条目只有部分片段在 md 中存在
- **THEN** 取长度 ≥ 12 字的最长可命中子串作为 `locate`
- **AND** 片段首尾标点被裁掉

#### Scenario: apply 按优先级取锚点
- **WHEN** apply 卡的框架名、when、oneLine 中任一可命中
- **THEN** 按 框架名 → when → oneLine 的顺序取第一个整段命中项

#### Scenario: 无法定位则不写
- **WHEN** recall / apply 卡的全部候选都无法命中
- **THEN** 卡片不带 `locate`
- **AND** `readHref` 保持 `#<unitId>`，回退到单元顶部

#### Scenario: probe 漏覆盖修复
- **WHEN** probe 答案与 md 仅边缘措辞不同但存在 ≥ 12 字的公共子串
- **THEN** 该卡也生成 `locate`，不再漏覆盖

#### Scenario: id 不受影响
- **WHEN** 连续两次构建且素材未变
- **THEN** 新增 `locate` 不改变任何卡片 `id`
