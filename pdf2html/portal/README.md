# 前沿洞见

极简静态书架：扫描工作区根目录下包含 HTML 的文件夹，书架卡片标题取该 HTML 的 `<title>`，点击卡片后在当前页面的 iframe 中加载对应 HTML（不新开标签页）。

## 目录结构

```
portal/
├── build.mjs          构建脚本（仅依赖 Node 标准库，Node 16+）
├── package.json       npm scripts
└── src/
    ├── index.html     书架页（卡片列表 + iframe 查看器）
    ├── styles/shelf.css
    ├── scripts/shelf.js
    └── assets/        图标与 manifest
```

工作区根目录下每个内容文件夹（如 `ai-takeover-employee-value-loss/`）放入 HTML 即可成为书架的一篇内容。

## 本地运行

```bash
cd portal
node build.mjs
cd ../dist && python3 -m http.server 8099
# 打开 http://localhost:8099
```

## 构建产物

```
dist/
├── index.html              书架页
├── data/manifest.json      卡片清单（slug / title / href）
├── docs/<folder>/...       复制进来的内容文件夹
├── styles/ scripts/ assets/
```

## 新增内容

1. 在工作区根目录新建一个文件夹，放入 HTML（同目录/子目录的相对资源会一起复制）
2. 文件夹里有多个 HTML 时，优先取与文件夹同名的那个，否则取文件名排序第一个
3. 跑 `node build.mjs`，书架卡片自动出现；标题取自 HTML 的 `<title>`
