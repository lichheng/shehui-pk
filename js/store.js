/* 数据与本地存储：把 assets/bank.js 包装成 PK 命名空间 */
(function (global) {
  'use strict';

  var META = global.__META__ || { total: 0, subjects: [], books: [] };
  var BANK = global.__BANK__ || [];
  var byId = Object.create(null);
  var booksById = Object.create(null);

  META.books.forEach(function (b) { booksById[b.id] = b; });
  BANK.forEach(function (q) { byId[q.id] = q; });

  var K = {
    wrong: 'shpk.v1.wrong',
    stats: 'shpk.v1.stats',
    last: 'shpk.v1.last'
  };

  function lsGet(key, fb) {
    try {
      var s = global.localStorage.getItem(key);
      return s ? JSON.parse(s) : fb;
    } catch (e) { return fb; }
  }
  function lsSet(key, v) {
    try { global.localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 隐私模式等忽略 */ }
  }

  function unitKey(q) { return q.book + '::' + q.unit; }
  function bookOf(q) { return booksById[q.book] || { id: q.book, short: q.book, name: q.book, subject: q.subject }; }
  function unitName(q) { return q.unitName; }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function sample(arr, n) {
    var s = shuffle(arr);
    return n >= s.length || n <= 0 ? s : s.slice(0, n);
  }

  /* ---------- 错题本 ---------- */
  function getWrong() { return lsGet(K.wrong, {}); }
  function wrongAdd(id) {
    var w = getWrong();
    var it = w[id] || { n: 0, ts: 0 };
    it.n += 1; it.ts = Date.now();
    w[id] = it;
    lsSet(K.wrong, w);
  }
  function wrongRemove(id) {
    var w = getWrong();
    if (w[id]) { delete w[id]; lsSet(K.wrong, w); }
  }
  function wrongClear() { lsSet(K.wrong, {}); }
  function wrongIds() {
    return Object.keys(getWrong()).filter(function (id) { return !!byId[id]; });
  }
  function wrongCount() { return wrongIds().length; }

  /* ---------- 累计统计 ---------- */
  function getStats() { return lsGet(K.stats, { answered: 0, correct: 0, byUnit: {} }); }
  function recordAnswer(q, ok) {
    var s = getStats();
    s.answered += 1;
    if (ok) s.correct += 1;
    var k = unitKey(q);
    var u = s.byUnit[k] || { a: 0, c: 0 };
    u.a += 1;
    if (ok) u.c += 1;
    s.byUnit[k] = u;
    lsSet(K.stats, s);
  }

  /* ---------- 上次选择（下次打开自动带出） ---------- */
  function loadLast() { return lsGet(K.last, null); }
  function saveLast(v) { lsSet(K.last, v); }

  function totalPoints() {
    return META.books.reduce(function (s, b) { return s + b.units.reduce(function (x, u) { return x + 1; }, 0); }, 0);
  }

  global.PK = {
    META: META,
    BANK: BANK,
    byId: byId,
    booksById: booksById,
    unitKey: unitKey,
    bookOf: bookOf,
    unitName: unitName,
    shuffle: shuffle,
    sample: sample,
    totalPoints: totalPoints,
    wrong: {
      all: getWrong, add: wrongAdd, remove: wrongRemove, clear: wrongClear,
      ids: wrongIds, count: wrongCount
    },
    stats: { get: getStats, record: recordAnswer },
    last: { load: loadLast, save: saveLast }
  };
})(window);
