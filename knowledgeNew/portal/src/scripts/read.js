// read.js — 门户内阅读（inline-reader）
// 单页 + hash 定位单元：/book/:slug/read/#u05
// 数据来源：/data/units.json（目录元数据）+ 按需 fetch units/<id>.md

import { marked } from '../vendor/marked.esm.js';
import { openEvidence } from './evidence-drawer.js';
import { getUnit, markOpen, markDone } from './progress-store.js';

const $ = (id) => document.getElementById(id);
const els = {
  side: $('reader-side'),
  back: $('back-facade'),
  bookTitle: $('side-book-title'),
  unitList: $('unit-list'),
  unitSelect: $('unit-select'),
  foot: $('side-foot'),
  main: $('reader-main'),
  head: $('reader-head'),
  segmentNav: $('segment-nav'),
  body: $('unit-body'),
  provenance: $('unit-provenance'),
  review: $('unit-review'),
  pager: $('reader-pager'),
};

// 顶部导航高度随断点变化（手机两行 84px），滚动对齐要读实时值而不是写死
function navOffset() {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--nav-h');
  const h = parseFloat(raw);
  return (Number.isFinite(h) ? h : 56) + 12;
}

const state = {
  slug: null,
  meta: null,      // manifest 条目
  book: null,      // units.json 的 byBook[slug]
  units: [],       // [{ id, title, bytes, sections }]
  chapters: {},    // 章号 -> unit id（跨章关联跳转用）
  index: -1,
  cache: new Map(),// unitId -> { html, title, provenance, sections }
  currentUnitId: '', // 当前正文单元，滚动到底判定用
  unitOpenedAt: 0,   // 本次打开时间：短单元打开即到底时不被误判为读完
  glossary: null,    // /data/glossary.json：术语库全量
  bookTerms: [],     // 当前书术语（用于正文悬浮）
  termById: new Map(),
};

