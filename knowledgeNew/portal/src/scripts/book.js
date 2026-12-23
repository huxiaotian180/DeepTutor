// book.js — 门面页逻辑
// 从 window.BOOK_SLUG（构建时注入）或 URL 路径解析 slug
// 读 manifest + page.json + graph.json，渲染门面页

import { marked } from '../vendor/marked.esm.js';
import { openEvidence } from './evidence-drawer.js';
import { bookSummary } from './progress-store.js';

const mainEl = document.getElementById('main');

function getSlug() {
  if (window.BOOK_SLUG) return window.BOOK_SLUG;
  // 回退：从 URL 路径解析 /book/:slug/
  const parts = window.location.pathname.split('/').filter(Boolean);
  if (parts[0] === 'book' && parts[1]) return parts[1];
  return null;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) return '';
  return res.text();
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 框架的 oneLine 常以「表述：」开头，是原文摘录而非结论；展示时去掉这个引导词
function oneLineText(s) {
  return String(s ?? '').replace(/^表述[:：]\s*/, '');
}

async function load() {
  const slug = getSlug();
  if (!slug) {
    mainEl.innerHTML = `<div class="error-box">未指定书 slug</div>`;
    return;
  }

  try {
    const manifest = await fetchJson('/data/manifest.json');
    const book = (manifest.books || []).find(b => b.slug === slug);
    if (!book) {
      mainEl.innerHTML = `
        <div class="error-box">
          未找到这本书：<code>${escapeHtml(slug)}</code><br><br>
          <a href="/" class="btn-ghost">← 返回书架</a>
        </div>`;
      return;
    }

    document.title = `${book.title} · 知识库`;

    // 并行加载 page.json 与 graph.json
    const [pageJson, graph, unitsData] = await Promise.all([
      fetchJson(book.paths.pageJson).catch(() => ({})),
      fetchJson('/data/graph.json').catch(() => ({ nodes: [], edges: [] })),
      // 目录的「约 N 分钟」要用单元字节数，76KB，与首屏数据并行取
      fetchJson('/data/units.json').catch(() => null),
    ]);

    render(book, pageJson, graph, unitsData, manifest);
  } catch (err) {
    mainEl.innerHTML = `<div class="error-box">加载失败：${escapeHtml(err.message)}</div>`;
  }
}

