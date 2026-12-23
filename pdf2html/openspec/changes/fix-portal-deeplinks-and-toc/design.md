# 设计：深链与门面一致性

## 决策一：`withCP` 的参数插入位置

**问题**：`withCP(url)` 只在串尾追加 `?c=`/`&c=`，遇到带 hash 的 URL 会生成 `#u01?c=leadership`，`c` 变成 hash 的一部分，同时破坏锚点。

**方案**：按第一个 `#` 切分，参数插到 base 上，再把 hash 原样拼回。

```js
function withCP(url) {
  if (!collection) return url;
  const i = url.indexOf('#');
  const base = i === -1 ? url : url.slice(0, i);
  const hash = i === -1 ? '' : url.slice(i);
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}c=${encodeURIComponent(collection.id)}${hash}`;
}
```

**放弃的方案**：用 `URL` 构造器。站点是相对路径，`new URL()` 需要 base，且会把相对路径改写成绝对路径，反而引入新问题。

## 决策二：规则深链的落点

**问题**：门面页已移除决策规则区块，`search.js` 仍把 85 条规则指向 `#rule-*`。

**方案**：改指 `/rules/?id=<book>::<ruleId>`。规则库 `readUrl()` 已实现 `id` 聚焦：命中后自动切换书过滤、清空关键词、跳页、展开分组并高亮，是现成的正确落点。

搜索条目的 `anchor` 仍保留 `rule-<id>`（构建数据不变），只在链接侧换算：

```js
`/rules/?id=${encodeURIComponent(`${entry.book}::${entry.anchor.replace(/^rule-/, '')}`)}`
```

## 决策三：术语深链的身份与落点

**问题**：术语页是扁平列表，既无 id 也无 URL 参数；搜索条目 `anchor` 为空。

**方案**：三段对齐同一个稳定 id。

1. 构建期 `buildGlossaryView()` 给每条术语补 `id`：优先复用 `_data.glossary` 里按术语名匹配到的 id（`gl01`…），匹配不到则按解析顺序生成 `glNN`。
2. `buildSearchIndex()` 的 glossary 条目写 `anchor: 'g-' + book.slug + '-' + g.id`。
3. `glossary.js` 渲染 `li` 时带 `id="g-<slug>-<id>"`；`main()` 渲染完成后读取 `location.hash`，命中则 `scrollIntoView` 并加 `.hash-hit` 高亮。

**放弃的方案**：让术语直接跳到首次出现的讲次。那样只能看到上下文，无法定位到具体词条，与「搜索结果指向该结果」不符。

## 决策四：自检强制新一批

**问题**：`review.js` 已支持 `force=1`，但门面 CTA（`book.js`）和章末自检（`read.js`）都没带，老用户进入空态。

**方案**：两处链接统一追加 `&force=1`。会话规模、`unit`/`type` 过滤参数保持不变，只改变「是否复用已抽过的卡」。

## 决策五：目录编号与时长

- **编号**：`String(i + 1).padStart(2, '0')`，与阅读页 `u01`→`01` 对齐。
- **时长**：`Math.max(2, Math.round((u.bytes || 0) / 1000))`。当前 1700 B/min 的估值落在 2.4–5.3，经 `clamp(4,30)` 后几乎全为 4。改后同一批单元为 4–9 分钟，既保留「按字数估」的口径，又恢复区分度。

## 决策六：核心模型的空态与计数

**问题**：区块无条件渲染，`SKILL.md` 缺失时仍出标题；标题无数量角标，与目录/框架/跨书不一致。

**方案**：

- 区块初始带 `hidden`，标题内预留 `<span class="count" id="methodology-count">`。
- `loadMethodology()` 成功解析后：移除 `hidden`，统计 `.mth` 卡片数写入标题角标，并同步页内导航的 `核心模型` 项。
- 无内容时：整段 `remove()`，同时移除 `.book-rail [data-rail="methodology"]`，避免页内导航跳到不存在的锚点。

## 风险与边界

- 术语 id 依赖「解析顺序 / 名字匹配」，新增同名术语时以 `_data.glossary` 的 id 为准；两者都缺失才回退序号，id 只用于站内定位，不参与持久化。
- 搜索索引标题改名会影响热门词与结果分组展示，但 `type` 仍为 `methodology`，过滤逻辑与样式不受影响。
- 本次不改 `data/manifest.json` 与 `graph.json`，跨书区块维持现状。
