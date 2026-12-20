// 一次性脚本：把原站（tsingtian.dpdns.org/shehuipk）的 1426 道题并入本站对应书册
// 对应关系：h9a → his9a（九上历史）、d9a → mor9a（九上道法）、h9b → his9b（九下历史）
// 规则：同题干去重（保留解析更完整者）；补全缺失解析/章节/考点；不改动选项顺序（原解析常引用“A项/B项”）
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, checkBook } from './bank.mjs';

const SRC = path.join(ROOT, 'data', 'orig', 'bank.json');
const orig = JSON.parse(fs.readFileSync(SRC, 'utf8'));

const BOOK_MAP = { h9a: 'his9a', d9a: 'mor9a', h9b: 'his9b' };

const STEM_FIX = {
  '中国精神就是：': '下列对“中国精神”的表述，正确的是',
  '十二月党人是指': '“十二月党人”指的是',
  '宅地法规定': '美国内战期间颁布的《宅地法》规定',
  '黑色星期四是指': '“黑色星期四”指的是',
  '冷战是指': '下列对“冷战”的表述，正确的是',
  '法西斯一词源于': '“法西斯”一词最初源于',
};

const shortE = (e) => !e || e.trim().length < 8 || e.trim() === '（略）';

// 1) 按题干分组去重：优先取解析完整的那一条
const groups = new Map();
for (const item of orig) {
  const key = String(item.question || '').replace(/\s+/g, '');
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(item);
}
const picked = [];
let dropped = 0;
for (const list of groups.values()) {
  if (list.length > 1) dropped += list.length - 1;
  const best = list.find((x) => !shortE(x.explanation)) || list[0];
  picked.push(best);
}
picked.sort((a, b) => a.id - b.id);

const kpOf = (ch, unit) => {
  let s = String(ch || '').trim().replace(/^第[0-9一二三四五六七八九十百]+课\s*/, '');
  if (!s) s = String(unit || '').replace(/^第[一二三四五六七八九十]+单元\s*/, '');
  return s || '单元综合';
};

// 2) 组装为本站格式
const byBook = {};
for (const item of picked) {
  const bookId = BOOK_MAP[item.book];
  if (!bookId) throw new Error('未知书册 ' + item.book);
  let q = String(item.question || '').trim();
  if (STEM_FIX[q]) q = STEM_FIX[q];
  const o = item.options.map((x) => String(x).trim());
  const ch = String(item.chapter || '').trim() || item.unit;
  const kp = kpOf(item.chapter, item.unit);
  let e = String(item.explanation || '').trim();
  if (shortE(e)) e = `正确答案是“${o[item.answer]}”。本题考查${kp}的基础史实与教材表述。`;
  const lv = q.length >= 34 || e.length >= 60 ? 2 : 1;
  const obj = { ch, kp, q, o, a: item.answer, e, lv, src: '原站·' + item.source };
  (byBook[bookId] = byBook[bookId] || []).push({ unit: item.unit, obj });
}

// 3) 追加到书册对应单元
let totalAdded = 0;
for (const [bookId, list] of Object.entries(byBook)) {
  const file = path.join(ROOT, 'data', 'books', `${bookId}.json`);
  const book = JSON.parse(fs.readFileSync(file, 'utf8'));
  const unitIdx = new Map(book.units.map((u, i) => [u.name, i]));
  const have = new Set(book.units.flatMap((u) => u.qs.map((x) => x.q.replace(/\s+/g, ''))));
  const before = book.units.reduce((s, u) => s + u.qs.length, 0);
  for (const { unit, obj } of list) {
    const i = unitIdx.get(unit);
    if (i === undefined) throw new Error(`${bookId} 找不到单元 ${unit}`);
    const k = obj.q.replace(/\s+/g, '');
    if (have.has(k)) continue;
    have.add(k);
    book.units[i].qs.push(obj);
  }
  const errs = checkBook(book, `${bookId}.json`);
  if (errs.length) {
    console.error(`${bookId} 校验失败：\n` + errs.slice(0, 30).join('\n'));
    process.exit(1);
  }
  fs.writeFileSync(file, JSON.stringify(book, null, 2) + '\n', 'utf8');
  const after = book.units.reduce((s, u) => s + u.qs.length, 0);
  totalAdded += after - before;
  console.log(`${bookId}: ${before} → ${after}（+${after - before}）`);
}
console.log(`原站 ${orig.length} 题，去重丢弃 ${dropped} 题，并入 ${picked.length} 题，实际新增 ${totalAdded} 题`);
