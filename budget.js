// ==========================================================================
// budget.js — 🗳️ 국고 예산 투표 (#81)
//  선생님: 마스터 → 🗳️ 예산 투표 (투표 열기 → 제안 확인 → 투표 → 개표 → 국고 쓰기)
//  학생:   국민(용돈기입장) → 🗳️ 예산 투표 (제안하기 · 투표하기 · 결과 보기)
//  서버: Code.gs getBudgetAdmin · getMyBudget · startBudget · addBudgetItem · withdrawBudgetItem ·
//        reviewBudgetItem · setBudgetStage · voteBudget · spendBudget · deleteBudgetRound
// ==========================================================================
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var E = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var won = function (n) { return (Number(n) || 0).toLocaleString() + ' 머니'; };
  var cc = function () { return (typeof _cc !== 'undefined' && _cc) || (typeof _adminCC !== 'undefined' && _adminCC) || ''; };
  var teacher = function () { return typeof _isTeacher !== 'undefined' && _isTeacher === true; };
  var fail = function (m) { return '<div class="empty-msg">불러오지 못했어요: ' + E(m) + '</div>'; };
  var COLORS = ['#2563EB', '#DB2777', '#059669', '#D97706', '#7C3AED', '#0891B2', '#DC2626', '#4D7C0F'];
  var run = function (after) {   // 바꾸는 일: 결과를 알리고 화면을 새로 불러옴
    if (typeof showLoading === 'function') showLoading();
    return google.script.run.withSuccessHandler(function (r) {
      if (typeof hideLoading === 'function') hideLoading();
      alert((r && r.msg) || '처리하지 못했어요.');
      if (r && r.success) after();
    }).withFailureHandler(function (e) { if (typeof hideLoading === 'function') hideLoading(); alert('오류: ' + e.message); });
  };

  // ── 선생님·학생이 함께 쓰는 조각 ──
  function steps(stage) {
    var list = [['propose', '💡', '제안'], ['vote', '🗳️', '투표'], ['result', '🎉', '개표'], ['done', '🏛️', '국고 쓰기']], now = -1;
    list.forEach(function (s, i) { if (s[0] === stage) now = i; });
    return '<div class="bud-steps">' + list.map(function (s, i) { return '<div class="bud-step' + (i === now ? ' now' : i < now ? ' old' : '') + '"' + (i === now ? ' aria-current="step"' : '') + '><span>' + s[1] + '</span>' + s[2] + '</div>'; }).join('') + '</div>';
  }
  function hero(r, bal) {
    return '<div class="bud-hero"><div class="bud-ti">' + E(r.title) + (r.runoff ? ' <em>결선 투표</em>' : '') + '</div>' +
      '<div class="bud-money"><span>🏛️ 우리 반 국고 <b>' + won(bal) + '</b></span><span>🎯 이번 예산 <b>' + won(r.limit) + '까지</b></span></div></div>' + steps(r.stage);
  }
  function turnout(r) {
    var p = r.total ? Math.round(r.voted / r.total * 100) : 0;
    return '<div class="bud-turn"><div>투표한 사람 <b>' + r.voted + '명</b> / ' + r.total + '명 (' + p + '%)</div><div class="bud-bar"><i style="width:' + Math.min(100, p) + '%"></i></div></div>';
  }
  function result(r) {
    var list = r.items.filter(function (x) { return x.st === 'ok' && !x.out; }).sort(function (a, b) { return b.votes - a.votes; }), sum = list.reduce(function (a, x) { return a + x.votes; }, 0);
    var h = '<div class="bud-res">' + list.map(function (x) {
      var p = sum ? Math.round(x.votes / sum * 100) : 0, win = r.top.indexOf(x.id) > -1;
      return '<div class="bud-r' + (win ? ' win' : '') + '"><div class="bud-r-h"><span>' + (win ? '👑 ' : '') + E(x.name) + '<small>' + won(x.cost) + ' · 제안: ' + E(x.by) + '</small></span><b>' + x.votes + '표 <small>' + p + '%</small></b></div>' +
        '<div class="bud-bar"><i style="width:' + p + '%"></i></div></div>';
    }).join('') + '</div>';
    return (r.top.length > 1 ? '<div class="bud-tie">🤝 1등이 <b>' + r.top.length + '개</b>로 똑같아요!</div>' : '') + h;
  }
  function history(list, admin) {
    if (!list.length) return admin ? '<div class="empty-msg">아직 끝난 투표가 없어요.</div>' : '';
    return '<div class="bud-hist">' + list.map(function (x) {
      return '<div class="bud-h"><span class="bud-h-i">' + (x.cost > 0 ? '🏛️' : '🐷') + '</span><span class="bud-h-t"><b>' + E(x.name) + '</b><small>' + E(x.title) + ' · ' + E(x.date) + ' · ' + x.voters + '명 중 ' + x.votes + '표 · 제안: ' + E(x.by) + '</small></span><span class="bud-h-c">' + (x.cost > 0 ? '-' + won(x.cost) : '모아 두기') + '</span>' +
        (admin ? '<button class="btn btn-outline btn-sm" onclick="budDel(\'' + E(x.id) + '\')" aria-label="기록 지우기">🗑️</button>' : '') + '</div>';
    }).join('') + '</div>';
  }

  // ======================================================================
  // 🗳️ 마스터 → 예산 투표
  // ======================================================================
  var A = null, stopWatch = null, timer = null;
  var panelOn = function () { var p = $('md-budget'); return !!p && p.classList.contains('act') && p.offsetParent !== null; };
  window.loadBudgetAdmin = function (quiet) {
    var box = $('bud-box'); if (!box) return;
    if (quiet !== true) box.innerHTML = '<div class="sc"><div class="empty-msg">불러오는 중...</div></div>';
    google.script.run.withSuccessHandler(function (r) {
      if (!r || !r.success) { if (quiet !== true) box.innerHTML = '<div class="sc">' + fail(r && r.msg) + '</div>'; return; }
      A = r; renderAdmin(); watchVotes();
    }).withFailureHandler(function (e) { if (quiet !== true) box.innerHTML = '<div class="sc">' + fail(e.message) + '</div>'; }).getBudgetAdmin(cc(), teacher());
  };
  // 투표하는 동안에는 투표한 사람 수가 바로 바뀜
  function watchVotes() {
    var on = A.round && A.round.stage === 'vote' && panelOn();
    if (!on) { if (stopWatch) { stopWatch(); stopWatch = null; } return; }
    if (stopWatch || typeof ssmWatchSheets !== 'function') return;
    stopWatch = ssmWatchSheets(cc(), ['BudgetVotes'], function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (panelOn()) loadBudgetAdmin(true); else if (stopWatch) { stopWatch(); stopWatch = null; } }, 600);
    });
  }
  function renderAdmin() {
    var r = A.round, h = '<div class="sc"><div class="st">🗳️ 국고 예산 투표</div>';
    if (!r) h += '<div class="info-box">💡 세금과 기부로 모인 국고를 <b>어디에 쓸지 학생들이 정해요.</b> 제안을 받고, 비밀투표를 하고, 가장 많은 표를 받은 일에 국고를 써요.</div>' + vStart();
    else h += hero(r, A.balance) + ({ propose: vPropose, vote: vVote, result: vResult }[r.stage])(r) +
      '<div class="bud-cancel"><button class="btn btn-outline btn-sm" onclick="budStage(\'cancel\')">투표 없던 일로 하기</button></div>';
    h += '</div><div class="sc"><div class="st">📚 지난 투표</div>' + history(A.history, true) + '</div>';
    $('bud-box').innerHTML = h;
  }
  function vStart() {
    var m = new Date().getMonth() + 1;
    if (A.balance < 1) return '<div class="wt-empty"><div>🏛️</div>국고에 돈이 없어요. 세금이나 기부가 모이면 투표를 열 수 있어요.</div>';
    return '<div class="bud-money"><span>🏛️ 우리 반 국고 <b>' + won(A.balance) + '</b></span></div><div class="bud-form">' +
      '<label class="wide">투표 이름<input type="text" id="bud-title" maxlength="40" value="' + m + '월 우리 반 국고 쓰기"></label>' +
      '<label>쓸 수 있는 예산 (머니)<input type="number" id="bud-limit" min="1" max="' + A.balance + '" inputmode="numeric" value="' + Math.max(1, Math.floor(A.balance / 2)) + '"></label>' +
      '<label>한 사람이 낼 수 있는 제안<select id="bud-per">' + [1, 2, 3, 4, 5].map(function (n) { return '<option value="' + n + '">' + n + '개</option>'; }).join('') + '</select></label>' +
      '<button class="bud-big" onclick="budStart()">💡 제안 받기 시작</button></div>';
  }
  function itemForm(t) {
    return '<div class="bud-form"><label class="wide">무엇을 하고 싶나요?<input type="text" id="bud-name" maxlength="30" placeholder="예: 다 같이 영화 보는 날"></label>' +
      '<label>필요한 돈 (머니)<input type="number" id="bud-cost" min="' + (t ? 0 : 1) + '" inputmode="numeric" placeholder="예: 3000"></label>' +
      '<label class="wide">왜 우리 반에 좋을까요?<input type="text" id="bud-why" maxlength="80" placeholder="예: 모두가 함께 즐길 수 있어요"></label>' +
      '<button class="bud-big" onclick="' + (t ? 'budAdd()' : 'budPropose()') + '">' + (t ? '➕ 후보 넣기' : '💡 제안하기') + '</button></div>';
  }
  function vPropose(r) {
    var wait = r.items.filter(function (x) { return x.st === 'wait'; }).length, ok = r.items.filter(function (x) { return x.st === 'ok'; }).length;
    var ST = { wait: '⏳ 확인 전', ok: '✅ 후보', no: '🚫 뺌' };
    var h = '<div class="asm-sec">💡 들어온 제안 ' + r.items.length + '개 <small>후보 ' + ok + '개 · 확인 전 ' + wait + '개</small><button class="btn btn-outline btn-sm" onclick="loadBudgetAdmin()">🔄 새로고침</button></div>';
    h += r.items.length ? '<div class="bud-list">' + r.items.map(function (x) {
      return '<div class="bud-it ' + x.st + '"><span class="bud-st">' + ST[x.st] + '</span><span class="bud-it-t"><b>' + E(x.name) + '</b><small>' + E(x.by) + (x.why ? ' · ' + E(x.why) : '') + '</small></span>' +
        '<button class="bud-cost" onclick="budCost(\'' + x.id + '\')" title="금액 고치기">' + won(x.cost) + ' ✏️</button>' +
        (x.st !== 'ok' ? '<button class="btn btn-green btn-sm" onclick="budReview(\'' + x.id + '\',\'ok\')">후보로</button>' : '') +
        (x.st !== 'no' ? '<button class="btn btn-outline btn-sm" onclick="budReview(\'' + x.id + '\',\'no\')">빼기</button>' : '') + '</div>';
    }).join('') + '</div>' : '<div class="empty-msg">아직 제안이 없어요. 학생은 국민 → 🗳️ 예산 투표에서 제안해요.</div>';
    h += '<details class="bud-more"><summary>➕ 선생님이 후보 넣기</summary><div class="asm-note">🐷 "쓰지 않고 모아 두기"를 0으로 넣으면 저축도 후보가 돼요.</div>' + itemForm(true) + '</details>';
    return h + '<button class="bud-big go" onclick="budStage(\'vote\')"' + (ok < 2 ? ' disabled' : '') + '>🗳️ 후보 ' + ok + '개로 투표 시작</button>' + (ok < 2 ? '<div class="bud-hint">후보가 2개 이상 있어야 해요.</div>' : '');
  }
  // 투표한 학생 · 안 한 학생 (선생님 화면에만)
  function voters(r) {
    var chip = function (s) { return '<span><b>' + E(s.no) + '</b> ' + E(s.name) + '</span>'; };
    return '<div class="bud-who"><div class="asm-sec">✅ 투표한 학생 ' + r.did.length + '명 <small>🔒 선생님에게만 보여요</small></div>' +
      (r.did.length ? '<div class="bud-names">' + r.did.map(chip).join('') + '</div>' : '<div class="bud-hint">아직 투표한 학생이 없어요.</div>') +
      (r.left.length ? '<div class="asm-sec">⬜ 투표하지 않은 학생 ' + r.left.length + '명</div><div class="bud-names no">' + r.left.map(chip).join('') + '</div>' : '<div class="bud-all">🎊 모두 투표했어요!</div>') + '</div>';
  }
  function vVote(r) {
    return turnout(r) + '<div class="asm-note">🔒 비밀투표예요. 표 수는 개표할 때 처음 보이고, 누가 무엇을 골랐는지는 선생님도 볼 수 없어요.</div>' +
      '<div class="bud-chips">' + r.items.filter(function (x) { return x.st === 'ok' && !x.out; }).map(function (x) { return '<span>' + E(x.name) + ' <b>' + won(x.cost) + '</b></span>'; }).join('') + '</div>' +
      voters(r) +
      '<div class="bud-btns"><button class="btn btn-outline" onclick="loadBudgetAdmin()">🔄 새로고침</button><button class="bud-big go" onclick="budStage(\'result\')">🎉 투표 끝내고 개표</button></div>';
  }
  function vResult(r) {
    var tie = r.top.length > 1, win = r.items.filter(function (x) { return r.top.indexOf(x.id) > -1; });
    return turnout(r) + result(r) + voters(r) + '<div class="bud-btns">' + (tie ? '<button class="bud-big go" onclick="budStage(\'runoff\')">🔁 동점 후보로 결선 투표</button>' : '') +
      win.map(function (x) { return '<button class="' + (tie ? 'btn btn-outline' : 'bud-big go') + '" onclick="budSpend(\'' + x.id + '\')">🏛️ ' + (tie ? '"' + E(x.name) + '" 고르기' : x.cost > 0 ? '국고에서 ' + won(x.cost) + ' 쓰기' : '이대로 확정하기') + '</button>'; }).join('') + '</div>';
  }
  window.budStart = function () {
    run(loadBudgetAdmin).startBudget(cc(), JSON.stringify({ title: $('bud-title').value, limit: $('bud-limit').value, per: $('bud-per').value }), teacher());
  };
  var readItem = function () { return JSON.stringify({ name: $('bud-name').value, cost: $('bud-cost').value, why: $('bud-why').value }); };
  window.budAdd = function () { run(loadBudgetAdmin).addBudgetItem(cc(), '', readItem(), true); };
  window.budReview = function (id, act) { run(loadBudgetAdmin).reviewBudgetItem(cc(), id, act, '', teacher()); };
  window.budCost = function (id) {
    var x = A.round.items.filter(function (y) { return y.id === id; })[0]; if (!x) return;
    uiPrompt('"' + x.name + '"에 필요한 돈을 적어 주세요. (' + won(A.round.limit) + '까지)', String(x.cost)).then(function (v) {
      if (v == null) return; run(loadBudgetAdmin).reviewBudgetItem(cc(), id, 'cost', String(v).replace(/[,\s]/g, ''), teacher());
    });
  };
  window.budStage = function (to) {
    var r = A.round, wait = r.items.filter(function (x) { return x.st === 'wait'; }).length;
    var q = { vote: '투표를 시작할까요?\n시작하면 후보를 더 바꿀 수 없어요.' + (wait ? '\n\n⚠️ 아직 확인하지 않은 제안 ' + wait + '개는 후보에서 빠져요.' : ''),
      result: '투표를 끝내고 개표할까요?' + (r.left && r.left.length ? '\n\n⚠️ 아직 투표하지 않은 학생이 ' + r.left.length + '명 있어요.' : ''),
      runoff: '동점 후보로 결선 투표를 할까요?\n지금까지의 표는 지우고 모두 다시 투표해요.',
      cancel: '이 투표를 없던 일로 할까요?\n제안과 표가 모두 지워지고 되돌릴 수 없어요.' }[to];
    uiConfirm(q).then(function (y) { if (y) run(loadBudgetAdmin).setBudgetStage(cc(), to, teacher()); });
  };
  window.budSpend = function (id) {
    var x = A.round.items.filter(function (y) { return y.id === id; })[0]; if (!x) return;
    uiConfirm('"' + x.name + '" 확정할까요?\n' + (x.cost > 0 ? '국고에서 ' + won(x.cost) + ' 사용해요.\n(국고 ' + A.balance.toLocaleString() + ' → ' + won(A.balance - x.cost) + ')' : '국고를 쓰지 않고 모아 둬요.')).then(function (y) { if (y) run(loadBudgetAdmin).spendBudget(cc(), id, teacher()); });
  };
  window.budDel = function (id) { uiConfirm('이 투표 기록을 지울까요?\n국고에서 쓴 돈은 돌아오지 않아요.').then(function (y) { if (y) run(loadBudgetAdmin).deleteBudgetRound(cc(), id, teacher()); }); };

  // ======================================================================
  // 🗳️ 국민 → 예산 투표
  // ======================================================================
  var M = null, meNo = '', pick = '';
  window.budLoadWallet = function (sno) {
    var box = $('wt-budget-box'); if (!box) return;
    if (!sno) { box.innerHTML = '<div class="wt-empty"><div>🙋</div>위에서 학생을 선택하세요.</div>'; return; }
    meNo = String(sno); pick = '';
    box.innerHTML = '<div class="empty-msg">불러오는 중...</div>';
    google.script.run.withSuccessHandler(function (r) {
      if (meNo !== String(sno)) return;   // 그사이 다른 학생을 골랐으면 버림
      if (!r || !r.success) { box.innerHTML = fail(r && r.msg); return; }
      M = r; renderMine(); badge(r);
    }).withFailureHandler(function (e) { box.innerHTML = fail(e.message); }).getMyBudget(cc(), meNo);
  };
  // 아직 투표하지 않은 학생에게 탭에 "투표!" 표시
  function badge(r) { var b = $('wt-budget-badge'); if (b) b.style.display = r && r.round && r.round.stage === 'vote' && !r.round.me && !teacher() ? '' : 'none'; }
  window.budBadge = function (sno) {
    badge(null); if (!sno || teacher()) return;
    google.script.run.withSuccessHandler(badge).withFailureHandler(function () {}).getMyBudget(cc(), String(sno));
  };
  function renderMine() {
    var r = M.round, h = '';
    if (teacher()) h += '<div class="asm-note">👀 학생 화면 미리보기예요. 제안과 투표는 학생이 직접 해요. 진행은 마스터 → 🗳️ 예산 투표에서 하세요.</div>';
    if (!r) h += '<div class="wt-empty"><div>🗳️</div>지금은 열린 투표가 없어요.<br>우리 반 국고에는 <b>' + won(M.balance) + '</b> 있어요.</div>';
    else {
      h += hero(r, M.balance);
      if (r.stage === 'propose') h += sPropose(r);
      else if (r.stage === 'vote') h += r.me ? '<div class="bud-done"><div>🗳️</div><b>투표를 마쳤어요!</b><span>선생님이 개표하면 결과를 볼 수 있어요.</span></div>' + turnout(r) : sVote(r);
      else h += turnout(r) + result(r);
    }
    if (M.history.length) h += '<div class="wt-sub" style="margin-top:22px;"><span>📚 우리가 정한 국고 사용</span></div>' + history(M.history, false);
    $('wt-budget-box').innerHTML = h;
  }
  function sPropose(r) {
    var mine = r.items.filter(function (x) { return x.mine; }), ok = r.items.filter(function (x) { return x.st === 'ok' && !x.mine; }), left = r.per - mine.length;
    var ST = { wait: '⏳ 선생님 확인 전', ok: '✅ 후보가 됐어요', no: '🚫 이번에는 빠졌어요' };
    var h = '<div class="asm-sec">💡 국고로 무엇을 하면 좋을까요?</div>';
    h += teacher() ? '' : left > 0 ? itemForm(false) + '<div class="bud-hint">' + left + '개 더 제안할 수 있어요.</div>' : '<div class="bud-hint">제안을 모두 냈어요. 투표가 시작되면 다시 오세요!</div>';
    if (mine.length) h += '<div class="asm-sec">🙋 내 제안</div><div class="bud-list">' + mine.map(function (x) {
      return '<div class="bud-it ' + x.st + '"><span class="bud-st">' + ST[x.st] + '</span><span class="bud-it-t"><b>' + E(x.name) + '</b><small>' + E(x.why) + '</small></span><span class="bud-cost">' + won(x.cost) + '</span>' +
        (x.st === 'wait' && !teacher() ? '<button class="btn btn-outline btn-sm" onclick="budWithdraw(\'' + x.id + '\')">거두기</button>' : '') + '</div>';
    }).join('') + '</div>';
    if (ok.length) h += '<div class="asm-sec">✅ 정해진 다른 후보</div><div class="bud-chips">' + ok.map(function (x) { return '<span>' + E(x.name) + ' <b>' + won(x.cost) + '</b></span>'; }).join('') + '</div>';
    return h;
  }
  function sVote(r) {
    return '<div class="asm-sec">하나만 골라 투표하세요 <small>🔒 누가 무엇을 골랐는지 아무도 볼 수 없어요</small></div><div class="bud-cards" role="radiogroup" aria-label="투표 후보">' + r.items.map(function (x, i) {
      return '<button class="bud-card' + (pick === x.id ? ' on' : '') + '" role="radio" aria-checked="' + (pick === x.id) + '" style="--c:' + COLORS[i % COLORS.length] + '" onclick="budPick(\'' + x.id + '\')"' + (teacher() ? ' disabled' : '') + '><span class="bud-no">' + (i + 1) + '</span><b>' + E(x.name) + '</b><small>' + E(x.why) + '</small><span class="bud-pr">' + (x.cost > 0 ? won(x.cost) : '🐷 모아 두기') + '</span></button>';
    }).join('') + '</div>' + (teacher() ? '' : '<button class="bud-big go" onclick="budVote()"' + (pick ? '' : ' disabled') + '>🗳️ 투표하기</button>');
  }
  window.budPick = function (id) { pick = id; renderMine(); };
  window.budPropose = function () { var n = meNo; run(function () { budLoadWallet(n); }).addBudgetItem(cc(), n, readItem(), false); };
  window.budWithdraw = function (id) { var n = meNo; uiConfirm('이 제안을 거둘까요?').then(function (y) { if (y) run(function () { budLoadWallet(n); }).withdrawBudgetItem(cc(), n, id); }); };
  window.budVote = function () {
    var x = M.round.items.filter(function (y) { return y.id === pick; })[0], n = meNo; if (!x) return;
    uiConfirm('"' + x.name + '"에 투표할까요?\n한 번 투표하면 바꿀 수 없어요.').then(function (y) { if (y) { if (typeof showLoading === 'function') showLoading(); send(n, x.id, 0); } });
  };
  // 반 전체가 한꺼번에 투표하면 서버가 붐빌 수 있어, 붐비면 잠시 뒤 저절로 다시 보냄 (한 사람 한 표라 두 번 들어가지 않음)
  function send(n, id, tries) {
    var end = function (msg) { if (typeof hideLoading === 'function') hideLoading(); alert(msg); budLoadWallet(n); };
    google.script.run.withSuccessHandler(function (r) { end(r && r.already && tries ? '🗳️ 투표했어요! 소중한 한 표 고마워요.' : (r && r.msg) || '처리하지 못했어요.'); })
      .withFailureHandler(function (e) {
        if (/처리량/.test(e.message) && tries < 5) return setTimeout(function () { send(n, id, tries + 1); }, 700 + Math.random() * 2300);
        end('오류: ' + e.message);
      }).voteBudget(cc(), n, id);
  }
})();
