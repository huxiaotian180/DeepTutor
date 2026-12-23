# 设计：学习闭环

## 决策 1：进度独立存储，不与自检记录混用

自检状态 `knowledge-learning-assistant-portal-review:v1` 已有稳定卡 id 与调度字段，阅读进度是另一种生命周期（按单元、会随正文改版失效），混在一起会让 `stats()` 和孤儿清理逻辑变复杂。

新增独立 key：

```
knowledge-learning-assistant-portal-progress:v1
{
  v: 1,
  updatedAt: 'YYYY-MM-DD',
  books: {
    '<slug>': {
      units: { '<unitId>': { pct: 0-100, done: true|false, at: 'YYYY-MM-DD' } },
      last: { id: '<unitId>', at: 'YYYY-MM-DD' }
    }
  }
}
```

- 读取失败 / 版本不符 → 返回空状态，不抛错。
- `localStorage` 不可用 → 内存态，页面沿用现有「进度不会保存」提示逻辑（阅读页不额外弹窗，避免打断阅读）。
- 不主动清理旧书：书被移除后记录留存在本地，书加回来仍能接上，与自检孤儿策略一致。

## 决策 2：完成判定 = 到底 + 停留，或显式标记

纯滚动到底会被短单元误判（一打开就在底部）。规则：

```
打开单元 → markOpen(slug, unitId)    // 只更新 last，不改 pct
滚动监听（rAF 节流）：
  若 scrollY + innerHeight >= scrollHeight - 80
     且 本次打开已停留 >= 5s
     → markDone()
分页区按钮「标记本讲已读」→ markDone()   // 显式兜底
```

`markDone` 写 `pct: 100, done: true`。重复调用幂等。

理由：5 秒足以排除「打开即底部」，又不会要求用户真的滚完；显式按钮覆盖短单元和键盘阅读。

## 决策 3：门面与首页只读汇总，不解析正文

- 门面：`bookSummary(slug, unitIds)` 返回 `{done, total, lastId}`，用于目录勾选与「继续 第 N 讲」。单元标题直接取 `page.json.contentUnits`，不新增请求。
- 首页：`latestBook()` 取全局最近一本书与单元；书名从已加载的 `manifest.books` 反查；链接直接拼 `/book/<slug>/read/#<unitId>`，不需要拉 `units.json`。
- 若最近的书已从 manifest 移除，继续条隐藏，不报错。

## 决策 4：错题 = 最近一次评分 `again`

`grade()` 已经把三档写入 `s`。错题池定义为 `record.s === 'again'`：

- 不使用 `lapses > 0`，否则「错过但已改对」的卡会一直出现。
- 不看 `due`，错题练习是即时补救，不受间隔限制。
- 排序：`lapses` 降序 → `last` 升序（久没碰的先来）→ id，保证可复现。
- 会话上限沿用 50。

`pickSession(cards, { wrong: true, slug })` 在过滤阶段完成，其余打散/上限逻辑复用。

## 决策 5：入口放在自检页，不新增导航

- 自检列表页 `review-today` 的主按钮保持「今日到期」；错题入口作为次级 ghost 链接放在同一区域，仅在 `wrong > 0` 时出现。
- URL 使用现有 random 会话：`/review/?random=1&wrong=1&n=<min(wrong,50)>&c=<系列>`。
- 空错题：`renderEmpty('wrong')`，文案说明「答错一次后会自动收进来」。

## 风险

| 风险 | 处理 |
|---|---|
| 单元 id 随书稿改版变化 | 记录按 id 留存，旧 id 成为死记录，不影响当前统计；不迁移 |
| 用户快速连续切单元导致「到底」误判 | 完成判定绑定「本次打开时间」，切换时重置计时 |
| 首页两条提示条同时出现显得拥挤 | 继续条放在待复习条上方，样式复用 `.review-strip`，文案控制在单行 |
| 隐私模式无法持久化 | 与自检一致：内存态可用，刷新即丢，不阻断 |
