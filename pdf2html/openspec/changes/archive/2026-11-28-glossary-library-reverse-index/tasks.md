# Tasks

## 1. 术语聚合与反查（`portal/build.mjs`）

- [x] 1.1 新增 `buildGlossaryIndex(books, methodsData, rulesData)`，在 `aggregateMethods` / 规则聚合之后调用
- [x] 1.2 术语条目输出 `id / term / definition / source / units[] / methods[] / rules[]`，讲标题从 `contentUnits` 取
- [x] 1.3 方法反查：先收 `links.terms` 命中的 `direct`，再按 `method.unit` 补 `unit`，同一方法 direct 优先，按 `methodId` 排序
- [x] 1.4 规则反查：`method` 组取 direct 方法的 `links.rules`；`unit` 组取 `r-<unit>-` 前缀规则；按 `ruleId` 去重与排序
- [x] 1.5 输出 `dist/data/glossary.json`，书序 / 讲序 / 术语序均稳定
- [x] 1.6 构建自检：术语引用的方法 id、规则 id 必须能在 `methods.json` / `rules.json` 找到；缺失只告警不写悬空引用

## 2. 术语库页面（`portal/src`）

- [x] 2.1 新增 `pages/glossary.html`，复用 `tokens.css / base.css`，新增 `glossary.css`
- [x] 2.2 新增 `scripts/glossary.js`：fetch `glossary.json`，按讲分组；术语行常显，展开显示完整定义、出处、方法与规则
- [x] 2.3 搜索覆盖术语名 + 定义，命中时自动展开对应条目，并显示结果计数
- [x] 2.4 方法 / 规则条目按 `direct|unit`、`method|unit` 显示不同标签，避免把「同讲」说成「直接引用」
- [x] 2.5 深链 `?t=<slug>::<termId>` 定位并展开；搜索输入变化时解除钉住
- [x] 2.6 空状态：无匹配术语、无关联方法、无关联规则分别给出行内提示
- [x] 2.7 响应式：≥980px 两列分组、窄屏单列；无横向溢出；键盘可展开

## 3. 入口与落点

- [x] 3.1 各页面顶部导航新增「术语库」链接（与路线 / 方法库 / 规则库同级）
- [x] 3.2 构建复制新页面到 `dist/glossary/index.html`
- [x] 3.3 `rules.js` 支持 `?id=<slug>::<ruleId>`：命中时只显示该条并高亮，未命中回落普通列表
- [x] 3.4 方法链接复用 `/methods/?m=`，规则链接使用 `/rules/?id=`

## 4. 验证

- [x] 4.1 `node portal/build.mjs` 成功，无新增告警
- [x] 4.2 `glossary.json` 含 72 条术语、14 个讲分组；每条术语至少有一个方法或规则区块（direct/unit 任一）
- [x] 4.3 反查一致性抽样：随机 5 条 direct 方法与方法卡「涉及术语」完全对应
- [x] 4.4 深链：术语 / 方法 / 规则三个落点都能定位到目标并展开
- [x] 4.5 桌面 1440 与移动 375：分组正常、无横向溢出、无 console error
- [x] 4.6 连续两次构建 `dist/data` 字节一致
