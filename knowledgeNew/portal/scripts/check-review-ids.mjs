/**
 * 复习卡 id 稳定性校验（add-retrieval-practice 任务 1.7 / design D3）
 *
 * 复习进度以卡片 id 为键存在 localStorage，id 一旦随重建漂移，用户进度就归零。
 * 这个脚本连跑两次构建，逐字比对每本书 review/<slug>.json 的 id 序列。
 *
 * 用法：node portal/scripts/check-review-ids.mjs
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORTAL_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(PORTAL_DIR, '..');
const REVIEW_DIR = path.join(ROOT_DIR, 'dist', 'data', 'review');
const INDEX_FILE = path.join(ROOT_DIR, 'dist', 'data', 'review-index.json');

function snapshot() {
  if (!fs.existsSync(REVIEW_DIR)) {
    console.error('✗ 未找到 dist/data/review/，请先运行 node portal/build.mjs');
    process.exit(1);
  }
  const out = {};
  for (const f of fs.readdirSync(REVIEW_DIR).filter((x) => x.endsWith('.json')).sort()) {
    out[f] = JSON.parse(fs.readFileSync(path.join(REVIEW_DIR, f), 'utf8')).cards.map((c) => c.id);
  }
  return out;
}

const before = snapshot();
console.log(`📸 第一次快照：${Object.keys(before).length} 本书，${Object.values(before).reduce((n, a) => n + a.length, 0)} 张卡`);

console.log('🔨 重建中…');
execSync('node portal/build.mjs', { cwd: ROOT_DIR, stdio: 'ignore' });

const after = snapshot();
let bad = 0;

for (const file of Object.keys(before)) {
  const a = before[file];
  const b = after[file];
  if (!b) {
    console.log(`   ✗ ${file} 重建后消失`);
    bad++;
    continue;
  }
  if (a.length !== b.length) {
    console.log(`   ✗ ${file} 卡片数变化 ${a.length} → ${b.length}`);
    bad++;
    continue;
  }
  const at = a.findIndex((id, i) => id !== b[i]);
  if (at >= 0) {
    console.log(`   ✗ ${file} 第 ${at + 1} 张起 id 变化：${a[at]} → ${b[at]}`);
    bad++;
    continue;
  }
  console.log(`   ✓ ${file.padEnd(48)} ${a.length} 张，id 序列一致`);
}

const index = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
console.log(`\n全站 ${index.total} 张卡 · skipped ${JSON.stringify(index.skipped)}`);

if (bad) {
  console.log(`\n❌ ${bad} 本书 id 不稳定（用了下标/随机数/顺序依赖？）`);
  process.exit(1);
}
console.log('\n✅ NO PROBLEMS — 连续两次构建的 id 集合与顺序完全一致');
