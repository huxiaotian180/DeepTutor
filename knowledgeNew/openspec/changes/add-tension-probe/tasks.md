# Tasks

> 前置：`gate-and-choice-cards` 已落地（卡型枚举为五种、选择题交互可用）。

## 1. 生成逻辑（`portal/build.mjs`）

- [x] 1.1 新增 `parseSide(s)`，按 `slug/unit：text` 解析 `conflict.a` / `conflict.b`
- [x] 1.2 新增 `buildTensionCards()`：读取 `paths.json`，按 `JSON.stringify(conflict)` 去重
- [x] 1.3 双侧单元不存在、解析失败或缺 `tension`/`boundary` 时跳过，累计 `skipped.noConflict`
- [x] 1.4 每条冲突生成 `-gap`（答案 `tension`）与 `-boundary`（答案 `boundary`）两张卡
- [x] 1.5 卡片字段：`type: 'tension'`、`level: '迁移'`、`answerKind: 'curated'`、`source: 路线 · <path title>`、`related`
- [x] 1.6 `id` 为 `<a.slug>::<a.unit>::tension::<pathId>-gap|boundary`，不生成 `locate` / `quote` / `pages`
- [x] 1.7 将 `tension` 卡并入对应书的 `review/<slug>.json`，不计入其它卡型上限

## 2. 前端（`portal/src`）

- [x] 2.1 `review.js`：`TYPE_LABEL` / `TYPE_TIP` 增加 `tension`
- [x] 2.2 `review.js`：出处行在 `card.related` 存在时渲染「另一侧：〈书名〉 →」
- [x] 2.3 `review.css`：`.type-tension` 徽标色（含暗色模式）与长题面换行约束

## 3. 构建与验证

- [x] 3.1 `cd portal && npm run build` 成功
- [x] 3.2 数量：去重冲突 15 → 可出卡 14 → `tension` 28 张；总量 668 → **696**（预估 673 → 701，差额来自 `probe` 与 `cloze` 的既有去重）
- [x] 3.3 可溯源性：28 张 `tension` 卡 `answer[]` 均可在 `dist/data/paths.json` 逐字检索到
- [x] 3.4 挂载正确：每张卡的 `slug/unit` 等于对应 `conflict.a` 的 A 侧；`related` 等于 B 侧
- [x] 3.5 无伪造定位：`tension` 卡不含 `locate` / `quote` / `pages`，`readHref` 无 `@q`
- [x] 3.6 互不干扰：`cloze 102 / recall 218 / apply 78 / boundary 165 / probe 105` 与 `gate-and-choice-cards` 结果一致
- [x] 3.7 `node portal/scripts/check-review-ids.mjs` 连跑两次构建，卡片 id 序列一致
- [x] 3.8 前端走查：双侧链接可跳转（`related.href` 指向 B 侧单元）、长题面正常换行（`pre-wrap` + `word-break`）、评分交互不变
