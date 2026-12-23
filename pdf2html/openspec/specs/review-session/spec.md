# review-session Specification

## Purpose

定义复习会话层的行为契约：复习页路由与分流、三档评分交互、本地持久化与不可用降级、间隔重复与抽检规则、会话规模边界、入口计数与会话结果。会话只消费 `review-cards` 产出的卡片，不自行生成或改写内容。
## Requirements
### Requirement: 复习页路由

门户 MUST 提供 `/review` 路由（`dist/review/index.html`），支持查询参数 `?slug=`、`?type=`、`?unit=`、`?n=`。

#### Scenario: 无参数进入
- **WHEN** 用户访问 `/review`
- **THEN** 显示按书分组的"今日到期 N 张"列表
- **AND** 每项显示书名、到期张数、该书总卡数

#### Scenario: 指定书进入会话
- **WHEN** 用户访问 `/review?slug=good-to-great`
- **THEN** 直接进入该书的复习会话
- **AND** 页面标题为 `<书名> · 自检 · 知识库门户`

#### Scenario: 指定单元筛选
- **WHEN** 用户访问 `/review?slug=good-to-great&unit=u05`
- **THEN** 会话只包含 `u05` 的卡片
- **AND** 若该单元无卡，显示"该单元暂无自检卡"并提供"复习整本书"链接

#### Scenario: 精简包回退
- **WHEN** 用户访问 `/review?slug=ai-career-competition`（该书无 `learnkb/`）
- **THEN** 显示"本书为精简包，暂无自检卡"
- **AND** 提供指向该书原生 HTML 的链接

#### Scenario: 卡片数据加载失败
- **WHEN** `review/<slug>.json` 404 或网络失败
- **THEN** 显示"复习卡加载失败"与重试按钮
- **AND** 不抛未捕获异常，页面其它区域仍可用

### Requirement: 会话卡片交互

会话 MUST 一次只展示一张卡，答案默认遮挡；评分按钮 MUST 在答案展开后才可用。

卡片 MUST 展示：书名、单元标题、卡型标签、能力标签（`level`）、问题、答案条目、"回到原文"链接。

#### Scenario: 先回忆再看答案
- **WHEN** 用户进入一张卡
- **THEN** 答案区不可见，仅显示问题与"看答案"按钮
- **AND** 三档评分按钮处于禁用态

#### Scenario: 展开答案
- **WHEN** 用户点击"看答案"或按空格
- **THEN** 答案按条目逐行展示（纯文本，不解析 Markdown）
- **AND** 显示该卡 `source` 与"回到原文"链接
- **AND** 三档评分按钮变为可用

#### Scenario: 键盘操作
- **WHEN** 会话处于焦点状态
- **THEN** `Space` 展开答案、`1`/`2`/`3` 分别对应"没答上/勉强/说清了"
- **AND** `←`/`→` 切换上一张/下一张且不改变已评状态

#### Scenario: 评分后立即推进
- **WHEN** 用户点击任一档评分
- **THEN** 该卡状态立即写入本地存储
- **AND** 自动切换到下一张卡

#### Scenario: 移动端布局
- **WHEN** 视口宽度为 375px
- **THEN** 卡片单列显示
- **AND** 评分按钮固定在视口底部
- **AND** 页面无横向滚动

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

#### Scenario: 清空进度
- **WHEN** 用户选择清空进度并二次确认
- **THEN** 删除 `knowledge-learning-assistant-portal-review:v1` 整个键
- **AND** 首页与列表页计数归零，其它 local 数据不受影响

### Requirement: 间隔重复与抽检

评分 MUST 按下述规则更新 `due` 与 `n`：

- `good`：`due = today + [1,3,7,14,30,60][min(n,5)]`，`n += 1`
- `hard`：`due = today + 3`，`n` 不变
- `again`：`due = today + 1`，`n = 0`，`lapses += 1`

会话 MUST 在每 10 张评分后插入 1 张抽检卡（`n >= 2` 且未到期）。

#### Scenario: 连对延长间隔
- **WHEN** 同一张卡连续 3 次被评为 `good`
- **THEN** 三次的 `due` 间隔依次为 1 天、3 天、7 天

#### Scenario: 忘掉则归零
- **WHEN** 某卡 `n = 4` 时被评为 `again`
- **THEN** `n` 变为 0、`lapses` 加一、`due` 为次日

#### Scenario: 抽检插入
- **WHEN** 本次会话已完成 10 张评分
- **THEN** 第 11 张为从"`n >= 2` 且未到期"的卡中随机抽取的一张
- **AND** 卡片标头显示"抽检"标签

#### Scenario: 抽检失败计入统计
- **WHEN** 抽检卡被评为 `again`
- **THEN** 该卡 `n` 归零并按 `again` 重新计时
- **AND** 会话统计中的"抽检失效"计数加一

### Requirement: 会话边界与规模控制

单次会话 MUST 默认抽取 20 张；到期卡不足时 MUST 按 `book → unit 顺序 → 卡型优先级` 补新卡。会话长度可由 `n` 参数覆盖，取值 MUST 限制在 1~50。

#### Scenario: 到期卡不足补新卡
- **WHEN** 今日到期卡为 6 张且 `n` 为默认值
- **THEN** 会话补入 14 张未评过的新卡，共 20 张

#### Scenario: 同日重复进入顺序稳定
- **WHEN** 用户在同一天两次进入同一本书的会话且未评分任何卡
- **THEN** 两次的卡片顺序完全一致

#### Scenario: 自定义会话长度
- **WHEN** 用户访问 `/review?slug=good-to-great&n=5`
- **THEN** 会话最多 5 张
- **AND** `n` 超出 1~50 时回退为 20 并提示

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

### Requirement: 会话结果

会话结束时 MUST 显示完成情况与下次到期信息。

#### Scenario: 会话完成
- **WHEN** 会话内所有卡片评分完毕
- **THEN** 显示"今日完成 x/y"、答对率、"下一次到期日期"
- **AND** 若发生抽检失效，显示"抽检失效 N 次"

