// build.mjs — 扫描工作区根目录下包含 HTML 的文件夹，生成极简书架站点（仅依赖 Node 标准库和内置的 marked）
//
// 规则：
//   1. 遍历工作区根目录的一级文件夹（排除 portal / dist / openspec / 隐藏目录）
//   2. 文件夹里存在 .html 即作为书架的一篇内容，标题取该 HTML 的 <title>
//   3. 多个 HTML 时优先取与文件夹同名的文件，否则取文件名排序第一个；
//      同目录若还有 *-sumy.html，作为该篇的总结页写入 manifest 的 sumy 字段
//   4. 整个文件夹复制到 dist/docs/<slug>/，页面相对资源可直接引用
//   5. 文件夹里（含子文件夹）有 .md 即作为该篇的原文（优先与文件夹同名），构建时
//      渲染成与 HTML 同目录的 <slug>.source.html，地址写入 manifest 的 source 字段；
//      md 里的相对图片路径相对于 md 所在目录解析，图片缺失时在构建日志里提示
//   6. 生成 dist/data/manifest.json 供书架页渲染

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { marked } from './vendor/marked/marked.esm.js';

const PORTAL_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(PORTAL_DIR, '..');
const SRC_DIR = path.join(PORTAL_DIR, 'src');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const SKIP_DIRS = new Set(['portal', 'dist', 'openspec', 'node_modules']);
const SKIP_FILES = new Set(['.DS_Store', 'Thumbs.db']);

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractTitle(html) {
  const m = String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities(m[1].replace(/\s+/g, ' ').trim()) : '';
}

