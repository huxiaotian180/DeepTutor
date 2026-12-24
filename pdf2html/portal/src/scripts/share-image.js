// share-image.js — 把文章页面原样转成一张 1080 宽的长图。
// 做法是把文章页面分片放进 SVG 的 foreignObject 里，再逐片画到 Canvas 上；不依赖任何外部库。
// 分片而不是整页一张 SVG：手机浏览器（iOS WebKit）一次栅格化很长的 foreignObject 时会把后半截裁掉，
// 所以每片 SVG 只渲染页面的一段：用 body 的 top 偏移把该段顶到片首，foreignObject 只保留一片的高度，
// 整张 SVG 也就只有一片那么大，各家浏览器（含 Safari）都能正确画出来；缩放由 viewBox 完成，不依赖 CSS zoom。

import { encodeQr } from './qr.js';

const WIDTH = 1080; // 排版宽度（CSS px）
const MAX_SCALE = 2; // 输出放大倍数上限（按 1080 宽计，即最宽 2160）
// 画布上限分为两档：手机浏览器的 Canvas 面积很小（iPhone 约 1677 万像素），
// 桌面浏览器则大得多，可以按 2 倍输出，长图文字更清晰
const MOBILE_BUDGET = { area: 14000000, height: 15000 };
const DESKTOP_BUDGET = { area: 48000000, height: 22000 };
const FOOTER = 330; // 图片底部二维码区域的高度（按 1080 宽计）
const BOTTOM_PAD = 48; // 正文末尾保留的底部留白（按 1080 宽计），避免最后一行文字贴边/被圆角切到
const RADIUS = 48; // 成品图片四角圆角半径（按 1080 宽计，圆角外保持透明）
const QR_SIZE = 220; // 二维码边长，含四周留白（按 1080 宽计）
const SLICE = 1000; // 每片截取的页面高度（按 1080 宽排版计）

// 生成一份干净的页面：去掉脚本和悬浮的阅读进度条，保留清单的勾选状态
function buildPage(article) {
  const clone = article.documentElement.cloneNode(true);
  clone.querySelectorAll('script, .read-progress').forEach((el) => el.remove());

  const inputs = article.querySelectorAll('input[type="checkbox"]');
  clone.querySelectorAll('input[type="checkbox"]').forEach((input, i) => {
    if (inputs[i] && inputs[i].checked) input.setAttribute('checked', '');
    else input.removeAttribute('checked');
  });

  // 测量用的隐藏 iframe 固定 1080 宽：把 viewport 显式钉在 1080，避免手机浏览器按设备屏宽排版
  clone.querySelectorAll('meta[name="viewport"]').forEach((meta) => {
    meta.setAttribute('content', `width=${WIDTH}, initial-scale=1`);
  });

  return clone;
}

// 序列化成一份独立 HTML 文档
function serialize(page) {
  return new XMLSerializer().serializeToString(page);
}

// 生成某一分片的 HTML：把 body 整体上移 offset，让页面 [offset, offset + sliceHeight) 正好落在片首。
// 只改布局偏移，不做裁剪/变换，foreignObject 自身高度就是一片的高度，任何浏览器都不会画错位。
function buildSliceHtml(page, offset, paperColor) {
  const clone = page.cloneNode(true);
  const doc = page.ownerDocument;
  const body = clone.querySelector('body');
  if (body) {
    body.style.setProperty('position', 'relative');
    body.style.setProperty('top', `${-offset}px`);
  }
  // 显式给 html 铺底色：body 被上移后不再铺满整片，分片底部和片尾由 html 底色兜底
  const style = doc.createElement('style');
  style.textContent = `html { background: ${paperColor}; }`;
  const head = clone.querySelector('head');
  if (head) head.appendChild(style);
  else clone.insertBefore(style, clone.firstChild);
  return serialize(clone);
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

// 在隐藏的 iframe 里按 1080 宽排一次版，量出整页高度
function measure(html) {
  const probe = document.createElement('iframe');
  probe.setAttribute('aria-hidden', 'true');
  probe.tabIndex = -1;
  // 放在视口内、透明且不可交互：手机浏览器上放到屏幕外的 iframe 可能量不到真实高度
  probe.style.cssText = `position:fixed;left:0;top:0;width:${WIDTH}px;height:600px;opacity:0;pointer-events:none;border:0;z-index:-1;`;
  document.body.appendChild(probe);
  return new Promise((resolve) => {
    const doc = probe.contentDocument;
    doc.open();
    doc.write(html);
    doc.close();
    const readHeight = () => {
      const htmlEl = doc.documentElement;
      const body = doc.body;
      const heights = [
        htmlEl ? htmlEl.scrollHeight : 0,
        htmlEl ? htmlEl.offsetHeight : 0,
        htmlEl ? htmlEl.getBoundingClientRect().height : 0,
        body ? body.scrollHeight : 0,
        body ? body.offsetHeight : 0,
        body ? body.getBoundingClientRect().bottom : 0,
      ];
      probe.remove();
      resolve({ height: Math.ceil(Math.max(...heights)) });
    };
    // 等字体就绪、排版稳定后再量高度
    const fonts = doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve();
    fonts.catch(() => {}).then(() => setTimeout(readHeight, 300));
  });
}

// 解码一张 SVG 图片；decode() 不支持的浏览器退回 onload
function loadImage(src) {
  const image = new Image();
  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片解码失败'));
    image.src = src;
  }).then(async (img) => {
    if (img.decode) {
      try { await img.decode(); } catch { /* 已 onload，decode 失败不影响绘制 */ }
    }
    return img;
  });
}

