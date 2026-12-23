// review-store.js — 自检复习状态（仅本浏览器，零后端）
// 独立 key，绝不写原生书的 -mistakes / -notes / -reader-profile
// 键：卡片 id（<slug>::<unit>::<type>::<anchor>，由构建期内容锚点生成，跨重建稳定）
// 记录：{ slug, s: again|hard|good, due: YYYY-MM-DD, n: 连对次数, lapses, last }

const KEY = 'knowledge-learning-assistant-portal-review:v1';
const GOOD_STEPS = [1, 3, 7, 14, 30, 60];
const HARD_STEP = 3;
const AGAIN_STEP = 1;

let memoryStore = null;
let available = null;

function canPersist() {
  if (available !== null) return available;
  try {
    window.localStorage.setItem('__review_probe__', '1');
    window.localStorage.removeItem('__review_probe__');
    available = true;
  } catch {
    available = false;
  }
  return available;
}

function emptyState() {
  return { v: 1, updatedAt: '', cards: {} };
}

// 存储损坏（JSON 解析失败或 v 不匹配）时静默重建为空状态，不阻塞进入复习
function load() {
  if (!canPersist()) return memoryStore || (memoryStore = emptyState());
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== 1 || typeof parsed.cards !== 'object' || !parsed.cards) return emptyState();
    return parsed;
  } catch {
    return emptyState();
  }
}

function write(state) {
  if (!canPersist()) {
    memoryStore = state;
    return false;
  }
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    // 配额满 / 隐私模式：降级为内存态，页面顶部提示本次进度不会保存
    memoryStore = state;
    return false;
  }
}

function pad(n) {
  return String(n).padStart(2, '0');
}

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(dateStr, days) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return todayStr(dt);
}

export function slugOfCard(card) {
  return String(card && card.id ? card.id : '').split('::')[0];
}

export function get(id) {
  return load().cards[id] || null;
}

export function isDue(id, today = todayStr()) {
  const rec = get(id);
  return !!rec && (rec.due || '') <= today;
}

// 三档自评：good 走 [1,3,7,14,30,60] 天，hard 固定 +3 且连对次数不动，again 归零次日
export function grade(card, rating) {
  const state = load();
  const prev = state.cards[card.id] || {};
  const today = todayStr();
  const n = prev.n || 0;
  let next;
  if (rating === 'good') {
    next = { s: 'good', due: addDays(today, GOOD_STEPS[Math.min(n, GOOD_STEPS.length - 1)]), n: n + 1, lapses: prev.lapses || 0 };
  } else if (rating === 'hard') {
    next = { s: 'hard', due: addDays(today, HARD_STEP), n, lapses: prev.lapses || 0 };
  } else {
    next = { s: 'again', due: addDays(today, AGAIN_STEP), n: 0, lapses: (prev.lapses || 0) + 1 };
  }
  state.cards[card.id] = { slug: slugOfCard(card), ...next, last: today };
  state.updatedAt = today;
  write(state);
  return state.cards[card.id];
}

