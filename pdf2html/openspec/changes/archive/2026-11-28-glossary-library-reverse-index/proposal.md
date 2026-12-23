# Add Glossary Library With Reverse Index

## Why

术语目前只是「散落在别处的数据」：

- 72 条术语只出现在搜索索引、图谱节点和方法卡的「涉及术语」里，**没有独立入口**；用户想按讲浏览或查一个词的全貌，只能靠全局搜索。
- 方法卡已经能显示「涉及术语」，但反过来查不了：**这个术语被哪些方法用到、对应哪些行动规则**。
- `related` 全为空、`category` 全部是「领域术语」，无法支撑关系图或分类浏览；真正可用的结构只有「定义 + 所属讲」。

因此先补两个断点：**查得到（术语库页）** 和 **用得上（反查方法/规则）**。

## What Changes

- **新增 `/glossary` 术语库页**：按讲分组展示 72 条术语；搜索覆盖术语名与定义；术语行常显，点击展开详情。
- **构建新增 `dist/data/glossary.json`**：聚合术语、所属讲、反查方法与规则，前端一次请求即可渲染。
- **反查分「直接」与「同讲」两类**，避免把推测包装成事实：
  - 方法：`method.links.terms` 命中记为「直接引用」；同一单元的其他方法记为「同讲方法」；
  - 规则：上述方法关联到的规则记为「方法相关」；术语所属单元的规则记为「同讲规则」。
- **深链**：`/glossary/?t=<slug>::<termId>` 定位术语；方法跳 `/methods/?m=<slug>::<methodId>`；规则跳 `/rules/?id=<slug>::<ruleId>`（规则页新增 `id` 定位）。
- **顶部导航新增「术语库」入口**，与路线 / 方法库 / 规则库同级。

## Non-Goals

- 不解析 `glossary.md`、不改变术语事实源（仍以 `page.json` 的 `glossary` 为准）
- 不生成术语之间的关系边、不做别名 / 同义词 / 分类体系
- 不修改 `page.json` 术语字段，不自动补 `related`
- 不改现有搜索、图谱、方法库的展示逻辑（只新增反查入口）

## Impact

- **改动文件**：`portal/build.mjs`（新增术语聚合与反查）、`portal/src/pages/glossary.html`（新增）、`portal/src/scripts/glossary.js`（新增）、`portal/src/styles/glossary.css`（新增）、`portal/src/scripts/rules.js`（`?id=` 定位）、各页面导航
- **产物**：新增 `dist/data/glossary.json`；`dist/glossary/index.html`
- **规模**：72 条术语 × 14 讲；当前 37 条有直接方法引用、13 条规则被方法引用，其余由「同讲」覆盖，页面不出现空区块
- **兼容**：不改已有 JSON 结构，只新增文件与页面