function render(book, pageJson, graph, unitsData = null, manifest = {}) {
  // 一级集合：面包屑与跨书边都按它收敛；未归属时退回书架
  const collection = (manifest.collections || []).find((c) => c.id === book.collectionId) || null;
  const collectionHref = collection ? `/c/${encodeURIComponent(collection.id)}/index.html` : '';
  const collectionScope = collection ? new Set(collection.books || []) : null;
  // 门面页卡片 → 原文入口：只传条目 id，页码由证据层反查（解析失败就不建链）
  // 本书没有证据层（manifest.hasEvidence=false）时不渲染入口，避免点了只看到「原文不可用」
  const canEvidence = book.hasEvidence === true;
  const srcBtn = (kind, id, label) => (canEvidence
    ? `<div class="item-src"><button class="ev-trigger" type="button" data-ev-kind="${kind}" data-ev-id="${escapeHtml(id)}" data-ev-label="${escapeHtml(String(label || '').slice(0, 40))}">看原文</button></div>`
    : '');
  // 术语不再上门面页：只有「词 + 定义」，缺少语境入口，查词交给搜索页
  const frameworks = pageJson.frameworks || [];
  const contentUnits = pageJson.contentUnits || [];
  // 框架按「首次出现的讲」折叠：平铺 60 张卡扫不动，讲次结构才是书的骨架
  const unitById = new Map(contentUnits.map(u => [u.id, u]));
  // 框架按「首次出现的讲」归到目录行：目录与框架本是同一套章节结构，
  // 不再在页尾单列一个重复章节标题的「核心框架」区块
  const fwByUnit = new Map();
  const orphanFw = [];
  for (const f of frameworks) {
    const key = f.firstUnitId && unitById.has(f.firstUnitId) ? f.firstUnitId : '';
    if (!key) { orphanFw.push(f); continue; }
    if (!fwByUnit.has(key)) fwByUnit.set(key, []);
    fwByUnit.get(key).push(f);
  }
  const fwGroups = new Map();
  for (const u of contentUnits) {
    const items = fwByUnit.get(u.id);
    if (items && items.length) {
      fwGroups.set(u.id, { unitId: u.id, title: u.title || u.label || u.id, items });
    }
  }
  if (orphanFw.length) fwGroups.set('', { unitId: '', title: '其他框架', items: orphanFw });
  // 兼容旧构建产物：无 hasUnits 字段时回退到 hasLearnkb
  const hasUnits = book.hasUnits !== undefined ? book.hasUnits : !!book.hasLearnkb;
  const readBase = `/book/${book.slug}/read/`;
  // 目录的已读标记与「继续」入口都来自本地进度；没有正文的书不参与
  const tocProgress = hasUnits ? bookSummary(book.slug, contentUnits.map((u) => u.id)) : null;
  const doneSet = new Set(tocProgress ? tocProgress.doneIds : []);
  const resumeIndex = tocProgress ? contentUnits.findIndex((u) => u.id === tocProgress.lastId) : -1;

  // 跨书连接：从 graph.edges 提取命中本书的 cross-book 边
  const crossEdges = (graph.edges || []).filter(e => {
    if (!e.type || !e.type.startsWith('cross-book')) return false;
    if (!e.from.startsWith(book.slug + '::') && !e.to.startsWith(book.slug + '::')) return false;
    if (!collectionScope) return true;
    // 跨书连接只展示同一一级内的边，避免系列之间互相串味
    const other = e.from.startsWith(book.slug + '::') ? e.to : e.from;
    return collectionScope.has(other.split('::')[0]);
  });
  const crossByOtherBook = new Map();
  for (const e of crossEdges) {
    const otherSide = e.from.startsWith(book.slug + '::') ? e.to : e.from;
    const otherSlug = otherSide.split('::')[0];
    const otherLabel = otherSide.split('::').slice(1).join('::');
    if (!crossByOtherBook.has(otherSlug)) crossByOtherBook.set(otherSlug, []);
    crossByOtherBook.get(otherSlug).push({ label: otherLabel, edge: e });
  }
  const otherBookTitles = new Map();
  for (const n of (graph.nodes || [])) {
    if (n.book && n.bookTitle) otherBookTitles.set(n.book, n.bookTitle);
  }

  // 入口收敛：门户内能读正文的书，主按钮直接进阅读页；否则回退到原生应用
  const summaryHref = book.hasSystematicSummary ? `/book/${book.slug}/summary/` : '';
  const primaryHref = summaryHref || (hasUnits ? readBase : book.paths.html);
  const primaryLabel = summaryHref ? '系统总结' : (hasUnits ? '开始阅读' : '打开完整阅读');
  const primaryAttrs = summaryHref || hasUnits ? '' : ' target="_blank" rel="noopener"';
  // 原文阅读与主按钮同级：只在书目录里有 full_text.txt（构建期 hasFullText）时出现
  const fulltextHref = book.hasFullText ? `/book/${book.slug}/fulltext/` : '';

  const crumbs = `
    <nav class="crumbs" aria-label="面包屑">
      <a href="/">首页</a>
      <span class="sep">/</span>
      ${collection ? `<a href="${collectionHref}">${escapeHtml(collection.title)}</a><span class="sep">/</span>` : ''}
      <span class="current" aria-current="page">${escapeHtml(book.title)}</span>
    </nav>`;

  // 页内导航与下面各 section 的渲染条件与排列顺序一一对应，避免点了跳空
  const railItems = [
    contentUnits.length ? ['toc', '目录', contentUnits.length] : null,
    crossByOtherBook.size ? ['cross-book', '跨书连接', crossEdges.length] : null,
    ['methodology', '核心模型', 0],
  ].filter(Boolean);
  const railHtml = railItems.length > 1 ? `
      <aside class="book-rail" aria-label="页内导航">
        <div class="rail-title">本页</div>
        ${railItems.map(([id, label, n]) => `<a class="rail-link" href="#${id}" data-rail="${id}">${label}${n ? `<span class="n">${n}</span>` : ''}</a>`).join('')}
      </aside>` : '';

  mainEl.innerHTML = `
    ${crumbs}
    <section class="book-hero">
      <div class="cover-wrap">
        <img src="${book.cover}" alt="${escapeHtml(book.title)} 封面">
      </div>
      <div class="hero-info">
        <h1>${escapeHtml(book.title)}</h1>
        ${book.lede ? `<p class="lede">${escapeHtml(book.lede)}</p>` : ''}
        ${book.thesis ? `<p class="thesis">${escapeHtml(book.thesis)}</p>` : ''}
        <div class="hero-cta">
          <a class="btn-primary" href="${primaryHref}"${primaryAttrs}>${primaryLabel}</a>
          ${fulltextHref ? `<a class="btn-ghost" href="${fulltextHref}">原文阅读</a>` : ''}
        </div>
        <div class="tags" style="margin-top:16px; display:flex; gap:6px; flex-wrap:wrap;">
          ${(book.tags || []).map(t => `<span class="tag" style="font-size:12px; padding:3px 10px; border-radius:999px; background:var(--accent-soft); color:var(--accent);">${escapeHtml(t)}</span>`).join('')}
        </div>
      </div>
    </section>

    <div class="book-body">
    <div class="book-content">

    ${contentUnits.length > 0 ? `
    <section class="section" id="toc">
      <h2 class="section-title">目录 <span class="count">${contentUnits.length} 个单元${tocProgress && tocProgress.done ? ` · 已读 ${tocProgress.done}` : ''}</span></h2>
      ${hasUnits ? `
      <div class="toc-actions">
        <a class="btn-primary" href="${readBase}">从头开始阅读</a>
        ${resumeIndex >= 0 ? `<a class="btn-ghost toc-resume" href="${readBase}#${tocProgress.lastId}">继续 第 ${String(resumeIndex + 1).padStart(2, '0')} 讲</a>` : ''}
        <span class="toc-hint">在门户内直接读单元正文，不必打开 4MB 原生应用</span>
      </div>` : `
      <div class="toc-notice">该学习包为精简版，未包含单元正文；章节链接将打开原生 HTML。</div>`}
      <div class="toc-list">
        ${contentUnits.map((u, i) => {
          const link = hasUnits
            ? `href="${readBase}#${u.id}"`
            : `href="${book.paths.html}" target="_blank" rel="noopener"`;
          const fwCount = (fwByUnit.get(u.id) || []).length;
          return `
          <div class="toc-row" id="unit-${u.id}">
            <a class="toc-item${doneSet.has(u.id) ? ' is-done' : ''}" ${link}>
              <span class="num">${String(i + 1).padStart(2, '0')}</span>
              <span class="toc-title">${escapeHtml(u.title || u.label || u.id)}</span>
              ${doneSet.has(u.id) ? '<span class="toc-done">已读</span>' : ''}
              <span class="toc-meta" data-unit="${u.id}"></span>
            </a>
            ${fwCount ? `<button class="toc-fw" type="button" data-fw-unit="${u.id}" aria-haspopup="dialog" aria-label="查看${escapeHtml(u.title || u.id)}的 ${fwCount} 个框架">框架 ${fwCount}</button>` : ''}
          </div>`;
        }).join('')}
        ${orphanFw.length ? `
          <div class="toc-row">
            <span class="toc-item toc-item-static"><span class="toc-title">其他框架</span></span>
            <button class="toc-fw" type="button" data-fw-unit="" aria-haspopup="dialog" aria-label="查看其他框架">框架 ${orphanFw.length}</button>
          </div>` : ''}
      </div>
    </section>` : ''}

    ${crossByOtherBook.size > 0 ? `
    <section class="section" id="cross-book">
      <h2 class="section-title">与其他书的连接 <span class="count">${crossEdges.length} 条跨书边</span></h2>
      <div style="display:flex; flex-direction:column; gap:12px;">
        ${[...crossByOtherBook.entries()].map(([otherSlug, items]) => {
          // 同一概念跨多个单元会成多条边，展示层合并成「洞察力 ×3」，不再重复列三遍
          const counts = new Map();
          for (const it of items) counts.set(it.label, (counts.get(it.label) || 0) + 1);
          return `
          <div style="padding:16px; background:var(--surface); border:1px solid var(--line); border-radius:var(--r-md);">
            <div style="font-weight:600; margin-bottom:8px;">
              与《${escapeHtml(otherBookTitles.get(otherSlug) || otherSlug)}》共享 ${counts.size} 个概念
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              ${[...counts.entries()].map(([label, n]) => `<a href="/book/${otherSlug}/" style="font-size:13px; padding:3px 10px; border-radius:999px; background:var(--accent-soft); color:var(--accent);">${escapeHtml(label)}${n > 1 ? ` ×${n}` : ''}</a>`).join('')}
            </div>
          </div>`;
        }).join('')}
      </div>
    </section>` : ''}

    <section class="section" id="methodology" hidden>
      <h2 class="section-title">核心模型 <span class="count" id="methodology-count"></span></h2>
      <div class="md-body" id="methodology-body">
        <div class="loading">加载中…</div>
      </div>
    </section>

    ${frameworks.length > 0 ? `
    <dialog class="fw-dialog" id="fw-dialog" aria-labelledby="fw-dialog-title">
      <div class="fw-dialog-head">
        <div class="fw-dialog-heading">
          <div class="fw-dialog-kicker">本讲框架</div>
          <h3 class="fw-dialog-title" id="fw-dialog-title"></h3>
        </div>
        <button class="fw-dialog-close" type="button" data-fw-close aria-label="关闭">×</button>
      </div>
      <div class="fw-dialog-body" id="fw-dialog-body"></div>
      <div class="fw-dialog-foot">
        <a class="btn-primary" id="fw-dialog-read" href="#">去读这一讲 →</a>
      </div>
    </dialog>` : ''}

    <section class="section" style="margin-top:48px; padding-top:24px; border-top:1px solid var(--line); text-align:center;">
      <a href="${collectionHref || '/'}" class="btn-ghost">← ${collection ? `返回${escapeHtml(collection.title)}` : '返回书架'}</a>
    </section>
    </div>
    ${railHtml}
    </div>
  `;

  // 异步加载 methodology.md
  loadMethodology(book);
  // 目录时长与页内导航都是渲染完才有得算
  fillTocMeta(unitsData, book.slug);
  initRail();
  initFrameworkDialog(fwGroups, readBase, srcBtn);

  // 搜索结果/外部链接可能带 hash：等 DOM 就位后再定位
  applyHash();

  // 出处入口：条目都在 DOM 里，用事件委派统一处理
  mainEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ev-kind]');
    if (!btn) return;
    // 弹框在 top layer，证据抽屉会被挡住：先关弹框再打开原文
    const dlg = btn.closest('dialog');
    if (dlg && dlg.open) dlg.close();
    openEvidence({
      slug: book.slug,
      anchor: { kind: btn.dataset.evKind, id: btn.dataset.evId },
      title: book.title,
      subtitle: btn.dataset.evLabel || '',
      trigger: btn,
    });
  });
}

