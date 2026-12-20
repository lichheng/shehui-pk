// 扩充工具：把题量不足的书册补到每册 TARGET（默认 410）题
// 做法：从每单元的“核心知识点（points）”与“题目解析（e）”中提取事实陈述句（真命题），
//       再用 否定/数字变异 生成语义明确的错误陈述（假命题），最后按 中考“组合型选择题”
//       （①②③④ 四选组合：正向选正确组合 / 逆向选错误组合）重新组题。
// 约束：新题不复制原题题干；题干全库唯一；解析只引用 ①②③④，不引用 A/B/C/D 项；
//       每题 4 个选项互不相同，答案位置随机。
// 用法：node tools/expand-400.mjs [target] [--dry] [--sample]
// 该脚本可重复执行：已达标（>= target）的书册会跳过。
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, BOOK_ORDER, checkBook } from './bank.mjs';

const TARGET = Number(process.argv.find((x) => /^\d+$/.test(x)) || 410);
const DRY = process.argv.includes('--dry');
const SHOW_SAMPLE = process.argv.includes('--sample');
const DIR = path.join(ROOT, 'data', 'books');

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261220);
const ri = (n) => Math.floor(rnd() * n);
const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const NUM = ['①', '②', '③', '④'];

// ---------- 分句与真假陈述 ----------
const BAD = /以上|上述|下列|该项|本题|题意|题中|题干|选项|材料|图中|表中|漫画|右图|左图|下图|上图|图像|组合|[\u2460-\u2468]|？|\?|正确答案|课本原文|第\d+页|才是|而非|而不是|本题考查|答案解析|解析|作者|据此|＝|=|两地|甲地|乙地|丙地|丁地|甲图|乙图|甲项|乙项|丙项|丁项|甲乙|乙丙/;
const BAD_START = /^(综合判断|综上|由此|而|但|但是|因此|所以|故而|从而|可见|故|并|也|还|既|又|不仅|而且|同时|其中|据|由于|因为|这|那|它|他|其|此|说明|表明|反映|体现|该)/;
const NEGW = /[不没无非勿]|避免|防止|禁止|未必/;
const CONNECT = /因此|所以|故而|从而|可见|不但|而且|不仅|既|不管|无论|只有|只要|除非|即使|哪怕/;
const VERBS = ['包括', '属于', '位于', '标志', '说明', '表明', '体现', '反映', '形成', '建立', '创立', '诞生', '出现', '发明', '发现', '开始', '结束', '完成', '实行', '推行', '实施', '颁布', '通过', '规定', '确定', '主张', '提出', '强调', '坚持', '代表', '意味', '导致', '造成', '引起', '促进', '推动', '阻碍', '加速', '象征', '具有', '组成', '分为', '称为', '叫做', '有利于', '有助于', '取决于', '适应', '符合', '维护', '保护', '尊重', '保障', '履行', '享有', '行使', '承担', '参与', '决定', '影响', '弘扬', '传承', '培育', '践行', '产生', '提高', '增强', '扩大', '减少', '增加', '发展', '改变', '掌握', '学会', '树立', '养成', '珍视', '认识到'];

