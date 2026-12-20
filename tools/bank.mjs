// 读取 data/books/*.json，校验并生成题库（meta + 扁平题目数组）
// 所有脚本（build / validate / tests）共用这里的逻辑。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const SUBJECTS = ['地理', '历史', '道德与法治'];

// 书册顺序：地理 → 历史 → 道德与法治，各年级上册在前
export const BOOK_ORDER = [
  'geo7a', 'geo7b', 'geo8a', 'geo8b',
  'his7a', 'his7b', 'his8a', 'his8b', 'his9a', 'his9b',
  'mor7a', 'mor7b', 'mor8a', 'mor8b', 'mor9a', 'mor9b',
];

const LEVELS = [1, 2, 3];
const MIN_QS_PER_UNIT = 4;

/** 校验单册数据；返回问题列表（空数组 = 通过） */
export function checkBook(book, fileName) {
  const p = [];
  const at = (msg) => p.push(`[${fileName}] ${msg}`);
  if (!book || typeof book !== 'object') { at('不是对象'); return p; }
  for (const k of ['id', 'subject', 'name', 'short', 'edition', 'units']) {
    if (book[k] === undefined || book[k] === '') at(`缺少字段 ${k}`);
  }
  if (book.id !== fileName.replace(/\.json$/i, '')) at(`id "${book.id}" 与文件名不一致`);
  if (!SUBJECTS.includes(book.subject)) at(`subject "${book.subject}" 不在 ${SUBJECTS.join('/')} 中`);
  if (!Array.isArray(book.units) || !book.units.length) { at('units 为空'); return p; }

  const unitNames = new Set();
  book.units.forEach((u, ui) => {
    const ua = (msg) => at(`第${ui + 1}单元：${msg}`);
    if (!u || typeof u !== 'object') { ua('不是对象'); return; }
    if (!u.name || typeof u.name !== 'string') ua('缺少 name');
    else if (unitNames.has(u.name)) ua(`单元名重复 "${u.name}"`);
    else unitNames.add(u.name);
    if (!Array.isArray(u.points) || !u.points.length) ua('缺少核心知识点 points');
    else u.points.forEach((pt, i) => {
      if (typeof pt !== 'string' || pt.length < 6) ua(`points[${i}] 过短或不是字符串`);
    });
    if (!Array.isArray(u.qs)) { ua('缺少 qs'); return; }
    if (u.qs.length < MIN_QS_PER_UNIT) ua(`题目只有 ${u.qs.length} 道（至少 ${MIN_QS_PER_UNIT} 道）`);
    const stems = new Set();
    u.qs.forEach((q, qi) => {
      const qa = (msg) => ua(`第${qi + 1}题：${msg}`);
      if (!q || typeof q !== 'object') { qa('不是对象'); return; }
      if (typeof q.q !== 'string' || q.q.trim().length < 8) qa('题干过短');
      if (stems.has(q.q)) qa('题干与本单元其它题重复');
      stems.add(q.q);
      if (!Array.isArray(q.o) || q.o.length !== 4) qa('options 必须是 4 项');
      else {
        if (q.o.some((x) => typeof x !== 'string' || !x.trim())) qa('存在空选项');
        if (new Set(q.o.map((x) => String(x).trim())).size !== 4) qa('选项有重复');
      }
      if (!Number.isInteger(q.a) || q.a < 0 || q.a > 3) qa(`答案 a=${q.a} 应为 0-3 的整数`);
      if (typeof q.e !== 'string' || q.e.trim().length < 8) qa('缺少解析 e');
      if (typeof q.kp !== 'string' || !q.kp.trim()) qa('缺少知识点 kp');
      if (typeof q.ch !== 'string' || !q.ch.trim()) qa('缺少章节 ch');
      if (q.lv !== undefined && !LEVELS.includes(q.lv)) qa(`难度 lv=${q.lv} 应为 1/2/3`);
    });
  });
  return p;
}

