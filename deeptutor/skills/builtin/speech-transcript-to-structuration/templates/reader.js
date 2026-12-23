const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ---------- search elements ---------- */
const searchInput = $('#q');
const searchInfo = $('#search-info');

/* ---------- reading progress ---------- */
const progress = $('#progress');
function updateProgress() {
  if (!progress) return;
  const doc = document.documentElement;
  const max = doc.scrollHeight - window.innerHeight;
  const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
  progress.style.width = `${ratio * 100}%`;
}
window.addEventListener('scroll', updateProgress, { passive: true });
window.addEventListener('resize', updateProgress);
updateProgress();

/* ---------- outline: active section ---------- */
const article = $('#article');
const navLinks = $$('.nav-item');
const headingMap = new Map();
navLinks.forEach((a) => {
  const id = decodeURIComponent(a.getAttribute('href').slice(1));
  const el = document.getElementById(id);
  if (el) headingMap.set(el, a);
});

if ('IntersectionObserver' in window && headingMap.size) {
  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (!visible.length) return;
      const current = visible[0].target;
      navLinks.forEach((a) => a.classList.remove('active'));
      const link = headingMap.get(current);
      if (link) link.classList.add('active');
    },
    { rootMargin: '-72px 0px -68% 0px', threshold: 0 }
  );
  headingMap.forEach((_, el) => observer.observe(el));
}


/* ---------- search / highlight ---------- */
const paragraphs = article ? $$('p', article) : [];

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function clearHighlight() {
  paragraphs.forEach((p) => {
    if (p.dataset.raw !== undefined) {
      p.textContent = p.dataset.raw;
      p.classList.remove('is-dim');
    }
  });
}

function highlight(term) {
  const q = term.trim();
  if (!q) {
    clearHighlight();
    if (searchInfo) searchInfo.hidden = true;
    return;
  }
  const needle = q.toLowerCase();
  let total = 0;
  let hits = 0;
  paragraphs.forEach((p) => {
    if (p.dataset.raw === undefined) p.dataset.raw = p.textContent;
    const raw = p.dataset.raw;
    const lower = raw.toLowerCase();
    let idx = lower.indexOf(needle);
    if (idx === -1) {
      p.textContent = raw;
      p.classList.add('is-dim');
      return;
    }
    hits += 1;
    let out = '';
    let from = 0;
    while (idx !== -1) {
      out += escapeHtml(raw.slice(from, idx));
      out += `<mark>${escapeHtml(raw.slice(idx, idx + q.length))}</mark>`;
      from = idx + q.length;
      idx = lower.indexOf(needle, from);
      total += 1;
    }
    out += escapeHtml(raw.slice(from));
    p.innerHTML = out;
    p.classList.remove('is-dim');
  });
  if (searchInfo) {
    searchInfo.hidden = false;
    searchInfo.textContent = total
      ? `「${q}」出现 ${total} 处，分布在 ${hits} 个段落`
      : `正文中没有找到「${q}」`;
  }
}

if (searchInput) {
  let timer = 0;
  searchInput.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      highlight(searchInput.value);
      const first = $('mark', article);
      if (first && searchInput.value.trim()) {
        first.closest('p').scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }, 180);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      searchInput.value = '';
      clearHighlight();
      if (searchInfo) searchInfo.hidden = true;
    }
  });
}

