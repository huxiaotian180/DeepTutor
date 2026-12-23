// qr.js — 二维码编码（Byte 模式，纠错等级 M，版本 1–10），纯 JS、无依赖。
// 只用于分享卡片上的文章链接；内容超出容量时返回 null，调用方不显示二维码即可。

// 每个版本：data 为数据码字数；blocks 为 [总码字, 数据码字, 纠错码字] 的分块列表
const VERSIONS = {
  1: { data: 16, blocks: [[26, 16, 10]] },
  2: { data: 28, blocks: [[44, 28, 16]] },
  3: { data: 44, blocks: [[70, 44, 26]] },
  4: { data: 64, blocks: [[50, 32, 18], [50, 32, 18]] },
  5: { data: 86, blocks: [[67, 43, 24], [67, 43, 24]] },
  6: { data: 108, blocks: [[43, 27, 16], [43, 27, 16], [43, 27, 16], [43, 27, 16]] },
  7: { data: 124, blocks: [[49, 31, 18], [49, 31, 18], [49, 31, 18], [49, 31, 18]] },
  8: { data: 154, blocks: [[60, 38, 22], [60, 38, 22], [61, 39, 22], [61, 39, 22]] },
  9: { data: 182, blocks: [[58, 36, 22], [58, 36, 22], [58, 36, 22], [59, 37, 22], [59, 37, 22]] },
  10: { data: 216, blocks: [[69, 43, 26], [69, 43, 26], [69, 43, 26], [69, 43, 26], [70, 44, 26]] },
};

// 校正图形的中心坐标
const ALIGNMENT = {
  2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
  7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
};

// ---------- GF(256) 与 Reed-Solomon 纠错 ----------

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
let x = 1;
for (let i = 0; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

function gfMul(a, b) {
  return a && b ? EXP[LOG[a] + LOG[b]] : 0;
}

function gfPolyMul(a, b) {
  const out = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) out[i + j] ^= gfMul(a[i], b[j]);
  }
  return out;
}

function rsDivisor(degree) {
  let result = [1];
  for (let i = 0; i < degree; i++) result = gfPolyMul(result, [1, EXP[i]]);
  return result;
}

function rsRemainder(data, divisor) {
  const result = new Array(divisor.length - 1).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift();
    result.push(0);
    for (let i = 0; i < result.length; i++) result[i] ^= gfMul(divisor[i + 1], factor);
  }
  return result;
}

// ---------- 数据编码 ----------

function toCodewords(bytes, version) {
  const spec = VERSIONS[version];
  const bits = [];
  const push = (value, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(4, 4); // Byte 模式
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, spec.data * 8 - bits.length)); // 终止符
  if (bits.length % 8) push(0, 8 - (bits.length % 8));

  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    out.push(v);
  }
  for (let pad = 0xec; out.length < spec.data; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

function interleave(codewords, version) {
  const blocks = VERSIONS[version].blocks.map(([, dataLen, ecLen]) => {
    const data = codewords.splice(0, dataLen);
    return { data, ec: rsRemainder(data, rsDivisor(ecLen)) };
  });
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  const maxEc = Math.max(...blocks.map((b) => b.ec.length));
  const out = [];
  for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.data.length) out.push(b.data[i]);
  for (let i = 0; i < maxEc; i++) for (const b of blocks) if (i < b.ec.length) out.push(b.ec[i]);
  return out;
}

// ---------- 矩阵 ----------

function createMatrix(version) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunction = Array.from({ length: size }, () => new Uint8Array(size));
  const set = (x, y, dark) => { modules[y][x] = dark ? 1 : 0; isFunction[y][x] = 1; };

  // 三个定位图形及其分隔区（外围一圈留白）
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, d !== 2 && d !== 4);
      }
    }
  }

  // 校正图形（中心落在定位图形上的位置不画；压在时序图形上的照画，以校正图形为准）
  for (const py of ALIGNMENT[version] || []) {
    for (const px of ALIGNMENT[version]) {
      if (isFunction[py][px]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) set(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }

  // 时序图形（只填尚未占用的位置）
  for (let i = 8; i < size - 8; i++) {
    if (!isFunction[6][i]) set(i, 6, i % 2 === 0);
    if (!isFunction[i][6]) set(6, i, i % 2 === 0);
  }

  // 版本信息（版本 7 起）
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    // 右上角为 3 列 × 6 行；左下角同样 18 位排成 6 列 × 3 行
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, (bits >>> i) & 1);
      set(b, a, (bits >>> i) & 1);
    }
  }

  const drawFormat = (target, mask) => {
    const set = (x, y, dark) => { target[y][x] = dark ? 1 : 0; isFunction[y][x] = 1; };
    const data = (0 << 3) | mask; // 纠错等级 M = 00
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i) => (bits >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, 1); // 固定的深色模块
  };
  // 先用掩码 0 占位，把格式信息区域标记为功能图形；选定掩码后再在最终矩阵上重画
  drawFormat(modules, 0);

  return { size, modules, isFunction, drawFormat };
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// 简化的惩罚分数：同色连续模块与同色 2×2 方块越少越好。只用于挑选掩码，不影响可识别性
function penalty(m) {
  const size = m.length;
  let score = 0;
  const scan = (get) => {
    for (let a = 0; a < size; a++) {
      let run = 1;
      for (let b = 1; b <= size; b++) {
        if (b < size && get(a, b) === get(a, b - 1)) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
    }
  };
  scan((y, x) => m[y][x]);
  scan((x, y) => m[y][x]);
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const v = m[y][x];
      if (m[y][x + 1] === v && m[y + 1][x] === v && m[y + 1][x + 1] === v) score += 3;
    }
  }
  return score;
}

export function encodeQr(text) {
  const bytes = new TextEncoder().encode(text);
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    const needed = 4 + (v < 10 ? 8 : 16) + bytes.length * 8;
    if (needed <= VERSIONS[v].data * 8) { version = v; break; }
  }
  if (!version) return null;

  const data = interleave(toCodewords(bytes, version), version);
  const { size, modules, isFunction, drawFormat } = createMatrix(version);

  // 数据按蛇形从右下角往上填入非功能模块
  let i = 0;
  const total = data.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!isFunction[y][x] && i < total) {
          modules[y][x] = (data[i >> 3] >>> (7 - (i & 7))) & 1;
          i++;
        }
      }
    }
  }

  // 逐一试 8 种掩码，取惩罚分最低的
  let best = null;
  let bestScore = Infinity;
  let bestMask = 0;
  MASKS.forEach((mask, index) => {
    const candidate = modules.map((row, y) => row.map((v, x) => (isFunction[y][x] ? v : v ^ (mask(x, y) ? 1 : 0))));
    const score = penalty(candidate);
    if (score < bestScore) { bestScore = score; best = candidate; bestMask = index; }
  });
  drawFormat(best, bestMask);
  return best;
}
