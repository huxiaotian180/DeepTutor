// summary.js — 书内「系统总结」页
// 直接渲染 /books/:slug/systematic-summary.md，并按标题生成页内目录
// 数据来源：window.BOOK_SLUG（构建注入）+ manifest.json（书名）

import { marked } from '../vendor/marked.esm.js';

const $ = (id) => document.getElementById(id);
const els = {
  back: $('back-book'),
  bookTitle: $('side-book-title'),
  toc: $('summary-toc'),
  body: $('summary-body'),
};

const NAV_OFFSET = 84; // 顶部导航 + 余量（窄屏目录条吸顶时另算）
let lastActive = '';

// 窄屏目录条吸顶在导航下方：命中线要把这条的高度也算进去
function navOffset() {
  const nav = document.querySelector('.topnav');
  const base = (nav ? nav.offsetHeight : 56) + 12;
  if (!window.matchMedia('(max-width: 880px)').matches) return Math.max(NAV_OFFSET, base);
  const side = document.getElementById('summary-side');
  return base + (side ? side.offsetHeight : 0);
}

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

// ---------- 章节折叠 ----------

let accSeq = 0;

// 把 heading 到下一个同级标题之间的内容收进一个 section，
// 返回的 section 便于再包成可收起的块
function groupSection(heading, stopTags) {
  const sec = document.createElement('section');
  sec.className = 'acc';
  heading.parentNode.insertBefore(sec, heading);
  sec.appendChild(heading);
  while (sec.nextSibling && !(sec.nextSibling.nodeType === 1 && stopTags.includes(sec.nextSibling.tagName))) {
    sec.appendChild(sec.nextSibling);
  }
  return sec;
}

function setOpen(sec, open) {
  sec.classList.toggle('is-collapsed', !open);
  const btn = sec.querySelector(':scope > h2 > .acc-trigger, :scope > h3 > .acc-trigger');
  if (btn) btn.setAttribute('aria-expanded', String(open));
  const body = sec.querySelector(':scope > .acc-body');
  if (body) {
    body.inert = !open;
    body.setAttribute('aria-hidden', String(!open));
  }
}

// 点目录或深链进入被收起的章节时，把外层逐级打开
function openAncestors(el) {
  let sec = el.closest('.acc');
  while (sec) {
    if (sec.classList.contains('is-collapsed')) setOpen(sec, true);
    sec = sec.parentElement ? sec.parentElement.closest('.acc') : null;
  }
}

function wireAccordion(sec) {
  const heading = sec.firstElementChild;
  if (!heading || !/^H[23]$/.test(heading.tagName)) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'acc-trigger';
  btn.setAttribute('aria-expanded', 'true');

  const label = document.createElement('span');
  label.className = 'acc-label';
  label.innerHTML = heading.innerHTML;

  const chev = document.createElement('span');
  chev.className = 'acc-chevron';
  chev.setAttribute('aria-hidden', 'true');
  chev.innerHTML = '<svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  btn.append(label, chev);
  heading.replaceChildren(btn);

  const body = document.createElement('div');
  body.className = 'acc-body';
  body.id = `acc-${++accSeq}`;
  btn.setAttribute('aria-controls', body.id);

  const inner = document.createElement('div');
  inner.className = 'acc-inner';
  while (heading.nextSibling) inner.appendChild(heading.nextSibling);
  body.appendChild(inner);
  sec.appendChild(body);

  btn.addEventListener('click', () => setOpen(sec, sec.classList.contains('is-collapsed')));
}

function buildAccordions() {
  const h2s = [...els.body.querySelectorAll('h2')];
  if (!h2s.length) return;

  const sections = h2s.map(h => groupSection(h, ['H2']));
  for (const sec of sections) {
    for (const h3 of [...sec.querySelectorAll(':scope > h3')]) {
      groupSection(h3, ['H2', 'H3']);
    }
  }
  for (const sec of els.body.querySelectorAll('.acc')) wireAccordion(sec);
  // 默认全部收起：先看章节骨架，按需展开
  for (const sec of els.body.querySelectorAll('.acc')) setOpen(sec, false);
}

