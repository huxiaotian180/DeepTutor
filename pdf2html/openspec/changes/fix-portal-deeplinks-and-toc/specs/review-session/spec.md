# review-session Specification

## ADDED Requirements

### Requirement: 入口强制新一批
所有从「学习路径」进入自检的入口 MUST 显式带 `force=1`，保证每次进入都是新一批卡片，而不是复用上次残留的会话。

#### Scenario: 门面页自检入口
- **WHEN** 用户在门面页点击「自检 N 张」
- **THEN** 链接包含 `force=1`，并保留当前系列参数 `c=`
- **AND** 即使本地已有该书的会话记录，也重新抽取一批

#### Scenario: 章末自检入口
- **WHEN** 用户在阅读页读完一章点击「学完了？自检这一章」
- **THEN** 链接包含 `unit=<unitId>` 与 `force=1`
- **AND** 会话只包含该单元，且为新抽取的一批
