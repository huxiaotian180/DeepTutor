# Design

## Context

- 自检卡 `readHref` 由 `build.mjs` 的 `buildUnitCards().push()` 生成，当前固定为 `/book/<slug>/read/#<unitId>`。
- 阅读页 `read.js` 用 `parseHash()` 解析 `#<unitId>` 与 `#<unitId>@p<page>`，渲染单元 md 后 `scrollToEl(els.head)`。
- 构建期 `buildUnitCards` 只拿到 unit-record（JSON），没有单元 md 原文。

## Goals / Non-Goals

**Goals**
- boundary / probe / cloze 卡能定位到单元内的具体句子并高亮
- 锚点必须构建期验证命中，避免“跳过去但没高亮”
- 旧链接 `#u01`、`#u01@p64` 行为完全不变

**Non-Goals**
- 不跨单元搜索；锚点只在卡片所属 unit 内匹配
- 不做模糊匹配/语义匹配

## Decisions

### D1: 片段来源按卡型固定

| 卡型 | locate 片段 |
|---|---|
| `boundary` / `probe` | `answer[0]`（判断句）；命中失败时退回问题里的主语 |
| `cloze` | claim 判断句（即被挖空的整句）；失败时退回术语 |

**理由**：boundary / probe 的判断句在 md 中逐字命中率 100% / 99%；cloze 的答案是术语定义（不在 md），但被挖空的整句本身（claim 的 `主语：判断` 后半）命中率 95%，比裸术语更精确。

### D2: 构建期校验，命中才写

```js
function stripMdForMatch(md) { /* 去代码块/图片/链接/标题/强调/列表符，折叠空白 */ }
function pickLocate({ type, answer, subject, term, plain }) {
  const candidates = type === 'cloze'
    ? [[answer, 6], [term, 2]]          // answer = claim 判断句
    : [[answer, 6], [subject, 4]];
  for (const [raw, minLen] of candidates) {
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (s.length >= minLen && plain.includes(s)) return s;
  }
  return '';
}
```

`unitMd` 在 `buildReviewCards` 里按书一次性读入（`units/<id>.md`），按 unitId 传给 `buildUnitCards`，避免把 `buildUnitCards` 改成 async。

### D3: 深链格式

```
#u01                      旧：只定位单元
#u01@p64                  旧：证据页
#u01@q<encodeURIComponent(片段)>   新：文本锚点
```

`parseHash()` 先查 `@q`、再查 `@p`，两者都在时互不覆盖。`showUnit` 写回 hash 时保留 `@q`，侧栏切单元则清掉。

### D4: 渲染后匹配与高亮

- 用 `TreeWalker` 收集正文文本节点，跳过空白节点与 `SCRIPT/STYLE/MARK`
- 构建「去空白字符缓冲 + 每字符 → {node, offset}」映射，锚点同样去空白后查找，避免 Markdown 标签/换行打断
- 命中后对每个落在区间内的文本节点单独 `Range.surroundContents(<mark>)`，跨行内标签时产生多个连续 `<mark>`，视觉上连续
- 第一个 mark `scrollIntoView({ block: 'center' })`，加 `is-flash` 类，1.8s 后移除

### D5: 回退

`opts.q` 存在但正文匹配不到时：停在单元顶部，`toast('未定位到原文片段，已停在单元开头')`。不写回假 hash。

## Risks

- **Markdown 结构复杂**（表格/代码块）：strip 与渲染文本可能不一致，导致命中失败 → 已有回退，不会跳错。
- **短片段重复**：cloze 优先用整句降低歧义；仍重复时高亮第一处。
- **片段含英文空格**：匹配时去空白，理论上可能误命中，但中文书场景风险极低。
