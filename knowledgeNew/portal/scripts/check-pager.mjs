#!/usr/bin/env node
/**
 * check-pager.mjs — 方法库分页的行为校验（真浏览器，零依赖）
 *
 *   node portal/scripts/check-pager.mjs
 *
 * 需要 Node 22+（全局 WebSocket）和一个已在跑的静态服务（默认 127.0.0.1:8099）。
 * 校验点：默认每页 10 条、页码窗口、上一页/下一页、每页条数切换、筛选后回到第 1 页、
 * 组头在跨页时区分「本页 n / 全书 m」。
 */
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const CHROME =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:8099';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (typeof WebSocket === 'undefined') {
  console.error(`✗ 需要 Node 22+（自带全局 WebSocket），当前 ${process.version}。`);
  process.exit(1);
}

const child = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--no-sandbox',
    '--mute-audio',
    `--user-data-dir=${path.join(os.tmpdir(), `portal-pager-${process.pid}`)}`,
    '--remote-debugging-port=0',
    'about:blank',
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
  child.on('exit', (code) => reject(new Error(`Chrome 提前退出，code=${code}`)));
});

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
      else p.resolve(msg.result);
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject, method }));
  }
}

const results = [];
let exitCode = 0;

try {
  const ws = new WebSocket(await wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('WebSocket 连接失败')), { once: true });
  });

  const cdp = new Cdp(ws);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => cdp.send(method, params, sessionId);

  await S('Page.enable');
  await S('Runtime.enable');
  await S('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 900, deviceScaleFactor: 1, mobile: false,
  });

  async function evaluate(expression) {
    const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error(`求值失败: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    }
    return r.result.value;
  }

  async function waitFor(expression, label, timeout = 15000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try { if (await evaluate(expression)) return; } catch { /* 导航中求值会抛错 */ }
      await sleep(100);
    }
    throw new Error(`等待超时（${label}）：${expression}`);
  }

  const click = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`);
  const setSelect = (sel, value) => evaluate(`(() => {
    const s = document.querySelector(${JSON.stringify(sel)});
    s.value = ${JSON.stringify(value)};
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return s.value;
  })()`);

  function check(name, ok, detail = '') {
    results.push({ name, ok, detail });
    if (!ok) exitCode = 1;
  }

  // ---------------------------------------------------------------- 单页校验
  async function verify({ path: pagePath, cardSel, unit }) {
    await S('Page.navigate', { url: `${ORIGIN}${pagePath}` });
    await waitFor(`document.readyState === 'complete'`, '页面加载');
    await waitFor(`document.querySelectorAll('${cardSel}').length > 0`, '列表渲染');

    const first = await evaluate(`(() => {
      const meta = document.getElementById('meta').textContent;
      const total = Number((meta.match(/(\\d+)\\s*条/) || [])[1]);
      const cards = [...document.querySelectorAll('${cardSel}')];
      return {
        total,
        cards: cards.length,
        pagerHidden: document.getElementById('pager').hidden,
        size: document.getElementById('page-size').value,
        pos: document.querySelector('#pager [data-pos]').textContent.trim(),
        window: [...document.querySelectorAll('#pager [data-btns] button')].map(b => b.textContent.trim()),
        groupCounts: [...document.querySelectorAll('.lib-group-header .count')].map(e => e.textContent.trim()),
        firstCard: cards[0].textContent.slice(0, 40),
        meta,
      };
    })()`);

    const expectedPages = Math.ceil(first.total / 10);
    check(`${pagePath} 默认每页 10 条`, first.cards === 10, `渲染 ${first.cards} 张卡`);
    check(`${pagePath} 每页选择器默认 10`, first.size === '10', `select=${first.size}`);
    check(`${pagePath} 分页条可见`, first.pagerHidden === false, `hidden=${first.pagerHidden}`);
    check(`${pagePath} 页码正确`, first.pos === `第 1 / ${expectedPages} 页`, `实际「${first.pos}」，共 ${first.total} 条`);
    check(`${pagePath} 首页禁用「上一页」`,
      first.window[0].includes('上一页') && await evaluate(`document.querySelector('[data-page="prev"]').disabled === true`));
    check(`${pagePath} meta 显示当前区间`, /\d+–\d+/.test(first.meta), first.meta.trim());
    check(`${pagePath} 组头区分本页/全书`,
      first.groupCounts.some(t => /本页 \d+ \/ 全书 \d+/.test(t)),
      first.groupCounts.join(' | '));

    // 下一页
    await click('#pager [data-page="next"]');
    await waitFor(`document.querySelector('#pager [data-pos]').textContent.includes('第 2')`, '翻到第 2 页');
    const second = await evaluate(`(() => ({
      cards: document.querySelectorAll('${cardSel}').length,
      firstCard: document.querySelector('${cardSel}').textContent.slice(0, 40),
      active: document.querySelector('#pager button.on')?.textContent.trim(),
    }))()`);
    check(`${pagePath} 第 2 页仍是 10 条`, second.cards === 10, `渲染 ${second.cards} 张`);
    check(`${pagePath} 第 2 页内容与第 1 页不同`, second.firstCard !== first.firstCard);
    check(`${pagePath} 当前页码高亮`, second.active === '2', `高亮=${second.active}`);

    // 直接跳页码
    await click('#pager [data-page="3"]');
    await waitFor(`document.querySelector('#pager [data-pos]').textContent.includes('第 3')`, '跳到第 3 页');
    check(`${pagePath} 点页码可直达`, true);

    // 每页 50
    await setSelect('#page-size', '50');
    await waitFor(`document.querySelectorAll('${cardSel}').length > 10`, '切到每页 50');
    const big = await evaluate(`(() => ({
      cards: document.querySelectorAll('${cardSel}').length,
      pos: document.querySelector('#pager [data-pos]').textContent.trim(),
    }))()`);
    check(`${pagePath} 每页 50 生效`, big.cards === 50, `渲染 ${big.cards} 张`);
    check(`${pagePath} 切每页条数回第 1 页`, big.pos === `第 1 / ${Math.ceil(first.total / 50)} 页`, `实际「${big.pos}」`);

    // 搜索后回到第 1 页
    await setSelect('#page-size', '10');
    await click('#pager [data-page="next"]');
    await waitFor(`document.querySelector('#pager [data-pos]').textContent.includes('第 2')`, '回到第 2 页');
    await evaluate(`(() => {
      const q = document.getElementById('q');
      q.value = ${JSON.stringify(unit)};
      q.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(420);
    const searched = await evaluate(`(() => ({
      pos: document.querySelector('#pager [data-pos]').textContent.trim(),
      hidden: document.getElementById('pager').hidden,
      cards: document.querySelectorAll('${cardSel}').length,
      meta: document.getElementById('meta').textContent.trim(),
    }))()`);
    check(`${pagePath} 搜索后回到第 1 页`, searched.pos.startsWith('第 1 /'), `实际「${searched.pos}」`);
    check(`${pagePath} 搜索生效`, /筛选出/.test(searched.meta), searched.meta);

    // 无结果的空态
    await evaluate(`(() => {
      const q = document.getElementById('q');
      q.value = 'zzzz不存在的关键词zzzz';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(420);
    const empty = await evaluate(`(() => ({
      empty: !!document.querySelector('.lib-empty'),
      pagerHidden: document.getElementById('pager').hidden,
    }))()`);
    check(`${pagePath} 空结果显示空态并隐藏分页`, empty.empty && empty.pagerHidden);
  }

  await verify({ path: '/methods/', cardSel: '.method-card', unit: '方法' });

  // 方法卡展开热区：收起态点摘要/正文空白处都要能展开（不再只有 40px 标题条能点）
  await S('Page.navigate', { url: `${ORIGIN}/methods/` });
  await waitFor(`document.querySelectorAll('.method-card').length > 0`, '方法卡渲染');

  async function clickIn(inner) {
    const box = await evaluate(`(() => {
      const card = document.querySelector('.method-card');
      if (!card) return null;
      const el = card.querySelector(${JSON.stringify(inner)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    if (!box) throw new Error(`找不到热区目标: ${inner}`);
    const o = { x: box.x, y: box.y, button: 'left', clickCount: 1, buttons: 1 };
    await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
    await S('Input.dispatchMouseEvent', { type: 'mousePressed', ...o });
    await S('Input.dispatchMouseEvent', { type: 'mouseReleased', ...o });
    await sleep(150);
  }

  const cardState = () => evaluate(`(() => {
    const c = document.querySelector('.method-card');
    return {
      open: c.classList.contains('open'),
      aria: c.querySelector('.method-head').getAttribute('aria-expanded'),
    };
  })()`);

  await clickIn('.method-intro');
  let st = await cardState();
  check('方法卡：收起态点摘要区能展开', st.open === true && st.aria === 'true', JSON.stringify(st));

  await clickIn('.steps .step-action');
  st = await cardState();
  check('方法卡：展开态点正文不会误折叠', st.open === true, JSON.stringify(st));

  await clickIn('.method-head');
  st = await cardState();
  check('方法卡：点标题条可收起', st.open === false && st.aria === 'false', JSON.stringify(st));

  // 深链 ?m= 仍然钉住单条（分页不能把它挤掉）
  const key = process.env.FOCUS_KEY || 'he-lecturer-judgment::u01';
  await S('Page.navigate', { url: `${ORIGIN}/methods/?m=${encodeURIComponent(key)}` });
  await waitFor(`document.querySelectorAll('.method-card').length > 0`, '深链渲染');
  const focus = await evaluate(`(() => ({
    cards: document.querySelectorAll('.method-card').length,
    open: document.querySelectorAll('.method-card.open').length,
    pagerHidden: document.getElementById('pager').hidden,
  }))()`);
  check('/methods/?m= 深链只显示 1 条并展开', focus.cards === 1 && focus.open === 1, JSON.stringify(focus));
  check('/methods/?m= 单条时分页条隐藏', focus.pagerHidden === true);
} catch (err) {
  console.error(`✗ 校验中断：${err.message}`);
  exitCode = 1;
} finally {
  child.kill();
}

for (const r of results) {
  console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok || !r.detail ? '' : `  —  ${r.detail}`}`);
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(exitCode);
