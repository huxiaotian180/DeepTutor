// review.js — 自检复习（列表 / 会话 同页）
// 列表：/review/；会话：/review/?slug=<slug>[&unit=][&type=][&n=][&force=1]
// 搜索会话：/review/?q=<关键词>[&slug=<slug>]（只练题干/答案命中的卡，最多 20 张）
// 数据来源：/data/review-index.json（计数与入口）+ /data/review/<slug>.json（本次会话的书）
// 设计纪律：不引 marked、不解析 Markdown，答案一律纯文本 + pre-wrap（D7），断网也能用

import {
  grade, pickSession, pickAudit, stats, nextDueDate,
  orphanIds, pruneOrphans, reset, persistAvailable, validIdsOf,
} from './review-store.js';
import { openEvidence } from './evidence-drawer.js';
import { mountCollectionSwitch, pickCollection, requestedCollectionId } from './collection-scope.js';

const $ = (id) => document.getElementById(id);

const TYPE_LABEL = {
  cloze: '术语填空', recall: '段落复述', apply: '框架应用', boundary: '边界承认',
  'exam-term': '名词解释', 'exam-short': '简答', 'exam-essay': '论述',
};
const TYPE_TIP = {
  cloze: '从原文里挖掉术语，先补回来',
  recall: '合上原文，把这一段说一遍',
  apply: '只给情境，说出用哪个框架',
  boundary: '作者自己承认的失效条件',
  'exam-term': '模拟试卷的名词解释，答案是要点转述',
  'exam-short': '模拟试卷的简答，先自己说再对照参考答案',
  'exam-essay': '模拟试卷的论述，按要点组织答案',
};
const RATING_LABEL = { again: '没答上', hard: '勉强', good: '说清了' };

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 4.3：卡片没有 pages（无 learnkb / 页码解析失败）时不渲染入口
function pageRange(pages) {
  return pages.length > 1 ? `第${pages[0]}–${pages[pages.length - 1]}页` : `第${pages[0]}页`;
}

function srcButton(card) {
  const pages = Array.isArray(card.pages) ? card.pages : [];
  if (!pages.length) return '';
  const label = pages.length > 1 ? `P${pages[0]}–${pages[pages.length - 1]}` : `P${pages[0]}`;
  return `<button class="ev-trigger src-open" type="button" data-src-page="${pages[0]}">看原文 ${label}</button>`;
}

// 高亮源优先用原文引文（构建期从 claim.evidence[].quote 取出）：
// 卡片答案是改写句，逐字命中率只有 2%，引文折叠空白后能到 99%。
// 兜底：答案里第一条足够长的文字（太短的条目没有辨识度）。
function highlightText(card) {
  if (card.quote) return card.quote;
  const ans = Array.isArray(card.answer) ? card.answer : [];
  return ans.find((a) => String(a || '').trim().length >= 8) || '';
}

