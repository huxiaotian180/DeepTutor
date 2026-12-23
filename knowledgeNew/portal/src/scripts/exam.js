// exam.js — 整套试卷：按题型分区，逐题展开参考答案；可选闭卷演练（先自评再看答案）

import { grade, recordOf } from './review-store.js';
import { mountCollectionSwitch, pickCollection, requestedCollectionId } from './collection-scope.js';

const $ = (id) => document.getElementById(id);
const bookSelectEl = $('book-select');
const paperEl = $('paper');
const metaEl = $('paper-meta');
const subEl = $('paper-sub');
const cardsLinkEl = $('cards-link');
const summaryEl = $('mock-summary');

let index = null;
let currentSlug = '';
let currentPack = null;
// 试卷只展示当前一级集合内的书：切换系列走 ?c=，与自检/方法库保持一致
let collection = null;
let scopeSet = null;

// 闭卷演练：逐题先自评，评分写回与 /review/ 相同的本地状态
let mock = false;
const round = new Map(); // 本轮已评：cardId -> rating（刷新即重开本轮，时间继续）
let timerId = null;
const RATE_LABEL = { again: '没答上', hard: '勉强', good: '说清了' };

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

function readBookParam() {
  return new URLSearchParams(location.search).get('book') || '';
}

function writeBookParam(slug, mode = 'push') {
  const params = new URLSearchParams(location.search);
  params.set('book', slug);
  const next = `${location.pathname}?${params}`;
  if (mode === 'push') history.pushState(null, '', next);
  else history.replaceState(null, '', next);
}

function readModeParam() {
  return new URLSearchParams(location.search).get('mode') === 'mock';
}

function setModeParam(on) {
  const params = new URLSearchParams(location.search);
  if (on) params.set('mode', 'mock');
  else params.delete('mode');
  history.replaceState(null, '', `${location.pathname}?${params}`);
}

// ---------- 闭卷计时：sessionStorage 记住起始时间戳，刷新续算 ----------

function timerKey() {
  return `review-mock-timer:${currentSlug}`;
}

function readTimer() {
  try {
    const raw = sessionStorage.getItem(timerKey());
    const v = raw ? JSON.parse(raw) : null;
    return v && Number.isFinite(v.startedAt) ? v : null;
  } catch {
    return null;
  }
}

function writeTimer(v) {
  try { sessionStorage.setItem(timerKey(), JSON.stringify(v)); } catch {}
}

function clearTimer() {
  try { sessionStorage.removeItem(timerKey()); } catch {}
}

function fmtDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// 已结束时停在结束时刻，不再走动
function elapsedText() {
  const t = readTimer();
  if (!t) return '00:00';
  return fmtDuration((t.endedAt || Date.now()) - t.startedAt);
}

function startTimer() {
  if (!mock || !currentSlug) return;
  let t = readTimer();
  if (!t) {
    t = { startedAt: Date.now() };
    writeTimer(t);
  }
  const el = $('paper-timer');
  const paint = () => { if (el) el.textContent = elapsedText(); };
  paint();
  clearInterval(timerId);
  timerId = null;
  if (!t.endedAt) timerId = setInterval(paint, 1000);
}

function finishMock() {
  const t = readTimer() || { startedAt: Date.now() };
  if (!t.endedAt) writeTimer({ startedAt: t.startedAt, endedAt: Date.now() });
  clearInterval(timerId);
  timerId = null;
  const el = $('paper-timer');
  if (el) el.textContent = elapsedText();
  renderMockSummary(true);
}

function examBooks() {
  return (index?.books || []).filter((b) => b.exam && b.exam.questions > 0
    && (!scopeSet || scopeSet.has(b.slug)));
}

async function loadPack(slug) {
  if (mock && currentSlug && slug !== currentSlug) clearTimer();
  currentSlug = slug;
  currentPack = await fetchJson(`/data/review/${encodeURIComponent(slug)}.json`);
  writeBookParam(slug, 'replace');
  renderPaper();
}

