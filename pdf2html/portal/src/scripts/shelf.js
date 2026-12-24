// shelf.js — 书架：读取 data/manifest.json 渲染卡片，点击后在当前页面的 iframe 中打开对应 HTML
// 顶部搜索按钮：按标题模糊搜索（空格分词，支持有序子序列匹配）
// 「分享」按钮：把当前文章画成一张图片，供微信内长按转发或下载

import { renderArticleImage } from './share-image.js';

const shelfView = document.getElementById('shelf-view');
const shelfEl = document.getElementById('shelf');
const docCount = document.getElementById('doc-count');

// 列表底部的翻页控件：一直保留在页面里，翻页时不重建，键盘焦点不会丢失
const pagerEl = document.createElement('nav');
pagerEl.className = 'shelf-pager';
pagerEl.setAttribute('aria-label', '书架翻页');
pagerEl.innerHTML = `
  <button type="button" class="pager-btn" data-step="-1">‹ 上一页</button>
  <span class="pager-label"></span>
  <button type="button" class="pager-btn" data-step="1">下一页 ›</button>`;
pagerEl.hidden = true;
shelfView.append(pagerEl);
const pagerPrev = pagerEl.querySelector('[data-step="-1"]');
const pagerNext = pagerEl.querySelector('[data-step="1"]');
const pagerLabel = pagerEl.querySelector('.pager-label');
pagerEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.pager-btn');
  if (btn) turnPage(Number(btn.dataset.step));
});
const viewer = document.getElementById('viewer');
const sourceViewer = document.getElementById('source-viewer');
const viewerLoading = document.getElementById('viewer-loading');
const frame = document.getElementById('viewer-frame');
const sourceFrame = document.getElementById('source-frame');
const sourceLoading = document.getElementById('source-loading');
const backBtn = document.getElementById('back-btn');
const backLabel = document.getElementById('back-label');
const sourceBtn = document.getElementById('source-btn');
const shareBtn = document.getElementById('share-btn');
const shareDialog = document.getElementById('share-dialog');
const shareClose = document.getElementById('share-close');
const shareImage = document.getElementById('share-image');
const shareTip = document.getElementById('share-tip');
const shareNative = document.getElementById('share-native');
const shareDownload = document.getElementById('share-download');
const qrDialog = document.getElementById('qr-dialog');
const qrYes = document.getElementById('qr-yes');
const qrNo = document.getElementById('qr-no');
const viewerTitle = document.getElementById('viewer-title');
const searchBtn = document.getElementById('search-btn');
const searchField = document.getElementById('search-field');
const searchInput = document.getElementById('search-input');
const searchClose = document.getElementById('search-close');
const brand = document.querySelector('.brand');
const toast = document.getElementById('toast');

// 从分享长图二维码进入的链接带 ?share=1：游客模式只能阅读和看原文，
// 书架、分享入口点了只给提示；query 在 hash 路由切换和刷新时都会保留
const sharedEntry = new URLSearchParams(location.search).has('share');
const SHARE_LOCKED_HINT = '分享页面不支持该功能';

let toastTimer = 0;
function showToast(message) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2000);
}

