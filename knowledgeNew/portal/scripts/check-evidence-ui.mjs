#!/usr/bin/env node
/**
 * 原文证据抽屉 UI 验收（add-evidence-drilldown 6.4 / 6.5 / 6.7）
 *
 * 零依赖：Node 22+ 全局 WebSocket + 系统 Chrome 的 CDP。
 *
 *   cd dist && python3 -m http.server 8099
 *   nvm exec 22 node portal/scripts/check-evidence-ui.mjs
 *
 * 断言（28 条）：溯源入口页码、抽屉内容与页码条、dialog 语义、Esc 关闭与焦点归还、
 *      深链 #u05@p64 / 非法页码 #u05@p9999 回落、复习页高亮命中与无引文不标记、
 *      门面页/搜索页入口、精简包无入口、390px 全屏。
 * 截图产出：openspec/changes/add-evidence-drilldown/verify/
 */
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const CHROME =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:8099';
const OUT =
  process.env.OUT ||
  path.resolve(import.meta.dirname, '../../openspec/changes/add-evidence-drilldown/verify');

const SLUG = 'good-strategy-bad-strategy-learning';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (typeof WebSocket === 'undefined') {
  console.error(`✗ 需要 Node 22+（自带全局 WebSocket），当前 ${process.version}`);
  process.exit(1);
}

// ---------------------------------------------------------------- Chrome

function launchChrome() {
  const profile = path.join(os.tmpdir(), `portal-ev-${process.pid}`);
  const child = spawn(
    CHROME,
    [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--no-sandbox', '--mute-audio', `--user-data-dir=${profile}`,
      '--remote-debugging-port=0', 'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const wsUrl = new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Chrome 10s 内没打印 DevTools 地址')), 10000);
    child.stderr.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    child.on('exit', (code) => reject(new Error(`Chrome 提前退出 code=${code}`)));
  });
  return { child, wsUrl };
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, method } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${method}: ${msg.error.message}`));
        else resolve(msg.result);
        return;
      }
      for (const fn of this.handlers.get(msg.method) || []) fn(msg.params);
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject, method }));
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
}

// ---------------------------------------------------------------- 主流程

const results = [];
const errors = [];
const shots = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`   ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const { child, wsUrl } = launchChrome();
let exitCode = 0;

