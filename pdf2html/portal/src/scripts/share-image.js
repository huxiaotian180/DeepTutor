// share-image.js — 把文章页面原样转成一张 1080 宽的长图。
// 做法是把文章页面放进一张 SVG 的 foreignObject 里，再画到 Canvas 上；不依赖任何外部库。

import { encodeQr } from './qr.js';

const WIDTH = 1080;
const MAX_HEIGHT = 15000; // 单边长度上限（手机浏览器通常为 16384）
const MAX_AREA = 14000000; // 像素面积上限（iPhone 上 Canvas 约为 1677 万像素）
const FOOTER = 330; // 图片底部二维码区域的高度（按 1080 宽计）
const QR_SIZE = 220; // 二维码边长，含四周留白（按 1080 宽计）

// 生成一份干净的页面：去掉脚本和悬浮的阅读进度条，保留清单的勾选状态
function buildPage(article, zoom) {
  const clone = article.documentElement.cloneNode(true);
  clone.querySelectorAll('script, .read-progress').forEach((el) => el.remove());

  const inputs = article.querySelectorAll('input[type="checkbox"]');
  clone.querySelectorAll('input[type="checkbox"]').forEach((input, i) => {
    if (inputs[i] && inputs[i].checked) input.setAttribute('checked', '');
    else input.removeAttribute('checked');
  });

  // 放大倍数用 CSS zoom 实现：页面仍按 1080 宽排版，文字和线条按放大后的尺寸重新绘制
  if (zoom !== 1) clone.style.zoom = String(zoom);

  return new XMLSerializer().serializeToString(clone);
}

// 把 CSS 颜色解析成 [r, g, b]；兼容 rgb()/rgba() 和 #rgb/#rrggbb，透明或无法解析时返回白色
function parseColor(cssColor) {
  const text = String(cssColor || '').trim();
  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  const nums = (text.match(/\d+(\.\d+)?/g) || []).map(Number);
  if (nums.length >= 4 && nums[3] === 0) return [255, 255, 255];
  if (nums.length < 3) return [255, 255, 255];
  return nums.slice(0, 3);
}

