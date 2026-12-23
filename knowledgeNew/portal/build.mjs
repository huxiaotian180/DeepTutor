#!/usr/bin/env node
/**
 * build.mjs — 知识库门户静态站点构建脚本
 *
 * 职责：
 *   1. 扫描工作区根，识别所有含 *.page.json 的书包
 *   2. 提取元数据、结构化内容、md 资源
 *   3. 生成 dist/data/*.json 聚合数据
 *   4. 生成 dist/assets/covers/*.svg 封面
 *   5. 复制原生 HTML + learnkb 白名单文件到 dist/books/:slug/
 *   6. 复制门户前端（src/*）到 dist/，并按书生成 dist/book/:slug/index.html
 *   7. 输出构建摘要
 *
 * 依赖：仅 Node 标准库（Node 16+）
 */

import { promises as fs } from 'fs';
import { watch } from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORTAL_DIR = __dirname;
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SRC_DIR = path.join(PORTAL_DIR, 'src');
const COLLECTIONS_DIR = path.join(PORTAL_DIR, 'collections');
// 资料库清单目录（dist 下，人工维护，构建只负责保留该目录）
const LIBRARY_DATA_DIR = 'library-data';

// ---------- 常量 ----------

const IGNORED_DIRS = new Set([
  'node_modules', 'dist', 'portal', 'openspec', '.git', '.DS_Store',
]);

// learnkb 白名单（D5 决策）
// methodology.md / methodology.json 不放：门户读的是书根目录的 <base>.methodology.md，
// learnkb 里这两份是重复拷贝与适配器源数据，站点运行时不引用
// INDEX.md / glossary.md / cheatsheet.md 也不放：构建读的是书根目录或源包 learnkb，
// 前端从不请求 dist 里的这三份（INDEX/cheatsheet 读入后也无人使用）
const LEARNKB_INCLUDE_FILES = new Set([
  'practice.md',
  'relation-ledger.json', 'action-rule-ledger.json', 'summary-ledger.json',
  'page_map.json', 'source_map.json', 'metadata.json', 'methods.json',
  'unit-dependency-map.json', 'source-heading-index.json', 'source_manifest.json',
]);
// unit-records 只在构建期从源包读取（派生复习卡 / 证据数据），前端只请求 /data/*.json
const LEARNKB_INCLUDE_DIRS = new Set(['units']);

// learnkb 黑名单（明确排除的大文件/目录）
const LEARNKB_EXCLUDE = new Set([
  'visual-evidence', 'full_text.md', 'full_text.txt',
  'content-review.json', 'coverage-audit.json', 'coverage-audit.md',
  'reverse-coverage-report.json', 'performance-report.json',
  'material-security-report.json', 'native-ocr-report.json',
  'folio_map.json', 'page_source_ids.json',
]);

// 封面配色（9 组柔和渐变，按 slug hash 索引）
const COVER_PALETTES = [
  ['#4d68a8', '#7a92c9'], // 雾蓝
  ['#a94f65', '#d68a9c'], // 玫红
  ['#4f806f', '#82b0a0'], // 松绿
  ['#af7a3a', '#d9a86a'], // 暖金
  ['#6b5b95', '#9d8ec4'], // 紫罗兰
  ['#2c6e7f', '#5aa0b0'], // 湖青
  ['#8b4a5e', '#c08497'], // 酒红
  ['#5a6e3a', '#94a870'], // 橄榄
  ['#3d5a80', '#7090b8'], // 深海
];

// ---------- 工具函数 ----------

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function readJsonSafe(p, fallback = null) {
  try { return JSON.parse(await fs.readFile(p, 'utf8')); }
  catch { return fallback; }
}

async function readTextSafe(p, fallback = '') {
  try { return await fs.readFile(p, 'utf8'); }
  catch { return fallback; }
}

async function ensureDir(p) {
  await fs.mkdir(p, { recursive: true });
}

async function writeJson(p, data) {
  await ensureDir(path.dirname(p));
  await fs.writeFile(p, JSON.stringify(data, null, 2), 'utf8');
}

async function writeText(p, text) {
  await ensureDir(path.dirname(p));
  await fs.writeFile(p, text, 'utf8');
}

// 「书转 skill」的模板污染：英文 SKILL 描述被塞进中文字段，常带转义引号与硬截断；
// 作者没取到时还会落成字符串 undefined。命中即视为不可展示，产物里一律置空。
function looksUnlocalized(text) {
  const t = String(text ?? '').trim();
  if (!t) return false;
  if (t === 'undefined' || t === 'null') return true;
  if (t.includes('\\"') || /…$/.test(t) || /^Knowledge base from/.test(t)) return true;
  const cjk = (t.match(/[\u4e00-\u9fa5]/g) || []).length;
  return t.length > 40 && cjk / t.length < 0.15;
}

function cleanMetaText(value) {
  const t = String(value ?? '').trim();
  return looksUnlocalized(t) ? '' : t;
}

// 机器枚举只在 manifest 里保留原值，界面统一用中文标签
const SOURCE_TYPE_LABELS = { book: '书籍', document: '文档', article: '文章', course: '课程', video: '视频', podcast: '播客', paper: '论文' };
const DEPTH_LABELS = { systematic: '系统梳理', overview: '总览', practical: '实操', deep: '精读' };

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// 中文 1 个字宽 1em，西文/数字约 0.55em：换行与缩字号都按这个视觉宽度算，
// 才能避免「AI 重塑商业1 / 0讲」这种把数字拆到两行的情况
function charW(ch) {
  return /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? 1 : 0.55;
}
function visualLen(s) {
  return [...String(s)].reduce((n, ch) => n + charW(ch), 0);
}

function truncateByWidth(s, max) {
  let out = '';
  let w = 0;
  for (const ch of String(s)) {
    const cw = charW(ch);
    if (w + cw > max) return out;
    out += ch;
    w += cw;
  }
  return out;
}

const NO_LINE_START = /^[，。、；：？！）】》」』”’…—·%]/;

function wrapText(text, maxChars) {
  // 先按总宽算出应该占几行，再均分成每行容量：
  // 不这么做的话「《领导力（第7版）：如何在组织中成就卓越》系统学习」会末行只剩一个“习”
  const src = String(text).trim();
  const total = visualLen(src);
  const want = Math.min(4, Math.max(1, Math.ceil(total / maxChars)));
  const per = Math.max(2, Math.ceil(total / want));

  // token：连续西文数字（连带尾随标点）算一个整体，中文逐字，空格单独
  const tokens = src.match(/[A-Za-z0-9]+[）》」』】%]*|[^\x00-\x7F]|[ \t]+/g) || [];
  const lines = [];
  let cur = '';
  let w = 0;
  for (const tk of tokens) {
    const tw = visualLen(tk);
    if (w + tw > per && cur.trim()) {
      let line = cur.trim();
      // 避头尾：标点不能落在行首，把它前面的一个字一起带到下一行
      if (NO_LINE_START.test(tk) && [...line].length > 1) {
        const chars = [...line];
        const carry = chars.pop();
        lines.push(chars.join(''));
        cur = carry;
        w = visualLen(cur);
      } else {
        lines.push(line);
        cur = '';
        w = 0;
      }
    }
    cur += tk;
    w += tw;
  }
  if (cur.trim()) lines.push(cur.trim());

  if (lines.length > 4) {
    const out = lines.slice(0, 4);
    out[3] += '…';
    return out;
  }
  return lines;
}

// 构建时间戳：默认取全部书籍源数据的最新 mtime，SOURCE_DATE_EPOCH 可覆盖。
// 数据源不变时时间戳固定，产物才能做到字节级复现。
// 人工域标注的命中记录：构建结束时报告未匹配到方法的键，避免标注悄悄失效
const USED_METHOD_DOMAIN_OVERRIDES = new Set();

let BUILD_TIME = (() => {
  const epochText = process.env.SOURCE_DATE_EPOCH;
  const epoch = Number(epochText);
  return epochText && Number.isFinite(epoch)
    ? new Date(epoch * 1000).toISOString()
    : new Date().toISOString();
})();

async function latestSourceMtime(bookDirs) {
  const epochText = process.env.SOURCE_DATE_EPOCH;
  const epoch = Number(epochText);
  if (epochText && Number.isFinite(epoch)) return new Date(epoch * 1000).toISOString();

  let latest = 0;
  const walk = async (dir) => {
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) { await walk(p); continue; }
      try {
        const st = await fs.stat(p);
        if (st.mtimeMs > latest) latest = st.mtimeMs;
      } catch {}
    }
  };
  for (const bd of bookDirs) await walk(bd.dir);
  return latest > 0 ? new Date(latest).toISOString() : new Date().toISOString();
}

async function dirSize(dir) {
  let total = 0;
  if (!(await exists(dir))) return 0;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += await dirSize(p);
    else {
      try { total += (await fs.stat(p)).size; } catch {}
    }
  }
  return total;
}

function fmtSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ---------- 扫描书包 ----------

async function scanBooks(rootDir, slugMap) {
  const entries = await fs.readdir(rootDir, { withFileTypes: true });
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (IGNORED_DIRS.has(entry.name)) continue;
    if (entry.name.startsWith('.')) continue;

    const dir = path.join(rootDir, entry.name);
    const files = await fs.readdir(dir);
    const pageJsonFile = files.find(f => f.endsWith('.page.json'));
    if (!pageJsonFile) continue;

    const base = pageJsonFile.replace(/\.page\.json$/, '');
    const slug = slugMap[entry.name] || base;

    found.push({ dir, folderName: entry.name, base, slug });
  }
  return found;
}

// ---------- 读取一本书 ----------

/**
 * 从 glossary.md 取术语问题域：`**术语** — 定义 (Ch N · 域)`。
 * 章节包生成物可能由旧流程产出、不带 domains；以 md 为准补一次，
 * 保证「只改 glossary.md」也能让问题域生效（rumelt 的生成物已带域，合并结果一致）。
 */
function parseGlossaryDomainMap(md) {
  const map = new Map();
  // 兼容三种写法：`**术语** — 定义（Ch 2 · 域）` / `**术语**（pīn yīn）: 定义（Ch 2 · 域）`
  // / `**术语** — 定义（Ch 1、Ch 5 · 域）`；术语行本身不含 Ch 标注时跳过
  const re = /^(?:[-*]\s*)?\*\*(.+?)\*\*(?:\s*[（(][^）)]*[）)])?\s*(?:[—–-]|：|:)\s*(.+)$/;
  for (const line of String(md || '').split(/\r?\n/)) {
    const m = line.match(re);
    if (!m) continue;
    const ann = /[（(]\s*Ch\s*\d+(?:\s*[,，、]\s*Ch\s*\d+)*(?:\s*[·•]\s*([^）)]+?))?\s*[）)]\s*[。.]?\s*$/.exec(m[2]);
    if (!ann || !ann[1]) continue;
    const domains = ann[1].split(/[、,，/|]/).map(s => s.trim()).filter(Boolean);
    if (domains.length) map.set(m[1].trim(), domains);
  }
  return map;
}

/**
 * 从 glossary.md 解析术语：`**术语** — 定义 (ch00, ch07)`。
 * 章节包没带 page.json.glossary 时用它兜底，术语、单元归属、目录都从 md 重建。
 * 兼容三种常见写法：破折号 / 中文冒号 / 英文冒号作分隔符；章号写 `ch01`、`Ch 1` 或裸数字 `(1)`。
 */
function parseGlossaryMarkdown(md, chapterUnitMap, bookTitle) {
  const terms = [];
  let category = '领域术语';
  const re = /^(?:[-*]\s*)?\*\*(.+?)\*\*(?:\s*[（(][^）)]*[）)])?\s*(?:[—–-]|：|:)\s*(.+?)(?:\s*[（(]\s*(?:(?:ch|chapter)\s*)?(\d+(?:\s*[,，、]\s*(?:(?:ch|chapter)\s*)?\d+)*)(?:\s*[·•][^）)]*)?\s*[）)])?\s*[。.]?\s*$/i;
  for (const raw of String(md || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = /^##\s+(.+)$/.exec(line);
    if (heading) {
      // 分类标题常带章号，如 `## 一、AI 产业化（Ch 1）`，展示时去掉章号尾巴
      category = heading[1].replace(/[（(]\s*(?:ch|chapter)\s*\d+[^）)]*[）)]\s*$/i, '').trim();
      continue;
    }
    if (/^#\s/.test(line)) continue;
    const m = re.exec(line);
    if (!m) continue;
    const term = m[1].trim();
    const definition = m[2].trim();
    if (!term || !definition) continue;
    const units = [];
    if (m[3]) {
      for (const c of m[3].matchAll(/(?:ch|chapter)?\s*(\d+)/gi)) {
        const uid = chapterUnitMap.get(Number(c[1]));
        if (uid && !units.includes(uid)) units.push(uid);
      }
    }
    terms.push({
      id: `gl${String(terms.length + 1).padStart(2, '0')}`,
      term,
      category,
      definition,
      context: '',
      related: [],
      units,
      firstUnitId: units[0] || '',
      domains: [],
      source: bookTitle ? `《${bookTitle}》· glossary.md` : 'glossary.md',
    });
  }
  return terms;
}

/**
 * 章号 → 读者单元 id。
 * adapter 按 chapters/chNN-*.md 的排序位次分配单元 id（u01、u02…），
 * 章号本身不等于单元 id：从 ch00 起编排的书（如《好战略，坏战略》），
 * ch00 对应 u01。直接拿 `u${章号}` 会让试卷归章与方法论连边整体错位一格。
 */
async function buildChapterUnitMap(dir) {
  const map = new Map();
  let files = [];
  try {
    files = await fs.readdir(path.join(dir, 'chapters'));
  } catch {
    return map;
  }
  const rows = [];
  for (const f of files) {
    const m = /^ch(\d+)-.*\.md$/.exec(f);
    if (m) rows.push({ num: Number(m[1]), file: f });
  }
  rows.sort((a, b) => a.num - b.num || a.file.localeCompare(b.file));
  rows.forEach((r, i) => {
    map.set(r.num, `u${String(i + 1).padStart(2, '0')}`);
  });
  return map;
}

async function readBook({ dir, base, slug, folderName }, tagsMap, methodDomainOverrides = {}) {
  const warnings = [];
  const repairs = [];
  const p = (name) => path.join(dir, name);
  const learnkbDir = p(`${base}.learnkb`);

  const pageJson = await readJsonSafe(p(`${base}.page.json`), {});
  const deliveryJson = await readJsonSafe(p(`${base}.delivery.json`), null);
  // 方法论正文：优先书籍根目录 methodology.md（旧版 base.methodology.md 仅作兼容回退），用于搜索索引与门面页回退
  const methodologyMd = await readTextSafe(p('methodology.md'))
    || await readTextSafe(p(`${base}.methodology.md`));

  if (!pageJson.meta) warnings.push(`${slug}: page.json.meta 缺失`);
  if (!pageJson.hero) warnings.push(`${slug}: page.json.hero 缺失`);

  const meta = pageJson.meta || {};
  const hero = pageJson.hero || {};
  // 污染字段在读取阶段就置空：产物不出现 undefined 与英文模板，源 page.json 保持原样
  const hiddenFields = [];
  const metaText = (value, label) => {
    const raw = String(value ?? '').trim();
    if (!raw) return '';
    const cleaned = cleanMetaText(raw);
    if (!cleaned) hiddenFields.push(label);
    return cleaned;
  };
  const creator = metaText(meta.creator, 'meta.creator');
  // adapter 的兜底文案是模板句，不算手写：置空后交给 deriveBookSummary 派生结构化摘要
  const ADAPTER_LEDE = /^本书共\s*\d+\s*章，系统梳理核心框架、方法与边界。$/;
  const ADAPTER_THESIS = /^围绕《.+》的核心框架与可执行方法。$/;
  let lede = metaText(hero.lede, 'hero.lede');
  let thesis = metaText(hero.thesis, 'hero.thesis');
  if (ADAPTER_LEDE.test(lede)) {
    lede = '';
    warnings.push(`${slug}: hero.lede 为 adapter 模板句，改用结构化摘要`);
  }
  if (ADAPTER_THESIS.test(thesis)) {
    thesis = '';
    warnings.push(`${slug}: hero.thesis 为 adapter 模板句，改用方法论根节点`);
  }
  if (!creator) warnings.push(`${slug}: 缺少作者，封面与门面将不展示作者行`);
  if (hiddenFields.length) {
    warnings.push(`${slug}: 已隐藏污染字段 ${hiddenFields.join('、')}（源数据待补）`);
  }
  const sourceType = cleanMetaText(meta.sourceType);
  const learningDepth = cleanMetaText(meta.learningDepth);
  const glossaryMd = await readTextSafe(p('glossary.md'));
  const chapterUnitMap = await buildChapterUnitMap(dir);
  const glossaryDomains = parseGlossaryDomainMap(glossaryMd);
  let glossaryRaw = Array.isArray(pageJson.glossary) ? pageJson.glossary : [];
  if (!glossaryRaw.length) {
    const fromMd = parseGlossaryMarkdown(glossaryMd, chapterUnitMap, meta.title);
    if (fromMd.length) {
      glossaryRaw = fromMd;
      repairs.push(`${slug}: page.json.glossary 为空，已从 glossary.md 解析 ${fromMd.length} 条术语`);
    }
  }
  const glossary = glossaryRaw.map((g) => {
    if (Array.isArray(g.domains) && g.domains.length) return g;
    const domains = glossaryDomains.get(String(g.term || '').trim());
    return domains ? { ...g, domains } : g;
  });
  // 补齐后的术语回填到 page.json：dist 里书页数据也带完整术语，下游不必各自兜底
  if (glossary.length) pageJson.glossary = glossary;
  const frameworks = Array.isArray(pageJson.frameworks) ? pageJson.frameworks : [];
  const contentUnits = Array.isArray(pageJson.contentUnits) ? pageJson.contentUnits : [];
  const methodLibrary = pageJson.methodLibrary || {};
  // 方法卡缺问题域时在构建入口统一补齐：人工标注优先，其次关键词推断；
  // methods.json、术语域、检索共用这一份结果
  const methodDomainCounts = new Map();
  let overrideHits = 0;
  for (const m of (Array.isArray(methodLibrary.methods) ? methodLibrary.methods : [])) {
    if (!m || m.domain) continue;
    const overrideKey = `${slug}::${m.id}`;
    const override = methodDomainOverrides[overrideKey];
    if (override && DOMAIN_ORDER.includes(override)) {
      m.domain = override;
      overrideHits++;
      USED_METHOD_DOMAIN_OVERRIDES.add(overrideKey);
      continue;
    }
    const domain = inferMethodDomain(m);
    if (!domain) continue;
    m.domain = domain;
    methodDomainCounts.set(domain, (methodDomainCounts.get(domain) || 0) + 1);
  }
  if (overrideHits) {
    repairs.push(`${slug}: ${overrideHits} 条方法使用 method-domains.json 人工域标注`);
  }
  if (methodDomainCounts.size) {
    const detail = DOMAIN_ORDER.filter(d => methodDomainCounts.has(d))
      .map(d => `${d} ${methodDomainCounts.get(d)}`).join(' / ');
    const total = [...methodDomainCounts.values()].reduce((a, b) => a + b, 0);
    repairs.push(`${slug}: ${total} 条方法缺 domain，已按关键词自动推断（${detail}）`);
  }
  const methodology = pageJson.methodology || {};
  const methClean = {
    ...methodology,
    problem: metaText(methodology.problem, 'methodology.problem'),
    outcome: metaText(methodology.outcome, 'methodology.outcome'),
  };

  const hasLearnkb = await exists(learnkbDir);
  const hasSystematicSummary = await exists(path.join(dir, 'systematic-summary.md'));
  const hasFullText = await exists(path.join(dir, 'full_text.txt'));
  let unitFiles = [];
  if (hasLearnkb) {
    const unitsDir = path.join(learnkbDir, 'units');
    if (await exists(unitsDir)) {
      unitFiles = (await fs.readdir(unitsDir)).filter(f => f.endsWith('.md')).sort();
    }
  } else {
    warnings.push(`${slug}: learnkb/ 不存在（精简包）`);
  }

  return {
    slug, base, folderName, dir,
    hasSystematicSummary,
    hasFullText,
    paths: {
      html: `/books/${slug}/${base}.html`,
      pageJson: `/books/${slug}/${base}.page.json`,
      methodology: `/books/${slug}/${base}.methodology.md`,
      learnkb: hasLearnkb ? `/books/${slug}/${base}.learnkb/` : null,
    },
    meta: {
      title: meta.title || base,
      creator,
      sourceType,
      sourceTypeLabel: SOURCE_TYPE_LABELS[sourceType] || '',
      mode: meta.mode || 'overview',
      learningDepth,
      learningDepthLabel: DEPTH_LABELS[learningDepth] || '',
      language: meta.language || 'zh-CN',
      initialTheme: meta.initialTheme || 'warm-paper',
      pageId: meta.pageId || slug,
    },
    hero: {
      eyebrow: hero.eyebrow || '',
      title: hero.title || meta.title || base,
      lede,
      thesis,
    },
    counts: {
      units: contentUnits.length || unitFiles.length,
      frameworks: frameworks.length,
      glossary: glossary.length,
      methods: Array.isArray(methodLibrary.methods) ? methodLibrary.methods.length : 0,
    },
    hasLearnkb,
    hasUnits: unitFiles.length > 0,
    hasDelivery: !!deliveryJson,
    tags: tagsMap[slug] || [],
    _data: {
      pageJson,
      glossary, frameworks, contentUnits,
      methodLibrary, methodology: methClean,
      chapterUnitMap,
      methodologyMd, glossaryMd,
      unitFiles, learnkbDir,
    },
    warnings,
    repairs,
  };
}

// ---------- 封面生成 ----------