async function fetchJson(url) {
  // 数据文件不带版本号，禁掉浏览器启发式缓存，保证重建后首屏就是新卡
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function query() {
  const p = new URLSearchParams(window.location.search);
  return {
    slug: p.get('slug') || '',
    unit: p.get('unit') || '',
    type: TYPE_LABEL[p.get('type')] ? p.get('type') : '',
    n: p.get('n') || '',
    force: p.get('force') === '1',
    random: p.get('random') === '1',
    wrong: p.get('wrong') === '1',
    keyword: (p.get('q') || '').trim(),
    c: p.get('c') || '',
  };
}

function storeNotice() {
  return persistAvailable()
    ? ''
    : '<div class="store-notice">浏览器禁用了本地存储，本次进度不会保存（刷新即丢）。</div>';
}

// ---------- 列表页 ----------

function bookRow(book, st) {
  const mine = (st.byBook || {})[book.slug] || { due: 0, total: 0, mastered: 0 };
  const due = mine.due || 0;
  const learned = mine.total || 0;
  const slug = encodeURIComponent(book.slug);
  // 无到期时也给出可执行动作；实际题量可能少于 20，文案按本次能练到的张数写
  const batch = due > 0 ? Math.min(due, 50) : Math.min(20, book.cards);
  const href = withCP(due > 0
    ? `/review/?slug=${slug}&n=${batch}`
    : `/review/?slug=${slug}&force=1&n=${batch}`);
  const action = due > 0 ? `${batch} 张到期 →` : `练 ${batch} 张 →`;
  return `
  <li class="review-book" data-slug="${escapeHtml(book.slug)}"${listBookFilter && book.slug !== listBookFilter ? ' hidden' : ''}>
    <a class="review-book-link" href="${href}">
      <div class="rb-main">
        <h3>${escapeHtml(book.title)}</h3>
        <div class="rb-meta">${book.units} 个单元 · 已学 ${learned} / ${book.cards} 张${mine.mastered ? ` · 连对 ${mine.mastered} 张` : ''}${book.exam ? ` · 试卷 ${book.exam.questions} 题 / ${book.exam.points} 分` : ''}</div>
      </div>
      <span class="rb-action">${action}</span>
    </a>
    ${book.exam ? `<a class="rb-paper" href="${withCP(`/exam/?book=${slug}`)}">整套试卷 →</a>` : ''}
  </li>`;
}

// ---------- 列表页搜索：关键词 + 限定书，命中后直接开练 ----------

const findCache = new Map(); // slug -> Promise<cards[]>；'' 表示跨书

// 列表与搜索共用同一份索引请求，避免首屏重复拉 review-index.json
let liveIds = null; // 当前索引里仍存在的卡片 id 集合，供结束页「下次到期」对账
let indexPromise = null;
let listBookFilter = ''; // 「限定某本书」同时约束下方书单，空值表示全部
let collection = null;   // 当前一级集合：计数、卡池、随机抽卡都按它收敛
let scopeSet = null;
const withC = () => (collection ? `c=${encodeURIComponent(collection.id)}` : '');
function withCP(url) {
  return collection ? `${url}${url.includes('?') ? '&' : '?'}c=${encodeURIComponent(collection.id)}` : url;
}

// 筛选状态写进地址栏（?book=<slug>）：刷新、分享链接后仍是同一本书
function syncBookParam() {
  const url = new URL(window.location.href);
  if (listBookFilter) url.searchParams.set('book', listBookFilter);
  else url.searchParams.delete('book');
  history.replaceState(null, '', url);
}

function loadIndex() {
  if (!indexPromise) indexPromise = fetchJson('/data/review-index.json').catch(() => null);
  return indexPromise;
}

function kwTerms(s) {
  return String(s || '').toLowerCase().split(/\s+/).filter(Boolean);
}

// 只搜「卡面」文字：题干、答案、单元名、出处。
// 不搜原文全文——那会让「匹配」变成原文里出现过的词，与实际能练的卡对不上。
function cardMatchesKw(card, terms) {
  if (!terms.length) return false;
  const hay = [card.prompt, card.unitTitle, card.source, ...(card.answer || [])]
    .join('\n').toLowerCase();
  return terms.every((t) => hay.includes(t));
}

function findHref(kw, slug) {
  const p = new URLSearchParams({ q: kw });
  if (slug) p.set('slug', slug);
  if (collection) p.set('c', collection.id);
  return `/review/?${p.toString()}&force=1`;
}

function loadFindCards(slug) {
  if (!findCache.has(slug)) {
    const p = (async () => {
      const index = await loadIndex();
      const books = index && Array.isArray(index.books)
        ? index.books.filter((b) => b.cards > 0 && (!scopeSet || scopeSet.has(b.slug)) && (!slug || b.slug === slug))
        : [];
      const packs = await Promise.all(
        books.map((b) => fetchJson(`/data/review/${b.slug}.json`).catch(() => null)),
      );
      return packs.flatMap((pack) => (pack && Array.isArray(pack.cards) ? pack.cards : []));
    })();
    findCache.set(slug, p);
  }
  return findCache.get(slug);
}

function initFind(index) {
  const input = $('rf-input');
  const select = $('rf-book');
  const meta = $('rf-meta');
  const go = $('rf-go');
  if (!input || !select || !meta || !go) return;

  let pool = [];
  let loadedScope = null;
  let seq = 0;

  const render = () => {
    const kw = input.value.trim();
    const terms = kwTerms(kw);
    if (!terms.length) {
      meta.textContent = `输入关键词，从 ${index.total} 张卡里找`;
      go.hidden = true;
      return;
    }
    if (select.value !== loadedScope) return; // 换书后卡池还没加载完，等 load() 再算
    const hits = pool.filter((c) => cardMatchesKw(c, terms));
    if (!hits.length) {
      meta.textContent = `没有含「${kw}」的卡，换个更短的词试试`;
      go.hidden = true;
      return;
    }
    const size = Math.min(20, hits.length);
    meta.textContent = size < hits.length
      ? `匹配 ${hits.length} 张 · 本次先练 ${size} 张`
      : `匹配 ${hits.length} 张 · 只练这 ${size} 张`;
    go.hidden = false;
    go.textContent = size < hits.length ? `先练 ${size} 张 →` : '开始练 →';
    go.href = findHref(kw, select.value);
  };

  const load = async () => {
    const slug = select.value;
    // 已经加载过当前范围：不重复请求，直接按现有卡池重算
    if (slug === loadedScope) { render(); return; }
    const my = ++seq;
    go.hidden = true;
    meta.textContent = '正在找…';
    const cards = await loadFindCards(slug);
    if (my !== seq) return;
    pool = cards;
    loadedScope = slug;
    render();
  };

  input.addEventListener('input', () => {
    // 首次输入才拉卡包：首屏不再预取全站 449KB
    if (select.value === loadedScope) render();
    else load();
  });
  select.addEventListener('change', () => {
    // 同一控件也约束下方书单：选中某本只留该书一行，选「全部书」恢复
    listBookFilter = select.value;
    document.querySelectorAll('.review-book').forEach((li) => {
      li.hidden = !!listBookFilter && li.dataset.slug !== listBookFilter;
    });
    syncBookParam();
    load();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !go.hidden) {
      e.preventDefault();
      go.click();
    }
  });

  // 只显示引导文案，不发卡包请求；等用户真正搜索或换书再加载
  render();
}

