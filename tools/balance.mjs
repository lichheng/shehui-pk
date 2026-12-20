// 一次性工具：均衡各册选择题的正确答案分布（A/B/C/D 近似均等且顺序随机）
// 用法：node tools/balance.mjs [seed]
// 原理：对每道题按“循环移位”重排选项，使正确项落到指定位置；不改变题干、解析与选项内容。
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, BOOK_ORDER } from './bank.mjs';

const seed = Number(process.argv[2] || 20260607);
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(seed);

const files = BOOK_ORDER.map((id) => path.join(ROOT, 'data', 'books', `${id}.json`));
const books = files.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const all = [];
for (const b of books) for (const u of b.units) for (const q of u.qs) all.push(q);
// 解析中引用了选项字母（如“A项/B项/故选C”）的题保持原选项顺序不动，避免解析对不上号
const letterRef = (e) => /[ABCD]\s*(项|选项|、|\.)/.test(e) || /(^|[^A-Za-z])[ABCD]([^A-Za-z]|$)/.test(e);
const movable = all.filter((q) => !letterRef(q.e));

// 生成目标答案位置序列：每种位置数量尽量相等，再随机打乱
const N = movable.length;
const targets = [];
for (let i = 0; i < N; i++) targets.push(i % 4);
for (let i = N - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1));
  [targets[i], targets[j]] = [targets[j], targets[i]];
}

let rotated = 0;
movable.forEach((q, i) => {
  const t = targets[i];
  if (q.a === t) return;
  const k = (q.a - t + 4) % 4; // 左循环移位 k 位后，原正确项落到下标 t
  q.o = q.o.map((_, idx) => q.o[(idx + k) % 4]);
  q.a = t;
  rotated++;
});

books.forEach((b, i) => fs.writeFileSync(files[i], JSON.stringify(b, null, 2) + '\n', 'utf8'));
const dist = [0, 0, 0, 0];
all.forEach((q) => dist[q.a]++);
console.log(`共 ${all.length} 题，冻结 ${all.length - N} 题，重排 ${rotated} 题；答案分布 A/B/C/D = ${dist.join('/')}`);