/** 读取全部书册；返回 { meta, bank, problems, perBook } */
export function loadBank({ write = false } = {}) {
  const dir = path.join(ROOT, 'data', 'books');
  const problems = [];
  const perBook = [];
  const books = [];

  if (!fs.existsSync(dir)) {
    return { meta: null, bank: [], problems: [`目录不存在：${dir}`], perBook };
  }
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const orderIndex = (id) => {
    const i = BOOK_ORDER.indexOf(id);
    return i === -1 ? 999 : i;
  };
  files.sort((a, b) => orderIndex(a.replace(/\.json$/, '')) - orderIndex(b.replace(/\.json$/, '')) || a.localeCompare(b));

  for (const f of files) {
    const file = path.join(dir, f);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    } catch (e) {
      problems.push(`[${f}] JSON 解析失败：${e.message}`);
      continue;
    }
    const errs = checkBook(data, f);
    problems.push(...errs);
    if (errs.length) continue;
    if (!BOOK_ORDER.includes(data.id)) problems.push(`[${f}] 书册 id "${data.id}" 不在 BOOK_ORDER 中（如为新增书册请同步更新 tools/bank.mjs）`);
    books.push(data);
  }

  // 排序：先按 BOOK_ORDER
  books.sort((a, b) => orderIndex(a.id) - orderIndex(b.id));

  const bank = [];
  const metaBooks = [];
  for (const b of books) {
    b.units.forEach((u, ui) => {
      u.qs.forEach((q, qi) => {
        const id = `${b.id}-u${String(ui + 1).padStart(2, '0')}-${String(qi + 1).padStart(2, '0')}`;
        bank.push({
          id,
          book: b.id,
          subject: b.subject,
          unit: ui,
          unitName: u.name,
          ch: q.ch.trim(),
          kp: q.kp.trim(),
          q: q.q.trim(),
          o: q.o.map((x) => x.trim()),
          a: q.a,
          e: q.e.trim(),
          lv: q.lv || 1,
          src: q.src || '',
        });
      });
    });
    const qCount = b.units.reduce((s, u) => s + u.qs.length, 0);
    metaBooks.push({
      id: b.id,
      subject: b.subject,
      name: b.name,
      short: b.short,
      edition: b.edition,
      count: qCount,
      units: b.units.map((u) => ({ name: u.name, count: u.qs.length, points: u.points })),
    });
    perBook.push({ id: b.id, name: b.name, units: b.units.length, qs: qCount, bytes: fs.statSync(path.join(dir, `${b.id}.json`)).size });
  }

  const meta = {
    version: 1,
    builtAt: new Date().toISOString(),
    total: bank.length,
    pointsTotal: metaBooks.reduce((s, b) => s + b.units.reduce((x, u) => x + u.points.length, 0), 0),
    subjects: SUBJECTS.map((name) => ({
      name,
      books: metaBooks.filter((b) => b.subject === name).map((b) => b.id),
    })).filter((s) => s.books.length),
    books: metaBooks,
  };

  // 重复题干检查（跨单元也查一次，便于发现复制粘贴错误）
  const stems = new Map();
  for (const q of bank) {
    if (stems.has(q.q)) problems.push(`题干重复：${stems.get(q.q)} 与 ${q.id} 完全相同`);
    else stems.set(q.q, q.id);
  }

  if (write && !problems.length) {
    const assetsDir = path.join(ROOT, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const banner = '/* 本文件由 tools/build.mjs 自动生成，请勿手工修改；改题目请编辑 data/books/*.json 后运行 npm run build */\n';
    fs.writeFileSync(path.join(assetsDir, 'meta.js'), `${banner}window.__META__ = ${JSON.stringify(meta)};\n`, 'utf8');
    fs.writeFileSync(path.join(assetsDir, 'bank.js'), `${banner}window.__BANK__ = ${JSON.stringify(bank)};\n`, 'utf8');
  }

  return { meta, bank, problems, perBook };
}
