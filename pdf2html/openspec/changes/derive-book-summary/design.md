# 设计：门面页摘要派生

## 数据源选择

| 候选 | 结论 |
|---|---|
| `page.json.hero.lede/thesis` | 保留为最高优先级，手写质量最好 |
| `page.json.methodology` | **采用**：`nodes[]` 有 `summary / input`，`mainPath` 给出主线 |
| `page.json.frameworks[]` | 作为高亮最后兜底 |
| `page.json.contentUnits[]` | 统计数量、首尾标题、首个 `core` 兜底 |
| `methodology.md` | 不采用：根章节标题因书而异，解析脆弱 |

## 优先级

```
lede:
  1. hero.lede
  2. 单元数/框架数 + mainPath 标题链
  3. 单元数 + 首章/末章标题

thesis:
  1. hero.thesis
  2. methodology 根节点 input（缺失取 summary）
  3. 首个单元 core 的第一句
  4. 首个框架 oneLine
  5. 空（前端隐藏该段）
```

## 生成样例

《好战略，坏战略》：

- `mainPath` 7 个节点，`contentUnits` 19 个。
- lede：`全书 19 个单元，沿 7 步主线展开：好战略的力量 → 好战略之转换视角创造优势 → 为什么坏战略普遍存在？ → 强化链条—环节系统 → 秉持动态的视角 → 综合运用多种有利因素 → 塑造战略思维和判断能力。`
- thesis：根节点 `input` = `战略不是雄心、愿景、领导力或规划的别名，而是发现关键问题、设计应对方案、集中力量采取行动的一条连贯路径`

`page.json.frameworks` 是逐单元抽取的条目（两本书 91 / 70 条），拿来做「M 个核心框架」会严重失真，因此 lede 只报单元数与主线步数。

《AI 重塑商业 10 讲》保持手写原文，不触发派生。

## 实现要点

```js
function deriveBookSummary(b) {
  const { contentUnits = [], frameworks = [], methodology = {} } = b._data || {};
  const nodes = new Map((methodology.nodes || []).map(n => [n.id, n]));
  const pathTitles = (methodology.mainPath || [])
    .map(id => nodes.get(id))
    .filter(Boolean)
    .map(n => cleanFacadeTitle(n.title))
    .filter(Boolean);
  // lede / thesis 按上表优先级拼装
}
```

- `cleanFacadeTitle` 去掉「第 N 部分 / 第 N 章 / 第 N 讲」前缀，以及 `——` 后的解释，避免主线链过长。
- 所有输入都来自当前 `page.json`，构建结果确定，不需要额外 IO。
- 标题链不截断：主线最多 7 个节点，拼完仍在 hero 段可读范围；若未来超过 10 个，再考虑「前 4 + 末 1」。

## 自动构建流程

派生不挂在任何单独命令上，而是随每次构建执行，因此增删书天然生效：

- **发现新书**：`scanBooks()` 扫描工作区根目录，子目录里出现 `*.page.json` 即纳入书库。
- **派生摘要**：`buildManifest()` 对每本书调用 `deriveBookSummary()`，手写 hero 为空就写派生值。
- **删除书**：书目录消失后不再被扫描，manifest / topics / paths 里对应条目一并消失。
- **watch 模式**：`fs.watch(ROOT_DIR, { recursive: true })` 匹配 `*.page.json` 的 `rename`（新建）与 `unlink`（删除），都会触发重建，无需改监听列表。

新增书若缺 `mainPath`、证据、策略路线，只产生降级告警（主题证据不足下线、向导无兜底主线），构建仍然通过。

## 风险

- **机器句式**：派生句带「全书 N 个单元」这类元信息，冷读不如手写；接受，手写可以随时覆盖。
- **根节点语义**：个别书根节点 `summary` 可能是课程开场白而非全书主张；`.summary` 与手写相比略弱，但有 `hero.thesis` 时不会用到。
- **主线标题含破折号**：`cleanFacadeTitle` 取 `——` 前段，可能丢掉副标题信息；主线链以短标题优先，完整标题在下方目录与方法论区仍在。
