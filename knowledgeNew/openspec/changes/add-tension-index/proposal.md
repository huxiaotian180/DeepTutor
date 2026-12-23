# Add Tension Index（书间分歧）

## Why

多书知识库唯一无法被单本书替代的产出，是「**它们在哪儿打架**」。而这个判断目前藏得最深。

实测证据（2026-11-14 核查）：

- 18 条人工策展的跨书冲突只存在于 `paths.json` 的 `conflict` 字段，渲染位置是 `/paths/<id>/` 页面**最底部**的 `<section class="conflict-box">` —— 必须先选中一条路线、读完全部 4 步、再滚下去才会撞见。
- `page.json.relationships` 里 **30 条 `contrasts`** 关系（全部 `evidence: material`、全部带 `explanation` 与 `source`、端点 30/30 可解析）埋在各书门面页的关系图里，没有任何地方按「分歧」聚合。
- 跨书图谱的 45 条边只能表达「有点关系」，给不出「谁和谁相反、何时信谁」。
- 策展冲突覆盖 **10 个书对**（其中 6 条是 good-strategy × the-crux），另有 1 条是同一本书内部的分歧。

也就是说：**分歧数据已经有两层（策展 18 + 素材 30），但没有任何一个视图以「分歧」为主角。**

## What Changes

新增能力 **`tension-index`**：

- **构建期**：从 `paths.json.conflict` 抽取跨书冲突（`kind: cross`），从各书 `page.json.relationships[type=contrasts]` 抽取书内张力（`kind: within`），解析 A/B 两侧的 `slug` 与 `unitId`，输出 `dist/data/tensions.json`。构建只做字段搬运与解析，**不改写任何文字**。
- **页面**：新增 `/tensions/`，卡片 = 两侧主张 ↔ 张力 ↔ 边界（何时信谁）；双轴筛选：**书对** × **主题**；`cross` 与 `within` 分区展示，后者明确标注「书内对照，不是跨书分歧」。
- **互链**：每张卡可回到对应路线详情、两侧单元的阅读页；若 `evidence-drilldown` 已落地，再提供「看原文 Pxx」。
- **导航**：顶部导航在「路线」之后新增「分歧」（第 9 项）。

**不做的事**：

- 不自动生成冲突、不判断「谁对谁错」、不给分歧打分或排序权重
- 不把 30 条 `contrasts` 自动升级成「跨书分歧」（跨书冲突必须人工策展，与 `reading-paths` 的纪律一致）
- 不做个人化的「我信哪一边」投票/笔记（若需要，另开 change）
- 不改动 `paths.json`、不改写 `conflict` 任何文字

## Impact

- **新增能力**：`tension-index`
- **新增路由**：`/tensions/`（`dist/tensions/index.html`）
- **新增产物**：`dist/data/tensions.json`（约 60KB）
- **改动文件**：`portal/build.mjs`（新增 `buildTensions()`）、新增 `portal/src/pages/tensions.html` + `src/scripts/tensions.js` + `src/styles/tensions.css`；8 个页面的顶部导航各加一项
- **不改动**：`paths.json`、既有 6 份 `dist/data/*.json` 契约、原始素材
- **体积**：`dist/` 净增约 60KB
- **依赖**：零新增；`evidence-drilldown` 未落地时证据链降级为纯文本，不阻塞
