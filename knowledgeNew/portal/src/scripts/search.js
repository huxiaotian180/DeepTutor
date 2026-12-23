// search.js — 全局搜索（自定义 CJK 友好子串匹配）
// 设计决策：不用 FlexSearch（默认分词对中文无空格文本效果差），
// 改用子串匹配 + 评分。1960 条索引线性扫描 <5ms，中文搜索更直观，零 CDN 依赖。
// 详见 design.md Open Question 3 的解决方案。

import { openEvidence } from './evidence-drawer.js';
import { mountCollectionSwitch, pickCollection, requestedCollectionId } from './collection-scope.js';

const BOOK_COLORS = [
  '#4d68a8', '#a94f65', '#4f806f', '#af7a3a', '#6b5b95',
  '#2c6e7f', '#8b4a5e', '#5a6e3a', '#3d5a80',
];

const TYPE_LABELS = {
  glossary: '术语', unit: '章节', framework: '框架',
  methodology: '核心模型', method: '方法',
};
const TYPE_WEIGHT = {
  glossary: 30, framework: 20, method: 12, unit: 10, methodology: 5,
};

let hotWords = [];

// ---------- 状态 ----------
let index = [];
let manifest = null;
let bookColorMap = new Map();
let bookTitleMap = new Map();
let bookOrder = [];        // 用于结果分组排序
let currentQuery = '';
let currentType = 'all';
let lastScored = [];
let collection = null;     // 从集合/二级进入时限定当前一级；直接打开搜索页则保持全局
let scopeSet = null;
function withCP(url) {
  if (!collection) return url;
  // 参数必须插在 # 之前：`/read/#u01` 末尾追加会变成 `#u01?c=...`，锚点与系列上下文一起失效
  const i = url.indexOf('#');
  const base = i === -1 ? url : url.slice(0, i);
  const hash = i === -1 ? '' : url.slice(i);
  return `${base}${base.includes('?') ? '&' : '?'}c=${encodeURIComponent(collection.id)}${hash}`;
}

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const formEl = $('search-form');
const inputEl = $('q');
const metaEl = $('meta');
const hotEl = $('hot-searches');
const filtersEl = $('type-filters');
const resultsEl = $('results');

// 5.2/5.3：结果出处跨书，按条目自带的 slug 加载对应书的证据层；
// 没有 learnkb 的书不建链（保持纯文本，不做「最接近单元页」的猜测）
const SRC_KIND = { glossary: 'glossary', framework: 'framework', unit: 'unit' };

resultsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-ev-kind]');
  if (!btn) return;
  const slug = btn.dataset.evSlug;
  const book = manifest && manifest.books ? manifest.books.find((b) => b.slug === slug) : null;
  openEvidence({
    slug,
    anchor: { kind: btn.dataset.evKind, id: btn.dataset.evId },
    title: book ? book.title : slug,
    subtitle: btn.dataset.evLabel || '',
    trigger: btn,
  });
});

// ---------- 工具 ----------
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

// 在已转义的文本上高亮关键词（关键词均为中文/字母，不含 HTML 特殊字符，安全）
function highlight(escapedText, keywords) {
  let out = escapedText;
  for (const kw of keywords) {
    if (!kw) continue;
    const re = new RegExp(escapeRegex(escapeHtml(kw)), 'gi');
    out = out.replace(re, (m) => `<mark>${m}</mark>`);
  }
  return out;
}

// 提取包含首个关键词的片段
function makeSnippet(body, keywords, radius = 70) {
  if (!body) return '';
  const lower = body.toLowerCase();
  let pos = -1;
  for (const kw of keywords) {
    const p = lower.indexOf(kw.toLowerCase());
    if (p !== -1) { pos = p; break; }
  }
  if (pos === -1) return body.slice(0, radius * 2);
  const start = Math.max(0, pos - radius);
  const end = Math.min(body.length, pos + radius);
  return (start > 0 ? '…' : '') + body.slice(start, end) + (end < body.length ? '…' : '');
}

// ---------- 初始化 ----------
async function init() {
  try {
    const [idxData, mf, hotData] = await Promise.all([
      fetchJson('/data/search-index.json'),
      fetchJson('/data/manifest.json'),
      fetchJson('/data/hot-searches.json').catch(() => null),
    ]);
    index = idxData.entries || [];
    manifest = mf;
    hotWords = (hotData && Array.isArray(hotData.words) && hotData.words.length)
      ? hotData.words
      : deriveHotWords();
    if (requestedCollectionId()) {
      collection = pickCollection(manifest, requestedCollectionId());
      scopeSet = collection ? new Set(collection.books || []) : null;
      mountCollectionSwitch($('collection-switch'), manifest, collection?.id || '');
    }
    manifest.books.forEach((b, i) => {
      bookColorMap.set(b.slug, BOOK_COLORS[i % BOOK_COLORS.length]);
      bookTitleMap.set(b.slug, b.title);
      bookOrder.push(b.slug);
    });
  } catch (err) {
    resultsEl.innerHTML = `<div class="search-empty"><div class="big">索引加载失败</div><div class="tip">${escapeHtml(err.message)}</div></div>`;
    return;
  }

  renderHotSearches();
  bindEvents();

  // URL ?q=
  const q = new URLSearchParams(window.location.search).get('q');
  if (q) { inputEl.value = q; doSearch(q); }
}