// 单片 SVG：按排版尺寸（1080 × sliceHeight）原尺寸输出，不做 viewBox 缩放。
// Safari / iOS WebKit 在 SVG 图片里绘制 foreignObject 时会忽略根 svg 的 viewBox 缩放，
// 所以放大统一交给 drawImage 的目标区域完成
function sliceSvg(html, sliceHeight, paperColor) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${sliceHeight}"`
    + ` viewBox="0 0 ${WIDTH} ${sliceHeight}" preserveAspectRatio="none">`
    + `<rect x="0" y="0" width="${WIDTH}" height="${sliceHeight}" fill="${paperColor}"/>`
    + `<foreignObject x="0" y="0" width="${WIDTH}" height="${sliceHeight}">${html}</foreignObject>`
    + '</svg>';
}

// 是否是手机/平板：这类环境的 Canvas 面积上限按保守值处理
function isTouchMobile() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod|Android/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
}

function scaleFor(budget, total) {
  return Math.min(MAX_SCALE, Math.sqrt(budget.area / (WIDTH * total)), budget.height / total);
}

// 试着分配目标尺寸的画布并读写一个像素，确认浏览器真的支持这个大小（超限时 Canvas 会静默失效）
function canAllocateCanvas(width, height) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#123456';
    ctx.fillRect(width - 2, height - 2, 1, 1);
    const px = ctx.getImageData(width - 2, height - 2, 1, 1).data;
    canvas.width = 1;
    canvas.height = 1;
    return px[0] === 0x12 && px[1] === 0x34 && px[2] === 0x56 && px[3] === 255;
  } catch {
    return false;
  }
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

// 判断一行像素是否都是页面底色（或透明）
function rowIsBackground(row, background, xs) {
  return xs.every((x) => {
    const p = x * 4;
    if (row[p + 3] === 0) return true;
    return Math.abs(row[p] - background[0]) <= 8 && Math.abs(row[p + 1] - background[1]) <= 8 && Math.abs(row[p + 2] - background[2]) <= 8;
  });
}

// 从下往上找到页面实际画到的最后一行（再往下的像素都是页面底色）
function contentBottom(canvas, background, height = canvas.height) {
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
  const isBackground = (row) => rowIsBackground(row, background, xs);

  let y = Math.min(canvas.height, height) - 1;
  // iPhone 的 Safari 会在页面画布最底下多画一条横线，它的颜色和底色不同；页面结尾是一段留白，
  // 所以紧贴画布底边、颜色统一又不同于底色的几行一定是这条线，先跳过
  for (let k = 0; k < 6 && isUniform(rowAt(y)) && !isBackground(rowAt(y)); k += 1) y -= 1;
  for (; y >= 0 && isBackground(rowAt(y)); y -= 2);
  return Math.max(2, Math.min(canvas.height, y + 3));
}

// 判断画布的 [top, bottom) 区间里有没有内容（抽样若干行）
function sliceHasContent(canvas, top, bottom, background) {
  const ctx = canvas.getContext('2d');
  const columns = 16;
  const xs = Array.from({ length: columns }, (_, k) => Math.floor(((k + 0.5) * canvas.width) / columns));
  const step = Math.max(4, Math.floor((bottom - top) / 120));
  for (let y = top; y < bottom; y += step) {
    const row = ctx.getImageData(0, Math.min(y, canvas.height - 1), canvas.width, 1).data;
    if (!rowIsBackground(row, background, xs)) return true;
  }
  return false;
}

