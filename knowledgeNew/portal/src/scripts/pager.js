// pager.js — 方法库 / 术语库共用的分页条
// 两个页面的数据都是「扁平列表 + 按书分组」，分页作用在扁平列表上：
// 同一本书的条目可能被拆到相邻两页，组头用「本页 n / 全书 m」如实说明。

export const PAGE_SIZES = [10, 20, 50];
export const DEFAULT_PAGE_SIZE = 10;

/**
 * 切出当前页。
 * 页码越界时夹到合法范围（筛选把结果变少后仍停留在原来的页码这种情况）。
 */
export function paginate(items, page, pageSize) {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, page | 0), pageCount);
  const start = (current - 1) * pageSize;
  return { page: current, pageCount, start, items: items.slice(start, start + pageSize) };
}

/**
 * 页码窗口：1 … 4 5 [6] 7 8 … 53
 * 总页数 ≤ 7 时直接全列。
 */
export function pageWindow(page, pageCount) {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);

  let from = page - 1;
  let to = page + 1;
  if (page <= 4) { from = 2; to = 5; }
  if (page >= pageCount - 3) { from = pageCount - 4; to = pageCount - 1; }
  from = Math.max(2, from);
  to = Math.min(pageCount - 1, to);

  const out = [1];
  if (from > 2) out.push('…');
  for (let i = from; i <= to; i++) out.push(i);
  if (to < pageCount - 1) out.push('…');
  out.push(pageCount);
  return out;
}

/**
 * 挂载分页条：骨架只建一次，之后 update() 只改写变化的部分，
 * 否则每翻一页都会重建 <select>，键盘操作会丢焦点。
 *
 * @param {HTMLElement} host  放分页条的容器（页面里预留的空 div）
 * @param {{ onPage: (page:number) => void, onSize: (size:number) => void }} handlers
 */
export function mountPager(host, { onPage, onSize, sizes = PAGE_SIZES, unit = '条' }) {
  host.innerHTML = `
    <div class="pager-size">
      <label for="page-size">每页</label>
      <select id="page-size"></select>
    </div>
    <div class="pager-pos" data-pos></div>
    <div class="pager-btns" data-btns></div>
  `;

  const sizeEl = host.querySelector('#page-size');
  // 只有一个页长档位时分页条不需要「每页 n 条」下拉
  if (sizes.length < 2) host.querySelector('.pager-size').hidden = true;
  sizes.forEach((n) => {
    const opt = document.createElement('option');
    opt.value = String(n);
    opt.textContent = `${n} ${unit}`;
    sizeEl.appendChild(opt);
  });
  sizeEl.addEventListener('change', () => onSize(Number(sizeEl.value)));

  // 页码按钮是动态重建的，用委托监听
  host.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-page]');
    if (!btn || btn.disabled) return;
    const raw = btn.dataset.page;
    if (raw === 'prev' || raw === 'next') onPage(raw);
    else onPage(Number(raw));
  });

  return {
    sizeEl,
    sizes,
    posEl: host.querySelector('[data-pos]'),
    btnsEl: host.querySelector('[data-btns]'),
  };
}

/** 刷新分页条状态；条目不足一页时整条隐藏，不占版面 */
export function updatePager(host, ui, { page, pageCount, pageSize, total }) {
  // 按钮是整体重建的：记住条内当前焦点，重建后放回去，否则键盘翻页会掉到 body
  const active = document.activeElement;
  const focusKey = active && host.contains(active) ? active.dataset?.page : null;

  // 先写内容再决定是否隐藏：隐藏时也要让内部的「第 x / y 页」保持正确，
  // 否则筛选到只剩几条时，DOM 里还留着上一页的「第 2 / 53 页」
  ui.sizeEl.value = String(pageSize);
  ui.posEl.innerHTML = `第 <b>${page}</b> / ${pageCount} 页`;

  ui.btnsEl.innerHTML = [
    `<button data-page="prev"${page <= 1 ? ' disabled' : ''} aria-label="上一页">‹ 上一页</button>`,
    ...pageWindow(page, pageCount).map((n) => (n === '…'
      ? '<span class="gap" aria-hidden="true">…</span>'
      : `<button data-page="${n}"${n === page ? ' class="on" aria-current="page"' : ''}>${n}</button>`)),
    `<button data-page="next"${page >= pageCount ? ' disabled' : ''} aria-label="下一页">下一页 ›</button>`,
  ].join('');

  // 条目数不超过最小页长时没有翻页的必要（方法库的最小页长是 8 条）
  host.hidden = total <= (ui.sizes?.[0] ?? PAGE_SIZES[0]);

  if (focusKey && !host.hidden) {
    const back = ui.btnsEl.querySelector(`button[data-page="${focusKey}"]`);
    const target = back && !back.disabled ? back : ui.btnsEl.querySelector('button[aria-current="page"]');
    target?.focus({ preventScroll: true });
  }
}
