# exam-review Delta

## MODIFIED Requirements

### Requirement: 整套试卷页

门户 MUST 提供 `/exam/` 路由，用与自检卡同源的数据展示整套试卷。

#### Scenario: 默认与选择书目
- **WHEN** 用户访问 `/exam/`
- **THEN** 默认展示第一本有试卷的书
- **AND** 有多本时提供书目选择，状态写入 `?book=<slug>`
- **AND** 闭卷演练状态写入 `?mode=mock`，刷新或分享链接后保持不变

#### Scenario: 分区与答案
- **WHEN** 页面渲染试卷
- **THEN** 按名词解释 / 简答 / 论述分区，显示题号、题干、分值与章节链接
- **AND** 答案默认隐藏，单题可展开，支持展开全部与收起全部
- **AND** 答案明确标注为「参考答案」

#### Scenario: 打印与跳转
- **WHEN** 用户打印或点击「用自检卡逐题复习」
- **THEN** 打印样式隐藏工具栏、评分按钮与操作按钮，保留题干与已展开答案
- **AND** 跳转链接指向 `/review/?slug=<slug>&n=<题数>&force=1`

## ADDED Requirements

### Requirement: 闭卷演练

`/exam/` MUST 支持 `?mode=mock` 的闭卷演练：逐题先自评再看答案，评分写回与 `/review/` 相同的本地状态；演练 MUST NOT 自动判分或折算分数。

#### Scenario: 进入与退出
- **WHEN** 用户点击「闭卷演练」
- **THEN** 答案全部收起，每题出现「没答上 / 勉强 / 说清了」三档按钮
- **AND** URL 写入 `mode=mock`
- **AND** 点击「退出闭卷」恢复阅读模式并移除该参数

#### Scenario: 先自评再看答案
- **WHEN** 用户在未展开答案时点击任一档
- **THEN** 该卡状态立即写入 localStorage，与 `/review/` 共用同一键
- **AND** 参考答案自动展开，三档按钮置灰并保留所选档位
- **AND** 显示该卡的下次到期日期
- **AND** 评分后不自动滚动或跳转，用户自行继续

#### Scenario: 偷看答案不计分
- **WHEN** 用户点击「偷看参考答案」而未评分
- **THEN** 答案展开，但不写入任何进度
- **AND** 该题在结束时计为「未评」
- **AND** 用户可以随后正常评分，评分后才计入进度

#### Scenario: 计时跨刷新续算
- **WHEN** 用户进入闭卷演练并在 `mm:ss` 正向计时中刷新页面
- **THEN** 计时从原起始时间继续，不重置
- **AND** 起始时间存于 `sessionStorage` 的 `review-mock-timer:<slug>`
- **AND** 退出闭卷、结束演练或切换书目时清除该键

#### Scenario: 结束统计
- **WHEN** 用户评完所有题或点击「结束演练」
- **THEN** 显示三档计数、未评数量与总用时
- **AND** MUST NOT 显示折算分数或自动判分结果
- **AND** 提供「再来一轮」「进入逐题自检」「退出闭卷」三个动作
