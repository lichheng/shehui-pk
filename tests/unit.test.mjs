// 题库单元测试：node --test tests/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadBank, ROOT, BOOK_ORDER, SUBJECTS } from '../tools/bank.mjs';

const { meta, bank, problems, perBook } = loadBank();

const EXPECT_UNITS = {
  geo7a: 6, geo7b: 5, geo8a: 5, geo8b: 6,
  his7a: 4, his7b: 3, his8a: 7, his8b: 7, his9a: 7, his9b: 6,
  mor7a: 4, mor7b: 4, mor8a: 4, mor8b: 5, mor9a: 4, mor9b: 3,
};
const byId = new Map(bank.map((q) => [q.id, q]));
/** 取某题的正确答案文本 */
const correctText = (id) => {
  const q = byId.get(id);
  assert.ok(q, `找不到题目 ${id}`);
  return q.o[q.a];
};

test('题库数据无校验问题', () => {
  assert.deepEqual(problems, []);
});

test('共 16 册，顺序与学科正确', () => {
  assert.equal(perBook.length, 16);
  assert.deepEqual(perBook.map((b) => b.id), BOOK_ORDER);
  for (const id of BOOK_ORDER) {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'books', `${id}.json`), 'utf8'));
    assert.ok(SUBJECTS.includes(raw.subject), `${id} 学科非法`);
  }
  assert.equal(meta.books.length, 16);
});

test('各册单元数符合最新教材目录', () => {
  for (const b of perBook) assert.equal(b.units, EXPECT_UNITS[b.id], `${b.id} 单元数`);
  for (const b of meta.books) {
    for (const u of b.units) {
      assert.ok(u.points.length >= 5, `${b.id}「${u.name}」知识点不足 5 条`);
      assert.ok(u.count >= 20, `${b.id}「${u.name}」题目不足 20 道（当前 ${u.count}）`);
    }
  }
});

test('题目规模与元数据一致', () => {
  assert.ok(bank.length >= 6400, `题目总数 ${bank.length} 应不少于 6400`);
  for (const b of perBook) assert.ok(b.qs >= 400, `${b.id} 仅 ${b.qs} 题（应 ≥ 400）`);
  assert.equal(meta.total, bank.length);
  const pts = meta.books.reduce((s, b) => s + b.units.reduce((x, u) => x + u.points.length, 0), 0);
  assert.equal(meta.pointsTotal, pts, 'pointsTotal 与各单元知识点数之和不一致');
  assert.ok(pts >= 480, `核心知识点 ${pts} 条`);
});

test('答案分布均衡且无重复题干/选项', () => {
  const dist = [0, 0, 0, 0];
  const stems = new Set();
  for (const q of bank) {
    dist[q.a]++;
    assert.equal(q.o.length, 4);
    assert.equal(new Set(q.o).size, 4, `${q.id} 选项重复`);
    assert.ok(!stems.has(q.q), `题干重复：${q.q}`);
    stems.add(q.q);
    assert.ok(q.e.length >= 8, `${q.id} 解析过短`);
    assert.ok([1, 2, 3].includes(q.lv), `${q.id} 难度非法`);
  }
  for (const n of dist) assert.ok(n / bank.length > 0.2 && n / bank.length < 0.3, `答案分布 ${dist.join('/')}`);
});

test('生成产物与源数据同步（assets/bank.js、assets/meta.js）', () => {
  const bankJs = fs.readFileSync(path.join(ROOT, 'assets', 'bank.js'), 'utf8');
  const metaJs = fs.readFileSync(path.join(ROOT, 'assets', 'meta.js'), 'utf8');
  assert.equal((bankJs.match(/"id":"/g) || []).length, bank.length);
  assert.ok(metaJs.includes(`"total":${bank.length}`));
  assert.ok(metaJs.includes(`"pointsTotal":${meta.pointsTotal}`));
  assert.ok(bankJs.includes('由 tools/build.mjs 自动生成'));
});

test('关键考点抽查：答案与解析一致', () => {
  // 地理：地球大小、地理位置、中国地势、青藏高原
  assert.match(correctText('geo7a-u01-01'), /6371/);
  assert.match(correctText('geo8a-u01-01'), /北温带|海陆兼备/);
  assert.ok(bank.some((q) => q.id.startsWith('geo8b-') && q.e.includes('青藏高原')));
  // 历史：时间线与事件
  assert.ok(bank.some((q) => q.q.includes('鸦片战争') && q.e.includes('半殖民地')));
  assert.ok(bank.some((q) => q.id.startsWith('his8b-') && q.e.includes('小康')));
  assert.ok(bank.some((q) => q.id.startsWith('his9b-') && q.q.includes('联合国')));
  // 道德与法治：宪法、权利、新征程
  assert.ok(bank.some((q) => q.id.startsWith('mor8b-') && q.q.includes('宪法')));
  assert.ok(bank.some((q) => q.id.startsWith('mor9a-') && q.e.includes('高质量发展')));
  assert.ok(bank.some((q) => q.id.startsWith('mor9b-') && q.e.includes('人类命运共同体')));
});

test('每道题的正确答案在选项内且解析非空', () => {
  for (const q of bank) {
    assert.ok(q.a >= 0 && q.a <= 3, `${q.id} 答案下标越界`);
    assert.ok(q.o[q.a] && q.o[q.a].trim().length > 0, `${q.id} 正确答案为空`);
    assert.ok(q.e.trim().length > 0, `${q.id} 解析为空`);
    assert.ok(q.kp && q.ch, `${q.id} 缺少知识点/章节`);
  }
});

test('各册教材版本标注齐全', () => {
  const dir = path.join(ROOT, 'data', 'books');
  for (const id of BOOK_ORDER) {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8'));
    assert.match(raw.edition, /^部编版（20(24|25|26)年版）$/, `${id} 教材版本应为部编版`);
    assert.ok(raw.name && raw.short && raw.subject, `${id} 元信息不完整`);
    assert.equal(raw.id, id);
  }
});