// 以「日期 + 卡片 id」为种子做稳定打散：同一天多次进入顺序一致
function seededKey(id, seed) {
  let h = 2166136261;
  const s = `${seed}|${id}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle(list, seed) {
  return list
    .map((card) => ({ card, k: seededKey(card.id, seed) }))
    .sort((a, b) => a.k - b.k || (a.card.id < b.card.id ? -1 : 1))
    .map((x) => x.card);
}

export function matchesFilter(card, opts = {}) {
  if (opts.slug && slugOfCard(card) !== opts.slug) return false;
  if (opts.unit && card.unit !== opts.unit) return false;
  if (opts.type && card.type !== opts.type) return false;
  return true;
}

export function clampSessionSize(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 1 || v > 50) return 20;
  return Math.round(v);
}

/**
 * 组一次会话：到期卡优先（越早到期越靠前），不足 n 张时按传入顺序（book → unit → 卡型优先级）
 * 补未评过的新卡，最后按当天日期做一次确定性打散。
 */
export function pickSession(cards, opts = {}) {
  const size = clampSessionSize(opts.n);
  const today = opts.today || todayStr();
  const state = load();
  const pool = (cards || []).filter((c) => matchesFilter(c, opts));

  // 只练错题：最近一次评为 again 的卡，按 lapses 降序、last 升序，不受到期日限制
  if (opts.wrong) {
    const wrong = pool.filter((c) => {
      const r = state.cards[c.id];
      return !!r && r.s === 'again';
    });
    wrong.sort((a, b) => {
      const ra = state.cards[a.id];
      const rb = state.cards[b.id];
      if ((ra.lapses || 0) !== (rb.lapses || 0)) return (rb.lapses || 0) - (ra.lapses || 0);
      const la = ra.last || '';
      const lb = rb.last || '';
      return la < lb ? -1 : la > lb ? 1 : a.id < b.id ? -1 : 1;
    });
    return wrong.slice(0, size);
  }

  const due = [];
  const fresh = [];
  for (const c of pool) {
    const rec = state.cards[c.id];
    if (!rec) fresh.push(c);
    else if ((rec.due || '') <= today) due.push(c);
  }
  // force：忽略间隔，把已评过的卡也拉进来（连对次数最少、到期最早的优先）
  if (opts.force) {
    for (const c of pool) if (state.cards[c.id] && due.indexOf(c) < 0) due.push(c);
  }
  due.sort((a, b) => {
    const ra = state.cards[a.id];
    const rb = state.cards[b.id];
    if ((ra.n || 0) !== (rb.n || 0)) return (ra.n || 0) - (rb.n || 0);
    const da = ra.due || '';
    const db = rb.due || '';
    return da < db ? -1 : da > db ? 1 : a.id < b.id ? -1 : 1;
  });

  const picked = due.slice(0, size);
  if (picked.length < size) picked.push(...fresh.slice(0, size - picked.length));
  return seededShuffle(picked, today);
}

// D6 抽检：只在「已连对 ≥2 且未到期」的旧卡里抽，防一路点「说清了」把卡永久刷掉
export function pickAudit(slug, exclude = [], today = todayStr()) {
  const state = load();
  const cands = Object.entries(state.cards)
    .filter(([id, r]) => (r.n || 0) >= 2 && (r.due || '') > today && !exclude.includes(id) && (!slug || r.slug === slug))
    .map(([id]) => id)
    .sort();
  if (!cands.length) return null;
  return cands[seededKey('audit', today) % cands.length];
}

// 全部由本地状态算，不 fetch 任何 review 数据文件（首页 payload 零增长）
// validIds：当前索引里仍存在的卡片 id 集合；传入时孤儿记录不参与计数（不删，书加回来还能接上）
export function stats(validIds = null) {
  const state = load();
  const today = todayStr();
  const byBook = {};
  let total = 0;
  let due = 0;
  let mastered = 0;
  let lapses = 0;
  let wrong = 0;
  for (const [id, rec] of Object.entries(state.cards)) {
    if (validIds && !validIds.has(id)) continue;
    total++;
    const slug = rec.slug || '';
    if (!byBook[slug]) byBook[slug] = { total: 0, due: 0, mastered: 0, lapses: 0, wrong: 0 };
    const b = byBook[slug];
    b.total++;
    if ((rec.due || '') <= today) { b.due++; due++; }
    if ((rec.n || 0) >= 2) { b.mastered++; mastered++; }
    if (rec.lapses) { b.lapses += rec.lapses; lapses += rec.lapses; }
    if (rec.s === 'again') { b.wrong++; wrong++; }
  }
  return { total, due, mastered, lapses, wrong, byBook };
}

// 会话结束展示「下一次到期日期」：今天之后最近的到期日（可限定只算当前仍存在的卡）
export function nextDueDate(validIds = null, today = todayStr()) {
  const state = load();
  let min = '';
  for (const [id, rec] of Object.entries(state.cards)) {
    if (validIds && !validIds.has(id)) continue;
    const d = rec.due || '';
    if (d > today && (!min || d < min)) min = d;
  }
  return min;
}

// 当前索引里仍存在的卡片 id 集合；旧索引缺少 cardKeys 时返回 null，对账自动跳过
export function validIdsOf(index) {
  const books = index && Array.isArray(index.books) ? index.books : [];
  if (!books.length || books.some((b) => !Array.isArray(b.cardKeys))) return null;
  const ids = new Set();
  for (const b of books) {
    for (const key of b.cardKeys) ids.add(`${b.slug}::${key}`);
  }
  return ids;
}

// 单条记录：给试卷页展示「下次到期」用，不参与计数
export function recordOf(id) {
  return load().cards[id] || null;
}

// 孤儿记录：本地有、当前索引里已经没有的卡片 id
export function orphanIds(validIds = null) {
  if (!validIds) return [];
  const state = load();
  return Object.keys(state.cards).filter((id) => !validIds.has(id)).sort();
}

// 只删孤儿，保留仍存在的卡；返回删除条数
export function pruneOrphans(validIds = null) {
  if (!validIds) return 0;
  const state = load();
  const dead = Object.keys(state.cards).filter((id) => !validIds.has(id));
  if (!dead.length) return 0;
  for (const id of dead) delete state.cards[id];
  state.updatedAt = todayStr();
  write(state);
  return dead.length;
}

export function reset() {
  memoryStore = emptyState();
  if (canPersist()) {
    try { window.localStorage.removeItem(KEY); } catch {}
  }
}

export function persistAvailable() {
  return canPersist();
}
