# Tasks

## 1. 构建期锚点（`portal/build.mjs`）

- [x] 1.1 新增 `longestMatchWindow()`：取最长可命中子串（≤60 字、≥12 字），裁掉首尾标点
- [x] 1.2 新增 `pickLocateFromList()`：整段命中优先，失败再按最长子串
- [x] 1.3 recall：用 `answer[]` 各条目生成 `locate`
- [x] 1.4 apply：按 `name → when → oneLine` 生成 `locate`
- [x] 1.5 boundary / probe / cloze 接入同一套子串回退（修复 probe 漏覆盖）

## 2. 验证

- [x] 2.1 `npm run build` 成功，卡数仍为 727，类型分布不变
- [x] 2.2 覆盖：boundary 165/165、cloze 102/102、probe 164/164、recall 196/218（90%）、apply 19/78（24%）；`locate` 与 `@q` 错配 0
- [x] 2.3 全部 646 个 `locate` 片段均在对应 `units/<id>.md` 中逐字存在，0 失败
- [x] 2.4 浏览器验证：recall 深链 PASS（`企业经营逻辑重构 + 职能能力逻辑重构。` 居中高亮）；apply 深链 PASS（`获取信息而存在"的环节，把它们折叠` 居中高亮），控制台无报错
- [x] 2.5 `node scripts/check-review-ids.mjs`：727 张卡连续两次构建 id 完全一致
- [x] 2.6 probe 唯一漏覆盖卡 `he-ai-business-10-lectures::u07::probe::c-u07-1` 已通过子串回退补上
