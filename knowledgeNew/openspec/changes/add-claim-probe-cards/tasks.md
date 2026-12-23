# Tasks

## 1. 生成逻辑（`portal/build.mjs`）

- [x] 1.1 新增 `PROBE_SPLIT` 与 `splitClaimSubject(text)`，返回 `{ subject, body }` 或 `null`
- [x] 1.2 新增 `PROBE_PROMPTS`（definition / conclusion 两套模板）与 `REVIEW_CAPS.probe = 3`
- [x] 1.3 `REVIEW_LEVEL` 增加 `probe: '解释'`
- [x] 1.4 `buildUnitCards` 增加 `usedClaims`；cloze 用掉 claim 后登记
- [x] 1.5 新增 probe 分支：跳过已登记 claim，最多 3 张/单元，`id` 锚点为 claimId
- [x] 1.6 boundary 定向化：可切分时用「作者为什么认为「{主语}」要避免？」+ 判断子句，否则回退轮换问法

## 2. 前端（`portal/src`）

- [x] 2.1 `review.js` 的 `TYPE_LABEL` / `TYPE_TIP` 增加 `probe`
- [x] 2.2 `review.css` 增加 `.type-probe` 徽标色（含暗色模式）

## 3. 构建与抽样验证

- [x] 3.1 `cd portal && npm run build` 成功，告警与改动前一致
- [x] 3.2 统计：probe 164 张（55 单元、每单元 2–3 张）；与 cloze 的 claim 重叠 0
- [x] 3.3 人工抽样 12 张以上，确认主语可读、答案与问题匹配；首版「如何定义」模板对部分非定义类 claim 出戏，已改为中性判断模板
- [x] 3.4 校验 boundary：165 张全部定向化，同单元重复提示 0
- [x] 3.5 `node scripts/check-review-ids.mjs` 连跑两次构建，4 本书 727 张卡 id 序列一致
- [x] 3.6 卡数：recall 218 / apply 78 / cloze 102 / probe 164 / boundary 165 = 727