function generateCoverSvg(book, index = 0) {
  const palette = COVER_PALETTES[hashStr(book.slug) % COVER_PALETTES.length];
  const [c1, c2] = palette;
  const title = book.meta.title || book.slug;
  const creator = book.meta.creator || '';
  const titleLines = wrapText(title, 8);
  // 作者固定占一行：折行会出现「罗伯特·德博德（ / Robert de」这种把外文名截断的情况，
  // 完整作者信息卡片正文里已经有，封面上单行截断反而干净
  const creatorText = creator ? String(creator).replace(/\s+/g, ' ').trim() : '';
  const creatorLine = visualLen(creatorText) > 19 ? `${truncateByWidth(creatorText, 18)}…` : creatorText;
  const gradId = `g-${book.slug}`;

  // 字号跟着最长一行走：字少的书名掉大字号占满宽度，字多的自动缩。
  // 还要按行数封顶——行数越多字号必须越小，否则 4 行时标题会顶到底部标签
  const maxLen = Math.max(...titleLines.map(visualLen));
  const maxByLines = titleLines.length >= 4 ? 26 : titleLines.length === 3 ? 30 : 40;
  const titleSize = Math.max(19, Math.min(maxByLines, Math.floor(246 / maxLen)));
  const lineH = Math.round(titleSize * 1.42);

  const centerY = 196;
  const firstY = centerY - ((titleLines.length - 1) * lineH) / 2;
  const titleSvg = titleLines.map((line, i) =>
    `<text x="150" y="${Math.round(firstY + i * lineH)}" text-anchor="middle" fill="#fff" font-family="PingFang SC, Songti SC, sans-serif" font-size="${titleSize}" font-weight="600" letter-spacing="${titleSize >= 30 ? 2 : 1}">${escapeXml(line)}</text>`
  ).join('\n  ');

  // 作者固定跟在标题块下方 42px，不再参与垂直居中
  const authorY = firstY + (titleLines.length - 1) * lineH + 42;
  const creatorSvg = creatorLine
    ? `<text x="150" y="${Math.round(authorY)}" text-anchor="middle" fill="#fff" fill-opacity="0.74" font-family="PingFang SC, sans-serif" font-size="12.5">${escapeXml(creatorLine)}</text>`
    : '';

  // 顶部序号 + 主标签、底部副标签：用书本身的信息堵住上下两块空，不与卡片正文重复
  const kicker = `NO.${String(index + 1).padStart(2, '0')}${book.tags?.[0] ? ` · ${book.tags[0]}` : ''}`;
  const footer = (book.tags || []).slice(1, 3).join(' · ');
  const footerSvg = footer
    ? `<line x1="128" y1="336" x2="172" y2="336" stroke="#fff" stroke-opacity="0.32" stroke-width="1"/>
  <text x="150" y="358" text-anchor="middle" fill="#fff" fill-opacity="0.6" font-family="PingFang SC, sans-serif" font-size="11" letter-spacing="1">${escapeXml(footer)}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" width="300" height="400" role="img" aria-label="${escapeXml(title)}">
  <defs>
    <linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="300" height="400" fill="url(#${gradId})"/>
  <rect x="18" y="18" width="264" height="364" fill="none" stroke="#fff" stroke-opacity="0.28" stroke-width="1"/>
  <circle cx="252" cy="42" r="76" fill="#fff" fill-opacity="0.07"/>
  <circle cx="52" cy="352" r="84" fill="#fff" fill-opacity="0.05"/>
  <text x="150" y="64" text-anchor="middle" fill="#fff" fill-opacity="0.6" font-family="PingFang SC, sans-serif" font-size="11" letter-spacing="3">${escapeXml(kicker)}</text>
  ${titleSvg}
  ${creatorSvg}
  ${footerSvg}
</svg>
`;
}