// ---------- 目录行框架弹框 ----------
// 目录的每一行就是一章，框架按章归位后用弹框查看，避免页尾再重复一遍章节标题。
let fwHashResolver = null; // 供 applyHash 打开 #frameworks / #framework-<id>

function initFrameworkDialog(groups, readBase, srcBtn) {
  const dlg = document.getElementById('fw-dialog');
  if (!dlg || typeof dlg.showModal !== 'function') return;
  const titleEl = document.getElementById('fw-dialog-title');
  const bodyEl = document.getElementById('fw-dialog-body');
  const readEl = document.getElementById('fw-dialog-read');
  let returnFocus = null;

  const openGroup = (key, focusId = '') => {
    const g = groups.get(key);
    if (!g) return false;
    titleEl.textContent = g.title;
    bodyEl.innerHTML = g.items.map(f => `
      <div class="framework-item" id="framework-${escapeHtml(f.id)}">
        <div class="name">${escapeHtml(f.name || f.id)}</div>
        <div class="one-line">${escapeHtml(oneLineText(f.oneLine))}</div>
        ${srcBtn('framework', f.id, f.name)}
      </div>`).join('');
    readEl.href = g.unitId ? `${readBase}#${g.unitId}` : readBase;
    readEl.hidden = !g.unitId;
    if (!dlg.open) dlg.showModal();
    // 弹窗打开期间锁住页面滚动，滚轮与触摸只作用于弹窗内容
    document.documentElement.classList.add('fw-lock');
    bodyEl.scrollTop = 0;
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        el.classList.add('hash-hit');
        setTimeout(() => el.classList.remove('hash-hit'), 2400);
      }
    }
    return true;
  };

  fwHashResolver = (id) => {
    if (id === 'frameworks') {
      const first = [...groups.keys()].find(k => k) || [...groups.keys()][0];
      return first !== undefined ? openGroup(first) : false;
    }
    if (!id.startsWith('framework-')) return false;
    const fwId = id.slice('framework-'.length);
    for (const [key, g] of groups) {
      if (g.items.some(f => String(f.id) === fwId)) return openGroup(key, id);
    }
    return false;
  };

  mainEl.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-fw-unit]');
    if (trigger) {
      e.preventDefault();
      returnFocus = trigger;
      openGroup(trigger.dataset.fwUnit);
      return;
    }
    if (e.target.closest('[data-fw-close]')) {
      dlg.close();
      return;
    }
    // 点遮罩关闭：内层有独立容器承接点击，只有落在 dialog 本身才算遮罩
    if (e.target === dlg) dlg.close();
  });

  dlg.addEventListener('close', () => {
    document.documentElement.classList.remove('fw-lock');
    if (returnFocus && document.contains(returnFocus)) returnFocus.focus();
    returnFocus = null;
  });
}

