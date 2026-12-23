# 任务

## 1. 审计改造

- [x] 1.1 把 `assertTopicLibraryScope()` 改为 `auditTopicLibraryScope()`，返回 `problems / warnings / suspended / degraded / missing`
- [x] 1.2 映射 slug / unit 缺失、段落归属含已删书 → 告警并标记降级
- [x] 1.3 正文《书名》不在库 → 标记该主题下线；`_retiredBooks` 仍失败
- [x] 1.4 段落字符串、缺 `text` / `books`、在库书未映射却出现在归属 → 仍失败

## 2. 发布降级

- [x] 2.1 `buildTopics()` 消费审计结果，先抛 `problems`，再按 `suspended` 下线主题
- [x] 2.2 证据格只保留当前书库的书；有效书数 < 2 的主题下线并告警
- [x] 2.3 段落 `refs` 过滤到已发布证据格，空引用段落丢弃
- [x] 2.4 移除「每镜头每本书必须一格」与「证据不足」的抛错，改为告警
- [x] 2.5 `topics.json` 升到 `version: 2`，主题带 `degraded` / `missing[]`
- [x] 2.6 全部主题下线时发布空数组，不失败；保留确定性双跑与镜头顺序检查

## 3. 前端空态

- [x] 3.1 `home.js`：0 个主题时隐藏 `#today-topic`
- [x] 3.2 `home.js`：1 个主题时直接渲染，不再因为 `< 2` 提前返回
- [x] 3.3 确认 `/topics/` 空态文案可用，不额外新增页面

## 4. 验证

- [x] 4.1 正常两本书：5 个主题、10 个证据格，`degraded` 全为 false，与改动前一致
- [x] 4.2 临时移出《好战略，坏战略》：构建通过；两本书时所有主题只剩 1 本证据，按规则全部下线并逐条告警（`degraded` 分支需 3 本以上书才触发，代码路径已覆盖）
- [x] 4.3 只剩一本书时 `topics.json` 为空数组，`dist/index.html` 的「本期主题」带 `hidden`，`/wizard/` 仍有 `auto-he-ai-business-10-lectures` 兜底路线
- [x] 4.4 还原书库后重新构建，主题恢复为 5 个，`paths.json` 回到 10 条策略路线
- [x] 4.5 连续两次构建 `topics.json` 字节一致
- [x] 4.6 策略正文写《不存在的书》：moat 下线但构建通过；写入 `_retiredBooks` 中的「讲师班」仍构建失败
