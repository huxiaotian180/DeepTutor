# Design

## Context

上一 change（`fix-review-card-quality`）把模板改成按段位 / 按错误做法问法，但问题仍不指向「具体哪一句」。本 change 沿 B 方向，利用 claim 的 `主语：判断` 结构做定向命题。

可用字段只有 `id / kind / text / source`（4 本书的 `claims[].evidence` 全为空），因此拆解必须完全基于 `text`。

## Goals / Non-Goals

**Goals**
- 单条 claim 能生成一个「给主语、问判断」的定向问题
- 答案仍是 claim.text 的子串，100% 可溯源
- 不破坏已有卡片 id 与复习进度

**Non-Goals**
- 不做语义解析或模型改写
- 不覆盖无冒号结构的 claim
- 不改评分、间隔重复、会话逻辑

## Decisions

### D1: 只切 `主语：判断`，不猜语义

**决定**：用固定正则切分，主语与判断都必须是原文子串：

```js
const PROBE_SPLIT = /^([^：:。！？；]{2,24})[：:](.{4,})$/;
```

- 主语长度 2–24，且不含句末标点，避免把整句当主语
- 判断长度 ≥ 4，避免空答案
- 切不出就跳过，不生成 probe 卡

**理由**：这是唯一可机械验证、不会引入新文本的切分方式。实测 809 条中 549 条可切（definition 279 / limitation 234 / conclusion 36）。

### D2: probe 的提示与答案

| kind | 提示 | 答案 |
|---|---|---|
| `definition` | 关于「{主语}」，作者给出的判断是什么？ | 判断原文 |
| `conclusion` | 关于「{主语}」，作者得出了什么结论？ | 判断原文 |

- `answerKind: 'claim'`，`level: '解释'`，`readHref` 与其它卡一致
- `id = <slug>::<unitId>::probe::<claimId>`，锚点为 claimId，重建稳定
- 上限 `probe: 3` / 单元；实测每单元可切 4–9 条，3 条足以覆盖且不膨胀

**理由**：主语是检索线索，判断才是要回忆的内容，符合「定向命题」而不是「复述整段」。

### D3: 与 cloze 共享去重

**决定**：`buildUnitCards` 内维护 `usedClaims` 集合；cloze 用掉一条 claim 时登记，probe 跳过已登记 claim。

**理由**：同一句话既被挖空又被定向提问会造成「重复刷同一句」，且用户会觉得题库变水。cloze 先执行，probe 让位。

### D4: boundary 定向化，保留回退

**决定**：`limitation` claim 能切分时：

```
作者为什么认为「{主语}」要避免？
```

答案取判断子句。切不出时回退到上一 change 的 3 组轮换问法。

**理由**：限制类 claim 全部可切分（234/234），定向问法比「这一讲点名了哪种错误做法」更具体；回退分支保证素材变化时不报错。

### D5: 前端只加类型标签

`review.js` 的 `TYPE_LABEL` / `TYPE_TIP` 增加 `probe`，`review.css` 增加 `.type-probe` 徽标色（含暗色模式）。不改会话、评分、筛选逻辑。

## Risks

- **主语质量参差**：如「战略文档顺序必须是」这类残句主语。缓解：`probe` 只取 3 条/单元，并在 tasks 中加入人工抽样检查；若某书抽检不合格，可只在 `PROBE_SPLIT` 上收紧（例如排除以「是 / 的 / 要 / 必须」结尾的主语）。
- **probe 与 recall 语义接近**：probe 问单句判断、recall 问整段要点，定位不同，可接受。