function splitClauses(text) {
  const t = String(text).replace(/\r/g, '').replace(/\n+/g, '。');
  const out = [];
  for (let c of t.split(/[。；;]/)) {
    c = c.trim().replace(/^[（(]?\d+[)）.、]\s*/, '').replace(/^[①②③④⑤]\s*/, '');
    if (c.length < 8 || c.length > 52) continue;
    if (!/^[\u4e00-\u9fa5“（(]/.test(c)) continue;
    if (!/[\u4e00-\u9fa5]{6,}/.test(c)) continue;
    if (BAD.test(c) || BAD_START.test(c)) continue;
    out.push(c);
  }
  return out;
}

/** 生成一个与真命题语义相反的假命题；失败返回 null */
const STATIC_VERBS = ['属于', '位于', '包括', '具有', '标志', '意味', '象征', '代表', '符合', '适应', '取决于', '有利于', '有助于'];
const NOMINAL_VERBS = ['标志', '象征', '代表', '基础', '核心', '关键', '保障', '前提', '动力', '目标', '任务', '途径', '方式', '方法', '原则', '要求', '地位', '作用', '条件', '经验'];
const NOUN_AFTER = ['中', '性', '者', '力', '权', '期', '阶段', '水平', '过程', '前景', '方向', '模式', '道路', '目标', '任务', '要求', '成果', '成就', '问题', '挑战', '因素', '作用', '地位', '能力', '条件', '经验', '方法', '差距', '观念', '意识', '体系', '格局', '机制', '战略', '理念', '精神', '文化', '传统', '制度', '速度', '质量', '方式', '空间', '环境'];
const REJECT_PREV = '的地得相很太极更最快速迅持续显着著大广泛深入勤劳勤高度充分严格共同同时始终直经曾明确已正将即为成作只仅常往往通常';
function negate(cl) {
  if (NEGW.test(cl) || CONNECT.test(cl)) return null;
  // 1) 判断动词“是” → “不是”（“就是/都是/也是…”整体改为“并不是”）
  for (let i = 0; i < cl.length; i++) {
    if (cl[i] !== '是') continue;
    const prev = cl[i - 1] || ''; const next = cl[i + 1] || '';
    if ('就都也正便才只总还'.includes(prev)) return cl.slice(0, i - 1) + '并不是' + cl.slice(i + 1);
    if ('但可于是要若凡而'.includes(prev)) continue;
    if (next === '否' || next === '的') continue;
    return cl.slice(0, i) + '不是' + cl.slice(i + 1);
  }
  // 2) 能愿动词 / 常用搭配的否定（避免出现“要并不…”这类病句）
  const MODALS = [
    [/需要/, '不需要'], [/必须/, '不必'], [/应该/, '不应该'], [/应当/, '不应当'],
    [/可以/, '不可以'], [/能够/, '不能够'], [/学会/, '没有学会'],
    [/(?<![主重次概只不必须纪纲摘想])要(?![求点素领害冲道旨务么紧])/, '不要'],
    [/(?<![可功技效性本智])能(?![源力耐量手])/, '不能'],
    [/(?<![机社聚开大省际误约相领])会(?![议见员场合展谈])/, '不会'],
    [/(?<![对适反供响相效回])应(?![用对响有该当变届试邀急验])/, '不应'],
  ];
  let mi = -1, mlen = 0, mrep = '';
  for (const [re, rep] of MODALS) {
    const m = cl.match(re);
    if (m && (mi < 0 || m.index < mi)) { mi = m.index; mlen = m[0].length; mrep = rep; }
  }
  if (mi >= 0) return cl.slice(0, mi) + mrep + cl.slice(mi + mlen);
  // 3) 实义动词（静态动词用“并不”，动作动词用“并没有”）
  let best = -1, bv = '';
  for (const v of VERBS) {
    if (['分为', '组成', '形成', '学会'].includes(v)) continue;
    let i = cl.indexOf(v);
    while (i > 0) {
      const prev = cl[i - 1]; const after = cl.slice(i + v.length);
      let bad = REJECT_PREV.includes(prev);
      if ('划转变成组构'.includes(prev) && '分成为作'.includes(v[0])) bad = true;
      if ('为成作'.includes(prev) && NOMINAL_VERBS.includes(v)) bad = true;
      if (!STATIC_VERBS.includes(v) && NOUN_AFTER.some((x) => after.startsWith(x))) bad = true;
      if (!bad) break;
      i = cl.indexOf(v, i + 1);
    }
    if (i > 0 && (best < 0 || i < best)) { best = i; bv = v; }
  }
  if (best > 0) {
    const prev = cl[best - 1];
    const after = cl.slice(best + bv.length);
    if ('会能可应要须敢肯愿'.includes(prev)) return cl.slice(0, best - 1) + '不' + cl.slice(best - 1);
    if (STATIC_VERBS.includes(bv)) return cl.slice(0, best) + '并不' + bv + after;
    return cl.slice(0, best) + '并没有' + bv + (after.startsWith('了') ? after.slice(1) : after);
  }
  // 4) 数字变异（避开经纬度、区间等“改了仍可能为真”的表述）
  const nums = [...cl.matchAll(/\d+(?:\.\d+)?/g)];
  if (nums.length && !/[°—]/.test(cl)) {
    const pick = nums[ri(nums.length)];
    const v = pick[0];
    const pos = ri(v.length);
    const old = Number(v[pos]);
    let nv = (old + 1 + ri(8)) % 10;
    if (nv === old) nv = (old + 1) % 10;
    const nd = v.split(''); nd[pos] = String(nv);
    const rep = nd.join('');
    if (rep !== v && !/^0\d/.test(rep)) return cl.slice(0, pick.index) + rep + cl.slice(pick.index + v.length);
  }
  return null;
}

function bigrams(s) {
  const g = new Map();
  for (let i = 0; i < s.length - 1; i++) {
    const b = s.slice(i, i + 2);
    if (/[\u4e00-\u9fa5]{2}/.test(b)) g.set(b, (g.get(b) || 0) + 1);
  }
  return g;
}
function nearestQ(clause, qs) {
  const cg = bigrams(clause);
  let best = qs[0], score = -1;
  for (const q of qs) {
    const tg = bigrams(q.kp + q.kp + q.q + q.o.join('') + q.e);
    let s = 0;
    for (const [b, n] of cg) if (tg.has(b)) s += Math.min(n, tg.get(b));
    if (s > score) { score = s; best = q; }
  }
  return best;
}

// 单元陈述池：T 真命题、F 假命题
function buildPool(unit, qs) {
  const seen = new Map(); // text -> entry
  const addT = (t, kp, ch) => {
    if (seen.has(t)) return;
    seen.set(t, { t, truth: true, kp, ch, used: 0 });
  };
  for (const p of unit.points) {
    for (const c of splitClauses(p)) {
      const q = nearestQ(c, qs);
      addT(c, q.kp, q.ch);
    }
  }
  for (const q of qs) for (const c of splitClauses(q.e)) addT(c, q.kp, q.ch);

  // 生成假命题
  const F = [];
  for (const e of [...seen.values()]) {
    const n = negate(e.t);
    if (!n || n === e.t) continue;
    if (seen.has(n)) continue; // 与真命题或既有句子冲突
    if (F.some((x) => x.t === n)) continue;
    F.push({ t: n, truth: false, kp: e.kp, ch: e.ch, used: 0 });
  }
  const T = [...seen.values()];
  return { T, F };
}

function pickLow(pool, n) {
  if (pool.length < n) return null;
  // 使用次数越少越优先：先按 used 升序，再在前 60% 且 used 不超过 min+2 的范围内随机
  const sorted = pool.slice().sort((a, b) => a.used - b.used);
  const cap = sorted[Math.min(sorted.length - 1, Math.max(n, Math.floor(sorted.length * 0.6)))].used;
  let cand = sorted.filter((x) => x.used <= Math.max(cap, sorted[0].used + 2));
  if (cand.length < n) cand = sorted;
  // 优先从 used 低的一半里挑
  const lowHalf = cand.slice(0, Math.max(n, Math.ceil(cand.length / 2)));
  const src = lowHalf.length >= n ? lowHalf : cand;
  const out = [];
  for (let k = 0; k < n; k++) out.push(src.splice(ri(src.length), 1)[0]);
  return out;
}

const POS_LEAD = [
  '下列叙述中，正确的是',
  '下列关于教材知识的说法中，正确的是',
  '以下表述中，正确的是',
  '对下列说法判断正确的是',
  '下列观点中，正确的是',
  '下列整理的学习笔记中，正确的是',
];
const NEG_LEAD = [
  '下列叙述中，错误的是',
  '下列关于教材知识的说法中，错误的是',
  '以下表述中，错误的是',
  '下列观点中，错误的是',
  '下列整理的学习笔记中，错误的是',
];

const keyOf = (s) => s.replace(/\s+/g, '');
const pairList = ['①②', '①③', '①④', '②③', '②④', '③④'];
const S = (arr) => arr.map((c, i) => `${NUM[i]} ${c.t}`).join('\n');

function makeQuestion(T, F, type) {
  let nt, nf, wantWrong; // wantWrong: 问“错误”的组合
  if (type === 'A') { nt = 2; nf = 2; wantWrong = false; }
  else if (type === 'B') { nt = 1; nf = 3; wantWrong = false; }
  else if (type === 'C') { nt = 3; nf = 1; wantWrong = true; }
  else { nt = 2; nf = 2; wantWrong = true; }
  const ts = pickLow(T, nt); const fs = pickLow(F, nf);
  if (!ts || !fs) return null;
  const chosen = shuffle([...ts, ...fs]);
  const tIdx = [], fIdx = [];
  chosen.forEach((c, i) => (c.truth ? tIdx : fIdx).push(i));
  const trueKey = tIdx.map((i) => NUM[i]).join('');
  const falseKey = fIdx.map((i) => NUM[i]).join('');
  const answerKey = wantWrong ? falseKey : trueKey;

  let options = null;
  if (nt === 2 || (wantWrong && nf === 2)) {
    if (answerKey.length === 2) {
      const wrong = shuffle(pairList.filter((p) => p !== answerKey)).slice(0, 3);
      options = shuffle([answerKey, ...wrong]);
    }
  }
  if (!options) options = shuffle(NUM.slice()); // 只有一个正确 / 错误项：单项
  const a = options.indexOf(answerKey);
  if (a < 0) return null;

  const lead = (wantWrong ? NEG_LEAD : POS_LEAD)[ri((wantWrong ? NEG_LEAD : POS_LEAD).length)];
  const stem = lead + '\n' + S(chosen);
  const okPart = `${trueKey}符合教材表述`;
  const badPart = `${falseKey}存在知识性错误`;
  const e = wantWrong
    ? `${okPart}，${badPart}，符合题意。故选${answerKey}。`
    : `${okPart}，${badPart}。故选${answerKey}。`;
  const focal = chosen[(wantWrong ? fIdx[0] : tIdx[0])];
  const q = { ch: focal.ch, kp: focal.kp, q: stem, o: options, a, e, lv: type === 'B' ? 1 : 2 };
  const sig = (wantWrong ? 'W|' : 'R|') + chosen.map((c) => c.t).sort().join('|') + '#' + answerKey;
  return { q, sig, chosen };
}

function main() {
  const books = BOOK_ORDER.map((id) => JSON.parse(fs.readFileSync(path.join(DIR, `${id}.json`), 'utf8')));
  const usedStems = new Set();
  for (const b of books) for (const u of b.units) for (const q of u.qs) usedStems.add(keyOf(q.q));
  const usedSigs = new Set();
  const samples = [];
  const report = [];

  for (const b of books) {
    const before = b.units.reduce((s, u) => s + u.qs.length, 0);
    if (before >= TARGET) { report.push(`${b.id}: ${before}（已达标，跳过）`); continue; }
    const need = TARGET - before;
    const U = b.units.length;
    const base = Math.floor(need / U);
    let rem = need - base * U;
    const added = [];
    const short = [];

    for (let ui = 0; ui < U; ui++) {
      const u = b.units[ui];
      const qs = u.qs.slice(); // 此时尚未追加新题
      const pool = buildPool(u, qs);
      const quota = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      let made = 0, tries = 0;
      while (made < quota && tries < quota * 200 + 4000) {
        tries++;
        const roll = rnd();
        const type = roll < 0.32 ? 'A' : roll < 0.50 ? 'B' : roll < 0.72 ? 'C' : 'D';
        const item = makeQuestion(pool.T, pool.F, type);
        if (!item) continue;
        const k = keyOf(item.q.q);
        if (usedStems.has(k) || usedSigs.has(item.sig)) continue;
        usedStems.add(k); usedSigs.add(item.sig);
        item.chosen.forEach((c) => c.used++);
        u.qs.push(item.q);
        if (samples.length < 24 && rnd() < 0.05) samples.push([b.id, type, item.q]);
        made++;
      }
      added.push(made);
      if (made < quota) short.push(`U${ui + 1}缺${quota - made}(T${pool.T.length}/F${pool.F.length})`);
    }

    const errs = checkBook(b, `${b.id}.json`);
    if (errs.length) {
      console.error(`✗ ${b.id} 校验失败 ${errs.length} 项，未写入：\n  ` + errs.slice(0, 10).join('\n  '));
      continue;
    }
    if (!DRY) fs.writeFileSync(path.join(DIR, `${b.id}.json`), JSON.stringify(b, null, 2) + '\n', 'utf8');
    const after = b.units.reduce((s, u) => s + u.qs.length, 0);
    report.push(`${DRY ? '[dry] ' : ''}${b.id}: ${before} → ${after}（+${after - before}） 各单元 +${added.join('/')}${short.length ? '  !!未达标: ' + short.join('；') : ''}`);
  }
  console.log(report.join('\n'));
  if (SHOW_SAMPLE) {
    for (const [id, type, q] of samples.slice(0, 10)) {
      console.log(`\n==== ${id} [${type}] kp=${q.kp} ch=${q.ch}\n${q.q}\n` + q.o.map((x, i) => `${i === q.a ? '*' : ' '}${'ABCD'[i]}. ${x}`).join('\n') + `\n解析：${q.e}`);
    }
  }
}

main();