// 书架上每篇标题下的一句话摘要，取页面 <meta name="description">；页面没写时返回空串
function extractDescription(html) {
  const m = String(html).match(/<meta[^>]*name=["']description["'][^>]*>/i);
  if (!m) return '';
  const c = m[0].match(/content=["']([^"']*)["']/i);
  return c ? decodeEntities(c[1].replace(/\s+/g, ' ').trim()) : '';
}

async function copyDir(src, dst, skipFiles = new Set()) {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const ent of entries) {
    if (SKIP_FILES.has(ent.name) || skipFiles.has(ent.name)) continue;
    const from = path.join(src, ent.name);
    const to = path.join(dst, ent.name);
    if (ent.isDirectory()) await copyDir(from, to);
    else if (ent.isFile()) await fs.copyFile(from, to);
  }
}

// 清空 dist 内容但保留 dist 目录本身，避免杀死以 dist 为 CWD 的静态服务器
async function clearDist() {
  await fs.mkdir(DIST_DIR, { recursive: true });
  const entries = await fs.readdir(DIST_DIR);
  for (const name of entries) {
    await fs.rm(path.join(DIST_DIR, name), { recursive: true, force: true });
  }
}

// 列出文件夹内所有文件的相对路径（跳过隐藏目录）
async function listFiles(dir, rel = '') {
  const out = [];
  for (const ent of await fs.readdir(path.join(dir, rel), { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const child = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...(await listFiles(dir, child)));
    else if (ent.isFile()) out.push(child);
  }
  return out;
}

async function scanDocs() {
  const entries = await fs.readdir(ROOT_DIR, { withFileTypes: true });
  const docs = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    if (ent.name.startsWith('.') || SKIP_DIRS.has(ent.name)) continue;
    const dir = path.join(ROOT_DIR, ent.name);
    const allFiles = await listFiles(dir);
    const files = allFiles.filter((name) => !name.includes('/') && /\.html?$/i.test(name));
    if (!files.length) continue;
    const pick = (names) => names.find((name) => path.parse(name).name === ent.name) || names.slice().sort()[0];
    const htmlFile = pick(files);
    // 总结页：优先 <slug>-sumy.html，其次任意 *-sumy.html；主页面本身不参与匹配
    const sumyFiles = files.filter((name) => name !== htmlFile && /-sumy\.html?$/i.test(name));
    const sumyFile = sumyFiles.find((name) => path.parse(name).name === `${ent.name}-sumy`)
      || sumyFiles.slice().sort()[0]
      || '';
    const mdFile = pick(allFiles.filter((name) => /\.md$/i.test(name)));
    const html = await fs.readFile(path.join(dir, htmlFile), 'utf8');
    // 阅读总结页的 <title> 带“· 阅读总结”后缀，书架上只展示文章标题本身
    const title = (extractTitle(html) || path.parse(htmlFile).name)
      .replace(/\s*[·•]\s*阅读总结\s*$/, '').trim() || path.parse(htmlFile).name;
    const desc = extractDescription(html);
    docs.push({ slug: ent.name, title, ...(desc ? { desc } : {}), htmlFile, ...(sumyFile ? { sumyFile } : {}), mdFile, dir });
  }
  docs.sort((a, b) => a.slug.localeCompare(b.slug));
  return docs;
}

// ---------- Markdown → HTML ----------
// 渲染交给随项目内置的 marked（CommonMark + GFM 标准实现，portal/vendor/marked，MIT 协议）。
// 标题、段落、强调、行内代码、链接、图片、引用、嵌套与松散列表、表格、代码块、分隔线、
// 任务清单、删除线、原始 HTML 等写法都按标准处理，不再手写规则，避免某种写法没有覆盖到

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

marked.setOptions({ gfm: true, headerIds: false, mangle: false });

function renderMarkdown(md, resolveImage) {
  const renderer = new marked.Renderer();
  // 图片地址改写成发布目录里的英文路径；链接在新窗口打开
  renderer.image = (href, title, text) =>
    `<img src="${escapeHtml(resolveImage(href))}" alt="${escapeHtml(text)}" loading="lazy">`;
  renderer.link = (href, title, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
  // 表格外面包一层可横向滚动的容器
  return marked.parse(md, { renderer }).replace(/(<table>[\s\S]*?<\/table>)/g, '<div class="table-wrap">$1</div>');
}

// 把原文按章节分组：第一个标题是主标题，其余内容（含引言）全部收进章节，默认收起。
// 引言没有标题，用「引言」作为它的章节标题；之后每个与首个章节同级或更高级的标题开启一章，
// 更低级的标题留在所属章节内
function foldChapters(body) {
  const heads = [...body.matchAll(/<h([1-6])>([\s\S]*?)<\/h\1>/g)];
  if (heads.length < 2) return { html: body, count: 0 };
  const level = heads[1][1].length;
  const starts = heads.filter((m, n) => n > 0 && m[1].length <= level);
  const parts = [body.slice(0, heads[0].index + heads[0][0].length)];
  // 章目录里不显示标题末尾的句号
  const label = (heading) => heading.replace(/。(\s*(?:<\/[a-z0-9]+>\s*)*)$/, '$1');
  const open = (id, num, heading, inner) => `<section class="chapter is-collapsed">`
    + `<h${level} class="chapter-heading"><button type="button" class="chapter-toggle" aria-expanded="false" aria-controls="${id}">`
    + `<span class="chapter-num" aria-hidden="true">${String(num).padStart(2, '0')}</span><span class="chapter-name">${label(heading)}</span></button></h${level}>`
    + `<div class="chapter-body" id="${id}" hidden>${inner}</div>`
    + `</section>`;
  const intro = body.slice(heads[0].index + heads[0][0].length, starts[0].index).trim();
  const chapters = [];
  if (intro) chapters.push(open('chapter-1', 1, '引言', intro));
  starts.forEach((m, idx) => {
    const end = idx + 1 < starts.length ? starts[idx + 1].index : body.length;
    chapters.push(open(`chapter-${idx + 2}`, idx + 2, m[2], body.slice(m.index + m[0].length, end)));
  });
  if (!chapters.length) return { html: body, count: 0 };
  parts.push(`<p class="chapter-meta">共 ${chapters.length} 章 · 点标题展开</p>`);
  parts.push(`<div class="chapters">${chapters.join('\n')}</div>`);
  return { html: parts.join('\n'), count: chapters.length };
}

function sourcePage(title, body) {
  const folded = foldChapters(body);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>${escapeHtml(title)} · 原文</title>
<style>
:root { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
* { box-sizing: border-box; }
body {
  margin: 0;
  background: #ffffff;
  color: #1f2a24;
  font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", "STSong", Georgia, serif;
  font-size: 17px;
  line-height: 1.9;
  -webkit-font-smoothing: antialiased;
}
article { max-width: 720px; margin: 0 auto; padding: 40px 20px 132px; }
p { margin: 0 0 1.15em; }
h1, h2, h3, h4, h5, h6 { margin: 1.8em 0 0.7em; font-weight: 600; line-height: 1.45; }
h1 { font-size: 1.7em; }
/* 宋体在部分环境下不显示粗体，正文里的加粗和章节内的小标题改用黑体加粗 */
article :is(strong, b, h2, h3, h4, h5, h6):not(.chapter-heading) {
  font-family: -apple-system, "PingFang SC", "Helvetica Neue", Arial, sans-serif;
  font-weight: 600;
}
article strong { font-size: 0.96em; }
h2 { font-size: 1.35em; }
h3 { font-size: 1.15em; }
h4, h5, h6 { font-size: 1em; }
a { color: #22423a; }
img { display: block; max-width: 100%; height: auto; margin: 1.5em auto; border-radius: 4px; }
blockquote {
  margin: 1.4em 0;
  padding: 0.2em 0 0.2em 1em;
  border-left: 3px solid #22423a;
  color: #56635a;
}
ul, ol { margin: 0 0 0.6em; padding-left: 1.7em; }
li { margin: 0.3em 0; }
li > p { margin: 0; }
ul ul, ul ol, ol ul, ol ol { margin: 0.3em 0; }
del { color: #8a958d; }
li > input[type="checkbox"] { margin: 0 0.5em 0 -1.3em; accent-color: #22423a; }
li:has(> input[type="checkbox"]), li.task-list-item { list-style: none; }
.table-wrap { margin: 1.4em 0; overflow-x: auto; }
table { border-collapse: collapse; font-size: 0.92em; line-height: 1.6; }
th, td { border: 1px solid rgba(31, 42, 36, 0.26); padding: 8px 12px; text-align: left; }
th { background: #f6f2ea; font-weight: 600; }
code { font-family: "SFMono-Regular", Menlo, Consolas, monospace; font-size: 0.86em; }
:not(pre) > code { padding: 0.15em 0.4em; border-radius: 3px; background: #f3f1ec; }
pre { margin: 1.4em 0; padding: 14px 16px; border-radius: 6px; background: #f6f4ef; overflow-x: auto; line-height: 1.6; }
pre code { font-size: 0.86em; }
hr { margin: 2em 0; border: 0; border-top: 1px solid rgba(31, 42, 36, 0.14); }
/* ---------- 章目录：默认收起，点标题单独展开 ---------- */
article > h1:first-child { margin: 0 0 10px; }
.chapter-meta {
  margin: 0 0 22px;
  font-family: -apple-system, "PingFang SC", "Helvetica Neue", Arial, sans-serif;
  font-size: 13px;
  letter-spacing: 0.06em;
  color: #8a958d;
}
.chapters {
  padding: 6px;
  background: #ffffff;
  border: 1px solid rgba(31, 42, 36, 0.1);
  border-radius: 16px;
}
.chapter + .chapter { box-shadow: inset 0 1px 0 rgba(31, 42, 36, 0.1); }
.chapter-heading { margin: 0; }
.chapter-toggle {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  margin: 0;
  padding: 15px 12px;
  border-radius: 10px;
  text-align: left;
  font-family: inherit;
  font-family: -apple-system, "PingFang SC", "Helvetica Neue", Arial, sans-serif;
  font-size: 1.02rem;
  font-weight: 600;
  line-height: 1.5;
  color: #1f2a24;
  background: none;
  border: 0;
  cursor: pointer;
  transition: background 0.15s ease;
}
@media (hover: hover) {
  .chapter-toggle:hover { background: rgba(34, 66, 58, 0.06); }
}
.chapter-num {
  flex: none;
  min-width: 24px;
  font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", "STSong", Georgia, serif;
  font-size: 14px;
  font-weight: 400;
  letter-spacing: 0.04em;
  color: #a0a89f;
  transition: color 0.15s ease;
}
.chapter-name { flex: 1; }
.chapter-name strong { font-weight: 600; }
.chapter-toggle::after {
  content: "";
  flex: none;
  width: 7px;
  height: 7px;
  margin-right: 4px;
  border-right: 1.5px solid #a0a89f;
  border-bottom: 1.5px solid #a0a89f;
  transform: rotate(-45deg);
  transition: transform 0.2s ease, border-color 0.15s ease;
}
.chapter:not(.is-collapsed) .chapter-num { color: #22423a; }
.chapter:not(.is-collapsed) .chapter-toggle { color: #22423a; }
.chapter:not(.is-collapsed) .chapter-toggle::after {
  margin-top: -5px;
  border-color: #22423a;
  transform: rotate(45deg);
}
.chapter-body {
  margin: 0 4px 6px;
  padding: 20px 22px 12px;
  background: #ffffff;
  border: 1px solid rgba(31, 42, 36, 0.08);
  border-radius: 12px;
}
.chapter + .chapter .chapter-toggle { border-radius: 0 0 10px 10px; }
.chapter + .chapter:not(.is-collapsed) .chapter-toggle { border-radius: 0; }
.chapter:not(.is-collapsed) .chapter-toggle { border-radius: 10px 10px 0 0; }
.fold-fab {
  position: fixed;
  right: 16px;
  bottom: 20px;
  z-index: 10;
  min-height: 44px;
  padding: 0 18px;
  font-family: "PingFang SC", "Helvetica Neue", Arial, sans-serif;
  font-size: 14px;
  letter-spacing: 0.08em;
  color: #22423a;
  background: #ffffff;
  border: 1px solid #22423a;
  border-radius: 999px;
  box-shadow: 0 6px 18px rgba(31, 42, 36, 0.16);
  cursor: pointer;
}
.fold-fab:focus-visible, .chapter-toggle:focus-visible { outline: 2px solid #22423a; outline-offset: -2px; }
@media (max-width: 480px) {
  .chapter-toggle { padding: 14px 8px; gap: 10px; }
  .chapter-body { padding: 16px 16px 8px; }
}
@media (prefers-reduced-motion: reduce) { .chapter-toggle::after, .chapter-toggle { transition: none; } }
</style>
${folded.count ? `<noscript><style>.chapter-body[hidden] { display: block; }</style></noscript>` : ''}
</head>
<body>
<article>
${folded.html}
</article>
${folded.count ? `<button type="button" class="fold-fab" id="fold-fab" aria-expanded="false">全部展开</button>
<script>
(() => {
  const chapters = [...document.querySelectorAll('.chapter')];
  const fab = document.getElementById('fold-fab');
  const setChapter = (chapter, open) => {
    chapter.classList.toggle('is-collapsed', !open);
    chapter.querySelector('.chapter-toggle').setAttribute('aria-expanded', String(open));
    chapter.querySelector('.chapter-body').hidden = !open;
  };
  const syncFab = () => {
    const allOpen = chapters.every((chapter) => !chapter.classList.contains('is-collapsed'));
    fab.textContent = allOpen ? '全部收起' : '全部展开';
    fab.setAttribute('aria-expanded', String(allOpen));
  };
  fab.addEventListener('click', () => {
    const open = fab.getAttribute('aria-expanded') !== 'true';
    chapters.forEach((chapter) => setChapter(chapter, open));
    syncFab();
  });
  chapters.forEach((chapter) => {
    chapter.querySelector('.chapter-toggle').addEventListener('click', () => {
      setChapter(chapter, chapter.classList.contains('is-collapsed'));
      syncFab();
    });
  });
})();
</script>` : ''}
</body>
</html>
`;
}

// 给 scripts 目录下 ES 模块之间的相对 import 加上被引用文件的内容版本号：
// 只给 index.html 里的入口脚本加版本号不够——shelf.js 引用的 share-image.js、share-image.js 引用的 qr.js
// 地址不变，微信内置浏览器等会继续命中旧缓存，刷新页面后分享长图仍按旧逻辑生成
async function versionModuleImports(dir) {
  const names = (await fs.readdir(dir, { withFileTypes: true }))
    .filter((ent) => ent.isFile() && ent.name.endsWith('.js'))
    .map((ent) => ent.name);
  const stamped = new Set();

  const stamp = async (name, stack = new Set()) => {
    if (stamped.has(name) || stack.has(name)) return;
    stack.add(name);
    const file = path.join(dir, name);
    let code = await fs.readFile(file, 'utf8');
    const specs = [...new Set([...code.matchAll(/(?:from\s+|import\s*\(\s*)(['"])(\.\/[^'"]+?\.js)\1/g)]
      .map((m) => m[2].slice(2)))]
      .filter((dep) => names.includes(dep));
    // 先处理依赖，读到的依赖内容已包含它自己的依赖版本号，版本变化能沿引用链传递
    for (const dep of specs) await stamp(dep, stack);
    const versions = new Map();
    for (const dep of specs) {
      const hash = createHash('sha1').update(await fs.readFile(path.join(dir, dep))).digest('hex').slice(0, 10);
      versions.set(dep, hash);
    }
    code = code.replace(/(from\s+|import\s*\(\s*)(['"])(\.\/[^'"]+?\.js)\2/g, (full, pre, quote, spec) => {
      const hash = versions.get(spec.slice(2));
      return hash ? `${pre}${quote}${spec}?v=${hash}${quote}` : full;
    });
    await fs.writeFile(file, code);
    stamped.add(name);
    stack.delete(name);
  };

  for (const name of names) await stamp(name);
}

// 给外壳页引用的本地资源（样式、脚本、图标、manifest）加上内容版本号：
// 内容一变地址就变，浏览器不会再用旧缓存，用户刷新就能拿到新版
async function versionShellAssets() {
  const indexPath = path.join(DIST_DIR, 'index.html');
  let html = await fs.readFile(indexPath, 'utf8');
  for (const [, attr, rel] of html.matchAll(/(src|href)="([^"#?]+)"/g)) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(rel)) continue;
    const abs = path.join(DIST_DIR, rel);
    if (!existsSync(abs)) continue;
    const v = createHash('sha1').update(await fs.readFile(abs)).digest('hex').slice(0, 10);
    html = html.replace(`${attr}="${rel}"`, `${attr}="${rel}?v=${v}"`);
  }
  await fs.writeFile(indexPath, html);
}

async function build() {
  const t0 = Date.now();
  await clearDist();

  // 复制书架外壳（index.html / styles / scripts / assets）
  await copyDir(SRC_DIR, DIST_DIR);
  await versionModuleImports(path.join(DIST_DIR, 'scripts'));
  await versionShellAssets();

  const docs = await scanDocs();
  const missingImages = [];
  const manifestDocs = [];
  for (const doc of docs) {
    // 发布目录只保留英文项目名下的文件：只复制内容文件夹顶层的英文命名文件，
    // 中文命名的 md 和附件子文件夹不发布（原文需要的图片已另行复制到 img/ 下）
    const docDist = path.join(DIST_DIR, 'docs', doc.slug);
    await fs.mkdir(docDist, { recursive: true });
    for (const ent of await fs.readdir(doc.dir, { withFileTypes: true })) {
      if (ent.isFile() && /^[\x20-\x7e]+$/.test(ent.name)) {
        await fs.copyFile(path.join(doc.dir, ent.name), path.join(docDist, ent.name));
      }
    }
    let source = '';
    let sourceAbs = '';
    if (doc.mdFile) {
      const mdDir = path.posix.dirname(doc.mdFile);
      const md = await fs.readFile(path.join(doc.dir, doc.mdFile), 'utf8');
      // 图片路径相对于 md 所在目录解析（md 里可能已经做过 URL 编码，先还原成文件名）。
      // 发布时把图片复制到纯英文路径 docs/<slug>/img/ 下并引用新地址：
      // 远程托管对中文目录名的处理和本地服务器不一致，中文路径的图片会加载失败
      const imageFiles = new Map();
      const resolveImage = (src) => {
        if (/^[a-z][a-z0-9+.-]*:|^[/#]/i.test(src)) return src;
        let name = src;
        try { name = decodeURIComponent(src); } catch { /* 保留原样 */ }
        const rel = path.posix.normalize(path.posix.join(mdDir, name));
        if (!existsSync(path.join(doc.dir, rel))) {
          missingImages.push(`${doc.slug}/${rel}`);
          return rel.split('/').map(encodeURIComponent).join('/');
        }
        if (!imageFiles.has(rel)) {
          imageFiles.set(rel, `${imageFiles.size + 1}-${path.posix.basename(rel).replace(/[^\w.-]+/g, '_')}`);
        }
        return `img/${imageFiles.get(rel)}`;
      };
      const sourceFile = `${path.parse(doc.htmlFile).name}.source.html`;
      const sourceHtml = sourcePage(doc.title, renderMarkdown(md, resolveImage));
      if (imageFiles.size) {
        const imgDir = path.join(DIST_DIR, 'docs', doc.slug, 'img');
        await fs.mkdir(imgDir, { recursive: true });
        for (const [rel, name] of imageFiles) {
          await fs.copyFile(path.join(doc.dir, rel), path.join(imgDir, name));
        }
      }
      await fs.writeFile(path.join(DIST_DIR, 'docs', doc.slug, sourceFile), sourceHtml);
      source = `docs/${encodeURIComponent(doc.slug)}/${encodeURIComponent(sourceFile)}`;
      sourceAbs = path.join(DIST_DIR, 'docs', doc.slug, sourceFile);
    }
    let sumy = '';
    let sumyAbs = '';
    if (doc.sumyFile) {
      sumy = `docs/${encodeURIComponent(doc.slug)}/${encodeURIComponent(doc.sumyFile)}`;
      sumyAbs = path.join(DIST_DIR, 'docs', doc.slug, doc.sumyFile);
    }
    // 地址带上内容版本号：文件内容一变地址就变，浏览器不会继续用旧缓存
    const versioned = async (rel, abs) =>
      `${rel}?v=${createHash('sha1').update(await fs.readFile(abs)).digest('hex').slice(0, 10)}`;
    manifestDocs.push({
      slug: doc.slug,
      title: doc.title,
      ...(doc.desc ? { desc: doc.desc } : {}),
      href: await versioned(
        `docs/${encodeURIComponent(doc.slug)}/${encodeURIComponent(doc.htmlFile)}`,
        path.join(DIST_DIR, 'docs', doc.slug, doc.htmlFile),
      ),
      ...(sumy
        ? { sumy: await versioned(sumy, sumyAbs) }
        : {}),
      ...(source
        ? { source: await versioned(source, sourceAbs) }
        : {}),
    });
    console.log(`   ✓ ${doc.slug} → ${doc.title}${source ? '（含原文）' : ''}${sumy ? '（含总结）' : ''}`);
  }
  for (const img of missingImages) console.warn(`   ⚠ 原文图片不存在：${img}`);

  await fs.mkdir(path.join(DIST_DIR, 'data'), { recursive: true });
  await fs.writeFile(
    path.join(DIST_DIR, 'data', 'manifest.json'),
    `${JSON.stringify({ docs: manifestDocs }, null, 2)}\n`,
  );

  console.log(`\n✅ 构建完成：${manifestDocs.length} 篇内容，输出 ${DIST_DIR}（${Date.now() - t0}ms）`);
}

build().catch((err) => {
  console.error('构建失败：', err);
  process.exit(1);
});