function renderPaper() {
  const pack = currentPack;
  if (!pack) return;
  const exam = pack.exam || {};
  const cards = pack.cards || [];

  bookSelectEl.value = currentSlug;
  cardsLinkEl.href = `/review/?slug=${encodeURIComponent(currentSlug)}&n=${Math.min(cards.length, 50)}&force=1${collection ? `&c=${encodeURIComponent(collection.id)}` : ''}`;

  const declared = exam.declaredTotal;
  const computed = exam.computedTotal;
  const mismatch = declared != null && computed != null && declared !== computed;
  metaEl.innerHTML = `${cards.length} 题 · 累计 <strong>${computed}</strong> 分${mismatch
    ? ` · <span class="paper-warn">卷头标注 ${declared} 分，按题目累计 ${computed} 分</span>`
    : ''}`;
  // 卷头标题常已包含书名，再拼一次会变成「《X》X · 试卷」；包含时不重复加书名
  const paperTitle = exam.title || '模拟试卷';
  subEl.textContent = pack.title && !paperTitle.includes(pack.title)
    ? `《${pack.title}》${paperTitle}`
    : paperTitle;

  const sections = (exam.sections || []).map((s) => ({
    ...s,
    cards: cards.filter((c) => c.type === s.type),
  })).filter((s) => s.cards.length);

  if (!sections.length) {
    paperEl.innerHTML = '<div class="paper-empty">这份试卷没有可展示的题目。</div>';
    syncMockChrome();
    return;
  }

  const sectionNo = ['一', '二', '三', '四', '五', '六'];
  paperEl.innerHTML = sections.map((section, i) => `
    <section class="paper-section">
      <h2 class="paper-section-head">
        <span>${sectionNo[i] || i + 1}、${escapeHtml(section.kind)}</span>
        <span class="paper-section-meta">每题 ${section.points} 分 · ${section.cards.length} 题</span>
      </h2>
      <ol class="paper-questions">
        ${section.cards.map((card) => renderQuestion(card)).join('')}
      </ol>
    </section>
  `).join('');

  syncMockChrome();
}

// 闭卷工具栏：按钮文案、计时、已评进度、结束区
function syncMockChrome() {
  const n = (currentPack?.cards || []).length;
  const toggle = $('mock-toggle');
  const timer = $('paper-timer');
  const progress = $('paper-progress');
  const finish = $('mock-finish');
  if (toggle) {
    toggle.textContent = mock ? '退出闭卷' : '闭卷演练';
    toggle.setAttribute('aria-pressed', String(mock));
  }
  if (timer) timer.hidden = !mock;
  if (progress) {
    progress.hidden = !mock;
    progress.textContent = mock ? `已评 ${round.size} / ${n}` : '';
  }
  if (finish) finish.hidden = !mock;
  if (!mock) {
    clearInterval(timerId);
    timerId = null;
    if (summaryEl) summaryEl.hidden = true;
    return;
  }
  startTimer();
  if (n > 0 && round.size >= n) finishMock();
  else renderMockSummary(false);
}

function renderMockSummary(force) {
  if (!summaryEl) return;
  const n = (currentPack?.cards || []).length;
  if (!mock || !n || (!force && round.size < n)) {
    summaryEl.hidden = true;
    return;
  }
  const tally = { again: 0, hard: 0, good: 0 };
  for (const r of round.values()) tally[r] = (tally[r] || 0) + 1;
  const left = n - round.size;
  summaryEl.innerHTML = `
    <section class="mock-card">
      <h2>演练结束</h2>
      <p class="mock-stats">已评 <b>${round.size}</b> / ${n} · 说清 ${tally.good} · 勉强 ${tally.hard} · 没答上 ${tally.again}${left > 0 ? ` · 未评 ${left}` : ''} · 用时 <b>${elapsedText()}</b></p>
      <div class="mock-actions">
        <button type="button" class="btn-primary" id="mock-again">再来一轮</button>
        <a class="btn-ghost" href="${cardsLinkEl ? cardsLinkEl.getAttribute('href') : '/review/'}">进入逐题自检</a>
        <button type="button" class="btn-ghost" id="mock-exit">退出闭卷</button>
      </div>
    </section>`;
  summaryEl.hidden = false;
}