// 一级集合封面：沿用书的渐变底，标题换成集合名，顶部标「系列课程」
function generateCollectionCoverSvg(collection) {
  const palette = COVER_PALETTES[hashStr(collection.id) % COVER_PALETTES.length];
  const [c1, c2] = palette;
  const title = collection.title || collection.id;
  const titleLines = wrapText(title, 8);
  const gradId = `g-col-${collection.id}`;
  const maxLen = Math.max(...titleLines.map(visualLen));
  const maxByLines = titleLines.length >= 3 ? 30 : 38;
  const titleSize = Math.max(19, Math.min(maxByLines, Math.floor(246 / maxLen)));
  const lineH = Math.round(titleSize * 1.42);
  const centerY = 196;
  const firstY = centerY - ((titleLines.length - 1) * lineH) / 2;
  const titleSvg = titleLines.map((line, i) =>
    `<text x="150" y="${Math.round(firstY + i * lineH)}" text-anchor="middle" fill="#fff" font-family="PingFang SC, Songti SC, sans-serif" font-size="${titleSize}" font-weight="600" letter-spacing="${titleSize >= 30 ? 2 : 1}">${escapeXml(line)}</text>`
  ).join('\n  ');
  const kicker = `系列课程${collection.tags?.length ? ` · ${collection.tags[collection.tags.length - 1]}` : ''}`;
  const footer = (collection.tags || []).slice(0, 2).join(' · ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" width="300" height="400" role="img" aria-label="${escapeXml(title)}">
  <defs>
    <linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="300" height="400" fill="url(#${gradId})"/>
  <rect x="18" y="18" width="264" height="364" fill="none" stroke="#fff" stroke-opacity="0.28" stroke-width="1"/>
  <circle cx="252" cy="42" r="76" fill="#fff" fill-opacity="0.07"/>
  <circle cx="52" cy="352" r="84" fill="#fff" fill-opacity="0.05"/>
  <text x="150" y="64" text-anchor="middle" fill="#fff" fill-opacity="0.6" font-family="PingFang SC, sans-serif" font-size="11" letter-spacing="3">${escapeXml(kicker)}</text>
  ${titleSvg}
  <text x="150" y="358" text-anchor="middle" fill="#fff" fill-opacity="0.6" font-family="PingFang SC, sans-serif" font-size="11" letter-spacing="1">${escapeXml(footer || `${collection.books.length} 门内容`)}</text>
</svg>
`;
}

// ---------- 一级集合配置 ----------

// 读取 portal/collections/*.json：失败直接终止构建；空集合跳过并告警；
// 未归属任何集合的二级自动进「未分组」，保证首页不丢内容。
async function loadCollections(books) {
  const files = await fs.readdir(COLLECTIONS_DIR).catch(() => []);
  const jsonFiles = files.filter((f) => f.endsWith('.json')).sort();
  const validSlugs = new Set(books.map((b) => b.slug));
  const ids = new Map();
  const slugOwner = new Map();
  const raw = [];

  for (const file of jsonFiles) {
    const full = path.join(COLLECTIONS_DIR, file);
    const rel = path.relative(ROOT_DIR, full);
    let data;
    try {
      data = JSON.parse(await fs.readFile(full, 'utf8'));
    } catch (err) {
      throw new Error(`集合配置解析失败：${rel}（${err.message}）`);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(`集合配置必须是对象：${rel}`);
    }
    const id = String(data.id || '').trim();
    if (!id) throw new Error(`集合配置缺少 id：${rel}`);
    if (ids.has(id)) throw new Error(`集合 id 重复：${id}（${rel} 与 ${ids.get(id)}）`);
    ids.set(id, rel);
    if (!String(data.title || '').trim()) throw new Error(`集合缺少 title：${id}（${rel}）`);
    if (!Array.isArray(data.books)) throw new Error(`集合 books 必须是数组：${id}（${rel}）`);
    for (const rawSlug of data.books) {
      const slug = String(rawSlug || '').trim();
      if (!validSlugs.has(slug)) {
        throw new Error(`集合 ${id} 引用了不存在的二级：${slug || '(空)'}（${rel}）`);
      }
      if (slugOwner.has(slug)) {
        throw new Error(`二级 ${slug} 同时属于集合 ${slugOwner.get(slug)} 与 ${id}`);
      }
      slugOwner.set(slug, id);
    }
    raw.push({ data, id });
  }

  const skipped = [];
  const collections = [];
  for (const { data, id } of raw) {
    const slugs = data.books.map((s) => String(s).trim()).filter(Boolean);
    if (!slugs.length) {
      skipped.push(id);
      continue;
    }
    collections.push({
      id,
      order: Number.isFinite(Number(data.order)) ? Number(data.order) : 100,
      title: String(data.title).trim(),
      eyebrow: String(data.eyebrow || ''),
      subtitle: String(data.subtitle || ''),
      lede: String(data.lede || ''),
      thesis: String(data.thesis || ''),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      coverSource: String(data.cover || ''),
      cover: '',
      books: slugs,
    });
  }

  const ungrouped = books.filter((b) => !slugOwner.has(b.slug)).map((b) => b.slug);
  if (ungrouped.length) {
    collections.push({
      id: 'ungrouped',
      order: 10000,
      title: '未分组',
      eyebrow: '自动归档',
      subtitle: '还没有归入系列的内容',
      lede: '这些内容暂未配置一级集合，先放在这里，避免在首页丢失。',
      thesis: '',
      tags: [],
      coverSource: '',
      cover: '',
      books: ungrouped,
      auto: true,
    });
  }

  collections.sort((a, b) => (a.order - b.order) || a.id.localeCompare(b.id));
  return { collections, skipped, ungrouped };
}

// 一级封面：默认生成渐变 SVG；配置 cover 时复制指定文件并沿用其扩展名
async function emitCollectionCovers(collections, warnings) {
  for (const c of collections) {
    let source = '';
    if (c.coverSource) {
      const abs = path.isAbsolute(c.coverSource) ? c.coverSource : path.join(ROOT_DIR, c.coverSource);
      if (await fileExists(abs)) source = abs;
      else warnings.push(`集合 ${c.id} 的 cover 不存在：${c.coverSource}，已回退为自动封面`);
    }
    if (source) {
      const ext = path.extname(source).toLowerCase() || '.svg';
      const destName = `collection-${c.id}${ext}`;
      const destDir = path.join(DIST_DIR, 'assets', 'covers');
      await fs.mkdir(destDir, { recursive: true });
      await fs.copyFile(source, path.join(destDir, destName));
      c.cover = `/assets/covers/${destName}`;
    } else {
      const destName = `collection-${c.id}.svg`;
      await writeText(path.join(DIST_DIR, 'assets', 'covers', destName), generateCollectionCoverSvg(c));
      c.cover = `/assets/covers/${destName}`;
    }
  }
}

// ---------- 跨书连接数据构建（graph.json） ----------

function buildGraph(books) {
  const nodes = [];
  const edges = [];
  const nodeIndex = new Map(); // id -> node

  // 节点：所有 glossary 条目
  for (const book of books) {
    for (const g of book._data.glossary) {
      const label = g.term || g.label || g.id;
      if (!label) continue;
      const id = `${book.slug}::${label}`;
      if (nodeIndex.has(id)) continue;
      const node = {
        id,
        label,
        book: book.slug,
        bookTitle: book.meta.title,
        category: g.category || '',
        definition: g.definition || '',
        context: g.context || '',
        related: g.related || [],
        units: g.units || [],
        source: g.source || '',
      };
      nodes.push(node);
      nodeIndex.set(id, node);
    }
  }

  // 跨书边：完全同名（D6 规则 1）
  const byLabel = new Map(); // label -> [bookSlug, ...]
  for (const n of nodes) {
    if (!byLabel.has(n.label)) byLabel.set(n.label, []);
    byLabel.get(n.label).push(n.book);
  }
  for (const [label, slugs] of byLabel.entries()) {
    if (slugs.length < 2) continue;
    const uniq = [...new Set(slugs)];
    for (let i = 0; i < uniq.length; i++) {
      for (let j = i + 1; j < uniq.length; j++) {
        edges.push({
          id: `xbook::identical::${label}::${uniq[i]}-${uniq[j]}`,
          from: `${uniq[i]}::${label}`,
          to: `${uniq[j]}::${label}`,
          type: 'cross-book-identical',
          confidence: 1.0,
          label,
        });
      }
    }
  }

  // 跨书边：glossary.related 命中其他书的术语（D6 规则 2）
  const globalLabels = new Map(); // label -> Set(bookSlug)
  for (const n of nodes) {
    if (!globalLabels.has(n.label)) globalLabels.set(n.label, new Set());
    globalLabels.get(n.label).add(n.book);
  }
  for (const book of books) {
    for (const g of book._data.glossary) {
      const fromLabel = g.term;
      if (!fromLabel) continue;
      for (const rel of (g.related || [])) {
        const holders = globalLabels.get(rel);
        if (!holders) continue;
        for (const otherBook of holders) {
          if (otherBook === book.slug) continue;
          const edgeId = `xbook::related::${book.slug}::${fromLabel}->${otherBook}::${rel}`;
          if (edges.some(e => e.id === edgeId)) continue;
          edges.push({
            id: edgeId,
            from: `${book.slug}::${fromLabel}`,
            to: `${otherBook}::${rel}`,
            type: 'cross-book-related',
            confidence: 0.9,
            label: rel,
          });
        }
      }
    }
  }

  return { nodes, edges };
}

// ---------- 搜索索引 ----------

function buildSearchIndex(books) {
  const entries = [];
  for (const book of books) {
    // glossary
    for (const g of book._data.glossary) {
      const termId = g.id || g.term;
      entries.push({
        id: `${book.slug}::glossary::${termId}`,
        book: book.slug,
        bookTitle: book.meta.title,
        type: 'glossary',
        title: g.term || '',
        body: [g.definition, g.context].filter(Boolean).join('\n'),
        // 与 /glossary/ 渲染的 DOM id 一致，搜索可直接定位到词条
        anchor: `g-${book.slug}-${termId}`,
      });
    }
    // contentUnits
    for (const u of book._data.contentUnits) {
      const body = [
        u.core,
        Array.isArray(u.takeaways) ? u.takeaways.join('\n') : '',
        Array.isArray(u.conclusions) ? u.conclusions.join('\n') : '',
      ].filter(Boolean).join('\n');
      entries.push({
        id: `${book.slug}::unit::${u.id}`,
        book: book.slug,
        bookTitle: book.meta.title,
        type: 'unit',
        title: u.title || u.label || u.id,
        body,
        anchor: `unit-${u.id}`,
      });
    }
    // methodology
    if (book._data.methodologyMd) {
      entries.push({
        id: `${book.slug}::methodology`,
        book: book.slug,
        bookTitle: book.meta.title,
        type: 'methodology',
        title: '核心模型',
        body: book._data.methodologyMd.slice(0, 5000),
        anchor: 'methodology',
      });
    }
    // frameworks
    for (const f of book._data.frameworks) {
      entries.push({
        id: `${book.slug}::framework::${f.id}`,
        book: book.slug,
        bookTitle: book.meta.title,
        type: 'framework',
        title: f.name || f.id,
        body: [f.oneLine, f.when].filter(Boolean).join('\n'),
        anchor: `framework-${f.id}`,
      });
    }
    // methodLibrary：进入全局搜索，命中后直达 /methods/ 并展开该卡
    const libMethods = Array.isArray(book._data.methodLibrary && book._data.methodLibrary.methods)
      ? book._data.methodLibrary.methods : [];
    for (const m of libMethods) {
      const methodId = m.id || m.methodId || '';
      entries.push({
        id: `${book.slug}::method::${methodId}`,
        book: book.slug,
        bookTitle: book.meta.title,
        type: 'method',
        // 字段兜底与 aggregateMethods 保持一致，否则搜索列表里会显示裸 id
        title: m.title || m.name || methodId,
        body: [
          m.summary || m.oneLine,
          m.when || m.applicableWhen,
          Array.isArray(m.limits) ? m.limits.join('\n') : '',
        ].filter(Boolean).join('\n'),
        // methods.js 的卡片键是 `<slug>::<methodId>`，用它才能精确定位并展开
        anchor: `${book.slug}::${methodId}`,
      });
    }
  }
  return { entries };
}

// 从当前搜索索引里挑选热门词：优先框架名，其次术语；按书轮流取，避免一本书刷屏
function buildHotSearches(searchIndex, limit = 8) {
  const byBook = new Map();
  for (const type of ['framework', 'glossary']) {
    for (const e of searchIndex.entries) {
      if (e.type !== type) continue;
      const term = (e.title || '').trim();
      if (term.length < 2 || term.length > 12) continue;
      if (/[，。；：、,.;:!?！？\s]/.test(term)) continue;
      const list = byBook.get(e.book) || [];
      if (!list.includes(term)) list.push(term);
      byBook.set(e.book, list);
    }
  }
  const lists = [...byBook.values()];
  const words = [];
  for (let i = 0; words.length < limit && lists.some((l) => l.length > i); i++) {
    for (const list of lists) {
      if (words.length >= limit) break;
      if (list[i] && !words.includes(list[i])) words.push(list[i]);
    }
  }
  return words;
}

// ---------- 方法库聚合 ----------

// 方法卡上的「出处 / 涉及术语 / 相关框架」不手写，统一由方法所属单元推导。
// glossary / framework 源数据本身都带单元归属，再手写一遍只会两处漂移。

const LINK_PUNCT = /[\s（）()【】\[\]「」：:、/·，,。.！!？?—\-→…“”‘’"']/g;

function linkText(s) {
  return String(s == null ? '' : s).replace(LINK_PUNCT, '');
}

function bigramSet(s) {
  const t = linkText(s);
  const set = new Set();
  for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
  return set;
}

function diceScore(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let hit = 0;
  for (const x of a) if (b.has(x)) hit++;
  return (2 * hit) / (a.size + b.size);
}

// 方法 → 单元锚点：方法卡到书页的唯一可靠链路。
// 源 page.json 只读，锚点只写产物；同一输入两次结果必须一致。
const ANCHOR_PUNCT = /[\s\p{P}\p{S}]/gu;

function anchorText(s) {
  return String(s == null ? '' : s).normalize('NFKC').replace(ANCHOR_PUNCT, '');
}

function anchorBigrams(s) {
  const t = anchorText(s);
  const set = new Set();
  for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
  return set;
}

function anchorOverlap(a, b) {
  if (!a.size || !b.size) return 0;
  let hit = 0;
  for (const g of a) if (b.has(g)) hit++;
  return hit / a.size;
}

function deriveUnitAnchor(book, method, limits = {}) {
  const units = (book._data && book._data.contentUnits) || [];
  if (!units.length) return { unit: '', score: 0, confidence: 'none' };

  const minScore = Number(limits.anchorMinScore) || 0.12;
  const minMargin = Number(limits.anchorMinMargin) || 0.02;
  const mt = anchorBigrams(method.title || method.name || '');
  const ms = anchorBigrams(method.summary || method.oneLine || '');
  const md = anchorBigrams([
    ...(Array.isArray(method.limits) ? method.limits : []),
    method.when || '',
  ].join(''));

  const scored = units.map((u) => {
    const score = 0.5 * anchorOverlap(mt, anchorBigrams(u.title || ''))
      + 0.3 * anchorOverlap(ms, anchorBigrams(u.core || ''))
      + 0.2 * anchorOverlap(md, anchorBigrams([...(u.takeaways || []), ...(u.frameworks || [])].join('')));
    return { unit: u.id, score };
  }).sort((a, b) => b.score - a.score || String(a.unit).localeCompare(String(b.unit)));

  const best = scored[0];
  const second = scored[1] ? scored[1].score : 0;
  if (best && best.score >= minScore && best.score - second >= minMargin) {
    return {
      unit: best.unit,
      score: Number(best.score.toFixed(4)),
      confidence: best.score >= 0.2 && best.score - second >= 0.05 ? 'high' : 'medium',
      source: 'text',
    };
  }

  // 文本重合不足时，用该域关键词在本书内选一个最相关单元；置信度低，排序靠后。
  const kws = (DOMAIN_KEYWORDS[method.domain] || []).map(anchorText).filter(Boolean);
  if (kws.length) {
    const picks = units.map((u) => {
      const title = anchorText(u.title || '');
      const core = anchorText(u.core || '');
      const body = anchorText([...(u.takeaways || []), ...(u.frameworks || [])].join(''));
      let hits = 0;
      for (const k of kws) {
        if (title.includes(k)) hits += 3;
        if (core.includes(k)) hits += 2;
        if (body.includes(k)) hits += 1;
      }
      return { unit: u.id, hits };
    }).sort((a, b) => b.hits - a.hits || String(a.unit).localeCompare(String(b.unit)));
    if (picks[0] && picks[0].hits >= 2) {
      return { unit: picks[0].unit, score: 0.05, confidence: 'low', source: 'domain' };
    }
  }

  return { unit: '', score: best ? best.score : 0, confidence: 'none', source: 'none' };
}

function methodPlainText(m) {
  return [
    m.name, m.title, m.summary || m.oneLine, m.when || m.applicableWhen, m.evidence,
    ...(Array.isArray(m.steps)
      ? m.steps.flatMap(s => [s.action, s.input, s.output, s.check])
      : []),
    ...(Array.isArray(m.limits) ? m.limits : []),
  ].filter(Boolean).join('\n');
}

function unitOfFramework(f) {
  return f.firstUnitId || (/^fw-(u\d+)/.exec(String(f.id || '')) || [])[1] || '';
}

function deriveMethodLinks(book, m) {
  const unit = m.unit || (m.links && m.links.unit) || '';
  if (!unit) return { unit: '', terms: [], frameworks: [] };

  const plain = linkText(methodPlainText(m));
  const nameGrams = bigramSet(m.name || m.title || '');

  // 术语：只看本单元术语，按「正文出现 > 与方法名相似 > 术语表顺序」排序，最多 4 条；
  // 不足 2 条时按术语表顺序补齐，避免卡片上只剩孤零零一个词
  const unitTerms = book._data.glossary
    .map((g, i) => ({ g, i }))
    .filter(({ g }) => (Array.isArray(g.units) && g.units.length
      ? g.units
      : [g.firstUnitId]).includes(unit));
  const scoredTerms = unitTerms
    .map(({ g, i }) => ({
      id: g.id,
      i,
      inText: plain.includes(linkText(g.term)) ? 1 : 0,
      sim: diceScore(nameGrams, bigramSet(g.term)),
    }))
    .sort((a, b) => b.inText - a.inText || b.sim - a.sim || a.i - b.i);
  const terms = scoredTerms
    .filter(t => t.inText || t.sim > 0)
    .slice(0, 4)
    .map(t => t.id);
  if (terms.length < 2) {
    for (const { g } of unitTerms) {
      if (terms.length >= Math.min(2, unitTerms.length)) break;
      if (!terms.includes(g.id)) terms.push(g.id);
    }
  }

  // 框架：只看本单元的概念框架（排除与方法同名的存根 fw-xx-pN），
  // 先比方法名相似度，再看正文；都不沾边就不硬塞
  const conceptFws = book._data.frameworks.filter(f =>
    unitOfFramework(f) === unit && !/-p\d+$/.test(String(f.id || '')));
  const textGrams = bigramSet(methodPlainText(m));
  const scoredFws = conceptFws.map((f, i) => ({
    id: f.id,
    i,
    sim: diceScore(nameGrams, bigramSet(f.name)),
    textSim: diceScore(textGrams, bigramSet(`${f.name || ''}${f.oneLine || ''}`)),
  })).sort((a, b) => b.sim - a.sim || b.textSim - a.textSim || a.i - b.i);
  const topFw = scoredFws[0];
  const frameworks = topFw && (topFw.sim > 0 || topFw.textSim >= 0.05)
    ? [topFw.id] : [];

  return { unit, terms, frameworks };
}

function aggregateMethods(books, limits = {}) {
  const byBook = [];
  const families = [];
  const familyIndex = new Map();
  const anchorStats = { declared: 0, derived: 0, unanchored: 0, samples: [] };

  for (const book of books) {
    const library = book._data.methodLibrary || {};
    const methods = Array.isArray(library.methods) ? library.methods : [];
    const shaped = methods.map((m) => {
      const declared = m.unit || (m.links && m.links.unit) || '';
      const anchor = declared
        ? { unit: declared, score: 1, confidence: 'high' }
        : deriveUnitAnchor(book, m, limits);
      if (declared) anchorStats.declared++;
      else if (anchor.unit) anchorStats.derived++;
      else {
        anchorStats.unanchored++;
        if (anchorStats.samples.length < 10) anchorStats.samples.push(`${book.slug}::${m.id || m.title || m.name || ''}`);
      }

      const withUnit = anchor.unit ? { ...m, unit: anchor.unit } : m;
      const links = deriveMethodLinks(book, withUnit);
      links.unit = anchor.unit || '';
      links.unitSource = declared ? 'declared' : (anchor.unit ? 'derived' : '');
      links.anchorScore = anchor.score || 0;
      links.anchorConfidence = anchor.confidence || 'none';
      links.anchorSource = declared ? 'declared' : (anchor.source || 'none');
      return {
        id: m.id || m.methodId || '',
        title: m.title || m.name || m.id || '',
        // family 是跨书归并键，domain 做问题域分组（缺失时已在 readBook 推断补齐）
        family: m.family || '',
        domain: m.domain || '',
        aliases: m.aliases || [],
        summary: m.summary || m.oneLine || '',
        when: m.when || m.applicableWhen || '',
        steps: m.steps || [],
        limits: m.limits || [],
        links,
        evidence: m.evidence || '',
      };
    });
    byBook.push({
      slug: book.slug,
      title: book.meta.title,
      libraryTitle: library.title || '',
      note: library.note || '',
      methods: shaped,
    });

    // 同一 family 在不同书里视为同一方法的不同版本；顺序按书与方法的原始顺序固定
    for (const m of shaped) {
      const key = m.family || `${book.slug}::${m.id}`;
      let family = familyIndex.get(key);
      if (!family) {
        family = {
          key,
          family: m.family || '',
          domain: m.domain || '',
          title: m.title,
          variants: [],
        };
        familyIndex.set(key, family);
        families.push(family);
      }
      family.variants.push({
        slug: book.slug,
        bookTitle: book.meta.title,
        methodId: m.id,
        method: m,
      });
    }
  }

  return { families, byBook, anchorStats };
}

// ---------- 术语库聚合与反查 ----------

// 术语页的「相关方法」必须与方法卡同源，否则会出现
// 方法卡写着「涉及术语 X」、术语页却说没有关联。这里只做两件事：
//   1. direct：方法卡 links.terms 命中 → 直接引用
//   2. unit：同讲方法 → 兜底，并明确标成「同讲」
// 不根据术语名做模糊匹配，避免把推测包装成事实。
// 问题域的唯一来源：名称与配色只在这里定义，构建时写进 methods.json 的 domainNav，
// 前端 methods.js 直接消费，避免两个文件各抄一份、新增书时漏改。
// 未知域统一归入「其他」，拿不到任何域的术语归入「待归类」，保证分组封闭。
const DOMAIN_NAV = [
  { name: '技术判断', color: '#4d68a8' },
  { name: '商业模式', color: '#a94f65' },
  { name: '客户价值', color: '#4f806f' },
  { name: '组织分工', color: '#af7a3a' },
  { name: '盈利逻辑', color: '#6b5b95' },
  { name: '职业路径', color: '#2c6e7f' },
  { name: '战略诊断', color: '#8b4a5e' },
  { name: '战略选择', color: '#5a6e3a' },
  { name: '竞争优势', color: '#3d5a80' },
  { name: '组织变革', color: '#7a5b24' },
  { name: '判断纪律', color: '#6d4c7d' },
];
const DOMAIN_ORDER = DOMAIN_NAV.map(d => d.name);
const DOMAIN_FALLBACK = '其他';
const DOMAIN_UNCLASSIFIED = '待归类';
const DOMAIN_FALLBACK_NAV = { name: DOMAIN_FALLBACK, color: '#7a7a7a' };

// 方法卡没写 domain 时的自动归类词表：只按关键词打分，命中不了就留给「其他」，
// 保证新增书不改源数据也不至于整本书挤进「其他」。
const DOMAIN_KEYWORDS = {
  技术判断: ['AI', '人工智能', '模型', '算法', '技术', '数据', '自动化', '数字化', '工具', '机器'],
  商业模式: ['商业模式', '商业空间', '模式', '产品', '平台', '生态', '价值链', '交付', '产品线', '业务线'],
  客户价值: ['客户价值', '用户价值', '价值主张', '情绪价值', '价值交付', '客户', '用户', '需求', '体验', '服务', '任务', '痛点', '资产'],
  组织分工: ['组织', '团队', '分工', '人机', '岗位', '招聘', '选人', '用人', '管理', '领导', '协作者', '交接', '移交', '授权', '整合者', '助理', '后勤', '会面', '协调'],
  盈利逻辑: ['盈利', '利润', '毛利', '现金流', '定价', '收费', '变现', '单位经济', '账本', '成本', '收入', '转化率', '付费'],
  职业路径: ['职业', '个人', '技能', '能力', '身份', '才华', '天赋', '动机', '想要', '成长路径', '工作方式', '自由', '意识', '凯洛斯', '克罗诺斯', '承诺', '买家', '卖家', '缓冲日', '天花板', '破局', '4C', '勇气'],
  战略诊断: ['诊断', '障碍', '问题', '危机', '症状', '局面', '现状', '瓶颈', '复盘'],
  战略选择: ['战略', '取舍', '选择', '目标', '聚焦', '20%', '过滤', '优先级', '路线', '方向', '重点', '条件', '跃迁', '反推', '80%', '减法', '舍弃'],
  竞争优势: ['竞争', '壁垒', '优势', '护城河', '差异化', '稀缺', '不可替代', '独特', '压倒性', '门槛', '领先'],
  组织变革: ['变革', '转型', '惯性', '流程', '制度', '重构', '调整', '改革', '组织架构'],
  判断纪律: ['判断', '决策', '纪律', '偏差', '假设', '检验', '反直觉', '认知', '自我', '诚实', '收获', '清单', '差距', '思维', '参照系'],
};

// 先看标题命中（最可靠），标题无命中再按 摘要 2 分、适用场景与步骤 1 分累加；
// 同分按 DOMAIN_ORDER 的固定顺序取第一个，保证构建确定
function inferMethodDomain(method) {
  const title = String(method.title || method.name || '');
  const summary = String(method.summary || method.oneLine || '');
  const detail = String(method.when || '')
    + (Array.isArray(method.steps) ? method.steps.map(s => s.action || '').join('') : '');

  // 标题是最可靠的信号：多域同时命中时取命中词更长的那个（「价值主张」优先于「价值」），
  // 长度相同才按规范域序，避免泛词或域顺序反客为主
  const titleHits = [];
  DOMAIN_ORDER.forEach((name, index) => {
    const hit = (DOMAIN_KEYWORDS[name] || [])
      .filter(k => title.includes(k))
      .sort((a, b) => b.length - a.length)[0];
    if (hit) titleHits.push({ name, length: hit.length, index });
  });
  if (titleHits.length) {
    titleHits.sort((a, b) => b.length - a.length || a.index - b.index);
    return titleHits[0].name;
  }

  const fields = [[title, 3], [summary, 2], [detail, 1]];
  let best = '';
  let bestScore = 0;
  for (const name of DOMAIN_ORDER) {
    const keywords = DOMAIN_KEYWORDS[name] || [];
    let score = 0;
    for (const [text, weight] of fields) {
      if (keywords.some(k => text.includes(k))) score += weight;
    }
    if (score > bestScore) { bestScore = score; best = name; }
  }
  return bestScore > 0 ? best : '';
}

// 术语自身的词表推不出来时，再用主题书的常见概念词兜底；只做粗分类，不覆盖显式域。
const DOMAIN_FALLBACK_KEYWORDS = {
  组织分工: ['双赢', '移情', '统合综效', '信任', '情感账户', '协作', '沟通', '授权', '团队', '人际关系', '领导'],
  战略选择: ['以终为始', '要事', '优先级', '目标', '使命', '计划', '角色', '方向', '取舍', '聚焦'],
  职业路径: ['习惯', '自我', '成长', '更新', '修身', '品格', '能力', '学习', '天赋', '良知', '独立意志'],
  判断纪律: ['原则', '价值观', '心态', '认知', '思维', '判断', '责任', '复盘', '成熟'],
  盈利逻辑: ['效能', '产出', '产能', '效率', '金蛋', '平衡'],
  客户价值: ['理解', '需求', '客户', '服务', '倾听'],
  组织变革: ['变革', '阻力', '动力', '力场', '惯性'],
};

function inferFallbackDomain(text) {
  const t = String(text || '');
  for (const name of DOMAIN_ORDER) {
    if ((DOMAIN_FALLBACK_KEYWORDS[name] || []).some(k => t.includes(k))) return name;
  }
  return '';
}

// 术语库视图：直接来自各书 glossary.md，兼容「**术语** — 释义」与「- **术语** — 释义」两种写法，
// 构建期统一成 { name, def } 供 /glossary/ 渲染，新增书无需改前端。
function parseGlossaryView(md) {
  const TERM_RE = /^(?:[-*+]\s+)?\*\*(.+?)\*\*\s*[—–-]\s*(.+)$/;
  const notes = [];
  const terms = [];
  for (const raw of String(md || '').split('\n')) {
    let line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('>')) line = line.replace(/^>\s*/, '').trim();
    if (!line) continue;
    const m = line.match(TERM_RE);
    if (!m) {
      notes.push(line);
      continue;
    }
    terms.push({
      name: m[1].trim(),
      def: m[2].replace(/\s*[（(]\s*Ch\s*[^）)]*[）)]\s*$/i, '').trim(),
    });
  }
  return { notes, terms };
}

function buildGlossaryView(books) {
  const out = [];
  for (const b of books) {
    const { notes, terms } = parseGlossaryView(b._data?.glossaryMd);
    if (!terms.length) continue;
    // 与搜索索引共用同一 id：优先复用已解析术语的 id，缺失时按解析顺序补零
    const idByName = new Map((b._data?.glossary || []).map(g => [g.term, g.id]));
    out.push({
      slug: b.slug,
      title: b.meta?.title || b.slug,
      notes,
      terms: terms.map((t, i) => ({
        ...t,
        id: idByName.get(t.name) || `gl${String(i + 1).padStart(2, '0')}`,
      })),
    });
  }
  return { books: out };
}

function buildGlossaryIndex(books, methodsData) {
  const byBook = [];
  const warnings = [];
  const unclassifiedTerms = [];
  const unknownDomains = new Set();
  // 问题域来源统计：显式（glossary.md 写了 `· 域`）/ 推导（沿方法卡 domain）/ 待归类
  const domainSource = { explicit: 0, inferred: 0 };

  for (const book of books) {
    const glossary = book._data.glossary || [];
    if (!glossary.length) continue;

    const contentUnits = book._data.contentUnits || [];
    const unitTitle = new Map(contentUnits.map(u => [u.id, u.title || u.id]));
    const unitInfo = new Map(contentUnits.map(u => [u.id, u]));
    const shaped = (methodsData.byBook.find(b => b.slug === book.slug)?.methods) || [];

    const methodRef = (m, relation) => ({
      book: book.slug,
      bookTitle: book.meta.title,
      methodId: m.id,
      family: m.family || '',
      title: m.title,
      domain: m.domain || '',
      unitId: m.links?.unit || '',
      relation,
    });

    const terms = glossary.map((g) => {
      const id = g.id || g.term;
      const units = Array.isArray(g.units) && g.units.length
        ? g.units
        : (g.firstUnitId ? [g.firstUnitId] : []);

      const direct = shaped.filter(m => (m.links?.terms || []).includes(id));
      const directIds = new Set(direct.map(m => m.id));
      const sameUnit = units.length
        ? shaped.filter(m => !directIds.has(m.id) && units.includes(m.links?.unit))
        : [];
      const methods = [
        ...direct.map(m => methodRef(m, 'direct')),
        ...sameUnit.map(m => methodRef(m, 'unit')),
      ].sort((a, b) =>
        (a.relation === b.relation ? 0 : a.relation === 'direct' ? -1 : 1)
        || a.methodId.localeCompare(b.methodId));

      // 问题域：合并直接方法与同讲方法的 domain（直接方法在前，多域全保留），
      // 未知域归「其他」，一条都推不出时归「待归类」，保证按主题视图覆盖全部术语
      const domainNames = new Set();
      let hasUnknownDomain = false;
      const noteUnknown = (name) => {
        hasUnknownDomain = true;
        const key = `${book.slug}::${name}`;
        if (!unknownDomains.has(key)) {
          unknownDomains.add(key);
          warnings.push(`${book.slug}: 未知问题域「${name}」，已归入「其他」`);
        }
      };
      const addDomain = (name) => {
        if (DOMAIN_ORDER.includes(name)) domainNames.add(name);
        else noteUnknown(name);
      };
      // 术语可自带问题域（glossary.md 的 `(Ch N · 域)`），优先于方法推导
      for (const d of (Array.isArray(g.domains) ? g.domains : [])) addDomain(d);
      const collectDomains = (list) => {
        for (const m of list) {
          if (m.domain) addDomain(m.domain);
        }
      };
      collectDomains(direct);
      collectDomains(sameUnit);
      // 方法卡与术语没有连边时（如新书未标注单元/术语引用），按术语名与释义关键词兜底推断
      if (!domainNames.size && !hasUnknownDomain) {
        // 依次尝试：术语名与释义 → 所属单元内容 → 概念词兜底；都不命中才落「待归类」
        const unit = units.map(id => unitInfo.get(id)).find(Boolean);
        const unitText = unit
          ? `${unit.title || ''} ${unit.core || ''} ${(unit.takeaways || []).join(' ')}`
          : '';
        const inferred = inferMethodDomain({ title: g.term, summary: g.definition })
          || inferMethodDomain({ title: unitText, summary: '' })
          || inferFallbackDomain(`${g.term} ${g.definition} ${unitText}`);
        if (inferred) domainNames.add(inferred);
      }
      const domains = DOMAIN_ORDER.filter(d => domainNames.has(d));
      if (hasUnknownDomain) domains.push(DOMAIN_FALLBACK);
      if (!domains.length) {
        domains.push(DOMAIN_UNCLASSIFIED);
        unclassifiedTerms.push(`${book.slug}::${id}`);
        warnings.push(`${book.slug}: 术语 ${id} 无问题域，已归入「待归类」`);
      } else if (Array.isArray(g.domains) && g.domains.length) {
        domainSource.explicit++;
      } else {
        domainSource.inferred++;
      }

      const firstUnitId = g.firstUnitId && unitTitle.has(g.firstUnitId)
        ? g.firstUnitId
        : (units.find(u => unitTitle.has(u)) || units[0] || '');

      return {
        id,
        term: g.term || id,
        definition: g.definition || '',
        category: g.category || '',
        source: g.source || '',
        firstUnitId,
        units: units.map(u => ({ id: u, title: unitTitle.get(u) || u })),
        domains,
        methods,
      };
    });

    // 按讲分组：讲序取 contentUnits，术语序保持 glossary 原始顺序
    const groups = contentUnits
      .filter(u => u && u.id)
      .map(u => ({ id: u.id, title: u.title || u.id, termIds: [] }));
    const groupIndex = new Map(groups.map((u, i) => [u.id, i]));
    const ungrouped = [];
    for (const t of terms) {
      if (t.firstUnitId && groupIndex.has(t.firstUnitId)) {
        groups[groupIndex.get(t.firstUnitId)].termIds.push(t.id);
      } else {
        ungrouped.push(t.id);
      }
    }
    const unitGroups = groups.filter(u => u.termIds.length);
    if (ungrouped.length) unitGroups.push({ id: '', title: '未归讲', termIds: ungrouped });

    byBook.push({
      slug: book.slug,
      bookTitle: book.meta.title,
      units: unitGroups,
      terms,
    });
  }

  // 按域索引只放引用，页面用 byBook 里的术语正文，避免同一术语在多个域下复制多份
  const domainOrder = [...DOMAIN_ORDER, DOMAIN_FALLBACK, DOMAIN_UNCLASSIFIED];
  const byDomain = domainOrder
    .map(name => {
      const refs = [];
      for (const b of byBook) {
        for (const t of b.terms) {
          if (t.domains.includes(name)) refs.push({ book: b.slug, termId: t.id });
        }
      }
      return { name, termCount: refs.length, terms: refs };
    })
    .filter(d => d.termCount > 0);

  const totalTerms = byBook.reduce((s, b) => s + b.terms.length, 0);
  if (totalTerms && unclassifiedTerms.length / totalTerms > 0.2) {
    const pct = Math.round((unclassifiedTerms.length / totalTerms) * 100);
    warnings.push(`无问题域术语占比 ${pct}%（${unclassifiedTerms.length}/${totalTerms}），建议补齐方法卡的 domain`);
  }

  return {
    domainOrder,
    byDomain,
    byBook,
    domainSource: { ...domainSource, unclassified: unclassifiedTerms.length },
    warnings,
  };
}

// ---------- 阅读索引（D9 inline-reader） ----------

function extractH1(md) {
  const m = md.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : '';
}

function extractH2(md) {
  return [...md.matchAll(/^##\s+(.+)$/gm)].map(m => m[1].trim());
}

async function buildUnitsIndex(books) {
  const byBook = {};
  const warnings = [];

  for (const book of books) {
    const files = book._data.unitFiles || [];
    if (!book.hasLearnkb || files.length === 0) {
      byBook[book.slug] = {
        base: book.base, title: book.meta.title, learnkb: null, units: [],
      };
      warnings.push(`${book.slug}: 无 units/*.md（精简包），阅读页将回退到原生 HTML`);
      continue;
    }

    const unitsDir = path.join(book._data.learnkbDir, 'units');
    const byId = new Map(files.map(f => [f.replace(/\.md$/, ''), f]));
    // 顺序以 page.json.contentUnits 为准，多出的单元按 id 追加在后
    const order = book._data.contentUnits.map(u => u.id).filter(Boolean);
    const ids = [
      ...order.filter(id => byId.has(id)),
      ...[...byId.keys()].filter(id => !order.includes(id)).sort(),
    ];

    const units = [];
    for (const id of ids) {
      const raw = await readTextSafe(path.join(unitsDir, byId.get(id)), '');
      if (!raw) { warnings.push(`${book.slug}: units/${id}.md 读取失败`); continue; }
      units.push({
        id,
        title: extractH1(raw) || id,
        bytes: Buffer.byteLength(raw, 'utf8'),
        sections: extractH2(raw),
      });
    }

    byBook[book.slug] = {
      base: book.base,
      title: book.meta.title,
      learnkb: book.paths.learnkb,
      units,
    };
  }

  return { byBook, warnings };
}

// ---------- 文档指标自动同步 ----------

function renderMetricsBlock(m) {
  const rows = [
    ['书目', `${m.books} 本`],
    ['阅读单元', `${m.units} 个`],
    ['自检复习卡', `${m.cards} 张`],
    ['方法库', `${m.methods} 个`],
    ['搜索索引', `${m.searchEntries} 条`],
    ['构建产物', m.distSize],
  ];
  return [
    '<!-- AUTO:METRICS:START（由 portal/build.mjs 自动重写，勿手改本块） -->',
    '| 指标 | 当前值 |',
    '| --- | --- |',
    ...rows.map(([k, v]) => `| ${k} | ${v} |`),
    '<!-- AUTO:METRICS:END -->',
  ].join('\n');
}

// README 指标块 + 正文「跨 N 本」跟随实际书目；package.json 描述同理
async function syncDocMetrics(metrics) {
  const readmePath = path.join(PORTAL_DIR, 'README.md');
  const readme = await readTextSafe(readmePath);
  let readmeChanged = false;
  if (readme) {
    const block = renderMetricsBlock(metrics);
    const re = /<!-- AUTO:METRICS:START[\s\S]*?<!-- AUTO:METRICS:END -->/;
    const withBlock = re.test(readme)
      ? readme.replace(re, block)
      : readme.replace(/^(#\s+.+\n)/, `$1\n${block}\n`);
    const next = withBlock.replace(/跨\s*\d+\s*本/g, `跨 ${metrics.books} 本`);
    if (next !== readme) {
      await writeText(readmePath, next);
      readmeChanged = true;
    }
  }

  const pkgPath = path.join(PORTAL_DIR, 'package.json');
  const pkg = await readTextSafe(pkgPath);
  let pkgChanged = false;
  if (pkg) {
    const next = pkg.replace(/跨\s*\d+\s*本/g, `跨 ${metrics.books} 本`);
    if (next !== pkg) {
      await writeText(pkgPath, next);
      pkgChanged = true;
    }
  }
  return readmeChanged || pkgChanged;
}

// ---------- 自检复习卡（add-retrieval-practice） ----------

// 分卡型上限（D2）。D2 原文另有「单单元合计上限 12」，实测会先丢末尾段位
// （takeaways / conclusions 恰是行动价值最高的两段），故只保留分卡型上限。
const REVIEW_CAPS = { cloze: 3, probe: 2, recall: 6, apply: 4, boundary: 3 };

// D9：把「正文 + 内联出处」拆开，出处形如「文件名.pdf · 章节 · PDF第n页」。
// 不能用 [^\s]+\.pdf 定位文件名：实际存在「AI 重塑商业10讲.pdf」这种带空格的名字，
// 且正文本身也含中文句号，所以先找扩展名，再回退到它之前最后一个句末标点。
const REVIEW_CITE_EXT = /\.(?:pdf|PDF|epub|docx|mobi)\s*·/;
const REVIEW_SENTENCE_END = /[。！？；」』.!?;]/;

// 只从这几类 claim 挖术语：argument/case/data/evidence 是论据，不是定义
const CLOZE_CLAIM_KINDS = new Set(['definition', 'mechanism', 'method', 'conclusion']);

// level 直接沿用 focusAreas[].abilities 的标签体系
const REVIEW_LEVEL = { cloze: '记忆', probe: '解释', recall: '解释', apply: '应用', boundary: '迁移', tension: '迁移' };

// 段位顺序即 recall 卡的优先级；prompt 按段位分化，避免统一成「说了什么」
const REVIEW_ANCHORS = [
  { key: 'core', prompt: '本讲的核心论点是什么？先自己讲一遍，再对照答案补漏。' },
  { key: 'frameworks', prompt: '本讲给了哪些可复用框架？说出名字和各自解决什么问题。' },
  { key: 'glossary', prompt: '本讲的关键术语分别是什么意思？' },
  { key: 'mentalModels', prompt: '本讲提出了哪些心智模型？它们帮你从什么角度看问题？' },
  { key: 'antiPatterns', prompt: '本讲列了哪些反例或错误做法？它们错在哪？' },
  { key: 'workedExamples', prompt: '本讲讲过哪些案例？它们各自说明了什么？' },
  { key: 'connections', prompt: '本讲把这些概念和哪些别的概念连了起来？' },
  { key: 'takeaways', prompt: '本讲要求你照做的行动要点有哪些？' },
  { key: 'conclusions', prompt: '本讲的结论展开说了什么？' },
];

// boundary 来源 claim 多为「错误做法 / 失效场景」，不再问「作者在哪承认边界」
const BOUNDARY_PROMPTS = [
  '这一讲点名了哪种被高估或误用的做法？',
  '作者把哪种做法列为反面案例？它错在哪？',
  '这一讲提醒要避开哪种错误做法或失效场景？',
];

// 定向命题：把「主语：判断」结构的 claim 拆成问题 + 判断，主语与判断都取自原文。
// 只有 definition 出选择题（conclusion 的来源质量不可控，改由 recall 覆盖）
const PROBE_SPLIT = /^([^：:。！？；]{2,24})[：:](.{4,})$/;
const PROBE_PROMPTS = {
  definition: (subject) => `「${subject}」最接近下面哪个意思？`,
};
// 1 个正确项 + 3 个干扰项
const PROBE_OPTION_COUNT = 4;
// 干扰项与正确项允许的最长公共子串；达到这个长度就算近义改写，会变成两解
const PROBE_OPTION_MAX_COMMON = 8;

function splitClaimSubject(text) {
  const m = PROBE_SPLIT.exec(String(text || '').trim());
  if (!m) return null;
  const subject = m[1].trim();
  const body = m[2].trim();
  return subject && body ? { subject, body } : null;
}

// 主语闸门：纯函数、不依赖语义，保证重建稳定与离线可复现。
// definition 的主语必须是名词性短语，动作/比较/数字一律视为切分失败
function isNounSubject(s) {
  const t = String(s || '').trim();
  if (!t || t.length < 2 || t.length > 12) return false;
  if (/[「」"“”/]/.test(t)) return false;
  if (/\d/.test(t)) return false;
  if (/[≠=]/.test(t)) return false;
  if (/不是|不要|必须|应该|就是|才能|要改|要做|开始|关注|忽视|拿|用|把|变成/.test(t)) return false;
  return true;
}

// limitation 本身多是「错误做法」，允许动作短语，只挡明显碎片与比较式
function isLimitationSubject(s) {
  const t = String(s || '').trim();
  if (!t || t.length < 2 || t.length > 18) return false;
  if (/[≠=]/.test(t)) return false;
  if (/\d{3,}/.test(t)) return false;
  return true;
}

// 最长公共子串长度（滚动数组，串长几十字，够用）
function longestCommonSubstr(a, b) {
  const s = String(a || '');
  const t = String(b || '');
  if (!s || !t) return 0;
  let best = 0;
  let prev = new Array(t.length + 1).fill(0);
  for (let i = 1; i <= s.length; i++) {
    const cur = new Array(t.length + 1).fill(0);
    for (let j = 1; j <= t.length; j++) {
      if (s[i - 1] === t[j - 1]) {
        cur[j] = prev[j - 1] + 1;
        if (cur[j] > best) best = cur[j];
      }
    }
    prev = cur;
  }
  return best;
}

// 稳定打散：选项顺序由卡片 id 派生，重建后不变，避免「正确项总在第一」
function shuffleBySeed(list, seed) {
  return list
    .map((item, i) => ({ item, i, k: hashStr(`${seed}#${i}`) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.item);
}

// 干扰项：同书同 kind 不同单元，不含主语、与正确项无长公共子串。
// 长度比 0.6–1.6 只用于排序：先挑长度接近的，避免「最长即正确」的猜题捷径
function pickProbeDistractors({ pool, correct, subject, answer }) {
  const cands = [];
  for (const c of pool || []) {
    if (!c || !c.body || !c.id) continue;
    if (c.id === correct.id || c.unit === correct.unit) continue;
    if (c.kind !== correct.kind) continue;
    if (c.body.includes(subject)) continue;
    if (longestCommonSubstr(c.body, answer) >= PROBE_OPTION_MAX_COMMON) continue;
    cands.push(c);
  }
  const band = cands.filter((c) => {
    const r = c.body.length / Math.max(1, answer.length);
    return r >= 0.6 && r <= 1.6;
  });
  const usable = band.length >= PROBE_OPTION_COUNT - 1 ? band : cands;
  const near = (s) => Math.abs(Math.log((s || '').length / Math.max(1, answer.length)));
  usable.sort((x, y) => near(x.body) - near(y.body) || (x.body < y.body ? -1 : 1));

  const out = [];
  const seen = new Set([answer]);
  for (const c of usable) {
    if (seen.has(c.body)) continue;
    seen.add(c.body);
    out.push(c.body);
    if (out.length >= PROBE_OPTION_COUNT - 1) break;
  }
  return out;
}

function splitCitation(text) {
  const s = String(text || '');
  const ext = REVIEW_CITE_EXT.exec(s);
  if (!ext) return null;
  // 在扩展名之前找最后一个句末标点，它就是正文与出处的分界
  let cut = -1;
  for (let i = ext.index - 1; i >= 0; i--) {
    if (REVIEW_SENTENCE_END.test(s[i])) { cut = i + 1; break; }
  }
  if (cut <= 0) return null;
  const body = s.slice(0, cut).trim();
  const source = s.slice(cut).trim();
  if (!body || !source) return null;
  return { body, source };
}

// 答案取定义首句：整段定义塞进卡会让人读不下去
function firstSentence(text) {
  const s = String(text || '').trim();
  const m = /^([\s\S]{4,80}?[。；;!?！？])/.exec(s);
  return m ? m[1] : s;
}

// D3：id 只由内容锚点派生，绝不用下标/时间戳，否则重建即丢进度
function reviewCardId(slug, unitId, type, anchorKey) {
  return `${slug}::${unitId}::${type}::${anchorKey}`;
}

function objectiveIdsFor(record, level) {
  const areas = (record.focusAreas || []).filter(a => a && a.id);
  const hit = areas.filter(a => Array.isArray(a.abilities) && a.abilities.includes(level));
  return (hit.length ? hit : areas).map(a => a.id);
}

function whenClause(when) {
  const w = String(when || '').trim().replace(/[，,。.]$/, '');
  return /时$/.test(w) ? `${w}，` : `当${w}时，`;
}

// 一个段位的原始条目。core/takeaways 用 unit.source 兜底（段级不逐条带出处）
function recallBlockItems(record, key) {
  const unit = record.unit || {};
  if (key === 'core') {
    return unit.core && unit.core.text
      ? [{ body: unit.core.text, source: unit.source || '' }]
      : [];
  }
  if (key === 'frameworks') {
    return (record.frameworks || [])
      .filter(f => f && (f.oneLine || f.name))
      .map(f => ({ body: f.oneLine || f.name, label: f.name || '', source: f.source || '' }));
  }
  if (key === 'glossary') {
    return (record.glossary || [])
      .filter(g => g && g.definition)
      .map(g => ({ body: g.definition, label: g.term || '', source: g.source || '' }));
  }
  if (key === 'takeaways') {
    return (unit.takeaways || [])
      .filter(t => t && t.text)
      .map(t => ({ body: t.text, source: unit.source || '' }));
  }
  if (key === 'conclusions') {
    return (unit.conclusions || [])
      .filter(c => c && c.summary && c.summary.text)
      .map(c => ({ body: c.summary.text, label: c.title || '', source: c.source || '' }));
  }
  // sections.* 的值是「正文 + 内联出处」字符串，必须拆开，拆不出的整条丢弃（D9）
  const raw = record.sections && Array.isArray(record.sections[key]) ? record.sections[key] : [];
  return raw.map(splitCitation).filter(Boolean).map(x => ({ body: x.body, source: x.source }));
}

function buildRecallBlocks(record, skipped) {
  const blocks = [];
  for (const { key, prompt } of REVIEW_ANCHORS) {
    const items = recallBlockItems(record, key).filter(i => i.body);
    if (!items.length) continue;
    const sources = [...new Set(items.map(i => i.source).filter(Boolean))];
    if (!sources.length) { skipped.noSource++; continue; }
    const labels = items.map(i => i.label || '');
    blocks.push({
      anchorKey: key,
      prompt,
      answer: items.map(i => i.body),
      answerLabels: labels.some(Boolean) ? labels : null,
      answerKind: 'text',
      source: sources.length === 1 ? sources[0] : `${sources[0]}（等 ${sources.length} 处）`,
    });
  }
  return blocks;
}

// 高亮源：claim.evidence[].quote 是原文引文，claim.text 是改写句。
// 实测 2978 条带锚点的 claim：quote 前 24 字折叠空白后命中 99.6%，text 只有 2.4%。
// 只取一条（最长）并截到 60 字，高亮只需前 24 字，避免把整段引文写进 reviews JSON。
const HIGHLIGHT_QUOTE_LEN = 60;
function highlightQuote(claim) {
  const quotes = (claim && Array.isArray(claim.evidence) ? claim.evidence : [])
    .map(e => String((e && e.quote) || '').replace(/\s+/g, ' ').trim())
    .filter(q => q.length >= 8);
  if (!quotes.length) return '';
  return quotes.sort((a, b) => b.length - a.length)[0].slice(0, HIGHLIGHT_QUOTE_LEN);
}

// 原文定位锚点：把 md 剥成渲染后的纯文本形态，命中才写入 locate（避免假定位）
function stripMdForMatch(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}[-*+]\s+/gm, '')
    .replace(/^\s{0,3}\d+\.\s+/gm, '')
    .replace(/[*_`~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// 原文定位锚点：整段匹配失败时，取能命中的最长子串（≥12 字），修复改写导致的边缘差异
function cleanWindow(s) {
  return String(s || '')
    .replace(/^[\s，。；：、！？,.;:!?—…·\-]+/, '')
    .replace(/[\s，。；：、！？,.;:!?—…·\-]+$/, '');
}

function longestMatchWindow(text, plain, minLen = 12) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length < minLen) return '';
  if (plain.includes(s)) return cleanWindow(s);
  // 只找 ≤60 字的可高亮片段，避免把整段答案都标黄，也控制构建耗时
  const maxLen = Math.min(s.length, 60);
  for (let len = maxLen; len >= minLen; len--) {
    for (let i = 0; i + len <= s.length; i++) {
      const sub = s.slice(i, i + len);
      if (plain.includes(sub)) return cleanWindow(sub);
    }
  }
  return '';
}

// 先整段命中，再退到最长可命中子串；候选顺序即优先级
function pickLocateFromList(items, plain, { minFull = 6, minWin = 12 } = {}) {
  const list = (items || [])
    .map(s => String(s || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  for (const s of list) if (s.length >= minFull && plain.includes(s)) return s;
  let best = '';
  for (const s of list) {
    const w = longestMatchWindow(s, plain, minWin);
    if (w.length > best.length) best = w;
  }
  return best;
}

function buildUnitCards({ book, record, terms, claimPool, seenFrameworks, skipped, unitMd }) {
  const unit = record.unit || {};
  const unitId = unit.id;
  if (!unitId) return [];

  const cards = [];
  const plainMd = stripMdForMatch(unitMd);
  const push = (type, anchorKey, card) => {
    if (!card.source) { skipped.noSource++; return; }
    const locate = card.locate || '';
    const out = {
      id: reviewCardId(book.slug, unitId, type, anchorKey),
      unit: unitId,
      unitTitle: unit.title || unit.label || unitId,
      type,
      level: REVIEW_LEVEL[type],
      prompt: card.prompt,
      answer: card.answer,
      answerKind: card.answerKind,
      source: card.source,
      readHref: `/book/${book.slug}/read/#${unitId}${locate ? `@q${encodeURIComponent(locate)}` : ''}`,
      objectiveIds: objectiveIdsFor(record, REVIEW_LEVEL[type]),
    };
    if (locate) out.locate = locate;
    // 证据层：出处串能解析出页码才带 pages，解析不出就不给「看原文」入口（D2）
    const pages = pagesFromSource(card.source);
    if (pages && pages.length) out.pages = pages;
    // 原文引文：只有能从 claim.evidence 取到时才带，抽屉据此精确定位并高亮
    if (card.quote) out.quote = card.quote;
    if (card.answerLabels) out.answerLabels = card.answerLabels;
    if (card.options) {
      out.options = card.options;
      out.answerIndex = card.answerIndex;
    }
    cards.push(out);
  };

  const usedClaims = new Set();

  // 1) boundary：能切出主语就定向问「为什么避免」，否则回退到轮换问法
  const boundaryClaims = (record.claims || [])
    .filter(c => c && c.id && c.kind === 'limitation' && c.text)
    .slice(0, REVIEW_CAPS.boundary);
  for (let i = 0; i < boundaryClaims.length; i++) {
    const c = boundaryClaims[i];
    const split = splitClaimSubject(c.text);
    // 主语是碎片时宁可回退到通用问法，也不要问出「为什么认为『用它们』要避免」
    const usable = split && isLimitationSubject(split.subject) ? split : null;
    const answerText = usable ? usable.body : c.text;
    push('boundary', c.id, {
      prompt: usable
        ? `作者为什么认为「${usable.subject}」要避免？`
        : BOUNDARY_PROMPTS[i % BOUNDARY_PROMPTS.length],
      answer: [answerText],
      answerKind: 'claim',
      source: c.source,
      quote: highlightQuote(c),
      locate: pickLocateFromList([answerText, usable && usable.subject], plainMd),
    });
  }

  // 2) apply：只用顶层 frameworks（含 when），按 firstUnitId 归位，一个框架只出一张（D10）
  const applyFws = (record.frameworks || [])
    .filter(f => f && f.id && f.when && f.source && f.firstUnitId === unitId)
    .filter(f => !seenFrameworks.has(f.id))
    .slice(0, REVIEW_CAPS.apply);
  for (const f of applyFws) {
    seenFrameworks.add(f.id);
    push('apply', f.id, {
      prompt: `${whenClause(f.when)}应该用什么框架、怎么下手？`,
      answer: [f.name || '', f.oneLine || ''].filter(Boolean),
      answerKind: 'framework',
      source: f.source,
      locate: pickLocateFromList([f.name, f.when, f.oneLine], plainMd),
    });
  }

  // 3) cloze：claim 正文里挖掉本书术语，最多 2 个、最长优先；未命中术语则不出卡
  let clozeCount = 0;
  for (const c of (record.claims || [])) {
    if (clozeCount >= REVIEW_CAPS.cloze) break;
    if (!c || !c.id || !c.text || !c.source || !CLOZE_CLAIM_KINDS.has(c.kind)) continue;
    // 最长优先，跳过被已选术语包含的短词（否则遮完长词后短词的空位会消失）
    const picked = [];
    for (const t of terms
      .filter(t => t.term.length >= 2 && c.text.includes(t.term))
      .sort((a, b) => b.term.length - a.term.length)
      .filter((t, i, arr) => arr.findIndex(x => x.term === t.term) === i)) {
      if (picked.length >= 2) break;
      if (picked.some(x => x.term.includes(t.term))) continue;
      picked.push(t);
    }
    if (!picked.length) continue;
    // 每个术语只遮首处，保证提示数量 = 空位数 = 答案项数
    let masked = c.text;
    for (const t of picked) masked = masked.replace(t.term, () => '____');
    push('cloze', c.id, {
      prompt: `把下面这段话里被挖空的 ${picked.length} 个术语补回来。\n\n${masked}`,
      answer: picked.map(t => firstSentence(t.definition) || t.term),
      answerLabels: picked.map(t => t.term),
      answerKind: 'term',
      source: c.source,
      quote: highlightQuote(c),
      locate: pickLocateFromList([(splitClaimSubject(c.text) || {}).body, picked[0] && picked[0].term], plainMd, { minFull: 2 }),
    });
    usedClaims.add(c.id);
    clozeCount++;
  }

  // 4) probe：只从 definition 出 4 选 1 选择题；主语过闸门、干扰项凑齐才出卡
  let probeCount = 0;
  for (const c of (record.claims || [])) {
    if (probeCount >= REVIEW_CAPS.probe) break;
    if (!c || !c.id || !c.text || !c.source || usedClaims.has(c.id)) continue;
    if (c.kind !== 'definition') continue;
    const split = splitClaimSubject(c.text);
    if (!split || !isNounSubject(split.subject)) continue;
    const distractors = pickProbeDistractors({
      pool: claimPool,
      correct: { id: c.id, kind: c.kind, unit: unitId },
      subject: split.subject,
      answer: split.body,
    });
    // 凑不齐 3 个干净干扰项就弃卡，不降级成开放问答题
    if (distractors.length < PROBE_OPTION_COUNT - 1) continue;
    const options = shuffleBySeed([
      { text: split.body, correct: true },
      ...distractors.map((text) => ({ text, correct: false })),
    ], c.id);
    push('probe', c.id, {
      prompt: PROBE_PROMPTS.definition(split.subject),
      answer: [split.body],
      answerKind: 'claim',
      source: c.source,
      quote: highlightQuote(c),
      locate: pickLocateFromList([split.body, split.subject], plainMd),
      options,
      answerIndex: options.findIndex((o) => o.correct),
    });
    usedClaims.add(c.id);
    probeCount++;
  }

  // 5) recall：段位复述，主力卡型
  for (const blk of buildRecallBlocks(record, skipped).slice(0, REVIEW_CAPS.recall)) {
    push('recall', blk.anchorKey, { ...blk, locate: pickLocateFromList(blk.answer, plainMd) });
  }

  return cards;
}

// ---------- 分歧题（add-tension-probe） ----------
// conflict.a / conflict.b 形如 "<slug>/<unit>：<一句话主张>"，两侧都是人工策展原文
function parseConflictSide(s) {
  const m = /^([^：:]+)[：:]([\s\S]+)$/.exec(String(s || '').trim());
  if (!m) return null;
  const left = m[1].trim();
  const i = left.indexOf('/');
  if (i < 0) return null;
  const slug = left.slice(0, i).trim();
  const unit = left.slice(i + 1).trim();
  const text = m[2].trim();
  return slug && unit && text ? { slug, unit, text } : null;
}

// 每条冲突出两张卡：-gap 问「分歧点」，-boundary 问「何时信哪边」。
// 答案逐字取 tension / boundary，不拼接不改写；挂在 A 侧，B 侧只做 related
function buildTensionCards({ paths, titleBySlug, unitTitleBySlug, skipped }) {
  const out = [];
  const seen = new Set();
  for (const p of paths) {
    const c = p && p.conflict;
    if (!c) continue;
    const key = JSON.stringify(c);
    if (seen.has(key)) continue;
    seen.add(key);

    if (!c.a || !c.b || !c.tension || !c.boundary) {
      skipped.noConflict = (skipped.noConflict || 0) + 1;
      continue;
    }

    const A = parseConflictSide(c.a);
    const B = parseConflictSide(c.b);
    const titlesA = A && unitTitleBySlug[A.slug];
    const titlesB = B && unitTitleBySlug[B.slug];
    if (!A || !B || !titlesA || !titlesB || !titlesA[A.unit] || !titlesB[B.unit]) {
      skipped.noConflict = (skipped.noConflict || 0) + 1;
      continue;
    }

    const base = {
      unit: A.unit,
      unitTitle: titlesA[A.unit],
      type: 'tension',
      level: REVIEW_LEVEL.tension,
      answerKind: 'curated',
      source: `路线 · ${p.question || p.id}`,
      related: { slug: B.slug, title: titleBySlug[B.slug] || B.slug, href: `/book/${B.slug}/read/#${B.unit}` },
      // 分歧题是跨书摘要，单元 md 里不一定逐字存在，不伪造 locate/@q
      readHref: `/book/${A.slug}/read/#${A.unit}`,
      objectiveIds: [],
    };
    const quoted = `「${titleBySlug[A.slug] || A.slug}」说：${A.text}\n「${titleBySlug[B.slug] || B.slug}」说：${B.text}`;
    out.push({
      slug: A.slug,
      card: {
        ...base,
        id: `${A.slug}::${A.unit}::tension::${p.id}-gap`,
        prompt: `${quoted}\n这两条主张的分歧点在哪？`,
        answer: [c.tension],
      },
    });
    out.push({
      slug: A.slug,
      card: {
        ...base,
        id: `${A.slug}::${A.unit}::tension::${p.id}-boundary`,
        prompt: `${quoted}\n什么条件下该信一边，什么条件下该信另一边？`,
        answer: [c.boundary],
      },
    });
  }
  return out;
}

// ---------- 模拟试卷解析（exam.md → 自检卡 + 整套试卷） ----------

const EXAM_KIND_MAP = {
  名词解释: { type: 'exam-term', level: '记忆' },
  简答: { type: 'exam-short', level: '解释' },
  论述: { type: 'exam-essay', level: '迁移' },
};

// 章节小标题的写法并不统一：`### ch01　标题` / `### 第1章 标题` / `### Chapter 1: 标题`。
// 归章原本只认第一种，换个写法整卷题目就全落到「未归章」，所以这里一次兼容。
const EXAM_CHAPTER_RE = /^###\s*(?:(?:ch|chapter)\s*0*(\d+)|第\s*([0-9〇零一二三四五六七八九十百]+)\s*[章讲单元节])\s*[：:、.．\-—]?\s*(.+)$/i;

// 中文数字转阿拉伯数字（章标题里的「第一章」「第十二章」）
function cnNumberToInt(s) {
  const t = String(s || '').trim();
  if (/^\d+$/.test(t)) return Number(t);
  const D = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  if (t === '十') return 10;
  let m = /^([一二三四五六七八九])十([一二三四五六七八九])$/.exec(t);
  if (m) return D[m[1]] * 10 + D[m[2]];
  m = /^([一二三四五六七八九])十$/.exec(t);
  if (m) return D[m[1]] * 10;
  m = /^十([一二三四五六七八九])$/.exec(t);
  if (m) return 10 + D[m[1]];
  if (/^[〇零一二三四五六七八九]{1,3}$/.test(t)) {
    return [...t].reduce((acc, ch) => acc * 10 + D[ch], 0);
  }
  return NaN;
}

/**
 * 手写试卷的常见排版在按模板解析前先归一化：去掉列表符号与题号加粗，
 * `### 单元 Ch0：…` / `### 单元 2（Ch1）…` 统一成 `### Ch0：…`。
 * `**Q1** …` 是题目还是答案取决于所在 `## ` 小节（答案区按答案处理）。
 * 题干正文逐字保留，不改写内容。
 */
function normalizeExamSourceLine(raw, inAnswerBlock) {
  let s = String(raw || '').trim();
  s = s.replace(/^[-*+]\s+/, '');
  if (!s) return s;

  const boldQ = /^\*\*\s*Q(\d+)\s*[.、]?\s*\*\*\s*(.*)$/.exec(s);
  if (boldQ) return inAnswerBlock ? `Q${boldQ[1]}：${boldQ[2]}` : `Q${boldQ[1]}. ${boldQ[2]}`;

  s = s.replace(/^\*\*\s*对应试题\s*\*\*\s*[：:]\s*/, '对应试题：');

  const unitCh = /^###\s*单元\s*[0-9]+\s*[（(]\s*Ch\s*0*(\d+)\s*[）)]\s*(.*)$/i.exec(s);
  if (unitCh) return `### Ch${unitCh[1]}：${unitCh[2]}`;
  return s.replace(/^###\s*单元\s+/, '### ');
}

/**
 * 解析书根 exam.md。只识别固定模板，模板漂移时返回 warning 而不是抛错。
 * 输出与页面无关的纯数据，便于稳定重建。
 */
function parseExamMarkdown(md) {
  const warnings = [];
  const lines = String(md || '').split(/\r?\n/);
  const text = lines.join('\n');

  let title = '';
  const chapters = [];
  const chapterByCode = new Map();
  let currentChapter = null;
  const sections = [];
  let currentSection = null;
  const titledRefs = [];      // 非章标题（引言/结语等）下声明的对应试题
  let pendingTitle = '';
  const questionMap = new Map();
  const answerMap = new Map();
  let currentAnswer = null;

  let inAnswerBlock = false;
  for (const raw of lines) {
    let line = raw.trimEnd();
    if (!line.trim()) continue;

    if (/^#\s+/.test(line) && !title) {
      title = line.replace(/^#\s+/, '').trim();
      continue;
    }
    if (/^##\s+/.test(line)) {
      inAnswerBlock = /答案/.test(line);
      currentAnswer = null;
      currentSection = null;
      currentChapter = null;
      pendingTitle = '';
      continue;
    }

    line = normalizeExamSourceLine(line, inAnswerBlock);
    const chapterMatch = EXAM_CHAPTER_RE.exec(line);
    if (chapterMatch) {
      const num = chapterMatch[1] ? Number(chapterMatch[1]) : cnNumberToInt(chapterMatch[2]);
      currentChapter = {
        code: Number.isFinite(num) ? `ch${String(num).padStart(2, '0')}` : '',
        num: Number.isFinite(num) ? num : null,
        title: chapterMatch[3].trim(),
        questionIds: [],
      };
      chapters.push(currentChapter);
      if (currentChapter.code) chapterByCode.set(currentChapter.code, currentChapter);
      currentSection = null;
      pendingTitle = '';
      continue;
    }

    // 分值可省略（`### 一、名词解释`）：points 记 0，仍按题型出卡片，
    // 由「Qn 未取到分值」告警提醒补卷头或题型分值
    const sectionMatch = /^###\s*(?:[A-Za-z][.、]\s*)?(.+?)(?:（每题\s*(\d+)\s*分）)?\s*$/.exec(line);
    const sectionKind = sectionMatch
      ? Object.keys(EXAM_KIND_MAP).find((k) => sectionMatch[1].includes(k)) || ''
      : '';
    if (sectionKind) {
      currentSection = {
        kind: sectionKind,
        points: Number(sectionMatch[2] || 0),
        type: EXAM_KIND_MAP[sectionKind].type,
      };
      sections.push(currentSection);
      currentChapter = null;
      pendingTitle = '';
      continue;
    }

    // 引言、结语等不以「章」命名的标题：记住标题，供其后的「对应试题」归章
    const plainHeading = /^###\s+(.+)$/.exec(line);
    if (plainHeading) {
      pendingTitle = plainHeading[1].trim();
      currentChapter = null;
      currentSection = null;
      continue;
    }

    if (currentChapter) {
      const mapMatch = /^对应试题[：:]\s*(.+)$/.exec(line);
      if (mapMatch) {
        for (const m of mapMatch[1].matchAll(/Q(\d+)/g)) {
          if (!currentChapter.questionIds.includes(`Q${m[1]}`)) currentChapter.questionIds.push(`Q${m[1]}`);
        }
      }
    } else if (pendingTitle) {
      const mapMatch = /^对应试题[：:]\s*(.+)$/.exec(line);
      if (mapMatch) {
        let ref = titledRefs.find(r => r.title === pendingTitle);
        if (!ref) {
          ref = { title: pendingTitle, questionIds: [] };
          titledRefs.push(ref);
        }
        for (const m of mapMatch[1].matchAll(/Q(\d+)/g)) {
          if (!ref.questionIds.includes(`Q${m[1]}`)) ref.questionIds.push(`Q${m[1]}`);
        }
      }
    }

    const qMatch = /^Q(\d+)[.、]\s*(.+)$/.exec(line);
    if (qMatch) {
      const n = Number(qMatch[1]);
      if (questionMap.has(n)) {
        warnings.push(`题号 Q${n} 重复，保留首次出现`);
        continue;
      }
      questionMap.set(n, {
        n,
        text: qMatch[2].trim(),
        kind: currentSection ? currentSection.kind : '',
        points: currentSection ? currentSection.points : 0,
      });
      currentAnswer = null;
      pendingTitle = '';
      continue;
    }

    const aMatch = /^Q(\d+)[：:]\s*(.*)$/.exec(line);
    if (aMatch) {
      const n = Number(aMatch[1]);
      if (answerMap.has(n)) {
        warnings.push(`答案 Q${n} 重复，保留首次出现`);
        currentAnswer = null;
        continue;
      }
      currentAnswer = { n, text: aMatch[2].trim() };
      answerMap.set(n, currentAnswer);
      pendingTitle = '';
      continue;
    }

    if (currentAnswer) currentAnswer.text = `${currentAnswer.text} ${line.trim()}`.trim();
  }

  const declaredMatch = /共\s*(\d+)\s*题\s*(\d+)\s*分/.exec(text);
  const declaredTotal = declaredMatch ? Number(declaredMatch[2]) : null;
  const questions = [...questionMap.values()].sort((a, b) => a.n - b.n);
  const computedTotal = questions.reduce((sum, q) => sum + (q.points || 0), 0);

  if (!title) warnings.push('未找到卷标题（# ）');
  if (!questions.length) warnings.push('未解析出任何题目');
  if (declaredTotal != null && computedTotal !== declaredTotal) {
    warnings.push(`卷头声明 ${declaredTotal} 分，按题目累计为 ${computedTotal} 分`);
  }
  for (const q of questions) {
    if (!answerMap.has(q.n)) warnings.push(`Q${q.n} 缺少答案，已跳过`);
    if (!q.kind) warnings.push(`Q${q.n} 不在题型小节内，按名词解释处理`);
    if (!q.points) warnings.push(`Q${q.n} 未取到分值`);
  }
  for (const n of answerMap.keys()) {
    if (!questionMap.has(n)) warnings.push(`答案 Q${n} 没有对应题目`);
  }

  return { title, declaredTotal, computedTotal, chapters, sections, titledRefs, questions, answers: answerMap, warnings };
}

/**
 * 试卷章节 → 读者单元。优先按「章号 → 单元 id」映射（以 chapters/ 目录位次为准），
 * 映射不到时按标题兜底；两者都失败才归入「未归章」。
 */
function examUnitForChapter(book, chapter) {
  const units = book._data.contentUnits || [];
  const byId = new Map(units.map(u => [u.id, u]));
  const num = chapter.num != null
    ? chapter.num
    : (chapter.code ? Number(String(chapter.code).replace(/^ch/i, '')) : NaN);
  const map = book._data.chapterUnitMap || new Map();
  let id = Number.isFinite(num) ? (map.get(num) || '') : '';
  if (!id && Number.isFinite(num)) id = `u${String(num).padStart(2, '0')}`;
  const hit = id ? byId.get(id) : null;
  if (hit) return { id: hit.id, title: hit.title || id };

  // 标题兜底：去掉「第N章：」前缀与标点后比较，兼容标题写法与单元标题不完全一致
  const norm = (s) => String(s || '')
    .replace(/^第?\s*[0-9〇零一二三四五六七八九十百]+\s*[章讲单元节][：:、.．\s]*/, '')
    .replace(/[\s　：:、，,。.（）()《》【】\-—·]/g, '')
    .toLowerCase();
  const t = norm(chapter.title);
  if (t) {
    const found = units.find(u => norm(u.title) === t)
      || units.find(u => {
        const ut = norm(u.title);
        return ut && (ut.includes(t) || t.includes(ut));
      });
    if (found) return { id: found.id, title: found.title || found.id };
  }

  // 位置兜底：引言类归首单元，结语类归末单元，避免新增书因标题写法不同掉进未归章
  if (units.length) {
    if (/^(引言|前言|序言|序|导言|绪论|开篇|写在前面|前篇|序篇)/.test(t)) {
      return { id: units[0].id, title: units[0].title || units[0].id };
    }
    if (/^(结语|尾声|结束语|后记|附录)/.test(t)) {
      const last = units[units.length - 1];
      return { id: last.id, title: last.title || last.id };
    }
  }
  return null;
}

function splitExamAnswer(text, isTerm) {
  const s = String(text || '').trim();
  if (!s) return [];
  if (isTerm) return [s];
  const parts = s.split('；').map((p) => p.trim().replace(/[。.]$/, '')).filter(Boolean);
  return parts.length > 1 ? parts : [s.replace(/[。.]$/, '')];
}

async function buildReviews(books) {
  const warnings = [];
  const skipped = { noSource: 0, emptyAnchor: 0, noRecord: 0, noExam: 0 };
  const byType = {
    cloze: 0, recall: 0, apply: 0, boundary: 0,
    'exam-term': 0, 'exam-short': 0, 'exam-essay': 0,
  };
  const files = [];
  const indexBooks = [];
  let total = 0;

  for (const book of books) {
    const examPath = path.join(book.dir, 'exam.md');
    if (!(await exists(examPath))) {
      skipped.noExam++;
      continue;
    }

    const parsed = parseExamMarkdown(await readTextSafe(examPath));
    for (const w of parsed.warnings) warnings.push(`${book.slug}: exam.md ${w}`);

    const questionToChapter = new Map();
    for (const ch of parsed.chapters) {
      for (const qid of ch.questionIds) {
        // 一道题可能被多章引用（如 Q15 同时出现在 ch02/ch03）；取首次出现的章节
        if (!questionToChapter.has(qid)) questionToChapter.set(qid, ch);
      }
    }
    // 引言/结语这类非章标题声明的试题，也按单元自动归章
    for (const ref of parsed.titledRefs || []) {
      const ch = { code: '', num: null, title: ref.title, questionIds: ref.questionIds };
      for (const qid of ref.questionIds) {
        if (!questionToChapter.has(qid)) questionToChapter.set(qid, ch);
      }
    }

    const cards = [];
    const unitCards = new Map();
    for (const q of parsed.questions) {
      const answer = parsed.answers.get(q.n);
      if (!answer || !answer.text) continue;

      const kind = EXAM_KIND_MAP[q.kind] ? q.kind : '名词解释';
      const meta = EXAM_KIND_MAP[kind];
      const qid = `Q${q.n}`;
      const ch = questionToChapter.get(qid);
      const unit = ch ? examUnitForChapter(book, ch) : null;
      const unitId = unit ? unit.id : 'u00';
      const unitTitle = unit ? (ch.title || unit.title) : '未归章';
      if (ch && !unit) warnings.push(`${book.slug}: exam.md ${ch.code || ch.title} 找不到对应讲，Q${q.n} 归入未归章`);
      if (!ch) warnings.push(`${book.slug}: exam.md Q${q.n} 未映射章节，归入未归章`);

      const card = {
        id: `${book.slug}::${unitId}::${meta.type}::${qid}`,
        unit: unitId,
        unitTitle,
        type: meta.type,
        level: meta.level,
        prompt: kind === '名词解释' ? `解释术语：${q.text}` : q.text,
        answer: splitExamAnswer(answer.text, kind === '名词解释'),
        answerKind: 'text',
        points: q.points,
        source: `模拟试卷 · ${kind} · ${qid} · ${q.points} 分`,
        readHref: unit ? `/book/${book.slug}/read/#${unitId}` : `/book/${book.slug}/read/`,
        objectiveIds: [],
      };
      cards.push(card);
      byType[meta.type]++;

      if (!unitCards.has(unitId)) unitCards.set(unitId, { id: unitId, title: unitTitle, cards: 0 });
      unitCards.get(unitId).cards++;
    }

    if (!cards.length) {
      warnings.push(`${book.slug}: exam.md 没有可生成的卡片`);
      continue;
    }

    const examSections = parsed.sections.map((s) => {
      const type = EXAM_KIND_MAP[s.kind] ? EXAM_KIND_MAP[s.kind].type : s.type;
      return {
        kind: s.kind,
        type,
        points: s.points,
        count: cards.filter((c) => c.type === type).length,
      };
    }).filter((s) => s.count > 0);

    const exam = {
      title: parsed.title || `${book.meta.title} · 模拟试卷`,
      declaredTotal: parsed.declaredTotal,
      computedTotal: parsed.computedTotal,
      questions: parsed.questions.length,
      sections: examSections,
      chapters: parsed.chapters.map((ch) => ({
        id: examUnitForChapter(book, ch)?.id || 'u00',
        code: ch.code || ch.title,
        title: ch.title,
        questionIds: ch.questionIds,
      })),
    };

    files.push({
      slug: book.slug,
      data: {
        schemaVersion: 'portal/exam-review-v1',
        slug: book.slug,
        title: book.meta.title,
        exam,
        cards,
      },
    });

    const typeCount = (type) => cards.filter((c) => c.type === type).length;
    indexBooks.push({
      slug: book.slug,
      title: book.meta.title,
      units: unitCards.size,
      cards: cards.length,
      // 只存 id 去掉 `<slug>::` 前缀的后缀：前端用它和本地进度对账，体积约为完整 id 的一半
      cardKeys: cards.map((c) => c.id.split('::').slice(1).join('::')),
      unitCards: [...unitCards.values()],
      exam: {
        questions: cards.length,
        points: exam.computedTotal,
        term: typeCount('exam-term'),
        short: typeCount('exam-short'),
        essay: typeCount('exam-essay'),
      },
    });
    total += cards.length;
  }

  return {
    index: { generatedAt: BUILD_TIME, total, books: indexBooks, skipped },
    files,
    total,
    byType,
    skipped,
    warnings,
  };
}

async function buildLegacyReviews(books, paths) {
  // TODO(自检出题): 出题逻辑暂停——出题方式还在设计，即使有书也先不生成任何复习卡。
  // 恢复时删除这段提前返回，下面的原有实现保持不动即可。
  return {
    index: {
      generatedAt: BUILD_TIME,
      total: 0,
      books: [],
      skipped: { noSource: 0, emptyAnchor: 0, noRecord: 0 },
    },
    files: [],
    total: 0,
    byType: { cloze: 0, probe: 0, recall: 0, apply: 0, boundary: 0, tension: 0 },
    skipped: { noSource: 0, emptyAnchor: 0, noRecord: 0 },
    warnings: [],
  };

  const warnings = [];
  const skipped = { noSource: 0, emptyAnchor: 0, noRecord: 0 };
  const byType = { cloze: 0, probe: 0, recall: 0, apply: 0, boundary: 0, tension: 0 };
  const files = [];
  const indexBooks = [];
  const fileBySlug = {};
  const indexBySlug = {};
  const titleBySlug = {};
  const unitTitleBySlug = {};
  let total = 0;

  for (const book of books) {
    const recordsDir = book._data.learnkbDir ? path.join(book._data.learnkbDir, 'unit-records') : null;
    if (!recordsDir || !(await exists(recordsDir))) {
      skipped.noRecord++;
      continue;
    }

    const recordFiles = (await fs.readdir(recordsDir)).filter(f => f.endsWith('.json')).sort();
    const records = [];
    for (const f of recordFiles) {
      // 单个记录损坏只跳过自己，不扩散到同书其它单元与其它书
      const rec = await readJsonSafe(path.join(recordsDir, f), null);
      if (!rec || !rec.unit || !rec.unit.id) {
        warnings.push(`${book.slug}: unit-records/${f} 解析失败，已跳过该单元`);
        continue;
      }
      records.push(rec);
    }
    if (!records.length) { skipped.noRecord++; continue; }

    // 原文定位锚点需要单元 md：按书一次性读入，避免 buildUnitCards 变 async
    const unitMdById = {};
    const unitsDir = book._data.learnkbDir ? path.join(book._data.learnkbDir, 'units') : null;
    if (unitsDir && (await exists(unitsDir))) {
      for (const f of (await fs.readdir(unitsDir)).filter(x => x.endsWith('.md'))) {
        unitMdById[f.replace(/\.md$/, '')] = await readTextSafe(path.join(unitsDir, f), '');
      }
    }

    // 全书术语表（跨单元合并）：cloze 挖空只认本书术语
    const terms = [];
    for (const rec of records) {
      for (const g of (rec.glossary || [])) if (g && g.term) terms.push({ term: g.term, definition: g.definition || '' });
    }

    // 全书 claim 池：probe 的干扰项只从同书同 kind 的其它单元里取
    const claimPool = [];
    for (const rec of records) {
      for (const c of (rec.claims || [])) {
        if (!c || !c.id || !c.text) continue;
        const split = splitClaimSubject(c.text);
        if (!split) continue;
        claimPool.push({ id: c.id, kind: c.kind, unit: rec.unit.id, body: split.body });
      }
    }

    const cards = [];
    const seenFrameworks = new Set();
    const unitCards = [];
    for (const rec of records) {
      const unitCardsOfRecord = buildUnitCards({ book, record: rec, terms, claimPool, seenFrameworks, skipped, unitMd: unitMdById[rec.unit.id] || '' });
      cards.push(...unitCardsOfRecord);
      unitCards.push({ id: rec.unit.id, title: rec.unit.title || rec.unit.label || rec.unit.id, cards: unitCardsOfRecord.length });
    }

    for (const c of cards) byType[c.type]++;
    total += cards.length;
    const entry = { slug: book.slug, data: { slug: book.slug, title: book.meta.title, cards } };
    files.push(entry);
    fileBySlug[book.slug] = entry;
    const indexEntry = { slug: book.slug, title: book.meta.title, units: records.length, cards: cards.length, unitCards };
    indexBooks.push(indexEntry);
    indexBySlug[book.slug] = indexEntry;
    titleBySlug[book.slug] = book.meta.title;
    unitTitleBySlug[book.slug] = {};
    for (const rec of records) {
      unitTitleBySlug[book.slug][rec.unit.id] = rec.unit.title || rec.unit.label || rec.unit.id;
    }
  }

  // 分歧题最后并入对应书：挂 A 侧，计入总量但不占任何卡型上限
  for (const item of buildTensionCards({ paths: paths || [], titleBySlug, unitTitleBySlug, skipped })) {
    const entry = fileBySlug[item.slug];
    if (!entry) { skipped.noConflict = (skipped.noConflict || 0) + 1; continue; }
    entry.data.cards.push(item.card);
    const idx = indexBySlug[item.slug];
    idx.cards++;
    const uc = idx.unitCards.find((u) => u.id === item.card.unit);
    if (uc) uc.cards++;
    else idx.unitCards.push({ id: item.card.unit, title: item.card.unitTitle, cards: 1 });
    byType.tension++;
    total++;
  }

  return {
    index: {
      generatedAt: BUILD_TIME,
      total,
      books: indexBooks,
      skipped,
    },
    files,
    total,
    byType,
    skipped,
    warnings,
  };
}

// ---------- 原文证据层（add-evidence-drilldown） ----------

// 原文页标记形如：<!-- PDF 页 64 -->
const EVIDENCE_PAGE_MARK = /<!--\s*PDF\s*页\s*(\d+)\s*-->/g;
// 出处串里的页码：PDF第64页 / PDF第63–79页（区间短横为 U+2013，也兼容 - / — / ~）
const EVIDENCE_PAGE_REF = /PDF\s*第\s*(\d+)\s*(?:[–—~-]\s*(\d+))?\s*页/;
// 单条出处最多展开多少页：防止异常区间把锚点撑爆
const EVIDENCE_MAX_SPAN = 60;

// D1：按页标记机械切分；除 trim 与连续空行压缩外不改动原文
function splitEvidencePages(md) {
  const marks = [];
  EVIDENCE_PAGE_MARK.lastIndex = 0;
  let m;
  while ((m = EVIDENCE_PAGE_MARK.exec(md)) !== null) {
    marks.push({ p: Number(m[1]), from: m.index + m[0].length, mark: m.index });
  }
  const pages = [];
  for (let i = 0; i < marks.length; i++) {
    const end = i + 1 < marks.length ? marks[i + 1].mark : md.length;
    const text = md.slice(marks[i].from, end)
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (text) pages.push({ p: marks[i].p, text });
  }
  return pages;
}

// D2：解析不出页码返回 null——调用方必须保持纯文本，不得兜底到单元首页
// 一个 source 可能含多个区间（「…PDF第17–18页；…PDF第19–28页」），全部解析后合并
function pagesFromSource(source) {
  const text = String(source || '');
  const re = new RegExp(EVIDENCE_PAGE_REF.source, 'g');
  const set = new Set();
  let m;
  while ((m = re.exec(text)) !== null) {
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    if (!Number.isFinite(from) || from < 1) continue;
    const end = Number.isFinite(to) && to >= from ? to : from;
    for (let p = from; p <= end && set.size < EVIDENCE_MAX_SPAN; p++) set.add(p);
    if (m.index === re.lastIndex) re.lastIndex++; // 零宽保护
  }
  return set.size ? [...set].sort((a, b) => a - b) : null;
}

async function buildEvidence(books) {
  const warnings = [];
  const skipped = { noLearnkb: 0, noFullText: 0, noPage: 0, outOfRange: 0 };
  const files = [];
  const stats = { books: 0, pages: 0, emptyPages: 0, anchor: { unit: 0, claim: 0, glossary: 0, framework: 0, rule: 0 } };

  for (const book of books) {
    if (!book.hasLearnkb) { skipped.noLearnkb++; continue; }
    const kbDir = book._data.learnkbDir;
    const md = await readTextSafe(path.join(kbDir, 'full_text.md'));
    if (!md) {
      // 章节目录包没有 PDF 分页原文，证据层不适用：静默计入 skipped，不逐本告警
      skipped.noFullText++;
      continue;
    }

    const pages = splitEvidencePages(md);
    const pageSet = new Set(pages.map(x => x.p));
    stats.emptyPages += Math.max(0, (md.match(EVIDENCE_PAGE_MARK) || []).length - pages.length);

    // 页数校验：不一致只告警，不阻断（空白页/缺页都可能存在）
    const manifest = await readJsonSafe(path.join(kbDir, 'source_manifest.json'), null);
    const src = manifest && Array.isArray(manifest.sources) ? manifest.sources[0] : null;
    const manifestPages = src && Number(src.pages) ? Number(src.pages) : 0;
    if (manifestPages && manifestPages !== pages.length) {
      warnings.push(`${book.slug}: 原文切分 ${pages.length} 页 ≠ manifest ${manifestPages} 页（空页/缺页？）`);
    }

    // page_map：source_id → pdf_page
    const pageMapRaw = await readJsonSafe(path.join(kbDir, 'page_map.json'), []);
    const sourceToPage = {};
    if (Array.isArray(pageMapRaw)) {
      for (const e of pageMapRaw) {
        if (e && e.source_id && Number(e.pdf_page)) sourceToPage[e.source_id] = Number(e.pdf_page);
      }
    }

    const anchors = { unit: {}, claim: {}, glossary: {}, framework: {}, rule: {} };
    const addAnchor = (bucket, id, list) => {
      if (!id) return;
      if (!Array.isArray(list) || !list.length) { skipped.noPage++; return; }
      const inRange = list.filter(p => pageSet.has(p));
      if (inRange.length !== list.length) skipped.outOfRange += list.length - inRange.length;
      if (!inRange.length) return;
      anchors[bucket][id] = inRange;
      stats.anchor[bucket]++;
    };

    for (const u of (book._data.contentUnits || [])) {
      addAnchor('unit', u && u.id, pagesFromSource(u && u.source));
    }
    for (const g of (book._data.glossary || [])) {
      addAnchor('glossary', g && g.id, pagesFromSource(g && g.source));
    }
    for (const f of (book._data.frameworks || [])) {
      addAnchor('framework', f && f.id, pagesFromSource(f && f.source));
    }

    // claim：sourceIds → page_map 是精确映射；无 sourceIds 时才退回解析 source 串
    const recordsDir = path.join(kbDir, 'unit-records');
    if (await exists(recordsDir)) {
      const recordFiles = (await fs.readdir(recordsDir)).filter(f => f.endsWith('.json')).sort();
      for (const rf of recordFiles) {
        const rec = await readJsonSafe(path.join(recordsDir, rf), null);
        if (!rec) continue;
        for (const c of (rec.claims || [])) {
          if (!c || !c.id) continue;
          const ids = Array.isArray(c.sourceIds) ? c.sourceIds : [];
          const set = new Set();
          for (const sid of ids) {
            const p = sourceToPage[sid];
            if (p) set.add(p);
          }
          const list = set.size ? [...set].sort((a, b) => a - b) : pagesFromSource(c.source);
          addAnchor('claim', c.id, list);
        }
      }
    }

    files.push({
      slug: book.slug,
      data: {
        schemaVersion: 'portal/evidence-v1',
        slug: book.slug,
        title: book.meta.title,
        pageCount: pages.length,
        pages,
        anchors,
      },
    });
    stats.books++;
    stats.pages += pages.length;
  }

  return { files, stats, skipped, warnings };
}

// ---------- 复制原生资源 ----------

// 原文是 PDF 文本抽取产物：开头是 ==== + SOURCE: <文件名> + ==== 三行，正文按约 40 字硬换行、
// 段尾用 \x01 标段界。构建期还原成自然段，前端只渲染结果，不再各自解析原始文本。
// 兼容两种来源：有 \x01 按段界切；没有 \x01 时退化为按空行分段。
function parseFullText(raw) {
  let text = String(raw).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let source = '';

  if (/^={5,}/.test(text)) {
    const lines = text.split('\n');
    const srcIdx = lines.findIndex(l => /^SOURCE:/i.test(l));
    if (srcIdx >= 0) {
      source = lines[srcIdx]
        .replace(/^SOURCE:\s*/i, '')
        .replace(/\s*\(Path:.*$/i, '')
        .replace(/\.pdf$/i, '')
        .trim();
      // 跳到 SOURCE 之后的收尾 ==== 行；没有收尾行就从 SOURCE 下一行开始
      let end = srcIdx + 1;
      while (end < lines.length && !/^={5,}\s*$/.test(lines[end])) end++;
      text = lines.slice(end < lines.length ? end + 1 : srcIdx + 1).join('\n');
    }
  }

  const clean = (s) => s.replace(/\n+/g, '').trim();
  let paragraphs = text.split('\u0001').map(clean).filter(s => s && !/^={5,}$/.test(s));
  if (paragraphs.length <= 1) {
    paragraphs = text.split(/\n\s*\n/).map(clean).filter(s => s && !/^={5,}$/.test(s));
  }
  // 第三种来源：既没有 \x01 也没有空行，通篇按约 40 字硬换行（新书是这种）。
  // 段落尾是句末标点，标题一类短行单独成段；不能整本并成一段。
  if (paragraphs.length <= 1) {
    const END = /[。！？!?…](?:[”’」』）)】》]*)$/;
    const lines = text.split('\n').map(l => l.trim()).filter(l => l && !/^={5,}$/.test(l));
    paragraphs = [];
    let cur = '';
    for (const line of lines) {
      cur += line;
      if (END.test(line) || line.length < 24) {
        paragraphs.push(cur.trim());
        cur = '';
      }
    }
    if (cur.trim()) paragraphs.push(cur.trim());
    paragraphs = paragraphs.filter(Boolean);
  }
  return { source, paragraphs };
}

async function copyNativeAssets(book) {
  const dstRoot = path.join(DIST_DIR, 'books', book.slug);
  await ensureDir(dstRoot);

  // 顶层文件（<base>.md 不放：manifest 的 paths.summary 已移除，前端从不请求）
  const topFiles = [
    `${book.base}.html`,
    `${book.base}.page.json`,
    `${book.base}.methodology.md`,
    'systematic-summary.md',
    'full_text.txt',
    'SKILL.md',
  ];
  let copied = 0;
  for (const f of topFiles) {
    // page.json 用构建期补齐后的版本（术语、方法域），保证产物与页面数据一致
    if (f === `${book.base}.page.json` && book._data.pageJson) {
      await fs.writeFile(path.join(dstRoot, f), `${JSON.stringify(book._data.pageJson, null, 2)}\n`);
      copied++;
      continue;
    }
    const src = path.join(book.dir, f);
    if (await exists(src)) {
      await fs.copyFile(src, path.join(dstRoot, f));
      copied++;
    }
  }

  // 原文在构建期切成自然段：前端 fetch 这份 JSON 直接渲染，运行时不再解析 \x01
  if (book.hasFullText) {
    const raw = await readTextSafe(path.join(book.dir, 'full_text.txt'));
    if (raw) {
      const { source, paragraphs } = parseFullText(raw);
      await writeJson(path.join(dstRoot, 'fulltext.json'), {
        source,
        count: paragraphs.length,
        paragraphs,
      });
      copied++;
    }
  }

  // learnkb（白名单）
  if (book.hasLearnkb) {
    const srcKb = book._data.learnkbDir;
    const dstKb = path.join(dstRoot, `${book.base}.learnkb`);
    await ensureDir(dstKb);
    const entries = await fs.readdir(srcKb, { withFileTypes: true });
    for (const e of entries) {
      if (LEARNKB_EXCLUDE.has(e.name)) continue;
      const src = path.join(srcKb, e.name);
      const dst = path.join(dstKb, e.name);
      if (e.isDirectory()) {
        if (!LEARNKB_INCLUDE_DIRS.has(e.name)) continue;
        await copyDirRecursive(src, dst);
      } else {
        if (!LEARNKB_INCLUDE_FILES.has(e.name)) continue;
        await fs.copyFile(src, dst);
      }
      copied++;
    }
  }

  return copied;
}

async function copyDirRecursive(src, dst) {
  await ensureDir(dst);
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const e of entries) {
    // macOS 的 .DS_Store 会在整目录复制时被带进 dist，跳过
    if (e.name === '.DS_Store') continue;
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) await copyDirRecursive(s, d);
    else await fs.copyFile(s, d);
  }
}

// ---------- 页面文案模板 ----------

// 模板变量：书目数量由构建期注入，避免换书后静态文案漂移。
// 可用变量：{{BOOK_COUNT}}
function buildCopyContext(books) {
  return {
    BOOK_COUNT: books.length,
  };
}

function renderPageCopy(html, ctx) {
  return html.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, key) => (
    Object.prototype.hasOwnProperty.call(ctx, key) ? String(ctx[key]) : m
  ));
}

