// command-palette.js — 全站 ⌘K / Ctrl+K 快速跳转
// 数据：/data/manifest.json + /data/search-index.json（首次打开时才拉）
// 结果链接与 search.js 的 renderItem 保持一致，避免两套跳转规则

const TYPE_LABEL = {
  unit: '讲次', glossary: '术语', method: '方法',
  methodology: '方法论', framework: '框架',
};

const QUICK = [
  { type: '页面', title: '书架首页', href: '/', hint: '全部书与系列' },
  { type: '页面', title: '自检复习', href: '/review/', hint: '到期卡与错题' },
  { type: '页面', title: '术语库', href: '/glossary/', hint: '按书查术语' },
  { type: '页面', title: '方法库', href: '/methods/', hint: '可执行方法卡' },
  { type: '页面', title: '全文搜索', href: '/search/', hint: '按关键词检索' },
];

let ui = null;          // { root, input, list }
let index = null;       // { entries: [...] }
let books = new Map();  // slug -> manifest book
let lastFocus = null;
let current = [];
let active = 0;
let loading = null;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function withC(url) {
  const c = new URLSearchParams(location.search).get('c');
  if (!c) return url;
  return `${url}${url.includes('?') ? '&' : '?'}c=${encodeURIComponent(c)}`;
}

function hrefOf(entry) {
  const book = books.get(entry.book);
  const hasUnits = book && book.hasUnits !== undefined ? book.hasUnits : !!(book && book.hasLearnkb);
  if (entry.type === 'unit' && hasUnits) {
    const id = entry.unitId || String(entry.anchor || '').replace(/^unit-/, '');
    return withC(`/book/${entry.book}/read/#${id}`);
  }
  if (entry.type === 'method') return withC(`/methods/?m=${encodeURIComponent(entry.anchor || '')}`);
  if (entry.type === 'glossary' && entry.anchor) return withC(`/glossary/#${entry.anchor}`);
  return withC(`/book/${entry.book}/#${entry.anchor || ''}`);
}

function buildDom() {
  const root = document.createElement('div');
  root.className = 'cmdk';
  root.hidden = true;
  root.innerHTML = `
    <div class="cmdk-panel" role="dialog" aria-modal="true" aria-label="快速跳转">
      <input class="cmdk-input" type="text" autocomplete="off" spellcheck="false"
        placeholder="搜索书、讲次、术语、方法，或输入关键词…" aria-label="搜索内容">
      <ul class="cmdk-list" role="listbox"></ul>
      <div class="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>↵</kbd> 打开</span><span><kbd>esc</kbd> 关闭</span></div>
    </div>`;
  root.addEventListener('mousedown', (e) => {
    if (e.target === root) close();
  });
  document.body.appendChild(root);
  const input = root.querySelector('.cmdk-input');
  const list = root.querySelector('.cmdk-list');
  input.addEventListener('input', () => render(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); openActive(); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  list.addEventListener('click', (e) => {
    const li = e.target.closest('.cmdk-item');
    if (li) location.href = li.dataset.href;
  });
  list.addEventListener('mousemove', (e) => {
    const li = e.target.closest('.cmdk-item');
    if (!li) return;
    const i = Number(li.dataset.i);
    if (Number.isInteger(i) && i !== active) {
      active = i;
      paintActive();
    }
  });
  return { root, input, list };
}

async function loadData() {
  if (index) return;
  if (loading) return loading;
  loading = (async () => {
    const [manifest, data] = await Promise.all([
      fetch('/data/manifest.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      fetch('/data/search-index.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
    ]);
    (manifest?.books || []).forEach((b) => books.set(b.slug, b));
    index = data && Array.isArray(data.entries) ? data : { entries: [] };
  })().finally(() => { loading = null; });
  return loading;
}

function score(entry, terms) {
  const title = String(entry.title || '').toLowerCase();
  const body = String(entry.body || '').toLowerCase();
  const hay = `${title}\n${body}`;
  if (!terms.every((t) => hay.includes(t))) return -1;
  let s = 0;
  for (const t of terms) {
    if (title.startsWith(t)) s += 100;
    else if (title.includes(t)) s += 50;
    if (body.includes(t)) s += 5;
  }
  return s;
}

function render(q) {
  if (!ui) return;
  const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) {
    current = QUICK.slice();
  } else {
    const hits = [];
    for (const e of index.entries) {
      const s = score(e, terms);
      if (s < 0) continue;
      hits.push({ entry: e, s });
    }
    hits.sort((a, b) => b.s - a.s || String(a.entry.title).length - String(b.entry.title).length);
    current = hits.slice(0, 8).map(({ entry }) => ({
      type: TYPE_LABEL[entry.type] || entry.type,
      title: entry.title || '(无标题)',
      hint: entry.bookTitle || '',
      href: hrefOf(entry),
    }));
  }
  active = 0;
  if (!current.length) {
    ui.list.innerHTML = `<li class="cmdk-empty">没有匹配结果，换个词试试</li>`;
    return;
  }
  ui.list.innerHTML = current.map((it, i) => `
    <li class="cmdk-item" role="option" data-i="${i}" data-href="${esc(it.href)}" aria-selected="${i === 0}">
      <span class="k">${esc(it.type)}</span>
      <span class="t">${esc(it.title)}</span>
      <span class="k">${esc(it.hint || '')}</span>
    </li>`).join('');
}

function paintActive() {
  if (!ui) return;
  ui.list.querySelectorAll('.cmdk-item').forEach((li) => {
    const on = Number(li.dataset.i) === active;
    li.setAttribute('aria-selected', String(on));
    if (on) li.scrollIntoView({ block: 'nearest' });
  });
}

function move(step) {
  if (!current.length) return;
  active = (active + step + current.length) % current.length;
  paintActive();
}

function openActive() {
  const it = current[active];
  if (it) location.href = it.href;
}

async function open() {
  lastFocus = document.activeElement;
  if (!ui) ui = buildDom();
  ui.root.hidden = false;
  ui.input.value = '';
  ui.list.innerHTML = `<li class="cmdk-empty">正在加载索引…</li>`;
  ui.input.focus();
  try {
    await loadData();
    if (!ui.root.hidden) render('');
  } catch {
    if (ui) ui.list.innerHTML = `<li class="cmdk-empty">索引加载失败，请刷新后重试</li>`;
  }
}

function close() {
  if (!ui || ui.root.hidden) return;
  ui.root.hidden = true;
  if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
}

function toggle() {
  if (!ui || ui.root.hidden) open();
  else close();
}

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    toggle();
  } else if (e.key === 'Escape') {
    close();
  }
});

// 顶栏搜索按钮入口（点击打开命令面板）
document.addEventListener('click', (e) => {
  if (!e.target || !e.target.closest) return;
  const btn = e.target.closest('[data-cmdk-open]');
  if (!btn) return;
  e.preventDefault();
  open();
});
