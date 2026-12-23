# review-session Specification

## ADDED Requirements

### Requirement: 选择题点选自动判分

当卡片带 `options` 时，会话 MUST 以选择题形态呈现，MUST NOT 再要求用户手动点三档评分。

- 4 个选项 MUST 在答案展开前可见，MUST NOT 提前标出正确项。
- 点选后 MUST 立即标记对/错、展开答案与出处、写入本地状态。
- 判分映射：选对 → `s = good`；选错 → `s = again`。间隔重复规则不变。
- 选择题 MUST 计入会话的评分张数与抽检节奏（每 10 张抽检一次）。

#### Scenario: 选项不泄露答案
- **WHEN** 用户进入一张 `probe` 选择题且尚未点选
- **THEN** 四个选项以相同样式呈现，无任何正确性标记
- **AND** 答案区不可见

#### Scenario: 选对
- **WHEN** 用户点选 `correct === true` 的选项
- **THEN** 该选项标记为正确态，其余选项置灰
- **AND** 答案与 `source`、"回到原文"链接展开
- **AND** 该卡状态写入 `s = good`

#### Scenario: 选错
- **WHEN** 用户点选 `correct === false` 的选项
- **THEN** 所选项标记为错误态，正确项高亮
- **AND** 答案与出处展开
- **AND** 该卡状态写入 `s = again`

#### Scenario: 选择题键盘操作
- **WHEN** 卡片为选择题且处于焦点状态
- **THEN** `1`–`4` 分别选择对应选项
- **AND** 判分后 `Enter` 或 `→` 进入下一张

#### Scenario: 非选择题不受影响
- **WHEN** 卡片没有 `options` 字段
- **THEN** 会话保持「看答案 → 三档评分」的既有交互
- **AND** 键盘 `1/2/3` 仍对应三档评分
