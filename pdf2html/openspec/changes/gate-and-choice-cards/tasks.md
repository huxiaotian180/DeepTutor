# Tasks

## 1. 生成逻辑（`portal/build.mjs`）

- [x] 1.1 新增 `isNounSubject(s)` 与 `isLimitationSubject(s)` 闸门，`splitClaimSubject()` 后立即过滤
- [x] 1.2 `probe` 来源收窄为 `kind === 'definition'`；`conclusion` 不再生成 `probe`
- [x] 1.3 新增干扰项选取：同书同 `kind` 不同 `unit`，排除含主语、公共子串 ≥8 字者，按长度比排序补足 3 个
- [x] 1.4 凑不齐 3 个干扰项时跳过该 claim，不降级为开放题
- [x] 1.5 `probe` 卡输出 `options[{ text, correct }]` 与 `answerIndex`，`answer[0]` 与正确项一致
- [x] 1.6 `REVIEW_CAPS.probe` 由 3 改为 2
- [x] 1.7 保留 `probe` 的 id 前缀 `<slug>::<unit>::probe::<claimId>`

## 2. 前端（`portal/src`）

- [x] 2.1 `review.js`：`card.options` 存在时渲染 `.opt-list`，隐藏三档评分条
- [x] 2.2 `review.js`：点选后置对/错态、展开答案与出处、写 `good` / `again`
- [x] 2.3 `review.js`：选择题键盘 `1–4` 选项，判分后 `Enter` / `→` 下一张
- [x] 2.4 `review.css`：`.opt-list` / `.opt` / `.opt.is-correct` / `.opt.is-wrong`，含暗色模式
- [x] 2.5 修正文案：`review.js` 副标题与 `review.html` meta 的「四类」→「五类」

## 3. 构建与验证

- [x] 3.1 `cd portal && npm run build` 成功，告警与改动前一致
- [x] 3.2 闸门效果：`definition` 共 280 条，闸门后 228 条可出题（预估 229）；`conclusion` 来源 0
- [x] 3.3 选择题契约：所有 `probe` 卡 `options.length === 4`，`correct === true` 恰好 1 项，`answerIndex` 指向正确项
- [x] 3.4 干扰项质量：105 张卡逐一校验，干扰项均不含题面主语；与正确项最长公共子串均 < 8 字
- [x] 3.5 数量：probe 105 / boundary 165 / cloze 102 / recall 218 / apply 78 = **668**
      （预估 110 / 673；差 5 张的成因：同单元内可出题的 definition claim 已被 `cloze` 占用，`probe` 沿用既有「不与 cloze 重复」规则让位，避免选择题直接复述刚做过的填空句）
- [x] 3.6 `node portal/scripts/check-review-ids.mjs` 连跑两次构建，4 本书卡片 id 序列一致
- [x] 3.7 人工抽样 20 张 `probe`：题面可读、4 选项互斥；无主语泄露与长公共子串
- [x] 3.8 前端走查：点选判分（正确项高亮 / 错选标红 / 其余置灰）、键盘 1–4、判分后「下一张」、非选择题三档评分不变（进度持久化由 3.6 的 id 稳定性保障）
