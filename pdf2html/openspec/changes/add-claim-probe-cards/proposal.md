# Add Claim Probe Cards

## Why

方案甲已把 4 类模板按语义分化，但仍是「泛问」：`recall` 只问段位、`boundary` 只按错误做法轮换，用户仍不知道「到底要回忆哪一句」。

素材具备按单条 claim 出题的条件：4 本书共 **809 条 claim**，结构统一为 `id / kind / text / source`，其中 **549 条**是 `主语：判断` 可切分结构：

| kind | 总数 | 可切分 | 切分示例 |
|---|---|---|---|
| `definition` | 280 | 279 | 「同质化竞争：企业家普遍疲倦但不得不参与」 |
| `limitation` | 234 | 234 | 「继续卷效率：市场已经饱和，效率提升只会加速价格战」 |
| `conclusion` | 295 | 36 | 「巅峰即风险：行业最热时准备撤退，行业最冷时练精细化管理」 |

而现有卡型没有消费 `definition` / `conclusion` 的定向提问能力（cloze 只挖术语、recall 只问整段）。

## What Changes

- **新增第五种卡型 `probe`（定向命题）**：从 `definition` / `conclusion` claim 拆出「主语」与「判断」，提示只给主语，答案是需要回忆的判断原文。同一句话不会既被 cloze 挖空又被 probe 提问。
- **边界卡升级为定向**：`limitation` claim 若能拆出主语，提示改为「作者为什么认为「X」要避免？」；拆不出时回退到现有 3 组轮换问法。
- 新增 `probe` 的卡片徽标与类型说明；`probe` 上限 3 张 / 单元，预计新增 ≤ 165 张。

## Non-Goals

- 不覆盖无法可靠切分的 259 条 `conclusion`（避免切出「战略文档顺序必须是」这类残句主语）
- 不引入模型或人工写题；提示只由主语 + 固定模板拼接，答案仍是 claim 原文子串
- 不改已有卡型的 `id` 与生成规则；不触碰素材文件

## Impact

- **改动文件**：`portal/build.mjs`（新增 `probe` 分支、boundary 定向化）、`portal/src/scripts/review.js`（类型标签）、`portal/src/styles/review.css`（徽标色）
- **产物**：`dist/data/review/*.json` 新增 `probe` 卡；`review-index.json` 数量更新
- **体积**：每张 probe 答案仅取判断子句，预计全书净增 < 20KB
