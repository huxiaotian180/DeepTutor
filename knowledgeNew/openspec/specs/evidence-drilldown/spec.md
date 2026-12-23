# evidence-drilldown Specification

## Purpose

定义原文证据层的构建与交互契约：原文必须由 learnkb 素材机械切分、页码锚点必须可追溯且不得猜测、门户以页内抽屉提供核对入口并支持深链定位、高亮只能标注原文引文。本规格保证「看到的原文就是素材原文」，且每个页码都能在构建期被校验。

## Requirements

### Requirement: 原文证据必须由素材机械切分

构建过程 MUST 从 `learnkb/full_text.md` 的 `<!-- PDF 页 N -->` 标记切分页文本，MUST NOT 对原文做改写、摘要、重排或补全。

页数与 `learnkb/source_manifest.json` 的 `pages` 不一致时 MUST 记录 warning 并在构建摘要输出，但 MUST NOT 中断构建。

#### Scenario: 页切分与校验
- **WHEN** 运行 `node portal/build.mjs` 且某书 `hasLearnkb` 为真
- **THEN** 产出 `dist/data/evidence/<slug>.json`，`pages[]` 按页码升序
- **AND** 摘要打印该书的 `切分页数 / manifest 页数`
- **AND** 两者不一致时该行标记 warning

#### Scenario: 无 learnkb 的书不产出
- **WHEN** 某书为精简包（`ai-career-competition`，无 `learnkb/`）
- **THEN** 不产出该书的 evidence 文件
- **AND** 计数记入 `skipped.noLearnkb`，不报错

#### Scenario: 原文不得被改写
- **WHEN** 任意页的 `text` 与 `full_text.md` 对应页块逐字比对
- **THEN** 除首尾空白与连续空行压缩外完全一致

### Requirement: 页码锚点必须可追溯且不得猜测

构建 MUST 为单元、主张、术语、框架、规则生成页码锚点，且 MUST 满足：

- `claim` 锚点 MUST 由 `claims[].sourceIds[]` 经 `page_map.json` 映射得到
- `glossary` / `framework` / `rule` 锚点 MUST 由 `source` 字符串中的 `PDF第N页` / `PDF第N–M页` 解析得到
- 解析不出的条目 MUST NOT 生成锚点，也 MUST NOT 用单元首页或相邻页兜底

#### Scenario: 主张锚点全量命中
- **WHEN** 构建完成
- **THEN** `anchors.claim` 的条目数等于全部 `unit-records` 中带 `sourceIds` 的 claim 数
- **AND** 每条锚点的页码均存在于该书 `pages[]`

#### Scenario: 出处无法解析时不建链
- **WHEN** 某条术语的 `source` 不含可解析的页码
- **THEN** 该术语不进入 `anchors.glossary`
- **AND** 前端该出处保持纯文本，不渲染「看原文」入口
- **AND** 构建摘要的 `skipped.noPage` 计数加一

#### Scenario: 越界锚点被丢弃
- **WHEN** 某锚点解析出的页码大于该书最大页
- **THEN** 该锚点被丢弃并计数
- **AND** 不写入产物

### Requirement: 证据抽屉与深链

门户 MUST 提供页内证据抽屉，并支持深链定位。

- 阅读页 MUST 支持 `#<unitId>@p<page>`，并 MUST 保持 `#<unitId>` 旧链接行为不变
- 抽屉 MUST 显示页码标签条与对应页原文，MUST NOT 跨书混排
- 抽屉 MUST 支持 `Esc` 关闭，关闭后焦点 MUST 回到触发元素
- 窄屏（≤720px）下抽屉 MUST 全屏

#### Scenario: 深链直达
- **WHEN** 用户访问 `/book/good-strategy-bad-strategy-learning/read/#u05@p64`
- **THEN** 页面渲染 u05 单元
- **AND** 证据抽屉自动打开并定位到 PDF 第 64 页

#### Scenario: 非法页码降级
- **WHEN** 用户访问 `#u05@p9999`（该书无此页）
- **THEN** 渲染 u05 单元、抽屉回落到该单元首个锚点页
- **AND** 不报错、不白屏

#### Scenario: 旧链接兼容
- **WHEN** 用户访问 `#u05`
- **THEN** 行为与本次变更前完全一致（不自动打开抽屉）

### Requirement: 各入口的证据出口

门户 MUST 从复习卡、门面页条目与搜索结果提供证据出口，且这些出口 MUST NOT 引入未锚定的页码。

#### Scenario: 复习卡核对
- **WHEN** 用户在 `/review` 展开一张答案且该卡有 `pages`
- **THEN** 溯源行同时显示「回到原文 →」（跳单元）与「看原文 Pxx」
- **AND** 点击后者在当前页打开抽屉，不导航离开会话

#### Scenario: 卡片无页码
- **WHEN** 卡片无 `pages` 字段
- **THEN** 不渲染「看原文」按钮
- **AND** 「回到原文 →」保持可用

#### Scenario: 搜索与门面页
- **WHEN** 用户点击搜索结果或门面页条目上的「看原文」
- **THEN** 打开对应书的证据抽屉，页码由 `anchors[kind][id]` 反查得到（按钮本身不写页码）
- **AND** 该条目无锚点时抽屉提示「该条目没有页码锚点」，不回落全书首页
- **AND** evidence 数据按书懒加载，单次会话内不重复请求

### Requirement: 高亮只能标注原文

抽屉高亮 MUST 使用原文引文（`claims[].evidence[].quote`）作为匹配源，MUST NOT 使用改写后的答案文本或任何生成文本。

匹配 MUST 为精确子串，仅允许折叠空白（PDF 抽取文本会在任意位置断行）；MUST NOT 使用模糊匹配、编辑距离或同义词替换。未命中时 MUST NOT 标记任何内容，也 MUST NOT 提示「未找到」。

#### Scenario: 引文命中
- **WHEN** 一张复习卡带有 `quote` 且其 `pages` 含引文所在页
- **THEN** 抽屉打开时初始页为引文所在页
- **AND** 该页中恰好有 1 处 `<mark>`，内容为原文的真实字节

#### Scenario: 折叠空白不改变位置
- **WHEN** 引文在原文中跨行断开（匹配串与原文的空白不一致）
- **THEN** 仍视为命中，高亮区间映射回原文下标
- **AND** 高亮文本与原文对应区间逐字一致

#### Scenario: 无引文
- **WHEN** 卡片类型为 `apply` / `recall`（无 `quote`）
- **THEN** 抽屉正常展示原文但不出现 `<mark>`
- **AND** 不显示任何「未找到依据」提示

### Requirement: 证据数据契约

`dist/data/evidence/<slug>.json` MUST 为以下结构，字段不得随意增删：

```jsonc
{
  "schemaVersion": "portal/evidence-v1",
  "slug": "<book slug>",
  "pages": [{ "p": 64, "text": "…" }],
  "anchors": {
    "unit": { "<unitId>": [63, 79] },
    "claim": { "<claimId>": [65] },
    "glossary": { "<glossaryId>": [15] },
    "framework": { "<frameworkId>": [53] },
    "rule": { "<ruleId>": [53] }
  }
}
```

`pages[].p` MUST 唯一；`anchors` 各级对象缺失时 MUST 为 `{}` 而非 `null`。

#### Scenario: 契约稳定
- **WHEN** 连续执行两次构建
- **THEN** 每本书的 evidence 文件字节一致

#### Scenario: 空集不写 null
- **WHEN** 某书无 `decisionRules`
- **THEN** `anchors.rule` 为 `{}`
