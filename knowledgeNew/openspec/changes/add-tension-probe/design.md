# Design

## Context

`paths.json` 是既有路线数据，16 条路线中 15 条带 `conflict`（去重后 15 条），每条含 `a` / `b` / `tension` / `boundary` 四个字段，均为人工策展文本。实测 14 条的两侧 `slug/unit` 可解析且单元存在。

复习卡按「书 → 单元」组织、按 `slug` 分文件加载。分歧题横跨两本书，必须决定挂在谁下面、如何标识、如何在会话里展示另一侧。

## Goals / Non-Goals

**Goals**
- 让已有策展冲突进入自检，且不新写一个字
- 卡片在复习某本书的某单元时自然出现
- 卡片的答案可回查 `paths.json`

**Non-Goals**
- 不新增冲突、不做跨书全量配对
- 不改 `paths.json` 与 `unit-records`
- 不做选择题（策展说明是多句判断，拆不出唯一正确项）

## Decisions

### D1: 只消费 `conflict`，先解析再校验

**决定**：

```js
function parseSide(s) {
  const m = /^([^：:]+)[：:]([\s\S]+)$/.exec(s || '');
  if (!m) return null;
  const left = m[1].trim();
  const i = left.indexOf('/');
  if (i < 0) return null;
  return { slug: left.slice(0, i), unit: left.slice(i + 1), text: m[2].trim() };
}
```

- 双侧都能解析、且两个单元都存在，才出卡
- 按 `JSON.stringify(conflict)` 去重（15 条唯一）
- 解析失败不报错，计入 `skipped.noConflict`

**理由**：这是唯一能保证「不编造」的机械路径。14 条可出卡，不追求覆盖率。

### D2: 挂到 A 侧，id 用 pathId 锚定

**决定**：

- `slug = a.slug`、`unit = a.unit`、`unitTitle = A 单元标题`
- `id = <a.slug>::<a.unit>::tension::<pathId>-gap` / `...-boundary`
- `readHref = /book/<a.slug>/read/#<a.unit>`，**不追加 `@q`**

**理由**：挂在 A 侧，用户复习到该单元时正好有上下文；id 用 `pathId` 不用数组下标，重建稳定。`conflict` 文本是策展摘要，未必在单元 md 中逐字存在，因此不伪造 `locate`。

### D3: 一个冲突出两张卡

| 后缀 | 题面 | 答案 |
|---|---|---|
| `-gap` | 「〈A 书名〉」说：〈a.text〉\n「〈B 书名〉」说：〈b.text〉\n这两条主张的分歧点在哪？ | `tension` |
| `-boundary` | 同样两条主张：〈a.text〉 / 〈b.text〉\n什么条件下该信一边，什么条件下该信另一边？ | `boundary` |

- `answerKind: 'curated'`、`level: '迁移'`
- 两张卡共享同一 `related` 字段

**理由**：`tension` 问「差异是什么」，`boundary` 问「何时适用」，是两种不同的理解任务，且各自答案都是现成字段，无需拼接改写。

### D4: 策展内容作为第二来源（规格例外）

**决定**：允许 `answer` 来自 `paths.json.conflict`，但必须满足：

- 答案 MUST 逐字等于 `tension` 或 `boundary` 字段（不截断、不改写、不拼接）
- 卡片 MUST 带 `source: '路线 · <path title>'` 与 `pathId`
- MUST NOT 生成 `locate` / `quote` / `pages`（这些依赖单元 md 逐字命中）

**理由**：主 spec 原本要求「答案可在 unit-records 检索到」，分歧题的答案不在单元里。与其伪造，不如显式声明第二来源并守住「不新写文本」的底线。

### D5: 双侧来源展示

**决定**：卡片新增可选字段：

```json
"related": { "slug": "operating-logic-customer-value", "title": "…", "href": "/book/…/read/#u09" }
```

`review.js` 在出处行渲染「另一侧：〈B 书名〉 →」。不带 `related` 的卡不受影响。

**理由**：分歧题的价值一半在「另一本书说了什么」，没有跳转就退化成普通复述。

## Risks

- **素材只有 14 条**：题量很小，不能当作主力题型。定位是「高价值补充」而非替代。
- **`a` / `b` 文本较长**：题面会变长（每条 20–40 字）。移动端需要折叠或缩小字号。缓解：样式上限 + 可展开。
- **两本书的相同冲突可能挂在不同 side**：去重后仍可能出现同一冲突挂到 A 与 B 各一次。缓解：按去重后的 `conflict` 只取第一条，固定挂 A 侧。
- **与 `add-tension-index` 的重叠**：本 change 只读 `paths.json`，不依赖 `tensions.json`；后者落地后也不冲突（一个是浏览页，一个是自检卡）。