try {
  await mkdir(OUT, { recursive: true });
  const ws = new WebSocket(await wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('WebSocket 连接失败')), { once: true });
  });

  const cdp = new Cdp(ws);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => cdp.send(method, params, sessionId);

  cdp.on('Runtime.exceptionThrown', (p) => {
    errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text);
  });
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') errors.push((p.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
  });

  await S('Page.enable');
  await S('Runtime.enable');

  async function evaluate(expression) {
    const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error(`求值失败: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    }
    return r.result.value;
  }

  async function waitFor(expression, label, timeout = 20000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try { if (await evaluate(expression)) return true; } catch { /* 导航中忽略 */ }
      await sleep(120);
    }
    throw new Error(`等待超时（${label}）：${expression}`);
  }

  async function viewport(width, height, mobile = false) {
    await S('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile,
    });
  }

  async function goto(url) {
    await S('Page.navigate', { url });
    await sleep(300);
  }

  async function shot(name) {
    await sleep(350); // 等 220ms 的入场动画跑完，否则截到半透明中间态
    const { data } = await S('Page.captureScreenshot', { format: 'png' });
    const file = path.join(OUT, `${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    shots.push(name);
    return file;
  }

  async function pressEscape() {
    await S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  }

  await viewport(1440, 900);
  const drawerOpen = `(() => { const r = document.querySelector('.ev-root'); return !!r && !r.hidden; })()`;

  // ---------- A. 阅读页：溯源入口 → 抽屉 ----------
  console.log('\n[1] 阅读页溯源入口');
  await goto(`${ORIGIN}/book/${SLUG}/read/#u05`);
  await waitFor(`!!document.querySelector('#prov-src')`, '溯源入口出现');

  const provText = await evaluate(`document.querySelector('#prov-src').textContent.trim()`);
  check('溯源入口显示页码范围', /第63[–-]79页/.test(provText), provText);

  const segText = await evaluate(`(document.querySelector('#seg-src') || {}).textContent || ''`);
  check('段级导航有原文入口', /原文 P6\d/.test(segText), segText.trim());

  await evaluate(`document.querySelector('#prov-src').click()`);
  await waitFor(drawerOpen, '抽屉打开');
  await waitFor(`!!document.querySelector('.ev-text')`, '正文渲染');

  const textLen = await evaluate(`document.querySelector('.ev-text').textContent.length`);
  check('抽屉正文非空', textLen > 60, `${textLen} 字（P63 为章首页，本身偏短）`);

  const tabCount = await evaluate(`document.querySelectorAll('.ev-tab').length`);
  const firstTab = await evaluate(`(document.querySelector('.ev-tab') || {}).textContent || ''`);
  check('页码标签条渲染', tabCount > 0 && /^P6/.test(firstTab), `${tabCount} 个标签，首个 ${firstTab}`);

  const dialogOk = await evaluate(`(() => {
    const p = document.querySelector('.ev-panel');
    const id = p && p.getAttribute('aria-labelledby');
    return !!p && p.getAttribute('role') === 'dialog' && p.getAttribute('aria-modal') === 'true'
      && !!id && !!document.getElementById(id);
  })()`);
  check('dialog 语义完整', dialogOk);

  const focusInside = await evaluate(`document.querySelector('.ev-panel').contains(document.activeElement)`);
  check('打开后焦点进抽屉', focusInside);

  await shot('read-drawer-desktop');

  // ---------- B. Esc 关闭 + 焦点归还 ----------
  console.log('\n[2] 关闭与焦点');
  await pressEscape();
  await sleep(200);
  check('Esc 关闭抽屉', await evaluate(`(() => { const r = document.querySelector('.ev-root'); return !!r && r.hidden; })()`));
  check('焦点回到触发按钮', await evaluate(`document.activeElement && document.activeElement.id === 'prov-src'`));
  check('关闭后 hash 去掉 @p', !/@p\d+$/.test(await evaluate('location.hash')));

  // ---------- C. 深链 #u05@p64 ----------
  console.log('\n[3] 深链');
  await goto(`${ORIGIN}/book/${SLUG}/read/#u05@p64`);
  await waitFor(drawerOpen, '深链自动展开抽屉');
  await sleep(200);
  const selected = await evaluate(`(document.querySelector('.ev-tab[aria-selected="true"]') || {}).textContent || ''`);
  check('深链定位到 P64', selected === 'P64', selected);
  check('hash 保留 @p64', (await evaluate('location.hash')) === '#u05@p64');
  await shot('read-deeplink-p64');

  await pressEscape();
  await sleep(150);

  // 旧链接行为不变
  await goto(`${ORIGIN}/book/${SLUG}/read/#u05`);
  await waitFor(`!!document.querySelector('#prov-src')`, '旧 hash 正常渲染');
  await sleep(200);
  check('旧链接 #u05 不自动开抽屉', !(await evaluate(drawerOpen)));

  // 非法页码：不扩充锚点集合，也不白屏
  await goto(`${ORIGIN}/book/${SLUG}/read/#u05@p9999`);
  await waitFor(drawerOpen, '非法页码仍打开抽屉');
  await sleep(200);
  const fallbackTab = await evaluate(`(document.querySelector('.ev-tab[aria-selected="true"]') || {}).textContent || ''`);
  check('非法页码回落到锚点集合内', /^P(6[3-9]|7[0-9])$/.test(fallbackTab), fallbackTab);
  await pressEscape();
  await sleep(150);

  // ---------- D. 复习页 ----------
  console.log('\n[4] 复习页');
  await goto(`${ORIGIN}/review/?slug=${SLUG}`);
  await waitFor(`!!document.getElementById('reveal-btn')`, '卡片渲染');

  const arrow = async (key, code, vk) => {
    await S('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk });
    await S('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
  };

  // 翻到一张带原文引文的卡：只有 boundary/cloze 带 quote（apply/recall 的答案是改写句）
  const hasQuote = `(() => { const c = document.querySelector('.card-shell'); return c ? c.dataset.hasQuote === '1' : false; })()`;
  let hops = 0;
  while (hops < 12 && !(await evaluate(hasQuote))) {
    await arrow('ArrowRight', 'ArrowRight', 39);
    await sleep(150);
    hops++;
  }
  check('翻到带原文引文的卡', await evaluate(hasQuote), `翻了 ${hops} 张`);

  await arrow(' ', 'Space', 32); // 空格看答案
  await waitFor(`!!document.querySelector('.src-open')`, '看原文按钮出现');

  const srcLabel = await evaluate(`document.querySelector('.src-open').textContent.trim()`);
  check('答案区有「看原文 Pxx」', /看原文 P\d+/.test(srcLabel), srcLabel);

  await evaluate(`document.querySelector('.src-open').click()`);
  await waitFor(drawerOpen, '复习页抽屉打开');
  await waitFor(`!!document.querySelector('.ev-text')`, '复习页正文渲染');
  const reviewLen = await evaluate(`document.querySelector('.ev-text').textContent.length`);
  check('复习页抽屉正文非空', reviewLen > 60, `${reviewLen} 字`);

  const markCount = await evaluate(`document.querySelectorAll('.ev-text mark').length`);
  check('抽屉高亮原文引文', markCount === 1, `${markCount} 处 mark`);
  const metaText = await evaluate(`(document.querySelector('.ev-page-meta') || {}).textContent || ''`);
  check('页头标注已定位', /已定位到本页依据/.test(metaText), metaText.trim().slice(0, 24));
  await shot('review-drawer');
  await pressEscape();
  await sleep(150);

  // 无引文的卡（apply / recall）：不标注任何内容，也不提示「未找到」
  const noQuote = `(() => { const c = document.querySelector('.card-shell'); return c ? c.dataset.hasQuote === '0' : false; })()`;
  let hops2 = 0;
  let noQuoteBtn = false;
  while (hops2 < 12) {
    if (await evaluate(noQuote)) {
      const needReveal = await evaluate(`(() => { const b = document.getElementById('reveal-btn'); return !!b && !b.hidden; })()`);
      if (needReveal) { await arrow(' ', 'Space', 32); await sleep(150); }
      noQuoteBtn = await evaluate(`!!document.querySelector('.src-open')`);
      if (noQuoteBtn) break;
    }
    await arrow('ArrowRight', 'ArrowRight', 39);
    await sleep(150);
    hops2++;
  }
  if (noQuoteBtn) {
    await evaluate(`document.querySelector('.src-open').click()`);
    await waitFor(drawerOpen, '无引文卡抽屉打开');
    await waitFor(`!!document.querySelector('.ev-text')`, '无引文卡正文渲染');
    const markNoQuote = await evaluate(`document.querySelectorAll('.ev-text mark').length`);
    check('无引文卡不出 mark', markNoQuote === 0, `${markNoQuote} 处 mark`);
    check('无引文卡不提示未找到', !(await evaluate(`document.querySelector('.ev-panel').textContent.includes('未找到')`)));
    await pressEscape();
    await sleep(150);
  } else {
    check('无引文卡不出 mark', false, '12 张内没找到无引文且带入口的卡');
  }

  // ---------- E. 门面页 ----------
  console.log('\n[5] 门面页');
  await goto(`${ORIGIN}/book/${SLUG}/`);
  await waitFor(`!!document.querySelector('[data-ev-kind]')`, '门面页出处按钮出现');
  const kindCounts = await evaluate(`(() => {
    const c = {};
    document.querySelectorAll('[data-ev-kind]').forEach((b) => { c[b.dataset.evKind] = (c[b.dataset.evKind] || 0) + 1; });
    return c;
  })()`);
  check('框架/术语/规则均带出处入口', Object.keys(kindCounts).length >= 3, JSON.stringify(kindCounts));

  await evaluate(`document.querySelector('[data-ev-kind="framework"]').click()`);
  await waitFor(drawerOpen, '门面页抽屉打开');
  await waitFor(`!!document.querySelector('.ev-text')`, '门面页正文渲染');
  const noAnchor = await evaluate(`document.querySelector('.ev-state') ? document.querySelector('.ev-state').textContent : ''`);
  check('门面页条目能定位到原文', !/没有页码锚点/.test(noAnchor), noAnchor.trim().slice(0, 40));
  await shot('book-drawer');
  await pressEscape();
  await sleep(150);

  // ---------- F. 搜索页 ----------
  console.log('\n[6] 搜索页');
  await goto(`${ORIGIN}/search/?q=${encodeURIComponent('飞轮')}`);
  await waitFor(`!!document.querySelector('.result-item')`, '搜索结果出现');
  const searchBtn = await evaluate(`document.querySelectorAll('.result-item [data-ev-kind]').length`);
  check('搜索结果带原文入口', searchBtn > 0, `${searchBtn} 个`);
  if (searchBtn > 0) {
    await evaluate(`document.querySelector('.result-item [data-ev-kind]').click()`);
    await waitFor(drawerOpen, '搜索页抽屉打开');
    await waitFor(`!!document.querySelector('.ev-text')`, '搜索页正文渲染');
    check('搜索页抽屉正文非空', (await evaluate(`document.querySelector('.ev-text').textContent.length`)) > 100);
    await shot('search-drawer');
    await pressEscape();
    await sleep(150);
  }

  // ---------- G. 精简包无入口 ----------
  console.log('\n[7] 精简包');
  await goto(`${ORIGIN}/book/ai-career-competition/read/`);
  await waitFor(`!!document.getElementById('unit-body')`, '精简包阅读页渲染');
  await sleep(300);
  check('无 learnkb 的书不显示原文入口', (await evaluate(`document.querySelectorAll('.ev-trigger, #prov-src').length`)) === 0);

  // ---------- H. 390px 全屏 ----------
  console.log('\n[8] 移动端 390px');
  await viewport(390, 844, true);
  await goto(`${ORIGIN}/book/${SLUG}/read/#u05`);
  await waitFor(`!!document.querySelector('#prov-src')`, '移动端溯源入口');
  await evaluate(`document.querySelector('#prov-src').click()`);
  await waitFor(drawerOpen, '移动端抽屉打开');
  await sleep(300);
  const panelW = await evaluate(`Math.round(document.querySelector('.ev-panel').getBoundingClientRect().width)`);
  check('抽屉全屏（=390）', panelW === 390, `${panelW}px`);
  const closable = await evaluate(`!!document.querySelector('.ev-close') && document.querySelector('.ev-close').offsetParent !== null`);
  check('关闭按钮可见可点', closable);
  await shot('read-drawer-mobile');

  await pressEscape();
  await sleep(150);
  check('移动端 Esc 可关闭', !(await evaluate(drawerOpen)));

  // ---------- 汇总 ----------
  const failed = results.filter((r) => !r.ok);
  console.log('\n' + '─'.repeat(60));
  console.log(`断言：${results.length - failed.length} / ${results.length} 通过`);
  if (errors.length) {
    console.log(`\n页面错误 ${errors.length} 条：`);
    for (const e of [...new Set(errors)].slice(0, 8)) console.log(`   - ${String(e).slice(0, 200)}`);
  }
  console.log(`截图：${shots.length} 张 → ${OUT}`);
  if (failed.length || errors.length) {
    exitCode = 1;
    console.log('\n❌ FAIL');
  } else {
    console.log('\n✅ ALL PASS');
  }
} catch (err) {
  console.error(`\n❌ 验收中断：${err.message}`);
  exitCode = 1;
} finally {
  child.kill('SIGKILL');
}

process.exit(exitCode);
