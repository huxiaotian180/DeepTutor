# 设计：从书库派生向导问题域与问题

## 背景

向导页面只消费 `dist/data/paths.json`，不直接读书库。当前数据链路上有三个固定点：

```
wizard-strategy.json   4 角色 / 5 域 / 10 题        全部人工维护
buildPaths()           按题展开 books[] → steps     加书只补步骤
autoPathForBook()      未被覆盖的书 → 本书主线      兜底题不进任何问题域
```

本次数据体检（6 本书）暴露了两个关键事实：

```
方法族 108 个，跨书合并族 0 个           → family 不能作为跨书锚点
方法带 links.unit 仅 27/108              → 方法到单元需要构建期补全
11 个规范域，每域覆盖 2–5 本书            → 域是可靠的跨书锚点
```

因此本设计以「方法域」为锚点，以「方法 → 单元」为证据链，角色只通过亲和矩阵参与，不直接绑定具体书。

## 已确认决策

| 决策 | 选择 | 理由 |
|---|---|---|
| 角色 | 固定 4 个 | 角色是产品视角，不随书库漂移 |
| 问题域词表 | 封闭 11 个规范域 | 与方法库、术语库共用一套域，避免同义词分裂 |
| 域激活 | ≥2 本书有该域带锚点方法 | 单本书无法构成跨书问题 |
| 题面文案 | 每个域一条模板骨架 + 动态证据 | 保证可读性，同时让书名/方法/单元随书库变化 |
| 旧 10 题 | 保留为人工覆盖 + 兜底 | 自动题不足或角色缺题时使用，可平滑回退 |
| 单元锚点 | 构建期确定性推导，不写回源文件 | 源 `page.json` 保持只读，产物可重建 |

## 总体链路

```
固定角色（4）
   │ roleDomains 亲和矩阵
   ▼
活跃域（11 个规范域的子集，按覆盖度排序）
   │ 域内方法族 + 单元锚点
   ▼
问题（每个 域 × 亲和角色 一道）
   │ 两个不同书的方法族 → 两个锚点单元
   ▼
步骤（core ×2，why 取单元 takeaways[0]）
   │ readHref / reviewHref
   ▼
书页 / 自检页
```

四个环节共享同一份 `DOMAIN_KEYWORDS`、同一份方法域、同一份单元索引；题目里的书、方法、单元都来自这条链，不存在手工拼接的第二套映射。

## 策略文件契约 v2

`portal/wizard-strategy.json`：

```json
{
  "version": 2,
  "roles": [
    { "id": "owner", "label": "一号位 / 业务负责人", "short": "一号位", "desc": "对结果负责" }
  ],
  "roleDomains": {
    "owner": ["战略选择", "战略诊断", "商业模式", "竞争优势", "盈利逻辑", "组织变革", "组织分工"],
    "strategy": ["战略诊断", "战略选择", "竞争优势", "判断纪律", "技术判断", "商业模式"],
    "manager": ["组织分工", "组织变革", "客户价值", "判断纪律", "技术判断"],
    "self": ["职业路径", "判断纪律", "技术判断", "客户价值"]
  },
  "domainHints": {
    "战略选择": "扩不扩、打不打、增长是不是虚胖"
  },
  "domainTemplates": {
    "战略选择": "作为{role}，在{domain}上，该按《{bookA}》的「{methodA}」，还是《{bookB}」的「{methodB}」？"
  },
  "limits": {
    "minBooksPerDomain": 2,
    "minQuestionsPerRole": 2,
    "maxQuestionsPerRole": 5,
    "maxUnitReuse": 2,
    "anchorMinScore": 0.12,
    "anchorMinMargin": 0.02
  },
  "legacyQuestions": [],
  "defaults": {
    "fallbackRole": "self",
    "fallbackDomain": "本书主线",
    "coreMinutesMax": 16
  }
}
```

约束：

- `roles` 与现有 4 个角色完全一致，不得增删。
- `roleDomains` 必须覆盖 11 个规范域，每个域至少被 1 个角色引用；出现未声明域即构建失败。
- `domainTemplates` 必须覆盖 11 个域；占位符只允许 `{role}`、`{domain}`、`{bookA}`、`{methodA}`、`{bookB}`、`{methodB}`。
- `legacyQuestions` 存放现有 10 道手工题，结构与现状一致；只在兜底条件满足时发布。
- 人工覆盖仍走 `portal/paths.json`；同 id 的人工路线优先于自动题。

