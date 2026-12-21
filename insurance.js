// ==========================================================================
// insurance.js — 🛡️ 보험 (#79)
//  학생: 용돈기입장 → 🛡️ 나의 보험 (가입 · 보험금 청구 · 내 기록)
//  은행청장·선생님: 은행 → 맨 아래 🛡️ 보험 창구 (청구 승인·반려, 가입자 현황, 선생님은 상품 고치기)
//  서버: Code.gs getInsurance · buyInsurance · claimInsurance · cancelInsuranceClaim · decideInsuranceClaim · setInsuranceProducts
// ==========================================================================
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var E = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var won = function (n) { return (Number(n) || 0).toLocaleString() + ' 머니'; };
  var cc = function () { return (typeof _cc !== 'undefined' && _cc) || (typeof _adminCC !== 'undefined' && _adminCC) || ''; };
  var teacher = function () { return typeof _isTeacher !== 'undefined' && _isTeacher === true; };
  var me = function () { return String((typeof _sno !== 'undefined' && _sno) || ''); };
  var fail = function (m) { return '<div class="empty-msg">불러오지 못했어요: ' + E(m) + '</div>'; };
  var run = function (ok) {
    if (typeof showLoading === 'function') showLoading();
    return google.script.run.withSuccessHandler(function (r) {
      if (typeof hideLoading === 'function') hideLoading();
      if (!r || !r.success) return alert((r && r.msg) || '처리하지 못했어요.');
      ok(r);
    }).withFailureHandler(function (e) { if (typeof hideLoading === 'function') hideLoading(); alert('오류: ' + e.message); });
  };
  var KIND = { fine: '🚓 벌금 나면 자동으로', claim: '📝 일이 생기면 청구해서' };
  function cover(p) {
    return p.kind === 'fine'
      ? '벌금의 <b>' + p.rate + '%</b>를 돌려줘요 (한 번 최대 ' + won(p.max) + ')'
      : '청구하면 <b>' + won(p.payout) + '</b>을 줘요';
  }

  // ======================================================================
  // 🛡️ 나의 보험 (용돈기입장 탭)
  // ======================================================================
  var wBox = '', wSno = '', wInfo = null;
  window.insLoadWallet = function (boxId, sno) {
    wBox = boxId; wSno = String(sno || '');
    var box = $(boxId); if (!box) return;
    if (!wSno) { box.innerHTML = '<div class="wt-empty"><div>🙋</div>위에서 학생을 선택하세요.</div>'; return; }
    box.innerHTML = '<div class="empty-msg">불러오는 중...</div>';
    google.script.run.withSuccessHandler(function (r) {
      if (!r || !r.success) { box.innerHTML = fail(r && r.msg); return; }
      wInfo = r; renderWallet();
    }).withFailureHandler(function (e) { box.innerHTML = fail(e.message); }).getInsurance(cc(), wSno);
  };
  function renderWallet() {
    var r = wInfo, box = $(wBox), h = '';
    var act = {}; r.mine.forEach(function (s) { if (s.active) act[s.pid] = s; });
    h += '<div class="ins-hero"><div class="ins-hero-ic">🛡️</div><div><div class="ins-hero-t">미리 조금 내고, 큰일에 대비해요</div>' +
      '<div class="ins-hero-s">보험료를 내고 가입하면, 보장 기간에 정해진 일이 생겼을 때 <b>보험금</b>을 받아요.<br>아무 일도 없으면 보험료는 돌려받지 못해요. 그 돈이 다른 친구의 보험금이 돼요.</div></div></div>';
    h += '<div class="ins-sec">🛒 가입할 수 있는 보험</div><div class="ins-grid">';
    var on = r.products.filter(function (p) { return p.on; });
    if (!on.length) h += '<div class="don-off">지금은 가입할 수 있는 보험이 없어요.</div>';
    on.forEach(function (p) {
      var s = act[p.id];
      h += '<div class="ins-card' + (s ? ' joined' : '') + '"><div class="ins-top"><span class="ins-em">' + E(p.emoji) + '</span><div><div class="ins-nm">' + E(p.name) + '</div>' +
        '<div class="ins-kind">' + KIND[p.kind] + '</div></div></div>' +
        '<div class="ins-desc">' + E(p.desc) + '</div>' +
        '<div class="ins-facts"><div>💰 보험료 <b>1주 ' + won(p.premium) + '</b></div><div>🎁 ' + cover(p) + '</div><div>🔁 가입 기간에 <b>' + p.times + '번</b>까지</div></div>';
      if (s) h += '<div class="ins-on">✅ 가입 중 · ' + E(s.end) + '까지 · 남은 횟수 ' + (s.times - s.used) + '번</div>';
      else h += '<div class="ins-buy"><select id="ins-w-' + E(p.id) + '">' + [1, 2, 3, 4].map(function (w) { return '<option value="' + w + '">' + w + '주 (' + won(p.premium * w) + ')</option>'; }).join('') + '</select>' +
        '<button class="sb sb-green" onclick="insBuy(\'' + E(p.id) + '\')">가입하기</button></div>';
      h += '</div>';
    });
    h += '</div>';
    // 가입 중인 청구형 보험 → 청구 버튼
    var claimable = r.mine.filter(function (s) { return s.active && s.kind === 'claim'; });
    if (claimable.length) {
      h += '<div class="ins-sec">📝 보험금 청구하기</div><div class="ins-claim">' +
        '<label>어떤 보험?<select id="ins-c-sub">' + claimable.map(function (s) { return '<option value="' + E(s.id) + '"' + (s.used >= s.times ? ' disabled' : '') + '>' + E(s.emoji + ' ' + s.title) + (s.used >= s.times ? ' (횟수 다 씀)' : ' (남은 ' + (s.times - s.used) + '번)') + '</option>'; }).join('') + '</select></label>' +
        '<label>무슨 일이 있었나요?<input type="text" id="ins-c-why" maxlength="60" placeholder="예: 12월 20일 감기로 결석했어요"></label>' +
        '<button class="sb sb-green" onclick="insClaim()">📨 청구하기</button>' +
        '<div class="ins-note">은행청장이나 선생님이 확인하고 승인하면 보험금이 카드로 들어와요.</div></div>';
    }
    if (r.myClaims.length) {
      h += '<div class="ins-sec">📨 나의 청구</div><div class="don-list">' + r.myClaims.map(function (c) {
        return '<div class="don-row"><span class="don-d">' + E(c.at) + '</span><span class="don-m">' + E(c.emoji + ' ' + c.title + ' · ' + c.why) + (c.note ? ' <small>(' + E(c.note) + ')</small>' : '') + '</span>' +
          '<span class="ins-st st-' + E(c.status) + '">' + E(c.status) + '</span>' +
          (c.status === '대기' ? '<button class="sm-chip" onclick="insCancel(\'' + E(c.id) + '\')">취소</button>' : '') + '</div>';
      }).join('') + '</div>';
    }
    if (r.mine.length) {
      h += '<div class="ins-sec">📒 나의 가입 기록</div><div class="don-list">' + r.mine.map(function (s) {
        return '<div class="don-row"><span class="don-d">' + E(s.start) + ' ~ ' + E(s.end) + '</span><span class="don-m">' + E(s.emoji + ' ' + s.title) + ' · ' + s.weeks + '주 · 받은 횟수 ' + s.used + '/' + s.times + '</span>' +
          '<b>' + (s.active ? '보장 중' : '끝남') + '</b></div>';
      }).join('') + '</div>';
    }
    box.innerHTML = h;
  }
  function afterMoney(r) {
    if (r.newCard != null && $('s-card') && wSno === me()) { $('s-card').textContent = Number(r.newCard).toLocaleString() + ' 머니'; if (typeof walletRecalcTotal === 'function') walletRecalcTotal('s'); }
    if (typeof loadTx === 'function' && $('s-tx-tbody')) loadTx(cc(), wSno, 's-tx-tbody', 's-tx-cnt');
  }
  window.insBuy = async function (pid) {
    var p = wInfo.products.filter(function (x) { return x.id === pid; })[0]; if (!p) return;
    var w = parseInt(($('ins-w-' + pid) || {}).value, 10) || 1, cost = p.premium * w;
    if (!await uiConfirm(p.emoji + ' ' + p.name + '에 ' + w + '주 가입할까요?\n\n보험료 ' + won(cost) + '을 지금 한 번에 내요.\n보장 기간에 일이 없으면 보험료는 돌려받지 못해요.')) return;
    run(function (r) { showToast('🛡️ ' + r.msg.split('\n')[0]); afterMoney(r); insLoadWallet(wBox, wSno); }).buyInsurance(cc(), wSno, pid, w);
  };
  window.insClaim = async function () {
    var sub = ($('ins-c-sub') || {}).value, why = (($('ins-c-why') || {}).value || '').trim();
    if (!sub) return alert('청구할 보험을 골라 주세요.');
    if (!why) return alert('무슨 일이 있었는지 적어 주세요.');
    run(function (r) { alert(r.msg); insLoadWallet(wBox, wSno); }).claimInsurance(cc(), wSno, sub, why);
  };
  window.insCancel = async function (id) {
    if (!await uiConfirm('이 청구를 취소할까요?')) return;
    run(function (r) { showToast(r.msg); insLoadWallet(wBox, wSno); }).cancelInsuranceClaim(cc(), wSno, id);
  };

  // ======================================================================
  // 🛡️ 보험 창구 (은행청장·선생님)
  // ======================================================================
  var dInfo = null, edit = null;
  window.insLoadDesk = function () {
    var box = $('ins-desk'); if (!box) return;
    box.innerHTML = '<div class="empty-msg">불러오는 중...</div>';
    google.script.run.withSuccessHandler(function (r) {
      if (!r || !r.success) { box.innerHTML = fail(r && r.msg); return; }
      dInfo = r; edit = null; renderDesk();
    }).withFailureHandler(function (e) { box.innerHTML = fail(e.message); }).getInsurance(cc(), '', true);
  };
  function renderDesk() {
    var r = dInfo, box = $('ins-desk'), h = '', wait = r.claims.filter(function (c) { return c.status === '대기'; });
    h += '<div class="ins-desk-head"><h3>🛡️ 보험 창구</h3><button class="btn btn-outline btn-sm" onclick="insLoadDesk()"><i class="fa-solid fa-rotate-right"></i> 새로고침</button></div>';
    h += '<div class="don-grid"><div class="don-card"><div class="don-lb">📨 기다리는 청구</div><div class="don-v' + (wait.length ? ' red' : '') + '">' + wait.length + '건</div></div>' +
      '<div class="don-card"><div class="don-lb">🙋 지금 보장 중</div><div class="don-v">' + r.subs.length + '명</div></div>' +
      '<div class="don-card"><div class="don-lb">💰 받은 보험료 (국고 수입)</div><div class="don-v green">' + won(r.stats.premiums) + '</div></div>' +
      '<div class="don-card"><div class="don-lb">🎁 준 보험금 (국고 지출)</div><div class="don-v">' + won(r.stats.paid) + '</div></div></div>';
    h += '<div class="ins-sec">📨 기다리는 청구</div>';
    h += wait.length ? '<div class="don-list">' + wait.map(function (c) {
      return '<div class="don-row ins-wait"><span class="don-d">' + E(c.at) + '</span><span class="don-m"><b>' + E(c.sno) + '번 ' + E(c.name) + '</b> · ' + E(c.emoji + ' ' + c.title) + '<br>' + E(c.why) + '</span>' +
        '<b>' + won(c.amt) + '</b><button class="sb sb-green ins-sm" onclick="insDecide(\'' + E(c.id) + '\',true)">승인</button><button class="sm-chip" onclick="insDecide(\'' + E(c.id) + '\',false)">반려</button></div>';
    }).join('') + '</div>' : '<div class="don-off">기다리는 청구가 없어요.</div>';
    h += '<div class="ins-sec">🙋 지금 보장 중인 학생</div>';
    h += r.subs.length ? '<div class="stw"><table class="stb"><thead><tr><th>번호</th><th>이름</th><th>보험</th><th>기간</th><th>받은 횟수</th>' + (teacher() ? '<th></th>' : '') + '</tr></thead><tbody>' + r.subs.map(function (s) {
      return '<tr><td>' + E(s.sno) + '</td><td>' + E(s.name) + '</td><td>' + E(s.emoji + ' ' + s.title) + '</td><td>~' + E(s.end) + '</td><td>' + s.used + ' / ' + s.times + '</td>' +
        (teacher() ? '<td>' + (s.used ? '' : '<button class="sm-chip" title="잘못 가입했을 때: 보험료를 돌려주고 가입을 없애요" onclick="insSubCancel(\'' + E(s.id) + '\')">가입 취소</button>') + '</td>' : '') + '</tr>';
    }).join('') + '</tbody></table></div>' : '<div class="don-off">지금 가입한 학생이 없어요.</div>';
    var done = r.claims.filter(function (c) { return c.status !== '대기'; }).slice(0, 15);
    if (done.length) h += '<div class="ins-sec">📒 지난 청구</div><div class="don-list">' + done.map(function (c) {
      return '<div class="don-row"><span class="don-d">' + E(c.doneAt || c.at) + '</span><span class="don-m">' + E(c.sno + '번 ' + c.name + ' · ' + c.title + ' · ' + c.why) + (c.by ? ' <small>(' + E(c.by) + ')</small>' : '') + '</span><span class="ins-st st-' + E(c.status) + '">' + E(c.status) + '</span></div>';
    }).join('') + '</div>';
    if (teacher()) h += editor();
    box.innerHTML = h;
  }
  window.insDecide = async function (id, ok) {
    var c = dInfo.claims.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    var note = '';
    if (ok) { if (!await uiConfirm(c.sno + '번 ' + c.name + '에게 ' + c.title + ' 보험금 ' + won(c.amt) + '을 줄까요?\n\n사유: ' + c.why + '\n돈은 국고에서 나가요.')) return; }
    else { note = await uiPrompt('반려하는 까닭을 적어 주세요. (학생에게 보여요)', ''); if (note === null || note === false || note === undefined) return; }
    run(function (r) { showToast('🛡️ ' + r.msg); insLoadDesk(); if (typeof refreshTreasuryViews === 'function') refreshTreasuryViews(); })
      .decideInsuranceClaim(cc(), id, ok, note, teacher(), me());
  };

  window.insSubCancel = async function (id) {
    var s = dInfo.subs.filter(function (x) { return x.id === id; })[0]; if (!s) return;
    if (!await uiConfirm(s.sno + '번 ' + s.name + '의 ' + s.title + ' 가입을 취소할까요?\n\n보험료 ' + won(s.cost) + '을 국고에서 돌려줘요.')) return;
    run(function (r) { showToast('🛡️ ' + r.msg); insLoadDesk(); if (typeof refreshTreasuryViews === 'function') refreshTreasuryViews(); }).cancelInsuranceSub(cc(), id, teacher());
  };

  // ── 선생님: 상품 고치기 ──
  function editor() {
    edit = edit || JSON.parse(JSON.stringify(dInfo.products));
    var h = '<div class="ins-sec">⚙️ 보험 상품 고치기 <small>(선생님만 보여요)</small></div><div class="ins-ed">';
    edit.forEach(function (p, i) {
      var f = function (k, label, w) { return '<label>' + label + '<input type="' + (k === 'name' || k === 'emoji' ? 'text' : 'number') + '" min="0" value="' + E(p[k]) + '" style="width:' + w + 'px" onchange="insEd(' + i + ',\'' + k + '\',this.value)"></label>'; };
      h += '<div class="ins-ed-row">' + f('emoji', '그림', 60) + f('name', '이름', 140) +
        '<label>종류<select onchange="insEd(' + i + ',\'kind\',this.value)"><option value="fine"' + (p.kind === 'fine' ? ' selected' : '') + '>🚓 벌금 자동</option><option value="claim"' + (p.kind === 'claim' ? ' selected' : '') + '>📝 청구</option></select></label>' +
        f('premium', '1주 보험료', 90) +
        (p.kind === 'fine' ? f('rate', '돌려줄 %', 80) + f('max', '한 번 최대', 90) : f('payout', '보험금', 90)) +
        f('times', '가입 중 횟수', 80) +
        '<label class="ins-chk"><input type="checkbox"' + (p.on ? ' checked' : '') + ' onchange="insEd(' + i + ',\'on\',this.checked)"> 가입 받기</label>' +
        '<button class="sm-chip" onclick="insEdDel(' + i + ')">🗑️</button>' +
        '<label class="ins-desc-in">설명<input type="text" maxlength="120" value="' + E(p.desc) + '" onchange="insEd(' + i + ',\'desc\',this.value)"></label></div>';
    });
    h += '<div class="ins-ed-btns"><button class="btn btn-outline btn-sm" onclick="insEdAdd()">➕ 상품 추가</button><button class="sb sb-green" onclick="insEdSave()">💾 상품 저장</button></div>' +
      '<div class="ins-note">바꾼 조건은 새로 가입하는 학생부터 적용돼요. 이미 가입한 학생은 가입할 때 조건 그대로예요.</div></div>';
    return h;
  }
  window.insEd = function (i, k, v) { edit[i][k] = (k === 'on') ? v : (['name', 'emoji', 'desc', 'kind'].indexOf(k) > -1 ? v : Number(v)); if (k === 'kind') renderDesk(); };
  window.insEdAdd = function () {
    if (edit.length >= 8) return alert('상품은 8개까지 만들 수 있어요.');
    edit.push({ id: '', emoji: '🛡️', name: '새 보험', kind: 'claim', premium: 20, rate: 50, max: 100, payout: 100, times: 1, on: true, desc: '' }); renderDesk();
  };
  window.insEdDel = async function (i) {
    if (!await uiConfirm(edit[i].name + ' 상품을 목록에서 뺄까요?\n(이미 가입한 학생의 보장은 그대로예요. 저장을 눌러야 바뀌어요.)')) return;
    edit.splice(i, 1); renderDesk();
  };
  window.insEdSave = function () {
    run(function (r) { showToast('💾 ' + r.msg); insLoadDesk(); }).setInsuranceProducts(cc(), JSON.stringify(edit), teacher());
  };
})();