// 全站 head 增强：视口铺满安全区、主题色、首屏前应用深色偏好（避免闪白）
const PREF_BOOT = `<script>(function(){try{var p=JSON.parse(localStorage.getItem('knowledge-learning-assistant-reader-prefs:v1')||'null')||{};var d=document.documentElement;if(p.theme==='dark'||p.theme==='light')d.dataset.theme=p.theme;var dark=p.theme?p.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',dark?'#1c1d1f':'#fafaf7');}catch(e){}})();</script>`;

// 微信内置浏览器会忽略 viewport 的 user-scalable=no，双击仍会放大整页：
// 拦截 300ms 内的第二次 touchend 兜底。表单控件内不拦，避免影响输入与选中。
const NO_DOUBLE_TAP_BOOT = `<script>(function(){var last=0;document.addEventListener('touchend',function(e){var t=e.changedTouches&&e.changedTouches[0];if(!t)return;var now=Date.now();if(now-last<300){var el=e.target;if(!(el&&el.closest&&el.closest('input,textarea,select,[contenteditable]'))){e.preventDefault();}last=0;return;}last=now;},{passive:false});})();</script>`;

// 全站顶栏工具：搜索入口（命令面板）与全局深色切换；不依赖各页面模板重复写
const NAV_UTILS = `<button type="button" class="nav-icon-btn nav-search-btn" data-cmdk-open aria-label="搜索（⌘K）" title="搜索（⌘K）"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M15.8 15.8 20 20"/></svg></button>
      <button type="button" class="nav-icon-btn nav-theme-btn" data-site-theme-toggle aria-label="切换深色模式" title="切换深色模式"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg></button>`;