// 阅读偏好：深浅色，localStorage 不可用时静默用默认值
const PREFS_KEY = 'knowledge-learning-assistant-reader-prefs:v1';
function readPrefs() {
  try { return JSON.parse(window.localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; }
}
function applyPrefs() {
  const p = readPrefs();
  if (p.theme === 'dark' || p.theme === 'light') document.documentElement.dataset.theme = p.theme;
}
applyPrefs();

// ---------- 工具 ----------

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

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function fetchText(url, signal) {
  const res = await fetch(url, signal ? { signal } : undefined);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

function hashId() {
  try {
    return decodeURIComponent((window.location.hash || '').replace(/^#/, ''));
  } catch {
    return (window.location.hash || '').replace(/^#/, '');
  }
}

// 深链：#u05@p64 → { id, page }；#u05@q<encoded> → { id, q }；#u05@s → { id, start }；#u05 → { id }
// @s 表示「打开本章并把章标题与开头高亮出来」，供站内其他页面跳原文使用
// 旧链接行为完全不变（解析失败降级为纯单元定位）
function parseHash() {
  const raw = hashId();
  if (raw.length > 2 && raw.endsWith('@s')) {
    return { id: raw.slice(0, -2), page: 0, q: '', start: true };
  }
  const qAt = raw.lastIndexOf('@q');
  if (qAt > 0) return { id: raw.slice(0, qAt), page: 0, q: raw.slice(qAt + 2), start: false };
  const at = raw.lastIndexOf('@p');
  if (at > 0) {
    const page = Math.round(Number(raw.slice(at + 2)));
    if (Number.isFinite(page) && page > 0) return { id: raw.slice(0, at), page, q: '', start: false };
  }
  return { id: raw, page: 0, q: '', start: false };
}

let toastTimer = null;
function toast(msg) {
  let el = document.querySelector('.reader-toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'reader-toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3600);
}

// ---------- 解析单元 md ----------

// 把某个 H2 段落整体摘出来（用于“原文范围”溯源区）
function splitSection(md, headingRe) {
  const lines = md.split('\n');
  const kept = [];
  const captured = [];
  let skipping = false;
  for (const line of lines) {
    if (/^##\s+/.test(line)) skipping = headingRe.test(line);
    if (skipping) captured.push(line);
    else kept.push(line);
  }
  return { body: kept.join('\n'), section: captured.join('\n').trim() };
}

// 章节固定 8 段的中文标签（源文件用英文段名，渲染时统一翻译）
const SECTION_LABELS = {
  'Core Idea': '核心思想',
  'Frameworks Introduced': '引入框架',
  'Key Concepts': '关键概念',
  'Mental Models': '思维模型',
  'Anti-patterns': '反模式',
  'Worked Example': '实战示例',
  'Key Takeaways': '关键要点',
  'Connects To': '跨章关联',
};

function localizeHeadings(md) {
  return md.split('\n').map((line) => {
    const m = line.match(/^##\s+(.+?)\s*$/);
    if (!m) return line;
    const title = m[1];
    const label = SECTION_LABELS[title];
    if (label) return `## ${label}`;
    // 带补充说明的段名（如「Worked Example: 找工作」）只翻译前缀，保留原文
    for (const [en, cn] of Object.entries(SECTION_LABELS)) {
      if (title.startsWith(en) && /^[:：\s]/.test(title.slice(en.length))) {
        return `## ${cn}${title.slice(en.length).replace(/^[:：]\s*/, '：')}`;
      }
    }
    return line;
  }).join('\n');
}

const CN_DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

// 「第十一讲」「第1章」→ 11 / 1；解析失败返回 0
function chapterNo(s) {
  if (/^\d+$/.test(s)) return Number(s);
  let total = 0;
  let cur = 0;
  for (const ch of s) {
    if (ch === '十') {
      total += (cur || 1) * 10;
      cur = 0;
    } else if (CN_DIGIT[ch] !== undefined) {
      cur = CN_DIGIT[ch];
    }
  }
  return total + cur;
}

// 单元标题 → 章号映射，用于把「跨章关联」里的 Ch N 接到真实单元
// 用标题解析而不是数组下标：有的书首单元是「引言」，章节序号会错位
function buildChapterMap(units) {
  const map = {};
  for (const u of units) {
    const m = String(u.title || '').match(/第\s*([0-9零〇一二三四五六七八九十百]+)\s*[讲章]/);
    if (!m) continue;
    const n = chapterNo(m[1]);
    if (n && !map[n]) map[n] = u.id;
  }
  return map;
}

// 「跨章关联」整行可点：Ch N 命中单元时包一层链接，跳转由 hashchange 接管
function linkChapterRefs(html) {
  const map = state.chapters || {};
  return html.replace(
    /(<h2[^>]*>跨章关联<\/h2>\s*<ul>)([\s\S]*?)(<\/ul>)/,
    (all, head, list, tail) => {
      const linked = list.replace(/<li>([\s\S]*?)<\/li>/g, (li, inner) => {
        const ref = inner.match(/\bCh\s*(\d+)/i);
        const id = ref && map[Number(ref[1])];
        return id ? `<li class="chapter-ref"><a class="chapter-jump" href="#${id}">${inner}</a></li>` : li;
      });
      return head + linked + tail;
    },
  );
}

function parseUnit(raw) {
  // 0) 段名统一中文
  raw = localizeHeadings(raw);
  // 1) 摘出“原文范围”溯源段
  const { body: withoutSource, section: sourceMd } = splitSection(
    raw, /^##\s+原文范围\s*\/\s*Source Range/
  );

  // 2) 摘出一级标题（作为页头，不重复出现在正文）
  const h1 = withoutSource.match(/^#\s+(.+)$/m);
  const title = h1 ? h1[1].trim() : '';
  const withoutH1 = h1 ? withoutSource.replace(/^#\s+.+\r?\n?/m, '') : withoutSource;

  // 3) 渲染正文；「跨章关联」里的章节引用改成可点链接
  const html = linkChapterRefs(marked.parse(withoutH1));
  const sections = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').trim());

  const provenance = sourceMd ? marked.parse(sourceMd.replace(/^##\s+.+\r?\n?/m, '')) : '';

  return { html, title, provenance, sections };
}

// ---------- 渲染 ----------

function renderSidebar() {
  els.back.href = `/book/${state.slug}/`;
  els.back.textContent = '← 返回书页';
  els.bookTitle.textContent = state.meta.title;

  const items = state.units.map((u, i) => {
    const done = getUnit(state.slug, u.id)?.done;
    return `
    <button class="unit-item${done ? ' is-done' : ''}" data-id="${escapeHtml(u.id)}" type="button">
      <span class="num">${String(i + 1).padStart(2, '0')}</span>
      <span class="t">${escapeHtml(u.title)}</span>
      <span class="ok" aria-label="已读">✓</span>
    </button>`;
  }).join('');
  els.unitList.innerHTML = items;

  els.unitSelect.innerHTML = state.units.map((u, i) => {
    const done = getUnit(state.slug, u.id)?.done;
    return `<option value="${escapeHtml(u.id)}">${String(i + 1).padStart(2, '0')} · ${escapeHtml(u.title)}${done ? ' ✓' : ''}</option>`;
  }).join('');

  els.unitList.querySelectorAll('.unit-item').forEach((btn) => {
    btn.addEventListener('click', () => showUnit(btn.dataset.id));
  });
  els.unitSelect.addEventListener('change', () => showUnit(els.unitSelect.value));

  els.foot.innerHTML = `
    <div class="side-note">共 ${state.units.length} 个单元 · 本章为门户内轻量阅读</div>
  `;
}

function crumbHtml(tail, right = '') {
  const c = state.collection;
  return `
    <nav class="crumbs" aria-label="面包屑">
      <a class="crumb-home" href="/">首页</a>
      <span class="sep crumb-sep-home">/</span>
      ${c ? `<a class="crumb-collection" href="/c/${encodeURIComponent(c.id)}/index.html">${escapeHtml(c.title)}</a><span class="sep crumb-sep-collection">/</span>` : ''}
      <a href="/book/${state.slug}/">${escapeHtml(state.meta.title)}</a>
      <span class="sep">/</span>
      <span class="current">${escapeHtml(tail)}</span>
      ${right ? `<span class="crumb-right">${escapeHtml(right)}</span>` : ''}
    </nav>`;
}

function renderHead(unit, index) {
  els.head.innerHTML = `
    ${crumbHtml(`单元 ${String(index + 1).padStart(2, '0')}`, `${index + 1} / ${state.units.length}`)}
    <h1 class="unit-title">${escapeHtml(unit.title || '')}</h1>
  `;
}

function updateProgress() {
  const bar = $('reader-progress');
  if (!bar || !bar.firstElementChild) return;
  const doc = document.documentElement;
  const max = doc.scrollHeight - window.innerHeight;
  const p = max > 8 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
  bar.firstElementChild.style.transform = `scaleX(${p.toFixed(4)})`;
}

function renderSegments(sections, unit) {
  const pages = unit && Array.isArray(unit.pages) ? unit.pages : [];
  if (!sections.length && !pages.length) {
    els.segmentNav.innerHTML = '';
    return;
  }
  const srcBtn = pages.length
    ? `<button class="seg-chip seg-src" type="button" id="seg-src">原文 P${pages[0]}</button>`
    : '';
  els.segmentNav.innerHTML = `
    ${sections.length ? '<span class="seg-label">本单元</span>' : ''}
    ${sections.map((s, i) => `<a class="seg-chip" href="#sec-${i}" data-sec="sec-${i}">${escapeHtml(s)}</a>`).join('')}
    ${srcBtn}
  `;
  els.segmentNav.querySelectorAll('.seg-chip[data-sec]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.getElementById(a.dataset.sec);
      if (target) scrollToEl(target);
    });
  });
  const src = $('seg-src');
  if (src) src.addEventListener('click', () => openUnitEvidence(unit, pages[0], src));
}

// ---------- 原文证据（add-evidence-drilldown） ----------

function pageLabel(pages) {
  if (!pages.length) return '';
  return pages.length > 1 ? `第${pages[0]}–${pages[pages.length - 1]}页` : `第${pages[0]}页`;
}

// 单元底部「原文范围」：由纯文本改为可点入口（3.3）
function renderProvenance(unit, parsed) {
  const pages = unit && Array.isArray(unit.pages) ? unit.pages : [];
  if (!parsed.provenance && !pages.length) {
    els.provenance.innerHTML = '';
    return;
  }
  const btn = pages.length
    ? `<button class="ev-trigger" type="button" id="prov-src">原文 · PDF ${escapeHtml(pageLabel(pages))}</button>`
    : '';
  els.provenance.innerHTML = `
    <div class="prov-label">证据出处</div>
    ${btn}
    ${parsed.provenance ? `<div class="md-body">${parsed.provenance}</div>` : ''}`;
  const b = $('prov-src');
  // 不指定页码：让抽屉在锚点集合内挑首个有实质内容的页（扉页只有标题）
  if (b) b.addEventListener('click', () => openUnitEvidence(unit, 0, b));
}

function openUnitEvidence(unit, page, trigger) {
  if (!unit) return;
  const pages = Array.isArray(unit.pages) ? unit.pages : [];
  const focus = Number(page) || 0;
  openEvidence({
    slug: state.slug,
    pages,
    focusPage: focus,
    title: state.meta.title,
    subtitle: `单元 ${unit.id} · PDF ${pageLabel(pages) || `第${focus}页`}`,
    trigger,
    onClose: () => {
      const id = state.units[state.index] && state.units[state.index].id;
      if (id && /@p\d+$/.test(window.location.hash || '')) {
        window.history.replaceState(null, '', `${window.location.pathname}#${id}`);
      }
    },
  });
  // 深链可分享：只有用户明确点了某一页才写回 hash
  if (focus > 0 && state.units[state.index] && state.units[state.index].id === unit.id) {
    window.history.replaceState(null, '', `${window.location.pathname}#${unit.id}@p${focus}`);
  }
}

function renderPager(index) {
  const prev = state.units[index - 1];
  const next = state.units[index + 1];
  const unit = state.units[index];
  const done = !!(unit && getUnit(state.slug, unit.id)?.done);
  // 阅读与自检的闭环节点：读完这一章立刻可以追问自己
  if (els.review && unit) {
    els.review.innerHTML = `
      <a class="chapter-review" href="/review/?slug=${encodeURIComponent(state.slug)}&unit=${encodeURIComponent(unit.id)}&force=1">
        <span class="cr-body">
          <span class="cr-title">学完了？自检这一章</span>
          <span class="cr-tip">把这一章的主张、框架与边界挖成卡，先自己说一遍</span>
        </span>
        <span class="cr-go">→</span>
      </a>`;
  }
  els.pager.innerHTML = `
    ${prev
      ? `<button class="pager-btn prev" data-id="${escapeHtml(prev.id)}" type="button">
           <span class="dir">← 上一章</span><span class="t">${escapeHtml(prev.title)}</span>
         </button>`
      : '<span class="pager-gap">已是第一个单元</span>'}
    ${next
      ? `<button class="pager-btn next" data-id="${escapeHtml(next.id)}" type="button">
           <span class="dir">下一章 →</span><span class="t">${escapeHtml(next.title)}</span>
         </button>`
      : '<span class="pager-gap">已是最后一个单元</span>'}
    ${unit ? `<button class="pager-done${done ? ' is-done' : ''}" data-id="${escapeHtml(unit.id)}" type="button"${done ? ' disabled' : ''}>${done ? '✓ 本讲已读' : '标记本讲已读'}</button>` : ''}
  `;
  els.pager.querySelectorAll('.pager-btn').forEach((btn) => {
    btn.addEventListener('click', () => showUnit(btn.dataset.id));
  });
  const doneBtn = els.pager.querySelector('.pager-done');
  if (doneBtn) {
    doneBtn.addEventListener('click', () => completeUnit(doneBtn.dataset.id));
  }
}

// 已读状态变化后同步侧栏、下拉与本页按钮，不整页重渲染
function refreshUnitMarks(unitId) {
  const item = [...els.unitList.querySelectorAll('.unit-item')].find((b) => b.dataset.id === unitId);
  if (item) item.classList.add('is-done');
  const opt = [...els.unitSelect.options].find((o) => o.value === unitId);
  if (opt && !opt.textContent.endsWith('✓')) opt.textContent += ' ✓';
}

function completeUnit(unitId) {
  if (!unitId) return;
  if (!markDone(state.slug, unitId)) return;
  refreshUnitMarks(unitId);
  const btn = els.pager.querySelector('.pager-done');
  if (btn) {
    btn.disabled = true;
    btn.classList.add('is-done');
    btn.textContent = '✓ 本讲已读';
  }
}

// 到底 + 停留 ≥5s 自动完成：短单元一打开就在底部，只靠滚动会误判
let scrollQueued = false;
window.addEventListener('scroll', () => {
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => {
    scrollQueued = false;
    updateProgress();
    const id = state.currentUnitId;
    if (!id || !state.unitOpenedAt) return;
    if (getUnit(state.slug, id)?.done) return;
    if (Date.now() - state.unitOpenedAt < 5000) return;
    const doc = document.documentElement;
    const atBottom = window.scrollY + window.innerHeight >= doc.scrollHeight - 80;
    if (atBottom) completeUnit(id);
  });
}, { passive: true });

function markActive(id) {
  els.unitList.querySelectorAll('.unit-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === id);
  });
  els.unitSelect.value = id;
  const active = els.unitList.querySelector('.unit-item.active');
  if (active && active.scrollIntoView) {
    active.scrollIntoView({ block: 'nearest' });
  }
}

// ---------- 术语悬浮 ----------

const TERM_SKIP = 'a, code, pre, h1, h2, h3, h4, .term-ref, .reader-error';
let termPop = null;
let termPinned = false;
let termHideTimer = 0;

// 只有鼠标这类精确指针才用悬浮展开/移出收起；触屏全交给点击，避免
// pointerover → pointerout 之间没等到 click 就把卡片收掉
function finePointer() {
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

function escapeReChar(ch) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 术语名可能含 +、→ 等符号，且正文常省略空格：用字面量拼正则，空白处放宽为 \s*
function termPattern(name) {
  const chars = Array.from(String(name || '').trim());
  let src = '';
  for (const ch of chars) {
    if (/\s/.test(ch)) { src += '\\s*'; continue; }
    src += escapeReChar(ch);
  }
  return new RegExp(src.replace(/\\\+/g, '\\s*\\+\\s*').replace(/→/g, '\\s*→\\s*'));
}

function wrapFirstTerm(root, re, term) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const p = node.parentElement;
      if (!p || p.closest(TERM_SKIP)) return NodeFilter.FILTER_REJECT;
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let node;
  while ((node = walker.nextNode())) {
    const m = re.exec(node.nodeValue);
    if (!m) continue;
    const range = document.createRange();
    range.setStart(node, m.index);
    range.setEnd(node, m.index + m[0].length);
    const span = document.createElement('span');
    span.className = 'term-ref';
    span.tabIndex = 0;
    span.setAttribute('role', 'link');
    span.dataset.termId = term.id;
    span.textContent = m[0];
    range.deleteContents();
    range.insertNode(span);
    return true;
  }
  return false;
}

function decorateTerms() {
  if (!state.bookTerms.length) return;
  // 长术语优先：避免短词先占掉长术语在正文里的首次位置
  [...state.bookTerms]
    .filter((t) => t && t.name)
    .sort((a, b) => b.name.length - a.name.length)
    .forEach((t) => wrapFirstTerm(els.body, termPattern(t.name), t));
}

function ensureTermPop() {
  if (termPop) return termPop;
  termPop = document.createElement('div');
  termPop.className = 'term-pop';
  termPop.hidden = true;
  termPop.innerHTML = '<div class="tp-name"></div><div class="tp-def"></div><a class="tp-link">在术语库查看 →</a>';
  document.body.appendChild(termPop);
  termPop.addEventListener('mouseenter', () => {
    clearTimeout(termHideTimer);
    termPinned = true;
  });
  termPop.addEventListener('mouseleave', () => {
    termPinned = false;
    hideTermPop();
  });
  return termPop;
}

function termGlossaryHref(term) {
  const base = state.collection ? `/glossary/?c=${encodeURIComponent(state.collection.id)}` : '/glossary/';
  return `${base}#g-${state.slug}-${term.id}`;
}

function showTermPop(span, pinned = false) {
  const term = state.termById.get(span.dataset.termId);
  if (!term) return;
  // 取消挂起的隐藏：否则触屏上 pointerout 排的 140ms 定时器会把刚点开的卡片收掉
  clearTimeout(termHideTimer);
  const pop = ensureTermPop();
  pop.querySelector('.tp-name').textContent = term.name;
  pop.querySelector('.tp-def').textContent = term.def || '术语库暂无释义';
  pop.querySelector('.tp-link').href = termGlossaryHref(term);
  pop.hidden = false;
  termPinned = pinned;
  const r = span.getBoundingClientRect();
  const pr = pop.getBoundingClientRect();
  const left = Math.min(window.innerWidth - pr.width - 12, Math.max(12, r.left));
  let top = r.bottom + 8;
  if (top + pr.height > window.innerHeight - 12) top = r.top - pr.height - 8;
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(Math.max(12, top))}px`;
}

function hideTermPop() {
  if (termPop) termPop.hidden = true;
  termPinned = false;
}

function scheduleHideTermPop() {
  clearTimeout(termHideTimer);
  termHideTimer = setTimeout(() => {
    if (!termPinned) hideTermPop();
  }, 140);
}

// ---------- 加载单元 ----------

function unitUrl(id) {
  return `${state.book.learnkb}units/${id}.md`;
}

const inflight = new Map(); // unitId -> Promise，避免同一单元并发重复请求

async function loadUnit(id) {
  if (state.cache.has(id)) return state.cache.get(id);
  if (inflight.has(id)) return inflight.get(id);
  const task = (async () => {
    // 请求挂住时不能让正文一直停在加载态：超时后交给上层显示重试
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const raw = await fetchText(unitUrl(id), ctrl.signal);
      const parsed = parseUnit(raw);
      state.cache.set(id, parsed);
      return parsed;
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('加载超时，请检查网络后重试');
      throw err;
    } finally {
      clearTimeout(timer);
      inflight.delete(id);
    }
  })();
  inflight.set(id, task);
  return task;
}

function prefetch(id) {
  if (!id || state.cache.has(id)) return;
  const run = () => {
    if (state.cache.has(id)) return;
    loadUnit(id).catch(() => {});
  };
  if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 500);
}

function scrollToEl(el) {
  const y = el.getBoundingClientRect().top + window.scrollY - navOffset();
  window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
}

async function showUnit(id, opts = {}) {
  const updateHash = opts.updateHash !== false;
  const index = state.units.findIndex((u) => u.id === id);

  if (index === -1) {
    toast(`未找到单元 ${id}，已显示首个单元`);
    return showUnit(state.units[0].id, opts);
  }

  state.index = index;
  const unit = state.units[index];
  markActive(unit.id);

  const targetHash = opts.page
    ? `${unit.id}@p${opts.page}`
    : opts.start
      ? `${unit.id}@s`
      : opts.q
        ? `${unit.id}@q${encodeURIComponent(opts.q)}`
        : unit.id;
  if (updateHash && hashId() !== targetHash) {
    // 用 replaceState 避免触发 hashchange 二次渲染；前进后退仍可用
    window.history.replaceState(null, '', `${window.location.pathname}#${targetHash}`);
  }

  document.title = `${unit.title} · ${state.meta.title} · 知识库`;

  const cached = state.cache.get(unit.id);
  if (!cached) els.body.innerHTML = '<div class="loading">正在加载单元…</div>';

  let parsed;
  try {
    parsed = await loadUnit(unit.id);
  } catch (err) {
    els.body.innerHTML = `
      <div class="reader-error">
        <div class="big">该单元正文加载失败</div>
        <div class="tip">${escapeHtml(err.message)}</div>
        <button class="btn-ghost" type="button" id="retry-load">重试</button>
      </div>`;
    const retry = $('retry-load');
    if (retry) retry.addEventListener('click', () => showUnit(unit.id, { updateHash: false }));
    els.segmentNav.innerHTML = '';
    els.provenance.innerHTML = '';
    renderPager(index);
    // 正文没加载出来就不该引导去自检（renderPager 会重新注入，这里要再清一次）
    if (els.review) els.review.innerHTML = '';
    return;
  }

  // 已切走则丢弃这次渲染结果（快速连点保护）
  if (state.index !== index) return;

  els.body.innerHTML = parsed.html;
  // 记录「最后打开」并重置停留计时：切单元后不继承上一讲的阅读时长
  markOpen(state.slug, unit.id);
  state.currentUnitId = unit.id;
  state.unitOpenedAt = Date.now();
  // 给 H2 分配段级锚点
  els.body.querySelectorAll('h2').forEach((h, i) => { h.id = `sec-${i}`; });
  // 术语首次出现挂悬浮提示（只动文本节点，跳过链接/标题/代码）
  decorateTerms();
  hideTermPop();
  // 跨章关联走应用内导航：只留一条跳转路径，不再依赖原生 hash 跳转
  els.body.querySelectorAll('a.chapter-jump').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = (a.getAttribute('href') || '').replace(/^#/, '');
      if (!id) return;
      e.preventDefault();
      showUnit(id);
    });
  });

  renderHead({ ...unit, title: parsed.title || unit.title }, index);
  renderSegments(parsed.sections, unit);
  renderProvenance(unit, parsed);
  renderPager(index);

  // 对齐到章头而不是正文：只滚正文会把标题推出视口，
  // 从「回到原文」深链进来时看不到当前章名
  scrollToEl(els.head);
  requestAnimationFrame(updateProgress);

  prefetch(state.units[index - 1]?.id);
  prefetch(state.units[index + 1]?.id);

  // 深链 #u05@p64：正文就位后展开抽屉并定位该页
  if (opts.page && Array.isArray(unit.pages) && unit.pages.length) {
    openUnitEvidence(unit, opts.page, null);
  }
  // 深链 #u05@q<片段>：把原文片段高亮出来
  if (opts.q) locateSnippet(els.body, opts.q);
  // 深链 #u05@s：高亮章标题与开头段落，用于从站内其他页面跳回原文
  if (opts.start) highlightStart();
}

// 高亮章标题与正文首段；重复进入时先清掉旧高亮，避免叠加
function highlightStart() {
  const clear = (root) => {
    if (!root) return;
    root.querySelectorAll('mark.locate-hit').forEach((m) => {
      m.replaceWith(document.createTextNode(m.textContent || ''));
    });
    root.normalize();
  };
  clear(els.head);
  clear(els.body);
  const targets = [els.head.querySelector('.unit-title'), els.body.querySelector('p')];
  for (const node of targets) {
    if (!node || !node.textContent.trim()) continue;
    const mark = document.createElement('mark');
    mark.className = 'locate-hit is-flash';
    mark.textContent = node.textContent;
    node.textContent = '';
    node.append(mark);
  }
  scrollToEl(els.head.querySelector('.unit-title') || els.head);
}

// 文本锚点定位：忽略空白匹配，允许跨行内标签；失败则停在单元顶部
function locateSnippet(root, snippet) {
  const needle = String(snippet || '').replace(/\s+/g, '');
  if (!needle) return false;
  // 同一单元重复定位时先清掉上一次的高亮，避免叠加
  root.querySelectorAll('mark.locate-hit').forEach((m) => {
    const t = document.createTextNode(m.textContent || '');
    m.replaceWith(t);
  });
  root.normalize();

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const tag = node.parentElement && node.parentElement.tagName;
      return tag === 'SCRIPT' || tag === 'STYLE' || tag === 'MARK'
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });
  const chars = [];
  const map = [];
  let node;
  while ((node = walker.nextNode())) {
    const text = node.nodeValue;
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue;
      chars.push(text[i]);
      map.push([node, i]);
    }
  }
  const start = chars.join('').indexOf(needle);
  if (start === -1) {
    toast('未定位到原文片段，已停在单元开头');
    return false;
  }
  const startNode = map[start][0];
  const startOff = map[start][1];
  const endNode = map[start + needle.length - 1][0];
  const endOff = map[start + needle.length - 1][1];

  const range = document.createRange();
  range.setStart(startNode, startOff);
  range.setEnd(endNode, endOff + 1);
  const hits = [];
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) if (range.intersectsNode(tw.currentNode)) hits.push(tw.currentNode);

  let firstMark = null;
  for (const n of hits) {
    const s = n === startNode ? startOff : 0;
    const e = n === endNode ? endOff + 1 : n.nodeValue.length;
    if (e <= s) continue;
    const r = document.createRange();
    r.setStart(n, s);
    r.setEnd(n, e);
    const mark = document.createElement('mark');
    mark.className = 'locate-hit';
    try {
      r.surroundContents(mark);
      if (!firstMark) firstMark = mark;
    } catch {
      // 跨元素等极端结构跳过该节点，不影响其余片段
    }
  }
  if (!firstMark) return false;
  firstMark.scrollIntoView({ block: 'center', behavior: 'auto' });
  firstMark.classList.add('is-flash');
  setTimeout(() => firstMark.classList.remove('is-flash'), 1800);
  return true;
}

