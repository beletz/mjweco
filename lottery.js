// ==========================================================================
// lottery.js — 🎫 복권 (국민 용돈기입장 → 🎫 나의 복권: 직접 사기 · 증권회사 → 🎫 복권: 산 학생 현황·추첨)
//  🎱 로또: 1~20 중 6개 / 🎟️ 연금복권: 연금복권720+ 방식(조 + 여섯 자리, 보너스)
//  학생은 용돈기입장에서 직접 사고, 증권회사 직원(또는 선생님)이 공을 하나씩 뽑아 추첨합니다. 금액 설정은 선생님만.
//  서버: Code.gs getLottery · buyLotteryTickets · drawLottery · setLotteryConfig
// ==========================================================================
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var won = function (n) { return (Number(n) || 0).toLocaleString() + ' 머니'; };
  var cc = function () { return (typeof _cc !== 'undefined' && _cc) || (typeof _adminCC !== 'undefined' && _adminCC) || ''; };
  var teacher = function () { return typeof _isTeacher !== 'undefined' && _isTeacher === true; };
  var me = function () { return String((typeof _sno !== 'undefined' && _sno) || (teacher() ? '0' : '')); };
  var fail = function (e) { hideLoading(); alert('오류: ' + ((e && e.message) || e)); };

  var game = 'lotto', info = null, cart = [], pick = [], busy = false, justDrew = false;
  var NAME = { lotto: '🎱 로또', pension: '🎟️ 연금복권' };
  var rnd = function (n) { return Math.floor(Math.random() * n); };
  function autoLotto() { var a = []; while (a.length < 6) { var n = 1 + rnd(20); if (a.indexOf(n) < 0) a.push(n); } return a.sort(function (x, y) { return x - y; }); }
  function autoPension() { var s = ''; for (var i = 0; i < 6; i++) s += rnd(10); return { jo: 1 + rnd(5), num: s }; }
  function ball(n, cls) { return '<span class="lot-ball ' + (cls || '') + ' lb' + Math.ceil(Number(n) / 5) + '">' + esc(n) + '</span>'; }
  function digit(d, cls) { return '<span class="lot-digit ' + (cls || '') + '">' + esc(d) + '</span>'; }
  function tText(g, t) {
    if (g === 'lotto') return t.nums.map(function (n) { return ball(n, 'sm'); }).join('');
    return '<span class="lot-jo sm">' + t.jo + '조</span>' + String(t.num).split('').map(function (d) { return digit(d, 'sm'); }).join('');
  }
  function rankLb(r) { return r === 'b' ? '보너스' : r + '등'; }

  // mode: 'desk'(증권회사: 산 학생 현황 · 추첨 · 설정) | 'wallet'(용돈기입장 → 🎫 나의 복권: 직접 사기 · 내 결과)
  var mode = 'desk', boxId = 'lot-body', who = '';
  var canDraw = function () { return teacher() || (typeof hasJob === 'function' && typeof _myJob !== 'undefined' && hasJob(_myJob, '증권회사')); };
  function load(done) {
    if (!cc()) return;
    var box = $(boxId);
    google.script.run.withSuccessHandler(function (r) {
      if (!r || !r.success) { if (box) box.innerHTML = '<div class="empty-msg">복권 정보를 불러오지 못했어요. ' + esc(r && r.msg) + '</div>'; if (done) done(); return; }
      info = r; render(); if (done) done();
    }).withFailureHandler(function (e) { if (done) done(); if (box) box.innerHTML = '<div class="empty-msg">불러오지 못했어요: ' + esc(e.message) + '</div>'; })
      .getLottery(cc(), mode === 'wallet' ? who : '', mode === 'desk');
  }
  window.lotLoad = function () { load(); };
  // 증권회사 → 🎫 복권 탭을 열 때 (stock-market.js stockTab)
  window.lotInit = function () { mode = 'desk'; boxId = 'lot-body'; who = ''; info = null; load(); };
  // 용돈기입장 → 🎫 나의 복권 탭을 열 때 (wallet-tabs.js)
  window.lotLoadWallet = function (id, sno) {
    var box = $(id); if (!box) return;
    if (!sno) { box.innerHTML = '<div class="wt-empty"><div>🙋</div>위에서 학생을 선택하세요.</div>'; return; }
    if (mode !== 'wallet' || who !== String(sno)) { cart = []; pick = []; }
    mode = 'wallet'; boxId = id; who = String(sno); info = null;
    box.innerHTML = '<div class="empty-msg">불러오는 중...</div>';
    load();
  };
  window.lotGame = function (g) {
    game = g; cart = []; pick = [];
    document.querySelectorAll('#lot-games .lot-gtab').forEach(function (t) { t.classList.toggle('act', t.getAttribute('data-g') === g); });
    render();
  };

  function prizeTable(g, c) {
    if (g === 'lotto') {
      var p = [['1등', '6개 모두', c.p1, '1/38,760'], ['2등', '5개', c.p2, '약 0.2%'], ['3등', '4개', c.p3, '약 3.5%'], ['4등', '3개', c.p4, '약 18.8%']];
      return '<table class="lot-ptab"><tr><th>등수</th><th>맞힌 숫자</th><th>당첨금</th><th>확률</th></tr>' + p.map(function (x) { return '<tr><td><b>' + x[0] + '</b></td><td>' + x[1] + '</td><td>' + won(x[2]) + '</td><td>' + x[3] + '</td></tr>'; }).join('') + '</table>';
    }
    var q = [['1등', '조 + 6자리 모두', '매주 ' + won(c.p1Each) + ' × ' + c.p1Times + '회', '1/500만'],
      ['2등', '6자리 (조는 달라요)', '매주 ' + won(c.p2Each) + ' × ' + c.p2Times + '회', '4/500만'],
      ['보너스', '보너스 6자리 (모든 조)', '매주 ' + won(c.bEach) + ' × ' + c.bTimes + '회', '5/500만'],
      ['3등', '끝 5자리', won(c.p3), '약 0.001%'], ['4등', '끝 4자리', won(c.p4), '약 0.009%'], ['5등', '끝 3자리', won(c.p5), '약 0.09%'],
      ['6등', '끝 2자리', won(c.p6), '약 0.9%'], ['7등', '끝 1자리', won(c.p7), '약 9%']];
    return '<table class="lot-ptab"><tr><th>등수</th><th>맞혀야 하는 것</th><th>당첨금</th><th>확률</th></tr>' + q.map(function (x) { return '<tr><td><b>' + x[0] + '</b></td><td>' + x[1] + '</td><td>' + x[2] + '</td><td>' + x[3] + '</td></tr>'; }).join('') + '</table>';
  }

  function drawBoard(g, d) {
    if (g === 'lotto') {
      var h = ''; for (var i = 0; i < 6; i++) h += d && d.nums[i] != null ? ball(d.nums[i], 'big pop') : '<span class="lot-ball big empty">?</span>';
      return '<div class="lot-board">' + h + '</div>';
    }
    var jo = d && d.jo != null ? '<span class="lot-jo big pop">' + d.jo + '조</span>' : '<span class="lot-jo big empty">?조</span>';
    var row = function (s) { var h = ''; for (var i = 0; i < 6; i++) h += s && s[i] != null ? digit(s[i], 'big pop') : '<span class="lot-digit big empty">?</span>'; return h; };
    return '<div class="lot-board"><div class="lot-brow"><small>1등 번호</small>' + jo + row(d && d.num) + '</div><div class="lot-brow"><small>보너스</small><span class="lot-jo big">각조</span>' + row(d && d.bonus) + '</div></div>';
  }

  // 최종 당첨 번호 (로또는 작은 수부터). big=true면 추첨 직후 큰 화면용
  function finalNums(g, r, big) {
    var k = big ? 'huge' : 'big';
    if (g === 'lotto') return '<div class="lot-fnums">' + r.nums.slice().sort(function (a, b) { return a - b; }).map(function (n) { return ball(n, k); }).join('') + '</div>';
    var row = function (lb, jo, num) { return '<div class="lot-flb">' + lb + '</div><div class="lot-fnums"><span class="lot-jo ' + k + '">' + jo + '</span>' + String(num).split('').map(function (d) { return digit(d, k); }).join('') + '</div>'; };
    return row('🥇 1등 번호', r.jo + '조', r.num) + row('🎁 보너스 번호', '각조', r.bonus);
  }
  // 화면에 계속 남는 지난 회차 당첨 번호 (추첨 중에는 숨김)
  function lastHtml(g, x) {
    var r = x.hist[0]; if (x.draw || !r) return '';
    return '<div class="lot-last"><div class="lot-last-t">🏆 ' + r.round + '회 최종 당첨 번호</div>' + finalNums(g, r, false) + '</div>';
  }
  // 추첨이 끝나면 뜨는 큰 화면. 직접 닫을 때까지 남음
  function showFinal(g, r) {
    var h = info && info[g] && info[g].hist.filter(function (y) { return y.round === r.round; })[0], wins = (h && h.winners) || [];
    var ks = g === 'lotto' ? [1, 2, 3, 4] : [1, 2, 'b', 3, 4, 5, 6, 7];
    var d = document.createElement('dialog'); d.className = 'lot-final'; d.setAttribute('aria-label', '최종 당첨 번호');
    d.innerHTML = '<div class="lot-final-t">🎉 ' + NAME[g] + ' ' + r.round + '회 최종 당첨 번호</div>' + finalNums(g, r, true) +
      '<div class="lot-hist-cnt">' + ks.map(function (k) { return '<span' + (r.counts[k] ? ' class="hit"' : '') + '>' + rankLb(k) + ' ' + (r.counts[k] || 0) + '장</span>'; }).join('') + '</div>' +
      (wins.length ? '<div class="lot-final-w">' + wins.map(function (w) { return '<div>🎊 <b>' + rankLb(w.rank) + '</b> ' + esc(w.sno) + '번 ' + esc(w.name) + ' <span>' + (w.prize ? won(w.prize) : '연금') + '</span></div>'; }).join('') + '</div>'
        : '<div class="lot-final-n">' + (Object.keys(r.counts).length ? '당첨금을 지급했어요.' : '이번 회차는 당첨자가 없어요.') + '</div>') +
      '<button type="button" class="sb sb-orange">확인</button>';
    d.querySelector('button').onclick = function () { d.close(); d.remove(); };
    d.addEventListener('close', function () { d.remove(); });
    document.body.appendChild(d); d.showModal();
  }

  function render() {
    var box = $(boxId); if (!box || !info) return;
    box.innerHTML = mode === 'wallet' ? walletHtml() : deskHtml();
    var ps = box.querySelectorAll('.lot-board .pop');
    if (justDrew) { if (ps.length) ps[ps.length - 1].classList.add('new'); justDrew = false; }
    else if (typeof salMotion === 'function') salMotion(box.querySelectorAll('.lot-card'), 10);
  }
  function ruleHtml(g, c) {
    return '<details class="lot-rule"><summary>📋 당첨 규칙과 당첨금</summary>' + prizeTable(g, c) +
      (g === 'pension' ? '<p class="lot-note">💡 1등·2등·보너스는 <b>연금</b>이에요. 당첨된 날 첫 회를 받고, 그다음부터 <b>매주 월요일</b>에 정해진 횟수만큼 받아요. 한 장으로는 가장 큰 상 하나만 받아요.</p>' : '<p class="lot-note">💡 증권회사에서 1~20 중 공 6개를 하나씩 뽑아요. 내 숫자 6개 중 몇 개가 나왔는지로 등수가 정해져요.</p>') + '</details>';
  }

  // ── 학생: 직접 사기 ──
  function walletHtml() {
    var x = info[game], c = info.cfg[game], h = '';
    var remain = Math.max(0, c.maxPer - x.mine.length - cart.length);
    h += '<div class="lot-games lot-wtabs">' + ['lotto', 'pension'].map(function (g) { return '<button type="button" class="lot-gtab' + (g === game ? ' act' : '') + '" onclick="lotGame(\'' + g + '\')">' + NAME[g] + '</button>'; }).join('') + '</div>';
    h += '<div class="lot-body">';
    h += '<div class="sc lot-card"><div class="st">🛒 ' + NAME[game] + ' ' + x.round + '회 사기 <span class="pill">1장 ' + won(c.price) + ' · 1인 ' + c.maxPer + '장까지</span></div>';
    if (!x.open) h += '<div class="lot-closed">⏳ 지금 ' + x.round + '회 추첨 중이라 판매가 마감됐어요. 추첨이 끝나면 다음 회차를 살 수 있어요.</div>';
    else {
      if (game === 'lotto') {
        h += '<div class="lot-help">숫자 <b>6개</b>를 누르거나 <b>🎲 자동</b>을 눌러요.</div><div class="lot-grid">';
        for (var n = 1; n <= 20; n++) h += '<button type="button" class="lot-num lb' + Math.ceil(n / 5) + (pick.indexOf(n) >= 0 ? ' on' : '') + '" onclick="lotToggle(' + n + ')" aria-pressed="' + (pick.indexOf(n) >= 0) + '">' + n + '</button>';
        h += '</div><div class="lot-pick-st">고른 숫자 ' + pick.length + ' / 6</div>';
      } else {
        h += '<div class="lot-help"><b>조</b>(1~5)를 고르고 <b>여섯 자리 숫자</b>를 적거나 <b>🎲 자동</b>을 눌러요.</div>' +
          '<div class="lot-prow"><select id="lot-jo" class="ci" aria-label="조">' + [1, 2, 3, 4, 5].map(function (j) { return '<option value="' + j + '">' + j + '조</option>'; }).join('') + '</select>' +
          '<input id="lot-pnum" class="ci" inputmode="numeric" maxlength="6" placeholder="예: 123456" aria-label="여섯 자리 숫자" oninput="this.value=this.value.replace(/\\D/g,\'\').slice(0,6)"></div>';
      }
      h += '<div class="lot-btns"><button type="button" class="btn btn-outline" onclick="lotAddPick()" ' + (remain ? '' : 'disabled') + '>➕ 이 번호 담기</button>' +
        '<button type="button" class="btn btn-outline" onclick="lotAddAuto()" ' + (remain ? '' : 'disabled') + '>🎲 자동 1장 담기</button></div>';
      h += '<div class="lot-cart-title">🧺 담은 복권 ' + cart.length + '장 <small>(이번 회차에 더 살 수 있는 장수: ' + remain + '장)</small></div>';
      h += cart.length ? '<div class="lot-cart">' + cart.map(function (t, i) { return '<div class="lot-tk">' + tText(game, t) + (t.auto ? '<em>자동</em>' : '') + '<button type="button" class="lot-x" onclick="lotRemove(' + i + ')" aria-label="빼기">✕</button></div>'; }).join('') + '</div>'
        : '<div class="empty-msg" style="padding:10px;">아직 담은 복권이 없어요.</div>';
      h += '<button type="button" class="sb sb-orange lot-buy" onclick="lotBuy()" ' + (cart.length ? '' : 'disabled') + '>🎫 ' + cart.length + '장 사기 (' + won(c.price * cart.length) + ')</button>';
    }
    h += ruleHtml(game, c) + '</div>';
    // 이번 회차 내 복권 + 추첨 상황
    h += '<div class="sc lot-card"><div class="st">🎫 ' + x.round + '회 내 복권 <span class="pill">' + (x.open ? '판매 중' : '추첨 중') + '</span></div>';
    h += x.draw ? drawBoard(game, x.draw) : lastHtml(game, x);
    h += x.mine.length ? '<div class="lot-cart">' + x.mine.map(function (t) { return '<div class="lot-tk">' + tText(game, t) + '</div>'; }).join('') + '</div>' : '<div class="empty-msg" style="padding:10px;">이번 회차에 산 복권이 없어요.</div>';
    var mineHist = x.hist.filter(function (hh) { return hh.mine.length; });
    h += '<div class="lot-cart-title">📜 내 지난 결과</div>' + (mineHist.length ? histHtml(game, mineHist, false) : '<div class="empty-msg" style="padding:10px;">아직 결과가 없어요.</div>');
    if (game === 'pension' && info.ann.length) h += '<div class="lot-cart-title">💰 내가 받는 연금</div>' + annHtml(info.ann, false);
    return h + '</div></div>';
  }

  // ── 증권회사: 산 학생 현황 · 추첨 · 지난 결과 · 설정 ──
  function deskHtml() {
    var x = info[game], c = info.cfg[game], h = '';
    h += '<div class="sc lot-card"><div class="st">🎰 ' + NAME[game] + ' ' + x.round + '회 ' + (x.open ? '판매 중' : '추첨 중') + ' <span class="pill">' + x.sales.length + '명 · ' + x.sold + '장 · ' + won(x.sold * c.price) + '</span></div>';
    h += lastHtml(game, x) + drawBoard(game, x.draw);
    if (canDraw()) {
      h += '<div class="lot-btns"><button type="button" class="sb sb-orange" onclick="lotDraw(false)">' + (game === 'lotto' ? '🎱 공 하나 뽑기' : '🎲 숫자 하나 뽑기') + '</button>' +
        '<button type="button" class="btn btn-outline" onclick="lotDraw(true)">⏩ 남은 것 한 번에</button></div>' +
        '<div class="lot-note">' + (x.draw ? '추첨 중에는 판매가 멈춰요.' : '첫 공을 뽑으면 ' + x.round + '회 판매가 마감돼요.') + ' 마지막 숫자가 나오면 자동으로 당첨금을 줘요.</div>';
    }
    h += ruleHtml(game, c) + '</div>';
    // 산 학생 현황
    h += '<div class="sc lot-card"><div class="st">🧑‍🤝‍🧑 ' + x.round + '회 산 학생 <span class="pill">' + x.sales.length + '명</span></div>';
    h += x.sales.length ? '<div class="lot-buyers">' + x.sales.map(function (s) {
      return '<div class="lot-buyer"><div class="lot-buyer-top"><b>' + esc(s.sno) + '번 ' + esc(s.name) + '</b><span>' + s.count + '장</span></div>' +
        (s.tickets ? '<div class="lot-buyer-tk">' + s.tickets.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' : '') + '</div>';
    }).join('') + '</div>' : '<div class="empty-msg" style="padding:12px;">아직 이번 회차를 산 학생이 없어요.<br>학생들은 국민(용돈기입장) → 🎫 나의 복권에서 직접 사요.</div>';
    h += '</div>';
    h += '<div class="sc lot-card"><div class="st">📜 지난 회차 결과</div>' + histHtml(game, x.hist, true) + '</div>';
    if (game === 'pension' && info.ann.length) h += '<div class="sc lot-card"><div class="st">💰 연금 받는 사람</div>' + annHtml(info.ann, true) + '</div>';
    if (teacher()) h += cfgHtml(game, c);
    return h;
  }

  function histHtml(g, hist, desk) {
    if (!hist.length) return '<div class="empty-msg" style="padding:12px;">아직 추첨한 회차가 없어요.</div>';
    var ks = g === 'lotto' ? [1, 2, 3, 4] : [1, 2, 'b', 3, 4, 5, 6, 7];
    return hist.map(function (r) {
      var nums = g === 'lotto' ? r.nums.map(function (n) { return ball(n, 'sm'); }).join('')
        : '<span class="lot-jo sm">' + r.jo + '조</span>' + r.num.split('').map(function (d) { return digit(d, 'sm'); }).join('') + ' <small>보너스</small> ' + r.bonus.split('').map(function (d) { return digit(d, 'sm'); }).join('');
      var h = '<div class="lot-hist"><div class="lot-hist-top"><b>' + r.round + '회</b> <small>' + new Date(r.at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) + ' · ' + r.sold + '장</small></div><div class="lot-hist-nums">' + nums + '</div>' +
        '<div class="lot-hist-cnt">' + ks.map(function (k) { return '<span' + (r.counts[k] ? ' class="hit"' : '') + '>' + rankLb(k) + ' ' + (r.counts[k] || 0) + '</span>'; }).join('') + '</div>';
      if (desk && r.winners && r.winners.length) h += '<div class="lot-win">' + r.winners.map(function (w) { return '<span>' + rankLb(w.rank) + ' · ' + esc(w.sno) + '번 ' + esc(w.name) + (w.prize ? ' (' + won(w.prize) + ')' : ' (연금)') + '</span>'; }).join('') + '</div>';
      if (!desk && r.mine.length) h += '<div class="lot-mine">' + r.mine.map(function (t) { return '<div class="lot-tk' + (t.rank ? ' win' : '') + '">' + tText(g, t) + '<em>' + (t.rank ? '🎉 ' + rankLb(t.rank) + (t.prize ? ' +' + won(t.prize) : ' 연금') : '꽝') + '</em></div>'; }).join('') + '</div>';
      return h + '</div>';
    }).join('');
  }
  function annHtml(list, withName) {
    return '<div class="lot-ann">' + list.map(function (a) {
      var pct = Math.round(a.paid / a.times * 100);
      return '<div class="lot-ann-row"><div><b>' + (withName ? esc(a.sno) + '번 ' + esc(a.name) + ' · ' : '') + a.round + '회 ' + esc(a.label) + '</b><small>매주 ' + won(a.each) + ' · ' + a.paid + ' / ' + a.times + '회 받음' + (a.next ? ' · 다음 ' + a.next.slice(5).replace('-', '월 ') + '일(월)' : ' · 다 받았어요') + '</small></div>' +
        '<div class="lot-bar"><i style="width:' + pct + '%"></i></div></div>';
    }).join('') + '</div>';
  }
  var CFG = {
    lotto: [['price', '1장 값'], ['maxPer', '1인 최대 장수', '장'], ['p1', '1등 (6개)'], ['p2', '2등 (5개)'], ['p3', '3등 (4개)'], ['p4', '4등 (3개)']],
    pension: [['price', '1장 값'], ['maxPer', '1인 최대 장수', '장'], ['p1Each', '1등 매주'], ['p1Times', '1등 횟수', '회'], ['p2Each', '2등 매주'], ['p2Times', '2등 횟수', '회'],
      ['bEach', '보너스 매주'], ['bTimes', '보너스 횟수', '회'], ['p3', '3등'], ['p4', '4등'], ['p5', '5등'], ['p6', '6등'], ['p7', '7등']]
  };
  function cfgHtml(g, c) {
    return '<details class="sc lot-card lot-cfg"><summary>⚙️ ' + NAME[g] + ' 금액 설정 <small>👑 선생님만 · 저장하면 바로 적용돼요</small></summary><div class="lot-cfg-grid">' +
      CFG[g].map(function (f) { return '<label>' + f[1] + '<span><input type="number" min="0" step="1" id="lot-c-' + f[0] + '" value="' + c[f[0]] + '"> ' + (f[2] || '머니') + '</span></label>'; }).join('') +
      '</div><button type="button" class="sb sb-orange" onclick="lotCfgSave()">💾 설정 저장</button></details>';
  }

  window.lotToggle = function (n) {
    var i = pick.indexOf(n);
    if (i >= 0) pick.splice(i, 1); else if (pick.length < 6) pick.push(n); else return showToast('숫자는 6개까지 고를 수 있어요.');
    render();
  };
  function canAdd() { var c = info.cfg[game]; return c.maxPer - info[game].mine.length - cart.length > 0; }
  window.lotAddPick = function () {
    if (!canAdd()) return alert('이번 회차에 더 살 수 없어요.');
    if (game === 'lotto') {
      if (pick.length !== 6) return alert('숫자 6개를 골라 주세요. (지금 ' + pick.length + '개)');
      cart.push({ nums: pick.slice().sort(function (a, b) { return a - b; }) }); pick = [];
    } else {
      var num = ($('lot-pnum') || {}).value || '';
      if (!/^\d{6}$/.test(num)) return alert('여섯 자리 숫자를 적어 주세요. (예: 042719)');
      cart.push({ jo: Number($('lot-jo').value), num: num });
    }
    render();
  };
  window.lotAddAuto = function () {
    if (!canAdd()) return alert('이번 회차에 더 살 수 없어요.');
    var t = game === 'lotto' ? { nums: autoLotto() } : autoPension(); t.auto = true; cart.push(t); render();
  };
  window.lotRemove = function (i) { cart.splice(i, 1); render(); };
  window.lotBuy = async function () {
    if (mode !== 'wallet' || !who || !cart.length || busy) return;
    var c = info.cfg[game];
    busy = true;
    if (!await uiConfirm('🎫 ' + NAME[game] + ' ' + info[game].round + '회 ' + cart.length + '장 = ' + won(c.price * cart.length) + '\n\n' + (teacher() ? who + '번 학생 ' : '내 ') + '카드에서 빠져요. 살까요?')) { busy = false; return; }
    showLoading();
    var picks = cart.map(function (t) { return game === 'lotto' ? t.nums : { jo: t.jo, num: t.num }; }), auto = cart.filter(function (t) { return t.auto; }).length;
    google.script.run.withSuccessHandler(function (r) {
      busy = false; hideLoading();
      if (!r || !r.success) return alert((r && r.msg) || '사지 못했어요.');
      cart = []; showToast('✅ ' + r.msg.split('\n')[0]); load();
      if (typeof walletRefreshCard === 'function') walletRefreshCard();
    }).withFailureHandler(function (e) { busy = false; fail(e); }).buyLotteryTickets(cc(), me(), who, game, picks, auto);
  };
  window.lotDraw = async function (all) {
    if (busy) return;
    var g = game, x = info[g]; busy = true;
    if (!x.draw && !await uiConfirm('🎰 ' + NAME[game] + ' ' + x.round + '회 추첨을 시작할까요?\n\n팔린 복권 ' + x.sold + '장\n추첨을 시작하면 이번 회차 판매가 마감돼요.')) { busy = false; return; }
    if (all && !await uiConfirm('남은 번호를 한 번에 모두 뽑을까요?\n마지막 번호가 나오면 바로 당첨금을 줘요.')) { busy = false; return; }
    google.script.run.withSuccessHandler(function (r) {
      if (!r || !r.success) { busy = false; if (r && r.stale) load(); return alert((r && r.msg) || '뽑지 못했어요.'); }
      x.draw = r.done ? r.result : r.draw; x.open = false; justDrew = !all; render();
      if (!r.done) { busy = false; return; }
      // 마지막 번호까지 다 찬 번호판을 잠깐 보여 준 뒤 큰 결과 화면
      setTimeout(function () { load(function () { busy = false; showFinal(g, r.result); }); }, 1300);
    }).withFailureHandler(function (e) { busy = false; fail(e); }).drawLottery(cc(), g, all === true, teacher(), me(), x.round);
  };
  window.lotCfgSave = function () {
    var o = {}; CFG[game].forEach(function (f) { o[f[0]] = Number(($('lot-c-' + f[0]) || {}).value); });
    showLoading();
    google.script.run.withSuccessHandler(function (r) {
      hideLoading();
      if (!r || !r.success) return alert((r && r.msg) || '저장하지 못했어요.');
      info.cfg = r.cfg; showToast('✅ ' + r.msg.split('\n')[0]); render();
    }).withFailureHandler(fail).setLotteryConfig(cc(), game, o, teacher());
  };

})();
