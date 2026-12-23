# 设计：主题在书库变化时降级

## 原则

主题是派生数据，书库才是事实源。书被删或新增时，正确反应是让主题少一块证据，而不是让构建失败。只有「策略本身写错了」才失败。

| 情况 | 旧行为 | 新行为 |
|---|---|---|
| 映射 slug 已不在书库 | 抛错 | 剔除该书证据，`degraded=true`，告警 |
| 映射 unit 已不存在 | 抛错 | 剔除该格，`degraded=true`，告警 |
| 段落归属含已删书 | 抛错 | 过滤引用；引用为空则丢弃该段 |
| 正文出现库外《书名》 | 抛错 | 该主题下线，告警 |
| 正文命中 `_retiredBooks` | 抛错 | 仍抛错 |
| 新增书未被策略映射 | 「缺证据格」抛错 | 只告警，主题照常发布 |
| 主题有效证据 < 2 本 | 抛错 | 该主题下线，告警 |
| 全部主题下线 | 不可能（构建失败） | `topics: []`，构建通过，首页隐藏本期主题 |
| 段落写成字符串 / 缺 text / 缺 books | 抛错 | 仍抛错 |
| 在库书未映射却出现在段落归属 | 抛错 | 仍抛错（策略前后矛盾） |

## 审计输出

```js
auditTopicLibraryScope(strategy, unitsIndex) => {
  problems,   // 格式错误 → 构建失败
  warnings,   // 降级/下线说明
  suspended,  // Set<lensId>：正文引用库外书名，无法自动改写
  degraded,   // Set<lensId>：有映射/引用被剔除
  missing,    // { [lensId]: [{ slug, unit, reason }] }
}
```

## 发布流程

```
审计（problems 非空 → 失败）
  ↓
generateTopics 两次比对（确定性）
  ↓
逐镜头：
  ├─ 在 suspended 中 → 下线
  ├─ 证据格过滤到当前书库 → 去重后的书数 < 2 → 下线
  ├─ 段落 refs 过滤到已发布证据格；空引用段落丢弃
  └─ 发布，degraded = 审计标记或存在 missing
  ↓
topics 可以为 []
```

## 产物契约

```json
{
  "version": 2,
  "topics": [
    {
      "id": "moat",
      "degraded": true,
      "missing": [{ "slug": "rumelt-good-strategy", "unit": "u16", "reason": "书不在当前书库" }],
      "cells": [],
      "consensus": []
    }
  ]
}
```

`degraded` / `missing` 为新增字段，前端可忽略；保留给排查与后续提示。

## 前端空态

- 构建期：`TODAY_TOPIC_HIDDEN` 在 `topics.length === 0` 时给区块加 `hidden`（已存在）。
- 运行时 `home.js`：
  - `topics.length === 0` → 隐藏 `#today-topic`；
  - `topics.length === 1` → 直接渲染该主题（无法轮换，仍可用）；
  - `≥2` → 维持「排除上次、随机选一个」。
- `/topics/` 已有空态（「还没有跨书主题」），不改。

## 风险

- **静默降级**：删书后主题变少，页面不会明显提示。用构建告警 + `degraded` 字段兜底，暂不加页面徽标。
- **正文点名删除的书**：选择下线而不是改写，避免出现「引用不存在的观点」；代价是主题数量下降，需要人工更新策略后再恢复。
- **新书未映射**：只告警意味着新书可能长期不进入主题；这是策略维护责任，不阻断构建。
