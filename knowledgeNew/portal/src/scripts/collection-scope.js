// collection-scope.js — 一级集合作用域
// 统一解析 ?c=、按一级过滤书目、渲染一级切换器。
// 约定：?c 缺失或非法时回退到排序后的第一个一级；一级数量 > 1 才显示切换器。

export function getCollections(manifest) {
  return manifest && Array.isArray(manifest.collections) ? manifest.collections : [];
}

export function pickCollection(manifest, requested) {
  const cols = getCollections(manifest);
  if (!cols.length) return null;
  const id = String(requested || '').trim();
  return cols.find((c) => c.id === id) || cols[0];
}

export function requestedCollectionId() {
  try {
    return new URLSearchParams(window.location.search).get('c') || '';
  } catch {
    return '';
  }
}

export function collectionScope(manifest, collection) {
  if (!collection) return new Set(((manifest && manifest.books) || []).map((b) => b.slug));
  return new Set(collection.books || []);
}

export function collectionHref(id) {
  return `/c/${encodeURIComponent(id)}/index.html`;
}

export function withCollection(url, id) {
  if (!id) return url;
  const u = new URL(url, window.location.origin);
  u.searchParams.set('c', id);
  return `${u.pathname}${u.search}${u.hash}`;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 把切换器挂到页面预留的容器里；只有一个一级时不渲染
export function mountCollectionSwitch(host, manifest, currentId) {
  if (!host) return;
  const cols = getCollections(manifest);
  if (cols.length <= 1) {
    host.hidden = true;
    host.innerHTML = '';
    return;
  }
  const params = new URLSearchParams(window.location.search);
  const chips = cols.map((c) => {
    const p = new URLSearchParams(params);
    // 切换系列时页码不继承：上一系列的第 6 页在另一系列里没有意义
    p.delete('p');
    p.set('c', c.id);
    const href = `${window.location.pathname}?${p.toString()}`;
    const active = c.id === currentId;
    return `<a class="cs-chip${active ? ' is-active' : ''}" href="${escapeHtml(href)}"${active ? ' aria-current="page"' : ''}>${escapeHtml(c.title)}</a>`;
  }).join('');
  host.innerHTML = `<span class="cs-label">系列</span>${chips}`;
  host.hidden = false;
}