async function renderList() {
  const [index, manifest] = await Promise.all([
    loadIndex(),
    fetchJson('/data/manifest.json').catch(() => null),
  ]);
  const main = $('review-main');

  if (!index || !index.books || !index.books.length) {
    main.innerHTML = `
      <div class="review-empty">
        <div class="big">暂无自检卡</div>
        <div class="tip">在书的根目录放入 exam.md 后重新构建，就会自动生成试卷卡与整套试卷。</div>
      </div>`;
    return;
  }

  // 一级作用域：计数、卡池、随机抽卡都只覆盖当前系列
  collection = pickCollection(manifest, requestedCollectionId());
  scopeSet = collection ? new Set(collection.books || []) : null;
  const scopedIndex = {
    ...index,
    books: index.books.filter((b) => !scopeSet || scopeSet.has(b.slug)),
  };
  scopedIndex.total = scopedIndex.books.reduce((n, b) => n + (b.cards || 0), 0);
  if (!scopedIndex.books.length) {
    main.innerHTML = `
      <div class="collection-switch" id="collection-switch" hidden></div>
      <div class="review-empty">
        <div class="big">这个系列暂无自检卡</div>
        <div class="tip">在系列内的书里放入 exam.md 后重新构建，就会生成自检卡。</div>
        <a class="btn-ghost" href="/">返回书架</a>
      </div>`;
    mountCollectionSwitch($('collection-switch'), manifest, collection?.id || '');
    return;
  }

  const validIds = validIdsOf(scopedIndex);
  liveIds = validIds;
  const st = stats(validIds);
  const totalCards = scopedIndex.total;
  const scopeLabel = collection ? collection.title : '全站';
  // 当前作用域的卡可能不足 20 张：随机抽卡数按实际卡量收敛
  const quickBatch = Math.min(20, totalCards);
  const unseen = Math.max(0, totalCards - st.total);
  const nd = nextDueDate(validIds);
  const orphans = orphanIds(validIds).length;
  const cleared = st.due === 0 && st.total > 0;
  // 「今日」只统计已排期的到期卡；没练过的卡必须单独说出来，否则「清完了」会骗人
  const headline = st.due > 0
    ? `今日到期 <b>${st.due}</b> 张`
    : cleared
      ? (unseen > 0 ? '今日到期已清' : '今天的卡都清完了')
      : `${scopeLabel} 共 ${totalCards} 张自检卡`;
  const subline = st.due > 0
    ? (unseen > 0
      ? `另有 ${unseen} 张还没练过 · 已掌握 ${st.mastered} 张`
      : `已掌握 ${st.mastered} 张 · 共 ${totalCards} 张`)
    : cleared
      ? (unseen > 0
        ? `还有 ${unseen} 张没练过 · 已掌握 ${st.mastered} 张${nd ? ` · 下次到期 ${nd.slice(5)}` : ''}`
        : `已开始 ${st.total} 张 · 已掌握 ${st.mastered} 张${nd ? ` · 下次到期 ${nd.slice(5)}` : ''}`)
      : `按书开始，或先随机抽 ${quickBatch} 张试试`;
  // 会话单次上限 50：到期更多时先排 50，文案不能写成全部
  const dueN = Math.min(st.due, 50);
  const primaryHref = st.due > 0
    ? `/review/?random=1&n=${dueN}${withC() ? `&${withC()}` : ''}`
    : `/review/?random=1&force=1&n=${quickBatch}${withC() ? `&${withC()}` : ''}`;
  const primaryLabel = st.due > 0
    ? (st.due > dueN ? `先复习到期 ${dueN} 张 →` : `复习到期 ${dueN} 张 →`)
    : cleared
      ? `继续练 ${quickBatch} 张 →`
      : `随机抽 ${quickBatch} 张 →`;

  const compact = (manifest && manifest.books ? manifest.books : [])
    .filter((b) => (!scopeSet || scopeSet.has(b.slug)) && !scopedIndex.books.some((x) => x.slug === b.slug));

  // 从 URL 恢复筛选；书已下架或参数非法时回退到「全部书」并清掉参数
  const bookParam = new URLSearchParams(window.location.search).get('book') || '';
  const restored = scopedIndex.books.some((b) => b.slug === bookParam) ? bookParam : '';
  if (restored !== listBookFilter || bookParam) {
    listBookFilter = restored;
    syncBookParam();
  }
  // 行始终全量渲染，仅按筛选切换 hidden：否则 URL 带筛选时首次只生成一行，
  // 之后切回「全部书」没有行可以恢复
  const listBooks = scopedIndex.books;

  main.innerHTML = `
    <div class="collection-switch" id="collection-switch" hidden></div>
    <section class="home-hero review-hero">
      <h1>读完了，不等于学会了</h1>
      <p class="subtitle">来自每本书的模拟试卷：名词解释、简答、论述。先自己说，再对照参考答案，按间隔重复安排复习。</p>
    </section>

    ${storeNotice()}

    <section class="review-today">
      <div>
        <h2 class="rt-headline">${headline}</h2>
        <p class="rt-sub">${subline}</p>
      </div>
      <div class="rt-actions">
        <a class="btn-primary" href="${primaryHref}">${primaryLabel}</a>
        ${st.wrong > 0 ? `<a class="btn-ghost" href="/review/?random=1&wrong=1&n=${Math.min(st.wrong, 50)}${withC() ? `&${withC()}` : ''}">只练错题 ${st.wrong} 张 →</a>` : ''}
      </div>
    </section>

    <section class="review-find" aria-label="搜索自检卡">
      <div class="rf-bar">
        <input type="search" id="rf-input" placeholder="搜题干、答案里的词，如「锚定」" aria-label="搜索自检卡" autocomplete="off">
        <select id="rf-book" aria-label="限定某本书">
          <option value="">全部书</option>
          ${scopedIndex.books.map((b) => `<option value="${escapeHtml(b.slug)}"${b.slug === listBookFilter ? ' selected' : ''}>${escapeHtml(b.title)}</option>`).join('')}
        </select>
        <a class="btn-primary rf-go" id="rf-go" href="/review/" hidden>开始练 →</a>
      </div>
      <div class="rf-meta" id="rf-meta" aria-live="polite" aria-atomic="true"></div>
    </section>

    <section class="section">
      <ul class="review-books">${listBooks.map((b) => bookRow(b, st)).join('')}</ul>
    </section>

    ${compact.length ? `
    <section class="section">
      <h2 class="section-title">精简包 <span class="count">${compact.length} 本</span></h2>
      <ul class="review-compact">
        ${compact.map((b) => `
        <li>《${escapeHtml(b.title)}》没有 exam.md，暂无自检卡 ·
          <a href="${escapeHtml(b.paths.html)}" target="_blank" rel="noopener">打开原生 HTML</a></li>`).join('')}
      </ul>
    </section>` : ''}

    <section class="section progress-manage">
      <h2 class="section-title">进度管理</h2>
      <div class="pm-actions">
        ${orphans ? `<button type="button" class="btn-ghost" id="pm-clean">清理 ${orphans} 条失效进度</button>` : ''}
        <button type="button" class="btn-ghost pm-danger" id="pm-clear">清空进度</button>
      </div>
      <p class="pm-meta" id="pm-meta" aria-live="polite">${orphans
        ? `有 ${orphans} 条进度对应的卡片已不在当前书目，计数时已排除。`
        : ''}</p>
    </section>
  `;

  // 切换器必须放在 main.innerHTML 之后挂载，否则会被整块重建清掉
  mountCollectionSwitch($('collection-switch'), manifest, collection?.id || '');

  initFind(scopedIndex);
  initProgressTools(validIds, orphans);
}

