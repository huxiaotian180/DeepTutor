# review-session

## ADDED Requirements

### Requirement: 只练错题

自检页 SHALL 把「最近一次评分为 `again`」的卡视为错题，并提供「只练错题」入口；错题会话 MUST 只包含错题卡，按 `lapses` 降序、`last` 升序排列，单次上限 50。

#### Scenario: 答错后出现错题入口

- **WHEN** 用户在某张卡上选择「不会」
- **THEN** 回到自检首页出现「只练错题 1 张 →」

#### Scenario: 错题会话内容

- **WHEN** 用户进入 `?random=1&wrong=1`
- **THEN** 会话只包含最近一次为 `again` 的卡，改对后下次不再出现在错题池

### Requirement: 错题空态

没有错题时系统 MUST 不显示错题入口；直接访问 `wrong=1` 且无错题时展示说明性空态。

#### Scenario: 无错题直接访问

- **WHEN** 本地没有任何 `again` 记录却打开 `?wrong=1`
- **THEN** 页面显示「还没有错题」及返回自检首页的入口

### Requirement: 错题与系列作用域一致

错题入口与错题会话 MUST 遵守当前系列的 `c=` 作用域，与到期队列的计数范围一致。

#### Scenario: 切换系列

- **WHEN** 用户在「管理L3」系列下查看自检
- **THEN** 错题计数与错题会话只覆盖该系列内的书