let docs = [];
let docsBySlug = new Map();
let query = '';

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 路由：#/ 书架，#/view/<slug> 阅读总结，#/source/<slug> 原文（由 md 渲染的页面）
// pdf 是旧的原文 PDF 地址，现在统一归一到文章地址
function currentRoute() {
  const m = location.hash.match(/^#\/(view|source|pdf)\/(.+)$/);
  if (!m) return { mode: '', slug: '' };
  try { return { mode: m[1], slug: decodeURIComponent(m[2]) }; } catch { return { mode: '', slug: '' }; }
}

function hrefFor(mode, doc) {
  return `#/${mode}/${encodeURIComponent(doc.slug)}`;
}

// 标题模糊匹配：先按分词做子串匹配；不命中时退化为按顺序跳过部分字的子序列匹配
function matchesTitle(title, q) {
  const text = String(title || '').toLowerCase().replace(/\s+/g, '');
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const compact = tokens.map((t) => t.replace(/\s+/g, ''));
  if (compact.every((tok) => text.includes(tok))) return true;
  let pos = 0;
  for (const ch of compact.join('')) {
    const idx = text.indexOf(ch, pos);
    if (idx === -1) return false;
    pos = idx + 1;
  }
  return true;
}

function filteredDocs() {
  const q = query.trim();
  if (!q) return docs;
  return docs.filter((doc) => matchesTitle(doc.title, q));
}

// 书架引言固定一行：放不下时在行内来回平移（停 → 移到句尾 → 停 → 移回）
// 只在溢出时才动；系统开了“减弱动态效果”时 CSS 会退回折行，这里量不到溢出也就不会动
const ledeEl = document.querySelector('.shelf-lede');
const ledeText = ledeEl ? ledeEl.querySelector('.shelf-lede-text') : null;
// 平移速度固定（px/秒），动画时长随距离变化，长短句的阅读节奏一致
const LEDE_PAN_SPEED = 50;
// 两端渐隐区的宽度，与 CSS 里 .shelf-lede-clip 的 padding 和遮罩保持一致：
// 渐隐区落在版心之外，文字静止在开头或结尾时，首尾字都停在渐隐区之外，不会被淡掉
const LEDE_FADE = 16;

function syncLedePan() {
  if (!ledeEl || !ledeText) return;
  // 量尺寸前先停掉动画，否则 transform 会干扰测量
  ledeEl.classList.remove('is-panning');
  // 书架隐藏时宽度为 0，不处理，等显示时再量
  if (!ledeEl.clientWidth) return;
  const overflow = ledeText.scrollWidth - ledeEl.clientWidth;
  if (overflow <= 1) return;
  // 往返各占动画时长的 30%，按总路程除以速度折算整个周期
  const duration = Math.max(8, Math.round(((overflow + LEDE_FADE) * 2 / LEDE_PAN_SPEED) / 0.6));
  ledeEl.style.setProperty('--pan-shift', `${-(overflow + LEDE_FADE)}px`);
  ledeEl.style.setProperty('--pan-dur', `${duration}s`);
  ledeEl.classList.add('is-panning');
}

// 书架分页：每页固定篇数，一次只渲染当前页，几百篇时页面也不会卡
const PAGE_SIZE = 30;
let page = 1;

function turnPage(delta) {
  page += delta;
  shelfView.scrollTop = 0;
  renderShelf();
}

function renderShelf() {
  const q = query.trim();
  const list = filteredDocs();
  pagerEl.hidden = true;

  if (!docs.length) {
    docCount.textContent = '书架 · 0 篇';
    shelfEl.innerHTML = '<div class="shelf-state"><strong>书架还是空的</strong>在工作区根目录放入包含 HTML 的文件夹后重新构建即可。</div>';
    return;
  }

  docCount.textContent = q ? `找到 ${list.length} / ${docs.length} 篇` : `书架 · ${docs.length} 篇`;

  if (!list.length) {
    shelfEl.innerHTML = `<div class="shelf-state"><strong>没有找到「${escapeHtml(q)}」</strong>换个关键词试试，或按 Esc 清空搜索。</div>`;
    return;
  }

  const pageCount = Math.ceil(list.length / PAGE_SIZE);
  page = Math.min(Math.max(page, 1), pageCount);
  const start = (page - 1) * PAGE_SIZE;

  shelfEl.innerHTML = list.slice(start, start + PAGE_SIZE).map((doc, i) => `
    <a class="book${doc.desc ? '' : ' book-bare'}" href="#/view/${encodeURIComponent(doc.slug)}" style="--i:${i}">
      <span class="book-no">${String(docs.indexOf(doc) + 1).padStart(2, '0')}</span>
      <h2 class="book-title">${escapeHtml(doc.title)}</h2>
      ${doc.desc ? `<p class="book-desc">${escapeHtml(doc.desc)}</p>` : ''}
    </a>`).join('');

  if (pageCount > 1) {
    pagerLabel.textContent = `第 ${page} / ${pageCount} 页 · 共 ${list.length} 篇`;
    pagerPrev.disabled = page === 1;
    pagerNext.disabled = page === pageCount;
    pagerEl.hidden = false;
  }

  // Safari 对「在 display:none 子树里创建的 CSS 动画」可能一直停在首帧（opacity:0），
  // 所以只在书架实际可见时才挂入场动画类，避免直接打开文章页时列表被动画卡成空白
  shelfEl.classList.toggle('is-entering', !shelfView.hidden);
}

function openSearch() {
  if (!searchField.hidden) {
    searchInput.focus();
    return;
  }
  searchBtn.hidden = true;
  searchField.hidden = false;
  searchBtn.setAttribute('aria-expanded', 'true');
  searchInput.focus();
}

function closeSearch() {
  query = '';
  page = 1;
  searchInput.value = '';
  searchField.hidden = true;
  searchBtn.hidden = false;
  searchBtn.setAttribute('aria-expanded', 'false');
  renderShelf();
}

searchBtn.addEventListener('click', openSearch);
searchClose.addEventListener('click', () => {
  closeSearch();
  searchBtn.focus();
});
searchInput.addEventListener('input', () => {
  query = searchInput.value;
  page = 1;
  renderShelf();
});
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    // 阅读中焦点可能还留在隐藏的搜索框上，交给全局 Esc 返回书架
    if (isViewing()) return;
    e.stopPropagation();
    closeSearch();
    searchBtn.focus();
  } else if (e.key === 'Enter') {
    const first = shelfEl.querySelector('.book');
    if (first) first.click();
  }
});