/**
 * @param {Document} article 文章 iframe 的 document
 * @param {string} link 二维码指向的链接；传空字符串则图片底部不带二维码
 * @returns {Promise<{ dataUrl: string, width: number, height: number }>}
 */
export async function renderArticleImage(article, link = '') {
  const qr = link ? encodeQr(link) : null;
  const { css: paperColor, rgb: paperRgb } = pagePaperColor(article);
  const pageDoc = buildPage(article);
  // 先按 1 倍排一次版量出高度，用来确定放大倍数
  const { height: pageHeight } = await measure(serialize(pageDoc));
  const total = pageHeight + 8 + (qr ? FOOTER : 0);
  // 放大倍数受浏览器 Canvas 的像素面积和单边长度上限约束；桌面端按 2 倍输出，上限不够再回退到手机档
  const mobile = isTouchMobile();
  let budget = mobile ? MOBILE_BUDGET : DESKTOP_BUDGET;
  let scale = scaleFor(budget, total);
  if (!mobile && !canAllocateCanvas(Math.round(WIDTH * scale), Math.ceil(total * scale))) {
    budget = MOBILE_BUDGET;
    scale = scaleFor(budget, total);
  }
  const width = Math.round(WIDTH * scale);
  const scaleX = width / WIDTH;

  // page 画布只需留出预估高度 + 足够余量（两片空白片确认结束），不再整张按最大高度分配，降低内存占用；
  // 实际高度仍以逐片内容检测为准，最后统一由 contentBottom 裁掉尾部底色
  const maxCanvasHeight = Math.min(
    budget.height,
    Math.floor(budget.area / width),
    Math.ceil((pageHeight + 2 * SLICE + 200) * scaleX),
  );
  const page = document.createElement('canvas');
  page.width = width;
  page.height = maxCanvasHeight;
  const pageCtx = page.getContext('2d');
  pageCtx.imageSmoothingEnabled = true;
  pageCtx.imageSmoothingQuality = 'high';
  pageCtx.fillStyle = paperColor;
  pageCtx.fillRect(0, 0, width, maxCanvasHeight);

  // 逐片绘制：每片只渲染页面的一小段，手机浏览器也能完整栅格化；
  // 超过估算高度后还要继续画，直到出现整片都是底色的空白片才确认页面结束
  let offset = 0;
  let maxDrawn = 0;
  let blankAfterEstimate = 0;
  const maxLayoutHeight = maxCanvasHeight / scaleX;
  while (offset < maxLayoutHeight) {
    const sliceHeight = Math.min(SLICE, Math.ceil(maxLayoutHeight - offset));
    const svg = sliceSvg(buildSliceHtml(pageDoc, offset, paperColor), sliceHeight, paperColor);
    const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    const y0 = Math.round(offset * scaleX);
    const y1 = Math.min(maxCanvasHeight, Math.round((offset + sliceHeight) * scaleX));
    pageCtx.drawImage(image, 0, y0, width, y1 - y0);
    maxDrawn = y1;

    const hasContent = sliceHasContent(page, y0, y1, paperRgb);
    if (!hasContent && offset + sliceHeight >= pageHeight) {
      blankAfterEstimate += 1;
      if (blankAfterEstimate >= 2) break;
    } else {
      blankAfterEstimate = 0;
    }
    offset += sliceHeight;
  }

  const contentEnd = contentBottom(page, paperRgb, maxDrawn);
  // 页面末尾的 padding 会被 contentBottom 当作底色裁掉，这里补回固定留白，
  // 不然后一行脚注会紧贴图片底边，微信里长按预览/保存看起来像被截断
  const bottom = Math.min(maxDrawn, contentEnd + Math.round(BOTTOM_PAD * scaleX));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = qr ? bottom + Math.round(FOOTER * scaleX) : bottom;
  const ctx = canvas.getContext('2d');
  // 四角圆角：先按圆角矩形裁剪再绘制，圆角之外保持透明（PNG 带 alpha）
  const radius = Math.min(Math.round(RADIUS * scaleX), canvas.width / 2, canvas.height / 2);
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.arcTo(canvas.width, 0, canvas.width, canvas.height, radius);
  ctx.arcTo(canvas.width, canvas.height, 0, canvas.height, radius);
  ctx.arcTo(0, canvas.height, 0, 0, radius);
  ctx.arcTo(0, 0, canvas.width, 0, radius);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(page, 0, 0);
  // 大画布在 iOS 上会被浏览器缓存占内存，画完就释放掉
  page.width = 1;
  page.height = 1;
  if (qr) drawFooter(canvas, qr, bottom, scaleX, paperColor);
  return { dataUrl: canvas.toDataURL('image/png'), width, height: canvas.height };
}