// 目录时长：按 1700 B/min 的口径估算
function fillTocMeta(unitsData, slug) {
  const list = document.querySelector('.toc-list');
  const units = ((unitsData && unitsData.byBook) || {})[slug]?.units || [];
  if (!list || units.length === 0) return;
  const byId = new Map(units.map(u => [u.id, u]));
  list.querySelectorAll('.toc-meta').forEach((el) => {
    const u = byId.get(el.dataset.unit);
    if (!u) return;
    el.textContent = `${Math.max(2, Math.round((u.bytes || 0) / 1000))} 分钟`;
  });
  list.setAttribute('data-meta-ready', '');
}

// 页内导航：滚动时高亮当前所在区块（40 屏的长页里这是唯一的位置感来源）
function initRail() {
  const links = [...document.querySelectorAll('.book-rail [data-rail]')];
  if (links.length === 0) return;
  const targets = links.map(l => document.getElementById(l.dataset.rail)).filter(Boolean);
  if (targets.length === 0) return;

  const setActive = () => {
    let current = targets[0];
    for (const t of targets) {
      if (t.getBoundingClientRect().top <= 120) current = t;
    }
    // 滚到底时末区块可能还没过判定线，直接兜底高亮最后一项
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      current = targets[targets.length - 1];
    }
    for (const l of links) {
      l.setAttribute('aria-current', l.dataset.rail === current.id ? 'true' : 'false');
    }
  };

  setActive();
  let raf = 0;
  window.addEventListener('scroll', () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; setActive(); });
  }, { passive: true });
}

