// 一次性脚本：对“解析里没有引用选项字母”的题目做循环移位，使全库答案分布均衡
// 解析中引用了“A项/B项”等字母的题目保持原选项顺序不动（只占极少数），保证解析仍然正确
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './bank.mjs';

const DIR = path.join(ROOT, 'data', 'books');
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.json'));

const letterRef = (e) =>
  /[ABCD]\s*(项|选项|、|\.)/.test(e) || /(^|[^A-Za-z])[ABCD]([^A-Za-z]|$)/.test(e);

const books = files.map((f) => ({ f, data: JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) }));

// 先统计“冻结题”（解析引用字母）的答案分布
const counts = [0, 0, 0, 0];
let frozen = 0, moved = 0, total = 0;
for (const { data } of books) for (const u of data.units) for (const q of u.qs) {
  total++;
  if (letterRef(q.e)) { counts[q.a]++; frozen++; }
}

// 非冻结题：按当前四个位置中数量最少的优先分配目标位置，再循环移位选项
let cursor = 0;
for (const { data } of books) for (const u of data.units) for (const q of u.qs) {
  if (letterRef(q.e)) continue;
  // 在当前计数最少的位置里按轮转选一个
  let best = 0;
  for (let k = 1; k < 4; k++) if (counts[(cursor + k) % 4] < counts[(cursor + best) % 4]) best = k;
  const target = (cursor + best) % 4;
  cursor = (target + 1) % 4;
  const k = (target - q.a + 4) % 4;
  if (k !== 0) {
    const o = q.o;
    q.o = [0, 1, 2, 3].map((j) => o[(j - k + 4) % 4]);
    q.a = target;
    moved++;
  }
  counts[target]++;
}

for (const { f, data } of books) fs.writeFileSync(path.join(DIR, f), JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`总题 ${total}，冻结 ${frozen}，重排 ${moved}；答案分布 A/B/C/D = ${counts.join('/')}`);