// 进度管理：清理失效 / 清空
function initProgressTools(validIds, orphans) {
  const cleanBtn = $('pm-clean');
  if (cleanBtn && orphans) {
    cleanBtn.addEventListener('click', async () => {
      if (!window.confirm(`删除 ${orphans} 条已不存在的卡片记录？`)) return;
      const n = pruneOrphans(validIds);
      await renderList();
      const next = $('pm-meta');
      if (next) next.textContent = `已清理 ${n} 条失效进度`;
    });
  }

  const clearBtn = $('pm-clear');
  if (clearBtn) {
    clearBtn.addEventListener('click', async () => {
      if (!window.confirm('清空全部自检进度？此操作不可撤销。')) return;
      reset();
      await renderList();
      const next = $('pm-meta');
      if (next) next.textContent = '进度已清空';
    });
  }
}

// ---------- 会话 ----------

const session = {
  cards: [],
  pos: 0,
  revealed: new Set(),
  graded: new Set(),
  picked: {},
  audits: new Set(),
  sessionGraded: 0,
  tally: { good: 0, hard: 0, again: 0 },
  auditLapsed: 0,
  slug: '',
  title: '',
  allCards: [],
  size: 0,
  random: false,
  wrong: false,
  searchHref: '',
};

function currentCard() {
  return session.cards[session.pos] || null;
}

// 重渲染会清掉 DOM 与焦点：键盘用户不该每次评分都从顶栏重新 Tab
function focusAfterRender(selector = '.card-shell') {
  const el = document.querySelector(selector);
  if (el) el.focus({ preventScroll: true });
}

function isChoiceCard(card) {
  return !!card && Array.isArray(card.options) && card.options.length > 0;
}

function correctIndexOf(card) {
  if (typeof card.answerIndex === 'number') return card.answerIndex;
  return (card.options || []).findIndex((o) => o.correct);
}