function docUrl(doc) {
  return new URL(doc.href, location.href).href;
}

function frameUrl(f) {
  try {
    return f.contentWindow ? f.contentWindow.location.href : '';
  } catch {
    return '';
  }
}

// 往阅读 iframe 里加载地址：已经是该页面时直接显示（例如浏览器前进回来），
// 否则用 location.replace 切换文档，避免 iframe 往浏览器历史里塞条目
// （直接改 iframe.src 会污染历史栈，导致浏览器返回键先退 iframe 出现空白页）
function showInFrame(f, loading, url) {
  if (frameUrl(f) === url) {
    f.classList.add('is-ready');
    loading.classList.add('is-hidden');
    return;
  }
  f.classList.remove('is-ready');
  loading.classList.remove('is-hidden');
  if (f.contentWindow) f.contentWindow.location.replace(url);
  else f.src = url;
}

function showViewer(doc) {
  shelfView.hidden = true;
  viewer.hidden = false;
  sourceViewer.hidden = true;
  backBtn.hidden = false;
  backLabel.textContent = '返回书架';
  shareBtn.hidden = false;
  sourceBtn.hidden = !doc.source;
  viewerTitle.hidden = false;
  viewerTitle.textContent = doc.title;
  docCount.hidden = true;
  document.body.classList.add('is-viewing');

  frame.dataset.slug = doc.slug;
  frame.title = doc.title;
  showInFrame(frame, viewerLoading, docUrl(doc));
  document.title = `${doc.title} · 前沿洞见`;
}

// 原文在独立的 iframe 里加载，不动文章 iframe，返回文章时不必重新加载
function showSource(doc) {
  shelfView.hidden = true;
  viewer.hidden = true;
  sourceViewer.hidden = false;
  backBtn.hidden = false;
  backLabel.textContent = '返回文章';
  shareBtn.hidden = true;
  closeShare();
  sourceBtn.hidden = true;
  viewerTitle.hidden = false;
  viewerTitle.textContent = doc.title;
  docCount.hidden = true;
  document.body.classList.add('is-viewing');

  showInFrame(sourceFrame, sourceLoading, new URL(doc.source, location.href).href);
  document.title = `${doc.title} · 原文 · 前沿洞见`;
}

function showShelf() {
  shelfView.hidden = false;
  viewer.hidden = true;
  sourceViewer.hidden = true;
  sourceBtn.hidden = true;
  backBtn.hidden = true;
  shareBtn.hidden = true;
  closeShare();
  viewerTitle.hidden = true;
  docCount.hidden = false;
  document.body.classList.remove('is-viewing');
  document.title = '前沿洞见';
  syncLedePan();
}

function isViewing() {
  return document.body.classList.contains('is-viewing');
}

function isSourceOpen() {
  return !sourceViewer.hidden;
}

function syncRoute() {
  const { mode, slug } = currentRoute();
  const doc = slug ? docsBySlug.get(slug) : null;
  if (doc && mode === 'source' && doc.source) {
    showSource(doc);
    return;
  }
  if (doc) {
    // 文章没有原文（或地址不完整）时，统一归一到文章地址
    if (mode !== 'view') history.replaceState(null, '', hrefFor('view', doc));
    showViewer(doc);
    return;
  }
  // 无效的文章地址统一归一化到书架地址
  if (slug) history.replaceState(null, '', '#/');
  showShelf();
}

// 直接打开文章或原文链接时，补一条书架历史，让浏览器返回键也能先回到书架
// （分享链接进入的游客模式没有书架可回，不补）
function ensureShelfEntry() {
  if (sharedEntry) return;
  const { slug } = currentRoute();
  if (!slug || !docsBySlug.has(slug)) return;
  if (history.state && history.state.fromShelf) return;
  const hash = location.hash;
  history.replaceState(null, '', '#/');
  history.pushState({ fromShelf: true }, '', hash);
}

// 从阅读页返回书架：若当前条目是由书架 push 进来的，直接后退，不新增历史记录，
// 这样浏览器/手机自带的返回箭头点一次就能回到书架
function goShelf() {
  if (history.state && history.state.fromShelf) {
    history.back();
    return;
  }
  if (location.hash && location.hash !== '#/') {
    history.replaceState(null, '', '#/');
  }
  syncRoute();
}

