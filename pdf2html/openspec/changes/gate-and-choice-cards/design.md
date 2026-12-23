# Design

## Context

`probe` 由 `add-claim-probe-cards` 引入，从 `claims[]` 的 `主语：判断` 结构切分生成。素材只有 `id / kind / text / source` 四个字段（`evidence` 全为空），因此切分完全依赖 `text` 的正则。

实测发现两类问题都在「切分之后、出题之前」缺少校验：主语是否是名词性短语、主语是否已经包含答案。此外卡片形态是开放问答，答案又是原文整句，用户无法客观判断「我答对了没有」。

本 change 只动**出题闸门**与**卡片形态**，不动素材、不动其它卡型。

## Goals / Non-Goals

**Goals**
- 把碎片主语与送分主语挡在出题之前
- 让「补原文」类题目具备唯一正确答案与客观判分
- 保持卡片可溯源、id 稳定、离线可交互

**Non-Goals**
- 不追求「应用题」——情境→框架仍由 `apply` 承担
- 不改 `boundary` 的开放问答形态
- 不引入模型或人工写题

## Decisions

### D1: 主语闸门用白名单式谓词排除

**决定**：`definition` 与 `limitation` 使用不同闸门；`conclusion` 直接不出题。

```js
// definition：必须是名词性短语
function isNounSubject(s) {
  if (!s || s.length < 2 || s.length > 12) return false;
  if (/[「」"“”/]/.test(s)) return false;          // 引号/并列
  if (/\d/.test(s)) return false;                   // 数字
  if (/[≠=]/.test(s)) return false;                 // 比较/等价
  if (/不是|不要|必须|应该|就是|才能|要改|要做|开始|关注|忽视|拿|用|把|变成/.test(s)) return false; // 谓词
  return true;
}

// limitation：本身就是「错误做法」，允许动作短语，只挡碎片
function isLimitationSubject(s) {
  if (!s || s.length < 2 || s.length > 18) return false;
  if (/[≠=]/.test(s)) return false;
  if (/\d{3,}/.test(s)) return false;
  return true;
}
```

**理由**：闸门必须是纯函数、不依赖语义模型，才能保证重建稳定与离线可复现。谓词黑名单来自对 31 张碎片主语 + 14 张送分主语的归纳。

**代价**：仍有 5–8% 漏网（部分 claim 的 `kind` 标注本身有误，如「智能是基础设施」被标为 `definition`）。这属于素材问题，不在本 change 解决。

### D2: 选择题的数据契约

**决定**：`probe` 卡新增三个字段，`type` 仍为 `probe`，`id` 前缀不变：

```json
{
  "type": "probe",
  "prompt": "「瓶颈」最接近下面哪个意思？",
  "options": [
    { "text": "不解决它，其他投入不产生系统收益。", "correct": true },
    { "text": "多个行动彼此依赖、相互增强，而非各自为政。", "correct": false }
  ],
  "answerIndex": 0,
  "answer": ["不解决它，其他投入不产生系统收益。"]
}
```

**理由**：保留 `type` 与 id 前缀，复习进度不清零；`answer` 继续保留，展开后仍可回看出处。`answerIndex` 让前端无需遍历判断。

### D3: 干扰项选取与歧义防线

**决定**：干扰项必须同时满足：

| 约束 | 取值 | 目的 |
|---|---|---|
| 同书、同 `kind`、不同单元 | 硬性 | 语义同层，才有辨析价值 |
| 不含题面主语 | 硬性 | 避免「两个选项都对」 |
| 与正确答案无 ≥8 字公共子串 | 硬性 | 避免近义替换造成的歧义 |
| 长度比 0.6–1.6 | 软性（排序） | 避免「最长即正确」的猜题策略 |

凑不齐 3 个合格干扰项时，**该 claim 不出选择题**，不降级为开放题。

**理由**：选择题的失败模式是「干扰项也成立」。以上四条都能用字符串运算机械校验，不需要语义判断。

**代价**：部分 claim 因找不到干净干扰项被丢弃；数量由素材密度决定，不承诺固定产出。

### D4: 题面模板按 kind 分化

| kind | 题面 | 选项 |
|---|---|---|
| `definition` | 「{主语}」最接近下面哪个意思？ | 4 条 definition body |
| `limitation`（若纳入） | 作者认为「{主语}」的问题是什么？ | 4 条 limitation body |

`boundary` 本轮不变，仍为「作者为什么认为「X」要避免？」的开放问答。

### D5: 判分映射

**决定**：选择题点选后立即判分并写入本地状态：

- 选对 → `s = good`
- 选错 → `s = again`

**理由**：客观题只有对/错两态，映射到既有三档评分的最省事方式；`hard` 保留给非选择题。间隔重复规则不变。

### D6: 前端改动最小化

- `review.js`：`renderSession()` 在 `card.options` 存在时渲染选项列表，隐藏三档评分条；点选后高亮对/错并展开答案与出处，再「下一张」。
- 键盘：`1–4` 选项、`Enter` 进入下一张。
- `review.css`：`.opt-list` / `.opt` / `.opt.is-correct` / `.opt.is-wrong`，含暗色模式。

## Risks

- **干扰项仍可能歧义**：机械防线只能保证字符串层面不冲突，无法保证语义。缓解：约束更严（公共子串 ≥8 直接弃卡），并保留「这题有歧义」的抽样复核流程。
- **选项长度泄露答案**：不做长度归一化时，最长项常是正确答案。缓解：按长度比排序选干扰项，优先挑与正确项长度接近的。
- **进度失效**：被闸门滤掉的 probe 卡与 conclusion 来源卡会消失。这是路线选择的一部分，不是缺陷。
- **后续与 tension 卡冲突**：本 change 的卡型枚举写明「五种」；`add-tension-probe` 依赖本 change 先落地，再把枚举扩为六种。
