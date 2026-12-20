// 校验：只检查不写文件，适合 CI。用法：node tools/validate.mjs
import fs from 'node:fs';
import path from 'node:path';
import { loadBank, ROOT } from './bank.mjs';

const { meta, bank, problems, perBook } = loadBank();
let fail = problems.length;
const line = (ok, text) => console.log(`${ok ? 'OK  ' : 'FAIL'}  ${text}`);

line(perBook.length === 16, `书册数量 16（实际 ${perBook.length}）`);
const byId = new Map(perBook.map((b) => [b.id, b]));
const expect = {
  geo7a: 6, geo7b: 5, geo8a: 5, geo8b: 6,
  his7a: 4, his7b: 3, his8a: 7, his8b: 7, his9a: 7, his9b: 6,
  mor7a: 4, mor7b: 4, mor8a: 4, mor8b: 5, mor9a: 4, mor9b: 3,
};
for (const [id, n] of Object.entries(expect)) {
  const b = byId.get(id);
  const ok = !!b && b.units === n;
  if (!ok) fail++;
  line(ok, `${id} 单元数 ${n}（实际 ${b ? b.units : '缺'}）`);
}
line(bank.length >= 6400, `题目总数 ≥ 6400（实际 ${bank.length}）`);
if (bank.length < 6400) fail++;

// 每册教材版本标注与每单元最低题量
for (const b of meta.books) {
  if (!/^部编版（20(24|25|26)年版）$/.test(b.edition)) { fail++; line(false, `${b.id} 教材版本应为部编版（20xx年版），实际「${b.edition}」`); }
  for (const u of b.units) {
    if (u.count < 20) { fail++; line(false, `${b.id}「${u.name}」仅 ${u.count} 题（应 ≥ 20）`); }
  }
}
line(meta.books.every((b) => b.units.every((u) => u.count >= 20)), '每个单元至少 20 题');
line(perBook.every((b) => b.qs >= 400), '每册至少 400 题（' + perBook.map((b) => b.qs).join('/') + '）');
if (!perBook.every((b) => b.qs >= 400)) fail++;
line(meta.books.every((b) => /^部编版（20(24|25|26)年版）$/.test(b.edition)), '16 册教材版本统一标注为部编版');

// 答案分布检查：避免整套题答案集中在某一项
const dist = [0, 0, 0, 0];
for (const q of bank) dist[q.a]++;
const distOk = Math.max(...dist) / bank.length < 0.4;
line(distOk, `答案分布均衡 A/B/C/D = ${dist.join('/')}`);
if (!distOk) fail++;

// 生成物是否与源数据一致（防止忘了 build）
const metaPath = path.join(ROOT, 'assets', 'meta.js');
const bankPath = path.join(ROOT, 'assets', 'bank.js');
const fresh = fs.existsSync(metaPath) && fs.existsSync(bankPath) &&
  fs.readFileSync(bankPath, 'utf8').includes(`${bank.length} 题`) === false &&
  fs.readFileSync(bankPath, 'utf8').trim().endsWith(';') &&
  (fs.readFileSync(bankPath, 'utf8').match(/"id":"/g) || []).length === bank.length &&
  (fs.readFileSync(metaPath, 'utf8').match(/"total":(\d+)/) || [])[1] === String(bank.length);
line(fresh, 'assets/ 生成物与 data/ 源数据一致（如不一致请运行 npm run build）');

if (problems.length) {
  console.error(`\n数据问题 ${problems.length} 个：`);
  for (const p of problems.slice(0, 40)) console.error('  - ' + p);
  process.exit(1);
}
console.log(fail ? `\n校验未通过：${fail} 项` : '\n全部校验通过');
process.exit(fail ? 1 : 0);