// 选择题：未作答时四项同款；作答后正确项高亮、错选项标红、其余置灰
function optionRows(card) {
  const picked = session.picked[card.id];
  const answered = picked !== undefined;
  const ci = correctIndexOf(card);
  return (card.options || []).map((o, i) => {
    let cls = 'opt';
    if (answered) {
      if (i === ci) cls += ' is-correct';
      else if (i === picked) cls += ' is-wrong';
      else cls += ' is-dim';
    }
    return `<button class="${cls}" type="button" data-opt="${i}" ${answered ? 'disabled' : ''}>
      <span class="opt-key">${i + 1}</span>
      <span class="opt-text">${escapeHtml(o.text)}</span>
    </button>`;
  }).join('');
}

function answerRows(card) {
  const labels = Array.isArray(card.answerLabels) ? card.answerLabels : [];
  return (card.answer || []).map((text, i) => {
    const label = labels[i] || '';
    // 标签与正文相同时不重复显示（术语卡的定义可能缺失，此时答案就是术语本身）
    const head = label && label !== text ? `<b class="ans-label">${escapeHtml(label)}</b>` : '';
    return `<li>${head}<span class="ans-text">${escapeHtml(text)}</span></li>`;
  }).join('');
}

function renderSession() {
  const main = $('review-main');
  const card = currentCard();

  if (!card) {
    renderFinish();
    return;
  }

  const revealed = session.revealed.has(card.id);
  const isAudit = session.audits.has(card.id);
  const choice = isChoiceCard(card);
  const picked = choice ? session.picked[card.id] : undefined;
  const answered = choice ? picked !== undefined : revealed;
  const posText = `本次 ${Math.min(session.pos + 1, session.cards.length)} / ${session.cards.length}`;

  // 选择题：选项常驻、点选即判分，不出现三档评分条
  const answerBlock = `
      <div class="card-answer" id="card-answer" tabindex="-1" ${answered ? '' : 'hidden'}>
        <ol class="ans-list">${answerRows(card)}</ol>
        <div class="card-src">
          <span class="src-text">${escapeHtml(card.source)}</span>
          ${srcButton(card)}
          ${card.related && card.related.href ? `<a class="src-link related-link" href="${escapeHtml(card.related.href)}">另一侧：${escapeHtml(card.related.title || '')} →</a>` : ''}
          <a class="src-link" href="${escapeHtml(card.readHref)}">回到原文 →</a>
        </div>
      </div>`;
  const choiceBlock = `
      <div class="opt-list" id="opt-list">${optionRows(card)}</div>
      ${answerBlock}
      <button class="btn-primary next-btn" id="next-btn" type="button" ${answered ? '' : 'hidden'}>下一张 →</button>
      <div class="card-hint">${answered ? 'Enter / → 下一张 · ← 翻卡' : '1–4 选择 · ←/→ 翻卡'}</div>`;
  const openBlock = `
      <button class="btn-primary reveal-btn" id="reveal-btn" type="button" aria-controls="card-answer" aria-expanded="${revealed ? 'true' : 'false'}" ${revealed ? 'hidden' : ''}>看答案 · 空格</button>
      ${answerBlock}
      <div class="grade-bar" id="grade-bar" ${revealed ? '' : 'hidden'}>
        <button class="grade-btn again" data-rating="again" type="button" ${revealed ? '' : 'disabled'}>1 · 没答上</button>
        <button class="grade-btn hard" data-rating="hard" type="button" ${revealed ? '' : 'disabled'}>2 · 勉强</button>
        <button class="grade-btn good" data-rating="good" type="button" ${revealed ? '' : 'disabled'}>3 · 说清了</button>
      </div>
      <div class="card-hint">空格看答案 · 1/2/3 评分 · ←/→ 翻卡</div>`;

  main.innerHTML = `
    ${storeNotice()}
    <div class="session-shell">
    <section class="session-bar">
      <a class="back-link" href="${withCP('/review/')}">${session.random ? '← 回自检' : '← 换一本'}</a>
      <div class="session-book">${escapeHtml(session.title)} · ${escapeHtml(card.unitTitle)}</div>
      <div class="session-pos">${posText}</div>
    </section>

    <article class="card-shell" tabindex="-1" data-card="${escapeHtml(card.id)}" data-type="${escapeHtml(card.type)}" data-has-quote="${card.quote ? '1' : '0'}">
      <header class="card-head">
        <span class="type-badge type-${escapeHtml(card.type)}" title="${escapeHtml(TYPE_TIP[card.type] || '')}">${escapeHtml(TYPE_LABEL[card.type] || card.type)}</span>
        <span class="level-badge">${escapeHtml(card.level)}</span>
        ${isAudit ? '<span class="audit-badge">抽查 · 早该到期的</span>' : ''}
        <span class="card-unit-tag">${escapeHtml(card.unit)}</span>
      </header>

      <div class="card-prompt" id="card-prompt">${escapeHtml(card.prompt)}</div>

      ${choice ? choiceBlock : openBlock}
    </article>
    </div>
  `;

  bindSession();
}

