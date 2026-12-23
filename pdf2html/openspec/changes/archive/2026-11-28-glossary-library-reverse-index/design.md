# Design

## Context

术语数据现状（单书 `he-ai-business-10-lectures`）：

| 字段 | 情况 |
|---|---|
| `term / definition` | 72 条完整 |
| `units[] / firstUnitId` | 72 条都有，分布在 u01–u14 |
| `source` | 指向 `glossary.md` 的 Ch N |
| `related[]` | 全部为空 |
| `category` | 全部是「领域术语」 |

已有消费方：搜索索引（`type: glossary`）、图谱节点、方法卡的「涉及术语」（由 `deriveMethodLinks` 推导）。

方法卡现有关联：27 条方法中，`links.terms` 共引用 37/72 条术语；`links.rules` 共引用 13 条规则。若只做「直接反查」，会有 35 条术语的方法区块为空。

## Goals / Non-Goals

**Goals**
- 术语有独立浏览入口，按讲可扫读
- 每个术语都能看到「用到它的方法 / 相关规则」，且区分直接引用与同讲
- 反查结果与现有方法卡、规则条目的 id 一致，可双向跳转
- 构建产物顺序稳定，不破坏字节级可复现

**Non-Goals**
- 不做术语关系图、别名、分类
- 不解析 `glossary.md`
- 不改变 `deriveMethodLinks` 的既有规则

## Decisions

### D1: 反查在构建期算好，前端只渲染

构建新增 `buildGlossaryIndex(books, methodsData, rulesData)`，输出 `dist/data/glossary.json`：

```json
{
  "byBook": [{
    "slug": "...",
    "bookTitle": "...",
    "units": [{ "id": "u02", "title": "...", "termIds": ["gl22"] }],
    "terms": [{
      "id": "gl22",
      "term": "...",
      "definition": "...",
      "source": "...",
      "units": [{ "id": "u02", "title": "..." }],
      "methods": [{ "book": "...", "methodId": "m03", "family": "...", "title": "...", "domain": "...", "unitId": "u02", "relation": "direct" }],
      "rules": [{ "book": "...", "ruleId": "r-u02-1", "when": "...", "do": "...", "because": "...", "relation": "method" }]
    }]
  }]
}
```

**理由**：前端若同时拉 `glossary.json + methods.json + rules.json` 再拼，逻辑会分散且每次渲染重复计算；构建期一次性算好，也便于校验引用完整性。

### D2: 方法反查 = 直接引用 + 同讲方法

- `direct`：`method.links.terms` 包含该术语 id。与方法卡完全同源，不会出现「卡片说有关、术语页说没关」。
- `unit`：方法所属 `unit` 在术语 `units[]` 中，且未被 direct 收录。用于覆盖 35 条没有直接引用的术语。

排序：`direct` 在前，按 `methodId`；`unit` 按 `methodId`。同一方法只出现一次，`direct` 优先。

**理由**：只用 direct 覆盖率不足一半；只用同讲又会把「同一讲」夸大成「直接引用」。分开标注，用户能判断关联强度。

### D3: 规则反查 = 方法相关 + 同讲规则

- `method`：D2 中 direct 方法携带的 `links.rules`。表示「读这个方法时作者给的行动规则」。
- `unit`：术语所属单元的规则（`ruleId` 前缀 `r-<unit>-`），排除已标记 `method` 的条目。

**理由**：规则条目本身没有术语字段，无法直接反查；通过方法间接关联是唯一精确路径。同讲规则作为兜底，并明确标注，不伪装成直接引用。

### D4: 按讲分组，不按 category / 拼音

`category` 全部相同，拼音分组对中文用户检索帮助有限；`units[]` 是唯一有区分度的结构，也和阅读页、方法卡的「第几讲」一致。

页面结构：

```
术语库
├─ 搜索框（术语名 / 定义）
├─ 第 1 讲  7 个术语
│   ├─ 术语行（名称 + 定义首句）
│   └─ 展开：完整定义 / 出处 / 相关方法 / 相关规则
├─ 第 2 讲 …
└─ 空状态
```

术语行常显，不默认折叠整讲——术语本身很轻，14 讲全展开也在可接受长度内；只有详情展开。

### D5: 深链与落点复用现有页面

| 入口 | URL |
|---|---|
| 术语 | `/glossary/?t=<slug>::<termId>` |
| 方法 | `/methods/?m=<slug>::<methodId>`（已有） |
| 规则 | `/rules/?id=<slug>::<ruleId>`（本次新增） |

规则页新增 `id` 参数：命中时只显示该条并展开/高亮，未命中回落到普通列表。方法页已有 `?m=`，直接复用。

### D6: 确定性

- 书顺序沿用 `manifest` 的书序；
- 讲顺序沿用 `page.json` 的 `contentUnits`；
- 术语顺序沿用 `glossary` 原数组；
- 方法与规则显式排序，不依赖 `Map` / `Set` 遍历顺序；
- 复用统一 `BUILD_TIME`，不新增时间戳。
