# Tasks

## 1. 进度存储

- [x] 1.1 新增 `portal/src/scripts/progress-store.js`：load/write、`markOpen`、`markDone`、`getUnit`、`bookSummary`、`latestBook`、`persistAvailable`
- [x] 1.2 损坏数据与隐私模式降级为内存态，不抛错

## 2. 阅读页

- [x] 2.1 `showUnit` 进入时 `markOpen`，切换单元重置停留计时
- [x] 2.2 滚动到底且停留 ≥5s 自动 `markDone`；rAF 节流
- [x] 2.3 分页区增加「标记本讲已读」按钮，已读时显示完成态
- [x] 2.4 侧栏单元与单元下拉对已读单元显示 ✓

## 3. 门面页

- [x] 3.1 目录单元显示已读状态，标题角标显示「已读 X / N」
- [x] 3.2 目录操作区出现「继续 第 N 讲」，指向 `read/#<unitId>`

## 4. 首页

- [x] 4.1 有进度且书仍在 manifest 时显示「继续阅读《书名》」条
- [x] 4.2 点击直达上次单元；无进度时隐藏

## 5. 错题本

- [x] 5.1 `stats()` 增加 `wrong` 计数
- [x] 5.2 `pickSession()` 支持 `wrong: true`，按 `lapses` 降序
- [x] 5.3 自检列表页增加「只练错题 N 张 →」入口
- [x] 5.4 `renderEmpty` 增加 `wrong` 空态
- [x] 5.5 URL `wrong=1` 在单书与随机会话中都生效

## 6. 验证

- [x] 6.1 `cd portal && node build.mjs` 成功
- [x] 6.2 读完一讲：门面出现已读/继续，首页出现继续条
- [x] 6.3 答错一张卡后：自检页出现错题入口，进入后只含 `again` 卡
- [x] 6.4 隐私模式/清空 localStorage 不报错
