# 任务

## 1. 数据

- [x] 1.1 壁垒：verdict、divergence[0]、divergence[2] 去掉讲师班/经营逻辑，保留两本书的论据
- [x] 1.2 客户价值：verdict、divergence[0..2]、complement[0] 改为两本书对照
- [x] 1.3 增长：verdict、consensus[2]、divergence[0..1]、complement[0] 改为两本书对照
- [x] 1.4 `topics.json` 增加 `_retiredBooks`（讲师班、经营逻辑、从优秀到卓越、刺猬理念、10 倍增长、蓝海战略）

## 2. 构建闸门

- [x] 2.1 `assertTopicLibraryScope()`：`books` / `cells` 的 slug 必须在当前书库
- [x] 2.2 正文命中 `_retiredBooks` 或出现库外《书名》时构建失败，并逐条指出 topic + 字段
- [x] 2.3 失败信息列出当前书库书名，便于改文案时对照

## 3. 验证

- [x] 3.1 正常构建通过，三篇主题文案中无库外书目
- [x] 3.2 注入「（讲师班）」后构建返回非零并报 `moat.verdict 提到已下架书目「讲师班」`
- [x] 3.3 还原数据后重新构建通过
- [x] 3.4 `/topics/` 仍为三个 tab，证据格与页面结构不变