## 规范域与稳定 slug

| 域 | slug |
|---|---|
| 技术判断 | tech-judgment |
| 商业模式 | business-model |
| 客户价值 | customer-value |
| 组织分工 | org-division |
| 盈利逻辑 | profit-logic |
| 职业路径 | career-path |
| 战略诊断 | strategy-diagnosis |
| 战略选择 | strategy-choice |
| 竞争优势 | competitive-advantage |
| 组织变革 | org-change |
| 判断纪律 | judgment-discipline |

slug 只用于生成稳定 id（`auto-<slug>-<role>`），页面展示仍用中文域。

## 方法 → 单元锚点推导

输入：方法卡（`title`、`summary`、`when`、`limits`）与同书全部单元（`title`、`core`、`takeaways`、`frameworks`）。

```text
normalize(s) = NFKC 去空白与标点
bigrams(s)   = normalize(s) 的字符二元组集合
overlap(A,B) = |A ∩ B| / |A|

score = 0.50 × overlap(title, unit.title)
      + 0.30 × overlap(summary, unit.core)
      + 0.20 × overlap(when + limits, takeaways + frameworks)
```

规则：

- 只为缺少 `links.unit` 的方法推导；已有声明锚点不覆盖。
- 同书内取最高分单元；平分时按单元 id 升序。
- `score ≥ anchorMinScore` 且领先第二名 `≥ anchorMinMargin` 才采用。
- 置信度：`score ≥ 0.20` 且领先 `≥ 0.05` 为 `high`，其余采用者为 `medium`；未达阈值记 `unanchored`。
- 结果只写入产物：`links.unit`、`links.unitSource = declared | derived`、`links.anchorScore`、`links.anchorConfidence`；源 `page.json` 不变。
- 构建结束输出未锚定方法数与清单摘要（告警，不失败）。

## 域激活

```text
active(d) = 带锚点方法且 domain = d 的不同书籍数 ≥ minBooksPerDomain
排序       = 覆盖书数降序 → 方法数降序 → 规范域序
```

当前书库 11 个域全部满足（覆盖 2–5 本）。删书后跌破 2 本的域自动下线，其题目一并移除。

## 出题算法

对每个 `active` 域 `d`，遍历 `roleDomains` 中包含 `d` 的角色 `r`：

1. 取域内带锚点的方法，按 `(anchorScore 降序, familyKey, bookSlug, unitId)` 排序。
2. 以角色序号作为起始偏移，循环扫描，选出第一对满足：
   - 两本书 slug 不同；
   - 两个单元不同；
   - 两个单元全局复用次数均 `< maxUnitReuse`。
3. 生成题目：

```json
{
  "id": "auto-strategy-choice-owner",
  "question": "<模板填入 role/domain/bookA/methodA/bookB/methodB>",
  "cluster": "战略选择",
  "roles": ["owner"],
  "role": "owner",
  "audience": "一号位",
  "origin": "auto",
  "confidence": "high",
  "steps": [
    { "slug": "book-a", "unit": "u06", "role": "core", "why": "<takeaways[0]>" },
    { "slug": "book-b", "unit": "u04", "role": "core", "why": "<takeaways[0]>" }
  ],
  "conflict": {},
  "action": ""
}
```

4. 步骤的 `minutes`、`readHref`、`reviewHref` 沿用现有 `estimateMinutes()` 与链接生成逻辑；`why` 取单元 `takeaways[0]`，为空时取 `title`。
5. `conflict` 留空、`action` 留空，前端已有隐藏逻辑；自动题不生成观点性文案。

配额与兜底：

- 每个角色按 `(域覆盖书数降序, 两锚点平均分降序, id)` 排序，最多保留 `maxQuestionsPerRole` 道。
- 角色不足 `minQuestionsPerRole` 时，按 `legacyQuestions` 顺序补入该角色未使用的旧题。
- 补完仍不足时，从覆盖度最高的活跃域为该角色补题（忽略亲和矩阵），保证固定角色至少有 2 道题。
- 全部生成后若路线总数 `< 4`，追加全部未使用的旧题作为兜底。
- 优先级：`portal/paths.json` 人工同 id 路线 > 自动题 > 兜底旧题。

## 产物契约

`dist/data/paths.json` 顶层：