// 渲染完成后按 hash 定位。门面页是异步渲染，浏览器原生锚点滚动不会生效，
// 必须在内容插入 DOM 之后手动滚动。
function applyHash(attempt = 0) {
  const raw = window.location.hash || '';
  if (!raw) return;
  let id = raw.replace(/^#/, '');
  try { id = decodeURIComponent(id); } catch {}
  if (!id) return;

  // 框架已被移进弹框：深链先打开对应章节的弹框，再按 id 定位
  if (fwHashResolver && (id === 'frameworks' || id.startsWith('framework-'))) {
    if (fwHashResolver(id)) return;
  }

  const el = document.getElementById(id);
  if (!el) {
    if (attempt < 2) setTimeout(() => applyHash(attempt + 1), 150);
    return;
  }
  // 深链可能落在收起的讲次里：先展开，再按真实位置滚动
  const group = el.closest('details');
  if (group && !group.open) group.open = true;

  // 用 scroll-margin-top 让开粘性顶栏：桌面 56px、窄屏 104px 都不用手写偏移
  el.scrollIntoView({ block: 'start', behavior: 'auto' });
  el.classList.add('hash-hit');
  setTimeout(() => el.classList.remove('hash-hit'), 2400);
}

window.addEventListener('hashchange', () => applyHash());

// ---------- 方法论：把 markdown 段落重排成「编号脊线 + 章节卡」 ----------
// 原文写法固定：问题 / 目标 / 每章（输入 · 行动 · 产出 · 检查 · 出处 · 下一节）。
// 这里只做结构化重排，不改文字；不认识的段落原样留在卡里，避免新写法被吞掉。
const MTH_FIELDS = {
  '输入': { label: '输入' },
  '行动 / 关系含义': { label: '行动 · 含义' },
  '行动': { label: '行动' },
  '产出': { label: '产出', output: true },
  '检查': { label: '检查' },
};

function mthSplitLabel(text) {
  const raw = String(text || '').trim();
  const i = raw.indexOf('：');
  if (i < 0) return null;
  return { label: raw.slice(0, i).trim(), value: raw.slice(i + 1).trim() };
}

function mthIsBlankValue(value) {
  return !value || /^[—–-]+$/.test(value);
}

// 书目已经写在页面标题里，卡头只留章节号
function mthSourceText(value) {
  const cut = value.lastIndexOf('》');
  return (cut >= 0 ? value.slice(cut + 1) : value).trim() || value;
}

function enhanceMethodology(root) {
  const kids = [...root.children];
  const firstH2 = kids.findIndex((node) => node.tagName === 'H2');
  if (firstH2 < 0) return; // 没有章节结构：保持原样

  const wrap = document.createElement('div');
  wrap.className = 'mth';

  const h1 = kids.slice(0, firstH2).find((node) => node.tagName === 'H1');
  if (h1) {
    h1.classList.add('mth-bookline');
    wrap.append(h1);
  }

  // 书级：问题 → 目标
  const pair = document.createElement('div');
  pair.className = 'mth-pair';
  const pairItem = (node, label, cls) => {
    const item = document.createElement('div');
    item.className = `mth-pair-item ${cls}`;
    const tag = document.createElement('span');
    tag.className = 'mth-pair-label';
    tag.textContent = label;
    const p = document.createElement('p');
    p.textContent = node.textContent.replace(/^[^：]+：/, '').trim();
    item.append(tag, p);
    return item;
  };
  const intro = kids.slice(0, firstH2);
  const problemNode = intro.find((n) => (n.textContent || '').trim().startsWith('问题：'));
  const goalNode = intro.find((n) => (n.textContent || '').trim().startsWith('目标：'));
  if (problemNode) pair.append(pairItem(problemNode, '问题', 'is-problem'));
  if (problemNode && goalNode) {
    pair.classList.add('has-arrow');
    const arrow = document.createElement('span');
    arrow.className = 'mth-pair-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';
    pair.append(arrow);
  }
  if (goalNode) pair.append(pairItem(goalNode, '目标', 'is-goal'));
  if (pair.children.length) wrap.append(pair);

  // 章节卡
  const list = document.createElement('ol');
  list.className = 'mth-steps';
  let current = null;
  let chapterNo = 0;

  const startChapter = (h2) => {
    chapterNo += 1;
    const li = document.createElement('li');
    li.className = 'mth-step';
    const num = document.createElement('span');
    num.className = 'mth-step-num';
    num.textContent = String(chapterNo).padStart(2, '0');
    const card = document.createElement('article');
    card.className = 'mth-card';
    const head = document.createElement('header');
    head.className = 'mth-card-head';
    const h3 = document.createElement('h3');
    h3.textContent = h2.textContent;
    head.append(h3);
    const fields = document.createElement('dl');
    fields.className = 'mth-fields';
    card.append(head, fields);
    li.append(num, card);
    list.append(li);
    current = { card, head, fields };
  };

  for (const node of kids.slice(firstH2)) {
    if (node.tagName === 'H2') { startChapter(node); continue; }
    if (node.tagName !== 'P') { current.card.append(node); continue; }

    const raw = (node.textContent || '').trim();
    if (!raw) continue;

    // 章与章之间的交接说明
    if (raw.startsWith('→')) {
      const next = document.createElement('p');
      next.className = 'mth-next';
      next.textContent = raw;
      current.card.append(next);
      continue;
    }

    const split = mthSplitLabel(raw);
    if (split && split.label === '出处') {
      const chip = document.createElement('span');
      chip.className = 'mth-source';
      chip.textContent = mthSourceText(split.value);
      chip.title = split.value;
      current.head.append(chip);
      continue;
    }

    const field = split && MTH_FIELDS[split.label];
    if (field) {
      if (mthIsBlankValue(split.value)) continue; // 「检查：—」这类空值不上屏
      const row = document.createElement('div');
      row.className = `mth-field${field.output ? ' is-output' : ''}`;
      const dt = document.createElement('dt');
      dt.textContent = field.label;
      const dd = document.createElement('dd');
      dd.textContent = split.value;
      row.append(dt, dd);
      current.fields.append(row);
      continue;
    }

    const note = document.createElement('p');
    note.className = 'mth-note';
    note.textContent = raw;
    current.card.append(note);
  }

  if (!list.children.length) return;

  wrap.append(list);
  root.replaceChildren(wrap);
}

// 方法论区块读 SKILL.md 的「核心框架」段：从二级标题到下一个二级标题，去掉标题本身。
// 各书写法不一：有的用 ### 小节，有的用「**短标题。** 正文」开头。统一归一成 ## 章节，
// 让 enhanceMethodology 能按章节卡渲染；同时去掉段尾的 --- 残留。
function sliceSkillCoreFrameworks(md) {
  const lines = String(md || '').split(/\r?\n/);
  const start = lines.findIndex(l => /^##\s+Core Frameworks & Mental Models\s*$/.test(l));
  if (start === -1) return '';
  const end = lines.findIndex((l, i) => i > start && /^##\s+/.test(l));
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n')
    .replace(/^###\s+/gm, '## ')
    .replace(/^\*\*([^*\n]{1,24})\*\*[ \t]*$/gm, '## $1')
    .replace(/^\*\*([^*\n]{1,24}?)。\*\*[ \t]*/gm, '## $1\n\n')
    .replace(/^---+\s*$/gm, '')
    .trim();
}

async function loadMethodology(book) {
  const el = document.getElementById('methodology-body');
  if (!el) return;
  const section = document.getElementById('methodology');
  const skillMd = await fetchText(`/books/${book.slug}/SKILL.md`);
  const md = sliceSkillCoreFrameworks(skillMd) || await fetchText(book.paths.methodology);
  if (!md) {
    // 无内容时整段移除，页内导航同步去掉死锚点
    section?.remove();
    document.querySelector('.book-rail [data-rail="methodology"]')?.remove();
    return;
  }
  el.innerHTML = marked.parse(md);
  enhanceMethodology(el);
  const n = el.querySelectorAll('.mth-step').length;
  const countEl = document.getElementById('methodology-count');
  if (countEl) countEl.textContent = n ? `${n} 个模型` : '';
  section?.removeAttribute('hidden');
  const railLink = document.querySelector('.book-rail [data-rail="methodology"]');
  if (railLink) railLink.innerHTML = `核心模型${n ? `<span class="n">${n}</span>` : ''}`;
}

load();
