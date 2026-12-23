# Tasks

## 1. 生成逻辑（`portal/build.mjs`）

- [x] 1.1 新增 `BOUNDARY_PROMPTS`（3 组语义匹配问法），boundary 卡按单元内序号轮换，同一单元不重复
- [x] 1.2 重写 cloze 选词：按长度降序贪心，跳过被更长术语包含的短词
- [x] 1.3 重写 cloze 遮罩：每个术语只替换首处，提示数量取实际选中数
- [x] 1.4 新增 `REVIEW_ANCHORS[].prompt` 段位问法，替换 `buildRecallBlocks()` 的统一模板
- [x] 1.5 保持卡片 id、`REVIEW_CAPS`、`level`、`objectiveIds`、`readHref` 不变

## 2. 构建与验证

- [x] 2.1 `cd portal && npm run build` 成功，告警与改动前一致（仅 4 条既有路线告警）
- [x] 2.2 校验 boundary：全站 165 张的提示从 1 种变为 3 种（各 55 张），单单元内按序轮换不重复
- [x] 2.3 校验 cloze：嵌套术语 19 张 → 0 张；「提示数量 ≠ 空位数」102 张 → 0 张；「商业空间 / 商业」用例只出 1 个空、答案仅 `商业空间`
- [x] 2.4 校验 recall：4 个有内容的段位提示逐字不同，答案仍为整段原文
- [x] 2.5 校验稳定性：`node scripts/check-review-ids.mjs` 连跑两次构建，4 本书 563 张卡 id 序列完全一致
- [x] 2.6 卡数不变：recall 218 / apply 78 / cloze 102 / boundary 165 = 563