```json
{
  "version": 2,
  "roles": [{ "id": "owner", "label": "…", "short": "…", "desc": "…" }],
  "domains": [{ "id": "战略选择", "hint": "…" }],
  "paths": []
}
```

- `domains` 只包含激活域，顺序为激活排序。
- 路线字段沿用现有契约；`origin` 扩展为 `auto` | `legacy` | `manual` | `strategy`。
- 自动题 `conflict` 为 `{}`、`action` 为空字符串，前端不渲染对应区块。
- `booksIndex` 按最终发布路线重算，保持与 `/paths/` 同源。

## 连贯性不变量

| # | 不变量 | 违反时处理 |
|---|---|---|
| 1 | 每题步骤来自 ≥2 本不同的书 | 跳过该题，告警 |
| 2 | 每个步骤单元必须是该题域内某方法卡的锚点 | 构建失败 |
| 3 | 该方法的 `domain` 必须等于题目 `cluster` | 构建失败 |
| 4 | 每个活跃域至少 1 道题 | 该域下线并告警 |
| 5 | 题目 `cluster` 必须在最终活跃域集合内 | 构建失败 |
| 6 | 每个固定角色 2–5 道题 | 先补旧题/跨域补题，仍不满足则失败 |
| 7 | 同一单元在自动题中最多出现 2 次 | 选对时跳过，出题后复核失败 |
| 8 | 同一输入两次生成字节一致 | 构建失败 |

第 1–3 条保证「角色 → 域 → 题 → 书页」不割裂；第 4–7 条保证页面不会出现空域、空角色或证据重复。

## 增删书行为

| 场景 | 结果 |
|---|---|
| 新书含已有域的方法 | 域覆盖度与排序可能变化；题目 id 不变，题面与步骤按新证据重算 |
| 新书不含任何方法 | 不新增域与题；若未被任何题覆盖，仍补本书主线兜底 |
| 新书带来新域 | 不新增域（封闭 11 域）；其方法归入关键词匹配的规范域 |
| 删书 | 重新推导锚点；跌破 2 本的域下线，其题移除；角色缺题时用旧题/跨域补题 |
| 删单元 | 失效锚点跳过；域可能下线；不中断构建 |
| 书库清空 | 0 条路线，构建失败 |
| 人工 `paths.json` 同 id | 覆盖自动题，输出告警 |

## 构建闸门与告警

失败：

- 策略结构错误、角色/域/模板引用未定义、模板占位符非法；
- 步骤方法域与题目域不一致、步骤单元不是锚点、题目引用未激活域；
- 角色题数无法补到 2；
- 两次生成不一致；
- 发布路线数为 0。

告警：

- 未锚定方法数量与样例；
- 域因覆盖不足下线；
- 角色题数被截断或由旧题/跨域补齐；
- 自动题总数少于 4 而启用旧题兜底。

## 前端调整

- `wizard.js` 删除 `DOMAIN_HINTS` 兜底常量，域提示只读 `data.domains[].hint`。
- 问题列表按域分组、默认折叠，显示域内题数与角色过滤后的数量；沿用方法库的折叠交互与无障碍处理。
- 自动题不渲染空的冲突/动作区块；结果页保持现有结构。
- 深链、角色筛选、URL 恢复逻辑不变。

## 确定性

- 所有排序显式声明 tie-breaker，禁止依赖对象插入顺序之外的隐式顺序。
- 不使用 `Math.random()`、当前日期或网络；`builtAt` 仍只受 `SOURCE_DATE_EPOCH` 控制。
- 锚点打分只用 `NFKC` 归一与字符二元组，跨平台稳定。
- 生成后在内存中双跑比对，字节不一致即失败。

## 风险

| 风险 | 对策 |
|---|---|
| 锚点误匹配，题目跳到不相关单元 | 双重阈值 + 置信度分级；低置信不参与出题；构建输出未锚定清单 |
| 题面机械化 | 每个域人工写一条「二选一」骨架，证据只填书名/方法名/单元名 |
| 11 个域 + 约 20 题页面过密 | 按域折叠、显示计数，默认收起 |
| 同一单元被多题复用 | 全局复用上限 2，选对时跳过 |
| 域覆盖冷热不均 | 题量跟随覆盖度，不强行补满；角色补题用旧题兜底 |
| 旧 10 题默认不可见 | 保留人工覆盖入口；自动题不足 4 条或角色缺题时自动启用 |
