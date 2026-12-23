// collection.js — 一级集合页：封面 + 配置文案 + 二级列表

const $ = (id) => document.getElementById(id);
const main = $('main');

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function collectionId() {
  if (window.COLLECTION_ID) return window.COLLECTION_ID;
  const parts = window.location.pathname.split('/').filter(Boolean);
  if ((parts[0] === 'c' || parts[0] === 'collections') && parts[1]) return decodeURIComponent(parts[1]);
  return '';
}

function bookHref(slug) {
  return `/book/${encodeURIComponent(slug)}/index.html`;
}

function collectionHref(id) {
  return `/c/${encodeURIComponent(id)}/index.html`;
}

function countsLine(book) {
  const c = book.counts || {};
  const bits = [];
  if (c.units) bits.push(`${c.units} 单元`);
  if (c.glossary) bits.push(`${c.glossary} 术语`);
  if (c.methods) bits.push(`${c.methods} 方法`);
  return bits.join(' · ');
}

function renderNotFound(id) {
  main.innerHTML = `
    <div class="collection-empty">
      <p class="collection-empty-kicker">未找到系列</p>
      <h1>这个系列不存在</h1>
      <p class="collection-empty-text">${id ? `没有找到 id 为「${escapeHtml(id)}」的系列，可能已被重命名或删除。` : '缺少系列标识。'}</p>
      <a class="btn-primary" href="/">返回书架</a>
    </div>
  `;
}

function render(manifest, collection) {
  const bySlug = new Map((manifest.books || []).map((b) => [b.slug, b]));
  const books = (collection.books || []).map((slug) => bySlug.get(slug)).filter(Boolean);

  document.title = `${collection.title} · 知识库`;

  const cards = books.map((b) => `
    <a class="collection-book" href="${bookHref(b.slug)}">
      <img class="collection-book-cover" src="${escapeHtml(b.cover)}" alt="${escapeHtml(b.title)}" loading="lazy">
      <div class="collection-book-body">
        ${b.eyebrow ? `<p class="collection-book-eyebrow">${escapeHtml(b.eyebrow)}</p>` : ''}
        <h2 class="collection-book-title">${escapeHtml(b.title)}</h2>
        ${b.lede ? `<p class="collection-book-lede">${escapeHtml(b.lede)}</p>` : ''}
        <div class="collection-book-meta">
          <span>${escapeHtml(countsLine(b))}</span>
          <span class="collection-book-enter">进入 →</span>
        </div>
      </div>
    </a>
  `).join('');

  const tags = (collection.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');

  main.innerHTML = `
    <nav class="crumbs" aria-label="面包屑">
      <a href="/">首页</a>
      <span class="sep">/</span>
      <span class="current" aria-current="page">${escapeHtml(collection.title)}</span>
    </nav>

    <section class="collection-hero">
      <div class="collection-hero-cover">
        <img src="${escapeHtml(collection.cover)}" alt="${escapeHtml(collection.title)}" width="300" height="400">
      </div>
      <div class="collection-hero-info">
        <h1 class="collection-title">${escapeHtml(collection.title)}</h1>
        ${collection.lede || collection.subtitle ? `<p class="collection-lede">${escapeHtml(collection.lede || collection.subtitle)}</p>` : ''}
        ${collection.thesis ? `<blockquote class="collection-thesis">${escapeHtml(collection.thesis)}</blockquote>` : ''}
        <div class="collection-facts">
          ${tags ? `<div class="collection-tags">${tags}</div>` : ''}
        </div>
        <div class="collection-actions">
          <a class="btn-primary" href="${books[0] ? bookHref(books[0].slug) : '/'}">开始阅读</a>
          <a class="btn-ghost" href="/methods/?c=${encodeURIComponent(collection.id)}">看方法库</a>
          <a class="btn-ghost" href="/glossary/?c=${encodeURIComponent(collection.id)}">看术语库</a>
        </div>
      </div>
    </section>

    <section class="collection-list">
      <div class="collection-list-head">
        <h2>本系列内容</h2>
        <span class="collection-list-count">${books.length} 门</span>
      </div>
      <div class="collection-grid">${cards || '<p class="collection-empty-text">这个系列还没有内容。</p>'}</div>
    </section>

    <p class="collection-back"><a href="/">← 返回书架</a></p>
  `;
}

async function boot() {
  const id = collectionId();
  try {
    const res = await fetch('/data/manifest.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`manifest ${res.status}`);
    const manifest = await res.json();
    const collection = (manifest.collections || []).find((c) => c.id === id);
    if (!collection) return renderNotFound(id);
    render(manifest, collection);
  } catch (err) {
    main.innerHTML = `
      <div class="collection-empty">
        <p class="collection-empty-kicker">加载失败</p>
        <h1>暂时打不开这个系列</h1>
        <p class="collection-empty-text">${escapeHtml(err.message || err)}</p>
        <a class="btn-primary" href="/">返回书架</a>
      </div>
    `;
  }
}

boot();
