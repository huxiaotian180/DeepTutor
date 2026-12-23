#!/usr/bin/env node
/**
 * adapter.mjs — 章节格式书包 → 门户书包适配器
 * change: chapters-to-portal-adapter（design D1–D9 / spec R1–R9）
 *
 * 输入：工作区根目录下的章节格式书包（SKILL.md + chapters/chNN-*.md + glossary/patterns/cheatsheet）
 * 输出：D1 清单生成物，写入源包目录内、与 chapters/ 平级：
 *   <base>.page.json / <base>.md / <base>.methodology.md / <base>.html / <base>.learnkb/
 *
 * 用法：
 *   node adapter.mjs          清理重建：删除生成物后重新生成
 *   node adapter.mjs --check  幂等自检：连跑两轮，生成物除时间戳字段外逐字节一致
 *
 * 依赖：仅 Node 标准库（Node 16+）
 * 铁律（spec R1）：绝不修改章节包既有文件——只删除/写入上面 5 项生成物。
 */

import { promises as fs, existsSync } from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHANGE_DIR = __dirname;
// 向上探测工作区根（含 portal/build.mjs 的目录）——change 归档前后层级不同，硬编码相对深度会失效
const ROOT_DIR = (() => {
  let cur = CHANGE_DIR;
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(cur, 'portal', 'build.mjs'))) return cur;
    cur = path.dirname(cur);
  }
  throw new Error('未找到工作区根（含 portal/build.mjs 的目录）');
})();
const CONFIG_DIR = path.join(CHANGE_DIR, 'config');

// 章节包目录名 = slug = 生成物 base（D1）
// 目录自动发现：工作区根下同时含 SKILL.md 与 chapters/chNN-*.md 的目录即视为章节包。

// 章节 8 段固定结构：markdown 段落标题 → 内部键（D2 / spec R5）
const SECTION_MAP = new Map([
  ['Core Idea', 'coreIdea'],
  ['Frameworks Introduced', 'frameworks'],
  ['Key Concepts', 'keyConcepts'],
  ['Mental Models', 'mentalModels'],
  ['Anti-patterns', 'antiPatterns'],
  ['Worked Example', 'workedExample'],
  ['Key Takeaways', 'keyTakeaways'],
  ['Connects To', 'connectsTo'],
]);

// 配置必填字段（任务 2.3：缺失即报错退出）
const META_REQUIRED = ['title', 'creator', 'sourceType', 'mode', 'pageId', 'learningDepth', 'language', 'initialTheme'];
const HERO_REQUIRED = ['eyebrow', 'title', 'lede', 'thesis'];

// 幂等自检时忽略的时间戳类 JSON 键
const TIMESTAMP_KEYS = /^(generatedAt|builtAt|updatedAt|createdAt|timestamp)$/i;

// ---------- 基础工具 ----------

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function readText(p) {
  return fs.readFile(p, 'utf8');
}

async function readJson(p) {
  return JSON.parse(await readText(p));
}

async function removePath(p) {
  await fs.rm(p, { recursive: true, force: true });
}

function fail(msg) {
  console.error(`[adapter] 错误：${msg}`);
  process.exit(1);
}

function warn(prefix, msg) {
  console.warn(`[adapter] 警告：${prefix}：${msg}`);
}

// ---------- D1 生成物清单与清理 ----------

// 生成物相对源包目录的路径清单（clean 只删这些，其余一概不碰）
function artifactRelPaths(base) {
  return [
    `${base}.page.json`,
    `${base}.md`,
    `${base}.methodology.md`,
    `${base}.html`,
    `${base}.learnkb`,
  ];
}

async function cleanArtifacts(bookDir, base) {
  const removed = [];
  for (const rel of artifactRelPaths(base)) {
    const p = path.join(bookDir, rel);
    if (await exists(p)) {
      await removePath(p);
      removed.push(rel);
    }
  }
  return removed;
}

// ---------- 章节包扫描与解析（任务 1.4） ----------

/**
 * 自动发现章节包：扫描工作区根的一级目录，凡是同时具备
 * SKILL.md 与 chapters/chNN-*.md 的目录即为章节包。
 * 新增/删除书只需增删目录，不再维护目录白名单。
 */
async function discoverBookDirs() {
  // 构建器只重适配有变更的书；ADAPTER_BOOKS 未设置时仍扫描全部
  const only = (process.env.ADAPTER_BOOKS || '').split(',').map(s => s.trim()).filter(Boolean);
  const entries = await fs.readdir(ROOT_DIR, { withFileTypes: true });
  const dirs = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (only.length && !only.includes(e.name)) continue;
    const dir = path.join(ROOT_DIR, e.name);
    if (!(await exists(path.join(dir, 'SKILL.md')))) continue;
    const chaptersDir = path.join(dir, 'chapters');
    if (!(await exists(chaptersDir))) continue;
    const files = (await fs.readdir(chaptersDir)).filter(f => /^ch\d+-.*\.md$/.test(f));
    if (!files.length) continue;
    dirs.push(e.name);
  }
  dirs.sort();
  return dirs;
}

/**
 * 扫描一个章节包：读 SKILL.md、枚举 chapters/ch(\d+)-*.md 按数字升序。
 * unitId 按排序后的顺序分配 u01…（D2：数字序，与章号解耦，rumelt 的 ch00 排最前）。
 */
async function scanBook(dirName) {
  const dir = path.join(ROOT_DIR, dirName);
  if (!(await exists(path.join(dir, 'SKILL.md')))) {
    fail(`章节包 ${dirName} 缺少 SKILL.md`);
  }
  const chaptersDir = path.join(dir, 'chapters');
  if (!(await exists(chaptersDir))) {
    fail(`章节包 ${dirName} 缺少 chapters/ 目录`);
  }
  const files = (await fs.readdir(chaptersDir)).filter(f => /^ch(\d+)-.*\.md$/.test(f));
  files.sort((a, b) => {
    const na = parseInt(a.match(/^ch(\d+)-/)[1], 10);
    const nb = parseInt(b.match(/^ch(\d+)-/)[1], 10);
    return na - nb;
  });
  if (files.length === 0) {
    fail(`章节包 ${dirName} 的 chapters/ 下没有 chNN-*.md 文件`);
  }

  const chapters = files.map((file, idx) => {
    const m = file.match(/^ch(\d+)-/);
    return {
      file,
      chapterNumber: parseInt(m[1], 10),
      unitId: `u${String(idx + 1).padStart(2, '0')}`,
      absPath: path.join(chaptersDir, file),
    };
  });
  return { dir, dirName, base: dirName, slug: dirName, chapters };
}

// 中文数字（讲次用，1–99 足够）
const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
function cnNumber(n) {
  if (n < 10) return CN_DIGITS[n];
  if (n < 20) return '十' + (n % 10 ? CN_DIGITS[n % 10] : '');
  if (n < 100) return CN_DIGITS[Math.floor(n / 10)] + '十' + (n % 10 ? CN_DIGITS[n % 10] : '');
  return String(n);
}

