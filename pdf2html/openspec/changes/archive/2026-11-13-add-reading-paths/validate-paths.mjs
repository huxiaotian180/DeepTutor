// 路线内容校验脚本（18 条 / 72 步 / invalid 0）
// 用法：在仓库根目录执行 `node openspec/changes/add-reading-paths/validate-paths.mjs`
// 数据源已切到 portal/paths.json（构建的唯一内容源），改动路线后、构建前跑一遍即可回归。
import fs from 'fs';

const SOURCE = 'portal/paths.json';
const paths = JSON.parse(fs.readFileSync(SOURCE, 'utf8')).paths;
const units = JSON.parse(fs.readFileSync('dist/data/units.json', 'utf8'));
const byBook = units.byBook || {};

// action 中出现即视为"不可验收动作"
const banned = ['学习', '理解', '读完', '加油', '努力', '提升认知', '多思考'];
const CORE_MIN = 25;
const CORE_MAX = 50;

const problems = [];
const clusters = {};
const conf = {};
let linked = 0;
let steps = 0;

for (const p of paths) {
  clusters[p.cluster] = (clusters[p.cluster] || 0) + 1;
  conf[p.confidence] = (conf[p.confidence] || 0) + 1;
  if (!/^[a-z0-9-]+$/.test(p.id || '')) problems.push(`${p.id}: id 非法`);
  if (!p.question || [...p.question].length < 8) problems.push(`${p.id}: question 过短`);
  if (!p.audience) problems.push(`${p.id}: 缺 audience`);
  if (p.steps.filter(s => s.role === 'core').length < 3) problems.push(`${p.id}: core 步数 < 3`);
  if (!p.conflict || [...(p.conflict.boundary || '')].length < 10) problems.push(`${p.id}: conflict.boundary 缺失`);
  for (const w of banned) if (p.action.includes(w)) problems.push(`${p.id}: action 含空泛词「${w}」`);

  let minutes = 0;
  let coreMinutes = 0;
  for (const s of p.steps) {
    steps++;
    const book = byBook[s.slug];
    if (!book) { problems.push(`${p.id}: slug 不存在 ${s.slug}`); continue; }
    // byBook[slug] 是对象 { base, title, learnkb, units[] }，不是数组
    const u = (book.units || []).find(x => x.id === s.unit);
    if (!u) { problems.push(`${p.id}: unit 不存在 ${s.slug}/${s.unit}`); continue; }
    linked++;
    const m = Math.min(30, Math.max(4, Math.round((u.bytes || 0) / 1700)));
    minutes += m;
    if (s.role === 'core') coreMinutes += m;
  }
  if (coreMinutes < CORE_MIN || coreMinutes > CORE_MAX) {
    problems.push(`${p.id}: core 分钟 ${coreMinutes} 不在 ${CORE_MIN}~${CORE_MAX}`);
  }
  p._minutes = minutes;
  p._coreMinutes = coreMinutes;
}

console.log('路线数', paths.length, '| step 总数', steps, '| 引用成功', linked);
console.log('簇分布', clusters);
console.log('置信度', conf);
console.log('core 分钟', paths.map(p => `${p.id}=${p._coreMinutes}`).join(' '));
console.log('总分钟(含 optional) min/max', Math.min(...paths.map(p => p._minutes)), Math.max(...paths.map(p => p._minutes)));
console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'NO PROBLEMS');