// 右下角常驻的「全部收起 / 全部展开」：不随正文滚走
function buildDocTools() {
  const h1 = els.body.querySelector('h1');
  if (h1) {
    const head = document.createElement('div');
    head.className = 'doc-head';
    els.body.insertBefore(head, h1);
    head.appendChild(h1);
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'acc-all';

  const sections = () => [...els.body.querySelectorAll('.acc')];
  const allCollapsed = () => {
    const secs = sections();
    return secs.length > 0 && secs.every(s => s.classList.contains('is-collapsed'));
  };
  const sync = () => {
    const isAll = allCollapsed();
    btn.textContent = isAll ? '全部展开' : '全部收起';
    btn.setAttribute('aria-label', isAll ? '展开全部章节' : '收起全部章节');
  };

  btn.addEventListener('click', () => {
    const expand = allCollapsed();
    for (const sec of sections()) setOpen(sec, expand);
    sync();
  });

  // 单节手动收起/展开后，按钮文案跟着状态走
  els.body.addEventListener('click', (e) => {
    if (e.target.closest('.acc-trigger')) sync();
  });

  // 「全部收起 / 展开」：固定悬浮在右下角
  const tools = document.createElement('div');
  tools.className = 'doc-tools';
  tools.appendChild(btn);
  document.body.appendChild(tools);

  sync();
}

async function load() {
  const slug = getSlug();
  if (!slug) {
    els.body.innerHTML = `<div class="error-box">未指定书 slug</div>`;
    return;
  }

  els.back.href = `/book/${slug}/`;

  try {
    // 书名用于侧栏与页面标题；加载失败不影响正文渲染
    try {
      const res = await fetch('/data/manifest.json', { cache: 'no-store' });
      if (res.ok) {
        const manifest = await res.json();
        const book = (manifest.books || []).find(b => b.slug === slug);
        if (book) {
          els.bookTitle.textContent = book.title;
          els.back.setAttribute('aria-label', `返回《${book.title}》`);
          document.title = `${book.title} · 系统总结`;
          const collection = (manifest.collections || []).find(c => c.id === book.collectionId);
          // 原文入口：只有构建期识别到 full_text.txt 才出现，避免死链
          const fulltextLink = book.hasFullText
            ? `<span class="sep">/</span><a href="/book/${slug}/fulltext/">原文阅读</a>`
            : '';
          const sideCross = document.getElementById('side-cross');
          if (sideCross && book.hasFullText) {
            sideCross.innerHTML = `<a href="/book/${slug}/fulltext/">原文阅读</a>`;
          }
          const crumb = document.getElementById('summary-crumb');
          if (crumb) {
            crumb.innerHTML = `
              <nav class="crumbs" aria-label="面包屑">
                <a href="/">首页</a>
                <span class="sep">/</span>
                ${collection ? `<a href="/c/${encodeURIComponent(collection.id)}/index.html">${escapeHtml(collection.title)}</a><span class="sep">/</span>` : ''}
                <a href="/book/${slug}/">${escapeHtml(book.title)}</a>
                <span class="sep">/</span>
                <span class="current">系统总结</span>
                ${fulltextLink}
              </nav>`;
          }
        }
      }
    } catch {}

    const res = await fetch(`/books/${slug}/systematic-summary.md`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // 文首的「来源：…｜忠实还原：…」说明块是给整理者看的，页面不展示
    const md = (await res.text()).replace(/^((?:#[^\n]*\n+)?)(?:>[^\n]*\n+)+/, '$1');

    els.body.innerHTML = marked.parse(md, { gfm: true });
    buildAccordions();
    buildDocTools();
    buildToc();
    scrollToHash();
  } catch (err) {
    els.body.innerHTML = `
      <div class="error-box">
        系统总结加载失败：${escapeHtml(err.message)}<br><br>
        <a href="/book/${slug}/" class="btn-ghost">← 返回书页</a>
      </div>`;
  }
}

// 标题锚点 + 页内目录：h2 为一级、h3 为二级，h1 是文章标题不进目录
function buildToc() {
  const heads = [...els.body.querySelectorAll('h2, h3')];
  if (!heads.length) return;

  const items = heads.map((h, i) => {
    const id = `sec-${i + 1}`;
    h.id = id;
    return { id, level: h.tagName === 'H2' ? 2 : 3, text: h.textContent.trim() };
  });

  els.toc.innerHTML = `
    <div class="rail-title">本页</div>
    ${items.map(it => `
      <a class="toc-link toc-h${it.level}" href="#${it.id}" data-toc="${it.id}">${escapeHtml(it.text)}</a>
    `).join('')}`;

  // 滚动高亮：取最后一个已越过导航线的标题
  let ticking = false;
  const update = () => {
    ticking = false;
    const line = navOffset();
    // 窄屏目录只到 h2，别再让高亮落到隐藏的 h3 项上
    const compact = window.matchMedia('(max-width: 880px)').matches;
    let current = '';
    for (const h of heads) {
      if (compact && h.tagName === 'H3') continue;
      const body = h.closest('.acc-body');
      if (body && body.parentElement.classList.contains('is-collapsed')) continue;
      if (h.getBoundingClientRect().top <= line + 8) current = h.id;
      else break;
    }
    for (const a of els.toc.querySelectorAll('.toc-link')) {
      const on = a.dataset.toc === current;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    }
    // 窄屏目录条是横向滚动的，高亮项移出视口时把它带回来
    if (current && current !== lastActive && window.matchMedia('(max-width: 880px)').matches) {
      const activeLink = els.toc.querySelector(`.toc-link[data-toc="${current}"]`);
      if (activeLink) activeLink.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    lastActive = current;
  };
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  }, { passive: true });
  update();

  // 目录跳转先展开被收起的章节，再定位；避免先跳到折叠后的位置
  els.toc.addEventListener('click', (e) => {
    const a = e.target.closest('.toc-link');
    if (!a) return;
    const target = document.getElementById(a.dataset.toc);
    if (!target) return;
    e.preventDefault();
    openAncestors(target);
    target.scrollIntoView();
    history.replaceState(null, '', `#${a.dataset.toc}`);
  });
}

function scrollToHash() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return;
  let target = null;
  try { target = document.getElementById(decodeURIComponent(raw)); } catch {}
  if (target) {
    openAncestors(target);
    target.scrollIntoView();
  }
}

load();
