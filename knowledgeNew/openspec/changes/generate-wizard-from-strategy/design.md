# 设计：策略驱动的决策向导

## 背景

向导页面本身不读库，只消费 `dist/data/paths.json`。数据链路上有四个事实：

```
portal/paths.json      { "paths": [] }                       人工路线为空
autoPathForBook()      role: ''                             兜底路线不进向导
CORE_MIN/MAX           8~16 分钟                             长章节书整条丢弃
wizard.js              ROLES / DOMAIN_HINTS 硬编码            改角色要动代码
```

所以修复不能只补一条数据，而要回答「书库变化时，向导数据按什么规则重算」。

## 已确认决策

| 决策 | 选择 | 理由 |
|---|---|---|
| 数据出口 | 合并进 `paths.json` | 向导与路线页同源，同一道题只生成一份详情页，不会漂移 |
| 新书行为 | 自动兜底主线，角色 `self` | 增书后向导必有数据，不需要先改策略 |
| 删书行为 | 降级保留，不达标才下线 | 删一本书不应让某个问题域整体消失 |
| 角色/域来源 | 写进策略 JSON | 改文案不动代码，与主题策略一致 |

## 策略文件契约

`portal/wizard-strategy.json`：

```json
{
  "version": 1,
  "_comment": "固定向导策略：题目与边界写在这里，步骤证据映射到单元，why 取单元 takeaways[0]。",
  "roles": [
    { "id": "owner", "label": "一号位 / 业务负责人", "short": "一号位", "desc": "对结果负责，决定做什么、不做什么" }
  ],
  "domains": [
    { "id": "战略与取舍", "hint": "扩不扩、打不打、增长是不是虚胖" }
  ],
  "questions": [
    {
      "id": "expand-or-focus",
      "domain": "战略与取舍",
      "roles": ["owner", "strategy"],
      "question": "增长该踩油门还是收拳头？",
      "books": [
        { "slug": "rumelt-good-strategy", "units": ["u06", "u07"] },
        { "slug": "he-ai-business-10-lectures", "units": ["u09"] }
      ],
      "conflict": { "a": "…", "b": "…", "tension": "…", "boundary": "…" },
      "action": "…",
      "minBooks": 2,
      "minCoreSteps": 2,
      "confidence": "high"
    }
  ],
  "defaults": {
    "fallbackRole": "self",
    "fallbackDomain": "本书主线",
    "coreMinutesMax": 16
  }
}
```

约束：

- `books[]` 顺序即阅读顺序；每本书第一个单元默认 `core`，其余 `optional`。
- `why` 不由策略提供，取该单元 `takeaways[0]`（沿用 `whyOf()` 的截断逻辑），避免手写内容与原文漂移。
- `roles[]` 允许挂多个角色：向导按角色过滤，`/paths/` 只展示一次。
- `minBooks` / `minCoreSteps` 可逐题覆盖全局默认。

## 产物契约

路线在现有字段上新增：

```json
{
  "id": "expand-or-focus",
  "roles": ["owner", "strategy"],
  "role": "owner",
  "origin": "strategy",
  "degraded": false,
  "missing": [],
  "steps": [],
  "conflict": {},
  "action": ""
}
```

`dist/data/paths.json` 顶层新增：

```json
{
  "version": 2,
  "roles": [{ "id": "owner", "label": "…", "short": "…", "desc": "…" }],
  "domains": [{ "id": "战略与取舍", "hint": "…" }],
  "paths": []
}
```

`origin` 取值：`strategy`（策略生成）、`manual`（`paths.json` 人工路线）、`auto`（兜底主线）。`role` 保留为 `roles[0]`，兼容旧前端。

## 生成流程

```
读 wizard-strategy.json
  ├─ 结构校验：version / roles / domains / questions
  ├─ 引用校验：每个 question.domain 与 roles[] 必须已定义
  ├─ 逐题解析 books → steps
  │    ├─ slug 不在书库：记 missing，跳过该书
  │    ├─ unit 不存在：记 missing，跳过该步
  │    └─ 其余步骤补 minutes / readHref / reviewHref / why
  ├─ 降级判定
  │    ├─ 剩余书 ≥ minBooks 且 core 步 ≥ minCoreSteps → 发布，degraded = missing.length > 0
  │    └─ 否则 → 下线，告警
  ├─ 人工覆盖：paths.json 中同 id 的路线优先，策略跳过该题并告警
  └─ 兜底主线：未被任何已发布路线覆盖的书 → autoPathForBook()
              角色 = defaults.fallbackRole，origin = 'auto'
写产物前：两次生成比对；发布数为 0 则失败
```

## 增删书行为矩阵

| 场景 | 结果 |
|---|---|
| 新书加入，策略未覆盖 | 自动补「本书主线」，`origin=auto`，角色 `self` |
| 新书加入，策略已覆盖 | 直接进入对应题目证据链 |
| 删书，剩余达标 | 剔除该书步骤，`degraded=true`，构建告警，题目保留 |
| 删书，剩余不达标 | 该题下线并告警，其它题目与兜底主线不受影响 |
| 单元被删/重编号 | 只剔除该步，按上一行判定 |
| 书库清空 | 构建失败（0 条路线） |

## 兜底主线算法

```
候选：首讲 → 框架最密的中段 → 收尾讲 → 其余单元（按 id 升序）
累加 core 分钟数，超过 coreMinutesMax 前停止；至少 2 步
未被选中的收尾讲降为 optional
```

《好战略，坏战略》得到 `u01(4) + u12(6) = 10 分钟`，`u19` 作为可选步骤；不再整条丢弃。选取只依赖单元字节数与框架数，结果确定。

## 构建闸门

| 检查 | 处理 |
|---|---|
| 策略 JSON 结构错误 / 未定义 role、domain | 失败 |
| 策略正文出现库外《书名》或下架书目 | 失败（复用主题的书名检查） |
| 两次生成结果不一致 | 失败 |
| 发布路线数为 0 | 失败 |
| 删书导致的降级 / 下线 | 告警，不失败 |

## 前端调整

- `wizard.js` 删除 `ROLES` 与 `DOMAIN_HINTS` 常量，改读 `data.roles` / `data.domains`；
- 角色与域的有效性判断改为「是否存在已发布路线」，不再依赖写死的 id；
- `routesForRole` 改为 `(r.roles || [r.role]).includes(role)`；
- `readState()` 校验角色时同样以数据中的角色为准；
- 结果页在 `degraded` 为真时显示一行提示（证据已按现有书目调整），不新增区块。

## 风险

- **规格冲突**：`reading-paths` 原要求「构建不得生成文案」。本变更把「文案」限定为题目/边界/动作仍来自策略，步骤解释只做原文摘录，并在 spec delta 中显式改写该条，避免留下两套互相矛盾的约束。
- **策略覆盖不足**：书库只有 2 本时，跨书题目数量有限。兜底主线保证不空页，但向导的产品价值仍取决于策略里题目质量，需要一次性把 4 个角色 × 5 个域填满。
- **降级后的文案**：删书后题目仍在，但原 `conflict` 可能引用已删书的观点。闸门能拦截《书名》，拦不住不带书名号的表述，需要靠构建告警人工复核。