function enhanceChrome(html) {
  let out = html.replace(
    /(<a\b[^>]*\bclass="[^"]*\bactive\b[^"]*"[^>]*)(>)/g,
    (m, attrs, gt) => (/\baria-current=/.test(attrs) ? m : `${attrs} aria-current="page"${gt}`)
  );
  out = out.replace(
    /(<div class="nav-links">[\s\S]*?)(\n\s*<\/div>)/,
    `$1\n      ${NAV_UTILS}$2`
  );
  out = out.replace(
    /<\/body>/,
    `  <script type="module" src="/scripts/site-chrome.js"></script>\n</body>`
  );
  return out;
}

function enhanceHead(html) {
  const withHead = html
    .replace(
      'content="width=device-width, initial-scale=1"',
      // 微信 / 安卓 X5 内核点击输入框会按「字号 <16px」自动放大整页：
      // 除 base.css 里把手机端输入框抬到 16px 外，再用 maximum-scale 锁住缩放兜底
      // （iOS Safari 会忽略它，所以浏览器端双指缩放不受影响）。
      'content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"'
    )
    .replace(
      '</head>',
      `  <meta name="theme-color" content="#fafaf7">
  <link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/assets/icon-180.png">
  <link rel="manifest" href="/assets/manifest.webmanifest">
  ${PREF_BOOT}
  ${NO_DOUBLE_TAP_BOOT}
</head>`
    );
  return enhanceChrome(withHead);
}

