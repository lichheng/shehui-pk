// 临时工具：把 tools/additions/<bookId>.json 的题目按单元下标题并入 data/books/<bookId>.json
// additions 结构：{ "id": "geo7a", "units": [ [q, q, ...], [q, ...], ... ] }（下标 = 书册第几个单元）
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, checkBook } from './bank.mjs';

const ADD = path.join(ROOT, 'tools', 'additions');
if (!fs.existsSync(ADD)) { console.log('没有 additions 目录'); process.exit(0); }
const files = fs.readdirSync(ADD).filter((f) => f.endsWith('.json'));
let failed = 0;
for (const f of files) {
  const add = JSON.parse(fs.readFileSync(path.join(ADD, f), 'utf8'));
  const id = add.id || f.replace(/\.json$/, '');
  const file = path.join(ROOT, 'data', 'books', `${id}.json`);
  const book = JSON.parse(fs.readFileSync(file, 'utf8'));
  const before = book.units.reduce((s, u) => s + u.qs.length, 0);
  const added = [];
  add.units.forEach((qs, ui) => {
    if (!qs || !qs.length) return;
    if (!book.units[ui]) throw new Error(`${id} 没有第 ${ui + 1} 单元`);
    qs.forEach((q) => { book.units[ui].qs.push(q); added.push(ui + 1); });
  });
  const errs = checkBook(book, `${id}.json`);
  if (errs.length) {
    console.log(`✗ ${id} 校验失败（${errs.length} 项，未写入，保留 additions 文件）：`);
    errs.slice(0, 25).forEach((e) => console.log('   ' + e));
    failed++;
    continue;
  }
  fs.writeFileSync(file, JSON.stringify(book, null, 2) + '\n', 'utf8');
  fs.unlinkSync(path.join(ADD, f));
  const after = book.units.reduce((s, u) => s + u.qs.length, 0);
  console.log(`✓ ${id}: ${before} → ${after}（+${after - before}），各单元 ${book.units.map((u) => u.qs.length).join('/')}`);
}
process.exit(failed ? 1 : 0);
