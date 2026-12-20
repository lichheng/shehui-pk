/* 初中社会知识 PK · 应用逻辑（视图 / 单人闯关 / 双人 PK / 知识清单 / 错题本） */
(function () {
  'use strict';

  var PK = window.PK, UI = window.UI, META = PK.META, BANK = PK.BANK;
  var $ = UI.$, $$ = UI.$$, esc = UI.esc, LETTERS = UI.LETTERS;
  var VIEWS = ['home', 'setup', 'solo', 'pk', 'result', 'bank', 'wrong'];
  var SUBJ_SHORT = { '地理': '地理', '历史': '历史', '道德与法治': '道法' };

  var sel = { units: {} };          // 选中的单元："bookId::unitIndex" -> true
  var subjectFilter = '全部';
  var setupMode = 'solo';
  var setupCount = 10;
  var solo = null;
  var pk = null;
  var lastResult = null;
  var bankState = { subject: '全部', book: '全部', q: '', open: {} };

  /* ================= 基础工具 ================= */
  function showView(name) {
    VIEWS.forEach(function (v) { $('#view-' + v).classList.toggle('hidden', v !== name); });
    window.scrollTo(0, 0);
  }
  function fmtTime(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    s = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function fmtSec(ms) { return (ms / 1000).toFixed(1) + ' 秒'; }
  function unitKeyOf(bookId, ui) { return bookId + '::' + ui; }
  function bookShort(q) { return PK.bookOf(q).short; }
  function unitLabel(q) { return bookShort(q) + ' · ' + q.unitName; }
  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function highlight(text, kw) {
    var safe = esc(text);
    if (!kw) return safe;
    try { return safe.replace(new RegExp(escRe(esc(kw)), 'gi'), function (m) { return '<mark>' + m + '</mark>'; }); }
    catch (e) { return safe; }
  }
  function stars(lv) { return lv >= 3 ? '★★★' : lv === 2 ? '★★' : '★'; }
  function subjectTag(subject) {
    return '<span class="tag ' + UI.subjClass(subject) + '">' + esc(SUBJ_SHORT[subject] || subject) + '</span>';
  }

  /* ================= 选择模型 ================= */
  function bookState(bookId) {
    var b = PK.booksById[bookId], on = 0;
    b.units.forEach(function (u, i) { if (sel.units[unitKeyOf(bookId, i)]) on++; });
    return on === 0 ? 'off' : (on === b.units.length ? 'on' : 'part');
  }
  function toggleBook(bookId) {
    var b = PK.booksById[bookId], makeOn = bookState(bookId) !== 'on';
    b.units.forEach(function (u, i) {
      var k = unitKeyOf(bookId, i);
      if (makeOn) sel.units[k] = true; else delete sel.units[k];
    });
  }
  function selectOnlyUnit(bookId, ui) {
    sel.units = {};
    sel.units[unitKeyOf(bookId, ui)] = true;
  }
  function selectAllBooks(on) {
    sel.units = {};
    if (!on) return;
    META.books.forEach(function (b) { b.units.forEach(function (u, i) { sel.units[unitKeyOf(b.id, i)] = true; }); });
  }
  function poolQuestions() { return BANK.filter(function (q) { return !!sel.units[PK.unitKey(q)]; }); }
  function selectedCount() { return poolQuestions().length; }
  function targetCount(pool) {
    return setupCount === 'all' ? pool.length : Math.min(setupCount, pool.length);
  }
  function persistSel() {
    PK.last.save({
      units: sel.units,
      count: setupCount,
      mode: setupMode,
      names: [$('#pkNameA').value, $('#pkNameB').value]
    });
  }

  /* ================= 首页 ================= */
  function renderHome() {
    $('#heroStats').innerHTML = [
      ['册', META.books.length],
      ['单元', PK.totalPoints()],
      ['道选择题', BANK.length],
      ['个核心知识点', META.pointsTotal || 0]
    ].map(function (x) { return '<div class="hstat"><b>' + x[1] + '</b><span>' + x[0] + '</span></div>'; }).join('');

    var html = '';
    META.subjects.forEach(function (s) {
      s.books.forEach(function (id) {
        var b = PK.booksById[id];
        html += '<div class="hb-row" data-book="' + esc(b.id) + '" role="button" tabindex="0">' +
          '<span class="hb-sub ' + UI.subjClass(b.subject) + '">' + esc(SUBJ_SHORT[b.subject]) + '</span>' +
          '<span class="hb-name">' + esc(b.name) + ' <small>' + esc(b.edition) + ' · ' + b.units.length + ' 个单元</small></span>' +
          '<span class="hb-count"><b>' + b.count + '</b> 题 →</span></div>';
      });
    });
    $('#homeBooks').innerHTML = html;
    updateWrongBadge();
  }
  function updateWrongBadge() {
    var n = PK.wrong.count();
    var el = $('#wrongBadge');
    el.textContent = n;
    el.classList.toggle('hidden', n === 0);
  }

  /* ================= 设置页 ================= */
  function openSetup(mode) {
    setupMode = mode;
    $('#setupTitle').textContent = mode === 'pk' ? '双人同屏 PK' : '单人闯关';
    $('#setupSub').textContent = mode === 'pk'
      ? '同题不同序，答对 +10 分；先选范围再填名字'
      : '先选书册，再挑单元，选好题数就可以开始';
    $('#setupPlayers').classList.toggle('hidden', mode !== 'pk');
    $('#btn-start').textContent = mode === 'pk' ? '开始对战' : '开始闯关';
    renderSetup();
    showView('setup');
  }

  function renderSetup() {
    // 学科筛选
    var subs = ['全部'].concat(META.subjects.map(function (s) { return s.name; }));
    $('#setupSubjects').innerHTML = subs.map(function (s) {
      return '<button type="button" class="chip subject ' + (s === '全部' ? 'gen' : UI.subjClass(s)) +
        (s === subjectFilter ? ' active' : '') + '" data-subject="' + esc(s) + '">' + esc(s) + '</button>';
    }).join('');

    // 书册
    var books = META.books.filter(function (b) { return subjectFilter === '全部' || b.subject === subjectFilter; });
    $('#setupBooks').innerHTML = books.map(function (b) {
      var st = bookState(b.id);
      return '<button type="button" class="book-card ' + (st === 'on' ? 'on' : st === 'part' ? 'part' : '') + '" data-book="' + esc(b.id) + '">' +
        '<span class="bc-top"><i class="dot ' + UI.subjClass(b.subject) + '"></i>' + esc(SUBJ_SHORT[b.subject]) + ' · ' + esc(b.edition.replace(/（.*?）/g, '')) + '</span>' +
        '<span class="bc-name">' + esc(b.name) + '</span>' +
        '<span class="bc-sub">' + b.units.length + ' 单元 · ' + b.count + ' 题</span>' +
        '<span class="bc-tick">' + UI.icon('check') + '</span></button>';
    }).join('');

    // 单元（只列已选书册）
    var uhtml = '';
    META.books.forEach(function (b) {
      var total = b.units.length, on = 0;
      b.units.forEach(function (u, i) { if (sel.units[unitKeyOf(b.id, i)]) on++; });
      if (!on) return;
      uhtml += '<div class="unit-group"><div class="ug-head">' +
        '<span class="dot ' + UI.subjClass(b.subject) + '"></span>' + esc(b.short) +
        '<span class="ug-count">已选 ' + on + ' / ' + total + ' 单元</span></div><div class="ug-units">';
      b.units.forEach(function (u, i) {
        var k = unitKeyOf(b.id, i), active = !!sel.units[k];
        uhtml += '<button type="button" class="unit-chip ' + (active ? 'on' : '') + '" data-ukey="' + esc(k) + '">' +
          '<i class="uc-box">' + UI.icon('check') + '</i>' + esc(u.name) + ' <small>' + u.count + '题</small></button>';
      });
      uhtml += '</div></div>';
    });
    $('#setupUnits').innerHTML = uhtml;
    $('#setupEmptyHint').classList.toggle('hidden', uhtml !== '');

    // 题数
    var counts = setupMode === 'pk' ? [10, 15, 20] : [10, 15, 20, 30, 'all'];
    if (counts.indexOf(setupCount) === -1) setupCount = 10;
    $('#setupCounts').innerHTML = counts.map(function (c) {
      return '<button type="button" class="seg-btn ' + (c === setupCount ? 'active' : '') + '" data-count="' + c + '">' +
        (c === 'all' ? '全部' : c + ' 题') + '</button>';
    }).join('');

    // 池信息
    var poolArr = poolQuestions(), pool = poolArr.length, n = targetCount(poolArr);
    var info = $('#setupPool');
    if (!pool) info.innerHTML = '还没有选出题目：请先点选书册或单元。';
    else info.innerHTML = '已选 <b>' + pool + '</b> 道可抽，本轮出 <b>' + n + '</b> 道' +
      (setupMode === 'pk' ? '（双方同题、顺序不同）' : '（随机抽取）');
    $('#btn-start').disabled = !pool;
  }

  /* ================= 开始 ================= */
  function startFromSetup() {
    var pool = poolQuestions();
    if (!pool.length) { UI.toast('请先选择书册和单元'); return; }
    var picked = PK.sample(pool, targetCount(pool));
    persistSel();
    if (setupMode === 'pk') {
      var a = ($('#pkNameA').value || '').trim() || '玩家 A';
      var b = ($('#pkNameB').value || '').trim() || '玩家 B';
      startPK(picked, [a, b]);
    } else {
      startSolo(picked, { title: '本轮练习', source: 'normal' });
    }
  }

  /* ================= 单人闯关 ================= */
  function startSolo(list, opt) {
    opt = opt || {};
    solo = {
      list: list, idx: 0, correct: 0, answers: [],
      startTs: Date.now(), qTs: Date.now(), locked: false,
      source: opt.source || 'normal', title: opt.title || '练习'
    };
    showView('solo');
    renderSolo();
  }

  function metaHtml(q) {
    return subjectTag(q.subject) +
      '<span>' + esc(bookShort(q)) + ' · ' + esc(q.unitName) + '</span>' +
      '<span class="tag kp">' + esc(q.kp) + '</span>' +
      '<span>' + esc(q.ch) + '</span>' +
      (q.src ? '<span class="tag src" title="题目来源">' + esc(q.src) + '</span>' : '') +
      '<span title="难度">' + stars(q.lv) + '</span>';
  }

  function optionsHtml(q) {
    return q.o.map(function (o, i) {
      return '<button type="button" class="opt" data-i="' + i + '">' +
        '<span class="ol">' + LETTERS[i] + '</span><span class="ot">' + esc(o) + '</span></button>';
    }).join('');
  }

  function renderSolo() {
    var q = solo.list[solo.idx], n = solo.list.length;
    $('#soloProg').textContent = (solo.idx + 1) + ' / ' + n;
    $('#soloBar').style.width = (solo.idx / n * 100) + '%';
    $('#soloScore').textContent = solo.correct * 10;
    $('#soloMeta').innerHTML = metaHtml(q);
    $('#soloQ').textContent = q.q;
    $('#soloOptions').innerHTML = optionsHtml(q);
    var ab = $('#soloAnswer');
    ab.className = 'answer-box hidden';
    ab.innerHTML = '';
    var next = $('#soloNext');
    next.disabled = true;
    next.textContent = solo.idx === n - 1 ? '查看结果' : '下一题';
    solo.locked = false;
    solo.qTs = Date.now();
  }

  function answerSolo(i) {
    if (!solo || solo.locked) return;
    var q = solo.list[solo.idx];
    var ok = i === q.a;
    solo.locked = true;
    var t = Date.now() - solo.qTs;
    solo.answers.push({ qid: q.id, chosen: i, ok: ok, t: t });
    PK.stats.record(q, ok);
    if (ok) {
      solo.correct++;
      if (solo.source === 'wrong') PK.wrong.remove(q.id);
    } else {
      PK.wrong.add(q.id);
    }
    updateWrongBadge();

    $$('#soloOptions .opt').forEach(function (btn) {
      var bi = Number(btn.dataset.i);
      btn.disabled = true;
      if (bi === q.a) { btn.classList.add('correct'); btn.querySelector('.ol').innerHTML = UI.icon('check'); }
      else if (bi === i) { btn.classList.add('wrong'); btn.querySelector('.ol').innerHTML = UI.icon('cross'); }
      else btn.classList.add('dim');
    });

    var ab = $('#soloAnswer');
    ab.className = 'answer-box ' + (ok ? 'ok' : 'bad');
    ab.innerHTML =
      '<div class="ab-title">' + UI.icon(ok ? 'check' : 'cross') +
      (ok ? '回答正确，+10 分' : '答错了，正确答案是 ' + LETTERS[q.a]) + '</div>' +
      '<div class="ab-exp">' + esc(q.e) + '</div>' +
      '<div class="ab-kp">考点：' + esc(q.kp) + ' · ' + esc(q.ch) + ' · ' + esc(q.subject) + ' ' + esc(bookShort(q)) + '「' + esc(q.unitName) + '」</div>';

    $('#soloScore').textContent = solo.correct * 10;
    $('#soloBar').style.width = ((solo.idx + 1) / solo.list.length * 100) + '%';
    $('#soloNext').disabled = false;
    $('#soloNext').focus({ preventScroll: true });
  }

  function nextSolo() {
    if (!solo || !solo.locked) return;
    if (solo.idx >= solo.list.length - 1) { finishSolo(); return; }
    solo.idx++;
    renderSolo();
  }

  function finishSolo() {
    var total = solo.list.length, correct = solo.correct;
    var data = {
      mode: 'solo',
      title: solo.title,
      source: solo.source,
      list: solo.list,
      answers: solo.answers,
      correct: correct,
      total: total,
      ms: Date.now() - solo.startTs,
      retry: solo.source === 'wrong' ? function () { openWrong(); } : function () { startFromSetup(); },
      againText: solo.source === 'wrong' ? '返回错题本' : '再来一组'
    };
    solo = null;
    showResult(data);
  }

  /* ================= 双人同屏 PK ================= */
  function startPK(list, names) {
    function mk(name, seat) {
      return {
        name: name, seat: seat, order: PK.shuffle(list.map(function (_, i) { return i; })),
        idx: 0, score: 0, correct: 0, answers: [], done: false, locked: false, qTs: 0, totalMs: 0
      };
    }
    pk = { list: list, players: [mk(names[0], 0), mk(names[1], 1)], startTs: Date.now(), finished: false, timer: null };
    pk.players.forEach(function (p) { p.qTs = pk.startTs; });
    showView('pk');
    renderPKPanel(0);
    renderPKPanel(1);
    $('#pkTimer').textContent = '00:00';
    pk.timer = setInterval(function () {
      if (!pk || pk.finished) return;
      $('#pkTimer').textContent = fmtTime(Date.now() - pk.startTs);
    }, 500);
  }

  function renderPKPanel(p) {
    var pl = pk.players[p], n = pk.list.length, box = $('#pkPanel' + p);
    if (pl.done) {
      box.innerHTML =
        '<div class="pk-phead"><div class="pk-pname">' + esc(pl.name) + '</div>' +
        '<div class="pk-pstats"><b>' + pl.score + '</b><small>分</small></div></div>' +
        '<div class="pk-done">已完成 · 答对 ' + pl.correct + ' / ' + n + '</div>' +
        '<p class="pk-wait" style="text-align:center;margin-top:8px">' + (otherDone(p) ? '双方都完成，马上结算…' : '等待对方作答…') + '</p>';
      return;
    }
    var q = pk.list[pl.order[pl.idx]];
    box.innerHTML =
      '<div class="pk-phead"><div class="pk-pname">' + esc(pl.name) + '</div>' +
      '<div class="pk-pstats"><b class="pk-score">' + pl.score + '</b><small>分</small><span class="pk-correct">对 ' + pl.correct + '</span></div></div>' +
      '<div class="pk-pprog"><div class="bar"><i class="pk-bar" style="width:' + (pl.idx / n * 100) + '%"></i></div>' +
      '<span class="pk-wait pk-prog">第 ' + (pl.idx + 1) + ' / ' + n + ' 题</span></div>' +
      '<div class="q-meta">' + metaHtml(q) + '</div>' +
      '<div class="q-text">' + esc(q.q) + '</div>' +
      '<div class="options">' + optionsHtml(q) + '</div>' +
      '<div class="answer-box hidden pk-answer"></div>' +
      '<div class="pk-pfoot"><button type="button" class="btn-primary pk-next" disabled>' +
      (pl.idx === n - 1 ? '完成' : '下一题') + '</button></div>';
    pl.locked = false;
    pl.qTs = Date.now();
  }
  function otherDone(p) { return pk.players[1 - p].done; }

  function pkAnswer(p, i) {
    if (!pk || pk.finished) return;
    var pl = pk.players[p];
    if (pl.done || pl.locked) return;
    var q = pk.list[pl.order[pl.idx]];
    var ok = i === q.a;
    var t = Date.now() - pl.qTs;
    pl.locked = true;
    pl.totalMs += t;
    pl.answers.push({ qid: q.id, chosen: i, ok: ok, t: t });
    PK.stats.record(q, ok);
    if (ok) { pl.score += 10; pl.correct++; } else { PK.wrong.add(q.id); }
    updateWrongBadge();

    var box = $('#pkPanel' + p);
    $$('.opt', box).forEach(function (btn) {
      var bi = Number(btn.dataset.i);
      btn.disabled = true;
      if (bi === q.a) { btn.classList.add('correct'); btn.querySelector('.ol').innerHTML = UI.icon('check'); }
      else if (bi === i) { btn.classList.add('wrong'); btn.querySelector('.ol').innerHTML = UI.icon('cross'); }
      else btn.classList.add('dim');
    });
    var ab = $('.pk-answer', box);
    ab.className = 'answer-box pk-answer ' + (ok ? 'ok' : 'bad');
    ab.innerHTML = '<div class="ab-title">' + UI.icon(ok ? 'check' : 'cross') +
      (ok ? '答对，+10 分' : '答错，正确答案是 ' + LETTERS[q.a]) + '</div>' +
      '<div class="ab-exp">' + esc(q.e) + '</div>';
    $('.pk-score', box).textContent = pl.score;
    $('.pk-correct', box).textContent = '对 ' + pl.correct;
    $('.pk-bar', box).style.width = ((pl.idx + 1) / pk.list.length * 100) + '%';
    var nb = $('.pk-next', box);
    nb.disabled = false;
    nb.focus({ preventScroll: true });
  }

  function pkNext(p) {
    if (!pk || pk.finished) return;
    var pl = pk.players[p];
    if (pl.done || !pl.locked) return;
    if (pl.idx >= pk.list.length - 1) {
      pl.done = true;
      renderPKPanel(p);
      if (pk.players[0].done && pk.players[1].done) {
        pk.finished = true;
        clearInterval(pk.timer);
        setTimeout(finishPK, 450);
      } else {
        renderPKPanel(1 - p);
      }
      return;
    }
    pl.idx++;
    renderPKPanel(p);
  }

  function finishPK() {
    if (!pk) return;
    var ps = pk.players, n = pk.list.length;
    var winner = -1;
    if (ps[0].score !== ps[1].score) winner = ps[0].score > ps[1].score ? 0 : 1;
    else if (ps[0].totalMs !== ps[1].totalMs) winner = ps[0].totalMs < ps[1].totalMs ? 0 : 1;
    var data = {
      mode: 'pk',
      list: pk.list,
      players: ps.map(function (p) {
        return { name: p.name, score: p.score, correct: p.correct, answers: p.answers, totalMs: p.totalMs };
      }),
      total: n,
      ms: Date.now() - pk.startTs,
      winner: winner,
      retry: function () { startFromSetup(); },
      againText: '再来一局'
    };
    pk = null;
    showResult(data);
  }

  /* ================= 结算 ================= */
  function showResult(data) {
    lastResult = data;
    $('#btn-again').textContent = data.againText || '再来一组';
    if (data.mode === 'solo') renderResultSolo(data); else renderResultPK(data);
    showView('result');
  }

  function heroComment(acc) {
    if (acc >= 0.9) return '太稳了，基本功很扎实！';
    if (acc >= 0.75) return '不错，再巩固几处就满分';
    if (acc >= 0.6) return '基础还行，错题要回看';
    return '别急，先把错题过一遍';
  }

  function unitBreakdown(pairs) {
    // pairs: [{q, ok}] → 按单元聚合
    var map = {}, order = [];
    pairs.forEach(function (x) {
      var k = PK.unitKey(x.q);
      if (!map[k]) { map[k] = { name: unitLabel(x.q), subj: x.q.subject, c: 0, a: 0 }; order.push(k); }
      map[k].a++;
      if (x.ok) map[k].c++;
    });
    return order.map(function (k) { return map[k]; });
  }
  function renderUnitRows(rows) {
    return rows.map(function (r) {
      var pct = r.a ? Math.round(r.c / r.a * 100) : 0;
      return '<div class="unit-row"><div class="ur-name">' + subjectTag(r.subj) + ' ' + esc(r.name) + '</div>' +
        '<div class="ur-num">' + r.c + ' / ' + r.a + '（' + pct + '%）</div>' +
        '<div class="ur-bar"><i style="width:' + pct + '%"></i></div></div>';
    }).join('') || '<p class="muted">本轮没有可统计的单元</p>';
  }

  function renderResultSolo(d) {
    var acc = d.total ? d.correct / d.total : 0;
    var pct = Math.round(acc * 100);
    var wrongCount = d.total - d.correct;
    $('#resultHero').innerHTML =
      '<div class="rh-kicker">单人闯关 · 本轮结果</div>' +
      '<div class="rh-title">' + esc(heroComment(acc)) + '</div>' +
      '<div class="rh-sub">' + esc(d.title || '练习') + ' · 共 ' + d.total + ' 题 · 用时 ' + fmtTime(d.ms) + '</div>' +
      '<div class="rh-scores">' +
      '<div class="rh-side' + (acc >= 0.75 ? ' win' : '') + '"><b>' + pct + '%</b><span>正确率</span></div>' +
      '<div class="rh-side"><b>' + (d.correct * 10) + '</b><span>得分</span></div>' +
      '</div>';
    $('#resultSummary').innerHTML = '<div class="sum-grid">' +
      '<div class="sum-cell"><b>' + d.correct + '</b><span>答对</span></div>' +
      '<div class="sum-cell"><b>' + d.total + '</b><span>总题数</span></div>' +
      '<div class="sum-cell"><b>' + pct + '%</b><span>正确率</span></div>' +
      '<div class="sum-cell"><b>' + fmtTime(d.ms) + '</b><span>用时</span></div>' +
      '</div>' +
      '<p class="sum-note">' + (wrongCount ? '本轮有 ' + wrongCount + ' 道错题，已自动收进错题本；答对一次即可移出。' : '全部答对，漂亮！') + '</p>';

    var pairs = d.answers.map(function (a) { return { q: PK.byId[a.qid], ok: a.ok }; });
    $('#resultUnits').innerHTML = renderUnitRows(unitBreakdown(pairs));

    var detail = '<details class="detail-group" open><summary>逐题回顾（含你的答案与解析）<span>共 ' + d.total + ' 题</span></summary>';
    d.answers.forEach(function (a, i) {
      var q = PK.byId[a.qid];
      detail += '<div class="dq"><div class="dq-q">' + (i + 1) + '. ' + esc(q.q) + '</div>' +
        '<div class="dq-line"><span>你的答案：<span class="' + (a.ok ? 'ok' : 'bad') + '">' + LETTERS[a.chosen] + '</span></span>' +
        '<span>正确答案：<span class="ok">' + LETTERS[q.a] + '</span></span>' +
        '<span>用时 ' + fmtSec(a.t) + '</span>' +
        '<span>' + esc(bookShort(q)) + ' · ' + esc(q.unitName) + '</span></div>' +
        '<div class="dq-e">解析：' + esc(q.e) + '</div></div>';
    });
    detail += '</details>';
    $('#resultDetail').innerHTML = detail;
  }

  function renderResultPK(d) {
    var a = d.players[0], b = d.players[1];
    var w = d.winner;
    var heroTitle = w < 0 ? '势均力敌，平局！' : esc(d.players[w].name) + ' 获胜！';
    $('#resultHero').innerHTML =
      '<div class="rh-kicker">双人同屏 PK · 对战结果</div>' +
      '<div class="rh-title">' + heroTitle + '</div>' +
      '<div class="rh-sub">共 ' + d.total + ' 题 · 全场用时 ' + fmtTime(d.ms) +
      (w < 0 ? '' : ' · 同分时用时短者胜') + '</div>' +
      '<div class="rh-scores">' +
      '<div class="rh-side' + (w === 0 ? ' win' : '') + '"><b>' + a.score + '</b><span>' + esc(a.name) + ' · 答对 ' + a.correct + '</span></div>' +
      '<div class="rh-sub">VS</div>' +
      '<div class="rh-side' + (w === 1 ? ' win' : '') + '"><b>' + b.score + '</b><span>' + esc(b.name) + ' · 答对 ' + b.correct + '</span></div>' +
      '</div>';

    function pct(x) { return d.total ? Math.round(x.correct / d.total * 100) : 0; }
    $('#resultSummary').innerHTML = '<div class="sum-grid">' +
      '<div class="sum-cell"><b>' + a.score + '</b><span>' + esc(a.name) + ' 得分</span></div>' +
      '<div class="sum-cell"><b>' + pct(a) + '%</b><span>' + esc(a.name) + ' 正确率</span></div>' +
      '<div class="sum-cell"><b>' + b.score + '</b><span>' + esc(b.name) + ' 得分</span></div>' +
      '<div class="sum-cell"><b>' + pct(b) + '%</b><span>' + esc(b.name) + ' 正确率</span></div>' +
      '<div class="sum-cell"><b>' + a.correct + '/' + d.total + '</b><span>' + esc(a.name) + ' 答对</span></div>' +
      '<div class="sum-cell"><b>' + fmtTime(a.totalMs) + '</b><span>' + esc(a.name) + ' 答题用时</span></div>' +
      '<div class="sum-cell"><b>' + b.correct + '/' + d.total + '</b><span>' + esc(b.name) + ' 答对</span></div>' +
      '<div class="sum-cell"><b>' + fmtTime(b.totalMs) + '</b><span>' + esc(b.name) + ' 答题用时</span></div>' +
      '</div><p class="sum-note">' + (w < 0 ? '双方得分与用时完全相同，握手言和。' : '规则：答对 +10 分；同分比答题总用时，用时短者胜。') + '错题已自动收进错题本。</p>';

    var pairs = [];
    d.players.forEach(function (p) { p.answers.forEach(function (x) { pairs.push({ q: PK.byId[x.qid], ok: x.ok }); }); });
    $('#resultUnits').innerHTML = renderUnitRows(unitBreakdown(pairs));

    // 逐题对照：按题目在 list 中的顺序
    var byQ = {};
    d.players.forEach(function (p, pi) { p.answers.forEach(function (x) { (byQ[x.qid] = byQ[x.qid] || [])[pi] = x; }); });
    var detail = '<details class="detail-group"><summary>逐题对照（点击展开）<span>共 ' + d.total + ' 题</span></summary>';
    d.list.forEach(function (q, i) {
      var ans = byQ[q.id] || [];
      detail += '<div class="dq"><div class="dq-q">' + (i + 1) + '. ' + esc(q.q) + '</div>' +
        '<div class="dq-line"><span>正确答案：<span class="ok">' + LETTERS[q.a] + '</span></span>' +
        '<span>' + esc(bookShort(q)) + ' · ' + esc(q.unitName) + '</span><span>考点：' + esc(q.kp) + '</span></div>' +
        '<div class="dq-pair">' + d.players.map(function (p, pi) {
          var x = ans[pi];
          return '<div class="dq"><h4>' + esc(p.name) + '</h4>' +
            (x ? '<div class="dq-line"><span>选 <span class="' + (x.ok ? 'ok' : 'bad') + '">' + LETTERS[x.chosen] + '</span></span><span>' + (x.ok ? '+10 分' : '0 分') + '</span><span>' + fmtSec(x.t) + '</span></div>'
              : '<div class="dq-line"><span class="muted">未作答</span></div>') + '</div>';
        }).join('') + '</div>' +
        '<div class="dq-e">解析：' + esc(q.e) + '</div></div>';
    });
    detail += '</details>';
    $('#resultDetail').innerHTML = detail;
  }

  /* ================= 知识清单 ================= */
  function openBank(opts) {
    opts = opts || {};
    if (opts.book) { bankState.book = opts.book; }
    renderBank();
    showView('bank');
  }

  function renderBank() {
    var subs = ['全部'].concat(META.subjects.map(function (s) { return s.name; }));
    $('#bankSubjects').innerHTML = subs.map(function (s) {
      return '<button type="button" class="chip subject ' + (s === '全部' ? 'gen' : UI.subjClass(s)) +
        (s === bankState.subject ? ' active' : '') + '" data-subject="' + esc(s) + '">' + esc(s) + '</button>';
    }).join('');
    var books = META.books.filter(function (b) { return bankState.subject === '全部' || b.subject === bankState.subject; });
    if (bankState.book !== '全部' && !books.some(function (b) { return b.id === bankState.book; })) bankState.book = '全部';
    $('#bankBooks').innerHTML = '<button type="button" class="chip ' + (bankState.book === '全部' ? 'active' : '') + '" data-book="全部">全部书册</button>' +
      books.map(function (b) {
        return '<button type="button" class="chip ' + (bankState.book === b.id ? 'active' : '') + '" data-book="' + esc(b.id) + '">' + esc(b.short) + '</button>';
      }).join('');

    var kw = bankState.q.trim();
    var html = '';
    books.forEach(function (b) {
      if (bankState.book !== '全部' && bankState.book !== b.id) return;
      b.units.forEach(function (u, ui) {
        var uk = unitKeyOf(b.id, ui);
        var unitQs = BANK.filter(function (q) { return q.book === b.id && q.unit === ui; });
        var matchUnit = !kw;
        var hitQs = [];
        if (kw) {
          var kl = kw.toLowerCase();
          if (u.name.toLowerCase().indexOf(kl) !== -1) matchUnit = true;
          if (u.points.some(function (p) { return p.toLowerCase().indexOf(kl) !== -1; })) matchUnit = true;
          hitQs = unitQs.filter(function (q) {
            return (q.q + q.kp + q.o.join('') + q.e).toLowerCase().indexOf(kl) !== -1;
          });
          if (hitQs.length) matchUnit = true;
        }
        if (!matchUnit) return;
        var open = kw ? true : !!bankState.open[uk];
        html += '<div class="bk-unit ' + (open ? 'open' : '') + '" data-ukey="' + esc(uk) + '" data-book="' + esc(b.id) + '" data-ui="' + ui + '">' +
          '<div class="bk-head" data-toggle="' + esc(uk) + '" role="button" tabindex="0">' +
          '<span class="bk-tag tag ' + UI.subjClass(b.subject) + '">' + esc(b.short) + '</span>' +
          '<span>' + esc(u.name) + '</span>' +
          '<span class="bk-meta">' + u.points.length + ' 个考点 · ' + u.count + ' 题 <span class="arrow">▶</span></span></div>' +
          '<div class="bk-body">' +
          '<ul class="bk-points">' + u.points.map(function (p) { return '<li>' + highlight(p, kw) + '</li>'; }).join('') + '</ul>' +
          (kw && hitQs.length ? '<div class="bk-qmatch"><b>相关题目（' + hitQs.length + ' 道）</b>' + hitQs.slice(0, 6).map(function (q) {
            return '<span>' + highlight(q.q, kw) + '</span>';
          }).join('') + '</div>' : '') +
          '<div class="bk-actions"><button type="button" class="btn-primary" data-practice="' + esc(uk) + '">练这个单元（' + unitQs.length + ' 题）</button></div>' +
          '</div></div>';
      });
    });
    $('#bankList').innerHTML = html || '<div class="empty-state"><div class="es-big">没有找到相关内容</div><div>换个关键词试试，例如“季风”“改革开放”“民法典”。</div></div>';
  }

  function practiceUnit(uk) {
    var parts = uk.split('::'), bookId = parts[0], ui = Number(parts[1]);
    var qs = BANK.filter(function (q) { return q.book === bookId && q.unit === ui; });
    if (!qs.length) return;
    var b = PK.booksById[bookId];
    startSolo(PK.shuffle(qs), { title: b.short + ' · ' + b.units[ui].name, source: 'unit' });
  }

  /* ================= 错题本 ================= */
  function openWrong() {
    renderWrong();
    showView('wrong');
  }

  function renderWrong() {
    var ids = PK.wrong.ids();
    var all = PK.wrong.all();
    var qs = BANK.filter(function (q) { return ids.indexOf(q.id) !== -1; });
    if (!qs.length) {
      $('#wrongBody').innerHTML = '<div class="card"><div class="empty-state"><div class="es-big">错题本还是空的</div>' +
        '<div>去单人闯关或双人 PK 里练两组，答错的题会自动出现在这里。</div></div></div>';
      return;
    }
    var html = '<div class="card"><div class="wrong-head"><h3>共 ' + qs.length + ' 道错题</h3>' +
      '<div class="wrong-actions"><button type="button" class="btn-primary" id="btn-wrong-retry">重练全部错题</button>' +
      '<button type="button" class="btn-secondary" id="btn-wrong-clear">清空错题本</button></div></div>' +
      '<p class="muted small" style="margin-top:8px">重练时答对即移出；再次答错会继续保留并累计次数。</p></div>';
    html += '<div class="card">';
    qs.forEach(function (q) {
      html += '<div class="wq" data-qid="' + esc(q.id) + '"><div class="wq-meta">' + subjectTag(q.subject) +
        '<span>' + esc(bookShort(q)) + ' · ' + esc(q.unitName) + '</span>' +
        '<span class="tag kp">' + esc(q.kp) + '</span><span>' + esc(q.ch) + '</span>' +
        '<span>错 ' + ((all[q.id] && all[q.id].n) || 1) + ' 次</span></div>' +
        '<div class="wq-q">' + esc(q.q) + '</div><div class="wq-opts">' + q.o.map(function (o, i) {
          return '<span class="' + (i === q.a ? 'right' : '') + '">' + LETTERS[i] + '. ' + esc(o) + (i === q.a ? ' ✔' : '') + '</span>';
        }).join('') + '</div>' +
        '<div class="wq-e">解析：' + esc(q.e) + '</div>' +
        '<div class="wq-remove"><button type="button" class="link-btn" data-remove="' + esc(q.id) + '">移出错题本</button></div></div>';
    });
    html += '</div>';
    $('#wrongBody').innerHTML = html;
  }

  /* ================= 事件绑定 ================= */
  function bind() {
    // 首页
    $('#btn-mode-solo').addEventListener('click', function () { openSetup('solo'); });
    $('#btn-mode-pk').addEventListener('click', function () { openSetup('pk'); });
    $('#btn-open-bank').addEventListener('click', function () { openBank(); });
    $('#btn-open-wrong').addEventListener('click', openWrong);
    $('#btn-toggle-note').addEventListener('click', function () {
      var body = $('#homeNote'), hidden = body.classList.toggle('hidden');
      this.textContent = hidden ? '展开' : '收起';
    });
    $('#btn-toggle-home-books').addEventListener('click', function () {
      var box = $('#homeBooks'), hidden = box.classList.toggle('hidden');
      this.textContent = hidden ? '展开' : '收起';
    });
    $('#homeBooks').addEventListener('click', function (e) {
      var row = e.target.closest('.hb-row');
      if (!row) return;
      sel.units = {};
      var b = PK.booksById[row.dataset.book];
      b.units.forEach(function (u, i) { sel.units[unitKeyOf(b.id, i)] = true; });
      subjectFilter = b.subject;
      openSetup('solo');
    });

    // 设置页
    $('#setupBack').addEventListener('click', function () { showView('home'); });
    $$('[data-home]').forEach(function (b) { b.addEventListener('click', function () { showView('home'); }); });
    $('#setupSubjects').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      subjectFilter = c.dataset.subject; renderSetup();
    });
    $('#setupBooks').addEventListener('click', function (e) {
      var c = e.target.closest('.book-card'); if (!c) return;
      toggleBook(c.dataset.book); renderSetup();
    });
    $('#setupUnits').addEventListener('click', function (e) {
      var c = e.target.closest('.unit-chip'); if (!c) return;
      var k = c.dataset.ukey;
      if (sel.units[k]) delete sel.units[k]; else sel.units[k] = true;
      renderSetup();
    });
    $('#btn-books-all').addEventListener('click', function () { selectAllBooks(true); renderSetup(); });
    $('#btn-books-none').addEventListener('click', function () { selectAllBooks(false); renderSetup(); });
    $('#btn-units-all').addEventListener('click', function () {
      // 把所有“已选书册”（有任一单元被选中的书）的单元全部勾上
      META.books.forEach(function (b) {
        var has = b.units.some(function (u, i) { return !!sel.units[unitKeyOf(b.id, i)]; });
        if (has) b.units.forEach(function (u, i) { sel.units[unitKeyOf(b.id, i)] = true; });
      });
      renderSetup();
    });
    $('#btn-units-none').addEventListener('click', function () { sel.units = {}; renderSetup(); });
    $('#setupCounts').addEventListener('click', function (e) {
      var b = e.target.closest('.seg-btn'); if (!b) return;
      setupCount = b.dataset.count === 'all' ? 'all' : Number(b.dataset.count);
      renderSetup();
    });
    $('#btn-start').addEventListener('click', startFromSetup);

    // 单人
    $('#soloOptions').addEventListener('click', function (e) {
      var b = e.target.closest('.opt'); if (!b || b.disabled) return;
      answerSolo(Number(b.dataset.i));
    });
    $('#soloNext').addEventListener('click', nextSolo);
    $('#soloQuit').addEventListener('click', function () {
      if (!solo) { showView('home'); return; }
      if (!solo.answers.length) { solo = null; showView('home'); return; }
      UI.confirm({ title: '退出本轮练习？', text: '已经作答的题目不会计入本轮结果（错题仍保留在错题本）。', okText: '退出', danger: true })
        .then(function (yes) { if (yes) { solo = null; showView('home'); } });
    });

    // 双人 PK
    $('#pkArena').addEventListener('click', function (e) {
      var panel = e.target.closest('.pk-panel'); if (!panel) return;
      var p = panel.id === 'pkPanel0' ? 0 : 1;
      var opt = e.target.closest('.opt');
      if (opt && !opt.disabled) { pkAnswer(p, Number(opt.dataset.i)); return; }
      var nb = e.target.closest('.pk-next');
      if (nb && !nb.disabled) pkNext(p);
    });
    $('#pkQuit').addEventListener('click', function () {
      if (!pk) { showView('home'); return; }
      UI.confirm({ title: '退出对战？', text: '当前分数不会保存。', okText: '退出', danger: true }).then(function (yes) {
        if (yes && pk) { clearInterval(pk.timer); pk = null; showView('home'); }
      });
    });

    // 结算
    $('#btn-again').addEventListener('click', function () {
      if (lastResult && lastResult.retry) lastResult.retry();
    });
    $('#btn-result-home').addEventListener('click', function () { showView('home'); });

    // 知识清单
    $('#bankSubjects').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      bankState.subject = c.dataset.subject; bankState.book = '全部'; renderBank();
    });
    $('#bankBooks').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      bankState.book = c.dataset.book; renderBank();
    });
    var searchTimer = null;
    $('#bankSearch').addEventListener('input', function () {
      var v = this.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { bankState.q = v; renderBank(); }, 160);
    });
    $('#bankList').addEventListener('click', function (e) {
      var pr = e.target.closest('[data-practice]');
      if (pr) { practiceUnit(pr.dataset.practice); return; }
      var hd = e.target.closest('[data-toggle]');
      if (hd) { bankState.open[hd.dataset.toggle] = !bankState.open[hd.dataset.toggle]; renderBank(); }
    });
    $('#bankList').addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('bk-head')) { e.preventDefault(); e.target.click(); }
    });

    // 错题本
    $('#wrongBody').addEventListener('click', function (e) {
      if (e.target.id === 'btn-wrong-retry') {
        var ids = PK.wrong.ids();
        var qs = BANK.filter(function (q) { return ids.indexOf(q.id) !== -1; });
        if (!qs.length) { UI.toast('错题本是空的'); return; }
        startSolo(PK.shuffle(qs), { title: '错题重练', source: 'wrong' });
        return;
      }
      if (e.target.id === 'btn-wrong-clear') {
        UI.confirm({ title: '清空错题本？', text: '所有已收录的错题都会被移除，且无法恢复。', okText: '清空', danger: true })
          .then(function (yes) { if (yes) { PK.wrong.clear(); renderWrong(); updateWrongBadge(); UI.toast('错题本已清空'); } });
        return;
      }
      var rm = e.target.closest('[data-remove]');
      if (rm) { PK.wrong.remove(rm.dataset.remove); renderWrong(); updateWrongBadge(); }
    });

    // 键盘：单人模式下 1-4 / A-D 选答案，Enter / 空格 下一题
    document.addEventListener('keydown', function (e) {
      if (!solo || $('#view-solo').classList.contains('hidden')) return;
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      var k = e.key.toUpperCase();
      if (!solo.locked) {
        var idx = -1;
        if (/^[1-4]$/.test(k)) idx = Number(k) - 1;
        else if (/^[A-D]$/.test(k)) idx = ['A', 'B', 'C', 'D'].indexOf(k);
        if (idx >= 0) { e.preventDefault(); answerSolo(idx); }
      } else if (k === 'ENTER' || k === ' ') {
        e.preventDefault(); nextSolo();
      }
    });

    // 首页题库说明默认收起
    $('#homeNote').classList.add('hidden');
  }

  function init() {
    $('#ico-solo').innerHTML = UI.icon('solo');
    $('#ico-pk').innerHTML = UI.icon('pk');
    $('#ico-bank').innerHTML = UI.icon('bank');
    $('#ico-wrong').innerHTML = UI.icon('wrong');

    // 恢复上次选择
    var last = PK.last.load();
    if (last && last.units) {
      Object.keys(last.units).forEach(function (k) {
        var parts = k.split('::'), b = PK.booksById[parts[0]];
        if (b && Number(parts[1]) >= 0 && Number(parts[1]) < b.units.length) sel.units[k] = true;
      });
      if (last.count) setupCount = last.count;
      if (last.mode === 'pk') setupMode = 'pk';
      if (last.names && last.names.length === 2) { $('#pkNameA').value = last.names[0] || ''; $('#pkNameB').value = last.names[1] || ''; }
    }

    bind();
    renderHome();
    showView('home');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
