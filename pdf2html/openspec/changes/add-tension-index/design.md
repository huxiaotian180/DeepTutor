# Design

## Context

两层分歧素材（实测 2026-11-14）：

**A. 人工策展跨书冲突 —— 18 条，来自 `portal/paths.json`**

```jsonc
"conflict": {
  "a": "good-to-great/u05：刺猬理念要求聚焦到一个简单理念",
  "b": "the-crux-learning/u15：宽泛愿望与精确数字都倒推不出战略",
  "tension": "两本书都反对「什么都做」，但理由不同：一个要先简化，一个要先诊断",
  "boundary": "挑战尚未诊断时，「聚焦」会退化为自我安慰的简洁；诊断完却不敢取舍，等于没有战略"
}
```

- 正则 `^([a-z0-9-]+)/(u\d+)：(.+)$` 实测 **36/36 全部可解析**（A、B 两侧各 18 条）
- 涉及 **10 个书对**；分布：good-strategy×the-crux 6、good-to-great×the-crux 3、ai-reshapes×zhineng 2，其余各 1
- 有 1 条是同一本书内部（`good-to-great` × `good-to-great`）—— 需单独标注，不能显示成「两本书吵架」

**B. 书内对照 —— 30 条，来自各书 `page.json.relationships[type === 'contrasts']`**

```jsonc
{ "id": "rc-u07-statement-power-contrast",
  "from": "f-statement-vs-strategic-change", "to": "f-strategy-power-focus",
  "type": "contrasts", "evidence": "material",
  "explanation": "…两处原文在同一章形成直接与案例对照，不据此否定声明的沟通用途。",
  "source": "第6章《权力的挑战》 · … · PDF第11x页" }
```

- 端点 30/30 可解析到该书的 `frameworks` / `glossary` / `decisionRules`
- 全部 `evidence: material`，即都有原文支撑
- 性质是**同书内部**的对照，不是跨书分歧 —— UI 必须区分，否则会误导

## Goals / Non-Goals

**Goals**
- 「哪个问题和哪本书打架」一次可见，不再需要走完整条路线
- 每条分歧都带着「何时信谁」的边界，而不是只陈列对立
- 筛选状态可分享（URL 可复制）
- 新增策展冲突 = 改 `paths.json` 跑构建，零改代码

**Non-Goals**
- 不裁决对错、不做站队投票
- 不自动挖掘新冲突（自动生成已被既有决策否决）
- 不把 `within` 混进跨书计数

## Decisions

### D1: 文字只有两个来源，构建只搬运

**决定**：`cross` 条目的 `question / tension / boundary / action` 逐字取自 `paths.json`；`within` 条目的 `explanation / source` 逐字取自 `page.json.relationships`。构建 MUST NOT 生成、拼接、改写、摘要任何一句。

**理由**：与 `reading-paths`「构建只做校验与补算」的纪律一致；分歧是最容易被"润色得更漂亮"的内容，一旦改写就不再是原文立场。

### D2: A/B 解析失败就降级，不猜

**决定**：
- `cross`：`^(slug)/(unitId)：(text)$`，`slug` 与 `unitId` 必须同时存在于 `units.json.byBook`，否则该侧 `href` 置空、`text` 保留原串、构建 warn
- `within`：`from / to` 必须命中该书 `frameworks|glossary|decisionRules` 的 id，命中后按前缀取展示文案（`f-` → `name` + `oneLine`；`g-` → `term` + `definition` 首句；`r-` → `when` + `do`）；未命中则展示原始 id 并计数

**理由**：分歧卡片是「拿去判断」的材料，错位的深链比没有链接更危险。

### D3: 两类条目共用卡型，分区展示

**决定**：`kind: 'cross'` 与 `kind: 'within'` 用同一套卡片结构（两侧 + 张力 + 出处），但页面分区：

- 主区「跨书分歧」：18 条，卡片带 `boundary`（必显）
- 次区「书内对照」：30 条，卡片带 `explanation` 原文 + 固定说明「同一本书内部的对照，不是两本书的分歧」

**理由**：把 30 条自动聚合同框显示会让人误以为书与书在互相反驳，损害可信度。

### D4: 双轴筛选 = 书对 × 主题，筛选状态进 URL

**决定**：
- 书对：`pair = [slugA, slugB].sort().join('|')`；同一本书的分歧生成 `slug|slug`，标签显示「同书」
- 主题：`cross` 取 `paths.json` 的 `cluster`（5 类：战略与取舍 7 / 领导力与组织 4 / AI 时代定位 3 / 判断力与工具边界 2 / 自我与复盘 2）；`within` 无 cluster，单独归入「书内对照」桶
- URL：`/tensions/?pair=…&cluster=…&kind=cross|within|all`，首屏按 URL 还原筛选

**理由**：可分享的 URL 是「跟同事讨论某两本书的分歧」的实际入口；纯前端 state 会丢掉这个能力。

### D5: boundary 必显，不可折叠

**决定**：`cross` 卡片的 `boundary` 默认展开、无「展开更多」控件；`within` 卡片的 `explanation` 同样默认全文显示（不截断）。

**理由**：边界就是这条分歧的可用性说明；折叠起来等于只留下对立、丢掉「何时信谁」，正是当前路线页的问题。

### D6: 卡片三个出口，证据出口可选

**决定**：卡片底部固定两个出口「走完整条路线 →」「读 A 章 / 读 B 章」；若该书存在 `dist/data/evidence/<slug>.json`，再渲染「看原文 Pxx」（复用 `evidence-drawer.js`）。evidence 缺失时该按钮不出现，不做 disabled。

**理由**：`add-evidence-drilldown` 可能先于或晚于本 change 落地，两者不能互相阻塞。

### D7: 导航加「分歧」，位置在「路线」之后

**决定**：`书架 / 路线 / 分歧 / 自检 / 图谱 / 方法论 / 方法库 / 规则库 / 搜索` 共 9 项。≤720px 断点必须实测不溢出不换行（当前 8 项已接近边界，需在验收里做像素检查）。

**理由**：发现性是这个 change 的全部目的；藏在路线详情里正是现状的问题。

### D8: 默认排序按书对分组，组内按 cluster

**决定**：不提供「按时间/热度」排序；`cross` 按书对（条目数降序）分组，组内按 `cluster` 顺序；`within` 按书分组、按单元顺序。

**理由**：没有可信的权重信号，任何"排序算法"都会变成伪科学；按书对分组天然回答「这两本书怎么打架」。

## 待你否决的预定决策

| 编号 | 我替你拍的决定 | 若否决，改法是 |
|---|---|---|
| D3 | `within` 30 条同页分区展示 | 收起为页面底部折叠区，或完全不做（只留 18 条跨书） |
| D4 | 筛选状态写 URL query | 改为纯前端状态（不可分享） |
| D7 | 导航加第 9 项「分歧」 | 不占导航位，只从路线页与首页入口进入 |
| D8 | 默认按书对分组 | 改为按 cluster 分组（更像"主题目录"） |

## Risks

- **样本偏薄**：18 条跨书分歧里 6 条集中在同一书对，按书对筛选后多数组合只有 1 条。缓解：列表页显示「该书对 N 条」，不渲染空组的骨架屏；页脚明确写「分歧由人工策展，未覆盖全部单元」。
- **误导风险**：`within` 被当成跨书分歧。缓解：分区 + 卡头徽标（`跨书` / `书内`）+ 次区固定说明句。
- **导航溢出**：9 项在窄屏。缓解：验收项含 390px / 720px 像素检查，必要时改为 ≥720px 显示全量、以下折叠为「更多」。