// 点击品牌名回首页书架：不管当前在文章页还是原文页都直接回书架；
// 有对应历史标记时按层数后退（书架→文章→原文 时退两层），不多堆历史记录
function goHome() {
  const state = history.state || {};
  if (state.fromShelf && state.fromArticle) {
    history.go(-2);
    return;
  }
  if (state.fromShelf) {
    history.go(-1);
    return;
  }
  if (location.hash && location.hash !== '#/') {
    history.replaceState(null, '', '#/');
  }
  syncRoute();
}

// 从原文返回文章：由文章进入时直接后退，不新增历史记录
function goArticle() {
  if (history.state && history.state.fromArticle) {
    history.back();
    return;
  }
  const { slug } = currentRoute();
  const doc = docsBySlug.get(slug);
  if (doc) {
    history.replaceState(null, '', hrefFor('view', doc));
    syncRoute();
  }
}

// 点击卡片：push 带标记的历史条目，方便返回时一步后退
shelfEl.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const book = e.target.closest('.book');
  if (!book) return;
  e.preventDefault();
  history.pushState({ fromShelf: true }, '', book.getAttribute('href'));
  syncRoute();
});

brand.addEventListener('click', (e) => {
  e.preventDefault();
  if (sharedEntry) {
    showToast(SHARE_LOCKED_HINT);
    return;
  }
  goHome();
});

for (const [f, loading] of [[frame, viewerLoading], [sourceFrame, sourceLoading]]) {
  f.addEventListener('load', () => {
    f.classList.add('is-ready');
    loading.classList.add('is-hidden');
  });
}

// 点击「原文」：同样 push 带标记的历史条目，返回时一步后退到文章
sourceBtn.addEventListener('click', () => {
  const doc = docsBySlug.get(currentRoute().slug);
  if (!doc || !doc.source) return;
  const state = sharedEntry ? { fromArticle: true } : { fromShelf: true, fromArticle: true };
  history.pushState(state, '', hrefFor('source', doc));
  syncRoute();
});

backBtn.addEventListener('click', () => {
  if (isSourceOpen()) goArticle();
  else if (sharedEntry) showToast(SHARE_LOCKED_HINT);
  else goShelf();
});

// ---------- 分享卡片 ----------

// 微信内网页无法直接调起「发送给朋友」，只能生成图片让用户长按转发
const isWeChat = /MicroMessenger/i.test(navigator.userAgent);

let shareFile = null;
let shareBusy = false;
let shareDownloadUrl = '';