function reveal() {
  const card = currentCard();
  if (!card || session.revealed.has(card.id)) return;
  // 选择题答案随点选展开，空格不参与判分
  if (isChoiceCard(card)) return;
  session.revealed.add(card.id);
  const ans = $('card-answer');
  const btn = $('reveal-btn');
  const bar = $('grade-bar');
  if (ans) ans.hidden = false;
  if (btn) btn.hidden = true;
  if (bar) {
    bar.hidden = false;
    bar.querySelectorAll('.grade-btn').forEach((b) => { b.disabled = false; });
  }
  // 揭示按钮被隐藏，焦点顺势落到答案区，读屏与键盘都不丢位置
  focusAfterRender('#card-answer');
}

// 评分的共同部分：写本地状态、累计统计、按节奏插抽检卡（选择题与非选择题共用）
function recordGrade(card, rating) {
  grade(card, rating);
  session.graded.add(card.id);
  session.tally[rating]++;
  session.sessionGraded++;

  if (session.audits.has(card.id) && rating === 'again') session.auditLapsed++;

  // D6：每 10 张插一张「连对 ≥2 且未到期」的旧卡，防一路点「说清了」
  if (session.sessionGraded % 10 === 0) {
    const id = pickAudit(session.slug, session.cards.map((c) => c.id));
    const auditCard = id && session.allCards.find((c) => c.id === id);
    if (auditCard) {
      session.cards.splice(session.pos + 1, 0, auditCard);
      session.audits.add(auditCard.id);
    }
  }
}

function rate(rating) {
  const card = currentCard();
  if (!card || !session.revealed.has(card.id)) return;
  // 翻回去看已评的卡时不重复计分，只推进
  if (session.graded.has(card.id)) {
    session.pos++;
    renderSession();
    focusAfterRender();
    return;
  }
  recordGrade(card, rating);

  session.pos++;
  renderSession();
  focusAfterRender();
}

// 选择题：点选即判分（对 → good，错 → again），停在本张等用户看解析
function chooseOption(i) {
  const card = currentCard();
  if (!isChoiceCard(card) || session.picked[card.id] !== undefined) return;
  const ci = correctIndexOf(card);
  if (ci < 0 || i < 0 || i >= card.options.length) return;
  session.picked[card.id] = i;
  session.revealed.add(card.id);
  recordGrade(card, i === ci ? 'good' : 'again');
  renderSession();
  focusAfterRender();
}

function nextCard() {
  session.pos++;
  renderSession();
  focusAfterRender();
}

function bindSession() {
  const revealBtn = $('reveal-btn');
  if (revealBtn) revealBtn.addEventListener('click', reveal);

  const bar = $('grade-bar');
  if (bar) {
    bar.querySelectorAll('.grade-btn').forEach((b) => {
      b.addEventListener('click', () => rate(b.dataset.rating));
    });
  }

  const optList = $('opt-list');
  if (optList) {
    optList.querySelectorAll('.opt').forEach((b) => {
      b.addEventListener('click', () => chooseOption(Number(b.dataset.opt)));
    });
  }

  const nextBtn = $('next-btn');
  if (nextBtn) nextBtn.addEventListener('click', nextCard);

  // D6：答案区就地展开原文，不跳页、不打断评分节奏
  document.querySelectorAll('.src-open').forEach((b) => {
    b.addEventListener('click', () => {
      const card = currentCard();
      if (!card) return;
      const pages = Array.isArray(card.pages) ? card.pages : [];
      openEvidence({
        slug: session.slug,
        pages,
        // 不写死 pages[0]：让抽屉在锚点集合内挑首个有实质内容的页（分部扉页只有标题）
        title: session.title,
        subtitle: `单元 ${card.unit} · PDF ${pageRange(pages)}`,
        claimText: highlightText(card),
        trigger: b,
      });
    });
  });
}

function step(delta) {
  const next = session.pos + delta;
  if (next < 0 || next >= session.cards.length) return;
  session.pos = next;
  renderSession();
  focusAfterRender();
}

function renderFinish() {
  const total = session.cards.length;
  const done = session.sessionGraded;
  const sub = session.tally.good + session.tally.hard + session.tally.again;
  const clearRate = sub ? Math.round((session.tally.good / sub) * 100) : 0;
  const next = nextDueDate(liveIds);
  const retryHref = session.searchHref
    ? session.searchHref
    : session.wrong
      ? `/review/?random=1&wrong=1&n=${session.size || 20}${withC() ? `&${withC()}` : ''}`
      : session.random
        ? `/review/?random=1&force=1&n=${session.size || 20}`
        : `/review/?slug=${encodeURIComponent(session.slug)}${session.size ? `&n=${session.size}` : ''}`;

  const skipped = Math.max(0, total - done);
  const finished = skipped === 0;
  const skipText = skipped > 0 ? ` · 跳过 ${skipped}` : '';
  const rateText = sub ? `已评里说清率 ${clearRate}%` : '没有评分记录';

  $('review-main').innerHTML = `
    <section class="finish-shell">
      ${finished ? '<div class="finish-mark">✓</div>' : ''}
      <h1>${finished ? `今日完成 ${done} / ${total}` : `本次已评 ${done} / ${total} 张`}</h1>
      <p class="finish-lede">说清 ${session.tally.good} · 勉强 ${session.tally.hard} · 没答上 ${session.tally.again}${skipText}（${rateText}）</p>
      ${session.auditLapsed ? `<p class="finish-warn">抽查失效 ${session.auditLapsed} 次 —— 这些卡按「没答上」重新计时了。</p>` : ''}
      <p class="finish-next">${next ? `下一次到期：<b>${escapeHtml(next)}</b>` : '这批卡还没有新的到期安排。'}</p>
      <div class="finish-actions">
        <a class="btn-primary" href="${retryHref}">再来一轮</a>
        <a class="btn-ghost" href="${withCP('/review/')}">${session.searchHref ? '重新搜' : '换一本'}</a>
        ${session.slug ? `<a class="btn-ghost" href="${withCP(`/book/${encodeURIComponent(session.slug)}/`)}">回到这本书</a>` : ''}
      </div>
    </section>
  `;
}

