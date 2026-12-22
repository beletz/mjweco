// ==========================================================================
// assessment.js — 📝 평가 관리 · 🏅 과목 우수 학생 · 🎓 레벨 (#80)
//  선생님: 마스터 → 📝 평가 관리 (평가 적기 · 평가 목록 · 레벨 현황 · 우수 학생 뽑기 · 설정)
//  학생:   국민(용돈기입장) → 🎓 나의 레벨
//  서버: Code.gs getAssessments · saveAssessment · deleteAssessment · setAssessmentConfig ·
//        addSubjectAward · deleteSubjectAward · getMyLevel
// ==========================================================================
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var E = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var won = function (n) { return (Number(n) || 0).toLocaleString() + ' 머니'; };
  var cc = function () { return (typeof _cc !== 'undefined' && _cc) || (typeof _adminCC !== 'undefined' && _adminCC) || ''; };
  var teacher = function () { return typeof _isTeacher !== 'undefined' && _isTeacher === true; };
  var fail = function (m) { return '<div class="empty-msg">불러오지 못했어요: ' + E(m) + '</div>'; };
  var today = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var run = function (ok) {
    if (typeof showLoading === 'function') showLoading();
    return google.script.run.withSuccessHandler(function (r) {
      if (typeof hideLoading === 'function') hideLoading();
      if (!r || !r.success) return alert((r && r.msg) || '처리하지 못했어요.');
      ok(r);
    }).withFailureHandler(function (e) { if (typeof hideLoading === 'function') hideLoading(); alert('오류: ' + e.message); });
  };

  // ======================================================================
  // 📝 평가 관리 (마스터)
  // ======================================================================
  var D = null, form = null, view = 'input', listSub = '', listStu = '', openT = {}, awSub = '';
  window.loadAssessAdmin = function () {
    var box = $('asm-box'); if (!box) return;
    box.innerHTML = '<div class="sc"><div class="empty-msg">불러오는 중...</div></div>';
    google.script.run.withSuccessHandler(function (r) {
      if (!r || !r.success) { box.innerHTML = '<div class="sc">' + fail(r && r.msg) + '</div>'; return; }
      D = r; if (!form) newForm('form'); render();
    }).withFailureHandler(function (e) { box.innerHTML = '<div class="sc">' + fail(e.message) + '</div>'; }).getAssessments(cc(), teacher());
  };
  function newForm(kind, sub) { form = { id: '', kind: kind, subject: sub || (D ? D.cfg.subjects[0] : ''), title: '', date: today(), scores: {} }; }
  window.asmView = function (v) { view = v; render(); };
  function render() {
    var box = $('asm-box'), tabs = [['input', '✏️ 평가 적기'], ['list', '📚 평가 목록'], ['level', '🎓 레벨 현황'], ['award', '🏅 우수 학생 뽑기'], ['cfg', '⚙️ 설정']];
    var h = '<div class="sc asm-head"><div class="st">📝 평가 관리</div>' +
      '<div class="info-box">💡 <b>형성평가</b>는 통과·미통과를, <b>단원평가</b>는 점수(0~100)를 적어요. 경험치는 <b>단원평가 1점당 ' + D.cfg.unitXp + '</b>, <b>형성평가 통과 1번당 ' + D.cfg.passXp + '</b>, <b>📗 수학 익힘책 한 번에 통과 1번당 ' + D.cfg.onceXp + '</b>씩 쌓이고, ' +
      '경험치 <b>' + D.cfg.xpPerLevel + '</b>마다 레벨이 1씩 올라요. 레벨이 오르면 국고에서 <b>성과금 ' + won(D.cfg.bonus) + '</b>가 저절로 들어가요. (⚙️ 설정에서 바꿔요)</div>' +
      '<div class="asm-tabs">' + tabs.map(function (t) { return '<button class="asm-tab' + (view === t[0] ? ' act' : '') + '" onclick="asmView(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('') + '</div></div>';
    h += '<div class="sc">' + ({ input: vInput, list: vList, level: vLevel, award: vAward, cfg: vCfg }[view])() + '</div>';
    box.innerHTML = h;
  }

  // ── ✏️ 평가 적기 ──
  function vInput() {
    var f = form, isU = f.kind === 'unit', isB = f.kind === 'book';
    var h = '<div class="asm-sec">' + (f.id ? '✏️ 평가 고치기' : '✏️ 새 평가 적기') + (f.id ? ' <button class="btn btn-outline btn-sm" onclick="asmNew()">새로 적기</button>' : '') + '</div>';
    h += '<div class="asm-kind"><button class="asm-k' + (f.kind === 'form' ? ' act' : '') + '" onclick="asmKind(\'form\')">✅ 형성평가<small>통과 / 미통과' + (D.cfg.passXp > 0 ? ' · 통과하면 +' + D.cfg.passXp : '') + '</small></button>' +
      '<button class="asm-k unit' + (isU ? ' act' : '') + '" onclick="asmKind(\'unit\')">📝 단원평가<small>0~100점' + (D.cfg.unitXp > 0 ? ' · 1점당 +' + D.cfg.unitXp : '') + '</small></button>' +
      '<button class="asm-k book' + (isB ? ' act' : '') + '" onclick="asmKind(\'book\')">📗 수학 익힘책<small>한 번에 통과' + (D.cfg.onceXp > 0 ? '하면 +' + D.cfg.onceXp : '') + '</small></button></div>';
    h += '<div class="asm-row"><label>과목<select id="asm-sub" onchange="asmF(\'subject\',this.value)">' + D.cfg.subjects.map(function (s) { return '<option' + (s === f.subject ? ' selected' : '') + '>' + E(s) + '</option>'; }).join('') +
      (f.subject && D.cfg.subjects.indexOf(f.subject) === -1 ? '<option selected>' + E(f.subject) + '</option>' : '') + '</select></label>' +
      '<label class="grow">평가 이름<input type="text" id="asm-title" maxlength="40" value="' + E(f.title) + '" placeholder="' + (isU ? '예: 2단원 평가' : isB ? '예: 익힘책 24~25쪽' : '예: 2단원 1차시 분수의 뜻') + '" oninput="asmF(\'title\',this.value)"></label>' +
      '<label>날짜<input type="date" value="' + E(f.date) + '" onchange="asmF(\'date\',this.value)"></label></div>';
    h += '<div class="asm-quick">' + (isU
      ? '<span>💡 칸을 비워 두면 그 학생은 안 본 것으로 쳐요. Enter를 누르면 다음 칸으로 가요.</span>'
      : isB ? '<button class="sm-chip" onclick="asmAll(\'O\')">모두 한 번에 통과</button><button class="sm-chip" onclick="asmAll(\'\')">모두 지우기</button><span>💡 처음 검사에서 다 맞히면 ⭕ 한 번에, 고쳐서 통과하면 🔁 다시 해서를 눌러요.</span>'
      : '<button class="sm-chip" onclick="asmAll(\'P\')">모두 통과</button><button class="sm-chip" onclick="asmAll(\'\')">모두 지우기</button><span>💡 학생 이름 옆 단추를 누르세요.</span>') + '</div>';
    h += '<div class="asm-grid">' + D.students.map(function (s, i) {
      var v = f.scores[s.no]; v = v == null ? '' : v;
      if (isU) return '<label class="asm-cell"><span class="asm-nm"><b>' + E(s.no) + '</b> ' + E(s.name) + '</span><input type="number" min="0" max="100" inputmode="numeric" class="asm-score" data-i="' + i + '" value="' + E(v) + '" oninput="asmS(\'' + E(s.no) + '\',this.value)" onkeydown="asmNext(event,' + i + ')"><span class="asm-pt">점</span></label>';
      if (isB) return '<div class="asm-cell"><span class="asm-nm"><b>' + E(s.no) + '</b> ' + E(s.name) + '</span><span class="asm-pf">' +
        '<button class="p' + (v === 'O' ? ' on' : '') + '" onclick="asmPF(\'' + E(s.no) + '\',\'O\')">⭕ 한 번에</button>' +
        '<button class="r' + (v === 'R' ? ' on' : '') + '" onclick="asmPF(\'' + E(s.no) + '\',\'R\')">🔁 다시 해서</button></span></div>';
      return '<div class="asm-cell"><span class="asm-nm"><b>' + E(s.no) + '</b> ' + E(s.name) + '</span><span class="asm-pf">' +
        '<button class="p' + (v === 'P' ? ' on' : '') + '" onclick="asmPF(\'' + E(s.no) + '\',\'P\')">⭕ 통과</button>' +
        '<button class="f' + (v === 'F' ? ' on' : '') + '" onclick="asmPF(\'' + E(s.no) + '\',\'F\')">❌ 미통과</button></span></div>';
    }).join('') + '</div>';
    if (!D.students.length) h += '<div class="empty-msg">학생이 없어요. 국민 관리에서 먼저 학생을 넣어 주세요.</div>';
    h += '<div class="asm-save"><button class="btn btn-green" onclick="asmSave()"><i class="fa-solid fa-floppy-disk"></i> ' + (f.id ? '고친 내용 저장' : '평가 저장') + '</button></div>';
    return h;
  }
  window.asmNew = function () { newForm(form.kind, form.subject); render(); };
  window.asmKind = function (k) { if (form.kind === k) return; var keep = Object.keys(form.scores).length; form.kind = k; form.scores = {};
    if (k === 'book' && D.cfg.subjects.indexOf('수학') > -1) form.subject = '수학'; if (keep) showToast('종류를 바꿔서 적던 결과를 비웠어요.'); render(); };
  window.asmF = function (k, v) { form[k] = v; };
  window.asmS = function (no, v) { form.scores[no] = v === '' ? '' : Number(v); };
  window.asmPF = function (no, v) { form.scores[no] = form.scores[no] === v ? '' : v; render(); };
  window.asmAll = function (v) { D.students.forEach(function (s) { form.scores[s.no] = v; }); render(); };
  window.asmNext = function (e, i) { if (e.key !== 'Enter') return; e.preventDefault(); var n = document.querySelector('.asm-score[data-i="' + (i + 1) + '"]'); if (n) { n.focus(); n.select(); } };
  window.asmSave = function () {
    var f = form;
    if (!String(f.title).trim()) { alert('평가 이름을 적어 주세요.'); var t = $('asm-title'); if (t) t.focus(); return; }
    var filled = Object.keys(f.scores).filter(function (k) { return f.scores[k] !== '' && f.scores[k] != null; });
    if (!filled.length) return alert('한 명 이상의 결과를 적어 주세요.');
    run(function (r) {
      alert(r.msg);
      newForm(f.kind, f.subject); loadAssessAdmin();
    }).saveAssessment(cc(), JSON.stringify(f), teacher());
  };

  // ── 📚 평가 목록 ──
  var KIND = { unit: '📝 단원', form: '✅ 형성', book: '📗 익힘책' };
  var has = function (t, no) { var v = (t.scores || {})[no]; return v != null && v !== ''; };
  function resTag(t, v) {   // 결과 한 칸: 점수·통과 표시
    if (t.kind === 'unit') return '<b class="asm-r u">' + E(v) + '점</b>';
    return { P: '<b class="asm-r ok">⭕ 통과</b>', F: '<b class="asm-r no">❌ 미통과</b>', O: '<b class="asm-r ok">⭕ 한 번에</b>', R: '<b class="asm-r re">🔁 다시 해서</b>' }[v] || '';
  }
  // 평가 하나를 펼쳤을 때: 요약 + 학생마다 결과
  function vDetail(t) {
    var done = D.students.filter(function (s) { return has(t, s.no); }), none = D.students.filter(function (s) { return !has(t, s.no); }), h = '<div class="asm-det">';
    if (t.kind === 'unit' && done.length) {
      var ns = done.map(function (s) { return Number(t.scores[s.no]); }), cnt = function (a, b) { return ns.filter(function (n) { return n >= a && n <= b; }).length; };
      h += '<div class="asm-dsum"><span>가장 높은 점수 <b>' + Math.max.apply(null, ns) + '점</b></span><span>가장 낮은 점수 <b>' + Math.min.apply(null, ns) + '점</b></span>' +
        '<span>90점 이상 <b>' + cnt(90, 100) + '명</b></span><span>70~89점 <b>' + cnt(70, 89) + '명</b></span><span>70점 아래 <b>' + cnt(0, 69) + '명</b></span></div>';
    }
    h += '<div class="asm-dgrid">' + done.map(function (s) { return '<div class="asm-dcell"><span class="asm-nm"><b>' + E(s.no) + '</b> ' + E(s.name) + '</span>' + resTag(t, t.scores[s.no]) + '</div>'; }).join('') + '</div>';
    if (none.length) h += '<div class="asm-dnone">⬜ 기록 없음 (' + none.length + '명): ' + none.map(function (s) { return E(s.no + '번 ' + s.name); }).join(', ') + '</div>';
    return h + '</div>';
  }
  function vList() {
    var stu = D.students.filter(function (s) { return s.no === listStu; })[0]; if (!stu) listStu = '';
    var list = D.tests.filter(function (t) { return (!listSub || t.subject === listSub) && (!stu || has(t, stu.no)); });
    var h = '<div class="asm-sec">📚 평가 목록 <select onchange="asmListSub(this.value)"><option value="">모든 과목</option>' + D.cfg.subjects.map(function (s) { return '<option' + (s === listSub ? ' selected' : '') + '>' + E(s) + '</option>'; }).join('') + '</select>' +
      '<select onchange="asmListStu(this.value)"><option value="">모든 학생</option>' + D.students.map(function (s) { return '<option value="' + E(s.no) + '"' + (s.no === listStu ? ' selected' : '') + '>' + E(s.no + '번 ' + s.name) + '</option>'; }).join('') + '</select>' +
      (list.length && !stu ? '<button class="sm-chip" onclick="asmOpenAll()">모두 펼치기 / 접기</button>' : '') + '</div>';
    if (!list.length) return h + '<div class="empty-msg">' + (stu || listSub ? '고른 조건에 맞는 평가 기록이 없어요.' : '아직 적은 평가가 없어요. ✏️ 평가 적기에서 시작해 보세요.') + '</div>';
    h += '<div class="asm-note">' + (stu ? '🙋 <b>' + E(stu.no + '번 ' + stu.name) + '</b> 학생이 본 평가 <b>' + list.length + '개</b>예요.' : '💡 <b>🔍 자세히</b>를 누르면 학생마다의 결과가 보여요. 위에서 학생을 고르면 그 학생 기록만 모아 봐요.') + '</div>';
    h += '<div class="asm-list">' + list.map(function (t) {
      var vals = Object.keys(t.scores || {}).map(function (k) { return t.scores[k]; }), info;
      if (t.kind === 'unit') { var sum = vals.reduce(function (a, b) { return a + Number(b); }, 0); info = vals.length + '명 · 평균 <b>' + (vals.length ? Math.round(sum / vals.length * 10) / 10 : 0) + '점</b>'; }
      else if (t.kind === 'book') { var o1 = vals.filter(function (v) { return v === 'O'; }).length; info = '한 번에 통과 <b>' + o1 + '</b> / ' + vals.length + '명'; }
      else { var p = vals.filter(function (v) { return v === 'P'; }).length; info = '통과 <b>' + p + '</b> / ' + vals.length + '명'; }
      return '<div class="asm-item"><span class="asm-badge ' + t.kind + '">' + KIND[t.kind] + '</span><span class="asm-sb">' + E(t.subject) + '</span>' +
        '<span class="asm-ti">' + E(t.title) + '<small>' + E(t.date) + '</small></span><span class="asm-info">' + (stu ? resTag(t, t.scores[stu.no]) : info) + '</span>' +
        (stu ? '' : '<button class="btn btn-outline btn-sm" aria-expanded="' + !!openT[t.id] + '" onclick="asmOpen(\'' + E(t.id) + '\')">' + (openT[t.id] ? '🔼 접기' : '🔍 자세히') + '</button>') +
        '<button class="btn btn-outline btn-sm" onclick="asmEdit(\'' + E(t.id) + '\')">✏️ 고치기</button><button class="sm-chip" onclick="asmDel(\'' + E(t.id) + '\')">🗑️</button>' + (!stu && openT[t.id] ? vDetail(t) : '') + '</div>';
    }).join('') + '</div>';
    return h;
  }
  window.asmListSub = function (v) { listSub = v; render(); };
  window.asmListStu = function (v) { listStu = v; render(); };
  window.asmOpen = function (id) { openT[id] = !openT[id]; render(); };
  window.asmOpenAll = function () {
    var ids = D.tests.filter(function (t) { return !listSub || t.subject === listSub; }).map(function (t) { return t.id; }), all = ids.every(function (i) { return openT[i]; });
    ids.forEach(function (i) { openT[i] = !all; }); render();
  };
  window.asmEdit = function (id) {
    var t = D.tests.filter(function (x) { return x.id === id; })[0]; if (!t) return;
    form = JSON.parse(JSON.stringify(t)); view = 'input'; render();
  };
  window.asmDel = async function (id) {
    var t = D.tests.filter(function (x) { return x.id === id; })[0]; if (!t) return;
    if (!await uiConfirm('"' + t.title + '" 평가를 지울까요?\n\n지우면 경험치도 줄어요. 이미 받은 성과금은 그대로예요.')) return;
    run(function (r) { showToast('🗑️ ' + r.msg); if (form && form.id === id) newForm(form.kind, form.subject); loadAssessAdmin(); }).deleteAssessment(cc(), id, teacher());
  };

  // ── 🎓 레벨 현황 ──
  function vLevel() {
    var subs = D.cfg.subjects;
    var h = '<div class="asm-sec">🎓 학생 레벨 현황 <small>단원평가 평균 · ⭕ 형성평가 통과 · 📗 익힘책 한 번에 통과</small></div>';
    if (!D.students.length) return h + '<div class="empty-msg">학생이 없어요.</div>';
    h += '<div class="stw asm-tw"><table class="stb"><thead><tr><th>번호</th><th>이름</th><th>레벨</th><th>경험치</th>' + subs.map(function (s) { return '<th>' + E(s) + '</th>'; }).join('') + '<th>형성 통과</th><th>📗 한 번에</th></tr></thead><tbody>' +
      D.students.map(function (s) {
        return '<tr><td>' + E(s.no) + '</td><td>' + E(s.name) + '</td><td class="asm-lv">Lv.' + s.level + ' <small>' + E(s.levelName) + '</small></td>' +
          '<td><div class="asm-mini"><i style="width:' + Math.round(s.inLevel / s.per * 100) + '%"></i></div><small>' + s.xp.toLocaleString() + '</small></td>' +
          subs.map(function (k) { var x = s.sub[k]; return '<td>' + (x && x.avg != null ? x.avg + '점' : '-') + (x && (x.pass || x.fail) ? '<small> ⭕' + x.pass + '/' + (x.pass + x.fail) + '</small>' : '') + (x && (x.once || x.retry) ? '<small> 📗' + x.once + '/' + (x.once + x.retry) + '</small>' : '') + '</td>'; }).join('') +
          '<td>' + s.pass + ' / ' + (s.pass + s.fail) + '</td><td>' + s.once + ' / ' + (s.once + s.retry) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    return h;
  }

  // ── 🏅 우수 학생 뽑기 ──
  function vAward() {
    var sub = awSub || D.cfg.subjects[0] || '', m = new Date().getMonth() + 1;
    var rank = D.students.map(function (s) { var x = s.sub[sub] || {}; return { no: s.no, name: s.name, avg: x.avg, n: x.n || 0, pass: x.pass || 0, tot: (x.pass || 0) + (x.fail || 0), once: x.once || 0, btot: (x.once || 0) + (x.retry || 0) }; })
      .filter(function (x) { return x.n || x.tot || x.btot; })
      .sort(function (a, b) { return (b.avg || 0) - (a.avg || 0) || b.pass - a.pass || b.once - a.once || Number(a.no) - Number(b.no); });
    var h = '<div class="asm-sec">🏅 과목 우수 학생 뽑기</div>' +
      '<div class="asm-row"><label>과목<select onchange="asmAwSub(this.value)">' + D.cfg.subjects.map(function (s) { return '<option' + (s === sub ? ' selected' : '') + '>' + E(s) + '</option>'; }).join('') + '</select></label>' +
      '<label class="grow">상 이름<input type="text" id="asm-aw-title" maxlength="30" value="' + E(m + '월 ' + sub + ' 우수 학생') + '"></label>' +
      '<label class="grow">칭찬 한마디 (선택)<input type="text" id="asm-aw-why" maxlength="60" placeholder="예: 단원평가 만점! 꾸준히 노력했어요"></label></div>';
    h += '<div class="asm-note">아래 추천 순위는 <b>' + E(sub) + '</b> 단원평가 평균 → 형성평가 통과 수 → 📗 익힘책 한 번에 통과 수 순서예요. 꼭 1등이 아니어도, 노력한 학생을 골라 주세요.</div>';
    h += rank.length ? '<div class="asm-list">' + rank.slice(0, 10).map(function (x, i) {
      return '<div class="asm-item"><span class="asm-rk">' + (['🥇', '🥈', '🥉'][i] || (i + 1) + '위') + '</span><span class="asm-ti"><b>' + E(x.no) + '번 ' + E(x.name) + '</b></span>' +
        '<span class="asm-info">' + (x.avg != null ? '단원 평균 <b>' + x.avg + '점</b> (' + x.n + '번)' : '단원평가 없음') + (x.tot ? ' · 형성 ⭕ ' + x.pass + '/' + x.tot : '') + (x.btot ? ' · 📗 한 번에 ' + x.once + '/' + x.btot : '') + '</span>' +
        '<button class="btn btn-green btn-sm" onclick="asmAward(\'' + E(x.no) + '\')">🏅 뽑기</button></div>';
    }).join('') + '</div>' : '<div class="empty-msg">' + E(sub) + ' 평가 기록이 아직 없어요.</div>';
    h += '<div class="asm-sec">📜 뽑은 기록 <small>국민 → 🏆 명예의 전당에 그 달 기록으로 보여요</small></div>';
    h += D.awards.length ? '<div class="asm-list">' + D.awards.map(function (a) {
      var s = D.students.filter(function (x) { return x.no === a.sno; })[0];
      return '<div class="asm-item"><span class="asm-sb">' + E(a.subject) + '</span><span class="asm-ti">🏅 ' + E(a.title) + ' · <b>' + E(a.sno) + '번 ' + E(s ? s.name : '') + '</b>' + (a.why ? '<small>' + E(a.why) + '</small>' : '') + '</span>' +
        '<span class="asm-info">' + E(a.date) + '</span><button class="sm-chip" onclick="asmAwDel(\'' + E(a.id) + '\')">🗑️</button></div>';
    }).join('') + '</div>' : '<div class="empty-msg">아직 뽑은 학생이 없어요.</div>';
    return h;
  }
  window.asmAwSub = function (v) { awSub = v; render(); };
  window.asmAward = async function (no) {
    var sub = awSub || D.cfg.subjects[0], title = (($('asm-aw-title') || {}).value || '').trim(), why = (($('asm-aw-why') || {}).value || '').trim();
    var s = D.students.filter(function (x) { return x.no === no; })[0];
    if (!await uiConfirm('🏅 ' + no + '번 ' + (s ? s.name : '') + '을(를) "' + (title || sub + ' 우수 학생') + '"(으)로 뽑을까요?\n\n명예의 전당에 기록돼요.')) return;
    run(function (r) { alert(r.msg); loadAssessAdmin(); }).addSubjectAward(cc(), sub, title, no, why, teacher());
  };
  window.asmAwDel = async function (id) {
    if (!await uiConfirm('이 우수 학생 기록을 지울까요? 명예의 전당에서도 사라져요.')) return;
    run(function (r) { showToast(r.msg); loadAssessAdmin(); }).deleteSubjectAward(cc(), id, teacher());
  };

  // ── ⚙️ 설정 ──
  function vCfg() {
    var c = D.cfg;
    return '<div class="asm-sec">⚙️ 평가 설정</div><div class="asm-cfg">' +
      '<label>과목 (쉼표로 나눠 적기)<input type="text" id="asm-c-sub" value="' + E(c.subjects.join(', ')) + '"></label>' +
      '<label>단원평가 1점당 경험치<div class="asm-u"><input type="number" id="asm-c-unit" min="0" max="10" step="0.1" value="' + c.unitXp + '" oninput="asmCfgEx()"><span>경험치</span></div><small>예: 1이면 85점 → +85, 0.5면 85점 → +43, 2면 85점 → +170</small></label>' +
      '<label>형성평가 통과 1번당 경험치<div class="asm-u"><input type="number" id="asm-c-pass" min="0" max="1000" value="' + c.passXp + '" oninput="asmCfgEx()"><span>경험치</span></div><small>0이면 형성평가는 레벨에 들어가지 않아요. 미통과는 0이에요.</small></label>' +
      '<label>📗 수학 익힘책 한 번에 통과 1번당 경험치<div class="asm-u"><input type="number" id="asm-c-once" min="0" max="1000" value="' + c.onceXp + '" oninput="asmCfgEx()"><span>경험치</span></div><small>처음 검사에서 다 맞혔을 때만 받아요. 다시 해서 통과는 0이에요.</small></label>' +
      '<label>레벨 한 칸 경험치<div class="asm-u"><input type="number" id="asm-c-per" min="50" max="2000" value="' + c.xpPerLevel + '" oninput="asmCfgEx()"><span>경험치</span></div></label>' +
      '<div class="asm-ex" id="asm-c-ex">' + cfgEx(c.unitXp, c.passXp, c.xpPerLevel, c.onceXp) + '</div>' +
      '<label>레벨이 오를 때 성과금<div class="asm-u"><input type="number" id="asm-c-bonus" min="0" value="' + c.bonus + '"><span>머니</span></div><small>국고에서 나가요. 0이면 성과금 없음</small></label>' +
      '<button class="btn btn-green" onclick="asmCfgSave()"><i class="fa-solid fa-floppy-disk"></i> 설정 저장</button></div>' +
      '<div class="asm-sec">🌱 레벨 이름</div><div class="asm-lvs">' + D.levels.map(function (n, i) { return '<span>Lv.' + (i + 1) + ' ' + E(n) + '</span>'; }).join('') + '<span>Lv.' + (D.levels.length + 1) + '~ 👑 왕관 2단계…</span></div>';
  }
  function cfgEx(u, p, per, b) {
    u = Number(u) || 0; p = Number(p) || 0; per = Number(per) || 0; b = Number(b) || 0;
    var one = Math.round(100 * u) + 3 * p + 2 * b;
    if (!one || !per) return '⚠️ 이대로면 레벨이 오르지 않아요.';
    return '🧮 예: 단원평가 100점 1번 + 형성평가 통과 3번 + 익힘책 한 번에 통과 2번 = 경험치 <b>' + one + '</b> → ' + (one >= per ? '이렇게 <b>한 번만</b> 해도 레벨이 올라요.' : '이렇게 <b>' + Math.ceil(per / one * 10) / 10 + '번</b> 하면 레벨 1 올라요.');
  }
  window.asmCfgEx = function () { var b = $('asm-c-ex'); if (b) b.innerHTML = cfgEx($('asm-c-unit').value, $('asm-c-pass').value, $('asm-c-per').value, $('asm-c-once').value); };
  window.asmCfgSave = function () {
    var c = { subjects: ($('asm-c-sub').value || '').split(','), xpPerLevel: Number($('asm-c-per').value), bonus: Number($('asm-c-bonus').value),
              unitXp: Number($('asm-c-unit').value), passXp: Number($('asm-c-pass').value), onceXp: Number($('asm-c-once').value) };
    run(function (r) { alert(r.msg); form = null; loadAssessAdmin(); }).setAssessmentConfig(cc(), JSON.stringify(c), teacher());
  };

  // ======================================================================
  // 🎓 나의 레벨 (국민 → 용돈기입장 탭)
  // ======================================================================
  window.lvLoadWallet = function (boxId, sno) {
    var box = $(boxId); if (!box) return;
    if (!sno) { box.innerHTML = '<div class="wt-empty"><div>🙋</div>위에서 학생을 선택하세요.</div>'; return; }
    box.innerHTML = '<div class="empty-msg">불러오는 중...</div>';
    google.script.run.withSuccessHandler(function (r) {
      if (!r || !r.success) { box.innerHTML = fail(r && r.msg); return; }
      renderMy(box, r);
    }).withFailureHandler(function (e) { box.innerHTML = fail(e.message); }).getMyLevel(cc(), sno);
  };
  function renderMy(box, r) {
    var pct = Math.round(r.inLevel / r.per * 100), left = r.per - r.inLevel, em = String(r.levelName).split(' ')[0];
    var h = '<div class="lv-hero"><div class="lv-badge"><span class="lv-em">' + em + '</span><span class="lv-no">Lv.' + r.level + '</span></div><div class="lv-main">' +
      '<div class="lv-name">' + E(r.levelName) + '</div>' +
      '<div class="lv-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="lv-txt">경험치 <b>' + r.xp.toLocaleString() + '</b> · 다음 레벨 <b>' + E(r.nextName) + '</b>까지 경험치 <b>' + left + '</b> 남았어요!</div>' +
      (r.bonus ? '<div class="lv-bonus">🎁 레벨이 오르면 성과금 <b>' + won(r.bonus) + '</b>를 받아요</div>' : '') + '</div></div>';
    var how = [];
    if (r.unitXp > 0) how.push('단원평가 <b>1점당 +' + r.unitXp + '</b> (85점이면 +' + Math.round(85 * r.unitXp) + ')');
    if (r.passXp > 0) how.push('형성평가 <b>통과하면 +' + r.passXp + '</b>');
    if (r.onceXp > 0) how.push('📗 수학 익힘책 <b>한 번에 통과하면 +' + r.onceXp + '</b>');
    h += '<div class="lv-how">💡 경험치 쌓는 법: ' + how.join(' · ') + '</div>';
    if (r.awards.length) h += '<div class="ins-sec lv-sec">🏅 나의 상</div><div class="lv-awards">' + r.awards.map(function (a) {
      return '<div class="lv-aw"><div class="lv-aw-ic">🏅</div><div><b>' + E(a.title) + '</b><small>' + E(a.date) + (a.why ? ' · ' + E(a.why) : '') + '</small></div></div>';
    }).join('') + '</div>';
    var subs = r.subjects.filter(function (s) { return r.sub[s]; }).concat(Object.keys(r.sub).filter(function (s) { return r.subjects.indexOf(s) === -1; }));
    h += '<div class="lv-sec">📚 과목별 나의 기록</div>';
    h += subs.length ? '<div class="lv-subs">' + subs.map(function (s) {
      var x = r.sub[s];
      return '<div class="lv-sub"><div class="lv-sn">' + E(s) + '</div>' +
        '<div class="lv-sv">' + (x.avg != null ? '<b>' + x.avg + '</b>점<small>단원평가 평균 (' + x.n + '번)</small>' : '<small>단원평가 아직 없음</small>') + '</div>' +
        ((x.pass + x.fail) ? '<div class="lv-pf">✅ 형성평가 통과 <b>' + x.pass + '</b> / ' + (x.pass + x.fail) + '</div>' : '') +
        ((x.once + x.retry) ? '<div class="lv-pf book">📗 익힘책 한 번에 통과 <b>' + x.once + '</b> / ' + (x.once + x.retry) + '</div>' : '') + '</div>';
    }).join('') + '</div>' : '<div class="wt-empty"><div>📝</div>아직 평가 기록이 없어요.</div>';
    if (r.tests.length) h += '<div class="lv-sec">🗒️ 최근 평가</div><div class="don-list">' + r.tests.slice(0, 20).map(function (t) {
      var v = t.kind === 'unit' ? '<b class="lv-pt">' + t.v + '점</b>' : t.kind === 'book' ? (t.v === 'O' ? '<b class="lv-p">⭕ 한 번에 통과!</b>' : '<b class="lv-f">🔁 다시 해서 통과</b>') : (t.v === 'P' ? '<b class="lv-p">⭕ 통과</b>' : '<b class="lv-f">다시 도전!</b>');
      return '<div class="don-row"><span class="don-d">' + E(t.date) + '</span><span class="don-m">' + ({ unit: '📝 ', form: '✅ ', book: '📗 ' }[t.kind] || '') + E(t.subject) + ' · ' + E(t.title) + '</span>' + v + '</div>';
    }).join('') + '</div>';
    box.innerHTML = h;
    if (typeof anime === 'function' && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches))
      anime({ targets: box.querySelector('.lv-bar i'), width: ['0%', pct + '%'], duration: 900, easing: 'easeOutCubic' });
  }
})();
