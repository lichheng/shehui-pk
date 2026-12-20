// 构建：校验 data/books/*.json → 生成 assets/meta.js 与 assets/bank.js
// 用法：node tools/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { loadBank, ROOT } from './bank.mjs';

const { meta, bank, problems, perBook } = loadBank();

const pad = (s, n) => String(s).padEnd(n, ' ');
console.log('书册              单元数  题目数  JSON大小');
console.log('-----------------------------------------------');
for (const b of perBook) {
  console.log(`${pad(b.name, 16)}  ${pad(b.units, 5)}  ${pad(b.qs, 6)}  ${(b.bytes / 1024).toFixed(1)}KB`);
}
console.log('-----------------------------------------------');
console.log(`共 ${perBook.length} 册 / ${perBook.reduce((s, b) => s + b.units, 0)} 单元 / ${bank.length} 题`);

if (problems.length) {
  console.error(`\n发现 ${problems.length} 个问题：`);
  for (const p of problems.slice(0, 60)) console.error('  - ' + p);
  if (problems.length > 60) console.error(`  ... 其余 ${problems.length - 60} 个省略`);
  process.exit(1);
}

// 重新写入
loadBank({ write: true });
const size = (f) => (fs.statSync(path.join(ROOT, 'assets', f)).size / 1024).toFixed(1) + 'KB';
console.log(`\n已生成 assets/meta.js (${size('meta.js')}) 与 assets/bank.js (${size('bank.js')})`);
