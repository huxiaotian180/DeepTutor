// fulltext.js — 书内「原文阅读」页
// 渲染构建期生成好的 /books/:slug/fulltext.json（已按 \x01 还原自然段、抽好 SOURCE 注脚）
// 数据来源：window.BOOK_SLUG（构建注入）+ manifest.json（书名、入口门控）

const $ = (id) => document.getElementById(id);
const els = {
  back: $('back-book'),
  bookTitle: $('side-book-title'),
  nav: $('fulltext-nav'),
  crumb: $('fulltext-crumb'),
  body: $('fulltext-body'),
};

function getSlug() {
  if (window.BOOK_SLUG) return window.BOOK_SLUG;
  const parts = window.location.pathname.split('/').filter(Boolean);
  if (parts[0] === 'book' && parts[1]) return parts[1];
  return null;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 段落还原、SOURCE 注脚抽取都在构建期完成（build.mjs 的 parseFullText），
// 前端只消费 { source, count, paragraphs }，不在运行时解析原始 txt。

function renderHead(book, source, count) {
  const head = document.createElement('div');
  head.className = 'doc-head';

  const h1 = document.createElement('h1');
  h1.textContent = book ? book.title : (source || '原文');
  head.appendChild(h1);

  const meta = document.createElement('div');
  meta.className = 'fulltext-meta';
  if (source) {
    const src = document.createElement('span');
    src.className = 'fulltext-source';
    src.textContent = `原文来源：${source}`;
    meta.appendChild(src);
  }
  const n = document.createElement('span');
  n.className = 'fulltext-count';
  n.textContent = `${count} 段 · 原文未做改写`;
  meta.appendChild(n);
  head.appendChild(meta);

  return head;
}

// 正文用 textContent 逐段写入：原文里的符号不会被当成标签
function renderBody(book, source, paragraphs) {
  const frag = document.createDocumentFragment();
  frag.appendChild(renderHead(book, source, paragraphs.length));

  for (const text of paragraphs) {
    const p = document.createElement('p');
    p.textContent = text;
    frag.appendChild(p);
  }
  els.body.replaceChildren(frag);
}

function renderChrome(book, slug, collection) {
  els.back.href = `/book/${slug}/`;
  els.back.setAttribute('aria-label', `返回《${book.title}》`);
  els.bookTitle.textContent = book.title;
  document.title = `${book.title} · 原文阅读`;

  els.crumb.innerHTML = `
    <nav class="crumbs" aria-label="面包屑">
      <a href="/">首页</a>
      <span class="sep">/</span>
      ${collection ? `<a href="/c/${encodeURIComponent(collection.id)}/index.html">${escapeHtml(collection.title)}</a><span class="sep">/</span>` : ''}
      <a href="/book/${encodeURIComponent(slug)}/">${escapeHtml(book.title)}</a>
      <span class="sep">/</span>
      <span class="current">原文阅读</span>
      ${book.hasSystematicSummary ? `<span class="sep">/</span><a href="/book/${encodeURIComponent(slug)}/summary/">系统总结</a>` : ''}
    </nav>`;

  els.nav.innerHTML = `
    <div class="rail-title">相关阅读</div>
    ${book.hasSystematicSummary ? `<a class="toc-link" href="/book/${encodeURIComponent(slug)}/summary/">系统总结</a>` : ''}
    <a class="toc-link" href="/book/${encodeURIComponent(slug)}/read/">单元正文</a>`;
}

async function load() {
  const slug = getSlug();
  if (!slug) {
    els.body.innerHTML = `<div class="error-box">未指定书 slug</div>`;
    return;
  }

  els.back.href = `/book/${slug}/`;

  let book = null;
  let collection = null;
  try {
    const res = await fetch('/data/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const manifest = await res.json();
      book = (manifest.books || []).find((b) => b.slug === slug) || null;
      if (book) {
        collection = (manifest.collections || []).find((c) => c.id === book.collectionId) || null;
      }
    }
  } catch {}

  try {
    if (book) renderChrome(book, slug, collection);

    const res = await fetch(`/books/${slug}/fulltext.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const paragraphs = Array.isArray(data.paragraphs) ? data.paragraphs : [];
    if (!paragraphs.length) throw new Error('原文为空');

    renderBody(book, data.source || '', paragraphs);
  } catch (err) {
    els.body.innerHTML = `
      <div class="error-box">
        原文加载失败：${escapeHtml(err.message)}<br><br>
        <a href="/book/${escapeHtml(slug)}/" class="btn-ghost">← 返回书页</a>
      </div>`;
  }
}

load();