// ---------- 复制门户外壳 ----------

async function copyPortalShell(books, copyCtx, collections = []) {
  // 复制 src/ 下所有静态资源到 dist/
  await copyDirRecursive(path.join(SRC_DIR, 'styles'), path.join(DIST_DIR, 'styles'));
  await copyDirRecursive(path.join(SRC_DIR, 'scripts'), path.join(DIST_DIR, 'scripts'));
  await copyDirRecursive(path.join(SRC_DIR, 'vendor'), path.join(DIST_DIR, 'vendor'));
  await copyDirRecursive(path.join(SRC_DIR, 'assets'), path.join(DIST_DIR, 'assets'));

  // 页面文案里的「跨 N 本书」跟随实际书目数量；{{...}} 由 copyCtx 注入
  const render = (html) => enhanceHead(renderPageCopy(
    html.replace(/跨\s*\d+\s*本书/g, `跨 ${books.length} 本书`),
    copyCtx
  ));

  // 首页
  const indexHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'index.html')));
  await writeText(path.join(DIST_DIR, 'index.html'), indexHtml);

  // 搜索页（真实页面，阶段 3）
  const searchHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'search.html')));
  await writeText(path.join(DIST_DIR, 'search', 'index.html'), searchHtml);

  // 方法库 / 术语库（真实页面，阶段 5）
  const methodsHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'methods.html')));
  await writeText(path.join(DIST_DIR, 'methods', 'index.html'), methodsHtml);
  const glossaryHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'glossary.html')));
  await writeText(path.join(DIST_DIR, 'glossary', 'index.html'), glossaryHtml);

  // 自检复习页（真实页面，阶段 8）
  const reviewHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'review.html')));
  await writeText(path.join(DIST_DIR, 'review', 'index.html'), reviewHtml);

  const examHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'exam.html')));
  await writeText(path.join(DIST_DIR, 'exam', 'index.html'), examHtml);

  // 资料库：页面由这里生成，清单 dist/library-data/library.json 由人工维护，页面运行时读取
  const libraryHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'library.html')));
  await writeText(path.join(DIST_DIR, 'library', 'index.html'), libraryHtml);
  await ensureDir(path.join(DIST_DIR, LIBRARY_DATA_DIR));

  // 每本书的门面页：/book/:slug/index.html
  const bookHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'book.html')));
  // 每本书的阅读页：/book/:slug/read/index.html
  const readHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'read.html')));
  // 系统总结页：/book/:slug/summary/index.html（仅书内有 systematic-summary.md 时生成）
  const summaryHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'summary.html')));
  // 原文阅读页：/book/:slug/fulltext/index.html（仅书目录存在 full_text.txt 时生成）
  const fulltextHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'fulltext.html')));
  for (const book of books) {
    const injected = (tpl) => tpl.replace(
      '</head>',
      `  <script>window.BOOK_SLUG = ${JSON.stringify(book.slug)};</script>\n</head>`
    );
    await writeText(path.join(DIST_DIR, 'book', book.slug, 'index.html'), injected(bookHtml));
    await writeText(path.join(DIST_DIR, 'book', book.slug, 'read', 'index.html'), injected(readHtml));
    if (book.hasSystematicSummary) {
      await writeText(path.join(DIST_DIR, 'book', book.slug, 'summary', 'index.html'), injected(summaryHtml));
    }
    if (book.hasFullText) {
      await writeText(path.join(DIST_DIR, 'book', book.slug, 'fulltext', 'index.html'), injected(fulltextHtml));
    }
  }

  // 一级集合页：/c/:id/index.html
  const collectionHtml = render(await readTextSafe(path.join(SRC_DIR, 'pages', 'collection.html')));
  for (const collection of collections) {
    const injected = collectionHtml.replace(
      '</head>',
      `  <script>window.COLLECTION_ID = ${JSON.stringify(collection.id)};</script>\n</head>`
    );
    await writeText(path.join(DIST_DIR, 'c', collection.id, 'index.html'), injected);
  }
}

// ---------- 静态托管兼容（目录 URL → index.html） ----------

