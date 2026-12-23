# reading-progress

## ADDED Requirements

### Requirement: 单元阅读进度持久化

系统 SHALL 在浏览器本地按 `slug + unitId` 记录阅读进度，字段包含 `pct`、`done`、`at`，并记录每本书最后打开的单元。存储不可用时 MUST 降级为内存态且不阻断阅读。

#### Scenario: 打开单元

- **WHEN** 用户打开 `/book/<slug>/read/#<unitId>`
- **THEN** 该单元被记为本书「最后打开」，刷新首页后仍可续读

#### Scenario: 完成单元

- **WHEN** 用户滚动到单元底部并停留至少 5 秒，或点击「标记本讲已读」
- **THEN** 该单元 `done` 记为 true，侧栏与目录显示已读

### Requirement: 门面显示阅读进度与续读入口

门面页 SHALL 在目录中标记已读单元并显示「已读 X / N」；存在最后打开单元时 SHALL 提供「继续 第 N 讲」入口。

#### Scenario: 读完两讲后回到门面

- **WHEN** 用户已读完第 1、2 讲
- **THEN** 目录显示两个已读标记与「已读 2 / 11」，并出现指向第 2 讲的继续入口

### Requirement: 首页续读条

首页 SHALL 在存在有效阅读记录时显示「继续阅读《书名》」，点击直达最后打开的单元；记录对应书籍已下架时 MUST 隐藏该条。

#### Scenario: 从首页续读

- **WHEN** 用户上次停在《第二课》第 7 讲
- **THEN** 首页出现继续条，点击进入 `/book/he-leadership-key-work/read/#u07`