function renderHotSearches() {
  const label = hotEl.querySelector('.label');
  hotEl.innerHTML = '';
  hotEl.appendChild(label);
  if (!hotWords.length) {
    hotEl.style.display = 'none';
    return;
  }
  for (const w of hotWords) {
    const chip = document.createElement('button');
    chip.className = 'hot-chip';
    chip.textContent = w;
    chip.onclick = () => { inputEl.value = w; doSearch(w); };
    hotEl.appendChild(chip);
  }
}

// 兜底：hot-searches.json 缺失时，从当前索引里按书轮流取框架/术语
function deriveHotWords(limit = 8) {
  const byBook = new Map();
  for (const type of ['framework', 'glossary']) {
    for (const e of index) {
      if (e.type !== type) continue;
      const term = (e.title || '').trim();
      if (term.length < 2 || term.length > 12) continue;
      if (/[，。；：、,.;:!?！？\s]/.test(term)) continue;
      const list = byBook.get(e.book) || [];
      if (!list.includes(term)) list.push(term);
      byBook.set(e.book, list);
    }
  }
  const lists = [...byBook.values()];
  const words = [];
  for (let i = 0; words.length < limit && lists.some((l) => l.length > i); i++) {
    for (const list of lists) {
      if (words.length >= limit) break;
      if (list[i] && !words.includes(list[i])) words.push(list[i]);
    }
  }
  return words;
}

function bindEvents() {
  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    doSearch(inputEl.value);
  });
  // 输入即时搜索（防抖）
  let timer = null;
  inputEl.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => doSearch(inputEl.value), 220);
  });
}

// ---------- 搜索核心 ----------
function doSearch(raw) {
  currentQuery = (raw || '').trim();
  currentType = 'all';

  // 同步 URL（不刷新）
  const url = new URL(window.location);
  if (currentQuery) url.searchParams.set('q', currentQuery);
  else url.searchParams.delete('q');
  window.history.replaceState({}, '', url);

  if (!currentQuery) {
    filtersEl.style.display = 'none';
    metaEl.textContent = '';
    resultsEl.innerHTML = `<div class="search-empty"><div class="big">输入关键词开始搜索</div><div class="tip">支持中文子串匹配 · 多关键词用空格分隔（AND）· 结果按书分组</div></div>`;
    return;
  }

  const keywords = currentQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const t0 = performance.now();
  const scored = [];

  for (const entry of index) {
    if (scopeSet && !scopeSet.has(entry.book)) continue;
    const title = (entry.title || '').toLowerCase();
    const body = (entry.body || '').toLowerCase();
    let score = 0;
    let allMatch = true;

    for (const kw of keywords) {
      const inTitle = title.includes(kw);
      const inBody = body.includes(kw);
      if (!inTitle && !inBody) { allMatch = false; break; }
      if (inTitle) {
        score += 100;
        if (title.startsWith(kw)) score += 50;
      }
      if (inBody) {
        let count = 0, idx = body.indexOf(kw);
        while (idx !== -1 && count < 12) { count++; idx = body.indexOf(kw, idx + 1); }
        score += 8 + count * 3;
      }
    }
    if (!allMatch) continue;
    score += TYPE_WEIGHT[entry.type] || 0;
    scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score);
  lastScored = scored;
  const elapsed = (performance.now() - t0).toFixed(1);

  metaEl.textContent = `找到 ${scored.length} 条结果 · 耗时 ${elapsed}ms · 关键词「${currentQuery}」`;
  renderFilters(scored);
  renderResults(scored, keywords);
}

function renderFilters(scored) {
  // 统计各类型数量
  const counts = { all: scored.length };
  for (const { entry } of scored) {
    counts[entry.type] = (counts[entry.type] || 0) + 1;
  }
  const types = ['all', 'glossary', 'framework', 'method', 'unit', 'methodology'];
  filtersEl.style.display = 'flex';
  filtersEl.innerHTML = '<span class="label">类型</span>' + types
    .filter(t => t === 'all' || counts[t])
    .map(t => {
      const label = t === 'all' ? '全部' : TYPE_LABELS[t];
      const active = currentType === t ? ' active' : '';
      return `<button class="tag-chip${active}" type="button" data-type="${t}" aria-pressed="${currentType === t}">${label}<span class="chip-n">${counts[t] || 0}</span></button>`;
    }).join('');

  filtersEl.querySelectorAll('.tag-chip').forEach(chip => {
    chip.onclick = () => {
      currentType = chip.dataset.type;
      filtersEl.querySelectorAll('.tag-chip').forEach(c => {
        const on = c === chip;
        c.classList.toggle('active', on);
        c.setAttribute('aria-pressed', String(on));
      });
      const keywords = currentQuery.toLowerCase().split(/\s+/).filter(Boolean);
      const filtered = currentType === 'all'
        ? lastScored
        : lastScored.filter(s => s.entry.type === currentType);
      renderResults(filtered, keywords);
    };
  });
}

