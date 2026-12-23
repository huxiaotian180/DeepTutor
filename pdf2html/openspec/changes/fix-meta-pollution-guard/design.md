# 设计：元数据污染的双闸净化

## 管线与断点

```
SKILL.md（英文 description、**Author**）
   │ adapter.generateDefaultConfig / 已有 config
   ▼
config/<slug>.json  ← creator:"undefined"、lede=英文转义、… 
   │ adapter（配置存在则原样使用）
   ▼
<slug>.page.json
   │ build.readBook()
   ▼
manifest.json ──▶ book.js / 封面 SVG
```

三个断点分别由 adapter、build、门面承担，本次只在前两处加闸，门面仅做“缺失不渲染”。

## 决策

### 1. 双闸，adapter 负责源头，build 负责兜底

adapter 保证新生成与再生成的配置不再含污染字段；build 在 `readBook()` 统一净化，覆盖手写 `page.json`、旧配置、第三方书包。门面不加兜底逻辑，避免同一字段多套真相。

### 2. 污染的判定是封闭集合

仅以下值视为污染，命中即置空（不猜测原意）：

- 字符串 `undefined` / `null`（字面量）
- 含 `\"` 转义残留
- 以 `…` 结尾（截断痕迹）
- 以 `Knowledge base from` 开头（英文模板）
- 中文占比低于阈值且长度超过 40 的说明文本

判定函数在 adapter 与 build 各有一份实现：两者是独立进程，不引入共享模块，避免构建脚本对归档目录产生运行时依赖。

### 3. 字段策略

| 字段 | 缺失/污染时 |
|---|---|
| `creator` | 置空，封面不画作者行，门面 meta 行跳过该段 |
| `hero.lede` / `hero.thesis` | 置空，页面不渲染该段 |
| `methodology.problem` / `outcome` | 置空 |
| `sourceType` | 空则隐藏；`book`→书籍、`article`→文章、`course`→课程、`video`→视频 |
| `learningDepth` | 空则隐藏；`systematic`→系统梳理、`overview`→总览、`practical`→实操 |

枚举映射只影响展示字段，manifest 同时保留原始枚举值，避免下游逻辑被迫解析中文。

### 4. 已有配置只做内存净化，不改源文件

adapter 对 config 做体检时只读不写：作者优先从 `SKILL.md` 的 `**Author**` / `**作者**` / `**来源**` 补回真名，其余命中第 2 条的字段在内存中置空，产物 `page.json` 与 `manifest.json` 因此干净，源配置逐字保留（守住“人工精修不被覆盖”）。处理结果以 `修复配置 <slug>：creator=undefined → 理查德·鲁梅尔特` 逐字段打印。

为了让历史脏值也能被自动清掉，build 的 `syncChapterPacks()` 增加 `detectPollutedMeta()`：生成物含污染字段时把该书标记为待适配，同一次 `node build.mjs` 内重跑 adapter，不需要人工触发。

### 5. 警告语义

现有 warning 改为两类：`已修复`（配置或产物被自动处理）与 `需人工补充`（字段为空、页面会少一块，提示补中文）。构建摘要仍统计数量，但不阻断构建。

## 风险

- 中文阈值可能误判中英混排的合法文案：阈值取“中文占比 < 15% 且长度 > 40”，并在日志中输出原文前 40 字，便于复核。
- 修复配置会改写归档目录中的文件：修复仅限污染字段，且构建日志逐字段留痕，可通过 git diff 审查。
- 其他书若本身用英文写 meta（如英文原书），会被一并隐藏：当前书库均为中文门户，接受该行为。