// 页面底色取自 body：文章页的底色挂在 body 上，html 通常没有背景
function pagePaperColor(article) {
  const bodyBackground = getComputedStyle(article.body).backgroundColor;
  const rgb = parseColor(bodyBackground);
  return { css: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`, rgb };
}

// 在隐藏的 iframe 里按图片宽度排一次版，量出整页高度
function measure(html, viewportWidth = WIDTH) {
  const probe = document.createElement('iframe');
  probe.setAttribute('aria-hidden', 'true');
  probe.tabIndex = -1;
  probe.style.cssText = `position:fixed;left:-99999px;top:0;width:${viewportWidth}px;height:600px;visibility:hidden;border:0;`;
  document.body.appendChild(probe);
  return new Promise((resolve) => {
    const doc = probe.contentDocument;
    doc.open();
    doc.write(html);
    doc.close();
    // 等排版稳定后再量高度。只在 1 倍下量一次：放大后的占位高度在 iPhone 上会偏大，
    // 估算出来多出的部分会被铺成底色，最终由 contentBottom 裁掉
    setTimeout(() => {
      const height = Math.ceil(doc.documentElement.scrollHeight);
      probe.remove();
      resolve({ height });
    }, 300);
  });
}

// 在图片最下方居中画一个二维码，下面配一行说明文字
function drawFooter(canvas, qr, top, scale, background) {
  const ctx = canvas.getContext('2d');
  const h = canvas.height - top;
  ctx.fillStyle = background;
  ctx.fillRect(0, top, canvas.width, h);

  // 每个模块取整数像素，避免缩放后边缘发虚；四周各留 4 个模块的空白
  const modules = qr.length + 8;
  const cell = Math.max(1, Math.floor((QR_SIZE * scale) / modules));
  const size = cell * modules;
  const x = Math.round((canvas.width - size) / 2);
  const y = top + Math.round((h - size - 44 * scale) / 2);
  ctx.fillStyle = '#1f2a24';
  qr.forEach((row, ry) => {
    row.forEach((v, rx) => {
      if (v) ctx.fillRect(x + (rx + 4) * cell, y + (ry + 4) * cell, cell, cell);
    });
  });

  ctx.fillStyle = '#5c665f';
  ctx.font = `${Math.round(26 * scale)}px "PingFang SC", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('长按识别二维码，阅读全文', canvas.width / 2, y + size + 34 * scale);
}

// 文字放大后换行情况会变，页面放大后的实际高度和估算值对不上，所以不按估算值定位：
// 从下往上找到页面实际画到的最后一行（再往下的像素都是页面底色）
function contentBottom(canvas, background) {
  const ctx = canvas.getContext('2d');
  const columns = 16;
  const xs = Array.from({ length: columns }, (_, k) => Math.floor(((k + 0.5) * canvas.width) / columns));
  const rowAt = (y) => ctx.getImageData(0, y, canvas.width, 1).data;
  // 整行 sampled 列颜色完全一致
  const isUniform = (row) => xs.every((x) => {
    const a = xs[0] * 4;
    const b = x * 4;
    return row[b] === row[a] && row[b + 1] === row[a + 1] && row[b + 2] === row[a + 2];
  });
  // 整行都是页面底色；透明像素也算（页面画布留出的空白不能被当成内容）
  const isBackground = (row) => xs.every((x) => {
    const p = x * 4;
    if (row[p + 3] === 0) return true;
    return Math.abs(row[p] - background[0]) <= 8 && Math.abs(row[p + 1] - background[1]) <= 8 && Math.abs(row[p + 2] - background[2]) <= 8;
  });

  let y = canvas.height - 1;
  // iPhone 的 Safari 会在页面画布最底下多画一条横线，它的颜色和底色不同；页面结尾是一段留白，
  // 所以紧贴画布底边、颜色统一又不同于底色的几行一定是这条线，先跳过
  for (let k = 0; k < 6 && isUniform(rowAt(y)) && !isBackground(rowAt(y)); k += 1) y -= 1;
  for (; y >= 0 && isBackground(rowAt(y)); y -= 2);
  return Math.max(2, Math.min(canvas.height, y + 3));
}

/**
 * @param {Document} article 文章 iframe 的 document
 * @param {string} link 二维码指向的链接；传空字符串则图片底部不带二维码
 * @returns {Promise<{ dataUrl: string, width: number, height: number }>}
 */
export async function renderArticleImage(article, link = '') {
  const qr = link ? encodeQr(link) : null;
  // 先按 1 倍排一次版量出高度，用来确定放大倍数
  const { height: pageHeight } = await measure(buildPage(article, 1));
  const total = pageHeight + 8 + (qr ? FOOTER : 0);
  // 放大倍数受手机浏览器 Canvas 的像素面积和单边长度上限约束
  const { css: paperColor, rgb: paperRgb } = pagePaperColor(article);
  const scale = Math.min(2, Math.sqrt(MAX_AREA / (WIDTH * total)), MAX_HEIGHT / total);
  const width = Math.round(WIDTH * scale);
  const html = buildPage(article, scale);
  // 这是页面高度的估算值（手机端实际渲染高度可能比它短）；实际裁到哪里以 contentBottom 的结果为准
  const height = Math.round((pageHeight + 8) * scale);

  // 页面底色直接铺在 SVG 和 page 画布上：估算高度多出来的部分会被铺成底色，
  // 不会留下透明带（透明区域在成图里是白色，会在内容与二维码之间出现一大块空白）
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" style="background:${paperColor}">`
    + `<foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();

  const page = document.createElement('canvas');
  page.width = width;
  page.height = height;
  const pageCtx = page.getContext('2d');
  pageCtx.fillStyle = paperColor;
  pageCtx.fillRect(0, 0, width, height);
  pageCtx.drawImage(image, 0, 0, width, height);

  const bottom = contentBottom(page, paperRgb);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = qr ? bottom + Math.round(FOOTER * scale) : bottom;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(page, 0, 0);
  if (qr) drawFooter(canvas, qr, bottom, scale, paperColor);
  return { dataUrl: canvas.toDataURL('image/png'), width, height: canvas.height };
}