/**
 * 章标题规范化：源包里 `# Chapter 1: xxx` 统一显示为 `# 第一讲：xxx`。
 * 只改标题前缀，其余文字逐字保留；非该形式的标题原样返回。
 */
function normalizeChapterTitle(title) {
  const raw = String(title || '').trim();
  const m = raw.match(/^Chapter\s*(\d+)\s*[：:]\s*(.+)$/i);
  return m ? `第${cnNumber(parseInt(m[1], 10))}讲：${m[2].trim()}` : raw;
}

/**
 * 解析单个章节文件：H1 标题 + 8 个 `##` 段落。
 * 缺段落 → 警告不中断（任务 1.4）；未知段落标题 → 警告。
 */
// 段落标题匹配：精确命中标准名；否则允许标准名后追加子标题（如「Worked Example: 案例名」）
function sectionKeyFor(header) {
  const exact = SECTION_MAP.get(header);
  if (exact) return exact;
  for (const [name, key] of SECTION_MAP) {
    if (header.startsWith(name) && /^[\s:：\-—–]/.test(header.slice(name.length))) return key;
  }
  return null;
}

async function parseChapter(ch) {
  const text = await readText(ch.absPath);
  const lines = text.split('\n');

  const titleMatch = lines.find(l => /^#\s+/.test(l));
  const title = titleMatch ? normalizeChapterTitle(titleMatch.replace(/^#\s+/, '')) : '';

  const sections = {};
  for (const key of SECTION_MAP.values()) sections[key] = '';

  const order = []; // 记录段落出现顺序
  let currentKey = null;
  let buf = [];
  const flush = () => {
    if (currentKey) sections[currentKey] = buf.join('\n').trim();
    buf = [];
  };
  for (const line of lines) {
    const m = line.match(/^##\s+(.+?)\s*$/);
    if (m) {
      flush();
      const header = m[1];
      const key = sectionKeyFor(header);
      if (key) {
        currentKey = key;
        order.push(header);
      } else {
        warn(`${ch.file}`, `未知段落标题「${header}」，该段内容被忽略`);
        currentKey = null;
      }
    } else if (currentKey) {
      buf.push(line);
    }
  }
  flush();

  const warnings = [];
  if (!title) warnings.push('缺少 H1 章标题');
  for (const [header, key] of SECTION_MAP) {
    if (!sections[key]) warnings.push(`缺少段落「${header}」`);
  }

  return { ...ch, title, sections, warnings, raw: text };
}

/**
 * 解析书级 glossary.md：`- **术语** — 定义（ChN、ChM）`
 * 术语池（cloze 挖空）与章节归入均以此为准（spec R5）。
 * 兼容：列表前缀可有可无、括号全/半角、`Ch 4` 章号带空格、定义末尾带句号、
 * 术语后带拼音括号并改用冒号分隔（`**术语**（pīn yīn）: 定义`）、
 * 以及缺少 `（Ch N · 域）` 标注（此时章节留空，交由上层兜底，不丢术语）。
 */
function parseGlossary(text) {
  const entries = [];
  const warnings = [];
  const re = /^(?:[-*]\s*)?\*\*(.+?)\*\*(?:\s*[（(][^）)]*[）)])?\s*(?:[—–-]|：|:)\s*(.+)$/;
  for (const line of text.split('\n')) {
    const m = line.match(re);
    if (!m) continue;
    let definition = m[2].trim();
    // 行尾的 `（Ch N · 域）` 是元数据，不进入释义；缺标注时章节为空数组
    const ann = /[（(]\s*(Ch\s*\d+(?:\s*[,，、]\s*Ch\s*\d+)*)(?:\s*[·•]\s*([^）)]+?))?\s*[）)]\s*[。.]?\s*$/.exec(definition);
    let chs = [];
    let domains = [];
    if (ann) {
      definition = definition.slice(0, ann.index).trim().replace(/[。.]$/, '');
      chs = [...ann[1].matchAll(/Ch\s*(\d+)/g)].map(x => parseInt(x[1], 10));
      domains = ann[2] ? ann[2].split(/[、,，/|]/).map(s => s.trim()).filter(Boolean) : [];
    }
    if (!m[1].trim() || !definition) continue;
    entries.push({ term: m[1].trim(), definition, chapters: chs, domains });
  }
  return { entries, warnings };
}

/**
 * 解析 patterns.md：`## 方法名` / **When to use** / **How** / **Trade-offs**（D3）。
 * 兼容 `### 方法名`、中文标签（何时用 / 怎么做 / 代价）、方法名前序号，
 * 以及「## 一、分组名」这类分组标题（无标签时跳过，不当作方法）。
 */
const PATTERN_GROUP_RE = /^[一二三四五六七八九十百]+[、.．]\s*/;

function parsePatterns(text) {
  const methods = [];
  const warnings = [];
  const blocks = text.split(/^#{2,3}\s+/m).slice(1);
  for (const block of blocks) {
    const nl = block.indexOf('\n');
    const rawName = (nl === -1 ? block : block.slice(0, nl)).trim();
    const body = nl === -1 ? '' : block.slice(nl + 1);
    const grab = (...labels) => {
      for (const label of labels) {
        const re = new RegExp(`\\*\\*${label}\\*\\*\\s*[:：]\\s*(.+)`, 'm');
        const m = body.match(re);
        if (m) return m[1].trim();
      }
      return '';
    };
    const when = grab('When to use', '何时用');
    const domain = grab('问题域', 'Domain');
    const how = grab('How', '怎么做');
    const tradeoffs = grab('Trade-offs', '代价');
    if (PATTERN_GROUP_RE.test(rawName)) continue;
    const name = rawName.replace(/^\d+[.、]\s+/, '').trim();
    if (!when) warnings.push(`方法「${name}」缺少 When to use`);
    if (!how) warnings.push(`方法「${name}」缺少 How`);
    if (!tradeoffs) warnings.push(`方法「${name}」缺少 Trade-offs`);
    methods.push({ name, when, how, tradeoffs, domain });
  }
  return { methods, warnings };
}

// ---------- 配置自动生成（缺省兜底，人工可覆盖） ----------

function summarySentence(text, max = 160) {
  const t = String(text || '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return '';
  const m = t.match(/^.*?[。！？!?]/);
  const s = (m ? m[0] : t).trim();
  return s.length > max ? `${s.slice(0, max).replace(/[，、；：,;:]\s*$/, '')}…` : s;
}

// 「书转 skill」的模板污染：作者没取到时落成字符串 undefined，英文 description
// 被整段塞进中文字段并硬截断（尾部 …、残留 \"）。命中即视为不可展示，宁可留空。
function isPollutedText(value) {
  const t = String(value ?? '').trim();
  if (!t) return true;
  if (t === 'undefined' || t === 'null') return true;
  if (t.includes('\\"') || t.endsWith('…') || /^Knowledge base from/i.test(t)) return true;
  const cjk = (t.match(/[\u4e00-\u9fa5]/g) || []).length;
  return t.length > 40 && cjk / t.length < 0.15;
}

function cleanText(value) {
  const t = String(value ?? '').trim();
  return isPollutedText(t) ? '' : t;
}

// 作者写法各家不一：**Author** / **作者** / **来源**；都取不到时留空，不写 undefined
function extractAuthor(skillMd) {
  return [
    /\*\*Author\*\*\s*[：:]\s*([^|\n]+)/i,
    /\*\*作者\*\*\s*[：:]\s*([^|\n]+)/,
    /\*\*来源\*\*\s*[：:]\s*([^|\n]+)/,
  ]
    .map((re) => stripInlineMd((String(skillMd).match(re) || [])[1]))
    .find((v) => v && !isPollutedText(v)) || '';
}

/**
 * 没有手写配置时，按 SKILL.md / chapters / patterns 生成一份可用的默认配置。
 * 只做机械摘要，不臆造业务判断；人工精修后删除 `_auto` 即可，
 * 已存在的配置文件永远不会被覆盖。
 */
function generateDefaultConfig(slug, book) {
  const skill = book.model.skillMd || '';
  const fm = skill.match(/^---\s*\n([\s\S]*?)\n---\s*\n/);
  const desc = stripInlineMd(
    (fm ? (fm[1].match(/^description:\s*(.+)$/m) || [])[1] || '' : '').replace(/^["']|["']$/g, '')
  );
  const h1 = (skill.match(/^#\s+(.+)$/m) || [])[1];
  const title = stripInlineMd(h1) || slug;
  const creator = extractAuthor(skill);
  // 只有中文描述才配进 lede / methodology；英文 description 不再截断写入
  const descZh = cleanText(desc);

  // 首页 thesis：优先取「核心框架与思维模型」第一个小节标题 + 首句
  let thesis = '';
  const core = skill.split(/^##\s+核心框架与思维模型\s*$/m)[1] || '';
  if (core) {
    const h3 = core.match(/^###\s+(.+)$/m);
    if (h3) {
      const after = core.slice(core.indexOf(h3[0]) + h3[0].length);
      const para = after.split(/\n\s*\n/).map((x) => x.trim()).find((x) => x && !x.startsWith('#'));
      thesis = stripInlineMd(h3[1]) + (para ? `：${summarySentence(para, 120)}` : '');
    }
  }
  if (!thesis) thesis = summarySentence(descZh, 140) || `围绕《${title}》的核心框架与可执行方法。`;

  // 方法 → 章：取正文中第一次出现方法名的章；找不到则由 D3 兜底挂首章
  const methodChapters = {};
  for (const m of book.model.patterns) {
    const hit = book.model.chapters.find((c) => (c.raw || '').includes(m.name));
    if (hit) methodChapters[m.name] = hit.chapterNumber;
  }

  return {
    _auto: true,
    _note: '由构建自动生成（机械摘要）。确认后删除 _auto/_note，并按需精修 hero 与 methodology。',
    meta: {
      title,
      creator,
      sourceType: 'book',
      mode: 'overview',
      pageId: `${slug}-v1`,
      learningDepth: 'systematic',
      language: 'zh-CN',
      initialTheme: 'warm-paper',
    },
    hero: {
      eyebrow: `知识库 · ${book.model.chapters.length} 章 · 系统梳理`,
      title,
      lede: descZh
        ? (descZh.length > 200 ? `${descZh.slice(0, 200)}…` : descZh)
        : `本书共 ${book.model.chapters.length} 章，系统梳理核心框架、方法与边界。`,
      thesis,
    },
    methodChapters,
    methodology: {
      problem: descZh ? summarySentence(descZh, 160) : '',
      outcome: thesis,
    },
  };
}

// ---------- 配置加载与校验（任务 2.3） ----------

async function loadConfig(slug, book) {
  const p = path.join(CONFIG_DIR, `${slug}.json`);
  let config;
  if (!(await exists(p))) {
    await fs.mkdir(CONFIG_DIR, { recursive: true });
    const generated = generateDefaultConfig(slug, book);
    await fs.writeFile(p, `${JSON.stringify(generated, null, 2)}\n`, 'utf8');
    console.log(`[adapter] 未找到配置，已自动生成：${path.relative(ROOT_DIR, p)}（机械摘要，删 _auto 后可精修）`);
  }
  try {
    config = await readJson(p);
  } catch (e) {
    fail(`配置 ${p} 不是合法 JSON：${e.message}`);
  }

  const errors = [];
  for (const f of META_REQUIRED) {
    if (!config.meta?.[f]) errors.push(`meta.${f} 缺失`);
  }
  for (const f of HERO_REQUIRED) {
    if (!config.hero?.[f]) errors.push(`hero.${f} 缺失`);
  }
  if (errors.length) fail(`配置 ${slug}.json：${errors.join('；')}`);

  // methodChapters：章号必须存在于本书；方法名必须存在于 patterns.md（防配置手误）
  const chapterNumbers = new Set(book.chapters.map(c => c.chapterNumber));
  const methodNames = new Set(book.model.patterns.map(m => m.name));
  const mc = config.methodChapters || {};
  for (const [method, ch] of Object.entries(mc)) {
    if (!methodNames.has(method)) errors.push(`methodChapters 方法「${method}」在 patterns.md 中不存在`);
    if (!chapterNumbers.has(ch)) errors.push(`methodChapters「${method}」引用的章号 ch${String(ch).padStart(2, '0')} 不存在`);
  }
  if (errors.length) fail(`配置 ${slug}.json：${errors.join('；')}`);

  // 无映射的方法：D3 规定挂首章 + warn（校验阶段仅提示）
  for (const m of book.model.patterns) {
    if (!(m.name in mc)) {
      warn(slug, `方法「${m.name}」未配置 methodChapters，将挂首章（D3）`);
    }
  }
  // 已存在的配置不覆盖（守住人工精修），但可判定为污染的展示字段在内存里置空：
  // 产物 page.json 不再带 undefined / 英文模板，源配置保持原样，日志逐字段留痕。
  const fixes = [];
  const clearIfPolluted = (obj, key, label) => {
    const value = obj?.[key];
    if (typeof value !== 'string' || !value.trim()) return;
    if (!isPollutedText(value)) return;
    fixes.push(`${label}「${value.slice(0, 32)}」→ 空`);
    obj[key] = '';
  };
  // 作者优先从 SKILL.md 重新取：字段脏但源信息还在时，补回真名而不是留空
  if (!config.meta.creator || isPollutedText(config.meta.creator)) {
    const author = extractAuthor(book.model.skillMd);
    fixes.push(`meta.creator「${String(config.meta.creator || '').slice(0, 32)}」→ ${author || '空'}`);
    config.meta.creator = author;
  }
  clearIfPolluted(config.hero, 'lede', 'hero.lede');
  clearIfPolluted(config.hero, 'thesis', 'hero.thesis');
  clearIfPolluted(config.methodology, 'problem', 'methodology.problem');
  clearIfPolluted(config.methodology, 'outcome', 'methodology.outcome');
  if (fixes.length) {
    console.log(`[adapter] 配置 ${slug} 含污染字段，产物中已置空（源配置未改动）：${fixes.join('；')}`);
  }
  return config;
}

// ---------- 书模型组装（为任务 3–5 预留） ----------

async function buildBookModel(book) {
  const parsedChapters = [];
  for (const ch of book.chapters) {
    const parsed = await parseChapter(ch);
    for (const w of parsed.warnings) warn(`${book.slug}/${ch.file}`, w);
    parsedChapters.push(parsed);
  }

  const glossaryText = await readText(path.join(book.dir, 'glossary.md'));
  const glossary = parseGlossary(glossaryText);
  for (const w of glossary.warnings) warn(`${book.slug}/glossary.md`, w);

  const patternsText = await readText(path.join(book.dir, 'patterns.md'));
  const patterns = parsePatterns(patternsText);
  for (const w of patterns.warnings) warn(`${book.slug}/patterns.md`, w);

  const skillMd = await readText(path.join(book.dir, 'SKILL.md'));

  return {
    ...book,
    chapters: parsedChapters,
    glossary: glossary.entries,
    patterns: patterns.methods,
    skillMd,
  };
}

// ---------- 条目级解析（任务 3） ----------

// 去行内 markdown 记号（**加粗**），文字逐字保留
function stripInlineMd(s) {
  return String(s).replace(/\*\*/g, '').trim();
}

// 去条目前缀：`- ` / `* ` / `1. `
function stripItemPrefix(s) {
  return String(s).replace(/^([-*]|\d+[.])\s+/, '').trim();
}

/**
 * 把段落切成顶层条目：`- ` 或 `N. ` 开头的行开新条目，其余行归属当前条目。
 * 每条返回行数组（已去前缀）。适用于 Key Concepts / Mental Models /
 * Anti-patterns / Key Takeaways / Connects To。
 */
function splitTopLevelItems(sectionText) {
  const items = [];
  let cur = null;
  for (const line of String(sectionText || '').split('\n')) {
    if (!line.trim()) continue;
    if (/^[-*] /.test(line) || /^\d+[.]\s/.test(line)) {
      if (cur) items.push(cur);
      cur = [stripItemPrefix(line)];
    } else if (cur) {
      cur.push(line.trim());
    }
  }
  if (cur) items.push(cur);
  return items;
}

/**
 * 解析 Frameworks Introduced：顶层 `- **名字**：同行描述`，嵌进行为补充。
 * 返回 [{ name, oneLine }]——oneLine 逐字：同行描述，否则第一个嵌内容行。
 */
function parseFrameworkItems(sectionText) {
  const blocks = [];
  let cur = null;
  for (const line of String(sectionText || '').split('\n')) {
    if (!line.trim()) continue;
    if (/^[-*] /.test(line)) {
      if (cur) blocks.push(cur);
      cur = { head: stripItemPrefix(line), sub: [] };
    } else if (cur) {
      cur.sub.push(line.trim());
    }
  }
  if (cur) blocks.push(cur);

  return blocks.map(({ head, sub }) => {
    const m = head.match(/^\*\*(.+?)\*\*(?:[：:]\s*(.*))?$/);
    const name = m ? m[1].trim() : stripInlineMd(head);
    let oneLine = m && m[2] ? m[2].trim() : '';
    if (!oneLine && sub.length) {
      oneLine = stripInlineMd(stripItemPrefix(sub[0]));
    }
    return { name, oneLine };
  });
}

/**
 * 解析 Worked Example：顶格 `**标题**：` 行开新块，后续行（含嵌套 bullet）归属当前块。
 * 每块压成一条字符串（行间以空格连接，逐字）。
 */
function parseWorkedExampleItems(sectionText) {
  const blocks = [];
  let cur = null;
  for (const line of String(sectionText || '').split('\n')) {
    if (!line.trim()) continue;
    if (/^\*\*.+\*\*/.test(line)) {
      if (cur) blocks.push(cur);
      cur = [line.trim()];
    } else {
      if (!cur) cur = [];
      cur.push(line.trim());
    }
  }
  if (cur && cur.length) blocks.push(cur);
  return blocks.map(b => b.map(l => stripInlineMd(stripItemPrefix(l))).join(' '));
}

// 出处：`《书名》第 N 章`（spec R5；引言章用「引言」）
function chapterSource(bookTitle, chapterNumber) {
  return chapterNumber === 0
    ? `《${bookTitle}》引言`
    : `《${bookTitle}》第 ${chapterNumber} 章`;
}

// How 首句（D3 oneLine 来源）：切到第一个分号/句号
function firstSentenceOf(text) {
  const s = String(text || '').trim();
  if (!s) return '';
  const m = s.match(/^([^；;。]+)/);
  return (m ? m[1] : s).trim();
}

// 方法 → 挂载章节（D3）：无映射挂首章（loadConfig 已 warn）。unit-records 与 page.json 共用
function collectMethodsByChapter(book, config) {
  const mc = config.methodChapters || {};
  const first = book.model.chapters[0].chapterNumber;
  const map = new Map();
  book.model.patterns.forEach((m, i) => {
    const ch = mc[m.name] ?? first;
    if (!map.has(ch)) map.set(ch, []);
    map.get(ch).push({ ...m, seq: i + 1 });
  });
  return map;
}

/**
 * 该章的顶层 frameworks 条目：章节框架（无 when）+ patterns 方法（带 when，D3）。
 * id 规则固定（fw-<unitId>-<n> / fw-<unitId>-p<k>），unit-records 与 page.json 共用。
 */
function buildFrameworks(config, ch, methodsByChapter) {
  const src = chapterSource(config.meta.title, ch.chapterNumber);
  const fwItems = parseFrameworkItems(ch.sections.frameworks);
  const frameworks = fwItems.map((f, n) => ({
    id: `fw-${ch.unitId}-${n + 1}`,
    name: f.name,
    oneLine: f.oneLine,
    firstUnitId: ch.unitId,
    source: src,
  }));
  for (const m of methodsByChapter.get(ch.chapterNumber) || []) {
    frameworks.push({
      id: `fw-${ch.unitId}-p${m.seq}`,
      name: m.name,
      oneLine: firstSentenceOf(m.how),
      when: m.when,
      firstUnitId: ch.unitId,
      source: `《${config.meta.title}》· patterns.md`,
    });
  }
  return { fwItems, frameworks };
}

/**
 * 任务 3：生成 .learnkb/unit-records/uNN.json（spec R5/R6）。
 * 章节 8 段 → unit-record 的映射见 design/spec；patterns 方法经 D3 接线为带
 * when 的顶层 frameworks 条目（apply 卡来源）。
 */
async function writeUnitRecords(book, config) {
  const outDir = path.join(book.dir, `${book.base}.learnkb`, 'unit-records');
  await fs.mkdir(outDir, { recursive: true });

  const bookTitle = config.meta.title;
  const methodsByChapter = collectMethodsByChapter(book, config);

  let totalClaims = 0;
  for (const ch of book.model.chapters) {
    const sec = ch.sections;
    const src = chapterSource(bookTitle, ch.chapterNumber);

    const keyConcepts = splitTopLevelItems(sec.keyConcepts).map(b => b.map(stripInlineMd).join(' '));
    const mentalModels = splitTopLevelItems(sec.mentalModels).map(b => b.map(stripInlineMd).join(' '));
    const antiPatterns = splitTopLevelItems(sec.antiPatterns).map(b => b.map(stripInlineMd).join(' '));
    const workedExamples = parseWorkedExampleItems(sec.workedExample);
    const connections = splitTopLevelItems(sec.connectsTo).map(b => b.map(stripInlineMd).join(' '));
    const takeaways = splitTopLevelItems(sec.keyTakeaways).map(b => b.map(stripInlineMd).join(' '));

    const { fwItems, frameworks } = buildFrameworks(config, ch, methodsByChapter);

    // claims：Key Concepts→definition / Key Takeaways→conclusion / Anti-patterns→limitation
    const claims = [];
    const addClaim = (kind, text) => {
      if (!text) return;
      claims.push({ id: `c-${ch.unitId}-${claims.length + 1}`, kind, text, source: src });
    };
    for (const t of keyConcepts) addClaim('definition', t);
    for (const t of takeaways) addClaim('conclusion', t);
    for (const t of antiPatterns) addClaim('limitation', t);
    totalClaims += claims.length;

    // glossary：书级术语表按 Ch 标注归入本章
    const glossary = book.model.glossary
      .filter(g => g.chapters.includes(ch.chapterNumber))
      .map((g, i) => ({
        id: `gl-${ch.unitId}-${i + 1}`,
        term: g.term,
        category: '领域术语',
        definition: g.definition,
        context: '',
        related: [],
        units: [ch.unitId],
        firstUnitId: ch.unitId,
        source: `《${bookTitle}》· glossary.md`,
      }));

    const record = {
      schemaVersion: 'learn-from-materials/unit-record-v2',
      unit: {
        id: ch.unitId,
        label: `单元 ${parseInt(ch.unitId.slice(1), 10)}`,
        title: ch.title,
        source: src,
        core: { id: `${ch.unitId}-core`, text: stripInlineMd(sec.coreIdea) },
        frameworks: fwItems.map((f, n) => ({ id: `fw-${ch.unitId}-${n + 1}`, text: f.name })),
        takeaways: takeaways.map((t, n) => ({ id: `${ch.unitId}-tk${n + 1}`, text: t })),
      },
      claims,
      sections: {
        mentalModels,
        antiPatterns,
        workedExamples,
        connections,
      },
      frameworks,
      glossary,
    };

    await fs.writeFile(
      path.join(outDir, `${ch.unitId}.json`),
      JSON.stringify(record, null, 2) + '\n',
      'utf8',
    );
  }
  return { units: book.model.chapters.length, claims: totalClaims };
}

// ---------- 任务 4：page.json 生成（spec R2/R4/R7） ----------

// How 切分方法卡步骤：有 ①②③… 标记按标记切，否则按 → 切，再否则整段单步
function splitSteps(how) {
  const s = String(how || '').trim();
  if (!s) return [];
  const parts = /[①②③④⑤⑥⑦⑧]/.test(s)
    ? s.split(/[①②③④⑤⑥⑦⑧]/)
    : (s.includes('→') ? s.split('→') : [s]);
  return parts.map(x => x.trim()).filter(Boolean).map(t => ({ action: t }));
}

// D7：反模式 ↔ 同章 Key Takeaways 按共享本书术语数配对（并列取先出现，确定性）
function pickTakeaway(whenText, takeaways, terms) {
  let best = '', bestN = -1;
  for (const tk of takeaways) {
    const n = terms.filter(t => whenText.includes(t) && tk.includes(t)).length;
    if (n > bestN) { bestN = n; best = tk; }
  }
  return best;
}

// 解析 Connects To 条目指向的章号：`ChN` 标注，或条目以「引言」开头（rumelt 的 ch00）
function connectTarget(c) {
  if (c.startsWith('引言：') || c.startsWith('引言:')) return 0;
  const m = c.match(/Ch\s*(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}

async function writePageJson(book, config) {
  const bookTitle = config.meta.title;
  const methodsByChapter = collectMethodsByChapter(book, config);
  const unitIdByChapter = new Map(book.model.chapters.map(c => [c.chapterNumber, c.unitId]));
  const terms = book.model.glossary.map(g => g.term);

  // 每章基础条目（与方法论节点共用的解析结果）
  const chapterItems = book.model.chapters.map(ch => {
    const takeaways = splitTopLevelItems(ch.sections.keyTakeaways).map(b => b.map(stripInlineMd).join(' '));
    return {
      ch,
      takeaways,
      antiPatternItems: parseFrameworkItems(ch.sections.antiPatterns),
      connects: splitTopLevelItems(ch.sections.connectsTo).map(b => b.map(stripInlineMd).join(' ')),
      coreText: stripInlineMd(ch.sections.coreIdea),
      ...buildFrameworks(config, ch, methodsByChapter),
    };
  });

  // 4.1 contentUnits + 4.3 frameworks
  const contentUnits = chapterItems.map(({ ch, takeaways, coreText, fwItems }) => ({
    id: ch.unitId,
    label: `单元 ${parseInt(ch.unitId.slice(1), 10)}`,
    title: ch.title,
    source: chapterSource(bookTitle, ch.chapterNumber),
    core: coreText,
    frameworks: fwItems.map(f => f.name),
    takeaways,
  }));
  const frameworks = chapterItems.flatMap(ci => ci.frameworks);

  // 4.2 glossary：全书术语，units/firstUnitId 按 Ch 标注
  const glossary = book.model.glossary.map((g, i) => {
    const units = g.chapters.map(cn => unitIdByChapter.get(cn)).filter(Boolean);
    // 只有写了 Ch 标注却对不上章才告警；整条术语表没写标注时按「未归讲」处理
    if (g.chapters.length && units.length === 0) warn(book.slug, `术语「${g.term}」的章节标注（Ch${g.chapters.join('/')}）在本书中不存在`);
    return {
      id: `gl${String(i + 1).padStart(2, '0')}`,
      term: g.term,
      category: '领域术语',
      definition: g.definition,
      context: '',
      related: [],
      units,
      firstUnitId: units[0] || '',
      domains: g.domains || [],
      source: `《${bookTitle}》· glossary.md`,
    };
  });

  // 4.4 decisionRules（D7）：每条 Anti-pattern → 一条规则
  const decisionRules = [];
  for (const ci of chapterItems) {
    ci.antiPatternItems.forEach((ap, n) => {
      decisionRules.push({
        id: `r-${ci.ch.unitId}-${n + 1}`,
        when: ap.oneLine,
        do: pickTakeaway(ap.oneLine, ci.takeaways, terms),
        because: ap.name,
        source: chapterSource(bookTitle, ci.ch.chapterNumber),
      });
    });
  }

  // 4.5 relationships（D6）：每条 Connects To → 一条关系
  const relationships = [];
  const firstFwByChapter = new Map(chapterItems.map(ci => [ci.ch.chapterNumber, ci.frameworks[0]?.id]));
  for (const ci of chapterItems) {
    ci.connects.forEach((c, n) => {
      const target = connectTarget(c);
      if (target === null) { warn(`${book.slug}/${ci.ch.file}`, `Connects To 条目无 ChN 标注，跳过：${c.slice(0, 30)}`); return; }
      const from = firstFwByChapter.get(ci.ch.chapterNumber);
      const to = firstFwByChapter.get(target);
      if (!from) { warn(`${book.slug}/${ci.ch.file}`, `本章无框架，Connects To 跳过：${c.slice(0, 30)}`); return; }
      if (!to) { warn(`${book.slug}/${ci.ch.file}`, `目标章 ch${String(target).padStart(2, '0')} 无框架，Connects To 跳过：${c.slice(0, 30)}`); return; }
      relationships.push({
        id: `rel-${ci.ch.unitId}-${n + 1}`,
        from,
        to,
        type: 'relates',
        explanation: c,
        evidence: 'material',
        source: chapterSource(bookTitle, ci.ch.chapterNumber),
      });
    });
  }

  // 4.6 methodLibrary：patterns.md 逐字映射
  const methodLibrary = {
    schemaVersion: 'learn-from-materials/methods-v1',
    libraryId: `${book.slug}-methods`,
    title: `${bookTitle} · 方法卡`,
    language: 'zh-CN',
    status: 'ready',
    note: '',
    methods: book.model.patterns.map((m, i) => ({
      id: `m${String(i + 1).padStart(2, '0')}`,
      name: m.name,
      // 章节映射存在时直接声明锚点，供方法卡「去读这一讲」使用
      unit: unitIdByChapter.get((config.methodChapters || {})[m.name]) || '',
      family: '',
      domain: m.domain || '',
      summary: firstSentenceOf(m.how),
      when: m.when,
      steps: splitSteps(m.how),
      limits: m.tradeoffs ? [m.tradeoffs] : [],
      source: `《${bookTitle}》· patterns.md`,
    })),
  };

  // 4.7 methodology：阶段级 Connects To DAG 自动推导（通用大逻辑，零手写图配置）
  // 三步全部从章节 Connects To 数据推导，任何章节包通用：
  //   ① 阶段划分：相邻章之间「跨切割的引用数」越少，越可能是阶段边界；
  //     取最弱的 k-1 个切割点把全书切成 k 个连续阶段（k ≈ 每 3 章一段，限 4~6）。
  //   ② 大阶段（≥5 章）在最弱的内部切割点一分为二，成为两条平行子线；
  //     子线之间的直接边不再画（属阶段内部细节），分叉与汇合由跨阶段边自然涌现。
  //   ③ 边 = 章级 Connects To 聚合到阶段对：相邻阶段 → main（接着做）、
  //     回指前阶段 → supports（前支持后）、前跳 → causes（促成后续）；同一对去重取第一条。
  // 节点标题取阶段内被引用最多的「枢纽章」标题（去掉「第N章：」前缀）。
  const stageIdxOfChapter = new Map(chapterItems.map((ci, i) => [ci.ch.chapterNumber, i]));
  const N = chapterItems.length;
  const cutStrength = Array.from({ length: N - 1 }, () => 0);
  chapterItems.forEach((ci, i) => {
    for (const c of ci.connects) {
      const t = connectTarget(c);
      if (t == null || t === ci.ch.chapterNumber) continue;
      const j = stageIdxOfChapter.get(t);
      if (j == null) continue;
      const lo = Math.min(i, j), hi = Math.max(i, j);
      for (let p = lo; p < hi; p++) cutStrength[p]++;
    }
  });
  // ① 最弱切割选阶段边界（候选切割保证首尾阶段 ≥2 章，切割点间隔 ≥2 保证中间阶段 ≥2 章）
  const k = Math.min(6, Math.max(4, Math.round(N / 3)));
  const cutCands = cutStrength
    .map((v, p) => ({ p, v }))
    .filter(x => x.p >= 1 && x.p <= N - 3);
  cutCands.sort((a, b) => a.v - b.v || b.p - a.p);
  const cuts = [];
  for (const cd of cutCands) {
    if (cuts.length >= k - 1) break;
    if (cuts.every(x => Math.abs(x - cd.p) >= 2)) cuts.push(cd.p);
  }
  cuts.sort((a, b) => a - b);
  // ② 组阶段 + 大阶段二分（两半各 ≥2 章）；origStageOfIdx 判断两章是否同属 ① 的原阶段
  //    切割点 p 表示边界在 idx p 与 p+1 之间，故 bounds 用 p+1
  const bounds = [0, ...cuts.map(p => p + 1), N];
  const rawStages = [];
  for (let s = 0; s < bounds.length - 1; s++) {
    const lo = bounds[s], hi = bounds[s + 1] - 1;
    if (hi - lo + 1 >= 5) {
      let best = -1;
      for (let p = lo + 1; p <= hi - 2; p++) {
        if (best === -1 || cutStrength[p] < cutStrength[best]) best = p;
      }
      rawStages.push({ lo, hi: best }, { lo: best + 1, hi });
    } else {
      rawStages.push({ lo, hi });
    }
  }
  const origStageOfIdx = (i) => {
    for (let s = 0; s < bounds.length - 1; s++) if (i >= bounds[s] && i < bounds[s + 1]) return s;
    return -1;
  };
  const stageOfIdx = (i) => {
    for (let s = 0; s < rawStages.length; s++) if (i >= rawStages[s].lo && i <= rawStages[s].hi) return s;
    return -1;
  };
  // 枢纽章：阶段内互相引用度最高者（并列取先出现）
  rawStages.forEach(st => {
    const deg = new Map();
    chapterItems.forEach((ci, i) => {
      if (i < st.lo || i > st.hi) return;
      for (const c of ci.connects) {
        const t = connectTarget(c);
        if (t == null) continue;
        const j = stageIdxOfChapter.get(t);
        if (j == null || j < st.lo || j > st.hi) continue;
        deg.set(i, (deg.get(i) || 0) + 1);
        deg.set(j, (deg.get(j) || 0) + 1);
      }
    });
    let hub = st.lo, best = -1;
    for (let i = st.lo; i <= st.hi; i++) {
      const d = deg.get(i) || 0;
      if (d > best) { best = d; hub = i; }
    }
    st.hub = hub;
  });
  const topicPhrase = (t) => String(t).replace(/^第[^：:]*[：:]\s*/, '').replace(/^Chapter\s*\d+\s*[：:]\s*/i, '').replace(/^引言[：:]\s*/, '').trim();
  const methodologyNodes = rawStages.map((st, i) => {
    const items = chapterItems.slice(st.lo, st.hi + 1);
    const first = items[0], last = items[items.length - 1], hub = items[st.hub - st.lo];
    const unitIds = items.map(ci => ci.ch.unitId);
    const methodIds = items.flatMap(ci => ci.fwItems.map((f, n) => `fw-${ci.ch.unitId}-${n + 1}`));
    const span = items.length === 1 ? String(first.ch.chapterNumber)
      : [...new Set(items.map(ci => ci.ch.chapterNumber))].join('、');
    const summaryRaw = firstSentenceOf(hub.coreText);
    const summary = summaryRaw.length > 48 ? summaryRaw.slice(0, 48) + '…' : summaryRaw;
    return {
      id: `m${i + 1}`,
      title: topicPhrase(hub.ch.title),
      summary,
      input: firstSentenceOf(first.coreText),
      action: last.coreText,
      output: last.takeaways[0] || '',
      check: '',
      role: items.some(ci => ci.fwItems.length) ? 'action' : 'concept',
      unitIds,
      methodIds,
      sources: [chapterSource(bookTitle, span)],
    };
  });
  const methodologyEdges = (() => {
    const edges = [];
    const seen = new Set();
    const add = (from, to, kind, text, chNo) => {
      if (from === to || seen.has(`${from}->${to}`)) return;
      seen.add(`${from}->${to}`);
      edges.push({
        id: `e${edges.length + 1}`,
        from,
        to,
        kind,
        condition: text || '',
        handoff: text || '',
        evidence: 'material',
        source: chapterSource(bookTitle, chNo),
      });
    };
    chapterItems.forEach((ci, i) => {
      for (const c of ci.connects) {
        const t = connectTarget(c);
        if (t == null || t === ci.ch.chapterNumber) continue;
        const j = stageIdxOfChapter.get(t);
        if (j == null) continue;
        // 同属 ① 的原阶段（含二分出的两半）间的边不进宏观图
        if (origStageOfIdx(i) === origStageOfIdx(j)) continue;
        const A = stageOfIdx(i), B = stageOfIdx(j);
        if (A === B || A < 0 || B < 0) continue;
        if (B === A + 1) add(`m${A + 1}`, `m${B + 1}`, 'main', c, ci.ch.chapterNumber);
        else if (B < A) add(`m${B + 1}`, `m${A + 1}`, 'supports', c, ci.ch.chapterNumber);
        else add(`m${A + 1}`, `m${B + 1}`, 'causes', c, ci.ch.chapterNumber);
      }
    });
    return edges;
  })();
  // 主线 = 阶段顺序（供渲染器 mainPath 排序）
  const mainPath = methodologyNodes.map(n => n.id);
  const methodology = {
    schemaVersion: 'learn-from-materials/methodology-v1',
    id: `${book.slug}-methodology`,
    version: '1.0',
    title: `${bookTitle} · 章节主线`,
    language: 'zh-CN',
    status: 'ready',
    structure: 'process',
    evidence: 'material',
    problem: config.methodology?.problem || '',
    outcome: config.methodology?.outcome || '',
    note: '',
    entryNodes: ['m1'],
    mainPath,
    nodes: methodologyNodes,
    edges: methodologyEdges,
  };

  // 4.8 组装输出（字段结构与旧包参照一致）
  const pageJson = {
    schemaVersion: '4.3',
    meta: { ...config.meta, knowledgeBase: `${book.base}.learnkb/INDEX.md` },
    hero: config.hero,
    contentUnits,
    frameworks,
    glossary,
    decisionRules,
    relationships,
    methodLibrary,
    methodology,
  };
  await fs.writeFile(
    path.join(book.dir, `${book.base}.page.json`),
    JSON.stringify(pageJson, null, 2) + '\n',
    'utf8',
  );
  return pageJson;
}

// ---------- 任务 5：其余生成物 ----------

// SKILL.md 去 YAML frontmatter 后逐字（任务 5.5）
function stripFrontmatter(text) {
  if (text.startsWith('---')) {
    const end = text.indexOf('\n---', 3);
    if (end !== -1) return text.slice(end + 4);
  }
  return text;
}

// methodology.json → Markdown 化（任务 5.4）：标题 + 逐字字段
function renderMethodologyMd(methodology) {
  const L = [`# ${methodology.title}`, ''];
  if (methodology.problem) L.push(`问题：${methodology.problem}`, '');
  if (methodology.outcome) L.push(`目标：${methodology.outcome}`, '');
  const byId = new Map(methodology.nodes.map(n => [n.id, n]));
  methodology.nodes.forEach((n) => {
    L.push(`## ${n.title}`, '');
    L.push(`输入：${n.input}`, '');
    L.push(`行动 / 关系含义：${n.action}`, '');
    L.push(`产出：${n.output}`, '');
    L.push(`检查：${n.check || '—'}`, '');
    L.push(`出处：${(n.sources || [])[0] || ''}`, '');
    const edge = (methodology.edges || []).find(e => e.from === n.id && e.kind === 'main');
    if (edge) {
      const next = byId.get(edge.to);
      L.push(`**→ 下一节：${next ? next.title : edge.to}**${edge.condition ? `（${edge.condition}）` : ''}`, '');
    }
  });
  return L.join('\n') + '\n';
}

// 重定向 stub（任务 5.6 / D8）：meta refresh + <a> 兜底
function renderRedirectHtml(slug, title) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta http-equiv="refresh" content="0; url=/book/${slug}/read/">
  <title>${title}</title>
</head>
<body>
  <p>正在打开完整阅读版…</p>
  <p>如未自动跳转，请<a href="/book/${slug}/read/">点击这里</a>。</p>
</body>
</html>
`;
}

async function writeRemainingArtifacts(book, config, pageJson) {
  const learnkb = path.join(book.dir, `${book.base}.learnkb`);

  // 5.1 units/uNN.md：章节 md 逐字复制，仅把 H1 章头规范为「第 N 讲」
  const unitsDir = path.join(learnkb, 'units');
  await fs.mkdir(unitsDir, { recursive: true });
  for (const ch of book.model.chapters) {
    const raw = await readText(ch.absPath);
    const out = raw.replace(/^#\s+(.+)$/m, (line, t) => `# ${normalizeChapterTitle(t)}`);
    await fs.writeFile(path.join(unitsDir, `${ch.unitId}.md`), out, 'utf8');
  }
  // 5.1 白名单文件原样复制
  for (const f of ['glossary.md', 'patterns.md', 'cheatsheet.md']) {
    await fs.copyFile(path.join(book.dir, f), path.join(learnkb, f));
  }

  // 5.2 INDEX.md：从 SKILL.md 章节索引表机械生成
  const unitIdByChapter = new Map(book.model.chapters.map(c => [c.chapterNumber, c.unitId]));
  const h1 = (book.model.skillMd.match(/^#\s+(.+)$/m) || [])[1]?.trim() || config.meta.title;
  const indexLines = [`# ${h1}`, ''];
  for (const line of book.model.skillMd.split('\n')) {
    const m = line.match(/^\|\s*\[ch(\d+)\]\([^)]*\)\s*\|\s*([^|]+?)\s*\|/);
    if (!m) continue;
    const uid = unitIdByChapter.get(parseInt(m[1], 10));
    if (!uid) { warn(book.slug, `INDEX：章节索引表的 ch${m[1]} 无对应章节文件，跳过`); continue; }
    indexLines.push(`- [${m[2].trim()}](units/${uid}.md)`);
  }
  indexLines.push('', '- [整体方法论](methodology.md)', '- [可复用方法卡](patterns.md)',
    '- [术语](glossary.md)', '- [速查清单](cheatsheet.md)', '');
  await fs.writeFile(path.join(learnkb, 'INDEX.md'), indexLines.join('\n'), 'utf8');

  // 5.3 methodology.json（与 page.json.methodology 同源同字节）
  await fs.writeFile(
    path.join(learnkb, 'methodology.json'),
    JSON.stringify(pageJson.methodology, null, 2) + '\n',
    'utf8',
  );

  // 5.4 methodology.md：learnkb 内一份（INDEX.md 链接目标）+ 书根 <base>.methodology.md
  const md = renderMethodologyMd(pageJson.methodology);
  await fs.writeFile(path.join(learnkb, 'methodology.md'), md, 'utf8');
  await fs.writeFile(path.join(book.dir, `${book.base}.methodology.md`), md, 'utf8');

  // 5.5 <base>.md
  await fs.writeFile(path.join(book.dir, `${book.base}.md`), stripFrontmatter(book.model.skillMd), 'utf8');

  // 5.6 <base>.html
  await fs.writeFile(
    path.join(book.dir, `${book.base}.html`),
    renderRedirectHtml(book.slug, config.meta.title),
    'utf8',
  );
}

/**
 * 写出 D1 全部生成物。
 */
async function writeArtifacts(book, config) {
  const stats = await writeUnitRecords(book, config);
  console.log(`  已写出：${book.base}.learnkb/unit-records/（${stats.units} 个单元记录，${stats.claims} 条 claims）`);

  const pageJson = await writePageJson(book, config);
  console.log(`  已写出：${book.base}.page.json（${pageJson.contentUnits.length} 单元 / ${pageJson.frameworks.length} 框架 / ${pageJson.glossary.length} 术语 / ${pageJson.decisionRules.length} 规则 / ${pageJson.relationships.length} 关系 / ${pageJson.methodLibrary.methods.length} 方法 / ${pageJson.methodology.nodes.length} 方法论节点）`);

  await writeRemainingArtifacts(book, config, pageJson);
  console.log(`  已写出：${book.base}.learnkb/{units,INDEX.md,methodology.*} 与 ${book.base}.{md,methodology.md,html}`);
}

// ---------- 幂等自检（任务 1.3） ----------

function normalizeJson(text) {
  const data = JSON.parse(text);
  const strip = (obj) => {
    if (Array.isArray(obj)) return obj.map(strip);
    if (obj && typeof obj === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(obj)) {
        if (TIMESTAMP_KEYS.test(k)) continue;
        out[k] = strip(v);
      }
      return out;
    }
    return obj;
  };
  return JSON.stringify(strip(data));
}

async function snapshotArtifacts(bookDir, base) {
  const snap = new Map(); // relPath -> normalized content hash
  for (const rel of artifactRelPaths(base)) {
    const p = path.join(bookDir, rel);
    if (!(await exists(p))) continue;
    const stat = await fs.stat(p);
    if (stat.isDirectory()) {
      const walk = async (dir, prefix) => {
        for (const e of await fs.readdir(dir, { withFileTypes: true })) {
          const ep = path.join(dir, e.name);
          const er = `${prefix}/${e.name}`;
          if (e.isDirectory()) await walk(ep, er);
          else {
            const raw = await readText(ep);
            const norm = e.name.endsWith('.json') ? normalizeJson(raw) : raw;
            snap.set(er, createHash('sha256').update(norm).digest('hex'));
          }
        }
      };
      await walk(p, rel);
    } else {
      const raw = await readText(p);
      const norm = rel.endsWith('.json') ? normalizeJson(raw) : raw;
      snap.set(rel, createHash('sha256').update(norm).digest('hex'));
    }
  }
  return snap;
}

// ---------- 主流程 ----------

async function runOnce(label, bookDirs) {
  console.log(`\n[adapter] ${label}：开始清理重建`);
  for (const dirName of bookDirs) {
    const book = await scanBook(dirName);
    book.model = await buildBookModel(book);
    const config = await loadConfig(book.slug, book);

    const removed = await cleanArtifacts(book.dir, book.base);
    if (removed.length) console.log(`  ${book.slug}：清理 ${removed.length} 项生成物`);

    await writeArtifacts(book, config);

    // 解析自检摘要（任务 1.4 自测）
    const nSections = book.model.chapters.map(c =>
      Object.values(c.sections).filter(s => s).length);
    const min = Math.min(...nSections);
    console.log(`  ${book.slug}：${book.model.chapters.length} 章 → u01–u${String(book.model.chapters.length).padStart(2, '0')}，` +
      `8 段完整章节数 ${nSections.filter(n => n === 8).length}/${book.model.chapters.length}（最少 ${min} 段），` +
      `术语 ${book.model.glossary.length} 条，方法 ${book.model.patterns.length} 个`);
  }
  console.log(`[adapter] ${label}：完成`);
}

async function main() {
  const checkMode = process.argv.includes('--check');
  const bookDirs = await discoverBookDirs();
  if (!bookDirs.length) fail('未发现章节包（工作区根下需含 SKILL.md 与 chapters/chNN-*.md）');
  console.log(`[adapter] 自动发现 ${bookDirs.length} 个章节包：${bookDirs.join(', ')}`);

  if (!checkMode) {
    await runOnce('转换', bookDirs);
    return;
  }

  // --check：两轮完整转换，比对生成物（时间戳字段除外）逐字节一致
  await runOnce('幂等自检第 1 轮', bookDirs);
  const snaps1 = new Map();
  for (const dirName of bookDirs) {
    const book = await scanBook(dirName);
    snaps1.set(dirName, await snapshotArtifacts(book.dir, book.base));
  }

  await runOnce('幂等自检第 2 轮', bookDirs);
  const snaps2 = new Map();
  for (const dirName of bookDirs) {
    const book = await scanBook(dirName);
    snaps2.set(dirName, await snapshotArtifacts(book.dir, book.base));
  }

  let diffs = 0;
  for (const [dirName, snap1] of snaps1) {
    const snap2 = snaps2.get(dirName);
    const keys = new Set([...snap1.keys(), ...snap2.keys()]);
    for (const k of keys) {
      if (snap1.get(k) !== snap2.get(k)) {
        console.error(`[adapter] 幂等自检失败：${dirName}/${k} 两轮不一致`);
        diffs++;
      }
    }
    console.log(`  ${dirName}：${snap1.size} 个生成物文件参与比对`);
  }
  if (diffs > 0) fail(`幂等自检发现 ${diffs} 处漂移`);
  console.log('\n[adapter] 幂等自检通过：两轮生成物逐字节一致（时间戳字段除外）');
}

main().catch(e => fail(e.stack || e.message));