function renderResults(scored, keywords) {
  if (scored.length === 0) {
    resultsEl.innerHTML = `<div class="search-empty"><div class="big">未找到「${escapeHtml(currentQuery)}」相关结果</div><div class="tip">试试更短的关键词，或检查是否有错别字</div></div>`;
    return;
  }

  // 按书分组（保持 manifest 顺序）
  const groups = new Map();
  for (const s of scored) {
    const b = s.entry.book;
    if (!groups.has(b)) groups.set(b, []);
    groups.get(b).push(s);
  }
  const orderedBooks = bookOrder.filter(b => groups.has(b));
  // 补充 manifest 里没有的（理论上不会有）
  for (const b of groups.keys()) if (!orderedBooks.includes(b)) orderedBooks.push(b);

  resultsEl.innerHTML = orderedBooks.map(slug => {
    const items = groups.get(slug);
    const color = bookColorMap.get(slug) || '#888';
    const title = bookTitleMap.get(slug) || slug;
    return `
      <div class="result-group">
        <div class="result-group-header">
          <span class="dot" style="background:${color}"></span>
          <span class="book-title"><a href="${withCP(`/book/${slug}/`)}">${escapeHtml(title)}</a></span>
          <span class="count">${items.length} 条</span>
        </div>
        <div class="result-list">
          ${items.slice(0, 30).map(({ entry }) => renderItem(entry, keywords)).join('')}
          ${items.length > 30 ? `<div style="font-size:12px;color:var(--ink-muted);padding:8px;">… 另有 ${items.length - 30} 条，请细化关键词</div>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

// 搜索结果里的「看原文」：只对确实产出证据层、且能从 anchors 反查页码的类型建链
function srcBtn(entry, book) {
  const kind = SRC_KIND[entry.type];
  if (!kind || !book || book.hasEvidence !== true) return '';
  const id = String(entry.id || '').split('::').slice(2).join('::');
  if (!id) return '';
  return `<button class="ev-trigger" type="button" data-ev-kind="${kind}" data-ev-id="${escapeHtml(id)}" data-ev-slug="${escapeHtml(entry.book)}" data-ev-label="${escapeHtml(entry.title || '')}">看原文</button>`;
}

function renderItem(entry, keywords) {
  const typeLabel = TYPE_LABELS[entry.type] || entry.type;
  const titleHtml = highlight(escapeHtml(entry.title || '(无标题)'), keywords);
  const snippet = makeSnippet(entry.body || '', keywords);
  const snippetHtml = highlight(escapeHtml(snippet), keywords);
  const book = manifest.books.find(b => b.slug === entry.book);
  const htmlLink = book ? book.paths.html : '#';
  const hasUnits = book && book.hasUnits !== undefined ? book.hasUnits : !!(book && book.hasLearnkb);

  // 章节结果直达门户阅读页；方法结果直达方法库并展开该卡；精简包（无单元正文）回退到门面页锚点
  let facadeLink;
  let facadeLabel = '在书页查看 →';
  if (entry.type === 'unit' && hasUnits) {
    facadeLink = withCP(`/book/${entry.book}/read/#${entry.unitId || entry.anchor.replace(/^unit-/, '')}`);
    facadeLabel = '在阅读页查看 →';
  } else if (entry.type === 'method') {
    facadeLink = withCP(`/methods/?m=${encodeURIComponent(entry.anchor || '')}`);
    facadeLabel = '在方法库查看 →';
  } else if (entry.type === 'glossary' && entry.anchor) {
    // 术语页按 DOM id 定位并高亮，锚点由构建期与术语数据共用同一 id
    facadeLink = withCP(`/glossary/#${entry.anchor}`);
    facadeLabel = '在术语库查看 →';
  } else {
    facadeLink = withCP(`/book/${entry.book}/#${entry.anchor || ''}`);
  }

  return `
    <article class="result-item">
      <div class="top-row">
        <span class="type-badge ${entry.type}">${typeLabel}</span>
        <span class="title">${titleHtml}</span>
      </div>
      ${snippetHtml ? `<div class="snippet">${snippetHtml}</div>` : ''}
      <div class="links">
        <a href="${facadeLink}">${facadeLabel}</a>
        ${srcBtn(entry, book)}
      </div>
    </article>
  `;
}

init();
