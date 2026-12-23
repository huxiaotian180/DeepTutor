# review-session Delta

## MODIFIED Requirements

### Requirement: 复习进度本地持久化

复习进度 MUST 存储于 localStorage 键 `knowledge-learning-assistant-portal-review:v1`，MUST NOT 读写原生 HTML 的 `knowledge-learning-assistant-mistakes*` / `-notes*` / `-reader-profile*` 键。

每条状态 MUST 包含：`slug`、`s`（`again|hard|good`）、`due`（`YYYY-MM-DD`）、`n`（连对次数）、`lapses`、`last`。

记录 MUST NOT 因卡片暂时消失而自动删除：书被移除或题号调整后，旧记录保留，仅在对账时被排除；书加回来时进度可继续使用。

#### Scenario: 刷新后保留
- **WHEN** 用户评分后刷新页面
- **THEN** 已评卡片不再出现在当次到期列表中（除按间隔到期）
- **AND** 会话统计与下次到期日期与刷新前一致

#### Scenario: 存储不可用
- **WHEN** localStorage 被禁用或写入抛错
- **THEN** 复习仍可继续（内存态）
- **AND** 页面顶部显示"本次进度不会保存"
- **AND** 不出现未捕获异常

#### Scenario: 状态损坏
- **WHEN** 存储的 JSON 解析失败或 `v` 不匹配
- **THEN** 重置为空状态并静默重建
- **AND** 不阻塞进入复习

#### Scenario: 不污染书内数据
- **WHEN** 用户完成任意评分
- **THEN** localStorage 中不含任何以 `knowledge-learning-assistant-mistakes`、`-notes`、`-reader-profile` 为前缀的新写入

#### Scenario: 导入进度
- **WHEN** 用户选择导出的进度 JSON
- **THEN** 校验 `v === 1` 且 `cards` 为对象后才写入
- **AND** 确认后整体替换现有记录，不与现有记录逐条合并
- **AND** JSON 无效时就地报错，现有记录保持不变

#### Scenario: 清空进度
- **WHEN** 用户选择清空进度并二次确认
- **THEN** 删除 `knowledge-learning-assistant-portal-review:v1` 整个键
- **AND** 首页与列表页计数归零，其它 local 数据不受影响

### Requirement: 入口与计数

首页 MUST 显示"今日待复习 N 张"，N 为 0 时 MUST 隐藏该入口；门面页与阅读页 MUST 提供本书级入口。计数 MUST 由本地状态直接计算，MUST NOT 为计数请求单书卡片包 `review/<slug>.json`。

计数 MUST 只统计 `review-index.json` 中仍存在的卡片；孤儿记录（已删除的书或已改题号的卡）MUST 被排除，但 MUST NOT 被自动删除。索引缺少 `cardKeys` 或请求失败时，计数 MUST 回退为本地口径，不得归零。

#### Scenario: 首页计数
- **WHEN** 用户打开首页且本地存在到期卡片
- **THEN** 顶部显示"今日待复习 N 张 · 开始复习"，点击进入 `/review`
- **AND** 页面未请求任何单书卡片包 `data/review/<slug>.json`

#### Scenario: 无到期卡
- **WHEN** 本地无到期卡片或从未复习过
- **THEN** 首页不显示该条入口

#### Scenario: 删书后计数不掺水
- **WHEN** 用户删除了某本书并重新构建，本地仍保留该书卡片记录
- **THEN** 首页与 `/review/` 的"今日到期"都不包含这些卡
- **AND** 两个页面的到期数与实际可练卡数一致
- **AND** 列表页显示"清理 N 条失效进度"

#### Scenario: 索引不可用时回退
- **WHEN** `review-index.json` 请求失败或旧版本缺少 `cardKeys`
- **THEN** 计数退回本地口径并保持可用
- **AND** 不把已记录卡片误判为失效

#### Scenario: 门面页入口
- **WHEN** 用户打开某本书的门面页且该书 `cards > 0`
- **THEN** 显示"本书自检 <cards> 张"入口指向 `/review?slug=<slug>`

#### Scenario: 阅读页闭环节点
- **WHEN** 用户读完某单元并滚动到底部
- **THEN** 显示"复习本章"入口指向 `/review?slug=<slug>&unit=<unitId>`