// 下载文件名直接用文章主题名；斜杠、半角冒号等在各端文件名里非法的字符换成空格
function shareFileTitle(title) {
  const cleaned = String(title || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return cleaned.slice(0, 80) || '前沿洞见';
}

// 释放上一次生成的 blob 地址；延后几秒再回收，避免用户刚点下载就拿到失效地址
function releaseShareDownloadUrl() {
  if (!shareDownloadUrl) return;
  const url = shareDownloadUrl;
  shareDownloadUrl = '';
  shareDownload.removeAttribute('href');
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function closeShare() {
  if (shareDialog.hidden) return;
  shareDialog.hidden = true;
  shareFile = null;
  shareImage.removeAttribute('src');
  releaseShareDownloadUrl();
  if (!shareBtn.hidden) shareBtn.focus();
}

// 把整篇文章排成一张长图；withQr 为 false 时底部不带二维码
async function openShare(withQr) {
  const doc = docsBySlug.get(frame.dataset.slug);
  if (!doc || !shareDialog.hidden || shareBusy) return;
  shareBusy = true;
  shareDialog.hidden = false;
  shareImage.hidden = true;
  shareTip.textContent = '正在生成整篇文章的长图…';
  try {
    // 分享链接带上 ?share=1：扫码打开的人进游客模式，不能回到书架或再次分享
    let link = '';
    if (withQr) {
      const shareUrl = new URL(location.href);
      shareUrl.searchParams.set('share', '1');
      shareUrl.hash = hrefFor('view', doc);
      link = shareUrl.href;
    }
    const { dataUrl } = await renderArticleImage(frame.contentDocument, link);
    if (shareDialog.hidden) return;
    const blob = await (await fetch(dataUrl)).blob();
    if (shareDialog.hidden) return;
    const fileName = `${shareFileTitle(doc.title)}.png`;
    // 用 blob 地址而不是 data 地址：手机浏览器不认 data 链接上的 download 文件名，
    // 会把图片存成一串哈希且没有扩展名；blob 地址配 download 才会按主题名保存
    releaseShareDownloadUrl();
    shareDownloadUrl = URL.createObjectURL(blob);
    // 预览图：微信里长按保存/转发 blob 地址的图片可能拿不到完整数据，改用自带整张图片的 data URL；
    // 其他浏览器仍用 blob 地址（渲染更稳定且不占一个大字符串），下载链接始终用 blob 地址保留文件名
    shareImage.src = isWeChat ? dataUrl : shareDownloadUrl;
    shareImage.hidden = false;
    // WebKit 会保留隐藏前预览框的滚动位置，再次打开分享时把预览滚回顶部
    const preview = shareImage.parentElement;
    if (preview) preview.scrollTop = 0;
    shareImage.onload = () => {
      if (preview) preview.scrollTop = 0;
    };
    shareDownload.href = shareDownloadUrl;
    shareDownload.download = fileName;
    shareFile = new File([blob], fileName, { type: 'image/png' });
    // 非微信环境下，浏览器支持时调起系统分享面板
    shareNative.hidden = isWeChat || !(navigator.canShare && navigator.canShare({ files: [shareFile] }));
    shareTip.textContent = isWeChat
      ? '长按图片，发送给微信朋友；保存后可发到朋友圈'
      : '可长按或右键保存图片，再发送给朋友';
  } catch (err) {
    console.warn('生成长图失败', err);
    shareTip.textContent = '当前浏览器无法生成长图，请换一个浏览器打开后再试';
  } finally {
    shareBusy = false;
  }
  shareClose.focus();
}

// 分享前先问一句：要不要在底部带二维码
function openQrChoice() {
  if (!qrDialog.hidden || !shareDialog.hidden || shareBusy) return;
  qrDialog.hidden = false;
  qrYes.focus();
}

function closeQrChoice() {
  if (qrDialog.hidden) return;
  qrDialog.hidden = true;
  if (!shareBtn.hidden) shareBtn.focus();
}

shareBtn.addEventListener('click', () => {
  if (sharedEntry) {
    showToast(SHARE_LOCKED_HINT);
    return;
  }
  openQrChoice();
});

qrYes.addEventListener('click', () => {
  closeQrChoice();
  openShare(true);
});

qrNo.addEventListener('click', () => {
  closeQrChoice();
  openShare(false);
});

qrDialog.addEventListener('click', (e) => {
  if (e.target === qrDialog) closeQrChoice();
});

shareClose.addEventListener('click', closeShare);

// 点遮罩关闭（点卡片内部不关闭）
shareDialog.addEventListener('click', (e) => {
  if (e.target === shareDialog) closeShare();
});

shareNative.addEventListener('click', async () => {
  if (!shareFile) return;
  try {
    await navigator.share({ files: [shareFile], title: document.title });
  } catch (err) {
    if (err && err.name !== 'AbortError') console.warn('系统分享失败', err);
  }
});

document.addEventListener('keydown', (e) => {
  // 弹层打开时，Esc 只关闭弹层，不返回书架
  if (e.key === 'Escape' && !qrDialog.hidden) {
    closeQrChoice();
    return;
  }
  if (e.key === 'Escape' && !shareDialog.hidden) {
    closeShare();
    return;
  }
  if (e.key === 'Escape' && isSourceOpen()) {
    goArticle();
    return;
  }
  if (e.key === 'Escape' && isViewing()) {
    if (!sharedEntry) goShelf();
    return;
  }
  if (isViewing()) return;
  const typing = document.activeElement === searchInput;
  if (!typing && (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k'))) {
    e.preventDefault();
    openSearch();
  }
});

async function load() {
  try {
    // 清单每次都向服务器取最新版：清单里的文章地址带内容版本号，清单被缓存会让文章页也停在旧版
    const res = await fetch('data/manifest.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    docs = Array.isArray(data.docs) ? data.docs : [];
    docsBySlug = new Map(docs.map((d) => [d.slug, d]));
  } catch (err) {
    docCount.textContent = '';
    shelfEl.innerHTML = `<div class="shelf-state"><strong>书架加载失败</strong>${escapeHtml(err.message || err)}</div>`;
    return;
  }
  ensureShelfEntry();
  // 先同步路由再渲染书架：直接打开文章时书架处于隐藏状态，渲染时不应启动入场动画
  syncRoute();
  renderShelf();
  syncLedePan();
}

window.addEventListener('hashchange', syncRoute);
window.addEventListener('popstate', syncRoute);
window.addEventListener('resize', syncLedePan);
window.addEventListener('pageshow', (e) => {
  if (e.persisted) syncRoute();
});
load();