// 有些静态托管（如花生壳 Drop、简易文件服务器）只按文件路径读取，不认目录索引：
// 请求 /methodology/ 会被当成「读一个目录」而报 500。这里把产物的站内页面路由
// 统一改写成显式 index.html（/styles、/data、原书资源等文件路径不动）。
const PAGE_ROUTE_RE = /\/((?:graph|methods|glossary|review|exam|search|library|c\/[^"'`?#\s/]+|book\/[^"'`?#\s/]+(?:\/(?:read|summary|fulltext))?))\/(?=["'`#?])/g;

function rewritePageUrls(text) {
  return text
    .replace(PAGE_ROUTE_RE, (_, p) => `/${p}/index.html`)
    .replace(/href="\/"/g, 'href="/index.html"')
    .replace(/href='\/'/g, "href='/index.html'");
}

async function rewriteDistPageUrls() {
  const targets = [];
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      // books/ 是原书资源、vendor/ 是第三方快照，都不含门户路由，跳过
      if (e.isDirectory()) {
        if (e.name === 'books' || e.name === 'vendor') continue;
        await walk(path.join(dir, e.name));
      } else if (/\.(?:html|js)$/.test(e.name)) {
        targets.push(path.join(dir, e.name));
      }
    }
  }
  await walk(DIST_DIR);
  // 数据文件里的站内链接（review 卡的回到原文等）不经过 HTML，
  // 必须一起改写，否则移动端/不认目录索引的托管会把 /book/x/read/ 当文件下载。
  async function walkJson(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walkJson(p);
      else if (e.name.endsWith('.json')) targets.push(p);
    }
  }
  const dataDir = path.join(DIST_DIR, 'data');
  if (await exists(dataDir)) await walkJson(dataDir);

  // 原书目录里只有跳转壳是门户页面（<slug>/<slug>.html）：
  // 它同时有 meta refresh 和「点击这里」兜底，也要改写成 index.html，
  // 否则不认目录索引的托管会把 /book/x/read/ 当文件下载。其余 .md/.json 原样保留。
  const booksDir = path.join(DIST_DIR, 'books');
  if (await exists(booksDir)) {
    for (const slug of await fs.readdir(booksDir)) {
      const dir = path.join(booksDir, slug);
      if (!(await fs.stat(dir)).isDirectory()) continue;
      for (const name of await fs.readdir(dir)) {
        if (name.endsWith('.html')) targets.push(path.join(dir, name));
      }
    }
  }

  let changed = 0;
  for (const file of targets) {
    const before = await fs.readFile(file, 'utf8');
    const after = rewritePageUrls(before);
    if (after !== before) {
      await fs.writeFile(file, after);
      changed++;
    }
  }
  return changed;
}

// ---------- 资源版本号（防止浏览器缓存旧 JS/CSS） ----------

// 预览服务器和静态托管普遍带启发式缓存，改完代码普通刷新可能仍拿旧文件。
// 这里按 src/scripts + src/styles 的内容算一个哈希，给 HTML 引用和 JS 相对 import
// 统一加上 ?v=，资源一变链接就变，浏览器必须重新取。
async function assetVersion() {
  const files = [];
  async function walk(dir) {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else files.push(p);
    }
  }
  for (const d of ['scripts', 'styles']) {
    const dir = path.join(SRC_DIR, d);
    if (await exists(dir)) await walk(dir);
  }
  files.sort();
  const h = createHash('sha1');
  for (const f of files) h.update(await fs.readFile(f));
  return h.digest('hex').slice(0, 8);
}

async function versionAssets() {
  const q = `?v=${await assetVersion()}`;
  let changed = 0;
  async function walk(dir, onFile) {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (e.name === 'books' || e.name === 'vendor') continue;
        await walk(path.join(dir, e.name), onFile);
      } else {
        await onFile(path.join(dir, e.name), e.name);
      }
    }
  }
  await walk(DIST_DIR, async (file, name) => {
    const before = await fs.readFile(file, 'utf8');
    let after = before;
    if (name.endsWith('.html')) {
      after = before.replace(/(src|href)="(\/(?:scripts|styles)\/[^"?#]+\.(?:js|css))"/g, `$1="$2${q}"`);
    } else if (name.endsWith('.js')) {
      // 子模块的相对 import 也要带同一版本，否则入口新、依赖旧
      after = before
        .replace(/(\bfrom\s*['"])(\.{1,2}\/[^'"]+\.js)(['"])/g, `$1$2${q}$3`)
        .replace(/(\bimport\s*\(\s*['"])(\.{1,2}\/[^'"]+\.js)(['"]\s*\))/g, `$1$2${q}$3`);
    }
    if (after !== before) {
      await fs.writeFile(file, after);
      changed++;
    }
  });
  return changed;
}

// ---------- manifest ----------

// 门面页摘要：手写 hero 优先，缺省时从结构化数据派生，只重组书内已有字符串
function cleanFacadeTitle(title) {
  return String(title || '')
    .replace(/^第[0-9一二三四五六七八九十百]+[部分章讲]\s*[·：:]?\s*/, '')
    .split('——')[0]
    .trim();
}

function deriveBookSummary(book) {
  const data = book._data || {};
  const units = data.contentUnits || [];
  const frameworks = data.frameworks || [];
  const methodology = data.methodology || {};
  const nodes = new Map((methodology.nodes || []).map(n => [n.id, n]));
  const pathTitles = (methodology.mainPath || [])
    .map(id => nodes.get(id))
    .filter(Boolean)
    .map(n => cleanFacadeTitle(n.title))
    .filter(Boolean);

  const bits = [];
  if (units.length) bits.push(`全书 ${units.length} 个单元`);
  let lede = '';
  if (bits.length && pathTitles.length) {
    lede = `${bits.join('、')}，沿 ${pathTitles.length} 步主线展开：${pathTitles.join(' → ')}。`;
  } else if (bits.length && units.length) {
    const first = cleanFacadeTitle(units[0].title);
    const last = cleanFacadeTitle(units[units.length - 1].title);
    if (first && last) lede = `${bits.join('、')}：从「${first}」到「${last}」。`;
  }

  const root = nodes.get((methodology.entryNodes || [])[0]) || (methodology.nodes || [])[0] || {};
  // input 是完整句子；summary 可能是被截断的提要，放在后面兜底
  let thesis = String(root.input || root.summary || '').replace(/\s+/g, ' ').trim();
  if (!thesis && units.length) thesis = String(units[0].core || '').split(/[。；]/)[0].trim();
  if (!thesis && frameworks.length) thesis = String(frameworks[0].oneLine || '').trim();
  if (thesis && !/[。！？…]$/.test(thesis)) thesis += '。';
  return { lede, thesis };
}

function buildManifest(books, builtAt, evidenceSlugs = new Set(), collections = []) {
  const summaries = new Map(books.map(b => [b.slug, deriveBookSummary(b)]));
  const collectionOf = new Map();
  for (const c of collections) for (const slug of c.books) collectionOf.set(slug, c.id);
  return {
    version: '1.1',
    builtAt,
    count: books.length,
    collections: collections.map((c) => ({
      id: c.id,
      order: c.order,
      title: c.title,
      eyebrow: c.eyebrow,
      subtitle: c.subtitle,
      lede: c.lede,
      thesis: c.thesis,
      tags: c.tags,
      cover: c.cover,
      books: c.books,
    })),
    books: books.map(b => ({
      slug: b.slug,
      base: b.base,
      title: b.meta.title,
      creator: b.meta.creator,
      sourceType: b.meta.sourceType,
      sourceTypeLabel: b.meta.sourceTypeLabel,
      mode: b.meta.mode,
      learningDepth: b.meta.learningDepth,
      learningDepthLabel: b.meta.learningDepthLabel,
      language: b.meta.language,
      initialTheme: b.meta.initialTheme,
      pageId: b.meta.pageId,
      lede: b.hero.lede || (summaries.get(b.slug) || {}).lede || '',
      thesis: b.hero.thesis || (summaries.get(b.slug) || {}).thesis || '',
      eyebrow: b.hero.eyebrow,
      counts: b.counts,
      tags: b.tags,
      collectionId: collectionOf.get(b.slug) || '',
      hasLearnkb: b.hasLearnkb,
      hasUnits: b.hasUnits,
      hasSystematicSummary: b.hasSystematicSummary,
      hasFullText: b.hasFullText,
      // 证据层可用性：前端据此决定是否渲染「看原文」入口（无原文时按钮是死路）
      hasEvidence: evidenceSlugs.has(b.slug),
      paths: b.paths,
      cover: `/assets/covers/${b.slug}.svg`,
    })),
  };
}

// ---------- 章节包适配器自动同步 ----------

async function fileExists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function findAdapterScript() {
  const preferred = path.join(
    ROOT_DIR,
    'openspec/changes/archive/2026-11-19-chapters-to-portal-adapter/adapter.mjs'
  );
  if (await fileExists(preferred)) return preferred;
  const stack = [path.join(ROOT_DIR, 'openspec', 'changes')];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name === 'adapter.mjs') return p;
    }
  }
  return null;
}

// 与 adapter.mjs 的发现规则保持一致：SKILL.md + chapters/chNN-*.md
async function discoverChapterPacks() {
  const packs = [];
  for (const e of await fs.readdir(ROOT_DIR, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const dir = path.join(ROOT_DIR, e.name);
    if (!(await fileExists(path.join(dir, 'SKILL.md')))) continue;
    const chaptersDir = path.join(dir, 'chapters');
    if (!(await fileExists(chaptersDir))) continue;
    const chapters = (await fs.readdir(chaptersDir)).filter(f => /^ch\d+-.*\.md$/.test(f));
    if (!chapters.length) continue;
    packs.push({ slug: e.name, dir });
  }
  return packs;
}

// 生成物清单与 adapter.mjs 的 artifactRelPaths 一致；用于判断源文件是否比产物新
function generatedNames(slug) {
  return new Set([
    `${slug}.page.json`,
    `${slug}.md`,
    `${slug}.methodology.md`,
    `${slug}.html`,
    `${slug}.learnkb`,
    '.DS_Store',
  ]);
}

async function newestSourceMtime(dir, skip) {
  let newest = 0;
  async function walk(d) {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      if (skip.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        await walk(p);
      } else {
        const st = await fs.stat(p);
        if (st.mtimeMs > newest) newest = st.mtimeMs;
      }
    }
  }
  await walk(dir);
  return newest;
}

// 生成物里的元数据污染（undefined / 英文模板）只有重适配才能清掉；
// mtime 判断不到这种历史脏值，所以在自动同步里单独体检一遍。
async function detectPollutedMeta(dir, slug) {
  const pageJson = await readJsonSafe(path.join(dir, `${slug}.page.json`), {});
  const hits = [];
  const check = (label, value) => {
    if (value && looksUnlocalized(value)) hits.push(label);
  };
  check('meta.creator', pageJson.meta?.creator);
  check('hero.lede', pageJson.hero?.lede);
  check('hero.thesis', pageJson.hero?.thesis);
  check('methodology.problem', pageJson.methodology?.problem);
  check('methodology.outcome', pageJson.methodology?.outcome);
  return hits;
}

// 新增书（缺 page.json）或章节/配置有改动时才跑 adapter，避免每次构建重写生成物
async function syncChapterPacks() {
  const packs = await discoverChapterPacks();
  if (!packs.length) return { ran: false, packs: 0 };

  const adapterPath = await findAdapterScript();
  if (!adapterPath) {
    return { ran: false, packs: packs.length, warning: '发现章节包但未找到 adapter.mjs，跳过自动适配' };
  }
  const adapterDir = path.dirname(adapterPath);

  const pending = [];
  const pendingSlugs = [];
  const skipAdapt = [];
  for (const pack of packs) {
    const pageJson = path.join(pack.dir, `${pack.slug}.page.json`);
    if (!(await fileExists(pageJson))) {
      pending.push(`${pack.slug}（缺少生成物）`);
      pendingSlugs.push(pack.slug);
      continue;
    }
    // 手写章节包没有 patterns.md 时 adapter 无法生成方法库，重适配会直接失败；
    // 这类包的 page.json 视为权威生成物，术语问题域由读取阶段从 glossary.md 补齐。
    if (!(await fileExists(path.join(pack.dir, 'patterns.md')))) {
      skipAdapt.push(pack.slug);
      continue;
    }
    const artifactMtime = (await fs.stat(pageJson)).mtimeMs;
    const polluted = await detectPollutedMeta(pack.dir, pack.slug);
    if (polluted.length) {
      pending.push(`${pack.slug}（元数据污染：${polluted.join('、')}）`);
      pendingSlugs.push(pack.slug);
      continue;
    }
    // exam.md 只由 buildReviews 消费，adapter 不读它：改试卷不应触发章节包重适配
    const skip = generatedNames(pack.slug);
    skip.add('exam.md');
    const sourceMtime = await newestSourceMtime(pack.dir, skip);
    const configPath = path.join(adapterDir, 'config', `${pack.slug}.json`);
    const configMtime = (await fileExists(configPath)) ? (await fs.stat(configPath)).mtimeMs : 0;
    if (Math.max(sourceMtime, configMtime) > artifactMtime) {
      pending.push(`${pack.slug}（源文件或配置有更新）`);
      pendingSlugs.push(pack.slug);
    }
  }

  if (skipAdapt.length) {
    console.log(`   跳过重适配：${skipAdapt.join('、')}（缺 patterns.md，沿用既有生成物）`);
  }
  if (!pending.length) {
    console.log(`   章节包 ${packs.length} 个，生成物均为最新`);
    return { ran: false, packs: packs.length };
  }

  console.log(`   需要重新适配：${pending.join('、')}`);
  // 只让 adapter 处理待适配的书：其它书缺源文件时不应拖垮整次构建
  const res = spawnSync(process.execPath, [adapterPath], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: { ...process.env, ADAPTER_BOOKS: pendingSlugs.join(',') },
  });
  if (res.status !== 0) {
    throw new Error(`adapter.mjs 执行失败（exit ${res.status ?? res.signal}）`);
  }
  return { ran: true, packs: packs.length };
}

// ---------- 文案一致性自检 ----------

async function collectFiles(dir, ext) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await collectFiles(p, ext));
    else if (e.name.endsWith(ext)) out.push(p);
  }
  return out;
}

// 换书后最容易漏的是模板/脚本里写死的旧书目与旧主题。这里在构建时扫一遍，
// 把问题打进 Warnings，避免「构建成功但页面文案是上一版」的静默漂移。
const STALE_COPY_RULES = [
  { re: /(?:[二三四五六七八九十]|[2-9]|\d{2,})\s*本书/g, msg: '写死书目数量，请改用 {{BOOK_COUNT}} 或运行时数据' },
  { re: /const\s+DOMAINS\s*=|DOMAINS\s*=\s*\[/g, msg: '问题域写死，应从 paths 数据动态推导' },
];

async function checkStaticCopy() {
  const warnings = [];
  const files = [
    ...await collectFiles(path.join(SRC_DIR, 'pages'), '.html'),
    ...await collectFiles(path.join(SRC_DIR, 'scripts'), '.js'),
    ...(await fs.readdir(PORTAL_DIR))
      .filter((f) => f.endsWith('.json'))
      .map((f) => path.join(PORTAL_DIR, f)),
  ];
  for (const file of files) {
    const text = await fs.readFile(file, 'utf8');
    for (const rule of STALE_COPY_RULES) {
      const hits = [...new Set(text.match(rule.re) || [])].slice(0, 3);
      if (hits.length) {
        warnings.push(`文案一致性 ${path.relative(ROOT_DIR, file)}：${rule.msg}（${hits.join(' / ')}）`);
      }
    }
  }
  return warnings;
}

async function scanUnresolvedTokens(dir) {
  const hits = [];
  for (const file of await collectFiles(dir, '.html')) {
    const text = await fs.readFile(file, 'utf8');
    const left = [...new Set(text.match(/\{\{[A-Z0-9_]+\}\}/g) || [])];
    if (left.length) hits.push(`${path.relative(DIST_DIR, file)} → ${left.join(', ')}`);
  }
  return hits;
}

// 换书后除了页面文案，tags/slug-map/adapter 配置也容易残留旧书；统一在构建时提示
async function checkRegistryConsistency(books, tagsMap, slugMap) {
  const warnings = [];
  const slugs = new Set(books.map((b) => b.slug));
  const staleTags = Object.keys(tagsMap).filter((k) => k !== '_comment' && !slugs.has(k));
  if (staleTags.length) warnings.push(`tags.json 残留已删除书：${staleTags.join(', ')}`);
  const missingTags = [...slugs].filter((s) => !tagsMap[s]);
  if (missingTags.length) warnings.push(`tags.json 缺少新书标签：${missingTags.join(', ')}`);

  const staleMap = Object.entries(slugMap)
    .filter(([k, v]) => k !== '_comment' && typeof v === 'string' && !slugs.has(v));
  if (staleMap.length) {
    warnings.push(`slug-map.json 指向不存在的书：${staleMap.map(([k, v]) => `${k} → ${v}`).join(', ')}`);
  }

  const adapterPath = await findAdapterScript();
  if (adapterPath) {
    const configDir = path.join(path.dirname(adapterPath), 'config');
    if (await fileExists(configDir)) {
      const staleConfigs = (await fs.readdir(configDir))
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -5))
        .filter((s) => !slugs.has(s));
      if (staleConfigs.length) warnings.push(`adapter/config 残留已删除书：${staleConfigs.join(', ')}`);
    }
  }
  return warnings;
}

// ---------- 自动策展（新书缺标签时直接写源文件） ----------
// 全自动模式：新书接入只需自动补标签；标签来自关键词机械匹配，质量弱于人工策展，自动补入的内容带 _auto 标记，便于回溯与替换。

const AUTO_TAG_RULES = [
  { tag: '经营', re: /经营|生意|盈利|利润|成本|账本/ },
  { tag: '客户价值', re: /客户|用户|买方|需求|价值|交付/ },
  { tag: '盈利模式', re: /盈利模式|利润池|收费|定价/ },
  { tag: '商业思维', re: /商业|市场|竞争/ },
  { tag: '战略', re: /战略|取舍|优势|聚焦/ },
  { tag: '决策', re: /决策|判断|选择/ },
  { tag: 'AI', re: /AI|人工智能|大模型|智能体/ },
  { tag: '商业变革', re: /变革|重构|转型/ },
  { tag: '企业重构', re: /组织架构|组织设计|流程重构|企业重构/ },
  { tag: '职业发展', re: /职业|个人成长|能力/ },
  { tag: '判断力', re: /判断力/ },
  { tag: '定价与壁垒', re: /定价|壁垒|护城河|稀缺/ },
  { tag: '增长', re: /增长|复利|杠杆|10\s*倍/ },
  { tag: '专注', re: /专注|聚焦|注意力/ },
  { tag: '时间管理', re: /时间|日程|忙碌/ },
  { tag: '思维方式', re: /思维|心智|认知|身份/ },
];

function countHits(re, text) {
  if (!re || !text) return 0;
  return (String(text).match(new RegExp(re.source, 'g')) || []).length;
}

async function readUnitRecords(recordsDir) {
  if (!recordsDir || !(await exists(recordsDir))) return [];
  const out = [];
  for (const f of (await fs.readdir(recordsDir)).filter(x => x.endsWith('.json')).sort()) {
    const rec = await readJsonSafe(path.join(recordsDir, f), null);
    if (rec && rec.unit && rec.unit.id) out.push(rec);
  }
  return out;
}

// ---------- 删除书后的登记清理 ----------
// 书目录删除后，tags / slug-map / book-order / paths 里会留下死引用。
// 每次构建按当前扫描到的书自动修剪，删书不再需要手工改这些 JSON。
async function pruneStaleRegistries(bookDirs, { tagsMap, slugMap, bookOrder }) {
  // 扫不到任何书通常意味着路径不对，此时清理会把全部策展数据删光
  if (!bookDirs.length) return ['未扫描到任何书，跳过登记清理（避免误删策展数据）'];

  const slugs = new Set(bookDirs.map(b => b.slug));
  const logs = [];
  const writeIfChanged = async (file, raw, next) => {
    if (JSON.stringify(raw) === JSON.stringify(next)) return;
    await writeText(file, JSON.stringify(next, null, 2));
  };

  // tags.json：删掉已不存在书的标签
  {
    const file = path.join(PORTAL_DIR, 'tags.json');
    const raw = await readJsonSafe(file, null);
    if (raw && typeof raw === 'object') {
      const dropped = Object.keys(raw).filter(k => k !== '_comment' && !slugs.has(k));
      if (dropped.length) {
        const next = {};
        for (const [k, v] of Object.entries(raw)) {
          if (k === '_comment' || slugs.has(k)) next[k] = v;
        }
        await writeIfChanged(file, raw, next);
        for (const k of dropped) delete tagsMap[k];
        logs.push(`tags.json 清理已删除的书：${dropped.join(', ')}`);
      }
    }
  }

  // slug-map.json：映射目标已不存在则删除该条
  {
    const file = path.join(PORTAL_DIR, 'slug-map.json');
    const raw = await readJsonSafe(file, null);
    if (raw && typeof raw === 'object') {
      const dropped = Object.entries(raw)
        .filter(([k, v]) => k !== '_comment' && typeof v === 'string' && !slugs.has(v))
        .map(([k, v]) => `${k} → ${v}`);
      if (dropped.length) {
        const next = {};
        for (const [k, v] of Object.entries(raw)) {
          if (k === '_comment' || (typeof v === 'string' && slugs.has(v))) next[k] = v;
        }
        await writeIfChanged(file, raw, next);
        for (const [k, v] of Object.entries(raw)) {
          if (k !== '_comment' && typeof v === 'string' && !slugs.has(v)) delete slugMap[k];
        }
        logs.push(`slug-map.json 清理失效映射：${dropped.join(', ')}`);
      }
    }
  }

  // book-order.json：只保留仍在书架上的 slug
  {
    const file = path.join(PORTAL_DIR, 'book-order.json');
    const raw = await readJsonSafe(file, null);
    if (raw && Array.isArray(raw.order)) {
      const dropped = raw.order.filter(s => !slugs.has(s));
      if (dropped.length) {
        const kept = raw.order.filter(s => slugs.has(s));
        await writeIfChanged(file, raw, { ...raw, order: kept });
        bookOrder.order = kept;
        logs.push(`book-order.json 移除已删除的书：${dropped.join(', ')}`);
      }
    }
  }

  // adapter/config：已删除书的配置移到 config/_stale/，保留现场而不是直接删掉
  {
    const adapterPath = await findAdapterScript();
    if (adapterPath) {
      const configDir = path.join(path.dirname(adapterPath), 'config');
      if (await fileExists(configDir)) {
        const stale = (await fs.readdir(configDir, { withFileTypes: true }))
          .filter(e => e.isFile() && e.name.endsWith('.json') && !slugs.has(e.name.slice(0, -5)));
        if (stale.length) {
          const staleDir = path.join(configDir, '_stale');
          await ensureDir(staleDir);
          const moved = [];
          for (const e of stale) {
            let target = path.join(staleDir, e.name);
            // 同名旧备份不覆盖，按 .1 .2 递增留档
            if (await exists(target)) {
              const base = e.name.slice(0, -5);
              let i = 1;
              while (await exists(path.join(staleDir, `${base}.${i}.json`))) i++;
              target = path.join(staleDir, `${base}.${i}.json`);
            }
            await fs.rename(path.join(configDir, e.name), target);
            moved.push(e.name.slice(0, -5));
          }
          logs.push(`adapter/config 移出已删除书的配置到 _stale/：${moved.join(', ')}`);
        }
      }
    }
  }

  return logs;
}

async function autoFillTags(bookDirs, tagsMap) {
  const missing = bookDirs.filter(bd => !tagsMap[bd.slug]);
  if (!missing.length) return [];
  const file = path.join(PORTAL_DIR, 'tags.json');
  const raw = (await readJsonSafe(file, null)) || {};
  const logs = [];
  for (const bd of missing) {
    const recs = await readUnitRecords(path.join(bd.dir, `${bd.base}.learnkb`, 'unit-records'));
    const head = [bd.base, ...recs.map(r => r.unit.title || '')].join(' ');
    const body = recs.flatMap(r => (r.claims || []).map(c => c.text || '')).join(' ');
    const tags = AUTO_TAG_RULES
      .map(({ tag, re }) => ({ tag, score: countHits(re, head) * 3 + countHits(re, body) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(x => x.tag);
    if (!tags.length) tags.push('综合');
    raw[bd.slug] = tags;
    tagsMap[bd.slug] = tags;
    logs.push(`${bd.slug} 自动补标签：${tags.join(' / ')}`);
  }
  await writeText(file, JSON.stringify(raw, null, 2));
  return logs;
}

// ---------- 主入口 ----------

async function main() {
  const t0 = Date.now();

  console.log('🔨 知识库门户构建开始');
  console.log(`   工作区根: ${ROOT_DIR}`);
  console.log(`   输出目录: ${DIST_DIR}\n`);

  // 清理旧产物（只删子目录，保留 dist/ 本身，避免杀死以 dist 为 CWD 的 http.server）
  await ensureDir(DIST_DIR);
  const staleEntries = await fs.readdir(DIST_DIR);
  for (const name of staleEntries) {
    // 资料库清单由人工维护，不在构建范围内，清理旧产物时必须保留
    if (name === LIBRARY_DATA_DIR) continue;
    await fs.rm(path.join(DIST_DIR, name), { recursive: true, force: true });
  }

  // 读取配置
  const slugMap = await readJsonSafe(path.join(PORTAL_DIR, 'slug-map.json'), {});
  const tagsMap = await readJsonSafe(path.join(PORTAL_DIR, 'tags.json'), {});
  const bookOrder = await readJsonSafe(path.join(PORTAL_DIR, 'book-order.json'), {});
  delete slugMap._comment; delete tagsMap._comment;

  const allWarnings = [];
  const allRepairs = [];

  const methodDomainFile = await readJsonSafe(path.join(PORTAL_DIR, 'method-domains.json'), null);
  const methodDomainOverrides = methodDomainFile && typeof methodDomainFile.domains === 'object'
    ? methodDomainFile.domains
    : {};
  USED_METHOD_DOMAIN_OVERRIDES.clear();
  const invalidOverrides = Object.entries(methodDomainOverrides)
    .filter(([, domain]) => !DOMAIN_ORDER.includes(domain));
  if (invalidOverrides.length) {
    allWarnings.push(`method-domains.json: 非规范域 ${invalidOverrides.map(([k, d]) => `${k}=${d}`).join('、')}`);
  }

  // 新增书/章节更新时先跑 adapter，保证随后的 bookDirs 扫描能看到最新生成物
  console.log('\n🔄 同步章节包生成物');
  const syncResult = await syncChapterPacks();
  if (syncResult.warning) allWarnings.push(syncResult.warning);
  if (syncResult.ran) console.log('   ✓ adapter 已完成，继续构建');

  // 扫描 + 读取
  const bookDirs = await scanBooks(ROOT_DIR, slugMap);
  // 先清掉已删除书的登记引用，后面的排序与一致性检查都基于当前书目
  const pruneLogs = await pruneStaleRegistries(bookDirs, { tagsMap, slugMap, bookOrder });
  for (const l of pruneLogs) console.log(`   ↳ ${l}`);
  // 书架顺序：book-order.json 的 order 优先，未列出的按 slug 字母序排后面
  const orderList = Array.isArray(bookOrder.order) ? bookOrder.order.filter((s) => typeof s === 'string') : [];
  const orderIdx = new Map(orderList.map((s, i) => [s, i]));
  bookDirs.sort((a, b) => {
    const ia = orderIdx.has(a.slug) ? orderIdx.get(a.slug) : Number.MAX_SAFE_INTEGER;
    const ib = orderIdx.has(b.slug) ? orderIdx.get(b.slug) : Number.MAX_SAFE_INTEGER;
    return ia !== ib ? ia - ib : a.slug.localeCompare(b.slug);
  });
  const unknownOrder = orderList.filter((s) => !bookDirs.some((bd) => bd.slug === s));
  if (unknownOrder.length) console.log(`⚠️  book-order.json 中的 slug 未找到对应书：${unknownOrder.join(', ')}`);
  const autoTagLogs = await autoFillTags(bookDirs, tagsMap);
  for (const l of autoTagLogs) console.log(`   ↳ ${l}`);
  console.log(`📚 发现 ${bookDirs.length} 本书`);

  const books = [];
  for (const bd of bookDirs) {
    const book = await readBook(bd, tagsMap, methodDomainOverrides);
    books.push(book);
    allWarnings.push(...book.warnings);
    allRepairs.push(...book.repairs);
    console.log(`   ✓ ${book.slug.padEnd(45)} ${book.meta.title}`);
  }
  // 一级集合：先校验配置并给书挂 collectionId，后面 manifest / 壳页都依赖它
  const { collections, skipped: skippedCollections, ungrouped } = await loadCollections(books);
  const collectionOwner = new Map();
  for (const c of collections) for (const slug of c.books) collectionOwner.set(slug, c.id);
  for (const book of books) book.collectionId = collectionOwner.get(book.slug) || '';
  for (const id of skippedCollections) {
    allWarnings.push(`集合 ${id} 没有内容，已跳过`);
  }
  console.log(`🗂  一级集合 ${collections.length} 个（未归属 ${ungrouped.length} 本）`);

  allWarnings.push(...await checkRegistryConsistency(books, tagsMap, slugMap));
  const unusedOverrides = Object.keys(methodDomainOverrides)
    .filter(k => !USED_METHOD_DOMAIN_OVERRIDES.has(k));
  if (unusedOverrides.length) {
    allWarnings.push(`method-domains.json: ${unusedOverrides.length} 个键未匹配到方法（${unusedOverrides.slice(0, 3).join('、')}${unusedOverrides.length > 3 ? '…' : ''}）`);
  }

  // 时间戳取源数据最新 mtime（或 SOURCE_DATE_EPOCH），不取构建时刻
  BUILD_TIME = await latestSourceMtime(bookDirs);
  const builtAt = BUILD_TIME;

  // 生成聚合数据
  console.log('\n📊 生成聚合数据');
  // 证据层先算：manifest 的 hasEvidence 要按真实产出标注，前端据此隐藏「看原文」
  const evidence = await buildEvidence(books);
  for (const f of evidence.files) {
    // 原文体量大，用紧凑 JSON 输出（pretty 会多一倍字节）
    await writeText(path.join(DIST_DIR, 'data', 'evidence', `${f.slug}.json`), JSON.stringify(f.data));
  }
  console.log(`   ✓ evidence/*.json (${evidence.stats.books} books, ${evidence.stats.pages} pages, empty ${evidence.stats.emptyPages})`);
  console.log(`      anchors: claim ${evidence.stats.anchor.claim} · unit ${evidence.stats.anchor.unit} · glossary ${evidence.stats.anchor.glossary} · framework ${evidence.stats.anchor.framework} · rule ${evidence.stats.anchor.rule} · noPage ${evidence.skipped.noPage} · outOfRange ${evidence.skipped.outOfRange}`);
  allWarnings.push(...evidence.warnings);

  // 封面在 manifest 之前产出：集合卡片要引用最终封面路径
  await emitCollectionCovers(collections, allWarnings);

  const manifest = buildManifest(
    books,
    builtAt,
    // 只有真正切出原文页的书才算“证据可用”，空页不建入口
    new Set(evidence.files.filter(f => (f.data.pages || []).length).map(f => f.slug)),
    collections,
  );
  await writeJson(path.join(DIST_DIR, 'data', 'manifest.json'), manifest);
  console.log(`   ✓ manifest.json (${manifest.count} books)`);

  const graph = buildGraph(books);
  await writeJson(path.join(DIST_DIR, 'data', 'graph.json'), graph);
  const crossBookEdges = graph.edges.filter(e => e.type.startsWith('cross-book')).length;
  console.log(`   ✓ graph.json (${graph.nodes.length} nodes, ${graph.edges.length} edges, cross-book: ${crossBookEdges})`);

  const searchIndex = buildSearchIndex(books);
  await writeJson(path.join(DIST_DIR, 'data', 'search-index.json'), searchIndex);
  console.log(`   ✓ search-index.json (${searchIndex.entries.length} entries)`);

  // 热门搜索词随书目与内容自动生成，避免删书后仍推荐旧书概念
  const hotSearches = buildHotSearches(searchIndex);
  await writeJson(path.join(DIST_DIR, 'data', 'hot-searches.json'), { words: hotSearches });
  console.log(`   ✓ hot-searches.json (${hotSearches.length} words)`);

  const methods = aggregateMethods(books, { anchorMinScore: 0.06, anchorMinMargin: 0.005 });
  // 问题域导航随数据一起下发，前端不再内置一份名单
  methods.domainNav = [...DOMAIN_NAV, DOMAIN_FALLBACK_NAV];
  await writeJson(path.join(DIST_DIR, 'data', 'methods.json'), methods);
  const methodCount = methods.byBook.reduce((s, b) => s + b.methods.length, 0);
  console.log(`   ✓ methods.json (${methods.byBook.length} books, ${methodCount} methods)`);
  const anchorStats = methods.anchorStats || { declared: 0, derived: 0, unanchored: 0, samples: [] };
  console.log(`   ✓ 方法单元锚点 (declared: ${anchorStats.declared}, derived: ${anchorStats.derived}, unanchored: ${anchorStats.unanchored})`);
  if (anchorStats.unanchored) {
    allWarnings.push(`方法库: ${anchorStats.unanchored} 个方法未锚定单元；样例 ${anchorStats.samples.join('、')}`);
  }

  const glossaryView = buildGlossaryView(books);
  await writeJson(path.join(DIST_DIR, 'data', 'glossary.json'), glossaryView);
  const glossaryViewTerms = glossaryView.books.reduce((s, b) => s + b.terms.length, 0);
  console.log(`   ✓ data/glossary.json (${glossaryView.books.length} books, ${glossaryViewTerms} terms)`);

  const glossary = buildGlossaryIndex(books, methods);
  const termCount = glossary.byBook.reduce((s, b) => s + b.terms.length, 0);
  const linkedTermCount = glossary.byBook.reduce(
    (s, b) => s + b.terms.filter(t => t.methods.length).length, 0,
  );
  const domainCount = glossary.byDomain.filter(d => d.name !== '待归类').length;
  const unclassifiedCount = glossary.byDomain.find(d => d.name === '待归类')?.termCount || 0;
  console.log(`   ✓ 术语统计 (${termCount} terms, ${linkedTermCount} with methods, ${domainCount} domains, ${unclassifiedCount} unclassified)`);
  console.log(`      问题域来源：显式 ${glossary.domainSource.explicit} · 推导 ${glossary.domainSource.inferred} · 待归类 ${glossary.domainSource.unclassified}`);
  allWarnings.push(...glossary.warnings);

  const unitsIndex = await buildUnitsIndex(books);
  // 把「单元 → 原文页」锚点回填进索引：阅读页据此显示「原文 · PDF 第63–79页」，
  // 无需为两个页码预取整本原文（evidence JSON 只在打开抽屉时才加载）
  const unitAnchors = {};
  for (const f of evidence.files) unitAnchors[f.slug] = f.data.anchors.unit || {};
  let unitPageFilled = 0;
  for (const [slug, b] of Object.entries(unitsIndex.byBook)) {
    const map = unitAnchors[slug] || {};
    for (const u of b.units) {
      if (Array.isArray(map[u.id]) && map[u.id].length) {
        u.pages = map[u.id];
        unitPageFilled++;
      }
    }
  }
  await writeJson(path.join(DIST_DIR, 'data', 'units.json'), unitsIndex);
  const unitCount = Object.values(unitsIndex.byBook).reduce((s, b) => s + b.units.length, 0);
  const booksWithUnits = Object.values(unitsIndex.byBook).filter(b => b.units.length > 0).length;
  console.log(`   ✓ units.json (${unitCount} units from ${booksWithUnits} books, ${unitPageFilled} with page anchors)`);
  allWarnings.push(...unitsIndex.warnings);

  const reviews = await buildReviews(books);
  // 用 claim 锚点校正卡片页码：出处串常常只写一页（「PDF第30页」），而
  // sourceIds 落在 29–30，引文可能正好在没写出的那页。抽屉只在卡片 pages 内找高亮，
  // 页不全会白白丢掉命中，所以统一以 anchors.claim 为准。
  const claimAnchorsBySlug = {};
  for (const f of evidence.files) claimAnchorsBySlug[f.slug] = f.data.anchors.claim || {};
  let reviewPageFixed = 0;
  for (const f of reviews.files) {
    const map = claimAnchorsBySlug[f.slug] || {};
    for (const card of f.data.cards || []) {
      const parts = String(card.id || '').split('::');
      const anchorKey = parts.length === 4 ? parts[3] : '';
      const list = anchorKey ? map[anchorKey] : null;
      if (!Array.isArray(list) || !list.length) continue;
      if ((card.pages || []).join(',') === list.join(',')) continue;
      card.pages = list.slice();
      reviewPageFixed++;
    }
  }
  for (const f of reviews.files) {
    await writeJson(path.join(DIST_DIR, 'data', 'review', `${f.slug}.json`), f.data);
  }
  await writeJson(path.join(DIST_DIR, 'data', 'review-index.json'), reviews.index);
  console.log(`   ✓ review-index.json (${reviews.total} cards from ${reviews.files.length} books, ${reviewPageFixed} 页校正)`);
  console.log(`      recall ${reviews.byType.recall} · apply ${reviews.byType.apply} · cloze ${reviews.byType.cloze} · exam-term ${reviews.byType['exam-term']} · exam-short ${reviews.byType['exam-short']} · exam-essay ${reviews.byType['exam-essay']} · skipped(noExam) ${reviews.skipped.noExam}`);
  allWarnings.push(...reviews.warnings);

  // 生成封面
  console.log('\n🎨 生成封面');
  for (const [i, book] of books.entries()) {
    const svg = generateCoverSvg(book, i);
    await writeText(path.join(DIST_DIR, 'assets', 'covers', `${book.slug}.svg`), svg);
  }
  console.log(`   ✓ ${books.length} 个 SVG 封面`);

  // 复制原生资源
  console.log('\n📦 复制原生资源（白名单）');
  let totalCopied = 0;
  for (const book of books) {
    const n = await copyNativeAssets(book);
    totalCopied += n;
    console.log(`   ✓ ${book.slug.padEnd(45)} ${n} files`);
  }

  // 复制门户外壳（书目数量等文案由 copyCtx 在构建期注入）
  console.log('\n🖼  复制门户外壳');
  const copyCtx = buildCopyContext(books);
  await copyPortalShell(books, copyCtx, collections);
  allWarnings.push(...await checkStaticCopy());
  const unresolvedTokens = await scanUnresolvedTokens(DIST_DIR);
  if (unresolvedTokens.length) {
    allWarnings.push(`模板变量未替换：${unresolvedTokens.slice(0, 5).join('；')}${unresolvedTokens.length > 5 ? ` 等 ${unresolvedTokens.length} 个文件` : ''}`);
  }
  console.log(`   ✓ index.html + search.html + methods.html + glossary.html + review.html + ${collections.length} 个集合页 + ${books.length} 个门面页 + ${books.length} 个阅读页`);

  // 兼容「只按文件读取、不认目录索引」的静态托管
  const rewritten = await rewriteDistPageUrls();
  console.log(`   ✓ ${rewritten} 个页面/脚本已改为显式 index.html 链接`);

  // 给 JS/CSS 引用加内容哈希，避免浏览器拿旧缓存
  const versioned = await versionAssets();
  console.log(`   ✓ ${versioned} 个文件已加资源版本号`);

  // 摘要
  const distSize = await dirSize(DIST_DIR);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

  // 文档指标跟随构建结果，避免新增/删除书后 README/package.json 留下旧数字
  const docsChanged = await syncDocMetrics({
    books: books.length,
    units: unitCount,
    cards: reviews.total,
    methods: methodCount,
    searchEntries: searchIndex.entries.length,
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    distSize: fmtSize(distSize),
  });
  if (docsChanged) console.log('   ✓ README / package.json 指标已同步');

  console.log('\n' + '═'.repeat(60));
  console.log('📋 构建摘要');
  console.log('═'.repeat(60));
  console.log(`   Books:            ${books.length}`);
  console.log(`   Collections:      ${collections.length} (ungrouped ${ungrouped.length} books, skipped ${skippedCollections.length})`);
  console.log(`   Graph:            ${graph.nodes.length} nodes, ${graph.edges.length} edges (cross-book: ${crossBookEdges})`);
  console.log(`   Search index:     ${searchIndex.entries.length} entries`);
  console.log(`   Methods:          ${methodCount} (from ${methods.byBook.length} books)`);
  console.log(`   Units (reader):    ${unitCount} (from ${booksWithUnits} books)`);
  console.log(`   Review cards:      ${reviews.total} (exam-term ${reviews.byType['exam-term']} / exam-short ${reviews.byType['exam-short']} / exam-essay ${reviews.byType['exam-essay']} / skipped noExam ${reviews.skipped.noExam})`);
  console.log(`   Exam papers:       ${reviews.index.books.length} / ${books.length} books`);
  console.log(`   Evidence:          ${evidence.stats.books} books, ${evidence.stats.pages} pages (anchors claim ${evidence.stats.anchor.claim})`);
  console.log(`   Native files:     ${totalCopied}`);
  console.log(`   Output:           ${DIST_DIR} (${fmtSize(distSize)})`);
  console.log(`   Elapsed:          ${elapsed}s`);

  if (allRepairs.length) {
    console.log('\n🛠 自动补齐（无需人工处理）：');
    for (const r of allRepairs) console.log(`   - ${r}`);
  }

  if (allWarnings.length) {
    console.log('\n⚠️  Warnings:');
    for (const w of allWarnings) console.log(`   - ${w}`);
  }

  // 契约检查汇总：把散落在各处的 exam.md / 术语 / 方法卡告警按类归并，
  // 新增书时不用逐条翻日志就能看出是哪一类契约没对齐。只告警，不中断构建。
  const contractRows = summarizeContracts(allWarnings);
  const otherLabel = '其他告警（非契约）';
  const otherCount = contractRows.find(r => r.label === otherLabel)?.items.length || 0;
  const contractTotal = contractRows
    .filter(r => r.label !== otherLabel)
    .reduce((s, r) => s + r.items.length, 0);
  console.log('\n🧾 契约检查（仅告警，不中断构建）');
  if (!contractTotal) {
    console.log(`   全部通过${otherCount ? `（另有 ${otherCount} 条非契约告警）` : ''}`);
  } else {
    for (const r of contractRows) {
      if (r.items.length) console.log(`   ${r.label}：${r.items.length} 条`);
    }
  }

  console.log('\n✅ 构建完成。运行 `cd dist && python3 -m http.server 8099` 预览。');
}

// 契约告警分类：先匹配到的规则胜出，所以「exam 未归章」必须排在「exam 其他」之前
const CONTRACT_RULES = [
  { label: 'exam.md · 未归章', test: w => /exam\.md/.test(w) && /(未归章|未映射章节|找不到对应讲|没有可生成的卡片)/.test(w) },
  { label: 'exam.md · 卷头/分值', test: w => /exam\.md/.test(w) && /(卷标题|声明|累计|未解析出任何题目)/.test(w) },
  { label: 'exam.md · 其他', test: w => /exam\.md/.test(w) },
  { label: '方法卡 · 单元锚点', test: w => /^方法库[:：]/.test(w) },
  { label: '术语 · 问题域', test: w => /(问题域|待归类)/.test(w) },
  { label: '方法卡 · 字段缺失', test: w => /方法「/.test(w) },
  { label: '术语 · 引用', test: w => /术语 /.test(w) },
  { label: '其他告警（非契约）', test: () => true },
];

function summarizeContracts(warnings) {
  const rows = CONTRACT_RULES.map(r => ({ label: r.label, items: [] }));
  for (const w of warnings) {
    const i = CONTRACT_RULES.findIndex(r => r.test(w));
    rows[i].items.push(w);
  }
  return rows;
}

const WATCH_MODE = process.argv.includes('--watch');
let building = false;
let queued = false;
let buildFailed = false;

async function buildOnce() {
  if (building) { queued = true; return; }
  building = true;
  try {
    await main();
    buildFailed = false;
  } catch (err) {
    buildFailed = true;
    console.error('❌ 构建失败:', err);
  }
  building = false;
  if (queued) { queued = false; await buildOnce(); }
}

function startWatch() {
  const targets = /(^|[\\/])(.+\.page\.json)$/;
  const pending = new Map();
  watch(ROOT_DIR, { recursive: true }, (event, filename) => {
    const name = typeof filename === 'string' ? filename : String(filename || '');
    // 构建产物里的同名 .page.json 会反过来触发重建，必须排除
    if (/^(dist|node_modules|\.git)[\\/]/.test(name)) return;
    if (!targets.test(name)) return;
    clearTimeout(pending.get(name));
    pending.set(name, setTimeout(() => {
      pending.delete(name);
      console.log(`\n👀 检测到 ${name} 变更，重新构建…`);
      buildOnce();
    }, 250));
  });
  console.log('\n👀 watch 模式：监听书稿 *.page.json，Ctrl+C 退出');
}

buildOnce().then(() => {
  if (WATCH_MODE) startWatch();
  else if (buildFailed) process.exit(1);
});