// ---------- 特殊状态 ----------

function renderNoUnits() {
  els.side.innerHTML = `
    <div class="side-head">
      <a class="side-back" href="/book/${state.slug}/">← 返回书页</a>
      <div class="side-book">${escapeHtml(state.meta.title)}</div>
    </div>`;
  els.head.innerHTML = `
    ${crumbHtml('精简版')}
    <h1 class="unit-title">该学习包为精简版</h1>`;
  els.segmentNav.innerHTML = '';
  els.body.innerHTML = `
    <div class="reader-empty">
      <div class="big">未包含单元正文</div>
      <div class="tip">这个学习包只有单页 HTML 与结构化数据，没有 <code>learnkb/units/</code> 目录。</div>
      <a class="btn-primary" href="${state.meta.paths.html}" target="_blank" rel="noopener">打开完整阅读</a>
      <a class="btn-ghost" href="/book/${state.slug}/">返回书页</a>
    </div>`;
  els.pager.innerHTML = '';
  els.provenance.innerHTML = '';
}

function renderFatal(title, tip) {
  els.main.innerHTML = `
    <div class="reader-empty">
      <div class="big">${escapeHtml(title)}</div>
      ${tip ? `<div class="tip">${escapeHtml(tip)}</div>` : ''}
      <a class="btn-ghost" href="/">← 返回书架</a>
    </div>`;
}