function renderQuestion(card) {
  const qid = card.id.split('::').pop() || '';
  const bodyId = `ans-${escapeHtml(card.id).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  // 闭卷：本轮已评过的题自动展开答案并锁住三档，避免改评二次推进间隔
  const rating = mock ? round.get(card.id) || '' : '';
  const rec = rating ? recordOf(card.id) : null;
  const due = rec && rec.due ? `下次 ${escapeHtml(rec.due)}` : '';
  const open = !!rating;
  const gradeBar = mock ? `
      <div class="pq-grade" data-card="${escapeHtml(card.id)}" role="group" aria-label="自评这题">
        <span class="pq-grade-label">${rating ? '本题已评' : '先自己说，再对照答案'}</span>
        ${Object.entries(RATE_LABEL).map(([key, label]) => `
          <button type="button" class="pq-rate${rating === key ? ' is-picked' : ''}" data-rate="${key}"${rating ? ' disabled' : ''}>${label}</button>`).join('')}
        ${due ? `<span class="pq-due">${due}</span>` : ''}
      </div>` : '';
  return `
    <li class="paper-q${rating ? ' is-graded' : ''}">
      <div class="pq-head">
        <span class="pq-no">${escapeHtml(qid)}</span>
        <span class="pq-unit">${card.readHref
          ? `<a href="${escapeHtml(card.readHref)}">${escapeHtml(card.unitTitle || card.unit)}</a>`
          : escapeHtml(card.unitTitle || '')}</span>
        <span class="pq-points">${escapeHtml(card.points ?? '')} 分</span>
      </div>
      <p class="pq-prompt">${escapeHtml(card.prompt)}</p>
      ${gradeBar}
      <button class="pq-toggle" type="button" aria-expanded="${open}" aria-controls="${bodyId}">${open ? '收起答案' : (mock ? '偷看参考答案' : '查看参考答案')}</button>
      <div class="pq-answer" id="${bodyId}"${open ? '' : ' hidden'}>
        <div class="pq-answer-label">参考答案</div>
        <ul>${(card.answer || []).map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>
      </div>
    </li>`;
}

function toggleAnswer(button, open) {
  const target = document.getElementById(button.getAttribute('aria-controls'));
  if (!target) return;
  target.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  button.textContent = open ? '收起答案' : (mock ? '偷看参考答案' : '查看参考答案');
}

// 评分写回与 /review/ 共用的本地状态，然后整页重渲染（保留滚动位置）
function rateCard(id, rating) {
  if (!mock || round.has(id) || !RATE_LABEL[rating]) return;
  const card = (currentPack?.cards || []).find((c) => c.id === id);
  if (!card) return;
  grade(card, rating);
  round.set(id, rating);
  renderPaper();
}

function setMock(on) {
  if (mock === on) return;
  mock = on;
  setModeParam(on);
  if (!on) {
    round.clear();
    clearTimer();
    clearInterval(timerId);
    timerId = null;
  }
  renderPaper();
}

function bindActions() {
  paperEl.addEventListener('click', (event) => {
    const rate = event.target.closest('.pq-rate');
    if (rate) {
      const group = rate.closest('.pq-grade');
      if (group) rateCard(group.getAttribute('data-card'), rate.getAttribute('data-rate'));
      return;
    }
    const btn = event.target.closest('.pq-toggle');
    if (!btn) return;
    toggleAnswer(btn, btn.getAttribute('aria-expanded') !== 'true');
  });

  $('mock-toggle').addEventListener('click', () => setMock(!mock));
  $('mock-finish').addEventListener('click', finishMock);

  if (summaryEl) {
    summaryEl.addEventListener('click', (event) => {
      if (event.target.closest('#mock-again')) {
        round.clear();
        clearTimer();
        renderPaper();
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
        return;
      }
      if (event.target.closest('#mock-exit')) setMock(false);
    });
  }

  $('expand-all').addEventListener('click', () => {
    paperEl.querySelectorAll('.pq-toggle').forEach((btn) => toggleAnswer(btn, true));
  });
  $('collapse-all').addEventListener('click', () => {
    paperEl.querySelectorAll('.pq-toggle').forEach((btn) => toggleAnswer(btn, false));
  });
  $('print-paper').addEventListener('click', () => window.print());

  bookSelectEl.addEventListener('change', async () => {
    const slug = bookSelectEl.value;
    if (!slug || slug === currentSlug) return;
    try {
      await loadPack(slug);
    } catch (err) {
      paperEl.innerHTML = `<div class="paper-empty">试卷加载失败：${escapeHtml(err.message)}</div>`;
    }
  });

  window.addEventListener('popstate', async () => {
    const want = readModeParam();
    if (want !== mock) {
      mock = want;
      if (!mock) {
        round.clear();
        clearTimer();
      }
    }
    const slug = readBookParam();
    if (slug && slug !== currentSlug) await loadPack(slug);
    else renderPaper();
  });
}

async function init() {
  try {
    index = await fetchJson('/data/review-index.json');
    const manifest = await fetchJson('/data/manifest.json').catch(() => null);
    collection = pickCollection(manifest, requestedCollectionId());
    scopeSet = collection ? new Set(collection.books || []) : null;
    mountCollectionSwitch($('collection-switch'), manifest, collection?.id || '');
    const books = examBooks();
    if (!books.length) {
      const allExam = (index?.books || []).filter((b) => b.exam && b.exam.questions > 0).length;
      paperEl.innerHTML = scopeSet && allExam
        ? `<div class="paper-empty">本系列暂无试卷。切到其他系列，或在书根目录放入 exam.md 后重新构建。</div>`
        : `<div class="paper-empty">暂无试卷：${allExam ? '' : '共 0 本含 exam.md。'}在书根目录放入 exam.md 后重新构建即可生成。</div>`;
      return;
    }

    bookSelectEl.innerHTML = books
      .map((b) => `<option value="${escapeHtml(b.slug)}">${escapeHtml(b.title)}（${b.exam.questions} 题）</option>`)
      .join('');

    const wanted = readBookParam();
    const slug = books.some((b) => b.slug === wanted) ? wanted : books[0].slug;
    mock = readModeParam();
    bindActions();
    await loadPack(slug);
  } catch (err) {
    paperEl.innerHTML = `<div class="paper-empty">试卷加载失败：${escapeHtml(err.message)}</div>`;
  }
}

init();
