# review-cards Specification

## MODIFIED Requirements

### Requirement: 五种卡型

构建过程 MUST 只生成以下五种卡型，每种卡型 MUST 绑定固定来源字段与固定问题模板：

| 卡型 | 来源 | 问题模板 | 答案 |
|---|---|---|---|
| `cloze` | `claims[].text` × 本书 `glossary` | claim 原文中被挖空的术语位置显示 `____`；提示数量 MUST 等于实际空位数 | 被挖空的术语 + `definition` |
| `recall` | `unit.core.text` / 顶层 `frameworks` / `glossary` / `sections.*` / `unit.takeaways[].text` / `unit.conclusions[].summary.text` | 按段位取固定问法（见 `fix-review-card-quality`） | 该段全部条目原文 |
| `apply` | `frameworks[]`（`when` 非空） | "当〈when 原文〉时，应该用什么框架、怎么下手？" | `name` + `oneLine` |
| `boundary` | `claims[kind === 'limitation']` | 3 组语义匹配问法按单元内序号轮换，同一单元 MUST NOT 出现重复提示 | claim 原文 |
| `probe` | `claims[kind === 'definition']`（经主语闸门） | 选择题：「〈主语〉最接近下面哪个意思？」 | 正确选项对应的 claim 原文判断子句 |

`probe` MUST 以 4 选 1 选择题呈现，MUST NOT 再使用「关于〈主语〉，作者给出的判断是什么」的开放问法。

#### Scenario: 框架应用卡不泄露框架名
- **WHEN** 生成 `apply` 卡
- **THEN** `prompt` 只包含 `when` 原文，MUST NOT 包含 `name`
- **AND** `answer` 包含 `name` 与 `oneLine`

#### Scenario: 同一框架只出一张卡
- **WHEN** 某框架的 `firstUnitId` 为 `u05`，而其引用出现在 `u06` 的 unit-record 中
- **THEN** 只在 `u05` 生成 `apply` 卡
- **AND** 全书该 `frameworkId` 的 `apply` 卡数量为 1

#### Scenario: 术语填空避免送分
- **WHEN** 生成 `cloze` 卡
- **THEN** 单张卡最多挖空 2 个术语，且优先挖空最长的术语
- **AND** 若 claim 原文中未命中该书的任何术语，则不生成 `cloze` 卡

#### Scenario: 空段位不生成复述卡
- **WHEN** 某单元的 `sections.antiPatterns` 为空数组
- **THEN** 不生成对应的 `recall` 卡，且不产生空答案卡片

#### Scenario: 内联出处从答案中剥离
- **WHEN** 某条 `sections.antiPatterns` 的值为 `"〈正文〉 〈文件名〉.pdf · 第五章… · PDF第139页"`
- **THEN** 该条进 `answer` 时**不包含**文件名与页码
- **AND** 被剥离的部分写入该条所属的 `source`

#### Scenario: 拆不出出处的条目不进答案
- **WHEN** 某条答案文本无法拆出形如 `〈文件名〉.pdf · …` 的出处片段
- **THEN** 该条不进入任何卡片的 `answer`

#### Scenario: 辨析选择题的四个选项全部来自原文
- **WHEN** 生成一张 `probe` 选择题
- **THEN** `options` 恰好 4 项，每项 `text` 均为本书某条 claim 的判断子句原文
- **AND** 有且仅有一项 `correct === true`
- **AND** `answerIndex` 等于该正确项下标

## ADDED Requirements

### Requirement: 定向命题的主语质量闸门

`probe` 的主语 MUST 先通过闸门，未通过者 MUST NOT 生成卡片：

- `definition`：主语长度 MUST 在 2–12 字之间，且 MUST NOT 含引号、斜杠、数字、`≠` / `=`、或「不是 / 不要 / 必须 / 应该 / 就是 / 才能 / 要改 / 要做 / 开始 / 关注 / 忽视 / 拿 / 用 / 把 / 变成」等谓词性词。
- `limitation`：若生成定向题，主语长度 MUST 在 2–18 字之间，且 MUST NOT 含 `≠` / `=`。
- `conclusion`：MUST NOT 作为 `probe` 来源。

#### Scenario: 碎片主语不出题
- **WHEN** 某条 `definition` claim 的主语为「市场比谁难」「40% 流量」「1500 万粉丝换 1000 人在线」
- **THEN** 不为其生成 `probe` 卡

#### Scenario: 送分主语不出题
- **WHEN** 某条 claim 的主语为「战略≠目标」「客户价值 ≠ 产品」「内勤必须下一线」
- **THEN** 不为其生成 `probe` 卡

#### Scenario: 结论型 claim 不出定向题
- **WHEN** 某条 claim 的 `kind === 'conclusion'` 且可切出主语
- **THEN** 不生成 `probe` 卡（其内容仍可由 `recall` 覆盖）

#### Scenario: 闸门不影响其它卡型
- **WHEN** 某条 claim 未通过 `probe` 闸门
- **THEN** 它仍可参与 `cloze` / `boundary` 的生成
- **AND** 闸门不得改变 `cloze` / `boundary` 的既有数量规则

### Requirement: 辨析选择题的选项契约

`probe` 卡的 `options` 干扰项 MUST 满足全部约束：

| 约束 | 规则 |
|---|---|
| 来源 | 与正确项同书、同 `kind`、不同 `unit` 的 claim |
| 不含题面主语 | 干扰项 `text` MUST NOT 包含题面主语字符串 |
| 无长公共子串 | 干扰项与正确项的最长公共子串 MUST < 8 字 |
| 数量 | 凑不齐 3 个合格干扰项时 MUST NOT 生成该选择题 |

#### Scenario: 干扰项不够则弃卡
- **WHEN** 某条 claim 的同层候选只找到 2 个合格干扰项
- **THEN** 不生成该 `probe` 卡
- **AND** 不降级为开放问答题

#### Scenario: 干扰项不得复述主语
- **WHEN** 题面主语为「瓶颈」，某候选干扰项正文包含「瓶颈」
- **THEN** 该候选 MUST NOT 被选为干扰项

#### Scenario: 正确答案唯一
- **WHEN** 构建完成
- **THEN** 任意 `probe` 卡的 `options` 中 `correct === true` 的项恰好为 1
- **AND** 正确答案 `text` 等于该卡 `answer[0]`
