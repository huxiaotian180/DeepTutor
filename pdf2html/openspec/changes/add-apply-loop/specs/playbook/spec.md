# playbook Specification

## ADDED Requirements

### Requirement: 试验只能锚定素材条目

用户可纳入试验的对象 MUST 只来自 `dist/data/playbook-catalog.json` 中的 `rule` / `method` / `route` 三类条目。

系统 MUST NOT 生成、改写或合成任何规则文本；用户只能补充自己的 `note`（打算用在哪）与 `outcomeNote`（复盘结论）。

#### Scenario: 纳入合法条目
- **WHEN** 用户在规则卡上点击「纳入本周试验」
- **THEN** 写入一条 `refType: "rule"` 的条目
- **AND** 该条目携带 `when / do / source` 的原文快照

#### Scenario: 无法命中的条目
- **WHEN** 某个 `refId` 在 catalog 中不存在
- **THEN** 不写入条目，并提示「该条目已失效」
- **AND** 不产生半成品记录

### Requirement: 三态与到期派生

条目状态 MUST 只有 `trial` / `kept` / `dropped` 三种；「到期」 MUST 由 `status === 'trial' && dueAt <= today` 派生，MUST NOT 作为状态持久化。

试用期 MUST 为 7 天（`dueAt = startedAt + 7 天`），且该节奏 MUST NOT 与自检的间隔重复共用任何键或常量。

#### Scenario: 到期不落库
- **WHEN** 某条目到达 `dueAt`
- **THEN** 页面将其显示为「待复盘」
- **AND** 持久化数据中该条目的 `status` 仍为 `trial`

#### Scenario: 复盘三种结局
- **WHEN** 用户复盘并选择「有效 / 不合适 / 调整后再试」
- **THEN** 前两者分别写入 `kept` / `dropped` 并记录 `outcomeNote`
- **AND** 后者重置 `startedAt` 与 `dueAt`、`round + 1`，状态回到 `trial`
- **AND** 每次结局 MUST 追加进 `history[]`，不覆盖历史

#### Scenario: 同一素材不重复在试
- **WHEN** 用户对已在 `trial` 的同一条目再次点击纳入
- **THEN** 不新增条目，返回既有条目（幂等）

### Requirement: 同时在试上限

处于 `trial` 状态的条目 MUST 不超过 3 条。

#### Scenario: 达到上限
- **WHEN** 已有 3 条在试，用户纳入第 4 条
- **THEN** 不写入新条目
- **AND** 按钮文案为「先复盘手头的 3 条」且不可点击
- **AND** 已有 3 条不受影响（不自动挤出、不静默丢弃）

### Requirement: 本地持久化与隔离

状态 MUST 存入独立键 `knowledge-learning-assistant-portal-playbook:v1`。

实现 MUST NOT 读写 `review`、`paths` 或原生 HTML 的 `-notes` / `-mistakes` / `-reader-profile` 任何键。

localStorage 不可用时 MUST 降级为内存态，并 MUST 显示不落库提示。

#### Scenario: 存储禁用
- **WHEN** `localStorage.setItem` 抛异常
- **THEN** 页面仍可完整操作（纳入 / 在试 / 复盘）
- **AND** 显示「本次试验记录不会保存」
- **AND** 无未捕获异常

#### Scenario: 键隔离
- **WHEN** 使用完规则库、`/playbook/` 与复习页
- **THEN** localStorage 中 `…portal-review:v1` 与 `…portal-paths:v1` 的内容未被改动

### Requirement: 数据契约

键内存放：

```jsonc
{
  "schemaVersion": "portal/playbook-v1",
  "entries": {
    "<refType>::<refId>": {
      "refType": "rule", "refId": "good-strategy-bad-strategy-learning::r-find-leverage-point",
      "slug": "…", "bookTitle": "…", "title": "…",
      "when": "…", "do": "…", "source": "…",
      "status": "trial",
      "round": 1,
      "startedAt": "2026-11-14", "dueAt": "2026-11-21",
      "uses": 0, "lastUsedAt": null,
      "note": "", "outcomeNote": "",
      "history": []
    }
  }
}
```

条目键 MUST 为 `<refType>::<refId>`；日期 MUST 为本地 `YYYY-MM-DD`。

#### Scenario: 快照留存
- **WHEN** 条目写入后再次构建门户且素材文字发生变化
- **THEN** 已存在条目的 `when / do / source` 保持不变

#### Scenario: 使用计数
- **WHEN** 用户点击「用了一次」
- **THEN** `uses` 加一、`lastUsedAt` 更新为当天
- **AND** 不改动 `status` 与 `dueAt`

### Requirement: 页面与首页入口

门户 MUST 提供 `/playbook/`，并 MUST 由 `待复盘` / `在试` / `我的准则` 三段组成。

首页 MUST 在存在 `trial` 或到期条目时显示 `playbook-strip`，否则 MUST 隐藏且不占高度。

#### Scenario: 首页提示
- **WHEN** 首页加载且存在 2 条在试、1 条到期
- **THEN** `playbook-strip` 显示「本周在试 2 条 · 1 条待复盘」
- **AND** 点击进入 `/playbook/`

#### Scenario: 无记录
- **WHEN** 从未纳入任何试验
- **THEN** 首页不渲染 `playbook-strip`
- **AND** `/playbook/` 显示空状态与「规则库 / 方法库」两个入口

#### Scenario: 在试卡片不显示进度条
- **WHEN** 查看在试条目
- **THEN** 只显示「第 N 天 / 7」与使用次数
- **AND** 不显示百分比或完成度进度条

### Requirement: 导出格式

`/playbook/` MUST 提供 Markdown 导出，内容 MUST 与页面一致，且 MUST 包含：书名分组、`kept` / `dropped` 分节、每条的情境、动作、依据与我的结论、以及进行中条目的天数。

#### Scenario: 导出成功
- **WHEN** 用户点击「导出 Markdown」
- **THEN** 下载 `my-playbook-YYYY-MM-DD.md`
- **AND** 每条 `kept` 条目都包含 `when`、`do`、`source`、`outcomeNote`