// ---------- 入口 ----------

async function init() {
  state.slug = getSlug();
  if (!state.slug) return renderFatal('未指定书 slug');

  let manifest, unitsData, glossary;
  try {
    [manifest, unitsData, glossary] = await Promise.all([
      fetchJson('/data/manifest.json'),
      fetchJson('/data/units.json'),
      fetchJson('/data/glossary.json').catch(() => null),
    ]);
  } catch (err) {
    return renderFatal('索引加载失败', err.message);
  }

  state.meta = (manifest.books || []).find((b) => b.slug === state.slug);
  state.collection = (manifest.collections || []).find((c) => c.id === state.meta?.collectionId) || null;
  if (!state.meta) {
    return renderFatal(`未找到这本书：${state.slug}`, '请从书架重新进入');
  }

  state.book = (unitsData.byBook || {})[state.slug] || { units: [] };
  state.units = state.book.units || [];
  state.chapters = buildChapterMap(state.units);
  state.book.learnkb = state.book.learnkb || (state.meta.paths.learnkb || '');

  state.glossary = glossary;
  const glossaryBook = ((glossary && glossary.books) || []).find((b) => b.slug === state.slug);
  state.bookTerms = (glossaryBook && glossaryBook.terms) || [];
  state.termById = new Map(state.bookTerms.map((t) => [t.id, t]));

  // 术语事件只绑一次，renderHead 重建后仍生效
  els.body.addEventListener('pointerdown', (e) => {
    if (finePointer()) return;
    const s = e.target.closest('.term-ref');
    // 触屏按下即固定：手指抬起后不会再触发 pointerover，也不依赖 click 是否命中
    if (s) showTermPop(s, true);
  });
  els.body.addEventListener('pointerover', (e) => {
    const s = e.target.closest('.term-ref');
    // 已点开的卡片不被后续悬浮顶掉，只有点击其他术语才切换
    if (s && !termPinned && finePointer()) showTermPop(s);
  });
  els.body.addEventListener('pointerout', (e) => {
    const s = e.target.closest('.term-ref');
    if (s && !termPinned && finePointer()) scheduleHideTermPop();
  });
  els.body.addEventListener('focusin', (e) => {
    const s = e.target.closest('.term-ref');
    if (s && !termPinned) showTermPop(s);
  });
  els.body.addEventListener('focusout', () => {
    if (!termPinned) hideTermPop();
  });
  els.body.addEventListener('click', (e) => {
    const s = e.target.closest('.term-ref');
    if (!s) return;
    e.preventDefault();
    // 点击固定释义卡：桌面和触屏一致，移动鼠标离开也不收，点别处才收；
    // 进术语库由卡片里的「在术语库查看 →」负责
    showTermPop(s, true);
  });
  // 点开释义后保持展开，点到卡片以外的区域才收起
  document.addEventListener('pointerdown', (e) => {
    if (!termPinned) return;
    if (e.target.closest('.term-pop') || e.target.closest('.term-ref')) return;
    hideTermPop();
  });
  window.addEventListener('scroll', () => { if (!termPinned) hideTermPop(); }, { passive: true });

  if (!state.units.length || !state.book.learnkb) {
    document.title = `${state.meta.title} · 知识库`;
    return renderNoUnits();
  }

  renderSidebar();

  const wanted = parseHash();
  const exists = wanted.id && state.units.some((u) => u.id === wanted.id);
  if (wanted.id && !exists) toast(`未找到单元 ${wanted.id}，已显示首个单元`);

  if (exists) await showUnit(wanted.id, { updateHash: false, page: wanted.page, q: wanted.q, start: wanted.start });
  else await showUnit(state.units[0].id, { updateHash: false });

  window.addEventListener('hashchange', () => {
    const h = parseHash();
    if (!h.id) return;
    const current = state.units[state.index];
    if (current && current.id === h.id) {
      if (h.page) openUnitEvidence(current, h.page, null);
      else if (h.q) locateSnippet(els.body, h.q);
      else if (h.start) highlightStart();
      return;
    }
    showUnit(h.id, { updateHash: false, page: h.page, q: h.q, start: h.start });
  });
}

init();