function renderEmpty(reason) {
  const q = query();
  const info = {
    unit: {
      title: '该单元暂无自检卡',
      tip: '这个单元在试卷里没有对应试题，换整本书试试。',
      href: `/review/?slug=${encodeURIComponent(q.slug)}`,
      label: '复习整本书',
    },
    type: {
      title: '这本书没有这种卡型的卡',
      tip: '卡型是按素材实际内容派生的，不强行凑数。',
      href: `/review/?slug=${encodeURIComponent(q.slug)}`,
      label: '看全部卡型',
    },
    notdue: {
      title: '这本书今天没有到期的卡',
      tip: '间隔重复的意义就是「不该复习的时候别复习」。',
      href: `/review/?slug=${encodeURIComponent(q.slug)}&force=1`,
      label: '还是练 20 张',
    },
    all: {
      title: '这本书暂时没有自检卡',
      tip: '试卷里暂时没有可练的题。',
      href: '/review/',
      label: '回到自检首页',
    },
    nomatch: {
      title: `没有含「${q.keyword}」的卡`,
      tip: '卡片只收题干和答案，原文别处的说法不一定在卡上。换个更短的词试试。',
      href: '/review/',
      label: '回到自检首页',
    },
    wrong: {
      title: '暂没有错题',
      tip: '哪张卡评为「没答上」，下一次就会出现在这里，可以单独重练。',
      href: '/review/',
      label: '回到自检首页',
    },
  }[reason];
  if (info) info.href = withCP(info.href);

  $('review-main').innerHTML = `
    <section class="review-empty">
      <div class="big">${escapeHtml(info.title)}</div>
      <div class="tip">${escapeHtml(info.tip)}</div>
      <div class="finish-actions">
        <a class="btn-primary" href="${info.href}">${escapeHtml(info.label)}</a>
        ${q.slug ? `<a class="btn-ghost" href="${withCP(`/book/${encodeURIComponent(q.slug)}/`)}">回到这本书</a>` : ''}
      </div>
    </section>`;
}

async function renderCompact(slug) {
  const manifest = await fetchJson('/data/manifest.json').catch(() => null);
  const book = manifest && manifest.books ? manifest.books.find((b) => b.slug === slug) : null;
  $('review-main').innerHTML = `
    <section class="review-empty">
      <div class="big">本书暂无自检卡</div>
      <div class="tip">${book ? `《${escapeHtml(book.title)}》` : '这本书'}没有 exam.md，所以没有自检卡。</div>
      <div class="finish-actions">
        ${book ? `<a class="btn-primary" href="${escapeHtml(book.paths.html)}" target="_blank" rel="noopener">打开原生 HTML</a>` : ''}
        <a class="btn-ghost" href="${withCP('/review/')}">回到自检首页</a>
      </div>
    </section>`;
}

async function startSession() {
  const q = query();
  const index = await fetchJson('/data/review-index.json').catch(() => null);
  liveIds = validIdsOf(index);
  const meta = index && index.books ? index.books.find((b) => b.slug === q.slug) : null;
  if (!meta) { await renderCompact(q.slug); return; }

  document.title = `${meta.title} · 自检 · 知识库`;

  let data;
  try {
    data = await fetchJson(`/data/review/${q.slug}.json`);
  } catch (err) {
    $('review-main').innerHTML = `
      <section class="review-empty">
        <div class="big">复习卡加载失败</div>
        <div class="tip">${escapeHtml(err.message)}</div>
        <div class="finish-actions"><button class="btn-primary" type="button" id="retry-btn">重试</button></div>
      </section>`;
    const btn = $('retry-btn');
    if (btn) btn.addEventListener('click', () => { btn.disabled = true; startSession(); });
    return;
  }

  session.slug = q.slug;
  session.random = false;
  session.wrong = false;
  session.searchHref = '';
  session.title = meta.title;
  session.allCards = data.cards || [];
  session.cards = pickSession(session.allCards, { ...q });
  session.size = session.cards.length;
  session.pos = 0;
  session.revealed = new Set();
  session.graded = new Set();
  session.picked = {};
  session.audits = new Set();
  session.sessionGraded = 0;
  session.tally = { good: 0, hard: 0, again: 0 };
  session.auditLapsed = 0;

  if (!session.cards.length) {
    renderEmpty(q.wrong ? 'wrong' : q.unit ? 'unit' : q.type ? 'type' : session.allCards.length ? 'notdue' : 'all');
    return;
  }
  renderSession();
}

