# review-cards Specification

## ADDED Requirements

### Requirement: 可定位卡片带原文文本锚点

`boundary` / `probe` / `cloze` 三类卡 MUST 在能定位时携带 `locate` 文本锚点，并写入 `readHref`；`recall` / `apply` 本轮 MUST NOT 生成锚点。

- 锚点片段 MUST 先在该卡片所属单元 md（剥离 Markdown 标记后）校验命中，命中才写入
- `readHref` MUST 为 `/book/<slug>/read/#<unitId>@q<encodeURIComponent(locate)>`
- 无可定位片段的卡片 MUST 保持 `/book/<slug>/read/#<unitId>`

片段来源：

| 卡型 | 片段 |
|---|---|
| `boundary` / `probe` | `answer[0]`；失败时退回问题中的主语 |
| `cloze` | claim 判断句（即被挖空的整句）；失败时退回术语 |

#### Scenario: 判断句可定位
- **WHEN** 某 boundary 卡的答案判断句在该单元 md 中逐字存在
- **THEN** 卡片带 `locate`，且 `readHref` 以 `#<unitId>@q` 结尾
- **AND** 片段经过 `encodeURIComponent`

#### Scenario: 锚点不存在则不写
- **WHEN** 卡片答案与主语都无法在该单元 md 中命中
- **THEN** 卡片不带 `locate`
- **AND** `readHref` 保持 `#<unitId>`

#### Scenario: recall / apply 不生成锚点
- **WHEN** 生成 recall 或 apply 卡
- **THEN** 卡片不带 `locate`，`readHref` 保持 `#<unitId>`

#### Scenario: 卡片 id 不受影响
- **WHEN** 连续两次构建且素材未变
- **THEN** 新增 `locate` 不改变任何卡片的 `id`
