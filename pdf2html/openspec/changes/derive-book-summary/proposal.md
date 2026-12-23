# 门面页摘要由现有数据派生

## Why

门面页 hero 的摘要段（`lede`）和高亮句（`thesis`）直接读 `page.json.hero`。《AI 重塑商业 10 讲》手写了这两个字段，《好战略，坏战略》没有，页面就整块缺席。

事先约定「内容只从书内数据来」，不该为每本新书再补一次手写文案。`page.json` 已经带了结构化方法论（根节点 + `mainPath`）和单元，足以拼出一致的系统化总结。

## What Changes

- 新增构建期派生函数 `deriveBookSummary(book)`：
  - `lede`：`全书 N 个单元，沿 K 步主线展开：A → B → … → Z。`；没有 `mainPath` 时退化为「从『首章』到『末章』」。
  - `thesis`：方法论根节点的 `input`；缺失时取 `summary`、首个单元 `core` 的第一句、首个框架的 `oneLine`。
- `buildManifest()` 采用「手写优先」：`hero.lede` / `hero.thesis` 有值就用原值，为空才用派生结果。
- 不新增字段、不改页面渲染，`book.js` 继续读 manifest 的 `lede` / `thesis`。
- 派生只做字符串重组，不生成新事实；标题去掉「第 N 部分 / 第 N 章」前缀与破折号后的解释。

## Non-goals

- 不解析 `methodology.md`（模板标题不稳定，解析脆弱）。
- 不覆盖已有手写 hero。
- 不改 hero 布局、不改「hero 缺字段」的降级渲染逻辑。
- 不为每本书单独写摘要。

## Impact

- 源文件：`portal/build.mjs`（新增派生函数，manifest 取值改为回退）。
- 产物：`dist/data/manifest.json` 的 `lede` / `thesis` 在缺手写时不再为空。
- 规格：`book-facade` 的「Hero 区」补充派生规则与手写优先级。
- 回归面：只有原先为空的 hero 字段发生变化；《AI 重塑商业 10 讲》输出保持不变。
