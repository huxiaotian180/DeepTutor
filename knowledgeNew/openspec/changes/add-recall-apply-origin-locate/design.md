# Design

## Context

`add-review-origin-locate` 已建立：构建期 `locate` 片段 → `readHref` 追加 `@q` → 阅读页去空白匹配并用 `<mark>` 高亮。本 change 只扩展哪些卡型可以生成锚点，以及片段如何选取。

## Goals / Non-Goals

**Goals**
- recall / apply 在能定位时复用现有深链与高亮
- 修复 probe 唯一漏覆盖的 1 张
- 锚点必须逐字可命中，构建期校验

**Non-Goals**
- 不提高 apply 的语义匹配能力
- 不改 `read.js` / `reader.css`

## Decisions

### D1: 候选优先级

| 卡型 | 候选（按优先级） |
|---|---|
| `recall` | `answer[]` 各条目 |
| `apply` | `框架名` → `when` → `oneLine` |

### D2: 两段式匹配

```js
// 1) 先在所有候选里找整段命中
// 2) 都失败时，取最长可命中子串（≥12 字），并去掉首尾标点
pickLocateFromList(items, plain, { minFull: 6, minWin: 12 })
```

- 整段命中优先，避免回退片段过短
- 子串最少 12 字，降低「随便一个常用短语」误命中
- 首尾标点（。，；：、等）会被裁掉，保证片段干净

### D3: apply 的覆盖上限

apply 覆盖仍只有 19/78。原因是 `apply` 的答案是「框架名 + 一句话行动建议」，属于再加工内容，多数不在单元 md 原文中。没有可校验片段时 MUST 不写 `locate`，保持回退到单元顶部，不做假定位。

### D4: 运行时零改动

阅读页已支持 `@q` 与去空白匹配，recall / apply 只要构建期写入 `locate` 即可生效。

## Risks

- **短片段重复**：12 字片段仍可能在该单元出现多次，高亮第一处；已有 `scrollIntoView` 居中，影响可控。
- **recall 的 22 张、apply 的 66 张仍无锚点**：属于素材改写导致，保持显式回退，不伪造。
