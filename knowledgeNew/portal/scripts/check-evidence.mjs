/**
 * 原文证据层校验（add-evidence-drilldown 任务 1.8）
 *
 * 校验六件事：
 *   1. 每本书 pages 页码唯一且升序，pageCount 自洽
 *   2. 所有锚点页码都落在 pages 内（无越界深链）
 *   3. claim 锚点数 == 该书 unit-records 中带 id 的 claim 总数
 *   4. 抽样页正文确实能在 full_text.md 中找到（原文未被改写）
 *   5. manifest 页数比对（空白页已剔除的告警）
 *   6. 复习卡带的原文引文能在其锚点页内定位（抽屉高亮依赖这条）
 *
 * 用法：node portal/scripts/check-evidence.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORTAL_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(PORTAL_DIR, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const EVIDENCE_DIR = path.join(DIST_DIR, 'data', 'evidence');
const MANIFEST = path.join(DIST_DIR, 'data', 'manifest.json');

if (!fs.existsSync(MANIFEST)) {
  console.error('✗ 未找到 dist/data/manifest.json，请先运行 node portal/build.mjs');
  process.exit(1);
}
if (!fs.existsSync(EVIDENCE_DIR)) {
  console.error('✗ 未找到 dist/data/evidence/，请先运行 node portal/build.mjs');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const rootEntries = fs.readdirSync(ROOT_DIR, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name);

function findBookDir(base) {
  for (const name of rootEntries) {
    if (fs.existsSync(path.join(ROOT_DIR, name, `${base}.page.json`))) return path.join(ROOT_DIR, name);
  }
  return null;
}

function norm(s) {
  return String(s || '').replace(/\s+/g, '');
}

// 与 evidence-drawer.js 的 locate 同一算法：只折叠空白，命中即算，不做模糊匹配
function foldText(text) {
  let out = '';
  let prevSpace = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) { if (!prevSpace) { out += ' '; prevSpace = true; } continue; }
    out += ch;
    prevSpace = false;
  }
  return out;
}

function locateIn(text, probe) {
  if (!text || probe.length < 6) return false;
  return text.includes(probe) || foldText(text).includes(probe);
}

let fail = 0;
let warn = 0;
let checkedBooks = 0;
let totalPages = 0;
let totalAnchors = 0;
let totalClaims = 0;
let totalQuotes = 0;
let totalQuoteHits = 0;

for (const b of manifest.books) {
  const evFile = path.join(EVIDENCE_DIR, `${b.slug}.json`);
  const bookDir = findBookDir(b.base);
  const kbDir = bookDir ? path.join(bookDir, `${b.base}.learnkb`) : null;
  const hasLearnkb = !!kbDir && fs.existsSync(kbDir);
  const problems = [];

  if (!hasLearnkb) {
    if (fs.existsSync(evFile)) {
      fail++;
      console.log(`   ✗ ${b.slug} 无 learnkb 却有 evidence 文件`);
    } else {
      console.log(`   ✓ ${b.slug.padEnd(44)} 精简包，无证据层（预期）`);
    }
    continue;
  }

  if (!fs.existsSync(evFile)) {
    fail++;
    console.log(`   ✗ ${b.slug} 有 learnkb 但缺 evidence 文件`);
    continue;
  }

  const ev = JSON.parse(fs.readFileSync(evFile, 'utf8'));
  checkedBooks++;
  totalPages += ev.pages.length;

  // 1) 页码唯一、升序、pageCount 自洽
  const pageSet = new Set();
  let prev = -1;
  for (const pg of ev.pages) {
    if (pageSet.has(pg.p)) problems.push(`页码重复 P${pg.p}`);
    if (pg.p <= prev) problems.push(`页码未升序 P${pg.p} 在 P${prev} 之后`);
    if (!pg.text) problems.push(`P${pg.p} 正文为空`);
    pageSet.add(pg.p);
    prev = pg.p;
  }
  if (ev.pageCount !== ev.pages.length) problems.push(`pageCount ${ev.pageCount} ≠ pages ${ev.pages.length}`);
  if (ev.schemaVersion !== 'portal/evidence-v1') problems.push(`schemaVersion 异常：${ev.schemaVersion}`);

  // 2) 锚点页码必须落在 pages 内
  for (const bucket of ['unit', 'claim', 'glossary', 'framework', 'rule']) {
    const obj = ev.anchors[bucket] || {};
    for (const [id, list] of Object.entries(obj)) {
      totalAnchors++;
      if (!Array.isArray(list) || !list.length) { problems.push(`${bucket}:${id} 空锚点`); continue; }
      for (const p of list) {
        if (!pageSet.has(p)) problems.push(`${bucket}:${id} 越界深链 P${p}`);
      }
    }
  }

  // 3) claim 锚点数 == unit-records 中带 id 的 claim 数
  const recordsDir = path.join(kbDir, 'unit-records');
  let claimCount = 0;
  if (fs.existsSync(recordsDir)) {
    for (const f of fs.readdirSync(recordsDir).filter((x) => x.endsWith('.json'))) {
      let rec;
      try { rec = JSON.parse(fs.readFileSync(path.join(recordsDir, f), 'utf8')); } catch { continue; }
      for (const c of (rec.claims || [])) if (c && c.id) claimCount++;
    }
  }
  totalClaims += claimCount;
  const claimAnchors = Object.keys(ev.anchors.claim || {}).length;
  if (claimCount && claimAnchors !== claimCount) {
    problems.push(`claim 锚点 ${claimAnchors} ≠ claims ${claimCount}`);
  }

  // 4) 抽样：页正文必须能在 full_text.md 中找到（原文未被改写）
  const fullText = fs.readFileSync(path.join(kbDir, 'full_text.md'), 'utf8');
  const flat = norm(fullText);
  const step = Math.max(1, Math.floor(ev.pages.length / 4));
  for (let i = 0; i < ev.pages.length; i += step) {
    const probe = norm(ev.pages[i].text).slice(0, 24);
    if (probe && !flat.includes(probe)) problems.push(`P${ev.pages[i].p} 正文与 full_text 不一致`);
  }

  // 5) manifest 页数比对（只告警：空白页会导致页数少于 manifest）
  const manifestSrc = path.join(kbDir, 'source_manifest.json');
  if (fs.existsSync(manifestSrc)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifestSrc, 'utf8'));
      const expect = m.sources && m.sources[0] ? Number(m.sources[0].pages) : 0;
      if (expect && expect !== ev.pages.length) {
        warn++;
        problems.push(`页数 ${ev.pages.length}/${expect}（空白页已剔除，warning）`);
      }
    } catch { /* 忽略解析失败 */ }
  }

  // 6) 复习卡带的原文引文必须能在其锚点页内定位（抽屉高亮依赖这条）
  //    卡片答案是改写句、引文才是原文，所以只校验 quote；apply/recall 无 quote 属预期
  const reviewFile = path.join(DIST_DIR, 'data', 'review', `${b.slug}.json`);
  if (fs.existsSync(reviewFile)) {
    let rv;
    try { rv = JSON.parse(fs.readFileSync(reviewFile, 'utf8')); } catch { rv = null; }
    const byPage = new Map(ev.pages.map((pg) => [pg.p, pg.text]));
    let quoted = 0;
    let located = 0;
    for (const card of (rv && rv.cards) || []) {
      if (!card.quote || !Array.isArray(card.pages) || !card.pages.length) continue;
      quoted++;
      const probe = String(card.quote).replace(/\s+/g, ' ').trim().slice(0, 24);
      if (card.pages.some((p) => locateIn(byPage.get(p) || '', probe))) located++;
    }
    totalQuotes += quoted;
    totalQuoteHits += located;
    // 阈值说明：引文跨页被切断时无法整段命中，单书样本又只有几十张卡，
    // 因此 <90% 视为构建问题，90%~97% 只告警
    if (quoted) {
      const rate = located / quoted;
      if (rate < 0.9) {
        problems.push(`引文可在原文定位 ${located}/${quoted}（${(rate * 100).toFixed(1)}%，低于 90%）`);
      } else if (rate < 0.97) {
        problems.push(`引文可在原文定位 ${located}/${quoted}（${(rate * 100).toFixed(1)}%，warning）`);
      }
    }
  }

  if (problems.length) {
    const hard = problems.filter((p) => !p.includes('warning'));
    if (hard.length) fail++; else warn++;
    console.log(`   ${hard.length ? '✗' : '!'} ${b.slug.padEnd(44)} ${problems.slice(0, 4).join('；')}`);
  } else {
    console.log(`   ✓ ${b.slug.padEnd(44)} ${ev.pages.length} 页 · ${claimAnchors} claim 锚点 · ${totalAnchors} 锚点累计`);
  }
}

console.log(`\n汇总：${checkedBooks} 本书 · ${totalPages} 页 · ${totalClaims} claims · ${totalAnchors} 锚点 · 引文可定位 ${totalQuoteHits}/${totalQuotes}`);
if (fail) {
  console.log(`\n❌ ${fail} 本书存在问题`);
  process.exit(1);
}
console.log(`\n✅ NO PROBLEMS${warn ? `（${warn} 项 warning）` : ''} — 页码唯一、锚点不越界、claim 全覆盖、原文可回溯、引文可定位`);
