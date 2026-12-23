// progress-store.js — 阅读进度（localStorage，按 slug + unitId）
// 与自检记录分开存：阅读进度跟书稿版本走，生命周期和调度记录不同。

const KEY = 'knowledge-learning-assistant-portal-progress:v1';

let memo = null;      // 解析后的状态；滚动监听会频繁读，避免反复 JSON.parse
let persist = null;   // null=未探测；true/false=localStorage 是否可写

function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function blank() {
  return { v: 1, updatedAt: '', books: {} };
}

function canPersist() {
  if (persist !== null) return persist;
  try {
    const probe = `${KEY}:probe`;
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    persist = true;
  } catch {
    persist = false;
  }
  return persist;
}

function load() {
  if (memo) return memo;
  if (!canPersist()) {
    memo = blank();
    return memo;
  }
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || raw.v !== 1 || typeof raw.books !== 'object' || !raw.books) {
      memo = blank();
    } else {
      memo = raw;
    }
  } catch {
    memo = blank();
  }
  return memo;
}

function save(state) {
  memo = state;
  if (!canPersist()) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function ensureBook(state, slug) {
  if (!state.books[slug]) state.books[slug] = { units: {}, last: null };
  if (!state.books[slug].units) state.books[slug].units = {};
  return state.books[slug];
}

export function persistAvailable() {
  return canPersist();
}

export function getUnit(slug, unitId) {
  const book = load().books[slug];
  return (book && book.units && book.units[unitId]) || null;
}

// 打开单元：只更新「最后位置」，不改完成状态
export function markOpen(slug, unitId) {
  if (!slug || !unitId) return;
  const state = load();
  const book = ensureBook(state, slug);
  const unit = book.units[unitId] || (book.units[unitId] = { pct: 0, done: false, at: '' });
  unit.at = todayStr();
  book.last = { id: unitId, at: unit.at, ts: Date.now() };
  state.updatedAt = unit.at;
  save(state);
}

// 完成单元：写 100% 并记录时间；返回是否发生了状态变化
export function markDone(slug, unitId) {
  if (!slug || !unitId) return false;
  const state = load();
  const book = ensureBook(state, slug);
  const unit = book.units[unitId] || (book.units[unitId] = { pct: 0, done: false, at: '' });
  if (unit.done) return false;
  unit.done = true;
  unit.pct = 100;
  unit.at = todayStr();
  book.last = { id: unitId, at: unit.at, ts: Date.now() };
  state.updatedAt = unit.at;
  save(state);
  return true;
}

export function bookSummary(slug, unitIds = []) {
  const book = load().books[slug];
  const units = (book && book.units) || {};
  const doneIds = unitIds.filter((id) => units[id] && units[id].done);
  return {
    done: doneIds.length,
    total: unitIds.length,
    doneIds,
    lastId: (book && book.last && book.last.id) || '',
    lastAt: (book && book.last && book.last.at) || '',
  };
}

// 全局最近一次打开的书与单元：首页「继续阅读」用
export function latestBook() {
  const state = load();
  let best = null;
  for (const [slug, book] of Object.entries(state.books)) {
    const last = book && book.last;
    if (!last || !last.id) continue;
    if (!best || (last.ts || 0) > (best.ts || 0)) {
      best = { slug, unitId: last.id, at: last.at || '', ts: last.ts || 0 };
    }
  }
  return best;
}
