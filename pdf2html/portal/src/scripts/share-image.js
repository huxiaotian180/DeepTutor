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
const FOOTER = 240; // 图片底部品牌卡片区域的高度（按 1080 宽计）
const FOOTER_PAD_X = 72; // 品牌卡片的左右留白（按 1080 宽计）
const FOOTER_GAP = 56; // 左侧文字与右侧二维码之间的间距（按 1080 宽计）
const BOTTOM_PAD = 24; // 正文末尾保留的底部留白（按 1080 宽计），避免最后一行文字贴边/被圆角切到
const RADIUS = 48; // 成品图片四角圆角半径（按 1080 宽计，圆角外保持透明）
const QR_SIZE = 220; // 二维码边长，含四周留白（按 1080 宽计）
const SLICE = 1000; // 每片截取的页面高度（按 1080 宽排版计）
const VIEW_WIDTH = 1080; // 原文页「当前屏幕」分享图的输出宽度
const FADE_RATIO = 1 / 3; // 原文片段上下渐隐遮罩各占图片高度的比例，只留中间三分之一清晰

// 生成一份干净的页面：去掉脚本和悬浮元素（阅读进度条、原文页的「全部展开」），
// 分享图里也不带总结页页尾的 AI 免责声明行（.footer-note）；保留清单的勾选状态
function buildPage(article, targetWidth = WIDTH) {
  const clone = article.documentElement.cloneNode(true);
  clone.querySelectorAll('script, .read-progress, .fold-fab, .footer-note').forEach((el) => el.remove());

  const inputs = article.querySelectorAll('input[type="checkbox"]');
  clone.querySelectorAll('input[type="checkbox"]').forEach((input, i) => {
    if (inputs[i] && inputs[i].checked) input.setAttribute('checked', '');
    else input.removeAttribute('checked');
  });

  // 排版用的 viewport 显式钉在目标宽度，避免手机浏览器按设备屏宽排版
  clone.querySelectorAll('meta[name="viewport"]').forEach((meta) => {
    meta.setAttribute('content', `width=${targetWidth}, initial-scale=1`);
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

// 单片 SVG：按排版尺寸（width × sliceHeight）原尺寸输出，不做 viewBox 缩放。
// Safari / iOS WebKit 在 SVG 图片里绘制 foreignObject 时会忽略根 svg 的 viewBox 缩放，
// 所以放大统一交给 drawImage 的目标区域完成
function sliceSvg(html, sliceHeight, paperColor, width = WIDTH) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${sliceHeight}"`
    + ` viewBox="0 0 ${width} ${sliceHeight}" preserveAspectRatio="none">`
    + `<rect x="0" y="0" width="${width}" height="${sliceHeight}" fill="${paperColor}"/>`
    + `<foreignObject x="0" y="0" width="${width}" height="${sliceHeight}">${html}</foreignObject>`
    + '</svg>';
}

// 按四角圆角裁剪画布：圆角之外保持透明（PNG 带 alpha）
function clipRounded(ctx, width, height) {
  const radius = Math.min(Math.round(RADIUS * (width / WIDTH)), width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.arcTo(width, 0, width, height, radius);
  ctx.arcTo(width, height, 0, height, radius);
  ctx.arcTo(0, height, 0, 0, radius);
  ctx.arcTo(0, 0, width, 0, radius);
  ctx.closePath();
  ctx.clip();
}

// 原文片段上下边缘的渐隐遮罩：上方/下方还有内容时才淡出，上下各淡出 1/3，只留中间 1/3 清晰显示
function drawFades(ctx, rgb, height, top, bottom) {
  const color = (alpha) => `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
  const fadeHeight = Math.max(1, Math.round(height * FADE_RATIO));
  if (top) {
    const gradient = ctx.createLinearGradient(0, 0, 0, fadeHeight);
    gradient.addColorStop(0, color(0.96));
    gradient.addColorStop(1, color(0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, ctx.canvas.width, fadeHeight);
  }
  if (bottom) {
    const gradient = ctx.createLinearGradient(0, height - fadeHeight, 0, height);
    gradient.addColorStop(0, color(0));
    gradient.addColorStop(1, color(0.96));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, height - fadeHeight, ctx.canvas.width, fadeHeight);
  }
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

// 把一段文字按宽度折行，最多 maxLines 行；放不下时最后一行末尾加省略号
function wrapLines(ctx, text, maxWidth, maxLines) {
  const chars = Array.from(String(text || ''));
  const lines = [];
  let line = '';
  for (let i = 0; i < chars.length; i += 1) {
    const candidate = line + chars[i];
    if (line && ctx.measureText(candidate).width > maxWidth) {
      if (lines.length === maxLines - 1) {
        const tail = Array.from(line);
        while (tail.length && ctx.measureText(`${tail.join('')}…`).width > maxWidth) tail.pop();
        lines.push(`${tail.join('')}…`);
        return lines;
      }
      lines.push(line);
      line = chars[i];
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// 逐字绘制并拉开字距（canvas 没有 letter-spacing）
function drawSpacedText(ctx, text, x, centerY, spacing) {
  let cursor = x;
  for (const ch of Array.from(String(text || ''))) {
    ctx.fillText(ch, cursor, centerY);
    cursor += ctx.measureText(ch).width + spacing;
  }
}

// 品牌标记：仿站标的双竖条（左淡右深），返回绘制占用的宽度
function drawBrandMark(ctx, x, centerY, scale) {
  const barW = Math.max(2, Math.round(9 * scale));
  const barH = Math.round(26 * scale);
  const gap = Math.max(1, Math.round(3 * scale));
  const radius = Math.round(3 * scale);
  const y = Math.round(centerY - barH / 2);
  const drawBar = (bx, alpha) => {
    ctx.fillStyle = `rgba(34, 66, 58, ${alpha})`;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, y, barW, barH, radius);
    else ctx.rect(bx, y, barW, barH);
    ctx.fill();
  };
  drawBar(x, 0.38);
  drawBar(x + barW + gap, 0.82);
  return barW * 2 + gap;
}

// 在图片底部画品牌卡片：左侧「前沿洞见」+ 文章标题（最多两行），右侧二维码（不带二维码时右侧留空）
function drawFooter(canvas, qr, top, scale, background, title) {
  const ctx = canvas.getContext('2d');
  const h = canvas.height - top;
  ctx.fillStyle = background;
  ctx.fillRect(0, top, canvas.width, h);

  const padX = Math.round(FOOTER_PAD_X * scale);

  // 每个模块取整数像素，避免缩放后边缘发虚；四周各留 4 个模块的空白
  let qrSide = 0;
  if (qr) {
    const modules = qr.length + 8;
    const cell = Math.max(1, Math.floor((QR_SIZE * scale) / modules));
    qrSide = cell * modules;
    const x = canvas.width - padX - qrSide;
    const y = top + Math.round((h - qrSide) / 2);
    ctx.fillStyle = '#1f2a24';
    qr.forEach((row, ry) => {
      row.forEach((v, rx) => {
        if (v) ctx.fillRect(x + (rx + 4) * cell, y + (ry + 4) * cell, cell, cell);
      });
    });
  }

  // 左侧文字列：品牌一行 + 标题最多两行，整体在卡片里垂直居中
  const maxWidth = canvas.width - padX * 2 - (qrSide ? qrSide + Math.round(FOOTER_GAP * scale) : 0);
  const brandSize = Math.round(26 * scale);
  const brandLine = Math.round(34 * scale);
  const brandGap = Math.round(18 * scale);
  const titleSize = Math.round(40 * scale);
  const titleLine = Math.round(56 * scale);
  const titleFont = `600 ${titleSize}px "Songti SC", "Noto Serif SC", "Source Han Serif SC", "STSong", Georgia, serif`;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = titleFont;
  const lines = wrapLines(ctx, title, maxWidth, 2);
  const textHeight = brandLine + brandGap + lines.length * titleLine;
  let y = top + Math.round((h - textHeight) / 2);

  const markW = drawBrandMark(ctx, padX, y + brandLine / 2, scale);
  ctx.fillStyle = '#22423a';
  ctx.font = `600 ${brandSize}px "PingFang SC", "Helvetica Neue", Arial, sans-serif`;
  drawSpacedText(ctx, '前沿洞见', padX + markW + Math.round(12 * scale), y + brandLine / 2, Math.round(4 * scale));
  y += brandLine + brandGap;

  ctx.fillStyle = '#1f2a24';
  ctx.font = titleFont;
  lines.forEach((line, i) => {
    ctx.fillText(line, padX, y + i * titleLine + titleLine / 2);
  });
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
 * @param {{ title?: string }} options title 用于底部卡片的文章标题
 * @returns {Promise<{ dataUrl: string, width: number, height: number }>}
 */
export async function renderArticleImage(article, link = '', options = {}) {
  const qr = link ? encodeQr(link) : null;
  const { css: paperColor, rgb: paperRgb } = pagePaperColor(article);
  const pageDoc = buildPage(article);
  // 先按 1 倍排一次版量出高度，用来确定放大倍数
  const { height: pageHeight } = await measure(serialize(pageDoc));
  const total = pageHeight + 8 + FOOTER;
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
  canvas.height = bottom + Math.round(FOOTER * scaleX);
  const ctx = canvas.getContext('2d');
  clipRounded(ctx, canvas.width, canvas.height);
  ctx.drawImage(page, 0, 0);
  // 大画布在 iOS 上会被浏览器缓存占内存，画完就释放掉
  page.width = 1;
  page.height = 1;
  drawFooter(canvas, qr, bottom, scaleX, paperColor, options.title || '');
  return { dataUrl: canvas.toDataURL('image/png'), width, height: canvas.height };
}

/**
 * 把原文页「当前屏幕上看到的那一屏」转成分享图：按 iframe 的实际视口尺寸重新排版、整屏截取，
 * 上下边缘按是否还有更多内容渐隐，底部同样是品牌卡片——所见即所得，不自动展开章节。
 * @param {Document} article 原文 iframe 的 document
 * @param {string} link 二维码指向的链接；传空字符串则图片底部不带二维码
 * @param {{ title?: string }} options title 用于底部卡片的文章标题
 * @returns {Promise<{ dataUrl: string, width: number, height: number }>}
 */
export async function renderVisibleImage(article, link = '', options = {}) {
  const win = article.defaultView || window;
  const root = article.scrollingElement || article.documentElement;
  const layoutWidth = Math.max(1, Math.round(root.clientWidth || win.innerWidth));
  const viewportHeight = Math.max(1, Math.round(root.clientHeight || win.innerHeight));
  const scrollTop = Math.max(0, root.scrollTop || 0);
  const hasAbove = scrollTop > 1;
  const hasBelow = scrollTop + viewportHeight < (root.scrollHeight || 0) - 1;

  // 横向只取正文栏：宽屏下原文 720 版心居中，整屏宽截图会两侧大片空白、字很小；
  // 裁到 article 自己的左右边界，内容与屏幕所见一致但版面铺满
  const articleEl = article.querySelector('article') || article.body;
  const rect = articleEl.getBoundingClientRect();
  const cropLeft = Math.max(0, Math.floor(rect.left));
  const cropWidth = Math.max(1, Math.min(layoutWidth - cropLeft, Math.ceil(rect.right) - cropLeft));

  const qr = link ? encodeQr(link) : null;
  const { css: paperColor, rgb: paperRgb } = pagePaperColor(article);
  const pageDoc = buildPage(article, layoutWidth);
  // 分享图里去掉原文页的卡片边框与章节分隔线，只留文字和蒙尘，版面更干净
  // pageDoc 是 cloneNode 出来的 <html> 元素（不是 Document），创建节点要用 article（Document）
  const cleanStyle = article.createElement('style');
  cleanStyle.textContent = '.chapters { border: 0 !important; border-radius: 0 !important; padding: 0 !important; }'
    + ' .chapter + .chapter { box-shadow: none !important; }'
    + ' .chapter-toggle { border-radius: 0 !important; }';
  pageDoc.querySelector('head').appendChild(cleanStyle);
  const scale = VIEW_WIDTH / cropWidth;
  const pageHeight = Math.round(viewportHeight * scale);

  // 按原视口排版（保证折行与屏幕一致）、逐片绘制时横向裁到正文栏
  // （分片规则与整页长图相同，避免 WebKit 栅格化超长 foreignObject 时截断）
  const page = document.createElement('canvas');
  page.width = VIEW_WIDTH;
  page.height = pageHeight;
  const pageCtx = page.getContext('2d');
  pageCtx.imageSmoothingEnabled = true;
  pageCtx.imageSmoothingQuality = 'high';
  pageCtx.fillStyle = paperColor;
  pageCtx.fillRect(0, 0, VIEW_WIDTH, pageHeight);

  for (let offset = 0; offset < viewportHeight; offset += SLICE) {
    const sliceHeight = Math.min(SLICE, Math.ceil(viewportHeight - offset));
    const svg = sliceSvg(buildSliceHtml(pageDoc, scrollTop + offset, paperColor), sliceHeight, paperColor, layoutWidth);
    const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    const y0 = Math.round(offset * scale);
    const y1 = Math.min(pageHeight, Math.round((offset + sliceHeight) * scale));
    pageCtx.drawImage(image, cropLeft, 0, cropWidth, sliceHeight, 0, y0, VIEW_WIDTH, y1 - y0);
  }

  const canvas = document.createElement('canvas');
  canvas.width = VIEW_WIDTH;
  canvas.height = pageHeight + FOOTER;
  const ctx = canvas.getContext('2d');
  clipRounded(ctx, canvas.width, canvas.height);
  ctx.drawImage(page, 0, 0);
  // 大画布在 iOS 上会被浏览器缓存占内存，画完就释放掉
  page.width = 1;
  page.height = 1;
  drawFades(ctx, paperRgb, pageHeight, hasAbove, hasBelow);
  drawFooter(canvas, qr, pageHeight, 1, paperColor, options.title || '');
  return { dataUrl: canvas.toDataURL('image/png'), width: VIEW_WIDTH, height: canvas.height };
}