// 跨书随机：把各书卡片合起来抽一次，对应首页「随机回顾」入口
async function startRandomSession(q) {
  const index = await fetchJson('/data/review-index.json').catch(() => null);
  liveIds = validIdsOf(index);
  const books = index && Array.isArray(index.books)
    ? index.books.filter((b) => b.cards > 0 && (!scopeSet || scopeSet.has(b.slug)))
    : [];
  const packs = await Promise.all(
    books.map((b) => fetchJson(`/data/review/${b.slug}.json`).catch(() => null)),
  );
  const allCards = [];
  for (const pack of packs) {
    if (pack && Array.isArray(pack.cards)) allCards.push(...pack.cards);
  }

  if (!allCards.length) {
    $('review-main').innerHTML = `
      <section class="review-empty">
        <div class="big">暂时没有可练的卡</div>
        <div class="tip">有书添加 exam.md 后重新构建，就会自动生成卡片。</div>
        <div class="finish-actions"><a class="btn-ghost" href="/">回到书架</a></div>
      </section>`;
    return;
  }

  document.title = '随机回顾 · 自检 · 知识库';
  session.slug = '';
  session.random = true;
  session.wrong = q.wrong;
  session.searchHref = '';
  session.title = q.wrong ? '只练错题' : '跨书随机';
  session.allCards = allCards;
  session.cards = pickSession(allCards, { n: q.n, force: q.force, wrong: q.wrong });
  session.size = session.cards.length;
  session.pos = 0;
  session.revealed = new Set();
  session.graded = new Set();
  session.picked = {};
  session.audits = new Set();
  session.sessionGraded = 0;
  session.tally = { good: 0, hard: 0, again: 0 };
  session.auditLapsed = 0;

  if (!session.cards.length) {
    renderEmpty(q.wrong ? 'wrong' : 'all');
    return;
  }
  renderSession();
}

// 列表页搜索：只练命中的卡，不弹结果列表
async function startSearchSession(q) {
  const terms = kwTerms(q.keyword);
  const cards = await loadFindCards(q.slug);
  const matched = cards.filter((c) => cardMatchesKw(c, terms));

  if (!matched.length) {
    renderEmpty('nomatch');
    return;
  }

  document.title = `搜索：${q.keyword} · 自检 · 知识库`;
  session.slug = q.slug || '';
  session.random = true;
  session.wrong = false;
  session.searchHref = findHref(q.keyword, q.slug);
  session.title = `搜索：${q.keyword}`;
  session.allCards = matched;
  session.cards = pickSession(matched, { n: 20, force: true });
  session.size = session.cards.length;
  session.pos = 0;
  session.revealed = new Set();
  session.graded = new Set();
  session.picked = {};
  session.audits = new Set();
  session.sessionGraded = 0;
  session.tally = { good: 0, hard: 0, again: 0 };
  session.auditLapsed = 0;

  renderSession();
}

// ---------- 键盘 ----------

document.addEventListener('keydown', (e) => {
  if (!session.cards.length || !currentCard()) return;
  const tag = e.target && e.target.tagName;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
  // 带修饰键的组合属于浏览器与系统：Alt+←/→ 是后退，不能吃掉
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // 焦点在按钮/链接上时把空格与回车还给原生激活，避免「按空格没反应」
  if (/^(BUTTON|A)$/.test(tag) && (e.code === 'Space' || e.key === ' ' || e.key === 'Enter')) return;

  const card = currentCard();

  if (isChoiceCard(card)) {
    const answered = session.picked[card.id] !== undefined;
    if (!answered && /^[1-4]$/.test(e.key)) {
      const i = Number(e.key) - 1;
      if (i < card.options.length) {
        e.preventDefault();
        chooseOption(i);
      }
      return;
    }
    if (answered && (e.key === 'Enter' || e.key === 'ArrowRight')) {
      e.preventDefault();
      nextCard();
      return;
    }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    return;
  }

  if (e.code === 'Space' || e.key === ' ') {
    e.preventDefault();
    reveal();
    return;
  }
  if (e.key === '1' || e.key === '2' || e.key === '3') {
    const rating = { 1: 'again', 2: 'hard', 3: 'good' }[e.key];
    if (session.revealed.has(card.id)) { e.preventDefault(); rate(rating); }
    return;
  }
  if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); step(1); return; }
});

// ---------- 入口 ----------

(async function init() {
  const q = query();
  // 先确定一级作用域：列表、搜索卡池与随机抽卡都依赖它
  const manifest = await fetchJson('/data/manifest.json').catch(() => null);
  collection = pickCollection(manifest, q.c || requestedCollectionId());
  scopeSet = collection ? new Set(collection.books || []) : null;
  if (q.keyword) {
    await startSearchSession(q);
  } else if (q.random) {
    await startRandomSession(q);
  } else if (q.slug) {
    await startSession();
  } else {
    await renderList();
  }
})();
