// ============================================================
// 전역 상태
// ============================================================
var _cc='', _sno='', _adminCC='', _isTeacher=false, _myJob='';
var _stuList=[];
var _teacherMode='inc';
var _bills=[];
var _wsItems=[];
var _wsCorpTaxAccrued = 0;
var _allDepositList = [];
var _allTreasuryList = [];
var _treasuryMode = 'inc';
var _allTeacherTreasuryList = [];
var _depositCreditMap = { 1: 1, 2: 2, 3: 3, 4: 5 };
var _depositPenalties = null; // 중도 해지 하락 점수 [1주,2주,3주,4주]
var _creditPendingMap = {};
var _creditGradeSettings = [
  {grade:1,minScore:90,emoji:'👑'},{grade:2,minScore:80,emoji:'💎'},
  {grade:3,minScore:70,emoji:'🏆'},{grade:4,minScore:60,emoji:'⭐'},
  {grade:5,minScore:50,emoji:'🌟'},{grade:6,minScore:40,emoji:'🌿'},
  {grade:7,minScore:30,emoji:'🌱'},{grade:8,minScore:20,emoji:'🍂'},
  {grade:9,minScore:10,emoji:'🌧️'},{grade:10,minScore:0,emoji:'⚡'}
];
var _hwPendingSaves  = {};  // debounce 대기 저장 항목
var _hwSaveTimer     = null; // debounce 타이머
var _hwSaveInFlight  = false; // ★ 서버에 저장 통신이 진행 중인지 여부
var _hwReportCache   = null; // 마스터 통계 프론트 캐시
var _hwReportCacheAt = 0;    // 캐시 저장 시각

// ============================================================
// 로딩 스피너 제어
// ============================================================
function showLoading() {
  document.getElementById('loading-overlay').style.display = 'flex';
}

function hideLoading() {
  document.getElementById('loading-overlay').style.display = 'none';
}

// ============================================================
// 공통 유틸
// ============================================================
function $(id){return document.getElementById(id);}
// 버튼 onclick 안의 '글자'로 넣을 때 (이름에 ' 가 있어도 버튼이 고장 나지 않게)
function escJs(s){return esc(String(s==null?'':s).replace(/\\/g,'\\\\').replace(/'/g,"\\'"));}
function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

// 목록에서 그 줄의 지문(chk) 찾기 — 서버가 '그사이 바뀐 줄'인지 확인하는 데 씀
function chkOf(list, rowNo){ var x=(list||[]).find(function(d){ return String(d.rowNo)===String(rowNo); }); return x?x.chk:null; }
function trChkOf(rowNo){ var c=$('teacher-treasury-container'); return chkOf(c&&c.offsetParent?_allTeacherTreasuryList:_allTreasuryList, rowNo); }
function go(id){
  document.querySelectorAll('.view').forEach(function(v){ v.classList.remove('active'); });

  var target = document.getElementById(id);
  if(!target){
    console.warn('[go] 뷰 없음: ' + id);
    showToast('⚠️ 패널을 찾을 수 없습니다. 관리자에게 문의하세요.');
    var dash = document.getElementById('view-student-dashboard');
    if(dash) dash.classList.add('active');
    var nav = document.getElementById('main-nav');
    if(nav) nav.style.display = 'none';
    window.scrollTo(0, 0);
    return;
  }

  target.classList.add('active');

  var hideNav = [
    'view-master-dashboard','view-citizen-wallet','view-student-dashboard',
    'view-bank','view-police','view-stock','view-realtor','view-credit-mgr',
    'view-tax-office','view-asset-inspect','view-stats-office','view-wholesale'
  ];
  var nav = document.getElementById('main-nav');
  if(nav) nav.style.display = hideNav.indexOf(id) !== -1 ? 'none' : 'flex';
  window.scrollTo(0, 0);
}

function showToast(msg,ms){
  var t=$('toast'); t.textContent=msg; t.style.display='block';
  setTimeout(function(){t.style.display='none'},ms||2500);
}

function showBankrupt(){ $('bankrupt-overlay').style.display='flex'; }
function closeBankrupt(){ $('bankrupt-overlay').style.display='none'; }

function creditGrade(score){
  var s = Number(score)||0;
  var sorted = _creditGradeSettings.slice().sort(function(a,b){ return b.minScore-a.minScore; });
  for(var i=0; i<sorted.length; i++){
    if(s >= sorted[i].minScore){
      return {
        num:   String(sorted[i].grade),
        label: sorted[i].emoji+' '+sorted[i].grade+'등급',
        emoji: sorted[i].emoji,
        grade: sorted[i].grade
      };
    }
  }
  var last = sorted[sorted.length-1];
  return { num: String(last.grade), label: last.emoji+' '+last.grade+'등급', emoji: last.emoji, grade: last.grade };
}

// ============================================================
// 인증 & 로그인
// ============================================================
function authTab(type){
  $('tl').classList.toggle('active',type==='login');
  $('ts2').classList.toggle('active',type==='signup');
  $('fla').style.display=type==='login'?'block':'none';
  $('fsa').style.display=type==='signup'?'block':'none';
}

function doSignup(){
  var form={name:$('sn').value,email:$('se').value,password:$('sp').value,securityQ:$('sq').value,securityA:$('sa').value};
  if(!form.name||!form.email||!form.password||!form.securityA)return alert('빈칸을 모두 채워주세요!');
  google.script.run.withSuccessHandler(function(r){
    alert(r.msg); if(r.success) authTab('login');
  }).registerTeacher(form);
}

function doLogin(){
  var form={email:$('le').value,password:$('lp').value};
  if(!form.email||!form.password)return alert('정보를 모두 입력해 주세요.');
  var remember = $('remember-me') ? $('remember-me').checked : false;
  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      _isTeacher=true;
      $('lobby-name').innerText=r.name;
      $('nav-login-btn').style.display='none';
      $('nav-master-btn').style.display='block';

      // ★ 계정 저장하기 체크 시 localStorage에 저장 (브라우저 재방문 시 자동 로그인)
      if(remember){
        try{ localStorage.setItem('smtm_remember_teacher', JSON.stringify({email:form.email, password:form.password})); }catch(e){}
      } else {
        try{ localStorage.removeItem('smtm_remember_teacher'); }catch(e){}
      }

      go('view-teacher-lobby');
    } else alert(r.msg);
  }).loginTeacher(form);
}

function doCreateClass(){
  var form={className:$('cn').value,classCode:$('cc2').value,adminName:$('ca').value,adminPassword:$('cp').value};
  if(!form.className||!form.classCode||!form.adminName||!form.adminPassword)return alert('빈칸을 채워주세요!');
  google.script.run.withSuccessHandler(function(r){
    alert(r.msg);
    if(r.success){
      _adminCC=form.classCode;
      _cc=form.classCode; _sno=''; _myJob='';
      $('dash-title').innerText=form.adminName;
      go('view-master-dashboard'); // ★ 마스터 대시보드로 이동
      loadList();
      refreshMasterPendingBadges();
      ensureTeacherAccountFor(form.classCode, form.adminName);
    }
  }).createClass(form);
}

function doAdminLogin(){
  if(!_isTeacher){alert('마스터 대시보드는 선생님 계정으로 로그인한 분만 입장할 수 있습니다.');return;}
  var code=$('ac').value, pw=$('ap').value;
  if(!code||!pw)return alert('입력란을 채워주세요!');

  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      _adminCC=r.classCode;
      _cc=r.classCode;
      _sno=''; _myJob='';
      $('dash-title').innerText=r.adminName;
      
      // 1. 우측 상단 내 직업 표시에 '선생님' 띄우기
      if($('my-job-label')) $('my-job-label').innerText = '선생님 (마스터)';

      // 2. ★ 교사 로그인 시 학생 대시보드의 마스터 관리 버튼을 보여줍니다!
      if($('teacher-to-master-btn')) $('teacher-to-master-btn').style.display='inline-block';

      go('view-student-dashboard');
      renderStudentTiles();
      loadList();
      loadBankSettings();
      refreshMasterPendingBadges();
      ensureTeacherAccountFor(r.classCode, r.adminName);

      var sessionData={role:'teacher',classCode:r.classCode,adminName:r.adminName};
      sessionStorage.setItem('smtm_session',JSON.stringify(sessionData));
    } else {
      alert(r.msg);
    }
  }).loginClassAdmin(code,pw);
}

function clickNavMaster(){
  if(_adminCC){
    go('view-master-dashboard');
  } else {
    go('view-teacher-lobby');
    showToast('학급을 먼저 선택해 주세요.');
  }
}

function doLogout(){
  sessionStorage.removeItem('smtm_session');
  try{ localStorage.removeItem('smtm_remember_teacher'); }catch(e){}
  _adminCC=''; _cc=''; _isTeacher=false; if(typeof stopBadgeWatch==='function') stopBadgeWatch();
  document.querySelectorAll('input').forEach(function(i){i.value='';});
  $('nav-login-btn').style.display='inline-flex';
  $('nav-master-btn').style.display='none';
  go('view-home');
}

function studentLogout(){
  sessionStorage.removeItem('smtm_session');
  if(_isTeacher){doLogout();return;}
  _cc='';_sno='';_myJob='';
  go('view-home');
}

// ============================================================
// 마스터 대시보드 탭
// ============================================================
function mdTab(panelId, tabEl){
  document.querySelectorAll('.mh-tab').forEach(function(t){t.classList.remove('act')});
  document.querySelectorAll('.md-panel').forEach(function(p){p.classList.remove('act')});

  // ★ md-panel 클래스 밖에 있는 서브패널도 명시적으로 숨김
  ['cad-panel-report','cad-panel-manual','cad-panel-grade','cad-panel-coupon'].forEach(function(id){
    var p=$(id); if(p) p.style.display='none';
  });

  if(tabEl) tabEl.classList.add('act');
  $(panelId).classList.add('act');

  if(panelId==='md-citizens')          { loadList(); }
  if(panelId==='md-salary')            { loadSalaryTable(); }
  if(panelId==='md-bank-admin')        { loadBankSettings(); loadDepositCreditSettings(); loadAllDeposits(); }
  if(panelId==='md-tax-admin')         { refreshTaxSels(); loadDonationAdmin(); }
  if(panelId==='md-credit-admin')      { creditAdminTab('report', $('cad-tab1')); }
  if(panelId==='md-stats')             { loadStats(); loadHomeworkCreditSettings(); }
  if(panelId==='md-wallet')            { refreshTeacherSel(); }
  if(panelId==='md-treasury-approval') { loadTeacherTreasury(); loadTreasuryMenuEditor(); }
  if(panelId==='md-fulllog'){ loadFullLog(); }
  if(panelId==='md-stock-admin'){ if(typeof loadStockAdmin==='function') loadStockAdmin(); }
  if(panelId==='md-police'){ loadPoliceAdmin(); }
  if(panelId==='md-newsroom'){ if(typeof loadNewsroom==='function') loadNewsroom(); }
  if(panelId==='md-assess'){ if(typeof loadAssessAdmin==='function') loadAssessAdmin(); }
  if(panelId==='md-budget'){ if(typeof loadBudgetAdmin==='function') loadBudgetAdmin(); }

  refreshMasterPendingBadges(); // ★ 탭 전환마다 결재 대기 배지 갱신
}

// ── 마스터 대시보드 결재 대기 배지 갱신 (국고 승인 / 신용 관리) ──
// 위쪽 탭 배지(mh-badge-OO)와 홈 타일 배지(tile-badge-OO)를 함께 바꿈. 숫자가 늘면 톡 튀어 오름
function setPendingBadge(kind, n){
  ['mh-badge-'+kind, 'tile-badge-'+kind].forEach(function(id){
    var b=$(id); if(!b) return;
    var before=parseInt(b.textContent)||0, wasShown=b.style.display!=='none';
    if(n>0){
      b.textContent=n; b.style.display='inline-block';
      if((!wasShown || n>before) && window.anime && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)){
        anime.remove(b);
        anime({ targets:b, scale:[0.3,1], duration:650, easing:'easeOutElastic(1, .5)', complete:function(){ b.style.transform=''; } });
      }
    } else b.style.display='none';
  });
}

function refreshMasterPendingBadges(){
  var targetCC = _adminCC || _cc;
  if(!targetCC) return;
  startBadgeWatch(targetCC);
  google.script.run
    .withSuccessHandler(function(r){
      if(!r || !r.success) return;
      setPendingBadge('treasury', r.treasury);
      setPendingBadge('credit', r.credit);
      setPendingBadge('stats', r.stats);
      setPendingBadge('police', r.police||0);
      if((r.police||0)>0 && $('md-police') && $('md-police').classList.contains('act')) loadPoliceAdmin();
    })
    .withFailureHandler(function(){})
    .getMasterPendingBadgeCounts(targetCC);
}

// ── 선생님 화면이 켜져 있는 동안 배지를 계속 최신으로 ──
//  1) 실시간: 국고·신용·과제 시트가 바뀌면 바로 (Firebase)
//  2) 혹시 놓칠 때를 대비해 20초마다, 그리고 창으로 돌아올 때마다 한 번 더 확인
var _badgeWatchCC='', _badgeWatchStop=null, _badgeTimer=null, _badgeDebounce=null;
function startBadgeWatch(cc){
  if(!_isTeacher || !cc || cc===_badgeWatchCC) return;
  stopBadgeWatch();
  _badgeWatchCC=cc;
  var soon=function(){ clearTimeout(_badgeDebounce); _badgeDebounce=setTimeout(refreshMasterPendingBadges, 400); };
  if(typeof ssmWatchSheets==='function') _badgeWatchStop=ssmWatchSheets(cc, ['Homework','Treasury','CreditPending','FineRequests'], soon);
  _badgeTimer=setInterval(function(){ if(!document.hidden && _isTeacher) refreshMasterPendingBadges(); }, 20000);
}
function stopBadgeWatch(){
  if(_badgeWatchStop){ try{ _badgeWatchStop(); }catch(e){} }
  _badgeWatchStop=null; clearInterval(_badgeTimer); _badgeTimer=null; _badgeWatchCC='';
}
document.addEventListener('visibilitychange', function(){ if(!document.hidden && _isTeacher && (_adminCC||_cc)) refreshMasterPendingBadges(); });

// ============================================================
// 학생 명단 관리
// ============================================================
function loadList(){
  if(!_adminCC)return;
  $('stu-tbody').innerHTML='<tr><td colspan="8" class="empty-msg">불러오는 중...</td></tr>';
  google.script.run.withSuccessHandler(function(r){
    if(!r.success){showToast('⚠️ '+r.msg);return;}
    _stuList=r.list;
    renderList(r.list);
    if(typeof fillListAvatars==='function') fillListAvatars(_adminCC);
    $('stu-cnt-pill').textContent=r.list.length+'명';
    refreshAllSelects();
  }).getStudentList(_adminCC);
}

function renderList(list){
  var tb=$('stu-tbody');
  if(!list||!list.length){
    tb.innerHTML='<tr><td colspan="9" class="empty-msg">등록된 학생이 없습니다.</td></tr>';
    return;
  }
  var h='';
  list.forEach(function(s){
    var sno=s.studentNo;
    var isBankrupt=(s.card<0||s.bank<0);
    h+='<tr data-sno="'+esc(String(sno))+'" oninput="stuRowEdited(this,event)" onchange="stuRowEdited(this,event)">'+
      // 체크박스
      '<td style="text-align:center;"><input type="checkbox" class="stu-check" value="'+sno+'" style="width:16px;height:16px;cursor:pointer;accent-color:var(--purple);"></td>'+
      // 번호
      '<td><span class="list-av" data-av-sno="'+sno+'"></span><span class="no-bdg">'+sno+'</span>'+(isTeacherSno(sno)?'<span class="teacher-bdg">👑 선생님</span>':'')+(isBankrupt?'<span class="bankrupt-badge" style="margin-left:4px;">파산</span>':'')+'</td>'+
      // 이름
      '<td><input value="'+esc(s.name)+'" placeholder="이름" id="nm-'+sno+'" style="width:90px;"></td>'+
      // 직업
      '<td>'+jobPicker(sno, s.job)+'</td>'+
      // 접속코드 (직접 수정 가능)
      '<td><div style="display:flex;align-items:center;gap:4px;">'+
        '<input type="text" id="cd-'+sno+'" value="'+(s.code||'')+'" maxlength="10" '+
          'style="width:88px;padding:5px 8px;border:1.5px solid var(--border);border-radius:8px;font-size:12px;font-family:monospace;letter-spacing:2px;text-transform:uppercase;background:var(--surf);">'+
        '<button class="btn btn-sm" style="background:#F0FDF4;color:#10B981;box-shadow:none;border:1px solid #A7F3D0;padding:5px 8px;font-size:11px;" onclick="doUpdateCode(\''+sno+'\')" title="코드 저장"><i class="fa-solid fa-check"></i></button>'+
        '<button class="btn btn-sm" style="background:#FFF7ED;color:#C2410C;box-shadow:none;border:1px solid #FED7AA;padding:5px 8px;font-size:11px;" onclick="doRegenOne(\''+sno+'\')" title="랜덤 재발급"><i class="fa-solid fa-rotate"></i></button>'+
      '</div></td>'+
      // 카드·은행·신용
      '<td><span class="ac">'+Number(s.card).toLocaleString()+'</span></td>'+
      '<td><span class="bc">'+Number(s.bank).toLocaleString()+'</span></td>'+
      '<td><span class="cr">'+s.credit+'점</span></td>'+
      // 관리 버튼
      '<td style="display:flex;gap:5px;">'+
        '<button class="btn btn-sm" style="background:#EFF6FF;color:var(--blue);box-shadow:none;border:1px solid #BFDBFE;" onclick="doUpdate(\''+sno+'\')"><i class="fa-solid fa-check"></i></button>'+
        '<button class="btn btn-sm btn-red" onclick="doDel(\''+sno+'\')"><i class="fa-solid fa-trash"></i></button>'+
      '</td></tr>';
  });
  tb.innerHTML=h;
  stuSelCount();
}

// 학생 선택 목록 글자: "3번 홍길동 [은행청장] · 💳 1,200 · 🏦 300"
function stuOptLabel(s, withJob){
  var n=function(v){return (Number(v)||0).toLocaleString();};
  return s.studentNo+'번 '+(s.name||'(이름없음)')+(withJob&&s.job?' ['+s.job+']':'')+
    '  ·  💳 '+n(s.card)+'  ·  🏦 '+n(s.bank);
}

// ── 한 학생이 직업을 여러 개 가질 수 있음: 직업 칸에 "경찰서장, 도매상인"처럼 쉼표로 이어서 저장 ──
var JOB_NAMES=['대통령','은행청장','국세청장','신용등급관리위원장','재산조사국장','부동산 중개인','통계청장','도매상인','경찰서장','증권회사'];
function jobsOf(job){ return String(job||'').split(/\s*,\s*/).filter(Boolean); }
function hasJob(job, name){ return jobsOf(job).indexOf(name)!==-1; }
// 직업별 급여를 모두 더함 (직업이 없으면 국민 급여)
function jobSalary(job){
  var js=jobsOf(job); if(!js.length) js=['국민'];
  return js.reduce(function(sum,j){ return sum+(_salaryTable[j]||_salaryTable['국민']||0); },0);
}
function jobPicker(sno, job){
  var mine=jobsOf(job), all=JOB_NAMES.concat(mine.filter(function(j){ return JOB_NAMES.indexOf(j)===-1; }));
  return '<details class="jb-pick"><summary id="jbs-'+sno+'">'+esc(mine.join(', ')||'국민')+'</summary><div class="jb-menu">'+
    all.map(function(j){ return '<label><input type="checkbox" value="'+esc(j)+'"'+(mine.indexOf(j)!==-1?' checked':'')+' onchange="jobPicked(\''+sno+'\')"> '+esc(j)+'</label>'; }).join('')+
    '<div class="jb-hint">아무것도 고르지 않으면 국민</div></div><input type="hidden" id="jb-'+sno+'" value="'+esc(mine.join(', '))+'"></details>';
}
function jobPicked(sno){
  var box=$('jb-'+sno).parentNode, v=[].map.call(box.querySelectorAll('input[type=checkbox]:checked'),function(c){ return c.value; }).join(', ');
  $('jb-'+sno).value=v; $('jbs-'+sno).textContent=v||'국민';
}
function jobOptions(selected){
  var jobs=['','대통령','은행청장','국세청장','신용등급관리위원장','재산조사국장','부동산 중개인','통계청장','도매상인','경찰서장','증권회사'];
  var labels={'':'국민','대통령':'대통령','은행청장':'은행청장','국세청장':'국세청장','신용등급관리위원장':'신용등급관리위원장','재산조사국장':'재산조사국장','부동산 중개인':'부동산 중개인','통계청장':'통계청장','도매상인':'도매상인','경찰서장':'경찰서장','증권회사':'증권회사'};
  return jobs.map(function(j){return '<option value="'+j+'"'+(j===(selected||'')?'selected':'')+'>'+labels[j]+'</option>';}).join('');
}

function refreshAllSelects(){
  var sel1=$('ind-pay-stu');
  if(sel1){sel1.innerHTML='<option value="">-- 학생 선택 --</option>';_stuList.forEach(function(s){var o=document.createElement('option');o.value=s.studentNo;o.textContent=stuOptLabel(s);sel1.appendChild(o);});}
  var sel2=$('tax-stu');
  if(sel2){sel2.innerHTML='<option value="">-- 학생 선택 --</option>';_stuList.forEach(function(s){var o=document.createElement('option');o.value=s.studentNo;o.textContent=stuOptLabel(s);sel2.appendChild(o);});}
  var sel3=$('teacher-stu-sel');
  if(sel3){sel3.innerHTML='<option value="">-- 학생을 선택하세요 --</option>';_stuList.forEach(function(s){var o=document.createElement('option');o.value=s.studentNo;o.textContent=stuOptLabel(s,true);sel3.appendChild(o);});}
}

function doBulk(){
  var s=$('bs').value,c=$('bc2').value;
  if(!c)return alert('생성 인원 수를 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);if(r.success)loadList();
  }).bulkCreateStudents(_adminCC,c,s);
}

async function doRegenAll(){
  if(!await uiConfirm('모든 학생의 접속코드를 새로 발급합니까?'))return;
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'🔄 '+r.msg:'⚠️ '+r.msg);if(r.success)loadList();
  }).regenerateAllCodes(_adminCC);
}

function doRegenOne(sno){
  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      var el=$('cd-'+sno);
      if(el) el.value=r.code;  // ← textContent에서 value로 변경
      showToast('🔄 '+sno+'번 코드: '+r.code);
    } else showToast('⚠️ '+r.msg);
  }).regenerateStudentCode(_adminCC,sno);
}

function doAddStudent(){
  var no=$('an').value,name=$('aname').value,job=$('ajob').value;
  if(!no)return alert('학생 번호를 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg+' (코드: '+r.code+')':'⚠️ '+r.msg);
    if(r.success){$('an').value='';$('aname').value='';$('ajob').value='';loadList();}
  }).addStudent(_adminCC,no,name,job);
}

function doUpdate(sno){
  var name=$('nm-'+sno).value,job=$('jb-'+sno).value;
  google.script.run.withSuccessHandler(function(r){showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);if(r.success)loadList();}).updateStudent(_adminCC,sno,name,job);
}

async function doDel(sno){
  var c=await confirmStudentLeave([sno]); if(!c) return;
  showLoading();
  google.script.run.withSuccessHandler(function(r){hideLoading();showToast(r.success?'🗑️ '+r.msg:'⚠️ '+r.msg);if(r.success)loadList();})
  .withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); }).deleteStudent(_adminCC,sno,c.toTreasury);
}
// ============================================================
// 💾 학급 자료 백업·되돌리기 (#78) — 서버: exportClassBackup · importClassBackup
// ============================================================
function _backupName(b){
  var d=new Date(b.at), p=function(n){ return ('0'+n).slice(-2); };
  var who=String(b.className||b.classCode||'학급').replace(/[\\/:*?"<>|\s]+/g,'_');
  return '쇼미더머니_'+who+'_'+d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'_'+p(d.getHours())+p(d.getMinutes())+'.json';
}
// 지금 학급 자료를 파일로 내려받음. done(성공여부, 파일이름)
function backupDownload(done){
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success){ if(done) done(false); return alert('⚠️ 백업하지 못했어요.\n\n'+((r&&r.msg)||'')); }
    var name=_backupName(r.backup), a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(r.backup)],{type:'application/json'}));
    a.download=name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 10000);
    if(done) done(true, name);
  }).withFailureHandler(function(e){ if(done) done(false); alert('⚠️ 백업하지 못했어요.\n\n'+e.message); })
  .exportClassBackup(_adminCC, _isTeacher===true);
}
function doBackupSave(){
  if(!_adminCC) return alert('학급을 먼저 선택해 주세요.');
  showLoading();
  backupDownload(function(ok, name){ hideLoading(); if(ok) showToast('💾 백업 파일을 저장했어요 ('+name+')', 4500); });
}
function doBackupPick(){ var f=$('backup-file'); if(!f) return; f.value=''; f.click(); }
async function doBackupRestore(input){
  var file=input.files&&input.files[0]; if(!file) return;
  var b=null;
  try{ b=JSON.parse(await file.text()); }catch(e){}
  if(!b||b.app!=='smtm-backup'||!b.sheets) return alert('⚠️ 쇼미더머니 나라 백업 파일이 아니에요.\n\n"백업 파일 저장"으로 받은 .json 파일을 골라 주세요.');
  if(String(ssmNormCC(b.classCode))!==String(ssmNormCC(_adminCC))) return alert('⚠️ 다른 학급('+b.classCode+')의 백업 파일이에요.\n\n지금 학급('+_adminCC+')의 백업 파일을 골라 주세요.');
  var when=new Date(b.at).toLocaleString('ko-KR'), stu=Math.max(0,(b.sheets.Students||[]).length-1), tx=Math.max(0,(b.sheets.Transactions||[]).length-1);
  if(!await uiConfirm('[백업에서 되돌리기]\n\n파일: '+file.name+'\n백업한 때: '+when+'\n학생 '+stu+'명 · 거래 기록 '+tx+'줄\n\n학급의 모든 자료(잔액·기록·예금·주식·부동산·설정)가 이 백업을 저장한 때로 돌아가요.\n그 뒤에 생긴 기록은 사라져요.\n\n되돌릴까요?')) return;
  if(!await uiConfirm('❗ 마지막 확인이에요.\n\n되돌리기 전에 지금 상태도 백업 파일로 한 번 더 저장해 둘게요.\n(잘못 골랐으면 그 파일로 다시 되돌리면 돼요)\n\n정말 되돌릴까요?')) return;
  showLoading();
  backupDownload(function(ok){
    if(!ok){ hideLoading(); return; }   // 지금 상태를 못 저장했으면 되돌리지 않음
    google.script.run.withSuccessHandler(function(r){
      hideLoading();
      if(!r||!r.success) return alert('⚠️ 되돌리지 못했어요.\n\n'+((r&&r.msg)||''));
      showToast('✅ '+r.msg, 4500);
      if(typeof loadFullLog==='function') loadFullLog();
      loadList(); refreshMasterPendingBadges();
    }).withFailureHandler(function(e){ hideLoading(); alert('⚠️ 되돌리지 못했어요.\n\n'+e.message); })
    .importClassBackup(_adminCC, JSON.stringify(b), _isTeacher===true);
  });
}

// ── 학생 삭제 전: 남은 재산을 보여 주고, 남은 돈을 국고에 넣을지 물어봄 (#78). 취소하면 null ──
async function confirmStudentLeave(snos){
  showLoading();
  var r=await new Promise(function(ok){
    google.script.run.withSuccessHandler(ok).withFailureHandler(function(e){ ok({success:false,msg:e.message}); }).previewStudentLeave(_adminCC, snos);
  });
  hideLoading();
  if(!r||!r.success){ alert('⚠️ '+((r&&r.msg)||'학생 정보를 불러오지 못했어요.')); return null; }
  if(!r.list.length){ alert('⚠️ 지울 학생을 찾지 못했어요. 새로고침해 주세요.'); return null; }
  var won=function(n){ return Number(n||0).toLocaleString(); };
  var lines=r.list.map(function(s){
    var p=[];
    if(s.card) p.push('카드 '+won(s.card));
    if(s.bank) p.push('예금 '+won(s.bank));
    if(s.stock) p.push('주식 '+won(s.stock));
    if(s.re) p.push('부동산 '+s.re+'개');
    if(s.lot) p.push('복권·연금 '+s.lot+'장');
    return s.sno+'번 '+(s.name||'')+(p.length?' : '+p.join(' · '):' : 남은 재산 없음');
  });
  if(!await uiConfirm('[학생 '+r.list.length+'명 삭제]\n\n'+lines.slice(0,12).join('\n')+(lines.length>12?'\n… 외 '+(lines.length-12)+'명':'')+
    '\n\n학생과 함께 그 학생의 거래 기록·예금·주식·복권·신청 기록도 지워져요.\n가진 부동산은 매물로 돌아가요.\n그래서 같은 번호로 새 학생을 만들어도 예전 기록을 이어받지 않아요.\n\n💡 걱정되면 먼저 전체 로그 → 💾 백업 파일 저장을 눌러 두세요.\n\n삭제할까요?')) return null;
  var toT=false;
  if(r.total>0) toT=await uiConfirm('[남은 재산 '+won(r.total)+' 머니]\n\n지우는 학생에게 남은 돈(카드·예금·주식 값)을 우리 반 국고에 넣을까요?\n\n확인 → 국고에 넣기\n취소 → 그냥 없애기');
  return { toTreasury: toT };
}

// ============================================================
// 급여 지급
// ============================================================
function refreshPaySels(){
  var sel=$('ind-pay-stu');
  if(sel){sel.innerHTML='<option value="">-- 학생 선택 --</option>';_stuList.forEach(function(s){var o=document.createElement('option');o.value=s.studentNo;o.textContent=stuOptLabel(s);sel.appendChild(o);});}
}

async function doBulkPay(){
  var type=$('bulk-pay-type').value,amt=$('bulk-pay-amt').value,memo=$('bulk-pay-memo').value;
  if(!amt||amt<=0)return alert('금액을 입력해 주세요.');
  if(!memo)return alert('내역을 입력해 주세요.');
  if(!await uiConfirm('전체 학생에게 '+Number(amt).toLocaleString()+' 머니를 지급합니까?'))return;
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);if(r.success)loadList();
  }).recordIncomeBulk(_adminCC,memo,amt,type);
}

function doIndPay(){
  var sno=$('ind-pay-stu').value,amt=$('ind-pay-amt').value,memo=$('ind-pay-memo').value;
  if(!sno)return alert('학생을 선택해 주세요.');
  if(!amt||amt<=0)return alert('금액을 입력해 주세요.');
  if(!memo)return alert('내역을 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
    if(r.success){$('ind-pay-amt').value='';$('ind-pay-memo').value='';loadList();}
  }).recordIncome(_adminCC,sno,memo,amt,'개별지급');
}

// ============================================================
// 은행 이자율 관리
// ============================================================
// 뉴스룸 속보가 발효 중이면 붙는 안내 (예: 📰 속보 +20%)
function newsMark(pct){
  return pct ? ' <span class="nw-mark">📰 속보 '+(pct>0?'+':'')+pct+'%</span>' : '';
}

function loadBankSettings(){
  var targetCC=_adminCC||_cc;
  if(!targetCC)return;
  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      // 설정 칸에는 원래 이자율을 보여 줌 (속보 이자율을 저장해 버리지 않게)
      if($('rate1'))$('rate1').value=r.base.r1;
      if($('rate2'))$('rate2').value=r.base.r2;
      if($('rate3'))$('rate3').value=r.base.r3;
      if($('rate4'))$('rate4').value=r.base.r4;
      if($('rate-news-note')){
        $('rate-news-note').style.display=r.newsPct?'block':'none';
        $('rate-news-note').innerHTML='📰 <b>뉴스룸 속보가 발효 중</b>이에요('+(r.newsPct>0?'+':'')+r.newsPct+'%). 지금 실제 이자율: 1주 '+r.r1+'% · 2주 '+r.r2+'% · 3주 '+r.r3+'% · 4주 '+r.r4+'%. 아래 칸은 원래 이자율이에요.';
      }
      if($('rate-prime'))$('rate-prime').value=r.prime;
      if($('rate-prime-min'))$('rate-prime-min').value=(r.primeMin==null?80:r.primeMin);
    }
  }).getBankSettings(targetCC);
}

// 예금 신용점수 설정 불러오기
function loadDepositCreditSettings(){
  var targetCC = _adminCC || _cc;
  if(!targetCC) return;
  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success) return;
      if($('credit1')) $('credit1').value = r.c1;
      if($('credit2')) $('credit2').value = r.c2;
      if($('credit3')) $('credit3').value = r.c3;
      if($('credit4')) $('credit4').value = r.c4;
      updateCreditPreviews();
      // 은행청장 패널에도 반영
      _depositCreditMap = { 1: r.c1, 2: r.c2, 3: r.c3, 4: r.c4 };
      _depositPenalties = r.penalties;
      r.penalties.forEach(function(p, k){ if($('penalty'+(k+1))) $('penalty'+(k+1)).value = p; });
    })
    .getDepositCreditSettings(targetCC);
}

// 예금 신용점수 설정 저장
function saveDepositPenaltySettings(){
  var v=[1,2,3,4].map(function(w){ return $('penalty'+w).value.trim(); });
  if(v.some(function(x){ return !/^\d+$/.test(x) || Number(x)>100; })) return alert('하락 점수는 0에서 100 사이의 숫자로 적어 주세요.');
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success ? '✅ '+r.msg : '⚠️ '+r.msg);
      if(r.success) _depositPenalties = v.map(Number);
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: ' + err.message); })
    .setDepositPenaltySettings(_adminCC, v[0], v[1], v[2], v[3]);
}

function saveDepositCreditSettings(){
  var c1=$('credit1').value, c2=$('credit2').value;
  var c3=$('credit3').value, c4=$('credit4').value;
  google.script.run
    .withSuccessHandler(function(r){
      showToast(r.success ? '✅ '+r.msg : '⚠️ '+r.msg);
      if(r.success){
        _depositCreditMap = { 1: Number(c1)||0, 2: Number(c2)||0, 3: Number(c3)||0, 4: Number(c4)||0 };
        updateCreditPreviews();
      }
    })
    .setDepositCreditSettings(_adminCC, c1, c2, c3, c4);
}

// 미리보기 숫자 업데이트
function updateCreditPreviews(){
  [1,2,3,4].forEach(function(w){
    var el=$('credit'+w);
    var prev=$('credit-preview-'+w);
    if(el && prev) prev.textContent = el.value || '0';
  });
}

function saveRates(){
  var r1=$('rate1').value,r2=$('rate2').value,r3=$('rate3').value,r4=$('rate4').value,prime=$('rate-prime').value,primeMin=($('rate-prime-min')||{}).value;
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
  }).setBankSettings(_adminCC,r1,r2,r3,r4,prime,primeMin);
}

// ============================================================
// 전체 예금 기록 불러오기 (은행청장/마스터용)
// ============================================================
// JavaScript.html 안의 loadAllDeposits() 함수 전체를 아래로 교체하세요

function loadAllDeposits(){
  var targetCC = _cc || _adminCC;
  if(!targetCC){ showToast('⚠️ 학급 코드를 찾을 수 없습니다. 다시 로그인해 주세요.'); return; }
  fillDepositCustomers();

  var container = $('deposit-records-container');
  var tbody     = $('deposit-tbody');

  if(container) container.innerHTML = '<div style="text-align:center;padding:40px;color:#aaa;font-family:Pretendard,sans-serif;font-size:15px;">⏳ 불러오는 중...</div>';
  if(tbody)     tbody.innerHTML     = '<tr><td colspan="8" class="empty-msg">⏳ 불러오는 중...</td></tr>';

  google.script.run
    .withSuccessHandler(function(r){
      _allDepositList = (r.success && r.list) ? r.list : [];

      // 은행청장 패널 카운트 뱃지
      var badge = $('deposit-total-count');
      if(badge) badge.textContent = '총 ' + _allDepositList.length + '건';

      // ① 은행청장 카드뷰
      renderDepositList(_allDepositList);

      // ② 마스터 대시보드 테이블뷰
      renderDepositTable(_allDepositList);
    })
    .withFailureHandler(function(err){
      var msg = '⚠️ 불러오기 실패: ' + err.message;
      if(container) container.innerHTML = '<div style="padding:30px;color:#ef4444;text-align:center;font-family:Pretendard,sans-serif;">'+msg+'</div>';
      if(tbody)     tbody.innerHTML     = '<tr><td colspan="8" class="empty-msg" style="color:#ef4444;">'+msg+'</td></tr>';
    })
    .getAllDeposits(targetCC);
}

function filterDeposits(){
  var keyword = ($('deposit-search') || {}).value || '';
  keyword = keyword.trim().toLowerCase();
  if(!keyword){ renderDepositList(_allDepositList); return; }
  var filtered = _allDepositList.filter(function(d){
    return (d.name||'').toLowerCase().indexOf(keyword) !== -1 ||
           String(d.studentNo).indexOf(keyword) !== -1;
  });
  renderDepositList(filtered);
}

function renderDepositList(list){
  var container = $('deposit-records-container');
  if(!container) return;

  if(!list || list.length === 0){
    container.innerHTML = '<div style="text-align:center;padding:50px 20px;color:#CBD5E1;font-family:Pretendard,sans-serif;font-size:15px;"><div style="font-size:48px;margin-bottom:12px;">📭</div>예금 기록이 없습니다.</div>';
    return;
  }

  var today = new Date(); today.setHours(0,0,0,0);
  var h = '';

  list.forEach(function(d){
    var startStr  = d.startDate  ? String(d.startDate).substring(0,10)  : '-';
    var expireStr = d.expireDate ? String(d.expireDate).substring(0,10) : '-';
    var expDate   = new Date(expireStr);
    var isExpired = today >= expDate;           // 만기일 도달 여부
    var isActive  = d.status === '활성';
    var canRedeem = isActive && isExpired;      // 만기 지급 가능
    var isMature  = d.status === '만기해지';
    var isCanceled= d.status === '중도해지';

    var interest  = Math.floor(d.principal * d.rate / 100);
    var total     = d.principal + interest;

    // ── 카드 색상 분기 ──
    var topBar, cardBg, cardBorder;
    if(canRedeem){
      topBar='#10B981'; cardBg='linear-gradient(135deg,#ECFDF5 0%,#D1FAE5 100%)'; cardBorder='2px solid #10B981';
    } else if(isActive){
      topBar='#7C3AED'; cardBg='#ffffff'; cardBorder='1px solid #E2E8F0';
    } else if(isMature){
      topBar='#94A3B8'; cardBg='#F8FAFC'; cardBorder='1px solid #CBD5E1';
    } else {
      topBar='#F59E0B'; cardBg='#FFFBEB'; cardBorder='1px solid #FDE68A';
    }

    var statusLabel = canRedeem ? '🔥 만기 도래'
      : isActive   ? '● 운용중'
      : isMature   ? '✓ 만기해지 완료'
      : isCanceled ? '✕ 중도해지'
      : d.status;

    var statusColor = canRedeem ? '#059669' : isActive ? '#3B82F6' : isMature ? '#94A3B8' : '#D97706';
    var statusBg    = canRedeem ? '#D1FAE5' : isActive ? '#EFF6FF' : isMature ? '#F1F5F9' : '#FEF3C7';

    h += '<div style="background:'+cardBg+';border:'+cardBorder+';border-radius:18px;margin-bottom:18px;box-shadow:0 4px 16px rgba(0,0,0,0.07);overflow:hidden;font-family:Pretendard,sans-serif;transition:transform 0.2s;" onmouseover="this.style.transform=\'translateY(-2px)\'" onmouseout="this.style.transform=\'none\'">';
    
    // 상단 컬러 바
    h += '<div style="background:'+topBar+';height:6px;"></div>';
    h += '<div style="padding:22px 24px;">';

    // ── 행1: 이름 + 상태 + 금액 ──
    h += '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px;">';
    h += '  <div>';
    h += '    <div style="font-family:Jua,sans-serif;font-size:22px;color:#1E293B;margin-bottom:8px;">'+esc(d.studentNo)+'번 '+esc(d.name)+'</div>';
    h += '    <div style="display:flex;gap:7px;flex-wrap:wrap;">';
    h += '      <span style="background:'+statusBg+';color:'+statusColor+';font-size:12px;font-weight:700;padding:4px 13px;border-radius:20px;">'+statusLabel+'</span>';
    h += '      <span style="background:#EEF2FF;color:#6366F1;font-size:12px;font-weight:700;padding:4px 13px;border-radius:20px;">🏦 '+esc(d.type)+' 정기예금</span>';
    h += '    </div>';
    h += '  </div>';
    // 금액 영역
    h += '  <div style="text-align:right;min-width:170px;">';
    h += '    <div style="font-size:12px;color:#94A3B8;margin-bottom:3px;font-weight:600;letter-spacing:0.3px;">납입 원금</div>';
    h += '    <div style="font-family:Jua,sans-serif;font-size:26px;color:#1E293B;line-height:1.1;">'+Number(d.principal).toLocaleString()+' 머니</div>';
    h += '    <div style="font-size:13px;color:#10B981;font-weight:700;margin-top:4px;">수령 예정 → '+Number(total).toLocaleString()+' 머니</div>';
    h += '  </div>';
    h += '</div>';

    // ── 행2: 정보 칩 ──
    h += '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">';
    h += '  <span style="background:#F1F5F9;color:#475569;font-size:13px;font-weight:600;padding:6px 14px;border-radius:20px;">📅 만기: '+expireStr+'</span>';
    h += '  <span style="background:#EFF6FF;color:#3B82F6;font-size:13px;font-weight:600;padding:6px 14px;border-radius:20px;">이율: '+d.rate+'%</span>';
    h += '  <span style="background:#F5F3FF;color:#7C3AED;font-size:13px;font-weight:600;padding:6px 14px;border-radius:20px;">이자: +'+Number(interest).toLocaleString()+' 머니</span>';
    h += '  <span style="background:#ECFDF5;color:#059669;font-size:13px;font-weight:700;padding:6px 14px;border-radius:20px;">총액: '+Number(total).toLocaleString()+' 머니</span>';
    h += '</div>';

    // ── 행3: 날짜 + 액션 버튼 ──
    h += '<div style="display:flex;justify-content:space-between;align-items:center;border-top:1.5px dashed #E2E8F0;padding-top:14px;">';
    h += '  <div style="font-size:12px;color:#94A3B8;">📆 '+startStr+' ~ '+expireStr+'</div>';
    h += '  <div style="display:flex;gap:8px;align-items:center;">';

    if(canRedeem){
      h += '<button onclick="processMaturity('+d.rowNo+',\''+esc(d.studentNo)+'\','+d.principal+','+d.rate+')" style="background:#10B981;color:white;border:none;padding:9px 20px;font-size:14px;font-weight:700;border-radius:10px;cursor:pointer;font-family:Pretendard,sans-serif;box-shadow:0 3px 10px rgba(16,185,129,0.35);">💵 만기 지급</button>';
    } else if(isActive){
      h += '<button onclick="cancelDeposit('+d.rowNo+',\''+esc(d.studentNo)+'\','+d.principal+')" style="border:1.5px solid #EF4444;color:#EF4444;background:white;padding:7px 15px;font-size:13px;font-weight:700;border-radius:10px;cursor:pointer;font-family:Pretendard,sans-serif;">중도 해지 🚫</button>';
    }

    if(isActive && _isTeacher){
      h += '<button onclick="editDeposit('+d.rowNo+',\''+esc(d.studentNo)+'\',\''+escJs(d.name)+'\','+d.principal+','+d.rate+',\''+startStr+'\',\''+expireStr+'\')" title="수정" style="background:#F8FAFC;color:#64748B;border:1.5px solid #E2E8F0;padding:8px 12px;font-size:15px;border-radius:10px;cursor:pointer;">✏️</button>';
    }
    if(!isActive || _isTeacher) h += '<button onclick="deleteDeposit('+d.rowNo+',\''+esc(d.studentNo)+'\')" title="삭제" style="background:#FFF5F5;color:#EF4444;border:1.5px solid #FECACA;padding:8px 12px;font-size:15px;border-radius:10px;cursor:pointer;">🗑️</button>';

    h += '  </div>';
    h += '</div>';
    h += '</div></div>'; // card-body, card
  });

  container.innerHTML = h;
}

// ── 마스터 대시보드 전체 예금 현황 테이블 렌더링 ──
function renderDepositTable(list){
  var tbody = $('deposit-tbody');
  if(!tbody) return;

  if(!list || list.length === 0){
    tbody.innerHTML = '<tr><td colspan="8" class="empty-msg">예금 기록이 없습니다.</td></tr>';
    return;
  }

  var today = new Date(); today.setHours(0,0,0,0);
  var h = '';

  list.forEach(function(d){
    var startStr  = d.startDate  ? String(d.startDate).substring(0,10)  : '-';
    var expireStr = d.expireDate ? String(d.expireDate).substring(0,10) : '-';
    var expDate   = new Date(expireStr);
    var isExpired = today >= expDate;
    var isActive  = d.status === '활성';
    var canRedeem = isActive && isExpired;

    // 상태 표시
    var statusLabel, statusStyle;
    if(canRedeem){
      statusLabel = '🔥 만기도래';
      statusStyle = 'color:#059669;font-weight:700;background:#D1FAE5;padding:3px 9px;border-radius:12px;font-size:12px;';
    } else if(isActive){
      statusLabel = '● 운용중';
      statusStyle = 'color:#3B82F6;font-weight:700;background:#EFF6FF;padding:3px 9px;border-radius:12px;font-size:12px;';
    } else if(d.status === '만기해지'){
      statusLabel = '✓ 만기해지';
      statusStyle = 'color:#64748B;background:#F1F5F9;padding:3px 9px;border-radius:12px;font-size:12px;';
    } else if(d.status === '중도해지'){
      statusLabel = '✕ 중도해지';
      statusStyle = 'color:#D97706;background:#FEF3C7;padding:3px 9px;border-radius:12px;font-size:12px;';
    } else {
      statusLabel = d.status;
      statusStyle = 'color:#64748B;font-size:12px;';
    }

    var interest = Math.floor(d.principal * d.rate / 100);
    var total    = d.principal + interest;

    h += '<tr>';
    // 번호
    h += '<td><span class="no-bdg">'+esc(d.studentNo)+'</span></td>';
    // 이름
    h += '<td style="font-weight:600;color:#1E293B;">'+esc(d.name)+'</td>';
    // 예금 종류
    h += '<td><span style="background:#EEF2FF;color:#4338CA;font-size:12px;font-weight:700;padding:3px 9px;border-radius:12px;">'+esc(d.type)+'</span></td>';
    // 원금
    h += '<td style="font-weight:700;color:#1E293B;text-align:right;">'+Number(d.principal).toLocaleString()+' <span style="font-size:11px;color:#94A3B8;">머니</span></td>';
    // 이자율
    h += '<td style="text-align:center;color:#3B82F6;font-weight:700;">'+d.rate+'%</td>';
    // 시작일
    h += '<td style="font-size:12px;color:#64748B;text-align:center;">'+startStr+'</td>';
    // 만기일 (만기 도래 시 강조)
    h += '<td style="font-size:12px;text-align:center;'+(canRedeem?'color:#DC2626;font-weight:700;':'color:#64748B;')+'">'+expireStr+'</td>';
    // 상태
    h += '<td style="text-align:center;"><span style="'+statusStyle+'">'+statusLabel+'</span></td>';
    h += '</tr>';

    // ── 만기 도래 시 총액 강조 서브 행 ──
    if(canRedeem){
      h += '<tr style="background:#ECFDF5;">';
      h += '<td colspan="3" style="padding:5px 12px 8px;font-size:12px;color:#059669;">💰 만기 지급 시: 원금 '+Number(d.principal).toLocaleString()+' + 이자 '+Number(interest).toLocaleString()+' = <strong>'+Number(total).toLocaleString()+' 머니</strong></td>';
      h += '<td colspan="5" style="padding:5px 12px 8px;text-align:right;">';
      h += '<button onclick="processMaturity('+d.rowNo+',\''+esc(d.studentNo)+'\','+d.principal+','+d.rate+')" ';
      h += 'style="background:#10B981;color:white;border:none;padding:5px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">💵 만기 지급</button>';
      h += '</td>';
      h += '</tr>';
    }
  });

  tbody.innerHTML = h;
}

// ============================================================
// 세금 관리
// ============================================================
function refreshTaxSels(){
  var sel=$('tax-stu');
  if(sel){sel.innerHTML='<option value="">-- 학생 선택 --</option>';_stuList.forEach(function(s){var o=document.createElement('option');o.value=s.studentNo;o.textContent=stuOptLabel(s);sel.appendChild(o);});}
}

async function doBulkTax(){
  var rate=$('tax-rate').value,memo=$('tax-memo').value;
  if(!rate||rate<=0||rate>100)return alert('세율을 1에서 100 사이로 입력해 주세요.');
  if(!await uiConfirm('전체 학생에게 세율 '+rate+'% 세금을 부과합니까?'))return;
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);if(r.success)loadList();
  }).chargeTaxBulk(_adminCC,rate,memo||'세금 징수');
}

function doIndTax(){
  var sno=$('tax-stu').value,amt=$('tax-amt').value,memo=$('tax-ind-memo').value;
  if(!sno)return alert('학생을 선택해 주세요.');
  if(!amt||amt<=0)return alert('금액을 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);if(r.success){$('tax-amt').value='';loadList();}
  }).chargeTax(_adminCC,sno,memo||'세금',amt);
}

// ============================================================
// 신용 관리
// ============================================================
function renderCreditTable(){
  var tb=$('credit-tbody');
  if(!_stuList.length){tb.innerHTML='<tr><td colspan="6" class="empty-msg">학생 목록을 먼저 불러오세요.</td></tr>';return;}
  var h='';
  _stuList.forEach(function(s){
    var g=creditGrade(s.credit||0);
    h+='<tr><td><span class="no-bdg">'+s.studentNo+'</span></td>'+
      '<td>'+esc(s.name)+'</td><td>'+esc(s.job||'국민')+'</td>'+
      '<td><strong style="color:var(--orange);">'+s.credit+'점</strong></td>'+
      '<td><span class="pill">'+g.label+'</span></td>'+
      '<td><input type="number" id="cdelta-'+s.studentNo+'" placeholder="+5 또는 -5" style="width:120px;padding:6px 9px;border:1.5px solid var(--border);border-radius:8px;font-size:13px;font-family:Pretendard,sans-serif;background:var(--surf);"></td>'+
      '<td><button class="btn btn-sm" onclick="doCreditAdj(\''+s.studentNo+'\')"><i class="fa-solid fa-check"></i></button></td></tr>';
  });
  tb.innerHTML=h;
}

async function doBulkCredit(){
  var delta=$('credit-bulk-delta').value;
  if(!delta)return alert('변화량을 입력해 주세요.');
  if(!await uiConfirm('전체 학생 신용점수를 '+delta+' 조정합니까?'))return;
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);if(r.success)loadList();
  }).adjustCreditBulk(_adminCC,delta,'일괄조정');
}

function doCreditAdj(sno){
  var delta=$('cdelta-'+sno).value;
  if(!delta)return showToast('변화량을 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);if(r.success)loadList();
  }).adjustCredit(_adminCC,sno,delta,'수동조정');
}

// ============================================================
// 통계
// ============================================================
function loadStats(){
  var container=$('stats-hw-container');

  // ★ 30초 이내 캐시 데이터가 있으면 서버 호출 없이 즉시 렌더링
  if(_hwReportCache && (Date.now()-_hwReportCacheAt) < 30000){
    renderMasterHwReports(_hwReportCache.list||[], _hwReportCache.nameMap||{});
    return;
  }

  if(container) container.innerHTML='<div class="empty-msg">⏳ 불러오는 중...</div>';
  var targetCC=_adminCC||_cc;
  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success){
        if(container) container.innerHTML='<div class="empty-msg">오류: '+r.msg+'</div>';
        return;
      }
      // ★ 결과 캐싱
      _hwReportCache   = r;
      _hwReportCacheAt = Date.now();
      renderMasterHwReports(r.list||[], r.nameMap||{});
    })
    .withFailureHandler(function(err){
      if(container) container.innerHTML='<div class="empty-msg">오류: '+err.message+'</div>';
    })
    .getHomeworkReports(targetCC);
}

// ── 과제 제출 상태별 신용점수 설정 (마스터) ──
function loadHomeworkCreditSettings(){
  var targetCC = _adminCC || _cc;
  if(!targetCC) return;
  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success) return;
      if($('hwcredit-o')) $('hwcredit-o').value = r.oScore;
      if($('hwcredit-d')) $('hwcredit-d').value = r.dScore;
      if($('hwcredit-x')) $('hwcredit-x').value = r.xScore;
    })
    .getHomeworkCreditSettings(targetCC);
}

function saveHomeworkCreditSettings(){
  var o=$('hwcredit-o').value, d=$('hwcredit-d').value, x=$('hwcredit-x').value;
  google.script.run
    .withSuccessHandler(function(r){
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
    })
    .setHomeworkCreditSettings(_adminCC, o, d, x);
}

// ============================================================
// 교사 용돈기입장
// ============================================================
function refreshTeacherSel(){
  var sel=$('teacher-stu-sel');
  sel.innerHTML='<option value="">-- 학생을 선택하세요 --</option>';
  _stuList.forEach(function(s){
    var opt=document.createElement('option');opt.value=s.studentNo;
    opt.textContent=stuOptLabel(s,true);
    sel.appendChild(opt);
  });
  $('teacher-wallet-wrap').style.display='none';
}

function loadTeacherWallet(){
  var sno=$('teacher-stu-sel').value;
  if(!sno){$('teacher-wallet-wrap').style.display='none';return;}
  var stu=_stuList.find(function(s){return s.studentNo===sno});if(!stu)return;
  $('teacher-wallet-wrap').style.display='block';
  $('t-stu-label').textContent=sno+'번 '+(stu.name||'');
  var g=creditGrade(stu.credit||0);$('t-grade-num').textContent=g.num;$('t-grade-lbl').textContent=g.label;
  $('t-credit').textContent=stu.credit||0;
  $('t-total').textContent=(Number(stu.card||0)+Number(stu.bank||0)+Number(stu.stock||0)).toLocaleString()+' 머니';
  if($('t-stock')) $('t-stock').textContent=Number(stu.stock||0).toLocaleString()+' 머니';
  $('t-card').textContent=Number(stu.card||0).toLocaleString()+' 머니';
  $('t-bank').textContent=Number(stu.bank||0).toLocaleString()+' 머니';
  loadTx(_adminCC,sno,'t-tx-tbody','t-tx-cnt');
}

function setTeacherMode(m){
  _teacherMode=m;
  $('t-inc-btn').className='tog-btn '+(m==='inc'?'tog-on-inc':'');
  $('t-exp-btn').className='tog-btn '+(m==='exp'?'tog-on-exp':'');
}

function doTeacherRecord(){
  var sno=$('teacher-stu-sel').value;if(!sno)return alert('학생을 선택해 주세요.');
  var memo=$('t-memo').value,amt=$('t-amt').value;
  if(!memo||!amt||amt<=0)return alert('내역과 금액을 입력해 주세요.');
  if(_teacherMode==='inc'){
    google.script.run.withSuccessHandler(function(r){
      if(r.success){
        showToast('✅ 수입 기록 완료');$('t-memo').value='';$('t-amt').value='';
        $('t-card').textContent=Number(r.newCard).toLocaleString()+' 머니';
        walletRecalcTotal('t');
        loadTx(_adminCC,sno,'t-tx-tbody','t-tx-cnt');loadList();
      } else alert(r.msg);
    }).recordIncome(_adminCC,sno,memo,amt,'교사수동지급');
  } else {
    google.script.run.withSuccessHandler(function(r){
      if(r.success){
        showToast('✅ 지출 기록 완료');$('t-memo').value='';$('t-amt').value='';
        $('t-card').textContent=Number(r.newCard).toLocaleString()+' 머니';
        walletRecalcTotal('t');
        loadTx(_adminCC,sno,'t-tx-tbody','t-tx-cnt');loadList();
      } else alert(r.msg);
    }).recordExpense(_adminCC,sno,memo,amt);
  }
}

// ============================================================
// 거래 내역 공통
// ============================================================
// 용돈기입장 위쪽 금액 카드: 총 자산 = 카드 + 은행 + 주식(지금 가격). prefix 's'(국민) 또는 't'(마스터)
function walletRecalcTotal(prefix){
  var num=function(id){ var el=$(prefix+'-'+id); if(!el) return 0; var t=(el.textContent||'').replace(/[^0-9-]/g,''); return parseInt(t)||0; };
  var tot=$(prefix+'-total'); if(tot) tot.textContent=(num('card')+num('bank')+num('stock')).toLocaleString()+' 머니';
}

var _txCtx = {};   // 표마다 {cc, sno, list} — 선생님 수정·삭제 버튼이 씀
function loadTx(cc,sno,tbodyId,cntId){
  var tbl=$(tbodyId) && $(tbodyId).closest('table');
  var teacherMode = _isTeacher===true;
  if(tbl) tbl.classList.toggle('tx-teacher', teacherMode);
  var assetBtn=$(tbodyId.split('-')[0]+'-asset-btn');
  if(assetBtn) assetBtn.style.display = teacherMode && sno ? 'inline-flex' : 'none';
  google.script.run.withSuccessHandler(function(r){
    if(!r.success)return;
    _txCtx[tbodyId] = { cc:cc, sno:String(sno), list:r.list, cntId:cntId };
    $(cntId).textContent='총 '+r.list.length+'건';
    var tb=$(tbodyId);
    if(!r.list.length){tb.innerHTML='<tr><td colspan="6" class="empty-msg">거래 내역이 없습니다.</td></tr>';return;}
    var h='';
    r.list.forEach(function(tx,i){
      var inc=tx.income?'<span class="tp">+'+Number(tx.income).toLocaleString()+'</span>':'<span style="color:#CBD5E1;">-</span>';
      var exp=tx.expense?'<span class="tm">-'+Number(tx.expense).toLocaleString()+'</span>':'<span style="color:#CBD5E1;">-</span>';
      var act = teacherMode
        ? '<td class="tx-act"><button class="tx-btn" title="이 기록 고치기" onclick="txEdit(\''+tbodyId+'\','+i+')">✏️</button><button class="tx-btn del" title="이 기록 지우기" onclick="txDelete(\''+tbodyId+'\','+i+')">🗑️</button></td>'
        : '';
      h+='<tr><td class="td">'+tx.date+'</td><td>'+esc(tx.memo)+' <span class="tt">'+esc(tx.type||'')+'</span></td><td>'+inc+'</td><td>'+exp+'</td><td class="tb">'+Number(tx.balance).toLocaleString()+' 머니</td>'+act+'</tr>';
    });
    setTimeout(function(){ msSplit($(tbodyId), r.list, function(x){ return x.date; }, 'tx-'+tbodyId); }, 0);   // 📅 이달 / 🗂️ 지난 기록
    tb.innerHTML=h;
  }).getTransactions(cc,sno);
}

// ============================================================
// 선생님: 학생 용돈기입장 기록 수정·삭제 + 자산(카드·은행) 수정
//  국민(용돈기입장) 화면(s-…)과 마스터 → 용돈기입장(t-…) 둘 다에서 씀
// ============================================================
function txAfterChange(tbodyId){
  var ctx=_txCtx[tbodyId]; if(!ctx) return;
  loadTx(ctx.cc, ctx.sno, tbodyId, ctx.cntId);
  // 잔액이 바뀌었으니 명단을 새로 받아 위쪽 금액 카드도 새로
  google.script.run.withSuccessHandler(function(r){
    if(!r || !r.success) return;
    _stuList=r.list;
    var stu=r.list.find(function(s){ return String(s.studentNo)===ctx.sno; });
    if(tbodyId==='s-tx-tbody'){ if(stu) initStudentWallet(stu); if(typeof fillWalletStudentSelect==='function' && $('w-stu-sel')) { var keep=$('w-stu-sel').value; fillWalletStudentSelect(); $('w-stu-sel').value=keep; } }
    else if(tbodyId==='t-tx-tbody' && stu){
      $('t-total').textContent=(Number(stu.card||0)+Number(stu.bank||0)+Number(stu.stock||0)).toLocaleString()+' 머니';
      if($('t-stock')) $('t-stock').textContent=Number(stu.stock||0).toLocaleString()+' 머니';
      $('t-card').textContent=Number(stu.card||0).toLocaleString()+' 머니';
      $('t-bank').textContent=Number(stu.bank||0).toLocaleString()+' 머니';
    }
  }).getStudentList(ctx.cc);
}

// 작은 입력 창 (제목, 안내, 칸들) → 확인을 누르면 onOk(값들)
function txDialog(title, info, fields, okLabel, onOk){
  var wrap=$('tx-dialog');
  if(!wrap){
    wrap=document.createElement('div'); wrap.id='tx-dialog'; wrap.className='modal-wrap';
    wrap.innerHTML='<div class="modal tx-modal"><h2 class="tx-d-title"></h2><div class="tx-d-info"></div><div class="tx-d-fields"></div>'+
      '<div class="tx-d-btns"><button class="btn btn-outline tx-d-cancel" type="button">취소</button><button class="btn tx-d-ok" type="button"></button></div></div>';
    wrap.addEventListener('click', function(e){ if(e.target===wrap) wrap.classList.remove('open'); });
    wrap.querySelector('.tx-d-cancel').addEventListener('click', function(){ wrap.classList.remove('open'); });
    document.body.appendChild(wrap);
  }
  wrap.querySelector('.tx-d-title').textContent=title;
  wrap.querySelector('.tx-d-info').innerHTML=info||'';
  wrap.querySelector('.tx-d-fields').innerHTML=fields.map(function(f){
    return '<div class="ig"><label>'+esc(f.label)+'</label><input id="txd-'+f.id+'" type="'+(f.type||'text')+'"'+(f.type==='number'?' min="0"':'')+' value="'+esc(f.value==null?'':String(f.value))+'" placeholder="'+esc(f.ph||'')+'"></div>';
  }).join('');
  var ok=wrap.querySelector('.tx-d-ok'); ok.textContent=okLabel||'저장';
  ok.onclick=function(){
    var v={}; fields.forEach(function(f){ v[f.id]=($('txd-'+f.id).value||'').trim(); });
    // onOk가 확인 창을 기다릴 수 있어서(async) 결과를 기다린 뒤 닫음. false면 창을 그대로 둠
    Promise.resolve(onOk(v)).then(function(res){ if(res!==false) wrap.classList.remove('open'); });
  };
  wrap.classList.add('open');
  setTimeout(function(){ var first=wrap.querySelector('input'); if(first) first.focus(); }, 60);
}

function txEdit(tbodyId, i){
  var ctx=_txCtx[tbodyId]; var tx=ctx && ctx.list[i]; if(!tx) return;
  txDialog('✏️ 기록 고치기',
    '<div class="info-box">'+esc(ctx.sno)+'번 학생 · '+esc(tx.date)+'<br>수입이나 지출 금액을 바꾸면 그 차이만큼 <b>카드 잔액이 함께 바뀌고</b>, 이 기록 뒤의 누적 잔액도 맞춰져요.</div>',
    [{id:'memo',label:'내역',value:tx.memo},
     {id:'inc',label:'수입 (+)',type:'number',value:tx.income||'',ph:'없으면 비워 두기'},
     {id:'exp',label:'지출 (−)',type:'number',value:tx.expense||'',ph:'없으면 비워 두기'}],
    '저장하기',
    function(v){
      if(!v.memo){ alert('내역을 적어 주세요.'); return false; }
      if((v.inc!=='' && (isNaN(parseInt(v.inc))||parseInt(v.inc)<0)) || (v.exp!=='' && (isNaN(parseInt(v.exp))||parseInt(v.exp)<0))){ alert('수입·지출은 0 이상의 숫자로 적어 주세요.'); return false; }
      showLoading();
      google.script.run.withSuccessHandler(function(r){
        hideLoading();
        if(!r||!r.success) return alert((r&&r.msg)||'고치지 못했어요.');
        showToast('✅ '+r.msg); txAfterChange(tbodyId);
      }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); })
      .editStudentTx(ctx.cc, tx.rowNo, ctx.sno, v.memo, v.inc, v.exp, tx.chk);
    });
}

async function txDelete(tbodyId, i){
  var ctx=_txCtx[tbodyId]; var tx=ctx && ctx.list[i]; if(!tx) return;
  var net=(Number(tx.income)||0)-(Number(tx.expense)||0);
  if(!await uiConfirm('[기록 지우기]\n\n'+tx.date+'  '+tx.memo+'\n'+(tx.income?'수입 +'+Number(tx.income).toLocaleString():'')+(tx.expense?'지출 -'+Number(tx.expense).toLocaleString():'')+
    (net ? '\n\n지우면 카드 잔액이 '+(net>0?'-':'+')+Math.abs(net).toLocaleString()+' 머니 바뀌어요.' : '')+'\n지운 기록은 되돌릴 수 없어요. 지울까요?')) return;
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    if(!r||!r.success) return alert((r&&r.msg)||'지우지 못했어요.');
    showToast('🗑️ '+r.msg); txAfterChange(tbodyId);
  }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); })
  .deleteStudentTx(ctx.cc, tx.rowNo, ctx.sno, tx.chk);
}

// prefix: 's'(국민 용돈기입장) 또는 't'(마스터 → 용돈기입장)
function openAssetEdit(prefix){
  var tbodyId=prefix+'-tx-tbody', ctx=_txCtx[tbodyId];
  if(!ctx || !ctx.sno) return alert('학생을 먼저 선택해 주세요.');
  var stu=(_stuList||[]).find(function(s){ return String(s.studentNo)===ctx.sno; }) || {};
  txDialog('💰 자산 수정',
    '<div class="info-box"><b>'+esc(ctx.sno)+'번 '+esc(stu.name||'')+'</b>의 잔액을 직접 정해요. 카드 잔액이 바뀌면 용돈기입장에 <b>[교사 조정]</b> 기록이 남아요.</div>'+
    '<div class="tx-warn">🏦 은행 잔액은 원래 진행 중인 예금 원금의 합이에요. 직접 바꾸면 마스터 → 은행 관리의 "은행 잔액 점검"에서 차이로 나올 수 있어요.</div>',
    [{id:'card',label:'💳 카드 잔액',type:'number',value:Number(stu.card||0)},
     {id:'bank',label:'🏦 은행 잔액',type:'number',value:Number(stu.bank||0)},
     {id:'why',label:'이유 (선택)',value:'',ph:'예: 계산 실수 바로잡기'}],
    '바꾸기',
    async function(v){
      if(v.card==='' || v.bank==='' || isNaN(parseInt(v.card)) || isNaN(parseInt(v.bank)) || parseInt(v.card)<0 || parseInt(v.bank)<0){ alert('카드·은행 잔액을 0 이상의 숫자로 적어 주세요.'); return false; }
      if(!await uiConfirm('카드 '+Number(stu.card||0).toLocaleString()+' → '+parseInt(v.card).toLocaleString()+'\n은행 '+Number(stu.bank||0).toLocaleString()+' → '+parseInt(v.bank).toLocaleString()+'\n\n이대로 바꿀까요?')) return false;
      showLoading();
      google.script.run.withSuccessHandler(function(r){
        hideLoading();
        if(!r||!r.success) return alert((r&&r.msg)||'바꾸지 못했어요.');
        showToast('✅ '+r.msg); txAfterChange(tbodyId);
      }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); })
      .setStudentAssets(ctx.cc, ctx.sno, parseInt(v.card), parseInt(v.bank), v.why);
    });
}

// ============================================================
// 학생 로그인 & 대시보드
// ============================================================
function doStudentLogin(){
  var cc=$('stcc').value, sno=$('stno').value, sc=$('stcode').value;
  if(!cc||!sno||!sc) return alert('학급코드, 학생번호, 접속코드를 모두 입력해 주세요.');

  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      sno=String(r.studentNo||sno); // '01'로 적어도 1번으로
      _cc=cc; _sno=String(sno); _myJob=r.job||'';
      _isTeacher=false;

      if($('my-job-label')) $('my-job-label').innerText = _myJob||'국민';
      if($('teacher-to-master-btn')) $('teacher-to-master-btn').style.display='none';

      go('view-student-dashboard');
      renderStudentTiles();
      initStudentWallet(r);
      loadTx(cc, sno, 's-tx-tbody', 's-tx-cnt');

      // ★ 세션 저장 (탭을 닫으면 자동 소멸, 새로고침에는 유지)
      var sessionData={role:'student',classCode:cc,sno:sno,myJob:_myJob,studentData:r};
      sessionStorage.setItem('smtm_session',JSON.stringify(sessionData));
    } else {
      alert(r.msg);
    }
  }).loginStudent(cc, sno, sc);
}

function initStudentWallet(r){
  var g=creditGrade(Number(r.credit)||0);
  $('s-grade-num').textContent=g.num;$('s-grade-lbl').textContent=g.label;
  $('s-credit').textContent=r.credit||0;
  $('s-total').textContent=(Number(r.card||0)+Number(r.bank||0)+Number(r.stock||0)).toLocaleString()+' 머니';
  if($('s-stock')) $('s-stock').textContent=Number(r.stock||0).toLocaleString()+' 머니';
  $('s-card').textContent=Number(r.card||0).toLocaleString()+' 머니';
  $('s-bank').textContent=Number(r.bank||0).toLocaleString()+' 머니';
}

var _jobTiles=[
  {name:'국민(용돈기입장)',icon:'fa-users',bg:'var(--green)',desc:'나의 용돈기입장 및 자산 확인',view:'view-citizen-wallet',jobs:['__ALL__']},
  {name:'아바타 꾸미기',icon:'fa-shirt',bg:'var(--red)',desc:'옷·머리·펫으로 나를 꾸며요',view:'view-avatar',jobs:['__ALL__']},
  {name:'은행청장',icon:'fa-building-columns',bg:'var(--blue)',desc:'예금 서비스 관리',view:'view-bank',jobs:['은행청장']},
  {name:'국세청장',icon:'fa-shield-heart',bg:'var(--red)',desc:'세금 부과 및 예산 관리',view:'view-tax-office',jobs:['국세청장']},
  {name:'신용등급관리위원장',icon:'fa-chart-line',bg:'var(--purple)',desc:'학생 신용점수 조정',view:'view-credit-mgr',jobs:['신용등급관리위원장']},
  {name:'재산조사국장',icon:'fa-magnifying-glass',bg:'var(--orange)',desc:'전체 자산 현황 조사',view:'view-asset-inspect',jobs:['재산조사국장']},
  {name:'부동산 중개인',icon:'fa-house-chimney',bg:'var(--green)',desc:'사물함·자리 매매 임대',view:'view-realtor',jobs:['부동산 중개인']},
  {name:'통계청장',icon:'fa-chart-simple',bg:'var(--cyan)',desc:'경제 활동 통계 분석',view:'view-stats-office',jobs:['통계청장']},
  {name:'도매상인',icon:'fa-box-open',bg:'var(--yellow)',desc:'매점 물품 및 수익 관리',view:'view-wholesale',jobs:['도매상인']},
  {name:'경찰서장',icon:'fa-shield',bg:'var(--slate)',desc:'벌금 부과 및 치안 관리',view:'view-police',jobs:['경찰서장']},
  {name:'증권회사',icon:'fa-arrow-trend-up',bg:'var(--purple)',desc:'투자 및 복권 추첨',view:'view-stock',jobs:['증권회사']}
];

function renderStudentTiles(){
  var grid=$('student-tile-grid'); var html='';
  _jobTiles.forEach(function(j){
    var isUnlocked=(_isTeacher||j.jobs[0]==='__ALL__'||jobsOf(_myJob).some(function(x){ return j.jobs.indexOf(x)!==-1; }));
    var lockClass=isUnlocked?'':'locked';
    var lockIcon=isUnlocked?'<div class="tile-dot"></div>':'<i class="fa-solid fa-lock lock-icon"></i>';
    var clickAction='';
    if(isUnlocked){
      if(j.view==='view-bank'){
        clickAction='onclick="openBank()"';
      } else if(j.view==='view-avatar'){
        clickAction='onclick="openAvatar()"';
      } else {
        clickAction='onclick="openStudentPanel(\''+j.view+'\')"';
      }
    } else {
      clickAction='onclick="showToast(\'🔒 '+j.name+' 직업을 가진 학생만 접근 가능합니다.\')"';
    }
    html+='<div class="dash-tile '+lockClass+'" '+clickAction+'>'+lockIcon+
      '<div class="tile-icon" style="background:'+j.bg+';"><i class="fa-solid '+j.icon+'"></i></div>'+
      '<h3>'+j.name+'</h3><p>'+j.desc+'</p></div>';
  });
  grid.innerHTML=html;
  refreshMyJob();
  if(typeof refreshDashAvatar==='function') refreshDashAvatar();
  if(typeof refreshNewsBanner==='function') refreshNewsBanner(); // 발효 중인 경제 뉴스 속보 (newsroom.js)
}

// 로그인할 때 저장한 직업·카드·신용은 새로고침해도 그대로라, 승인된 점수나 나중에 준 역할이 안 보이던 문제
// → 첫 화면·용돈기입장을 열 때마다 서버에서 지금 값을 받아 다시 그림 (직업이 바뀌었을 때만 칸을 다시 그림)
function refreshMyJob(){
  if(_isTeacher||!_cc||!_sno) return;
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success||!r.found) return;
    initStudentWallet(r);
    var j=String(r.job||''), changed=(j!==_myJob);
    _myJob=j;
    try{ var s=JSON.parse(sessionStorage.getItem('smtm_session')||'null'); if(s&&s.role==='student'){ s.myJob=j; s.studentData={studentNo:r.studentNo,name:r.name,job:j,card:r.card,bank:r.bank,credit:r.credit,stock:r.stock}; sessionStorage.setItem('smtm_session',JSON.stringify(s)); } }catch(e){}
    if(changed){
      if($('my-job-label')) $('my-job-label').innerText=_myJob||'국민';
      renderStudentTiles();
    }
  }).withFailureHandler(function(){}).getTeacherTestStudent(_cc,_sno);
}

function openStudentPanel(viewId){
  if(!document.getElementById(viewId)){
    showToast('⚠️ ['+viewId+'] 패널을 찾을 수 없습니다.');
    console.error('누락된 뷰: '+viewId);
    return;
  }
  if(viewId==='view-police')      { loadFineStudents(); loadFineLog(); loadFineLawChips(); loadFineRequestsMine(); }
  if(viewId==='view-stock')       { if(typeof initStockMarket==='function') initStockMarket(); }
  if(viewId==='view-credit-mgr')  { loadCreditMgrList(); loadCouponMgr(); }
  if(viewId==='view-tax-office')  { loadTaxOfficeDashboard(); }
  if(viewId==='view-asset-inspect'){ loadAssetInspect(); }
  if(viewId==='view-stats-office') { loadStatsOffice(); }
  if(viewId==='view-wholesale')    { initWholesalePanel(); }
  if(viewId==='view-citizen-wallet'){ initWalletPanel(); }
  go(viewId);
}

function openBank(){
  var isBanker = (hasJob(_myJob,'은행청장') || _isTeacher);
  
  $('bank-citizen-panel').style.display = isBanker ? 'none' : 'block';
  $('bank-banker-panel').style.display  = isBanker ? 'block' : 'none';

  if(isBanker){
    $('bank-mode-label').textContent = '은행청장 관리 패널';
    var targetCode = _cc || _adminCC;
    if(!targetCode){ alert('학급 코드가 없습니다. 다시 로그인해 주세요.'); return; }
    initBankDashboard();
    loadAllDeposits();
  } else {
    $('bank-mode-label').textContent = '예금 서비스';
    loadBankRatesInfo();
    loadMyDeposits();
  }

  go('view-bank');
}

// ============================================================
// 학생 지출
// ============================================================
// ── 용돈기입장 열기: 선생님이면 학생 선택 + 수입 기록 가능 ──
var _walletMode = 'exp';

function initWalletPanel(){
  if(typeof walletTabsReset==="function") walletTabsReset();
  var pick = $('w-teacher-pick'), incBtn = $('w-inc-btn');
  if(_isTeacher){
    pick.style.display = 'block';
    incBtn.className = 'tog-btn';
    incBtn.innerHTML = '<i class="fa-solid fa-plus" style="font-size:11px;"></i> 수입 (+)';
    fillWalletStudentSelect();
    setWalletMode('inc');
  } else {
    pick.style.display = 'none';
    incBtn.innerHTML = '수입 (교사만 가능)';
    setWalletMode('exp');
    refreshMyJob();   // 내 카드·신용을 지금 값으로
  }
}

function fillWalletStudentSelect(){
  var sel = $('w-stu-sel');
  var render = function(list){
    var keep = sel.value || (_sno ? String(_sno) : '');
    var h = '<option value="">-- 학생을 선택하세요 --</option>';
    list.forEach(function(s){
      h += '<option value="'+esc(s.studentNo)+'">'+esc(stuOptLabel(s))+'</option>';
    });
    sel.innerHTML = h;
    if(keep && list.some(function(s){ return String(s.studentNo)===keep; })){ sel.value = keep; walletTeacherPick(); }
    else walletTeacherPick();
  };
  if(_stuList && _stuList.length) render(_stuList);   // 먼저 빠르게, 아래에서 새 명단으로 다시
  var cc = _cc || _adminCC;
  if(!cc) return;
  google.script.run.withSuccessHandler(function(r){
    if(r.success){ _stuList = r.list; render(r.list); }
  }).getStudentList(cc);
}

// ── 💝 국고 기부 한도 (마스터 → 세금 관리) — 서버 getDonationInfo · setDonationLimit ──
function loadDonationAdmin(){
  var box=$('don-admin-week'); if(!box||!_adminCC) return;
  box.innerHTML='<div class="empty-msg">불러오는 중...</div>';
  google.script.run.withSuccessHandler(renderDonationAdmin).withFailureHandler(function(e){ box.innerHTML='<div class="empty-msg">오류: '+esc(e.message)+'</div>'; }).getDonationInfo(_adminCC,'');
}
function renderDonationAdmin(r){
  var box=$('don-admin-week'); if(!box) return;
  if(!r||!r.success){ box.innerHTML='<div class="empty-msg">불러오지 못했어요: '+esc(r&&r.msg)+'</div>'; return; }
  if($('don-limit')) $('don-limit').value=r.limit;
  var w=function(n){ return Number(n||0).toLocaleString()+' 머니'; };
  var h='<div class="don-adm-head">📅 이번 주('+esc(r.monday)+' 월요일부터) 기부 <b>'+r.weekCount+'명 · '+w(r.weekTotal)+'</b>'+(r.limit>0?' · 1주 한도 '+w(r.limit):' · <span style="color:#B91C1C;">지금은 기부를 받지 않아요</span>')+'</div>';
  h+= (r.byStudent&&r.byStudent.length) ? '<div class="don-adm-list">'+r.byStudent.map(function(s){
      var pct=r.limit>0?Math.min(100,Math.round(s.amount/r.limit*100)):100;
      return '<div class="don-adm-row"><span>'+esc(s.no)+'번 '+esc(s.name)+'</span><div class="don-bar"><i style="width:'+pct+'%"></i></div><b>'+w(s.amount)+'</b></div>'; }).join('')+'</div>'
    : '<div class="empty-msg">이번 주에는 아직 기부가 없어요.</div>';
  box.innerHTML=h;
}
function saveDonationLimit(){
  var v=($('don-limit')||{}).value;
  if(v===''||isNaN(parseInt(v))||parseInt(v)<0) return alert('한도를 0 이상의 숫자로 적어 주세요. (0 = 기부 받지 않음)');
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success) return alert((r&&r.msg)||'저장하지 못했어요.');
    showToast('✅ '+r.msg); renderDonationAdmin(r);
  }).withFailureHandler(function(e){ alert('오류: '+e.message); }).setDonationLimit(_adminCC, parseInt(v), _isTeacher===true);
}

function walletTeacherPick(){
  var sno = $('w-stu-sel').value;
  if(!sno){
    initStudentWallet({card:0,bank:0,credit:0});
    $('s-tx-tbody').innerHTML = '<tr><td colspan="5" class="empty-msg">학생을 선택하세요.</td></tr>';
    $('s-tx-cnt').textContent = '0건';
    if(typeof walletTabRefresh==='function') walletTabRefresh();
    return;
  }
  var stu = (_stuList||[]).find(function(s){ return String(s.studentNo)===sno; });
  if(stu) initStudentWallet(stu);
  loadTx(_cc || _adminCC, sno, 's-tx-tbody', 's-tx-cnt');
  if(typeof walletTabRefresh==='function') walletTabRefresh();
}

function setWalletMode(m){
  if(m==='inc' && !_isTeacher){ showToast('🔒 수입은 선생님만 기록할 수 있어요.'); return; }
  _walletMode = m;
  $('w-inc-btn').className = 'tog-btn ' + (_isTeacher ? (m==='inc' ? 'tog-on-inc' : '') : 'tog-dis');
  $('w-exp-btn').className = 'tog-btn ' + (m==='exp' ? 'tog-on-exp' : '');
  $('w-save-btn').className = 'sb ' + (m==='inc' ? 'sb-green' : 'sb-red');
  $('exp-memo').placeholder = m==='inc' ? '내역 (예: 월급, 보상)' : '내역 (예: 간식 구매, 벌금)';
}

function doExpense(){
  var memo=$('exp-memo').value, amt=$('exp-amt').value;
  var cc  = _cc || _adminCC;
  var sno = _isTeacher ? $('w-stu-sel').value : _sno;
  var isInc = _isTeacher && _walletMode==='inc';
  if(!sno) return alert('학생을 선택해 주세요.');
  if(!memo) return alert('내역을 입력해 주세요.');
  if(!amt||amt<=0) return alert('금액을 올바르게 입력해 주세요.');

  showLoading(); // ★ 서버 통신 시작 전 로딩 켜기

  var runner = google.script.run
    .withSuccessHandler(function(r){
      hideLoading(); // ★ 통신 성공 시 로딩 끄기
      if(r.success){
        showToast(isInc ? '✅ 수입이 기록되었습니다.' : '✅ 지출이 기록되었습니다.');
        $('exp-memo').value=''; $('exp-amt').value='';
        $('s-card').textContent=Number(r.newCard).toLocaleString()+' 머니';
        walletRecalcTotal('s');
        var stu=(_stuList||[]).find(function(s){ return String(s.studentNo)===String(sno); });
        if(stu) stu.card=Number(r.newCard);
        loadTx(cc,sno,'s-tx-tbody','s-tx-cnt');
        if(r.newCard<0) showBankrupt();
      } else {
        alert(r.msg);
      }
    })
    .withFailureHandler(function(err){
      hideLoading(); // ★ 서버 에러 발생 시에도 로딩 끄기
      alert('서버와 통신 중 오류가 발생했습니다: ' + err.message);
    });
  if(isInc) runner.recordIncome(cc, sno, memo, amt, '교사수동지급');
  else      runner.recordExpense(cc, sno, memo, amt);
}

// ============================================================
// 은행 (학생/은행청장)
// ============================================================
function loadBankRatesInfo(){
  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      $('bank-rates-info').innerHTML='📊 현재 이자율: 1주 <b style="color:var(--green)">'+r.r1+'%</b> | 2주 <b style="color:var(--green)">'+r.r2+'%</b> | 3주 <b style="color:var(--green)">'+r.r3+'%</b> | 4주 <b style="color:var(--green)">'+r.r4+'%</b>'+newsMark(r.newsPct);
    }
  }).getBankSettings(_cc);
}

function loadMyDeposits(){
  google.script.run.withSuccessHandler(function(r){
    var wrap=$('my-deposits-list');
    if(!r.success||!r.list.length){wrap.innerHTML='<div class="empty-msg">가입한 예금이 없습니다.</div>';return;}
    var h='';
    r.list.forEach(function(d){
      var activeClass=d.status==='활성'?'active-dep':d.status==='만기해지'?'redeemed':'expired';
      var interest=Math.floor(d.principal*d.rate/100);
      var n0=new Date(), tdy=n0.getFullYear()+'-'+('0'+(n0.getMonth()+1)).slice(-2)+'-'+('0'+n0.getDate()).slice(-2);
      var canRedeem=(d.status==='활성' && String(d.expireDate).slice(0,10)<=tdy);
      h+='<div class="dep-card '+activeClass+'">'+
        '<div class="dep-info"><div class="dep-type">'+esc(d.type)+'</div>'+
        '<div class="dep-meta">만기: '+esc(d.expireDate)+' | 이자율: '+d.rate+'% | 상태: '+esc(d.status)+'</div></div>'+
        '<div><div class="dep-amt">'+Number(d.principal).toLocaleString()+' 머니</div>'+
        '<div class="dep-interest">이자 +'+interest.toLocaleString()+' 머니 예정</div>'+
        (canRedeem?'<button class="btn btn-sm btn-green" style="margin-top:6px;font-size:11px;" onclick="doRedeem('+d.idx+')">만기해지</button>':'<span style="font-size:11px;color:var(--gray);">'+(d.status==='활성'?'만기일에 받을 수 있어요':esc(d.status))+'</span>')+
        '</div></div>';
    });
    wrap.innerHTML=h;
  }).getMyDeposits(_cc,_sno);
}

function doDeposit(){
  var weeks=$('dep-weeks').value,amt=$('dep-amt').value;
  if(!amt||amt<=0)return alert('예금 금액을 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      showToast('✅ '+r.msg);$('dep-amt').value='';
      $('s-card').textContent=Number(r.newCard).toLocaleString()+' 머니';
      $('s-bank').textContent=Number(r.newBank).toLocaleString()+' 머니';
      walletRecalcTotal('s');
      loadMyDeposits();
    } else alert(r.msg);
  }).createDeposit(_cc,_sno,weeks,amt);
}

async function doRedeem(idx){
  if(!await uiConfirm('예금을 만기해지 하겠습니까?\n원금+이자가 카드로 입금되고 신용점수가 자동 부여됩니다.')) return;
  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      showToast('✅ '+r.msg);
      $('s-card').textContent = Number(r.newCard).toLocaleString()+' 머니';
      $('s-bank').textContent = Number(r.newBank).toLocaleString()+' 머니';
      walletRecalcTotal('s');
      // ★ 신용점수 화면 즉시 반영
      if(r.creditGain > 0){
        if($('s-credit')) $('s-credit').textContent = r.newCredit;
        var g = creditGrade(r.newCredit);
        if($('s-grade-num')) $('s-grade-num').textContent = g.num;
        if($('s-grade-lbl')) $('s-grade-lbl').textContent = g.label;
      }
      loadMyDeposits();
    } else alert(r.msg);
  }).redeemDeposit(_cc, _sno, idx);
}

// ============================================================
// 은행청장 대시보드
// ============================================================
var depositInterestRates={1:5.0,2:8.0,3:11.0,4:15.0};
var primeInterestRate=2.0;
var currentBankRecords=[];

// 고객 선택 목록 (이름 옆에 카드/은행 잔액 표시). 예금을 만들거나 지운 뒤에도 다시 불러와 잔액을 새로 보여 줌
function fillDepositCustomers(first){
  var sel=$('deposit-customer');
  if(!sel)return;
  var keep=sel.value;
  if(first)sel.innerHTML='<option value="">데이터 불러오는 중...</option>';
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success)return;
    sel.innerHTML='<option value="">-- 학생을 선택하세요 --</option>';
    _depStus=r.list;
    r.list.forEach(function(s){
      var o=document.createElement('option');o.value=s.studentNo;
      o.textContent=stuOptLabel(s)+'  ·  ⭐ 신용 '+(Number(s.credit)||0)+'점'+(isPrimeCredit(s.credit)?' 👑':'');sel.appendChild(o);
    });
    renderPrimeList(); calculatePreview();
    if(keep&&r.list.some(function(s){return String(s.studentNo)===String(keep);}))sel.value=keep;
  }).getStudentList(_cc||_adminCC);
}

function initBankDashboard(){
  var today=new Date().toISOString().split('T')[0];
  if($('deposit-start-date'))$('deposit-start-date').value=today;
  var currentCode=_cc||_adminCC;
  fillDepositCustomers(true);
  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      depositInterestRates={1:r.r1,2:r.r2,3:r.r3,4:r.r4};
      primeInterestRate=r.prime; primeMinCredit=(r.primeMin==null?80:Number(r.primeMin));
      fillDepositCustomers(false);
      var info=$('banker-rates-info');
      if(info){
        info.innerHTML='📊 <b>현재 이자율:</b> 1주 <span style="color:var(--green)">'+r.r1+'%</span> | 2주 <span style="color:var(--green)">'+r.r2+'%</span> | 3주 <span style="color:var(--green)">'+r.r3+'%</span> | 4주 <span style="color:var(--green)">'+r.r4+'%</span>'+newsMark(r.newsPct)+'<br>👑 <b>우대 금리:</b> 신용점수 <b>'+primeMinCredit+'점 이상</b>이면 자동으로 기본 이자율 + <span style="color:var(--orange)">'+r.prime+'%</span>';
      }
       loadAndShowCreditInBanker(currentCode);
    }
  }).getBankSettings(currentCode);
}

function loadAndShowCreditInBanker(targetCC){
  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success) return;
      _depositCreditMap = { 1: r.c1||0, 2: r.c2||0, 3: r.c3||0, 4: r.c4||0 };
      _depositPenalties = r.penalties;
      var info = $('banker-rates-info');
      if(info && info.innerHTML.indexOf('만기 해지') === -1){
        info.innerHTML +=
          '<br>⭐ <b>만기 해지 시 신용점수 자동 부여:</b> ' +
          '1주 <span style="color:var(--yellow)">+'+r.c1+'점</span> | ' +
          '2주 <span style="color:var(--yellow)">+'+r.c2+'점</span> | ' +
          '3주 <span style="color:var(--yellow)">+'+r.c3+'점</span> | ' +
          '4주 <span style="color:var(--yellow)">+'+r.c4+'점</span>' +
          '<br>⚠️ <b>중도 해지 시 신용점수 하락:</b> ' +
          r.penalties.map(function(p, k){ return (k+1)+'주 <span style="color:var(--red)">'+(p ? '-'+p : 0)+'점</span>'; }).join(' | ');
      }
    })
    .getDepositCreditSettings(targetCC);
}

// ── 우대 금리: 선생님이 정한 신용점수 이상이면 자동 (서버 Code.gs _depositRate와 같은 규칙) ──
var primeMinCredit=80, _depStus=[];
function isPrimeCredit(c){ return primeInterestRate>0 && (Number(c)||0)>=primeMinCredit; }
function depCustomerCredit(){ var v=($('deposit-customer')||{}).value, s=_depStus.find(function(x){ return String(x.studentNo)===String(v); }); return s?(Number(s.credit)||0):null; }
function renderPrimeList(){
  var box=$('banker-prime-list'); if(!box) return;
  var list=_depStus.filter(function(s){ return String(s.studentNo)!=='0' && isPrimeCredit(s.credit); })
    .sort(function(a,b){ return (Number(b.credit)||0)-(Number(a.credit)||0); });
  box.innerHTML='<div class="dp-pl-title">👑 지금 우대 금리 대상자 <span>(신용점수 '+primeMinCredit+'점 이상 · '+list.length+'명)</span></div>'+
    (list.length?'<div class="dp-pl-chips">'+list.map(function(s){ return '<span class="dp-pl-chip">'+esc(s.studentNo)+'번 '+esc(s.name||'')+' <b>⭐ '+(Number(s.credit)||0)+'점</b></span>'; }).join('')+'</div>'
      :'<div class="dp-pl-none">아직 기준을 넘은 학생이 없어요.</div>');
}
function renderPrimeBox(){
  var box=$('deposit-prime-box'); if(!box) return;
  var c=depCustomerCredit();
  if(c===null){ box.className='dp-prime'; box.innerHTML='👑 고객을 고르면 신용점수와 우대 금리 대상인지 보여요.'; return; }
  var ok=isPrimeCredit(c);
  box.className='dp-prime '+(ok?'yes':'no');
  box.innerHTML=ok?'⭐ 신용점수 <b>'+c+'점</b> → 👑 <b>우대 금리 대상자</b>예요! (+'+primeInterestRate+'% 자동 적용)'
    :'⭐ 신용점수 <b>'+c+'점</b> → 우대 금리 대상이 아니에요. ('+primeMinCredit+'점 이상부터, '+(primeMinCredit-c)+'점 더 필요)';
}
function calculatePreview(){
  renderPrimeBox();
  var amount=parseInt($('deposit-amount').value)||0;
  var period=$('deposit-period').value;
  var c=depCustomerCredit(), isPrime=c!==null && isPrimeCredit(c);
  var previewBox=$('deposit-preview-box');
  if(amount>0){
    previewBox.style.display='block';
    var baseRate=depositInterestRates[period]||0;
    var finalRate=isPrime?Math.round((baseRate+primeInterestRate)*100)/100:baseRate;
    var interest=Math.floor(amount*(finalRate/100));
    var total=amount+interest;
    var rateText=finalRate+'% (기본 '+baseRate+'%';
    if(isPrime)rateText+=' + 우대 '+primeInterestRate+'%';
    rateText+=')';
    $('preview-rate').innerText=rateText;
    $('preview-total').innerText=total.toLocaleString();
  } else {
    previewBox.style.display='none';
  }
}

async function saveNewDeposit(){
  var customerEl = $('deposit-customer');
  var customerNo = customerEl.value;
  if(!customerNo) return alert('학생을 먼저 선택해주세요.');

  var period    = $('deposit-period').value;
  var amount    = parseInt($('deposit-amount').value);
  var startDate = $('deposit-start-date').value;
  var c         = depCustomerCredit(), isPrime = c!==null && isPrimeCredit(c);

  if(!amount || !startDate) return alert('금액과 날짜를 정확히 입력해주세요.');

  var baseRate  = depositInterestRates[period] || 0;
  var finalRate = isPrime ? Math.round((baseRate + primeInterestRate)*100)/100 : baseRate;
  var targetCC  = _cc || _adminCC;

  // 이 기간 신용점수 미리 확인
  var creditGainPreview = _depositCreditMap[parseInt(period)] || 0;

  if(!await uiConfirm(
  '예금을 등록하시겠습니까?\n\n' +
  '고객: ' + customerEl.options[customerEl.selectedIndex].text + '\n' +
  '기간: ' + period + '주 / 이율: ' + finalRate + '%' + (isPrime ? ' (👑 우대 금리 포함, 신용 ' + c + '점)' : '') + '\n' +
  '금액: ' + amount.toLocaleString() + ' 머니\n' +
  '⭐ 만기 해지 시 신용점수 +' + creditGainPreview + '점 자동 부여'
)) return;

  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      if(r.success){
        showToast('✅ ' + r.msg);
        $('deposit-amount').value = '';
        $('deposit-preview-box').style.display = 'none';
        loadAllDeposits();
      } else {
        alert('저장 실패: ' + r.msg);
      }
    })
    .withFailureHandler(function(err){
      hideLoading();
      alert('서버 오류: ' + err.message);
    })
    // ★ 신용점수 연동 함수로 교체
    .createDepositByBankerWithCredit(targetCC, customerNo, period, amount, finalRate, startDate);
}

function renderDepositCards(records){
  var container=$('deposit-records-container');
  if(!container)return;
  if(records.length===0){
    container.innerHTML='<div style="padding:20px;text-align:center;color:#888;background:#fff;border-radius:8px;">아직 기록된 예금이 없습니다.</div>';
    return;
  }
  var html='';
  var today=new Date();today.setHours(0,0,0,0);
  records.forEach(function(rec){
    var startDate=new Date(rec.startDate);
    var weeks=parseInt(rec.period);
    var maturityDate=new Date(startDate);maturityDate.setDate(maturityDate.getDate()+(weeks*7));
    var isMatured=today>=maturityDate;
    var cardClass=isMatured?'deposit-card matured':'deposit-card';
    var interest=Math.floor(rec.amount*(rec.rate/100));
    var totalAmount=rec.amount+interest;
    var fmtStart=startDate.getFullYear()+'.'+(startDate.getMonth()+1)+'.'+startDate.getDate();
    var fmtMaturity=maturityDate.getFullYear()+'.'+(maturityDate.getMonth()+1)+'.'+maturityDate.getDate();
    html+='<div class="'+cardClass+'">';
    html+='<div style="flex:1;">';
    html+='<div style="font-weight:bold;font-size:16px;margin-bottom:8px;color:#333;">'+rec.studentName;
    if(isMatured)html+=' <span class="matured-badge">만기 🔥</span>';
    html+='</div>';
    html+='<div style="font-size:13px;color:#555;display:flex;flex-direction:column;gap:4px;">';
    html+='<div>📅 기간: '+fmtStart+' ~ '+fmtMaturity+' ('+weeks+'주)</div>';
    html+='<div><span style="color:#007bff;font-weight:bold;">적용 이율: '+rec.rate+'%</span></div>';
    html+='<div>원금 '+rec.amount.toLocaleString()+'머니 + 이자 '+interest.toLocaleString()+'머니</div>';
    html+='</div></div>';
    html+='<div style="display:flex;flex-direction:column;align-items:flex-end;gap:10px;">';
    html+='<div style="font-size:18px;font-weight:bold;color:var(--purple);">'+totalAmount.toLocaleString()+'머니</div>';
    html+='<div style="display:flex;gap:5px;">';
    if(isMatured){html+='<button class="btn-success-outline" onclick="processMaturity(\''+rec.id+'\','+totalAmount+')">만기 지급 💵</button>';}
    else{html+='<button class="btn-danger-outline" onclick="cancelDeposit(\''+rec.id+'\','+rec.amount+')">중도 해지 🚫</button>';}
    html+='<button class="action-icon" style="color:#dc3545;" onclick="deleteDeposit(\''+rec.id+'\')"><i class="fa-solid fa-trash"></i></button>';
    html+='</div></div></div>';
  });
  container.innerHTML=html;
}

async function processMaturity(depositRowNo, studentNo, principal, rate){
  if(!await uiConfirm('만기 지급을 처리하겠습니까? 원금+이자가 카드로 입금됩니다.')) return;
  var targetCC = _cc || _adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success ? '✅ ' + r.msg : '⚠️ ' + r.msg);
      if(r.success) loadAllDeposits();
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: ' + err.message); })
    .redeemDepositByBanker(targetCC, studentNo, depositRowNo, chkOf(_allDepositList, depositRowNo));
}

async function cancelDeposit(depositRowNo, studentNo, principal){
  var dep = _allDepositList.find(function(d){ return d.rowNo === depositRowNo; });
  var loss = (dep && _depositPenalties) ? _depositPenalties[(parseInt(dep.type)||0) - 1] : undefined;
  var lossMsg = loss === undefined ? '정해 둔 만큼 신용점수가 깎일 수 있어요.' : loss > 0 ? dep.type + ' 예금이라 신용점수가 ' + loss + '점 깎여요.' : '';
  if(!await uiConfirm('[예금 중도 해지]\n\n이자 없이 원금(' + Number(principal).toLocaleString() + ' 머니)만 돌려줘요.' + (lossMsg ? '\n' + lossMsg : '') + '\n\n중도 해지할까요?')) return;
  var targetCC = _cc || _adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success ? '✅ ' + r.msg : '⚠️ ' + r.msg);
      if(r.success) loadAllDeposits();
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: ' + err.message); })
    .cancelDepositByBanker(targetCC, studentNo, depositRowNo, chkOf(_allDepositList, depositRowNo));
}

async function deleteDeposit(rowNo, studentNo){
  if(!await uiConfirm('이 예금 기록을 삭제하시겠습니까?\n\n아직 진행 중인 예금이면 원금이 학생 카드로 돌아갑니다(이자는 없음).\n삭제된 기록은 복구할 수 없습니다.')) return;
  var targetCC = _cc || _adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      if(!r.success){ alert('⚠️ ' + r.msg); return; }
      showToast('🗑️ ' + r.msg, 3500);
      loadAllDeposits();
      if(typeof loadList==='function' && _adminCC) loadList();
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: ' + err.message); })
    .deleteDepositByBanker(targetCC, rowNo, _isTeacher===true, chkOf(_allDepositList, rowNo));
}

// ── 선생님: 은행 잔액 점검·정리 ──
function checkBankBalances(){
  var cc = _adminCC || _cc;
  if(!cc) return alert('학급을 먼저 선택해 주세요.');
  showLoading();
  google.script.run
    .withSuccessHandler(async function(r){
      hideLoading();
      if(!r.success) return alert('⚠️ ' + r.msg);
      var shortTxt = r.short.length
        ? '\n\n참고: 아래 학생은 은행 잔액이 예금보다 적어요(자동으로 고치지 않음).\n' +
          r.short.map(function(s){ return s.studentNo+'번 '+(s.name||'')+' : 은행 '+s.bank+' / 예금 합계 '+s.should; }).join('\n')
        : '';
      if(!r.fixes.length){ alert('✅ 은행 잔액에 문제가 없어요.' + shortTxt); return; }
      var list = r.fixes.map(function(f){
        return f.studentNo+'번 '+(f.name||'')+' : 은행 '+f.bank.toLocaleString()+' → '+f.should.toLocaleString()+' (카드로 +'+f.extra.toLocaleString()+')';
      }).join('\n');
      if(!await uiConfirm('[은행 잔액 점검]\n\n예금 없이 은행에 남아 있는 돈이 있어요.\n카드로 돌려줄까요?\n\n'+list+shortTxt)) return;
      showLoading();
      google.script.run
        .withSuccessHandler(function(r2){
          hideLoading();
          if(!r2.success) return alert('⚠️ ' + r2.msg);
          alert('✅ ' + r2.fixes.length + '명의 은행 잔액을 정리했어요.\n\n' + list);
          if(typeof loadList==='function') loadList();
          if(typeof loadAllDeposits==='function') loadAllDeposits();
        })
        .withFailureHandler(function(err){ hideLoading(); alert('오류: ' + err.message); })
        .repairBankBalances(cc, true);
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: ' + err.message); })
    .repairBankBalances(cc, false);
}

function exportDepositsCSV(){
  if(!_allDepositList || !_allDepositList.length){ showToast('⚠️ 내보낼 데이터가 없습니다.'); return; }
  var rows = ['번호,이름,예금종류,원금(머니),이율(%),가입일,만기일,상태,이자(머니),총액(머니)'];
  _allDepositList.forEach(function(d){
    var interest = Math.floor(d.principal * d.rate / 100);
    rows.push([
      d.studentNo, d.name, d.type, d.principal, d.rate,
      String(d.startDate||'').substring(0,10),
      String(d.expireDate||'').substring(0,10),
      d.status, interest, d.principal + interest
    ].join(','));
  });
  var csv  = '\uFEFF' + rows.join('\n');
  var blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
  var url  = URL.createObjectURL(blob);
  var a    = document.createElement('a');
  a.href = url; a.download = '예금기록_' + new Date().toLocaleDateString('ko-KR').replace(/\. /g,'-').replace('.','')+'.csv';
  a.click(); URL.revokeObjectURL(url);
  showToast('✅ CSV 파일 다운로드 완료!');
}

function editDeposit(rowNo, studentNo, studentName, principal, rate, startDate, expireDate){
  // 모달이 없으면 동적으로 생성
  if(!$('deposit-edit-modal')){
    var m = document.createElement('div');
    m.id = 'deposit-edit-modal';
    m.style.cssText = 'display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:99999;justify-content:center;align-items:center;';
    m.innerHTML =
      '<div style="background:#fff;border-radius:22px;padding:36px;width:90%;max-width:440px;font-family:Pretendard,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,0.2);">' +
        '<div style="font-family:Jua,sans-serif;font-size:22px;color:#1E293B;margin-bottom:18px;">✏️ 예금 수정</div>' +
        '<div id="deposit-edit-info" style="background:#F8FAFC;border-radius:12px;padding:14px 16px;margin-bottom:20px;font-size:14px;color:#475569;border:1px solid #E2E8F0;line-height:1.7;"></div>' +
        '<div style="margin-bottom:16px;">' +
          '<label style="font-size:13px;font-weight:700;color:#475569;display:block;margin-bottom:7px;">이자율 (%)</label>' +
          '<input id="edit-rate" type="number" step="0.1" min="0" style="width:100%;padding:13px 14px;border:2px solid #E2E8F0;border-radius:11px;font-size:16px;font-family:Pretendard,sans-serif;outline:none;">' +
        '</div>' +
        '<div style="margin-bottom:26px;">' +
          '<label style="font-size:13px;font-weight:700;color:#475569;display:block;margin-bottom:7px;">만기일</label>' +
          '<input id="edit-expire" type="date" style="width:100%;padding:13px 14px;border:2px solid #E2E8F0;border-radius:11px;font-size:15px;font-family:Pretendard,sans-serif;outline:none;">' +
        '</div>' +
        '<input type="hidden" id="edit-row-no"><input type="hidden" id="edit-stu-no">' +
        '<div style="display:flex;gap:10px;">' +
          '<button onclick="submitDepositEdit()" style="flex:1;background:#7C3AED;color:white;border:none;padding:14px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">💾 저장</button>' +
          '<button onclick="closeDepositEditModal()" style="flex:1;background:#F1F5F9;color:#64748B;border:none;padding:14px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">취소</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);
  }
  $('deposit-edit-info').innerHTML =
    '<strong style="color:#1E293B;">' + esc(studentNo) + '번 ' + esc(studentName) + '</strong><br>' +
    '원금: <strong>' + Number(principal).toLocaleString() + ' 머니</strong> &nbsp;|&nbsp; 가입일: ' + startDate;
  $('edit-rate').value    = rate;
  $('edit-expire').value  = expireDate;
  $('edit-row-no').value  = rowNo;
  $('edit-stu-no').value  = studentNo;
  $('deposit-edit-modal').style.display = 'flex';
}

function closeDepositEditModal(){
  var m = $('deposit-edit-modal');
  if(m) m.style.display = 'none';
}

function submitDepositEdit(){
  var rowNo  = $('edit-row-no').value;
  var rate   = $('edit-rate').value;
  var expire = $('edit-expire').value;
  if(!rate || !expire) return alert('이자율과 만기일을 모두 입력해 주세요.');
  var targetCC = _cc || _adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading(); closeDepositEditModal();
      showToast(r.success ? '✅ 수정 완료!' : '⚠️ ' + r.msg);
      if(r.success) loadAllDeposits();
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: ' + err.message); })
    .editDepositByBanker(targetCC, rowNo, rate, expire, _isTeacher===true, chkOf(_allDepositList, rowNo));
}

// ============================================================
// 경찰서
// ============================================================
function loadFineStudents(){
  var sel=$('fine-stu');
  sel.innerHTML='<option value="">-- 학생 선택 --</option>';
  google.script.run.withSuccessHandler(function(r){
    if(!r.success)return;
    r.list.forEach(function(s){var o=document.createElement('option');o.value=s.studentNo;o.textContent=stuOptLabel(s);sel.appendChild(o);});
  }).getStudentList(_cc);
}

// ── 경찰서 탭 ──
function policeTab(panelId, el){
  document.querySelectorAll('#pol-tabs .panel-tab').forEach(function(t){t.classList.remove('act');});
  document.querySelectorAll('#pol-panels > .panel-content').forEach(function(c){c.classList.remove('act');});
  el.classList.add('act');
  $(panelId).classList.add('act');
  if(panelId==='pol-fine'){ loadFineLawChips(); loadFineLog(); loadFineRequestsMine(); }
  if(panelId==='pol-law') loadFineLawView();
  if(panelId==='pol-record') loadFineRecords();
  if(panelId==='pol-treasury') loadFineTreasury();
}

// ── 벌금 통계 · 국고 환수 보고 (벌금 총액의 10%를 국고에 납부, Code.gs getFineTreasury) ──
var _fineTr=null;
function loadFineTreasury(){
  var c=$('fine-tr-box'); if(!c) return;
  c.innerHTML='<div class="empty-msg">⏳ 불러오는 중...</div>';
  google.script.run
    .withSuccessHandler(function(r){
      _fineTr=(r&&r.success)?r:null;
      if(!_fineTr){ c.innerHTML='<div class="empty-msg">불러오지 못했어요: '+esc(r&&r.msg)+'</div>'; return; }
      renderFineTreasury();
    })
    .withFailureHandler(function(err){ c.innerHTML='<div class="empty-msg">오류: '+esc(err.message)+'</div>'; })
    .getFineTreasury(_cc||_adminCC);
}
function renderFineTreasury(){
  var c=$('fine-tr-box'), r=_fineTr; if(!c||!r) return;
  var won=function(n){ return Number(n||0).toLocaleString()+' 머니'; };
  var h='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin-bottom:20px;">';
  h+='<div class="ac2 tot"><div class="ai">🚨</div><div class="al">벌금 총액</div><div class="av" style="font-size:17px;">'+won(r.total)+'</div></div>';
  h+='<div class="ac2"><div class="ai" style="color:var(--red);">📋</div><div class="al">벌금 건수</div><div class="av" style="color:var(--red);">'+r.count+'건</div></div>';
  h+='<div class="ac2"><div class="ai" style="color:var(--blue);">🧒</div><div class="al">벌금을 낸 학생</div><div class="av" style="color:var(--blue);">'+r.people+'명</div></div>';
  h+='</div>';
  var canPay=r.accrued>0;
  h+='<div style="background:#FFFBEB;border:2px solid #FDE68A;border-radius:18px;padding:20px 22px;margin-bottom:20px;">';
  h+='<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;">';
  h+='<div><div style="font-family:Jua,sans-serif;font-size:20px;color:#92400E;margin-bottom:4px;">🏛️ 벌금 수익 국고 환수 보고</div>';
  h+='<div style="font-size:14px;color:#B45309;line-height:1.5;">부과된 벌금 총액의 <b>10%</b>가 국고로 가요. <b>납부 완료</b>를 누르면 국세청 국고에 바로 들어가요.</div>';
  h+='<div style="font-size:14px;color:#92400E;margin-top:6px;">벌금 총액의 10%: <b>'+won(r.due)+'</b> · 지금까지 납부: <b>'+won(r.paid)+'</b>'+(r.payCount?' ('+r.payCount+'번)':'')+'</div></div>';
  h+='<div style="display:flex;align-items:center;gap:14px;">';
  h+='<div style="text-align:right;"><div style="font-size:13px;color:#92400E;margin-bottom:2px;">이번에 낼 환수금</div>';
  h+='<div style="font-family:Jua,sans-serif;font-size:26px;color:#D97706;">'+won(r.accrued)+'</div></div>';
  h+='<button onclick="payFineTreasury()" '+(canPay?'':'disabled')+' style="background:'+(canPay?'#F59E0B':'#E5E7EB')+';color:'+(canPay?'white':'#9CA3AF')+';border:none;padding:12px 22px;border-radius:12px;font-size:15px;font-weight:700;cursor:'+(canPay?'pointer':'not-allowed')+';font-family:inherit;white-space:nowrap;"><i class="fa-solid fa-landmark"></i> 납부 완료</button>';
  h+='</div></div></div>';
  h+='<div class="st" style="margin-bottom:12px;"><i class="fa-solid fa-chart-bar" style="color:var(--red);"></i> 위반 사유별 벌금 현황</div>';
  if(!r.reasons.length){ h+='<div class="empty-msg">아직 부과된 벌금이 없어요. 🕊️</div>'; c.innerHTML=h; return; }
  var max=r.reasons[0].total||1;
  h+='<div style="display:flex;flex-direction:column;gap:10px;">';
  r.reasons.forEach(function(x){
    h+='<div style="background:white;border:1.5px solid #E2E8F0;border-radius:12px;padding:14px 16px;">';
    h+='<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;">';
    h+='<span style="font-size:16px;font-weight:700;color:#1E293B;">'+esc(x.reason)+'</span>';
    h+='<div style="text-align:right;"><div style="font-family:Jua,sans-serif;font-size:18px;color:#DC2626;">'+won(x.total)+'</div>';
    h+='<div style="font-size:13px;color:#94A3B8;">'+x.count+'건</div></div></div>';
    h+='<div style="background:#FEE2E2;border-radius:20px;height:8px;overflow:hidden;"><div style="height:100%;background:#EF4444;border-radius:20px;width:'+Math.round(x.total/max*100)+'%;"></div></div>';
    h+='</div>';
  });
  h+='</div>';
  c.innerHTML=h;
}
async function payFineTreasury(){
  if(!_fineTr||_fineTr.accrued<=0) return showToast('⚠️ 납부할 환수금이 없습니다.');
  if(!await uiConfirm('벌금 수익 환수금 '+Number(_fineTr.accrued).toLocaleString()+' 머니를 국고에 납부할까요?\n국세청 국고에 바로 들어가요.')) return;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){ hideLoading(); showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg); if(r.success) loadFineTreasury(); })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .payFineTreasury(_cc||_adminCC, _sno||'');
}

// ── 위반 사유 버튼 (벌칙 법전과 연동) ──
var FINE_DEFAULT_REASONS=['수업 방해','숙제 미제출','지각','규정 위반']; // 법전이 비어 있을 때 보여 줄 기본 버튼
var _fineLaw=[];
var _fineReason='';   // 고른 위반 사유 ('__custom__' = 직접 입력)

function loadFineLawChips(){
  google.script.run.withSuccessHandler(function(r){
    _fineLaw=(r&&r.success&&r.list)||[];
    renderFineReasonChips();
  }).withFailureHandler(function(){ renderFineReasonChips(); }).getFineLaw(_cc||_adminCC);
}

// 위반 사유 목록(드롭다운): 법전 조항 + 맨 아래 "직접 입력"
function renderFineReasonChips(){
  var sel=$('fine-reason-sel'); if(!sel) return;
  var items=_fineLaw.length ? _fineLaw : FINE_DEFAULT_REASONS.map(function(n){ return {name:n, price:0}; });
  var h='<option value="">-- 위반 사유를 고르세요 --</option>';
  items.forEach(function(m,i){
    h+='<option value="'+i+'">'+esc(m.name)+(Number(m.price)>0?' ('+Number(m.price).toLocaleString()+' 머니)':'')+'</option>';
  });
  h+='<option value="-1">✏️ 직접 입력...</option>';
  sel.innerHTML=h;
  var idx=items.findIndex(function(m){ return m.name===_fineReason; });
  sel.value=_fineReason==='__custom__' ? '-1' : (idx>=0 ? String(idx) : '');
  $('fine-reason-custom').style.display=_fineReason==='__custom__'?'block':'none';
}

function pickFineReasonSel(){
  var v=$('fine-reason-sel').value;
  if(v===''){ _fineReason=''; renderFineReasonChips(); return; }
  pickFineReason(parseInt(v,10));
}

function pickFineReason(i){
  if(i<0){
    _fineReason='__custom__';
    renderFineReasonChips();
    var c=$('fine-reason-custom'); if(c) c.focus();
    return;
  }
  var items=_fineLaw.length ? _fineLaw : FINE_DEFAULT_REASONS.map(function(n){ return {name:n, price:0}; });
  var m=items[i]; if(!m) return;
  _fineReason=m.name;
  if(Number(m.price)>0) $('fine-amt').value=m.price; // 법전 금액을 넣어 줌 (고쳐 쓸 수 있음)
  renderFineReasonChips();
}

async function doFine(){
  var sno=$('fine-stu').value;
  if(!sno)return alert('학생을 선택해 주세요.');
  var reason=_fineReason==='__custom__' ? ($('fine-reason-custom').value||'').trim() : _fineReason;
  if(!reason) return alert(_fineReason==='__custom__' ? '위반 사유를 직접 적어 주세요.' : '위반 사유를 골라 주세요.');
  var amt=$('fine-amt').value;
  if(!amt||amt<=0)return alert('벌금 금액을 입력해 주세요.');
  // 경찰서장: 대통령에게 결재 청구만 / 선생님(대통령): 바로 부과
  var direct = _isTeacher===true;
  var label = ($('fine-stu').selectedOptions[0]||{}).textContent || sno+'번';
  if(!await uiConfirm((direct?'[벌금 바로 부과 — 대통령]':'[벌금 결재 청구]')+'\n\n대상: '+label.split('·')[0].trim()+'\n사유: '+reason+'\n벌금: '+Number(amt).toLocaleString()+' 머니\n\n'+
    (direct?'선생님(대통령)이라 결재 없이 바로 부과되고 신용점수 -5점이 반영돼요.':'대통령(선생님)이 승인하면 벌금이 빠지고 신용점수 -5점이 반영돼요.')+'\n진행할까요?')) return;
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    if(r.success){
      showToast((direct?'✅ ':'📨 ')+r.msg);
      $('fine-amt').value='';
      $('fine-reason-custom').value='';
      _fineReason=''; renderFineReasonChips();
      loadFineLog(); loadFineRequestsMine();
      if(direct) loadFineStudents();
    } else {
      alert(r.msg);
    }
  })
  .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
  .requestFine(_cc||_adminCC, sno, reason, amt, direct ? '선생님' : (_sno||''), direct);
}

// ── 벌금 결재 청구 목록 (경찰서 화면 · 마스터 → 경찰서 공통) ──
var FINE_ST = { '대기':['⏳ 결재 대기','wait'], '승인':['✅ 승인·부과됨','ok'], '반려':['❌ 반려','miss'], '취소':['↩️ 취소','none'] };
function fineReqRow(x, mode){
  var st = FINE_ST[x.status] || [x.status,'none'];
  var h='<div class="fr-row fr-'+st[1]+'"><div class="fr-main">';
  h+='<div class="fr-title"><span class="no-bdg">'+esc(x.studentNo)+'번</span> <b>'+esc(x.name)+'</b> · '+esc(x.reason)+' <span class="fr-amt">'+Number(x.amount).toLocaleString()+' 머니</span></div>';
  h+='<div class="fr-sub">📅 '+esc(x.date)+' 청구'+(x.requester?' · 청구: '+esc(x.requester==='선생님'?'선생님':x.requester+'번'):'')+
     (x.doneDate && x.status!=='대기' ? ' · '+esc(x.doneDate)+' '+esc(x.status) : '')+(x.note?' · 반려 이유: '+esc(x.note):'')+'</div></div>';
  if(x.status==='대기' && mode==='master'){
    h+='<div class="fr-btns"><button class="wt-ok" onclick="approveFineReq(\''+esc(x.id)+'\')">승인</button><button class="wt-no" onclick="rejectFineReq(\''+esc(x.id)+'\')">반려</button></div>';
  } else if(x.status==='대기' && mode==='police'){
    h+='<span class="fr-st wait">'+st[0]+'</span><button class="wt-no" onclick="cancelFineReq(\''+esc(x.id)+'\')">취소</button>';
  } else {
    h+='<span class="fr-st '+st[1]+'">'+st[0]+'</span>';
  }
  return h+'</div>';
}

function loadFineRequestsMine(){
  var box=$('fine-req-list'); if(!box) return;
  // 선생님이 경찰서에 들어오면 버튼 글자·안내도 '바로 부과'로
  if($('fine-btn-label')) $('fine-btn-label').textContent = _isTeacher ? '벌금 바로 부과 (대통령)' : '벌금 부과 (대통령 결재 청구)';
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success){ box.innerHTML='<div class="empty-msg">불러오지 못했어요.</div>'; return; }
    if($('fine-req-cnt')) $('fine-req-cnt').textContent=r.pending+'건 대기';
    var list=r.list;
    box.innerHTML = list.length ? '<div class="fr-list">'+list.map(function(x){ return fineReqRow(x,'police'); }).join('')+'</div>'
      : '<div class="empty-msg">아직 결재를 청구한 벌금이 없어요.</div>';
    msSplit(box, list, function(x){ return x.date; }, 'fineReq', { keep:function(x){ return x.status==='대기'; }, sum:function(x){ return x.status==='승인'?x.amount:0; }, sumLabel:'부과된 벌금' });
  }).withFailureHandler(function(e){ box.innerHTML='<div class="empty-msg">오류: '+esc(e.message)+'</div>'; })
  .getFineRequests(_cc||_adminCC, '');
}

async function cancelFineReq(id){
  if(!await uiConfirm('이 벌금 청구를 취소할까요?\n(대통령이 아직 결재하지 않은 청구만 취소돼요)')) return;
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success) return alert((r&&r.msg)||'취소하지 못했어요.');
    showToast('↩️ '+r.msg); loadFineRequestsMine();
  }).withFailureHandler(function(e){ alert('오류: '+e.message); }).cancelFineRequest(_cc||_adminCC, id, _sno||'');
}

// ── 마스터 → 🚓 경찰서: 결재 대기 승인·반려 ──
function loadPoliceAdmin(){
  var wait=$('pa-wait'), done=$('pa-done'); if(!wait) return;
  wait.innerHTML='<div class="empty-msg">불러오는 중...</div>';
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success){ wait.innerHTML='<div class="empty-msg">불러오지 못했어요.</div>'; return; }
    var w=r.list.filter(function(x){ return x.status==='대기'; }), d=r.list.filter(function(x){ return x.status!=='대기'; }).slice(0,30);
    if($('pa-wait-cnt')) $('pa-wait-cnt').textContent=w.length+'건';
    wait.innerHTML = w.length ? '<div class="fr-list">'+w.map(function(x){ return fineReqRow(x,'master'); }).join('')+'</div>'
      : '<div class="empty-msg">결재할 벌금 청구가 없어요. 👍</div>';
    done.innerHTML = d.length ? '<div class="fr-list">'+d.map(function(x){ return fineReqRow(x,'done'); }).join('')+'</div>'
      : '<div class="empty-msg">아직 처리한 청구가 없어요.</div>';
    if(typeof salMotion==='function') salMotion(wait.querySelectorAll('.fr-row'), 10);
  }).withFailureHandler(function(e){ wait.innerHTML='<div class="empty-msg">오류: '+esc(e.message)+'</div>'; })
  .getFineRequests(_adminCC||_cc, '');
}

async function approveFineReq(id){
  if(!await uiConfirm('이 벌금을 승인할까요?\n학생 카드에서 벌금이 빠지고 신용점수가 -5점 깎여요.')) return;
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    if(!r||!r.success) return alert((r&&r.msg)||'승인하지 못했어요.');
    showToast('✅ '+r.msg); loadPoliceAdmin(); refreshMasterPendingBadges();
  }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); }).approveFineRequest(_adminCC||_cc, id);
}

async function rejectFineReq(id){
  var why=await uiPrompt('반려 이유를 적어 주세요. (없으면 그냥 확인)\n반려하면 돈과 신용점수는 그대로예요.','');
  if(why===null) return;
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success) return alert((r&&r.msg)||'반려하지 못했어요.');
    showToast('❌ '+r.msg); loadPoliceAdmin(); refreshMasterPendingBadges();
  }).withFailureHandler(function(e){ alert('오류: '+e.message); }).rejectFineRequest(_adminCC||_cc, id, why);
}

var _fineLogData = [];

// ── 벌칙 법전 (보기: 모두 / 적기: 선생님만) ──
var _flawRows=[];
function loadFineLawView(){
  var box=$('flaw-view'); if(!box) return;
  var wrap=$('flaw-editor-wrap'); if(wrap) wrap.style.display=_isTeacher?'block':'none';
  box.innerHTML='<div class="empty-msg">불러오는 중...</div>';
  google.script.run.withSuccessHandler(function(r){
    _fineLaw=(r&&r.success&&r.list)||[];
    if(_isTeacher){
      _flawRows=_fineLaw.map(function(m){ return {name:m.name||'',price:m.price||'',desc:m.desc||''}; });
      if(!_flawRows.length) _flawRows.push({name:'',price:'',desc:''});
      renderFineLawEditor();
    }
    if(!_fineLaw.length){
      box.innerHTML='<div style="text-align:center;padding:50px;color:#94A3B8;"><div style="font-size:44px;margin-bottom:10px;">📜</div>아직 벌칙 법전이 없어요.<br>'+(_isTeacher?'위의 "벌칙 법전 적기"에서 조항을 적어 주세요.':'선생님이 법전을 적으면 여기에 보여요.')+'</div>';
      return;
    }
    var h='<div class="flaw-list">';
    _fineLaw.forEach(function(m,i){
      h+='<div class="flaw-item">';
      h+='<div class="flaw-no">제'+(i+1)+'조</div>';
      h+='<div class="flaw-body"><div class="flaw-name">'+esc(m.name)+'</div>'+(m.desc?'<div class="flaw-desc">'+esc(m.desc)+'</div>':'')+'</div>';
      h+='<div class="flaw-amt">'+(Number(m.price)>0?'벌금 '+Number(m.price).toLocaleString()+' 머니':'벌금 금액 직접 정함')+'</div>';
      h+='</div>';
    });
    h+='</div>';
    box.innerHTML=h;
    if(typeof salMotion==='function') salMotion(box.querySelectorAll('.flaw-item'), 10);
  }).withFailureHandler(function(err){ box.innerHTML='<div class="empty-msg">불러오지 못했어요: '+esc(err.message)+'</div>'; })
  .getFineLaw(_cc||_adminCC);
}

function _flawCollect(){
  _flawRows=_flawRows.map(function(_,i){
    return { name:(($('fl-name-'+i)||{}).value||'').trim(), price:(($('fl-price-'+i)||{}).value||''), desc:(($('fl-desc-'+i)||{}).value||'').trim() };
  });
}

function renderFineLawEditor(){
  var box=$('flaw-editor'); if(!box) return;
  var inp='padding:9px 11px;border:2px solid #E2E8F0;border-radius:10px;font-size:15px;font-family:inherit;outline:none;box-sizing:border-box;';
  var h='<div class="tm-row tm-head"><div>위반 사유</div><div>벌금 (머니)</div><div>설명</div><div></div></div>';
  _flawRows.forEach(function(m,i){
    h+='<div class="tm-row">';
    h+='<input id="fl-name-'+i+'" maxlength="40" placeholder="예: 수업 방해" value="'+esc(m.name)+'" style="'+inp+'">';
    h+='<input id="fl-price-'+i+'" type="number" min="0" placeholder="금액" value="'+esc(m.price)+'" style="'+inp+'">';
    h+='<input id="fl-desc-'+i+'" class="tm-desc" maxlength="100" placeholder="설명 (예: 수업 중 떠들어 친구를 방해함)" value="'+esc(m.desc)+'" style="'+inp+'">';
    h+='<button onclick="removeFineLawRow('+i+')" title="이 조항 지우기" style="background:#FFF5F5;color:#EF4444;border:1.5px solid #FECACA;border-radius:10px;cursor:pointer;font-size:14px;">✕</button>';
    h+='</div>';
  });
  box.innerHTML=h;
}

function addFineLawRow(){
  _flawCollect(); _flawRows.push({name:'',price:'',desc:''}); renderFineLawEditor();
  var el=$('fl-name-'+(_flawRows.length-1)); if(el) el.focus();
}
function removeFineLawRow(i){
  _flawCollect(); _flawRows.splice(i,1);
  if(!_flawRows.length) _flawRows.push({name:'',price:'',desc:''});
  renderFineLawEditor();
}

function saveFineLaw(){
  _flawCollect();
  var list=_flawRows.filter(function(m){ return m.name; });
  var noName=_flawRows.filter(function(m){ return !m.name && (m.price!==''||m.desc); }).length;
  if(noName) return alert('위반 사유가 비어 있는 줄이 '+noName+'개 있어요. 사유를 적거나 ✕로 지워 주세요.');
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    showToast(r&&r.success?'✅ '+r.msg:'⚠️ '+((r&&r.msg)||'저장하지 못했습니다.'));
    if(r&&r.success){ loadFineLawView(); _fineLaw=r.list||[]; renderFineReasonChips(); }
  }).withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
  .setFineLaw(_cc||_adminCC, JSON.stringify(list));
}

// ── 학생별 위반(전과) 기록: 벌금 내역을 학생별로 묶어서 보여 줌 ──
var _fineRecGroups=[], _fineRecOpen={};
function loadFineRecords(){
  var box=$('frec-list'); if(!box) return;
  box.innerHTML='<div class="empty-msg">불러오는 중...</div>';
  var cc=_cc||_adminCC;
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success){ box.innerHTML='<div class="empty-msg">오류: '+esc((r&&r.msg)||'')+'</div>'; return; }
    var map={};
    (r.list||[]).forEach(function(f){
      var k=String(f.sno);
      if(!map[k]) map[k]={sno:k, name:f.name||'', items:[], total:0};
      map[k].items.push(f);
      map[k].total+=Number(f.expense)||0;
    });
    _fineRecGroups=Object.keys(map).map(function(k){
      var g=map[k];
      g.items.sort(function(a,b){ return String(b.date).localeCompare(String(a.date)); });
      g.last=g.items[0]?g.items[0].date:'';
      return g;
    }).sort(function(a,b){ return b.items.length-a.items.length || b.total-a.total || Number(a.sno)-Number(b.sno); });
    renderFineRecords();
  }).withFailureHandler(function(err){ box.innerHTML='<div class="empty-msg">오류: '+esc(err.message)+'</div>'; })
  .getAllFines(cc);
}

function toggleFineRecord(sno){ _fineRecOpen[sno]=!_fineRecOpen[sno]; renderFineRecords(); }

function renderFineRecords(){
  var box=$('frec-list'); if(!box) return;
  var kw=(($('frec-search')||{}).value||'').trim().toLowerCase();
  var list=_fineRecGroups.filter(function(g){ return !kw || String(g.name).toLowerCase().indexOf(kw)!==-1 || String(g.sno)===kw; });
  if($('frec-cnt')) $('frec-cnt').textContent=_fineRecGroups.length+'명';
  if(!list.length){
    box.innerHTML='<div style="text-align:center;padding:40px;color:#94A3B8;"><div style="font-size:40px;margin-bottom:8px;">🕊️</div>'+(kw?'찾는 학생의 위반 기록이 없어요.':'아직 벌금을 낸 학생이 없어요.')+'</div>';
    return;
  }
  var h='';
  list.forEach(function(g){
    var open=!!_fineRecOpen[g.sno];
    var lvl=g.items.length>=5?'hi':g.items.length>=3?'mid':'lo';
    h+='<div class="frec-card frec-'+lvl+'">';
    h+='<div class="frec-head" onclick="toggleFineRecord(\''+esc(g.sno)+'\')">';
    h+='<span class="no-bdg">'+esc(g.sno)+'</span>';
    h+='<div class="frec-name">'+esc(g.name||'(이름없음)')+'<div class="frec-last">최근 위반: '+esc(g.last)+'</div></div>';
    h+='<div class="frec-stat"><span class="frec-count">위반 '+g.items.length+'회</span><span class="frec-total">-'+g.total.toLocaleString()+' 머니</span></div>';
    h+='<i class="fa-solid fa-chevron-'+(open?'up':'down')+'" style="color:#94A3B8;"></i>';
    h+='</div>';
    if(open){
      h+='<div class="frec-items">';
      g.items.forEach(function(f){
        h+='<div class="frec-item"><span class="frec-date">'+esc(f.date)+'</span><span class="frec-reason">'+esc(f.reason)+'</span><span class="frec-amt">-'+(Number(f.expense)||0).toLocaleString()+' 머니</span></div>';
      });
      h+='</div>';
    }
    h+='</div>';
  });
  box.innerHTML=h;
}

function loadFineLog(){
  var tb=$('fine-log-tbody');
  var cnt=$('fine-log-cnt');
  if(tb) tb.innerHTML='<tr><td colspan="6" class="empty-msg">⏳ 불러오는 중...</td></tr>';
  var targetCC=_cc||_adminCC;
  if(!targetCC){
    if(tb) tb.innerHTML='<tr><td colspan="6" class="empty-msg">학급 코드가 없습니다.</td></tr>';
    return;
  }
  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success){
        if(tb) tb.innerHTML='<tr><td colspan="6" class="empty-msg">오류: '+r.msg+'</td></tr>';
        return;
      }
      _fineLogData=r.list||[];
      if(cnt) cnt.textContent=_fineLogData.length+'건';
      if(!_fineLogData.length){
        if(tb) tb.innerHTML='<tr><td colspan="6" class="empty-msg">벌금 내역이 없습니다.</td></tr>';
        return;
      }
      renderFineLog();
    })
    .withFailureHandler(function(err){
      if(tb) tb.innerHTML='<tr><td colspan="6" class="empty-msg">오류: '+err.message+'</td></tr>';
    })
    .getAllFines(targetCC);
}

function renderFineLog(){
  var tb=$('fine-log-tbody'); if(!tb) return;
  var h='';
  _fineLogData.forEach(function(item, idx){
    h+='<tr id="fine-row-'+idx+'">';
    // 날짜
    h+='<td class="td" style="white-space:nowrap;font-size:12px;">'+esc(item.date)+'</td>';
    // 번호
    h+='<td><span class="no-bdg">'+esc(item.sno)+'</span></td>';
    // 이름
    h+='<td style="font-weight:600;color:#1E293B;">'+esc(item.name)+'</td>';
    // 사유 (뷰/편집 전환)
    h+='<td>';
    h+='  <div id="fine-view-'+idx+'" style="font-size:13px;color:#475569;">'+esc(item.reason)+'</div>';
    h+='  <div id="fine-edit-'+idx+'" style="display:none;">';
    h+='    <input type="text" id="fine-input-'+idx+'" value="'+esc(item.reason)+'"';
    h+='      style="width:100%;padding:5px 8px;border:1.5px solid #C4B5FD;border-radius:8px;font-size:13px;font-family:Pretendard,sans-serif;outline:none;">';
    h+='  </div>';
    h+='</td>';
    // 금액
    h+='<td class="tm" style="font-weight:700;text-align:right;white-space:nowrap;">-'+Number(item.expense).toLocaleString()+' 머니</td>';
    // 관리
    h+='<td>';
    h+='  <div id="fine-btn-view-'+idx+'" style="display:flex;gap:4px;">';
    h+='    <button onclick="startFineEdit('+idx+')" title="수정"';
    h+='      style="background:#EFF6FF;color:#3B82F6;border:1px solid #BFDBFE;padding:5px 7px;border-radius:7px;font-size:11px;cursor:pointer;">✏️</button>';
    h+='    <button onclick="doDeleteFine('+idx+')" title="삭제"';
    h+='      style="background:#FFF5F5;color:#EF4444;border:1px solid #FECACA;padding:5px 7px;border-radius:7px;font-size:11px;cursor:pointer;">🗑️</button>';
    h+='  </div>';
    h+='  <div id="fine-btn-edit-'+idx+'" style="display:none;gap:4px;">';
    h+='    <button onclick="saveFineEdit('+idx+')"';
    h+='      style="background:#10B981;color:white;border:none;padding:5px 8px;border-radius:7px;font-size:11px;cursor:pointer;font-weight:700;">✓</button>';
    h+='    <button onclick="cancelFineEdit('+idx+')"';
    h+='      style="background:#F1F5F9;color:#64748B;border:none;padding:5px 8px;border-radius:7px;font-size:11px;cursor:pointer;">✕</button>';
    h+='  </div>';
    h+='</td>';
    h+='</tr>';
  });
  tb.innerHTML=h;
}

function startFineEdit(idx){
  $('fine-view-'+idx).style.display='none';
  $('fine-edit-'+idx).style.display='block';
  $('fine-btn-view-'+idx).style.display='none';
  $('fine-btn-edit-'+idx).style.display='flex';
  var inp=$('fine-input-'+idx); if(inp) inp.focus();
}

function cancelFineEdit(idx){
  $('fine-view-'+idx).style.display='block';
  $('fine-edit-'+idx).style.display='none';
  $('fine-btn-view-'+idx).style.display='flex';
  $('fine-btn-edit-'+idx).style.display='none';
  // 원래 값 복원
  var inp=$('fine-input-'+idx);
  if(inp && _fineLogData[idx]) inp.value=_fineLogData[idx].reason;
}

function saveFineEdit(idx){
  var inp=$('fine-input-'+idx);
  var newReason=(inp?inp.value:'').trim();
  if(!newReason) return alert('사유를 입력해 주세요.');
  var item=_fineLogData[idx]; if(!item) return;
  var targetCC=_cc||_adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){
        _fineLogData[idx].reason=newReason; _fineLogData[idx].chk=r.chk;
        _fineLogData[idx].memo='[벌금] '+newReason;
        cancelFineEdit(idx);
        $('fine-view-'+idx).textContent=newReason;
      }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .editFineReason(targetCC, item.rowNo, newReason, item.chk);
}

async function doDeleteFine(idx){
  var item=_fineLogData[idx]; if(!item) return;
  if(!await uiConfirm(
    '[벌금 취소 확인]\n\n'+
    '학생: '+item.name+' ('+item.sno+'번)\n'+
    '사유: '+item.reason+'\n'+
    '금액: '+Number(item.expense).toLocaleString()+' 머니\n\n'+
    '⚠️ 삭제 시 벌금이 환불되고 신용점수 +5점이 복원됩니다.\n'+
    '계속하시겠습니까?'
  )) return;
  var targetCC=_cc||_adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'🗑️ '+r.msg:'⚠️ '+r.msg);
      if(r.success) loadFineLog();
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .deleteFineRecord(targetCC, item.rowNo, item.chk);
}

// ============================================================
// 복권
// ============================================================
function doLottery(){
  var amt=$('lottery-amt').value;
  if(!amt||amt<=0)return alert('금액을 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    if(r.success){
      var box=$('lottery-result-box');box.style.display='block';
      var emoji=r.prize>0?(r.result.includes('1등')?'🎉':r.result.includes('2등')?'🎊':'🙂'):'😢';
      $('lottery-emoji').textContent=emoji;$('lottery-text').textContent=r.result;
      $('lottery-sub').textContent=r.prize>0?'당첨금: '+Number(r.prize).toLocaleString()+' 머니 → 카드 입금':'아쉽지만 다음 기회를 노려보세요!';
      $('s-card').textContent=Number(r.newCard).toLocaleString()+' 머니';
      walletRecalcTotal('s');
    } else alert(r.msg);
  }).buyLottery(_cc||_adminCC,buyerSno(),amt);
}

// ============================================================
// 부동산
// ============================================================
function realtorTab(id,el){
  document.querySelectorAll('.panel-tab').forEach(function(t){t.classList.remove('act')});
  document.querySelectorAll('#realtor-panel-wrap .panel-content').forEach(function(c){c.classList.remove('act')});
  el.classList.add('act');$(id).classList.add('act');
  if(id==='re-market')loadRealEstate();
  if(id==='re-register'&&typeof loadSeatMap==='function')loadSeatMap('sm-box'); // 자리 배치도 (seatmap.js)
  if(id==='re-lease')loadLeaseBoard();
}

function loadRealEstate(){
  google.script.run.withSuccessHandler(function(r){
    var tb=$('re-tbody');
    if(!r.success||!r.list.length){tb.innerHTML='<tr><td colspan="9" class="empty-msg">등록된 매물이 없습니다.</td></tr>';return;}
    _reList=r.list;
    var h='', canEdit=reCanEdit();
    r.list.forEach(function(re){
      var canBuy=(re.status==='매물');
      h+='<tr><td>'+esc(re.assetNo)+'</td><td><strong>'+esc(re.name)+'</strong></td><td>'+esc(re.type)+'</td>'+
        '<td>'+(re.tenantNo?'<strong>🪑 '+esc(re.tenantName)+'</strong> <span class="re-lease">'+esc(re.leaseType)+'</span>'+(re.leaseState==='연체'?' <span class="re-late">연체</span>':re.leaseState==='분할'?' <span class="re-late plan">분할 상환</span>':'')+'<div class="re-owner-sm">소유자('+esc(re.ownerName)+')</div>':esc(re.ownerName||'국가'))+'</td><td><strong>'+Number(re.price).toLocaleString()+'</strong>'+(re.price!==re.basePrice?' <span class="nw-mark">📰 원래 '+re.basePrice.toLocaleString()+'</span>':'')+'</td>'+
        '<td>'+Number(re.rent).toLocaleString()+(re.rent!==re.baseRent?' <span class="nw-mark">📰 원래 '+re.baseRent.toLocaleString()+'</span>':'')+'</td>'+
        '<td><span style="color:'+(re.status==='매물'?'var(--green)':'var(--gray)')+';font-weight:600;">'+esc(re.status)+'</span></td>'+
        '<td>'+(canBuy&&!hasJob(_myJob,'부동산 중개인')?'<button class="btn btn-sm btn-green" onclick="doBuyRE(\''+re.assetNo+'\')"><i class="fa-solid fa-cart-shopping"></i> 구매</button>':'<span style="font-size:12px;color:var(--gray);">'+(re.status==='매물'?'중개인':re.status==='임대중'?'임대중':'소유됨')+'</span>')+'</td>'+
        '<td>'+(canEdit?'<button class="btn btn-sm btn-outline" onclick="reEditOpen(\''+escJs(re.assetNo)+'\')"><i class="fa-solid fa-pen"></i> 수정</button>':'')+'</td></tr>';
    });
    tb.innerHTML=h;
  }).getRealEstateList(_cc||_adminCC);
}

function doAddRealEstate(){
  var no=$('re-no').value,name=$('re-name').value,type=$('re-type').value,price=$('re-price').value,rent=$('re-rent').value,perk=$('re-perk').value;
  if(!no||!name||!price)return alert('자산번호, 이름, 가격을 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
    if(r.success){$('re-no').value='';$('re-name').value='';$('re-price').value='';$('re-perk').value='';loadRealEstate();if(typeof loadSeatMap==='function')loadSeatMap('sm-box');}
  }).addRealEstate(_cc||_adminCC,no,name,type,price,rent,perk);
}

// ── 매물 수정 창 (선생님 · 부동산 중개인). 자리 배치도(seatmap.js)에서도 엶 ──
var _reList=[], _leaseCap=30;

// ============================================================
// 📋 임대 계약 · 월세 정산 (부동산 중개소 탭) — 정산·연체 처리·분할·설정은 선생님만, 중개인은 보기만
//  서버: getLeaseBoard · settleRent · processOverdueNow · setDebtPlan · setLeaseConfig
// ============================================================
var _lease=null;
function loadLeaseBoard(){
  var b=$('lease-box'); if(!b) return;
  if(!_lease) b.innerHTML='<div class="empty-msg">불러오는 중...</div>';
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success){ b.innerHTML='<div class="empty-msg">불러오지 못했어요: '+esc(r&&r.msg)+'</div>'; return; }
    _lease=r; _leaseCap=r.cfg.capPct; renderLeaseBoard();
  }).withFailureHandler(function(e){ b.innerHTML='<div class="empty-msg">오류: '+esc(e.message)+'</div>'; }).getLeaseBoard(_cc||_adminCC);
}
function leaseRun(fn, args){
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    if(!r||!r.success) return alert((r&&r.msg)||'하지 못했어요.');
    _lease=r; _leaseCap=r.cfg.capPct; renderLeaseBoard();
    if(fn==='settleRent'||fn==='processOverdueNow'){ loadRealEstate(); }
  }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); })[fn].apply(null,args);
}
async function leaseSettle(){
  var c=_lease.cfg;
  if(!await uiConfirm('💸 이번 주 월세 정산을 할까요?\n\n① 연체금이 있는 학생의 카드에 돈이 있으면 먼저 갚아요.\n② 유예 기간('+c.graceDays+'일)이 지난 연체는 보증금에서 빼서 주인에게 주고, 신용점수 -'+c.creditPenalty+'점을 신용위원회 대기에 올려요.\n③ 월세 계약마다 이번 주 월세를 세입자 → 주인으로 옮겨요. 잔액이 모자라면 연체(유예 '+c.graceDays+'일, 그 안에 내면 연체료 '+c.lateFee+' 머니)가 돼요.\n④ 2회 연속 연체이거나 보증금이 바닥나면 계약을 해지해요.\n⑤ 공공임대 자리 주인에게 국고에서 월세의 '+c.pubPct+'%를 줘요. 국고가 모자라면 보류해요.\n\n같은 주에 다시 눌러도 이미 정산한 계약은 건너뛰어요.')) return;
  leaseRun('settleRent',[_cc||_adminCC,_isTeacher===true]);
}
async function leaseOverdue(){
  if(!await uiConfirm('⏰ 연체 처리를 할까요?\n\n유예 기간이 지난 연체 월세를 보증금에서 빼서 주인에게 주고, 신용점수 하락을 신용위원회 대기에 올려요.\n보증금이 바닥난 계약은 해지돼요.')) return;
  leaseRun('processOverdueNow',[_cc||_adminCC,_isTeacher===true]);
}
async function leasePlan(payerNo, name){
  var v=await uiPrompt('📅 '+name+'의 연체금을 몇 주에 나눠 갚을까요?\n(1~20주 · 0을 적으면 분할을 풀고 한 번에 갚기로 되돌려요)\n\n분할로 바꾸면 연체료는 원금에 합쳐지고, 보증금 차감·신용 하락 대상에서 빠져요.\n매주 정산 때와 월급을 받을 때 1회분씩 갚아요.','3');
  if(v===null||v===undefined||String(v).trim()==='') return;
  leaseRun('setDebtPlan',[_cc||_adminCC,payerNo,parseInt(v,10),_isTeacher===true]);
}
function leaseCfgSave(){
  var c={}; ['pubPct','capPct','lateFee','graceDays','creditPenalty'].forEach(function(k){ c[k]=($('lc-'+k)||{}).value; });
  leaseRun('setLeaseConfig',[_cc||_adminCC,c,_isTeacher===true]);
}
function renderLeaseBoard(){
  var b=$('lease-box'), r=_lease; if(!b||!r) return;
  var t=_isTeacher===true, c=r.cfg, w=function(n){ return Number(n||0).toLocaleString()+' 머니'; }, h='';
  if(t) h+='<div class="ls-actions"><button class="btn btn-green" onclick="leaseSettle()">💸 이번 주 월세 정산</button><button class="btn btn-outline" onclick="leaseOverdue()">⏰ 연체 처리</button>'+
    '<button class="btn btn-outline btn-sm" onclick="loadLeaseBoard()"><i class="fa-solid fa-rotate-right"></i></button><span class="ls-tr">🏛️ 국고 '+(r.treasury==null?'-':w(r.treasury))+'</span></div>';
  else h+='<div class="info-box">👀 월세 정산과 연체 처리는 선생님만 할 수 있어요. 여기서 계약과 연체 현황을 볼 수 있어요.</div>';
  var holds=r.publics.filter(function(p){ return p.held>0; });
  if(holds.length) h+='<div class="ls-alert">🏛️ <b>국고가 모자라 공공임대 월세 지급을 보류했어요.</b><br>'+holds.map(function(p){ return esc(p.assetNo+' '+p.name)+' · '+esc(p.owner)+' · '+w(p.held); }).join('<br>')+'<br>국고를 채운 뒤 <b>이번 주 월세 정산</b>을 다시 누르면 보류분까지 함께 지급돼요.</div>';
  if(r.lastSettle){
    var L=(r.lastSettle.alerts||[]).concat(r.lastSettle.log||[]);
    h+='<details class="ls-last"'+(r.log?' open':'')+'><summary>📋 마지막 정산 '+esc(r.lastSettle.at)+' · '+L.length+'줄</summary><div>'+(L.length?L.map(function(x){ return '<div>'+esc(x)+'</div>'; }).join(''):'처리할 것이 없었어요.')+'</div></details>';
  }
  // 계약
  h+='<div class="ls-sec">📄 임대 계약 <span class="pill">'+r.contracts.length+'건</span></div>';
  if(!r.contracts.length) h+='<div class="empty-msg">아직 임대 계약이 없어요. 매물 목록 → ✏️ 수정에서 세입자를 정하면 계약이 생겨요.</div>';
  else h+='<div class="stw"><table class="stb"><thead><tr><th>자리</th><th>주인</th><th>세입자</th><th>방식</th><th>월세/주</th><th>보증금</th><th>이번 주</th><th>상태</th></tr></thead><tbody>'+
    r.contracts.map(function(x){
      var st=x.state==='연체'?'<span class="re-late">⏰ 연체 · 유예 '+x.graceLeft+'일 남음</span>':x.state==='분할'?'<span class="re-late plan">📅 분할 상환</span>':'<span class="ls-ok">정상</span>';
      return '<tr><td><b>'+esc(x.assetNo)+'</b> '+esc(x.name)+'</td><td>'+esc(x.owner)+'</td><td>'+esc(x.tenant)+'</td><td>'+esc(x.type)+'</td>'+
        '<td>'+(x.type==='월세'?w(x.rent):'-')+'</td><td>'+w(x.deposit)+'</td><td>'+(x.type!=='월세'?'-':!x.paidWeek?'⏳ 정산 전':x.state==='연체'?'⏰ 못 냄':'✅ 냄')+'</td>'+
        '<td>'+st+(x.lateCount?' <span class="ls-cnt">연속 연체 '+x.lateCount+'회</span>':'')+'</td></tr>';
    }).join('')+'</tbody></table></div>';
  // 연체금
  h+='<div class="ls-sec">⏰ 연체금 · 갚을 돈 <span class="pill">'+r.debts.length+'건</span></div>';
  if(!r.debts.length) h+='<div class="empty-msg">연체금이 없어요. 👍</div>';
  else {
    var seen={};
    h+='<div class="stw"><table class="stb"><thead><tr><th>낼 사람</th><th>받을 사람</th><th>자리</th><th>남은 금액</th><th>시작</th><th>갚는 방법</th>'+(t?'<th>분할 상환</th>':'')+'</tr></thead><tbody>'+
      r.debts.map(function(d){
        var how=d.kind==='보증금 반환'?'주인이 돌려줄 보증금':d.perWeek>0?'매주 '+w(d.perWeek)+(d.paidThisWeek?' (이번 주 냄)':''):'한 번에 (유예 '+Math.max(0,c.graceDays-d.days)+'일 남음'+(d.penalized?' · 신용 반영됨':'')+')';
        var btn=t&&!seen[d.payerNo]?'<button class="btn btn-sm btn-outline" onclick="leasePlan(\''+esc(d.payerNo)+'\',\''+escJs(d.payer)+'\')">📅 분할 상환</button>':'';
        seen[d.payerNo]=1;
        return '<tr><td><b>'+esc(d.payer)+'</b></td><td>'+esc(d.payee)+'</td><td>'+esc(d.asset)+'</td><td><b>'+w(d.amount+d.fee)+'</b>'+(d.fee?' <span class="ls-cnt">연체료 '+d.fee+' 포함</span>':'')+'</td>'+
          '<td>'+esc(d.created)+'</td><td>'+how+'</td>'+(t?'<td>'+btn+'</td>':'')+'</tr>';
      }).join('')+'</tbody></table></div>';
    h+='<div class="ls-note">💡 연체 중인 학생이 월급·지급을 받으면 <b>연체금부터 먼저</b> 자동으로 갚아요. (스마트 월급 명세서의 🏠 연체 월세 상환 칸에서 금액을 확인하고 고칠 수 있어요)</div>';
  }
  // 공공임대
  h+='<div class="ls-sec">🏛️ 공공임대 자리 <span class="pill">'+r.publics.filter(function(p){ return p.on; }).length+'곳</span></div>';
  if(!r.publics.length) h+='<div class="empty-msg">공공임대에 등록된 자리가 없어요. 주인이 자리 배치도에서 자기 자리를 눌러 등록할 수 있어요.</div>';
  else h+='<div class="stw"><table class="stb"><thead><tr><th>자리</th><th>주인</th><th>매주 국고 지급</th><th>보류액</th><th>이번 주</th></tr></thead><tbody>'+
    r.publics.map(function(p){ return '<tr><td><b>'+esc(p.assetNo)+'</b> '+esc(p.name)+(p.on?'':' <span class="ls-cnt">해제됨</span>')+'</td><td>'+esc(p.owner)+'</td><td>'+(p.on?w(p.pay):'-')+'</td><td>'+(p.held?'<b class="ls-held">'+w(p.held)+'</b>':'-')+'</td><td>'+(p.paidWeek?'✅ 정산함':'⏳ 아직')+'</td></tr>'; }).join('')+'</tbody></table></div>';
  // 설정
  var inp=function(k,lb,unit,ro){ return '<label class="lcf">'+lb+'<span><input id="lc-'+k+'" type="number" value="'+c[k]+'"'+(ro?' disabled':'')+'> '+unit+'</span></label>'; };
  h+='<div class="ls-sec">⚙️ 임대 설정 '+(t?'':'<span class="ls-cnt">선생님만 바꿀 수 있어요</span>')+'</div><div class="lcf-grid">'+
    inp('pubPct','🏛️ 공공임대 국고 지급 (시장 월세의)','%',!t)+inp('capPct','🛡️ 월세 상한 (세입자 주급의)','%',!t)+
    inp('lateFee','💸 연체료 (유예 기간 안에 낼 때)','머니',!t)+inp('graceDays','⏳ 유예 기간','일',!t)+inp('creditPenalty','📉 연체 신용 하락','점',!t)+'</div>'+
    (t?'<button class="btn btn-green btn-sm" onclick="leaseCfgSave()"><i class="fa-solid fa-floppy-disk"></i> 설정 저장</button>':'');
  b.innerHTML=h;
}
function reCanEdit(){ return _isTeacher || hasJob(_myJob,'부동산 중개인'); }
function reEditOpen(assetNo){
  var cc=_cc||_adminCC;
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    google.script.run.withSuccessHandler(function(s){
      hideLoading();
      if(!r.success) return alert(r.msg);
      _reList=r.list;
      var re=r.list.find(function(x){ return String(x.assetNo)===String(assetNo); });
      if(!re) return alert('매물을 찾을 수 없어요.');
      reEditShow(re, (s&&s.success)?s.list:[]);
    }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); }).getStudentList(cc);
  }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); }).getRealEstateList(cc);
}
function reEditShow(re, stus){
  var stuOpts=function(sel, none){ return '<option value="">'+none+'</option>'+stus.map(function(s){ var v=String(s.studentNo); return '<option value="'+esc(v)+'"'+(v===String(sel||'')?' selected':'')+'>'+esc(v)+'번 '+esc(s.name||'')+'</option>'; }).join(''); };
  var types=['사물함','자리','기타']; if(types.indexOf(re.type)===-1) types.push(re.type);
  var owner=re.status==='매물'?'':re.ownerNo;
  var h='<div class="sm-pop-card re-ed"><button class="sm-pop-x" onclick="reEditClose()">✕</button>'+
    '<div class="sm-pop-head"><span class="sm-pop-no">'+esc(re.assetNo)+'</span><h3>✏️ 매물 수정</h3></div>'+
    '<div class="re-ed-grid">'+
    '<label>자산 이름<input id="ree-name" maxlength="40" value="'+esc(re.name)+'"></label>'+
    '<label>종류<select id="ree-type">'+types.map(function(t){ return '<option'+(t===re.type?' selected':'')+'>'+esc(t)+'</option>'; }).join('')+'</select></label>'+
    '<label>매매 가격 (머니)<input id="ree-price" type="number" min="0" value="'+re.basePrice+'"></label>'+
    '<label>임대료/주 (머니)<input id="ree-rent" type="number" min="0" value="'+re.baseRent+'"></label>'+
    '</div>'+
    (re.price!==re.basePrice||re.rent!==re.baseRent?'<div class="re-ed-note">📰 뉴스 때문에 지금은 '+Number(re.price).toLocaleString()+' / '+Number(re.rent).toLocaleString()+' 머니로 보여요. 여기에는 원래 가격을 적어요.</div>':'')+
    '<div class="re-ed-sec">👑 소유자</div>'+
    '<select id="ree-owner" onchange="reEditSync()">'+stuOpts(owner,'없음 (매물로 내놓기)')+'</select>'+
    '<div id="ree-lease-box"><div class="re-ed-sec">🪑 세입자 (월세·전세로 앉은 학생)</div>'+
    '<div class="re-ed-grid">'+
    '<label>방식<select id="ree-lease" onchange="reEditSync()"><option value="">세입자 없음</option><option'+(re.leaseType==='월세'?' selected':'')+'>월세</option><option'+(re.leaseType==='전세'?' selected':'')+'>전세</option></select></label>'+
    '<label>세입자<select id="ree-tenant">'+stuOpts(re.tenantNo,'-- 학생 선택 --')+'</select></label>'+
    '<label id="ree-amt-box"><span id="ree-amt-lb">보증금 (머니)</span><input id="ree-amt" type="number" min="0" value="'+(re.leaseAmt||0)+'"></label>'+
    '</div></div>'+
    '<div class="re-ed-note">💸 새 계약이면 <b>보증금(전세금)</b>이 세입자 카드에서 주인 카드로 옮겨 가고, 계약이 끝나면 남은 보증금이 세입자에게 돌아가요.<br>📅 월세는 선생님이 매주 <b>이번 주 월세 정산</b>을 누를 때 걷혀요. 못 내면 연체 → 유예 기간이 지나면 보증금에서 빠져요.<br>🛡️ 주간 월세가 세입자 주급의 '+(_leaseCap||30)+'%를 넘으면 계약할 수 없어요.<br>이름·가격만 고치면 돈은 그대로예요. 매물 구매 금액은 이 창에서 주고받지 않아요.</div>'+
    '<div class="sm-pop-btns"><button class="btn btn-outline" onclick="reEditClose()">취소</button><button class="btn btn-green" onclick="reEditSave(\''+escJs(re.assetNo)+'\')"><i class="fa-solid fa-floppy-disk"></i> 저장</button></div></div>';
  var pop=$('re-ed-pop');
  if(!pop){ pop=document.createElement('div'); pop.id='re-ed-pop'; pop.className='sm-pop'; document.body.appendChild(pop);
    pop.addEventListener('click',function(e){ if(e.target===pop) reEditClose(); }); }
  pop.innerHTML=h; pop.classList.add('show'); reEditSync();
  _reEditing=re;
}
var _reEditing=null;
function reEditSync(){
  var hasOwner=!!$('ree-owner').value, lease=$('ree-lease').value;
  $('ree-lease-box').style.display=hasOwner?'':'none';
  $('ree-tenant').disabled=!lease;
  $('ree-amt-box').style.display=lease?'':'none';
  if($('ree-amt-lb')) $('ree-amt-lb').textContent=lease==='전세'?'전세금 (머니)':'보증금 (머니, 연체 때 여기서 빠져요)';
}
function reEditClose(){ var p=$('re-ed-pop'); if(p) p.classList.remove('show'); }
async function reEditSave(assetNo){
  var lease=$('ree-lease').value, owner=$('ree-owner').value;
  var d={ name:$('ree-name').value, type:$('ree-type').value, price:$('ree-price').value, rent:$('ree-rent').value,
          ownerNo:owner, leaseType:owner?lease:'', tenantNo:(owner&&lease)?$('ree-tenant').value:'', leaseAmt:$('ree-amt').value };
  if(d.leaseType&&!d.tenantNo) return alert('세입자를 골라 주세요.');
  // 돈이 움직이는 경우 미리 알려 주기 (서버와 같은 규칙)
  var o=_reEditing||{}, oT=o.status==='임대중'?String(o.tenantNo||''):'', oOwner=o.status==='매물'?'':String(o.ownerNo||'');
  var amt=Math.round(Number(d.leaseAmt)||0);
  var same=oT && oT===d.tenantNo && oOwner===d.ownerNo && o.leaseType===d.leaseType;
  var moves=[], dep=function(t){ return t==='전세'?'전세금':'보증금'; };
  if(!same){
    if(oT && o.leaseAmt>0) moves.push(dep(o.leaseType)+' '+Number(o.leaseAmt).toLocaleString()+' 머니: 주인 → '+oT+'번 세입자에게 돌려줘요');
    if(d.tenantNo && amt>0) moves.push(dep(d.leaseType)+' '+amt.toLocaleString()+' 머니: '+d.tenantNo+'번 세입자 → 주인');
  }
  if(moves.length && !await uiConfirm('💸 저장하면 돈이 움직여요\n\n'+moves.join('\n')+'\n\n저장할까요?')) return;
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    if(!r.success) return alert(r.msg);
    showToast('✅ '+r.msg); reEditClose(); loadRealEstate();
    if(typeof loadSeatMap==='function' && $('sm-box')) loadSeatMap();
  }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); })
  .editRealEstate(_cc||_adminCC, assetNo, d, _isTeacher===true, _sno||'');
}

async function doBuyRE(assetNo){
  if(!await uiConfirm('이 부동산을 구매하겠습니까?'))return;
  google.script.run.withSuccessHandler(function(r){
    if(r.success){showToast('✅ '+r.msg);$('s-card').textContent=Number(r.newCard).toLocaleString()+' 머니';loadRealEstate();}
    else alert(r.msg);
  }).buyRealEstate(_cc||_adminCC,buyerSno(),assetNo);
}

// ============================================================
// 신용등급관리위원장
// ============================================================
var _creditPendingMap = {};

function loadCreditMgrList(){
  var grid = $('credit-mgr-grid');
  if(grid) grid.innerHTML='<div style="text-align:center;padding:40px;color:#aaa;grid-column:1/-1;">⏳ 불러오는 중...</div>';
  var targetCC = _cc || _adminCC;

  google.script.run
    .withSuccessHandler(function(mapResult){
      if(mapResult.success) _creditPendingMap = mapResult.map || {};
      // 승인된 점수가 바로 보이게 늘 서버에서 새 명단을 받음
      google.script.run
        .withSuccessHandler(function(r){
          if(r.success){ _stuList = r.list; renderCreditMgrGrid(r.list); }
        })
        .getStudentList(targetCC);
    })
    .getCreditPendingMap(targetCC);
}

function doCreditMgrAdj(sno){
  var delta=$('cmgr-delta-'+sno).value;
  if(!delta)return showToast('변화량을 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);if(r.success)loadCreditMgrList();
  }).adjustCredit(_cc,sno,delta,'신용위원장조정');
}

// ── 신용위원회 패널 렌더링 ──
function renderCreditMgrGrid(list){
  var grid = $('credit-mgr-grid');
  if(!grid||!list||!list.length){
    if(grid) grid.innerHTML='<div style="text-align:center;padding:40px;color:#CBD5E1;grid-column:1/-1;">학생 데이터가 없습니다.</div>';
    return;
  }
  var pendingCount = Object.keys(_creditPendingMap).length;
  var badge = $('credit-pending-count');
  if(badge){
    if(pendingCount>0){ badge.style.display='inline-block'; badge.textContent='대기 '+pendingCount+'건'; }
    else { badge.style.display='none'; }
  }
  // 신용점수 내림차순 정렬
  var sorted = list.slice().sort(function(a,b){ return (b.credit||0)-(a.credit||0); });
  var h = '';
  sorted.forEach(function(s){
    var sno     = String(s.studentNo);
    var g       = creditGrade(s.credit||0);
    var pending = _creditPendingMap[sno];
    var hasPending    = !!pending;
    var pendingDelta  = hasPending ? pending.delta  : 0;
    var pendingStatus = hasPending ? pending.status : '';

    // 등급마다 다른 색: 1 진초록 → 5 파랑 → 6 노랑 → 10 진빨강 (theme.css .cmgr-g1~10)
    var band = Math.min(10, Math.max(1, Number(g.grade)||10));
    var score = Math.max(0, Math.min(100, Number(s.credit)||0));
    var up = _creditGradeSettings.filter(function(x){ return Number(x.grade)===Number(g.grade)-1; })[0];

    var rejected = pendingStatus==='반려';
    h += '<div class="cmgr-card'+(hasPending?(rejected?' cmgr-rej':' cmgr-wait '+(pendingDelta<0?'minus':'plus')):'')+'" style="background:white;border:1.5px solid #E2E8F0;border-radius:18px;padding:20px;box-shadow:0 3px 12px rgba(0,0,0,0.05);position:relative;font-family:Pretendard,sans-serif;">';

    // 대기/반려 표시 — 오른쪽 위 동그라미, 위아래로 통통 (theme.css .cmgr-pend)
    if(hasPending){
      var full = (pendingDelta>0?'+':'')+pendingDelta+'점 '+(rejected?'반려됨 — 다시 보고해야 해요':'대통령 보고 대기중');
      h += '<div class="cmgr-pend '+(rejected?'rej':pendingDelta<0?'minus':'plus')+'" data-key="'+esc(sno+'|'+pendingDelta+'|'+pendingStatus)+'" title="'+esc(full)+'">'+
           '<b>'+(pendingDelta>0?'+':'')+pendingDelta+'</b><small>'+(rejected?'반려':'대기')+'</small></div>';
    }

    // 학생 정보
    h += '<div style="text-align:center;margin-bottom:12px;">';
    h += '  <div style="font-family:Jua,sans-serif;font-size:20px;color:#1E293B;margin-bottom:2px;">'+esc(s.name||'')+'</div>';
    h += '  <div style="font-size:12px;color:#94A3B8;">'+sno+'번 &nbsp;·&nbsp; '+esc(s.job||'국민')+'</div>';
    h += '</div>';

    // 신용등급 · 점수 크게 표시 (등급 띠 + 큰 점수 + 0~100 막대 + 다음 등급까지)
    h += '<div class="cmgr-score cmgr-g'+band+'">';
    h += '  <div class="cmgr-grade"><span class="bob">'+g.emoji+'</span> '+g.grade+'등급</div>';
    h += '  <div class="cmgr-pt"><b>'+score+'</b><span>점</span></div>';
    h += '  <div class="cmgr-bar" role="img" aria-label="신용점수 '+score+'점"><i style="width:'+score+'%"></i></div>';
    h += '  <div class="cmgr-next">'+(up ? (up.grade+'등급까지 <b>'+Math.max(0, up.minScore-score)+'점</b>') : '🎉 가장 높은 등급')+'</div>';
    h += '</div>';

    // 빠른 버튼 4개
    h += '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:10px;">';
    [{v:-5,lbl:'-5'},{v:-1,lbl:'-1'},{v:1,lbl:'+1'},{v:5,lbl:'+5'}].forEach(function(btn){
      var isPlus = btn.v > 0;
      var bg  = isPlus?'#ECFDF5':'#FFF5F5';
      var col = isPlus?'#059669':'#EF4444';
      var bdr = isPlus?'#A7F3D0':'#FECACA';
      h += '<button onclick="adjustCreditInput(\'cmgr-delta-'+sno+'\','+btn.v+')"';
      h += ' style="background:'+bg+';color:'+col+';border:1.5px solid '+bdr+';padding:9px 0;border-radius:9px;font-size:14px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">'+btn.lbl+'</button>';
    });
    h += '</div>';

    // 직접 입력
    h += '<input type="number" id="cmgr-delta-'+sno+'" placeholder="직접 입력 (예: +3, -2)"';
    h += ' style="width:100%;padding:10px 12px;border:1.5px solid #E2E8F0;border-radius:10px;font-size:14px;text-align:center;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;margin-bottom:10px;">';

    // 저장 버튼
    h += '<button onclick="saveCreditMgr(\''+sno+'\',\''+escJs(s.name||'')+'\')"';
    h += ' style="width:100%;background:#7C3AED;color:white;border:none;padding:11px;border-radius:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">';
    h += '<i class="fa-solid fa-floppy-disk"></i> 저장';
    h += '</button>';

    h += '</div>';
  });
  grid.innerHTML = h;
  // 새로 생기거나 바뀐 대기 동그라미만 '톡' 튀어나오게
  var seen = {};
  grid.querySelectorAll('.cmgr-pend').forEach(function(el){
    var k = el.getAttribute('data-key'); seen[k] = 1;
    if(_cmgrPendSeen[k] || !window.anime || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    anime({ targets: el, scale: [0.2, 1], rotate: [-20, 0], duration: 700, easing: 'easeOutElastic(1, .5)', complete: function(){ el.style.transform=''; } });
  });
  _cmgrPendSeen = seen;
}
var _cmgrPendSeen = {};

function adjustCreditInput(inputId, delta){
  var el=$(inputId); if(!el) return;
  var cur=parseInt(el.value)||0; el.value=cur+delta;
}

function saveCreditMgr(sno, name){
  var el=$('cmgr-delta-'+sno); if(!el) return;
  var delta=parseInt(el.value)||0;
  if(delta===0) return showToast('⚠️ 변화량을 입력해 주세요.');
  var targetCC=_cc||_adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      if(r.success){
        showToast('✅ '+(name||sno+' 번')+' '+(delta>0?'+':'')+delta+'점 저장 — 대기중');
        _creditPendingMap[String(sno)] = { delta: delta, status: '대기' };
        el.value='';
        renderCreditMgrGrid(_stuList);
      } else { showToast('⚠️ '+r.msg); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .savePendingCredit(targetCC, sno, name, delta);
}

async function submitCreditReportUI(){
  var pendingCount=Object.keys(_creditPendingMap).length;
  if(pendingCount===0) return showToast('⚠️ 보고할 내역이 없습니다.');
  if(!await uiConfirm('대통령 정기 보고를 제출하시겠습니까?\n\n대기중인 '+pendingCount+'건이 마스터 관리로 전달됩니다.')) return;
  var targetCC=_cc||_adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      if(r.success){
        showToast('✅ '+r.msg);
        _creditPendingMap={};
        renderCreditMgrGrid(_stuList);
      } else { showToast('⚠️ '+r.msg); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .submitCreditReport(targetCC);
}

// ── 마스터 신용 어드민 탭 ──
function creditAdminTab(mode, el){
  // 모든 탭 버튼 비활성화
  ['cad-tab1','cad-tab2','cad-tab3','cad-tab4'].forEach(function(id){
    var t=$(id);
    if(t){ t.style.background='transparent'; t.style.color='#64748B'; t.style.boxShadow='none'; }
  });

  // ★ 모든 패널 ID를 명시적으로 숨김 (querySelectorAll 방식 안 씀)
  ['cad-panel-report','cad-panel-manual','cad-panel-grade','cad-panel-coupon'].forEach(function(id){
    var p=$(id); if(p) p.style.display='none';
  });

  // 선택한 탭 버튼 활성화
  if(el){
    el.style.background='white';
    el.style.color='#7C3AED';
    el.style.boxShadow='0 2px 8px rgba(0,0,0,0.08)';
  }

  // 선택한 패널만 표시
  var panel=$('cad-panel-'+mode);
  if(panel) panel.style.display='block';

  if(mode==='report') loadCreditReportList();
  if(mode==='manual') renderCreditTable();
  if(mode==='grade')  loadCreditGradeSettings();
  if(mode==='coupon') loadCouponAdmin();
}

// ============================================================
// 🎟️ 신용 구제 쿠폰 — 선생님 설정 · 사용 중인 학생 (신용등급관리위원장은 목록만)
//  서버: getCouponUsers · setCouponConfig
// ============================================================
function renderCouponUsers(r, boxId){
  var box=$(boxId); if(!box) return;
  if(!r||!r.success){ box.innerHTML='<div class="empty-msg">'+esc((r&&r.msg)||'불러오지 못했어요.')+'</div>'; return; }
  var h='';
  if(!r.active.length) h+='<div class="empty-msg">지금 쿠폰을 쓰고 있는 학생이 없어요.</div>';
  else h+='<div class="stw"><table class="stb"><thead><tr><th>학생</th><th>산 때</th><th>만료</th><th>남은 기간</th><th>배율</th><th>점수 (산 때 → 지금)</th></tr></thead><tbody>'+
    r.active.map(function(x){ return '<tr><td><b>'+esc(x.no)+'번 '+esc(x.name)+'</b></td><td>'+esc(x.boughtAt)+'</td><td><b>'+esc(x.expiresAt)+'</b></td><td><span class="cp-left">'+x.daysLeft+'일 남음</span></td><td>'+x.mult+'배</td><td>'+x.creditAtBuy+' → '+(x.creditNow==null?'-':x.creditNow)+'점</td></tr>'; }).join('')+'</tbody></table></div>';
  if(r.past&&r.past.length) h+='<details class="ls-last" style="margin-top:10px;"><summary>지난 쿠폰 '+r.past.length+'개</summary><div>'+r.past.map(function(x){ return '<div>'+esc(x.no)+'번 '+esc(x.name)+' · '+esc(x.boughtAt)+' ~ '+esc(x.expiresAt)+' · '+x.creditAtBuy+' → '+(x.creditNow==null?'-':x.creditNow)+'점</div>'; }).join('')+'</div></details>';
  box.innerHTML=h;
}
function loadCouponAdmin(){
  var cc=_adminCC||_cc; if(!cc) return;
  google.script.run.withSuccessHandler(function(r){
    renderCouponUsers(r,'cp-admin-list');
    var b=$('cp-admin-cfg'); if(!b||!r||!r.success) return;
    var c=r.cfg, inp=function(k,lb,unit,step){ return '<label class="lcf">'+lb+'<span><input id="cp-'+k+'" type="number" step="'+(step||1)+'" value="'+c[k]+'"> '+unit+'</span></label>'; };
    b.innerHTML='<div class="lcf-grid">'+
      '<label class="lcf">🛒 매점에서 판매<span><input id="cp-on" type="checkbox" style="width:22px;height:22px;"'+(c.on?' checked':'')+'> 팔기</span></label>'+
      inp('price','💰 가격','머니')+inp('threshold','📉 구매 가능 기준 (이 점수 미만)','점')+inp('mult','✖️ 배율','배',0.5)+inp('days','⏳ 효과 기간','일')+'</div>'+
      '<button class="btn btn-green btn-sm" onclick="saveCouponConfig()"><i class="fa-solid fa-floppy-disk"></i> 설정 저장</button>'+
      '<span style="font-size:13px;color:var(--gray);margin-left:8px;">이미 산 쿠폰은 산 때의 배율·기간 그대로예요.</span>';
  }).withFailureHandler(function(e){ $('cp-admin-list').innerHTML='<div class="empty-msg">오류: '+esc(e.message)+'</div>'; }).getCouponUsers(cc, _isTeacher===true, _sno||'');
}
function saveCouponConfig(){
  var c={ on:$('cp-on').checked, price:$('cp-price').value, threshold:$('cp-threshold').value, mult:$('cp-mult').value, days:$('cp-days').value };
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success) return alert((r&&r.msg)||'저장하지 못했어요.');
    showToast('✅ '+r.msg); loadCouponAdmin();
  }).withFailureHandler(function(e){ alert('오류: '+e.message); }).setCouponConfig(_adminCC||_cc, c, _isTeacher===true);
}
function loadCouponMgr(){
  var cc=_cc||_adminCC; if(!cc||!$('cm-coupon-list')) return;
  google.script.run.withSuccessHandler(function(r){ renderCouponUsers(r,'cm-coupon-list'); }).getCouponUsers(cc, _isTeacher===true, _sno||'');
}

function loadCreditReportList(){
  var container=$('credit-report-container'); if(!container) return;
  container.innerHTML='<div style="text-align:center;padding:40px;color:#aaa;font-family:Pretendard,sans-serif;">⏳ 불러오는 중...</div>';
  var targetCC=_adminCC||_cc;
  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success){ container.innerHTML='<div class="empty-msg">오류: '+r.msg+'</div>'; return; }
      var badge=$('cad-pending-badge'); if(badge) badge.textContent=r.list.length;
      renderCreditReportList(r.list);
    })
    .getPendingCredits(targetCC,'보고');
}

function renderCreditReportList(list){
  var container=$('credit-report-container'); if(!container) return;
  if(!list||!list.length){
    container.innerHTML='<div class="empty-msg" style="padding:40px;">보고된 신용 조정 내역이 없습니다.</div>';
    return;
  }
  var h='';
  list.forEach(function(item){
    var isPlus    = item.delta>0;
    var deltaColor= isPlus?'#10B981':'#EF4444';
    var deltaText = (isPlus?'+':'')+item.delta+'점';
    var g         = creditGrade(item.currentCredit||0);
    var afterCredit= Math.max(0,Math.min(100,(item.currentCredit||0)+item.delta));
    var afterG    = creditGrade(afterCredit);

    h += '<div style="background:white;border:1.5px solid #E2E8F0;border-radius:14px;margin-bottom:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.05);font-family:Pretendard,sans-serif;">';
    h += '<div style="background:linear-gradient(90deg,#7C3AED,#9333EA);height:4px;"></div>';
    h += '<div style="padding:18px 22px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">';
    h += '  <div>';
    h += '    <div style="font-family:Jua,sans-serif;font-size:19px;color:#1E293B;margin-bottom:6px;">';
    h += esc(item.name)+'&nbsp;<span style="font-size:14px;color:#94A3B8;">'+item.studentNo+'번</span></div>';
    h += '    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">';
    h += '      <span style="background:#F1F5F9;color:#475569;font-size:13px;font-weight:600;padding:4px 12px;border-radius:20px;">현재 '+g.label+' ('+item.currentCredit+'점)</span>';
    h += '      <i class="fa-solid fa-arrow-right" style="color:#94A3B8;"></i>';
    h += '      <span style="background:'+(isPlus?'#ECFDF5':'#FFF5F5')+';color:'+deltaColor+';font-size:13px;font-weight:700;padding:4px 12px;border-radius:20px;">'+deltaText+' 후 '+afterG.label+' ('+afterCredit+'점)</span>';
    h += '    </div>';
    h += '    <div style="font-size:12px;color:#94A3B8;margin-top:5px;">보고일: '+esc(item.date||'')+'</div>';
    h += '  </div>';
    h += '  <div style="display:flex;gap:8px;">';
    h += '    <button onclick="approveCreditItem('+item.rowNo+')" style="background:#10B981;color:white;border:none;padding:10px 20px;font-size:14px;font-weight:700;border-radius:10px;cursor:pointer;font-family:Pretendard,sans-serif;">✅ 승인</button>';
    h += '    <button onclick="rejectCreditItem('+item.rowNo+')" style="background:#EF4444;color:white;border:none;padding:10px 20px;font-size:14px;font-weight:700;border-radius:10px;cursor:pointer;font-family:Pretendard,sans-serif;">❌ 반려</button>';
    h += '  </div>';
    h += '</div></div>';
  });
  container.innerHTML=h;
}

async function approveCreditItem(rowNo){
  if(!await uiConfirm('이 신용점수 조정을 승인하시겠습니까?')) return;
  var targetCC=_adminCC||_cc;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){ hideLoading(); showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg); if(r.success){ loadCreditReportList(); refreshMasterPendingBadges(); } })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .approvePendingCredit(targetCC, rowNo);
}

async function rejectCreditItem(rowNo){
  if(!await uiConfirm('이 신용점수 조정을 반려하시겠습니까?\n반려 시 신용위원장 패널에 다시 표시됩니다.')) return;
  var targetCC=_adminCC||_cc;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){ hideLoading(); showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg); if(r.success){ loadCreditReportList(); refreshMasterPendingBadges(); } })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .rejectPendingCredit(targetCC, rowNo);
}

async function approveAllCreditReport(){
  if(!await uiConfirm('보고된 모든 신용점수 조정을 일괄 승인하시겠습니까?')) return;
  var targetCC=_adminCC||_cc;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success||!r.list||!r.list.length){ hideLoading(); showToast('⚠️ 승인할 항목이 없습니다.'); return; }
      var rowNos=r.list.map(function(item){ return item.rowNo; });
      approveAllSeq(targetCC, rowNos, 0, function(){
        hideLoading(); showToast('✅ 전체 승인 완료!'); loadCreditReportList(); refreshMasterPendingBadges();
      });
    })
    .getPendingCredits(targetCC,'보고');
}

function approveAllSeq(cc, rowNos, idx, done){
  if(idx>=rowNos.length){ done(); return; }
  google.script.run
    .withSuccessHandler(function(){ approveAllSeq(cc,rowNos,idx+1,done); })
    .approvePendingCredit(cc, rowNos[idx]);
}

// ── 앱 전체 설정 로드 (로그인 시 1회) ──
function loadAppSettings(classCode){
  if(!classCode) return;
  google.script.run
    .withSuccessHandler(function(r){
      if(r.success && r.settings && r.settings.length) _creditGradeSettings=r.settings;
    })
    .getCreditGradeSettings(classCode);
}

// ── 등급 급간 설정 불러오기 (설정 탭 진입 시) ──
function loadCreditGradeSettings(){
  var targetCC=_adminCC||_cc; if(!targetCC) return;
  google.script.run
    .withSuccessHandler(function(r){
      if(r.success && r.settings && r.settings.length) _creditGradeSettings=r.settings;
      renderGradeSettingsUI();
    })
    .getCreditGradeSettings(targetCC);
}

// ── 등급 급간 UI 렌더링 ──
var _gradeCardStyles=[
  {bg:'linear-gradient(135deg,#FFFBEB,#FEF3C7)',border:'#FDE68A',accent:'#D97706'}, // 1
  {bg:'linear-gradient(135deg,#F5F3FF,#EDE9FE)',border:'#C4B5FD',accent:'#7C3AED'}, // 2
  {bg:'linear-gradient(135deg,#EFF6FF,#DBEAFE)',border:'#93C5FD',accent:'#2563EB'}, // 3
  {bg:'linear-gradient(135deg,#ECFDF5,#D1FAE5)',border:'#6EE7B7',accent:'#059669'}, // 4
  {bg:'linear-gradient(135deg,#F0FDF4,#DCFCE7)',border:'#86EFAC',accent:'#16A34A'}, // 5
  {bg:'linear-gradient(135deg,#FEFCE8,#FEF9C3)',border:'#FDE047',accent:'#CA8A04'}, // 6
  {bg:'linear-gradient(135deg,#FFF7ED,#FFEDD5)',border:'#FDBA74',accent:'#EA580C'}, // 7
  {bg:'linear-gradient(135deg,#FEF2F2,#FEE2E2)',border:'#FCA5A5',accent:'#DC2626'}, // 8
  {bg:'linear-gradient(135deg,#FDF4FF,#FAE8FF)',border:'#D8B4FE',accent:'#9333EA'}, // 9
  {bg:'linear-gradient(135deg,#F8FAFC,#F1F5F9)',border:'#CBD5E1',accent:'#475569'}  // 10
];

function renderGradeSettingsUI(){
  var container=$('grade-settings-grid'); if(!container) return;
  var sorted=_creditGradeSettings.slice().sort(function(a,b){ return a.grade-b.grade; });
  var h='';
  sorted.forEach(function(g,idx){
    var c=_gradeCardStyles[idx]||_gradeCardStyles[_gradeCardStyles.length-1];
    var isLast=(g.grade===10);
    h+='<div style="background:'+c.bg+';border:2px solid '+c.border+';border-radius:16px;padding:16px;text-align:center;transition:transform 0.2s;" onmouseover="this.style.transform=\'translateY(-3px)\'" onmouseout="this.style.transform=\'none\'">';
    // 이모티콘 미리보기
    h+='<div id="gp-emoji-'+g.grade+'" style="font-size:36px;margin-bottom:6px;line-height:1.2;">'+g.emoji+'</div>';
    // 등급명
    h+='<div style="font-family:Jua,sans-serif;font-size:16px;color:'+c.accent+';margin-bottom:12px;font-weight:900;">'+g.grade+'등급</div>';
    // 이모티콘 입력
    h+='<div style="margin-bottom:10px;">';
    h+='  <div style="font-size:10px;font-weight:700;color:'+c.accent+';margin-bottom:4px;letter-spacing:0.3px;">이모티콘</div>';
    h+='  <input type="text" id="gc-emoji-'+g.grade+'" value="'+g.emoji+'" maxlength="4"';
    h+='    oninput="updateEmojiPreview('+g.grade+',this.value)"';
    h+='    style="width:100%;padding:8px 6px;border:1.5px solid '+c.border+';border-radius:9px;font-size:22px;text-align:center;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;background:rgba(255,255,255,0.85);">';
    h+='</div>';
    // 최소 점수
    h+='<div>';
    h+='  <div style="font-size:10px;font-weight:700;color:'+c.accent+';margin-bottom:4px;letter-spacing:0.3px;">최소 점수</div>';
    h+='  <div style="display:flex;align-items:center;gap:4px;justify-content:center;">';
    if(isLast){
      h+='    <input type="number" value="0" disabled style="width:55px;padding:7px 4px;border:1.5px solid '+c.border+';border-radius:9px;font-size:15px;font-weight:700;text-align:center;font-family:Pretendard,sans-serif;background:#F1F5F9;color:#94A3B8;">';
    } else {
      h+='    <input type="number" id="gc-score-'+g.grade+'" value="'+g.minScore+'" min="0" max="100"';
      h+='      style="width:55px;padding:7px 4px;border:1.5px solid '+c.border+';border-radius:9px;font-size:15px;font-weight:700;text-align:center;font-family:Pretendard,sans-serif;outline:none;background:rgba(255,255,255,0.9);">';
    }
    h+='    <span style="font-size:11px;color:'+c.accent+';font-weight:600;">점~</span>';
    h+='  </div>';
    h+='</div>';
    h+='</div>';
  });
  container.innerHTML=h;
}

function updateEmojiPreview(grade, val){
  var p=$('gp-emoji-'+grade); if(p) p.textContent=val||'?';
}

// ── 등급 설정 저장 ──
function saveCreditGradeSettings(){
  var settings=[];
  for(var i=1; i<=10; i++){
    var emojiEl=$('gc-emoji-'+i);
    var scoreEl=$('gc-score-'+i);
    settings.push({
      grade:    i,
      minScore: i===10 ? 0 : (parseInt((scoreEl||{}).value)||0),
      emoji:    ((emojiEl||{}).value||'⭐').trim()
    });
  }
  // 점수 내림차순 검증
  var valid=true;
  for(var j=0; j<settings.length-1; j++){
    if(settings[j].minScore <= settings[j+1].minScore){
      valid=false; break;
    }
  }
  if(!valid) return alert('⚠️ 등급 점수는 1등급부터 내림차순이어야 합니다.\n예: 1등급(90) > 2등급(80) > ... > 9등급(10) > 10등급(0)');
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ _creditGradeSettings=settings; }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .setCreditGradeSettings(_adminCC, JSON.stringify(settings));
}

// ── 기본값 초기화 ──
async function resetGradeSettings(){
  if(!await uiConfirm('기본 등급 설정으로 초기화하시겠습니까?')) return;
  _creditGradeSettings=[
    {grade:1,minScore:90,emoji:'👑'},{grade:2,minScore:80,emoji:'💎'},
    {grade:3,minScore:70,emoji:'🏆'},{grade:4,minScore:60,emoji:'⭐'},
    {grade:5,minScore:50,emoji:'🌟'},{grade:6,minScore:40,emoji:'🌿'},
    {grade:7,minScore:30,emoji:'🌱'},{grade:8,minScore:20,emoji:'🍂'},
    {grade:9,minScore:10,emoji:'🌧️'},{grade:10,minScore:0,emoji:'⚡'}
  ];
  renderGradeSettingsUI();
  showToast('✅ 기본값으로 초기화되었습니다. 저장 버튼을 눌러 적용하세요.');
}

function loadTaxStatsStu(){
  var sel=$('to-stu');
  if(!sel) return;
  sel.innerHTML='<option value="">-- 학생 선택 --</option>';
  google.script.run.withSuccessHandler(function(r){
    if(!r.success) return;
    r.list.forEach(function(s){
      var o=document.createElement('option');
      o.value=s.studentNo;
      o.textContent=stuOptLabel(s);
      sel.appendChild(o);
    });
    loadTaxStats();
  }).getStudentList(_cc);
}

function loadTaxStats(){
  google.script.run.withSuccessHandler(function(r){
    var tb=$('to-stats-tbody');
    if(!r.success) return;
    var h='';
    r.students.forEach(function(s){
      h+='<tr><td><span class="no-bdg">'+s.no+'</span></td>'+
        '<td>'+esc(s.name)+'</td>'+
        '<td class="ac">'+s.card.toLocaleString()+'</td>'+
        '<td class="bc">'+s.bank.toLocaleString()+'</td>'+
        '<td style="color:#7C3AED;">'+Number(s.stock||0).toLocaleString()+'</td>'+
        '<td><strong>'+s.total.toLocaleString()+'</strong></td></tr>';
    });
    tb.innerHTML=h||'<tr><td colspan="6" class="empty-msg">데이터 없음</td></tr>';
  }).getClassStats(_cc);
}

async function doTaxBulkStu(){
  var rate=$('to-rate').value,memo=$('to-memo').value;
  if(!rate||rate<=0||rate>100)return alert('세율을 1에서 100 사이로 입력해 주세요.');
  if(!await uiConfirm('전체 학생에게 세율 '+rate+'% 세금을 부과합니까?'))return;
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg); if(r.success) refreshTreasuryViews();
  }).chargeTaxBulk(_cc,rate,memo||'세금 징수');
}

function doTaxIndStu(){
  var sno=$('to-stu').value,amt=$('to-amt').value,memo=$('to-ind-memo').value;
  if(!sno)return alert('학생을 선택해 주세요.');
  if(!amt||amt<=0)return alert('금액을 입력해 주세요.');
  google.script.run.withSuccessHandler(function(r){
    showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg); if(r.success) refreshTreasuryViews();
  }).chargeTax(_cc,sno,memo||'세금',amt);
}

// ============================================================
// 재산조사국장
// ============================================================
function loadAssetInspect(){
  var container=$('ai-cards-container');
  if(container) container.innerHTML='<div class="empty-msg" style="grid-column:1/-1;">⏳ 불러오는 중...</div>';

  google.script.run.withSuccessHandler(function(r){
    if(!r.success) return;

    // 요약 카드 업데이트
    var totalAll = r.totalCard + r.totalBank + (r.totalStock||0);
    $('ai-total').textContent = totalAll.toLocaleString()+' 머니';
    $('ai-card').textContent  = r.totalCard.toLocaleString()+' 머니';
    $('ai-bank').textContent  = r.totalBank.toLocaleString()+' 머니';

    if(!container) return;
    if(!r.students||!r.students.length){
      container.innerHTML='<div class="empty-msg" style="grid-column:1/-1;">학생 데이터가 없습니다.</div>';
      return;
    }

    // ★ 3열 그리드 적용
    container.style.cssText='display:grid;grid-template-columns:repeat(3,1fr);gap:14px;';

    var maxTotal = (r.students[0]&&r.students[0].total>0) ? r.students[0].total : 1;

    var h='';
    r.students.forEach(function(s,i){
      var rank  = i+1;
      var rc    = rank===1?'gold':rank===2?'silver':rank===3?'bronze':'';
      var total = (s.card||0)+(s.bank||0)+(s.stock||0);
      var g     = creditGrade(s.credit||0);

      // 비율 계산
      var cardPct     = Math.round((s.card||0)/maxTotal*100);
      var bankPct     = Math.round((s.bank||0)/maxTotal*100);
      var cardOfTotal = total>0 ? Math.round((s.card||0)/total*100) : 0;
      var bankOfTotal = total>0 ? Math.round((s.bank||0)/total*100) : 0;

      var gradeColor = s.credit>=80?'#10B981':s.credit>=60?'#3B82F6':s.credit>=40?'#F59E0B':'#EF4444';
      var gradeBg    = s.credit>=80?'#ECFDF5':s.credit>=60?'#EFF6FF':s.credit>=40?'#FFFBEB':'#FFF5F5';

      h += '<div style="background:white;border:1.5px solid #E2E8F0;border-radius:16px;padding:18px;box-shadow:0 3px 10px rgba(0,0,0,0.05);font-family:Pretendard,sans-serif;transition:transform 0.2s;" onmouseover="this.style.transform=\'translateY(-3px)\'" onmouseout="this.style.transform=\'none\'">';

      // ── 상단: 순위 + 이름 + 직업 ──
      h += '<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">';
      h += '  <span class="rank-badge '+rc+'" style="width:28px;height:28px;font-size:13px;flex-shrink:0;">'+rank+'</span>';
      h += '  <div style="min-width:0;">';
      h += '    <div style="font-family:Jua,sans-serif;font-size:17px;color:#1E293B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'+esc(s.name||'')+'</div>';
      h += '    <div style="font-size:11px;color:#94A3B8;">'+s.no+'번 &nbsp;·&nbsp; '+esc(s.job||'국민')+'</div>';
      h += '  </div>';
      // 신용등급 우측
      h += '  <div style="margin-left:auto;background:'+gradeBg+';border-radius:10px;padding:5px 9px;text-align:center;flex-shrink:0;">';
      h += '    <div style="font-size:10px;color:'+gradeColor+';font-weight:600;">신용</div>';
      h += '    <div style="font-family:Jua,sans-serif;font-size:14px;color:'+gradeColor+';line-height:1.1;">'+g.label+'</div>';
      h += '  </div>';
      h += '</div>';

      // ── 전체 자산 강조 ──
      h += '<div style="background:linear-gradient(135deg,#1E293B,#334155);border-radius:12px;padding:12px 14px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;">';
      h += '  <div style="font-size:12px;color:#94A3B8;">👑 전체 자산</div>';
      h += '  <div style="font-family:Jua,sans-serif;font-size:20px;color:white;">'+total.toLocaleString()+'<span style="font-size:12px;color:#94A3B8;margin-left:3px;">머니</span></div>';
      h += '</div>';

      // ── 카드 잔액 바 ──
      h += '<div style="margin-bottom:10px;">';
      h += '  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">';
      h += '    <span style="font-size:12px;font-weight:700;color:#3B82F6;">💳 카드</span>';
      h += '    <span style="font-size:13px;font-weight:700;color:#3B82F6;">'+Number(s.card||0).toLocaleString()+' 머니</span>';
      h += '  </div>';
      h += '  <div style="background:#EFF6FF;border-radius:20px;height:9px;overflow:hidden;">';
      h += '    <div style="height:100%;background:linear-gradient(90deg,#3B82F6,#60A5FA);border-radius:20px;width:'+cardPct+'%;transition:width 0.6s;"></div>';
      h += '  </div>';
      h += '  <div style="font-size:10px;color:#94A3B8;text-align:right;margin-top:2px;">전체의 '+cardOfTotal+'%</div>';
      h += '</div>';

      // ── 은행 예금 바 ──
      h += '<div style="margin-bottom:12px;">';
      h += '  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">';
      h += '    <span style="font-size:12px;font-weight:700;color:#10B981;">🏦 은행</span>';
      h += '    <span style="font-size:13px;font-weight:700;color:#10B981;">'+Number(s.bank||0).toLocaleString()+' 머니</span>';
      h += '  </div>';
      h += '  <div style="background:#ECFDF5;border-radius:20px;height:9px;overflow:hidden;">';
      h += '    <div style="height:100%;background:linear-gradient(90deg,#10B981,#34D399);border-radius:20px;width:'+bankPct+'%;transition:width 0.6s;"></div>';
      h += '  </div>';
      h += '  <div style="font-size:10px;color:#94A3B8;text-align:right;margin-top:2px;">전체의 '+bankOfTotal+'%</div>';
      h += '</div>';

      // ── 주식 평가액 (가진 학생만) ──
      if((s.stock||0)>0){
        var stockOfTotal = total>0 ? Math.round(s.stock/total*100) : 0;
        h += '<div style="margin:-4px 0 12px;display:flex;justify-content:space-between;align-items:center;background:#F5F3FF;border-radius:10px;padding:7px 10px;">';
        h += '  <span style="font-size:12px;font-weight:700;color:#7C3AED;">📈 주식 (지금 가격)</span>';
        h += '  <span style="font-size:13px;font-weight:700;color:#7C3AED;">'+Number(s.stock).toLocaleString()+' 머니 <span style="font-size:10px;color:#94A3B8;">('+stockOfTotal+'%)</span></span>';
        h += '</div>';
      }

      // ── 구성 비율 바 (하단) ──
      h += '<div style="display:flex;gap:8px;align-items:center;">';
      h += '  <div style="display:flex;align-items:center;gap:4px;white-space:nowrap;">';
      h += '    <div style="width:9px;height:9px;border-radius:50%;background:#3B82F6;"></div>';
      h += '    <span style="font-size:11px;color:#64748B;">카드 '+cardOfTotal+'%</span>';
      h += '  </div>';
      h += '  <div style="flex:1;background:#E2E8F0;border-radius:20px;height:6px;overflow:hidden;display:flex;">';
      h += '    <div style="height:100%;background:#3B82F6;width:'+cardOfTotal+'%;"></div>';
      h += '    <div style="height:100%;background:#10B981;width:'+bankOfTotal+'%;"></div>';
      h += '  </div>';
      h += '  <div style="display:flex;align-items:center;gap:4px;white-space:nowrap;">';
      h += '    <div style="width:9px;height:9px;border-radius:50%;background:#10B981;"></div>';
      h += '    <span style="font-size:11px;color:#64748B;">은행 '+bankOfTotal+'%</span>';
      h += '  </div>';
      h += '</div>';

      h += '</div>'; // card end
    });

    container.innerHTML=h;
  }).getClassStats(_cc);
}

// ============================================================
// 통계청장
// ============================================================
var _hwList          = [];
var _hwLocalStatuses = {};
var _hwStudents      = [];

function loadStatsOffice(){
  var container=$('so-hw-container');
  if(container) container.innerHTML='<div class="empty-msg">⏳ 불러오는 중...</div>';
  var targetCC=_cc||_adminCC;

  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success){
        if(container) container.innerHTML='<div class="empty-msg">오류: '+r.msg+'</div>';
        return;
      }
      _hwList=r.hwList||[];
      _hwLocalStatuses={};
      _hwList.forEach(function(hw){
        _hwLocalStatuses[hw.hwId]={};
        for(var sno in (hw.statuses||{})) _hwLocalStatuses[hw.hwId][sno]=hw.statuses[sno];
      });
      if(r.stuList && r.stuList.length) _stuList=r.stuList;
      _hwStudents=(_stuList||[]).slice().sort(function(a,b){ return Number(a.studentNo)-Number(b.studentNo); });
      renderHomeworkPanel();
    })
    .withFailureHandler(function(err){
      if(container) container.innerHTML='<div class="empty-msg">오류: '+err.message+'</div>';
    })
    .getStatsOfficeData(targetCC);
}

// ── 과제 패널 렌더링 ──
function renderHomeworkPanel(){
  var container=$('so-hw-container'); if(!container) return;
  if(!_hwList.length){
    container.innerHTML='<div style="text-align:center;padding:60px;color:#CBD5E1;font-family:Pretendard,sans-serif;font-size:15px;"><div style="font-size:56px;margin-bottom:14px;">📋</div>등록된 과제가 없습니다.<br><br>위의 <strong>항목 추가</strong> 버튼을 눌러 과제를 등록하세요.</div>';
    return;
  }
  var h='';
  _hwList.forEach(function(hw){
    var counts=calcHwCounts(hw.hwId);
    var status = hw.reportStatus || '대기'; // 대기 / 보고 / 승인 / 반려
    var locked = (status==='보고' || status==='승인'); // 수정 불가 여부

    var topColor   = status==='승인' ? '#10B981,#059669'
                    : status==='보고' ? '#F59E0B,#D97706'
                    : status==='반려' ? '#EF4444,#DC2626'
                    : '#06B6D4,#0891B2';
    var borderColor= status==='승인' ? '#A7F3D0'
                    : status==='보고' ? '#FDE68A'
                    : status==='반려' ? '#FECACA'
                    : '#E2E8F0';

    h+='<div style="background:white;border:1.5px solid '+borderColor+';border-radius:18px;margin-bottom:20px;overflow:hidden;box-shadow:0 3px 14px rgba(0,0,0,0.07);font-family:Pretendard,sans-serif;">';
    h+='<div style="background:linear-gradient(90deg,'+topColor+');height:5px;"></div>';
    // 헤더
    h+='<div style="padding:18px 22px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">';
    h+='<div><div style="font-family:Jua,sans-serif;font-size:22px;color:#1E293B;margin-bottom:4px;">📝 '+esc(hw.title)+'</div>';
    h+='<div style="font-size:13px;color:#94A3B8;">📅 '+esc(hw.date)+'</div></div>';
    h+='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">';
    h+='<span style="background:#ECFDF5;color:#059669;font-size:13px;font-weight:700;padding:5px 13px;border-radius:20px;" id="hw-cnt-O-'+hw.hwId+'">● '+counts.O+'명</span>';
    h+='<span style="background:#FFFBEB;color:#D97706;font-size:13px;font-weight:700;padding:5px 13px;border-radius:20px;" id="hw-cnt-D-'+hw.hwId+'">▲ '+counts.D+'명</span>';
    h+='<span style="background:#FFF5F5;color:#EF4444;font-size:13px;font-weight:700;padding:5px 13px;border-radius:20px;" id="hw-cnt-X-'+hw.hwId+'">✕ '+counts.X+'명</span>';

    if(status==='대기' || status==='반려'){
      h+='<button onclick="submitHwReport(\''+hw.hwId+'\')" style="background:#7C3AED;color:white;border:none;padding:8px 16px;border-radius:10px;font-size:13px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;"><i class="fa-solid fa-file-signature"></i> '+(status==='반려'?'재보고':'대통령 보고')+'</button>';
    } else if(status==='보고'){
      h+='<span style="background:#FEF3C7;color:#D97706;font-size:12px;font-weight:700;padding:6px 14px;border-radius:20px;">⏳ 대통령 결재 대기중</span>';
    } else if(status==='승인'){
      h+='<span style="background:#D1FAE5;color:#059669;font-size:12px;font-weight:700;padding:6px 14px;border-radius:20px;">✅ 결재 완료</span>';
    }
    if(status==='반려'){
      h+='<span style="background:#FEE2E2;color:#DC2626;font-size:12px;font-weight:700;padding:6px 14px;border-radius:20px;">❌ 반려됨</span>';
    }

    if(!locked){
      h+='<button onclick="deleteHwUI(\''+hw.hwId+'\')" style="background:#FFF5F5;color:#EF4444;border:1.5px solid #FECACA;padding:7px 11px;border-radius:9px;font-size:13px;cursor:pointer;">🗑️</button>';
    }
    h+='</div></div>';

    // 학생 그리드
    h+='<div style="padding:4px 22px 20px;border-top:1px solid #F1F5F9;">';
    if(locked){
      h+='<div style="font-size:12px;color:#94A3B8;margin:12px 0 4px;">'+(status==='승인'?'✅ 결재가 완료되어 더 이상 수정할 수 없습니다.':'⏳ 대통령 결재 대기 중에는 수정할 수 없습니다.')+'</div>';
    }
    h+='<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;margin-top:14px;">';
    _hwStudents.forEach(function(s){
      var sno=String(s.studentNo);
      var st=(_hwLocalStatuses[hw.hwId]||{})[sno]||'';
      h+=makeHwStudentCell(hw.hwId, sno, s.name||'', st, locked);
    });
    h+='</div></div></div>';
  });
  container.innerHTML=h;
}

function makeHwStudentCell(hwId, sno, name, st, locked){
  var h='<div style="background:#F8FAFC;border:1.5px solid #E2E8F0;border-radius:12px;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;font-family:Pretendard,sans-serif;'+(locked?'opacity:0.6;':'')+'">';

  // 이름
  h+='<div style="min-width:0;flex:1;">';
  h+='  <div style="font-size:10px;color:#94A3B8;margin-bottom:1px;">'+esc(sno)+'번</div>';
  h+='  <div style="font-size:14px;font-weight:600;color:#1E293B;line-height:1.3;word-break:keep-all;overflow-wrap:anywhere;">'+esc(name)+'</div>';
  h+='</div>';

  // ★ 3개 버튼 (동그라미, 세모, 엑스)
  h+='<div style="display:flex;gap:5px;flex-shrink:0;">';

  var cursorStyle = locked ? 'not-allowed' : 'pointer';

  // ● 동그라미 (제출)
  var oActive = st==='O';
  h+='<button'+(locked?'':' onclick="selectHwStatus(\''+hwId+'\',\''+sno+'\',\'O\')"')+' id="hw-O-'+hwId+'-'+sno+'"';
  h+=' title="제출"'+(locked?' disabled':'');
  h+=' style="width:30px;height:30px;border-radius:50%;border:2px solid '+(oActive?'#10B981':'#D1FAE5')+';';
  h+='background:'+(oActive?'#10B981':'white')+';';
  h+='cursor:'+cursorStyle+';font-size:14px;display:flex;align-items:center;justify-content:center;';
  h+='transition:all 0.15s;box-shadow:'+(oActive?'0 2px 8px rgba(16,185,129,0.4)':'none')+';">';
  h+='<span style="color:'+(oActive?'white':'#10B981')+';">●</span>';
  h+='</button>';

  // ▲ 세모 (지각)
  var dActive = st==='△';
  h+='<button'+(locked?'':' onclick="selectHwStatus(\''+hwId+'\',\''+sno+'\',\'△\')"')+' id="hw-D-'+hwId+'-'+sno+'"';
  h+=' title="지각"'+(locked?' disabled':'');
  h+=' style="width:30px;height:30px;border-radius:50%;border:2px solid '+(dActive?'#F59E0B':'#FDE68A')+';';
  h+='background:'+(dActive?'#F59E0B':'white')+';';
  h+='cursor:'+cursorStyle+';font-size:14px;display:flex;align-items:center;justify-content:center;';
  h+='transition:all 0.15s;box-shadow:'+(dActive?'0 2px 8px rgba(245,158,11,0.4)':'none')+';">';
  h+='<span style="color:'+(dActive?'white':'#F59E0B')+';">▲</span>';
  h+='</button>';

  // ✕ 엑스 (미제출)
  var xActive = st==='X';
  h+='<button'+(locked?'':' onclick="selectHwStatus(\''+hwId+'\',\''+sno+'\',\'X\')"')+' id="hw-X-'+hwId+'-'+sno+'"';
  h+=' title="미제출"'+(locked?' disabled':'');
  h+=' style="width:30px;height:30px;border-radius:50%;border:2px solid '+(xActive?'#EF4444':'#FECACA')+';';
  h+='background:'+(xActive?'#EF4444':'white')+';';
  h+='cursor:'+cursorStyle+';font-size:15px;font-weight:900;display:flex;align-items:center;justify-content:center;';
  h+='transition:all 0.15s;box-shadow:'+(xActive?'0 2px 8px rgba(239,68,68,0.4)':'none')+';">';
  h+='<span style="color:'+(xActive?'white':'#EF4444')+';">✕</span>';
  h+='</button>';

  h+='</div>';
  h+='</div>';
  return h;
}

function calcHwCounts(hwId){
  var statuses=_hwLocalStatuses[hwId]||{};
  var O=0,D=0,X=0;
  _hwStudents.forEach(function(s){
    var st=statuses[String(s.studentNo)]||'';
    if(st==='O') O++; else if(st==='△') D++; else if(st==='X') X++;
  });
  return {O:O,D:D,X:X};
}

function selectHwStatus(hwId, sno, picked){
  var _hw = _hwList.find(function(h){ return h.hwId===hwId; });
  if(_hw && (_hw.reportStatus==='보고' || _hw.reportStatus==='승인')){
    showToast('⚠️ 결재 대기/완료 중인 과제는 수정할 수 없습니다.');
    return;
  }
  if(!_hwLocalStatuses[hwId]) _hwLocalStatuses[hwId]={};
  var cur = _hwLocalStatuses[hwId][sno]||'';

  // ★ 이미 선택된 버튼을 다시 누르면 해제(빈값), 아니면 선택
  var next = (cur===picked) ? '' : picked;
  _hwLocalStatuses[hwId][sno] = next;

  // ── 3개 버튼 스타일 즉시 업데이트 ──
  var configs = {
    'O':  { id:'hw-O-'+hwId+'-'+sno, activeColor:'#10B981', borderOff:'#D1FAE5', textColor:'#10B981' },
    '△': { id:'hw-D-'+hwId+'-'+sno, activeColor:'#F59E0B', borderOff:'#FDE68A', textColor:'#F59E0B' },
    'X':  { id:'hw-X-'+hwId+'-'+sno, activeColor:'#EF4444', borderOff:'#FECACA', textColor:'#EF4444' }
  };

  Object.keys(configs).forEach(function(key){
    var cfg = configs[key];
    var btn = $(cfg.id);
    if(!btn) return;
    var isActive = (next===key);
    btn.style.background    = isActive ? cfg.activeColor : 'white';
    btn.style.borderColor   = isActive ? cfg.activeColor : cfg.borderOff;
    btn.style.boxShadow     = isActive ? '0 2px 8px rgba(0,0,0,0.2)' : 'none';
    btn.querySelector('span').style.color = isActive ? 'white' : cfg.textColor;
  });

  // ── 카운트 즉시 업데이트 ──
  var counts = calcHwCounts(hwId);
  var elO=$('hw-cnt-O-'+hwId), elD=$('hw-cnt-D-'+hwId), elX=$('hw-cnt-X-'+hwId);
  if(elO) elO.textContent='● '+counts.O+'명';
  if(elD) elD.textContent='▲ '+counts.D+'명';
  if(elX) elX.textContent='✕ '+counts.X+'명';

  // ── debounce 일괄 저장 ──
  var saveKey = hwId+'|'+sno;
  _hwPendingSaves[saveKey] = { hwId: hwId, studentNo: sno, status: next };
  if(_hwSaveTimer) clearTimeout(_hwSaveTimer);
  _hwSaveTimer = setTimeout(flushHwSaves, 800);
}

// ── 대기 중인 저장 항목을 한 번에 서버로 전송 (callback 지원) ──
function flushHwSaves(callback){
  if(_hwSaveTimer){ clearTimeout(_hwSaveTimer); _hwSaveTimer = null; }
  var updates = [];
  for(var key in _hwPendingSaves) updates.push(_hwPendingSaves[key]);
  _hwPendingSaves = {};
  if(!updates.length){ if(callback) callback(); return; }

  _hwSaveInFlight = true;
  var targetCC = _cc || _adminCC;
  google.script.run
    .withSuccessHandler(function(r){
      _hwSaveInFlight = false;
      if(!r.success) showToast('⚠️ 저장 실패: '+r.msg);
      if(callback) callback();
    })
    .withFailureHandler(function(err){
      _hwSaveInFlight = false;
      showToast('⚠️ 저장 오류: '+err.message);
      if(callback) callback();
    })
    .updateHomeworkStatusBatch(targetCC, JSON.stringify(updates));
}

function openAddHomeworkModal(){
  if(!$('hw-add-modal')){
    var m=document.createElement('div');
    m.id='hw-add-modal';
    m.style.cssText='display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.55);z-index:99999;justify-content:center;align-items:center;';
    m.innerHTML=
      '<div style="background:#fff;border-radius:22px;padding:36px;width:90%;max-width:420px;font-family:Pretendard,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,0.2);">'+
        '<div style="font-family:Jua,sans-serif;font-size:22px;color:#1E293B;margin-bottom:20px;">📋 과제 항목 추가</div>'+
        '<div style="margin-bottom:16px;"><label style="font-size:13px;font-weight:700;color:#475569;display:block;margin-bottom:6px;">과제 이름</label>'+
          '<input id="hw-title-input" type="text" placeholder="예: 수학 1단원 문제지, 독서록 3편"'+
            ' style="width:100%;padding:12px 14px;border:2px solid #E2E8F0;border-radius:11px;font-size:14px;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;"></div>'+
        '<div style="margin-bottom:24px;"><label style="font-size:13px;font-weight:700;color:#475569;display:block;margin-bottom:6px;">제출 날짜</label>'+
          '<input id="hw-date-input" type="date"'+
            ' style="width:100%;padding:12px 14px;border:2px solid #E2E8F0;border-radius:11px;font-size:14px;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;"></div>'+
        '<div style="display:flex;gap:10px;">'+
          '<button onclick="doAddHomework()" style="flex:1;background:#06B6D4;color:white;border:none;padding:13px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">추가하기</button>'+
          '<button onclick="closeHwModal()" style="flex:1;background:#F1F5F9;color:#64748B;border:none;padding:13px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">취소</button>'+
        '</div>'+
      '</div>';
    document.body.appendChild(m);
  }
  var today=new Date().toISOString().split('T')[0];
  if($('hw-date-input')) $('hw-date-input').value=today;
  if($('hw-title-input')) $('hw-title-input').value='';
  $('hw-add-modal').style.display='flex';
}

function closeHwModal(){ var m=$('hw-add-modal'); if(m) m.style.display='none'; }

function doAddHomework(){
  var title=($('hw-title-input')||{}).value||'';
  var date=($('hw-date-input')||{}).value||'';
  if(!title.trim()) return alert('과제 이름을 입력해 주세요.');
  if(!date) return alert('날짜를 선택해 주세요.');
  var targetCC=_cc||_adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){ hideLoading(); closeHwModal(); if(r.success){ showToast('✅ '+r.msg); loadStatsOffice(); } else alert('추가 실패: '+r.msg); })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .addHomework(targetCC, title.trim(), date);
}

async function submitHwReport(hwId){
  if(!await uiConfirm('대통령에게 이 과제의 제출 현황을 보고하시겠습니까?\n보고 후에는 마스터 관리-통계에 표시됩니다.')) return;
  var targetCC=_cc||_adminCC;
  showLoading();

  // ★ 체크한 내용이 서버에 다 저장된 뒤에 보고를 진행 (레이스 컨디션 방지)
  function proceedSubmit(){
    if(_hwSaveInFlight){
      setTimeout(proceedSubmit, 200); // 저장 통신이 끝날 때까지 잠깐씩 재확인
      return;
    }
    flushHwSaves(function(){
      google.script.run
        .withSuccessHandler(function(r){ hideLoading(); showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg); if(r.success){ loadStatsOffice(); if(_isTeacher) refreshMasterPendingBadges(); } })
        .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
        .submitHomeworkReport(targetCC, hwId);
    });
  }
  proceedSubmit();
}

async function deleteHwUI(hwId){
  var _hw = _hwList.find(function(h){ return h.hwId===hwId; });
  if(_hw && (_hw.reportStatus==='보고' || _hw.reportStatus==='승인')){
    return showToast('⚠️ 보고 중이거나 결재 완료된 과제는 삭제할 수 없습니다.');
  }
  if(!await uiConfirm('이 과제 항목을 삭제하시겠습니까?\n모든 제출 현황도 함께 삭제됩니다.')) return;
  var targetCC=_cc||_adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){ hideLoading(); showToast(r.success?'🗑️ '+r.msg:'⚠️ '+r.msg); if(r.success) loadStatsOffice(); })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .deleteHomework(targetCC, hwId);
}

// ── 마스터 통계 탭 과제 보고 렌더링 ──
function renderMasterHwReports(list, nameMap){
  var container=$('stats-hw-container'); if(!container) return;
  if(!list.length){
    container.innerHTML='<div style="text-align:center;padding:60px;color:#CBD5E1;font-family:Pretendard,sans-serif;font-size:15px;"><div style="font-size:56px;margin-bottom:14px;">📊</div>결재 대기 중인 과제 보고가 없습니다.<br><br>통계청장이 대통령 보고를 완료하면 여기에 표시됩니다.</div>';
    return;
  }
  var h='';
  list.forEach(function(hw){
    var total=Object.keys(hw.statuses||{}).length;
    h+='<div style="background:white;border:1.5px solid #FDE68A;border-radius:18px;margin-bottom:20px;overflow:hidden;box-shadow:0 3px 14px rgba(0,0,0,0.07);font-family:Pretendard,sans-serif;">';
    h+='<div style="background:linear-gradient(90deg,#F59E0B,#D97706);height:5px;"></div>';
    h+='<div style="padding:18px 22px;border-bottom:1px solid #F1F5F9;">';
    h+='<div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:10px;">';
    h+='  <div>';
    h+='    <div style="font-family:Jua,sans-serif;font-size:20px;color:#1E293B;margin-bottom:5px;">📝 '+esc(hw.title)+'</div>';
    h+='    <div style="font-size:13px;color:#94A3B8;">📅 '+esc(hw.date)+'</div>';
    h+='  </div>';
    h+='  <div style="display:flex;gap:8px;">';
    h+='    <button onclick="approveHwReportUI(\''+hw.hwId+'\')" style="background:#10B981;color:white;border:none;padding:9px 18px;font-size:13px;font-weight:700;border-radius:10px;cursor:pointer;font-family:Pretendard,sans-serif;">✅ 결재 완료</button>';
    h+='    <button onclick="rejectHwReportUI(\''+hw.hwId+'\')" style="background:#EF4444;color:white;border:none;padding:9px 18px;font-size:13px;font-weight:700;border-radius:10px;cursor:pointer;font-family:Pretendard,sans-serif;">❌ 반려</button>';
    h+='  </div>';
    h+='</div>';
    h+='<div style="display:flex;gap:8px;flex-wrap:wrap;">';
    h+='<span style="background:#ECFDF5;color:#059669;font-size:13px;font-weight:700;padding:5px 14px;border-radius:20px;">● 제출 '+hw.submitCount+'명</span>';
    h+='<span style="background:#FFFBEB;color:#D97706;font-size:13px;font-weight:700;padding:5px 14px;border-radius:20px;">▲ 지각 '+hw.lateCount+'명</span>';
    h+='<span style="background:#FFF5F5;color:#EF4444;font-size:13px;font-weight:700;padding:5px 14px;border-radius:20px;">✕ 미제출 '+hw.missCount+'명</span>';
    h+='<span style="background:#F1F5F9;color:#64748B;font-size:13px;font-weight:600;padding:5px 14px;border-radius:20px;">총 '+total+'명 기록</span>';
    h+='</div></div>';
    // 학생 상세
    h+='<div style="padding:16px 22px;">';
    h+='<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;">';
    var stuEntries=[];
    for(var sno in (hw.statuses||{})) stuEntries.push({sno:sno,name:nameMap[sno]||'',status:hw.statuses[sno]});
    stuEntries.sort(function(a,b){ return Number(a.sno)-Number(b.sno); });
    stuEntries.forEach(function(e){
      var st=e.status;
      var icon,bg,tc;
      if(st==='O'){ icon='●'; bg='#ECFDF5'; tc='#059669'; }
      else if(st==='△'){ icon='▲'; bg='#FFFBEB'; tc='#D97706'; }
      else if(st==='X'){ icon='✕'; bg='#FFF5F5'; tc='#EF4444'; }
      else { icon='○'; bg='#F8FAFC'; tc='#CBD5E1'; }
      h+='<div style="background:'+bg+';border-radius:10px;padding:9px 12px;display:flex;align-items:center;justify-content:space-between;gap:6px;">';
      h+='<div><div style="font-size:10px;color:#94A3B8;">'+esc(e.sno)+'번</div>';
      h+='<div style="font-size:13px;font-weight:600;color:#1E293B;">'+esc(e.name)+'</div></div>';
      h+='<span style="font-size:20px;color:'+tc+';">'+icon+'</span></div>';
    });
    h+='</div></div></div>';
  });
  container.innerHTML=h;
}

// ── 과제 보고 결재 완료 (마스터) ──
async function approveHwReportUI(hwId){
  if(!await uiConfirm('이 과제 보고를 결재 완료하시겠습니까?\n결재 완료 후에는 통계청장이 수정할 수 없습니다.')) return;
  var targetCC=_adminCC||_cc;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ _hwReportCache=null; loadStats(); refreshMasterPendingBadges(); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .approveHomeworkReport(targetCC, hwId);
}

// ── 과제 보고 반려 (마스터) ──
async function rejectHwReportUI(hwId){
  if(!await uiConfirm('이 과제 보고를 반려하시겠습니까?\n반려 시 통계청장이 다시 수정 후 재보고할 수 있습니다.')) return;
  var targetCC=_adminCC||_cc;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ _hwReportCache=null; loadStats(); refreshMasterPendingBadges(); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .rejectHomeworkReport(targetCC, hwId);
}

// ============================================================
// 도매상인
// ============================================================
function goToTeacherLobby(){
  _adminCC = '';
  _cc = '';
  go('view-teacher-lobby');
}
// ============================================================
// 국세청 국고 관리
// ============================================================
function taxOfficeTab(panelId, el){
  document.querySelectorAll('#tof-tabs .panel-tab').forEach(function(t){t.classList.remove('act');});
  document.querySelectorAll('#tof-panels .panel-content').forEach(function(c){c.classList.remove('act');});
  el.classList.add('act');
  $(panelId).classList.add('act');
  if(panelId==='tof-treasury') loadTaxOfficeDashboard();
  if(panelId==='tof-tax') loadTaxStatsStu();
  if(panelId==='tof-menu') loadTreasuryMenuView();
}

// ── 국고 메뉴 (선생님이 마스터 → 국고 승인에서 적고, 국세청 화면에서 보여 줌) ──
var _tmenuRows = [];
function _tmenuCC(){ return _adminCC || _cc; }

function loadTreasuryMenuView(){
  var box=$('tmenu-view'); if(!box) return;
  box.innerHTML='<div class="empty-msg">불러오는 중...</div>';
  google.script.run.withSuccessHandler(function(r){
    var list=(r&&r.success&&r.list)||[];
    if(!list.length){
      box.innerHTML='<div style="text-align:center;padding:50px;color:#94A3B8;"><div style="font-size:44px;margin-bottom:10px;">📜</div>아직 국고 메뉴가 없어요.<br>선생님이 메뉴를 적으면 여기에 보여요.</div>';
      return;
    }
    var colors=['#F59E0B','#10B981','#3B82F6','#EF4444','#06B6D4','#F97316'];
    var h='<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px;">';
    list.forEach(function(m,i){
      var c=colors[i%colors.length];
      h+='<div class="tmenu-card" style="background:#fff;border:1.5px solid #E2E8F0;border-top:5px solid '+c+';border-radius:16px;padding:18px;box-shadow:0 3px 12px rgba(0,0,0,0.05);">';
      h+='<div style="font-family:Jua,sans-serif;font-size:20px;color:#1E293B;margin-bottom:6px;">'+esc(m.name)+'</div>';
      if(Number(m.price)>0) h+='<div style="font-family:Jua,sans-serif;font-size:24px;color:'+c+';margin-bottom:6px;">'+Number(m.price).toLocaleString()+' 머니</div>';
      if(m.desc) h+='<div style="font-size:14px;color:#64748B;line-height:1.5;">'+esc(m.desc)+'</div>';
      h+='</div>';
    });
    h+='</div>';
    box.innerHTML=h;
    if(typeof salMotion==='function') salMotion(box.querySelectorAll('.tmenu-card'), 12);
  }).withFailureHandler(function(err){ box.innerHTML='<div class="empty-msg">불러오지 못했어요: '+esc(err.message)+'</div>'; })
  .getTreasuryMenu(_cc||_adminCC);
}

function loadTreasuryMenuEditor(){
  var box=$('tmenu-editor'); if(!box) return;
  google.script.run.withSuccessHandler(function(r){
    _tmenuRows=((r&&r.success&&r.list)||[]).map(function(m){ return {name:m.name||'',price:m.price||'',desc:m.desc||''}; });
    if(!_tmenuRows.length) _tmenuRows.push({name:'',price:'',desc:''});
    renderTreasuryMenuEditor();
  }).getTreasuryMenu(_tmenuCC());
}

function _tmenuCollect(){
  _tmenuRows=_tmenuRows.map(function(_,i){
    return { name:(($('tm-name-'+i)||{}).value||'').trim(), price:(($('tm-price-'+i)||{}).value||''), desc:(($('tm-desc-'+i)||{}).value||'').trim() };
  });
}

function renderTreasuryMenuEditor(){
  var box=$('tmenu-editor'); if(!box) return;
  var inp='padding:9px 11px;border:2px solid #E2E8F0;border-radius:10px;font-size:15px;font-family:inherit;outline:none;min-width:0;box-sizing:border-box;';
  var h='<div class="tm-row tm-head"><div>메뉴 이름</div><div>금액 (머니)</div><div>설명</div><div></div></div>';
  _tmenuRows.forEach(function(m,i){
    h+='<div class="tm-row">';
    h+='<input id="tm-name-'+i+'" maxlength="40" placeholder="예: 학급 파티" value="'+esc(m.name)+'" style="'+inp+'">';
    h+='<input id="tm-price-'+i+'" type="number" min="0" placeholder="금액" value="'+esc(m.price)+'" style="'+inp+'">';
    h+='<input id="tm-desc-'+i+'" class="tm-desc" maxlength="100" placeholder="설명 (예: 국고가 모이면 다 같이 파티)" value="'+esc(m.desc)+'" style="'+inp+'">';
    h+='<button onclick="removeTreasuryMenuRow('+i+')" title="이 줄 지우기" style="background:#FFF5F5;color:#EF4444;border:1.5px solid #FECACA;border-radius:10px;cursor:pointer;font-size:14px;">✕</button>';
    h+='</div>';
  });
  box.innerHTML=h;
}

function addTreasuryMenuRow(){
  _tmenuCollect();
  _tmenuRows.push({name:'',price:'',desc:''});
  renderTreasuryMenuEditor();
  var el=$('tm-name-'+(_tmenuRows.length-1)); if(el) el.focus();
}

function removeTreasuryMenuRow(i){
  _tmenuCollect();
  _tmenuRows.splice(i,1);
  if(!_tmenuRows.length) _tmenuRows.push({name:'',price:'',desc:''});
  renderTreasuryMenuEditor();
}

function saveTreasuryMenu(){
  _tmenuCollect();
  var list=_tmenuRows.filter(function(m){ return m.name; });
  var noName=_tmenuRows.filter(function(m){ return !m.name && (m.price!==''||m.desc); }).length;
  if(noName) return alert('메뉴 이름이 비어 있는 줄이 '+noName+'개 있어요. 이름을 적거나 ✕로 지워 주세요.');
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    showToast(r&&r.success?'✅ '+r.msg:'⚠️ '+((r&&r.msg)||'저장하지 못했습니다.'));
    if(r&&r.success) loadTreasuryMenuEditor();
  }).withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
  .setTreasuryMenu(_tmenuCC(), JSON.stringify(list));
}

function loadTaxOfficeDashboard(){
  var targetCC = _cc || _adminCC;
  if(!targetCC) return;
  var container = $('treasury-records-container');
  if(container) container.innerHTML = '<div style="text-align:center;padding:40px;color:#aaa;font-family:Pretendard,sans-serif;">⏳ 불러오는 중...</div>';

  // tr-date 기본값 오늘로 설정
  var dateEl = $('tr-date');
  if(dateEl && !dateEl.value) dateEl.value = new Date().toISOString().split('T')[0];

  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success){ showToast('⚠️ '+r.msg); return; }
      _allTreasuryList = r.list || [];

      var bal = r.balance || 0;
      if($('treasury-balance')){
        $('treasury-balance').textContent = bal.toLocaleString()+' 머니';
        $('treasury-balance').style.color = bal >= 0 ? '#10B981' : '#EF4444';
      }
      if($('treasury-total-income'))  $('treasury-total-income').textContent  = (r.totalIncome||0).toLocaleString()+' 머니';
      if($('treasury-total-expense')) $('treasury-total-expense').textContent = (r.totalExpense||0).toLocaleString()+' 머니';
      var pb = $('treasury-pending-badge');
      if(pb){
        if(r.pendingCount > 0){
          pb.style.display = 'block';
          pb.textContent = '⏳ 교사 승인 대기 '+r.pendingCount+'건';
        } else {
          pb.style.display = 'none';
        }
      }
      renderTreasuryList(_allTreasuryList);
    })
    .withFailureHandler(function(err){ showToast('⚠️ 오류: '+err.message); })
    .getTreasuryStatus(targetCC);
}

function setTreasuryMode(mode){
  _treasuryMode = mode;
  $('tr-inc-btn').className = 'tog-btn '+(mode==='inc'?'tog-on-inc':'');
  $('tr-exp-btn').className = 'tog-btn '+(mode==='exp'?'tog-on-exp':'');
}

function saveTreasuryRecord(){
  var date = $('tr-date').value;
  var memo = $('tr-memo').value;
  var amt  = $('tr-amt').value;
  var targetCC = _cc || _adminCC;
  if(!date) return alert('날짜를 입력해 주세요.');
  if(!memo) return alert('내용을 입력해 주세요.');
  if(!amt||Number(amt)<=0) return alert('금액을 입력해 주세요.');
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      if(r.success){ showToast('✅ '+r.msg); $('tr-memo').value=''; $('tr-amt').value=''; loadTaxOfficeDashboard(); }
      else alert(r.msg);
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .addTreasuryRecord(targetCC, _sno||'교사', date, memo, _treasuryMode==='inc'?'수입':'지출', amt);
}

function filterTreasuryRecords(){
  var keyword = ($('treasury-search')||{}).value||'';
  var status  = ($('treasury-filter')||{}).value||'전체';
  keyword = keyword.trim().toLowerCase();
  var filtered = _allTreasuryList.filter(function(d){
    return (!keyword||(d.memo||'').toLowerCase().indexOf(keyword)!==-1) &&
           (status==='전체'||d.status===status);
  });
  renderTreasuryList(filtered);
}

function renderTreasuryList(list){
  var container = $('treasury-records-container');
  var badge = $('treasury-total-count');
  if(!container) return;
  if(badge) badge.textContent = '총 '+list.length+'건';

  if(!list||list.length===0){
    container.innerHTML = '<div style="text-align:center;padding:50px;color:#CBD5E1;font-family:Pretendard,sans-serif;"><div style="font-size:48px;margin-bottom:12px;">📋</div>기록이 없습니다.</div>';
    return;
  }

  var h = '';
  list.forEach(function(d){
    var isIncome  = d.type==='수입';
    var isPending = d.status==='대기';
    var isApproved= d.status==='승인';
    var topBar, cardBorder, cardBg, statusBg, statusColor, statusLabel;
    if(isPending){
      topBar='#F59E0B'; cardBorder='1.5px solid #FDE68A'; cardBg='#fff';
      statusBg='#FEF3C7'; statusColor='#D97706'; statusLabel='⏳ 교사 승인 대기중';
    } else if(isApproved){
      topBar='#10B981'; cardBorder='1.5px solid #A7F3D0'; cardBg='#FAFFFE';
      statusBg='#D1FAE5'; statusColor='#059669'; statusLabel='✅ 승인 완료';
    } else {
      topBar='#EF4444'; cardBorder='1.5px solid #FECACA'; cardBg='#FFF5F5';
      statusBg='#FEE2E2'; statusColor='#DC2626'; statusLabel='❌ 반려됨';
    }
    var amtColor  = isIncome?'#10B981':'#EF4444';
    var amtSign   = isIncome?'+':'-';
    var typeBg    = isIncome?'#ECFDF5':'#FFF5F5';
    var typeColor = isIncome?'#059669':'#DC2626';
    var typeLabel = isIncome?'📈 수입':'📉 지출';

    h += '<div style="background:'+cardBg+';border:'+cardBorder+';border-radius:16px;margin-bottom:14px;overflow:hidden;box-shadow:0 3px 12px rgba(0,0,0,0.06);font-family:Pretendard,sans-serif;">';
    h += '<div style="background:'+topBar+';height:5px;"></div>';
    h += '<div style="padding:18px 20px;">';

    // 날짜 + 상태
    h += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">';
    h += '  <span style="font-size:13px;color:#94A3B8;font-weight:600;">📆 '+esc(d.date)+'</span>';
    h += '  <span style="background:'+statusBg+';color:'+statusColor+';font-size:12px;font-weight:700;padding:4px 13px;border-radius:20px;">'+statusLabel+'</span>';
    h += '</div>';

    // 내용 + 금액
    h += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:13px;">';
    h += '  <div>';
    h += '    <div style="font-family:Jua,sans-serif;font-size:20px;color:#1E293B;margin-bottom:6px;">'+esc(d.memo)+'</div>';
    h += '    <span style="background:'+typeBg+';color:'+typeColor+';font-size:12px;font-weight:700;padding:4px 13px;border-radius:20px;">'+typeLabel+'</span>';
    h += '  </div>';
    h += '  <div style="text-align:right;">';
    h += '    <div style="font-family:Jua,sans-serif;font-size:28px;color:'+amtColor+';">'+amtSign+Number(d.amount).toLocaleString()+' 머니</div>';
    if(d.processedAt) h += '    <div style="font-size:11px;color:#94A3B8;margin-top:2px;">'+(isApproved?'승인일':'반려일')+': '+esc(d.processedAt)+'</div>';
    h += '  </div>';
    h += '</div>';

    // 버튼
    h += '<div style="display:flex;justify-content:space-between;align-items:center;border-top:1px dashed #E2E8F0;padding-top:12px;">';
    h += '  <div style="font-size:12px;color:#94A3B8;">등록: '+esc(trRegLabel(d.registeredBy))+'</div>';
    h += '  <div style="display:flex;gap:7px;align-items:center;">';
    if(_isTeacher && isPending){
      h += '<button onclick="approveRecordUI('+d.rowNo+')" style="background:#10B981;color:white;border:none;padding:7px 14px;font-size:13px;font-weight:700;border-radius:9px;cursor:pointer;font-family:Pretendard,sans-serif;">✅ 승인</button>';
      h += '<button onclick="rejectRecordUI('+d.rowNo+')" style="background:#EF4444;color:white;border:none;padding:7px 14px;font-size:13px;font-weight:700;border-radius:9px;cursor:pointer;font-family:Pretendard,sans-serif;">❌ 반려</button>';
    }
    if(!isApproved || _isTeacher){
      h += '<button onclick="editTreasuryByRow('+d.rowNo+')" title="수정" style="background:#F8FAFC;color:#64748B;border:1.5px solid #E2E8F0;padding:7px 12px;font-size:14px;border-radius:9px;cursor:pointer;">✏️</button>';
      h += '<button onclick="deleteTreasuryUI('+d.rowNo+')" style="background:#FFF5F5;color:#EF4444;border:1.5px solid #FECACA;padding:7px 12px;font-size:14px;border-radius:9px;cursor:pointer;">🗑️</button>';
    } else {
      h += '<span style="font-size:11px;color:#94A3B8;">수정/삭제 불가</span>';
    }
    h += '</div></div>';
    h += '</div></div>';
  });
  container.innerHTML = h;
}

// 등록자 표시: 학생 번호면 "3번", 아니면(교사 등) 그대로
function trRegLabel(v){ v=String(v==null?'':v).trim(); if(!v) return '-'; return /^\d+$/.test(v) ? v+'번' : v; }

// 기록 번호로 찾아서 수정 창 열기 (내용에 따옴표가 있어도 안전)
function editTreasuryByRow(rowNo){
  var all=(_allTreasuryList||[]).concat(typeof _allTeacherTreasuryList!=='undefined'?(_allTeacherTreasuryList||[]):[]);
  var d=all.find(function(x){ return String(x.rowNo)===String(rowNo); });
  if(!d) return alert('기록을 찾을 수 없습니다. 새로고침 후 다시 시도해 주세요.');
  editTreasuryUI(d.rowNo, d.date, d.memo, d.type, d.amount, d.status);
}

// 국고 기록을 바꾼 뒤 열려 있는 화면(국세청 / 마스터 국고 승인)을 모두 새로 고침
function refreshTreasuryViews(){
  if($('treasury-records-container')) loadTaxOfficeDashboard();
  if($('teacher-treasury-container') && _isTeacher) loadTeacherTreasury();
  if(typeof refreshMasterPendingBadges==='function' && _isTeacher) refreshMasterPendingBadges();
}

function editTreasuryUI(rowNo, date, memo, type, amount, status){
  if(!$('treasury-edit-modal')){
    var m = document.createElement('div');
    m.id = 'treasury-edit-modal';
    m.style.cssText = 'display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.55);z-index:99999;justify-content:center;align-items:center;';
    m.innerHTML =
      '<div style="background:#fff;border-radius:22px;padding:36px;width:90%;max-width:440px;font-family:Pretendard,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,0.2);">'+
        '<div style="font-family:Jua,sans-serif;font-size:22px;color:#1E293B;margin-bottom:22px;">✏️ 국고 기록 수정</div>'+
        '<div style="margin-bottom:14px;"><label style="font-size:13px;font-weight:700;color:#475569;display:block;margin-bottom:6px;">날짜</label>'+
        '<input id="te-date" type="date" style="width:100%;padding:12px;border:2px solid #E2E8F0;border-radius:10px;font-size:14px;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;"></div>'+
        '<div style="margin-bottom:14px;"><label style="font-size:13px;font-weight:700;color:#475569;display:block;margin-bottom:6px;">내용</label>'+
        '<input id="te-memo" type="text" style="width:100%;padding:12px;border:2px solid #E2E8F0;border-radius:10px;font-size:14px;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;"></div>'+
        '<div style="margin-bottom:14px;"><label style="font-size:13px;font-weight:700;color:#475569;display:block;margin-bottom:6px;">구분</label>'+
        '<select id="te-type" style="width:100%;padding:12px;border:2px solid #E2E8F0;border-radius:10px;font-size:14px;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;">'+
        '<option value="수입">📈 수입</option><option value="지출">📉 지출</option></select></div>'+
        '<div style="margin-bottom:20px;"><label style="font-size:13px;font-weight:700;color:#475569;display:block;margin-bottom:6px;">금액 (머니)</label>'+
        '<input id="te-amt" type="number" min="1" style="width:100%;padding:12px;border:2px solid #E2E8F0;border-radius:10px;font-size:14px;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;"></div>'+
        '<input type="hidden" id="te-row-no">'+
        '<div id="te-warn" style="background:#FEF3C7;border-radius:10px;padding:11px 15px;margin-bottom:20px;font-size:13px;color:#D97706;">⚠️ 수정 후 교사 승인이 다시 필요합니다.</div>'+
        '<div style="display:flex;gap:10px;">'+
          '<button onclick="submitTreasuryEdit()" style="flex:1;background:#7C3AED;color:white;border:none;padding:14px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">💾 저장</button>'+
          '<button onclick="closeTreasuryEditModal()" style="flex:1;background:#F1F5F9;color:#64748B;border:none;padding:14px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">취소</button>'+
        '</div>'+
      '</div>';
    document.body.appendChild(m);
  }
  $('te-date').value   = date;
  $('te-memo').value   = memo;
  $('te-type').value   = type;
  $('te-amt').value    = amount;
  $('te-row-no').value = rowNo;
  $('te-warn').textContent = _isTeacher
    ? '👑 선생님이 고친 내용은 승인 없이 국고에 바로 반영됩니다.'+(status==='승인'?' (승인된 기록입니다)':'')
    : '⚠️ 수정 후 교사 승인이 다시 필요합니다.';
  $('treasury-edit-modal').style.display = 'flex';
}

function closeTreasuryEditModal(){ var m=$('treasury-edit-modal'); if(m) m.style.display='none'; }

function submitTreasuryEdit(){
  var rowNo=$('te-row-no').value, date=$('te-date').value, memo=$('te-memo').value;
  var type=$('te-type').value, amt=$('te-amt').value;
  if(!date||!memo||!amt) return alert('모든 항목을 입력해 주세요.');
  var targetCC = _cc || _adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading(); closeTreasuryEditModal();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success) refreshTreasuryViews();
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .editTreasuryRecord(targetCC, rowNo, date, memo, type, amt, _isTeacher===true, trChkOf(rowNo));
}

async function deleteTreasuryUI(rowNo){
  var all=(_allTreasuryList||[]).concat(typeof _allTeacherTreasuryList!=='undefined'?(_allTeacherTreasuryList||[]):[]);
  var d=all.find(function(x){ return String(x.rowNo)===String(rowNo); });
  var what = d ? '\n\n'+d.date+' · '+d.memo+' · '+(d.type==='수입'?'+':'-')+Number(d.amount).toLocaleString()+' 머니' : '';
  var extra = d && d.status==='승인' ? '\n\n승인된 기록이라 지우면 국고 잔액도 그만큼 바뀝니다.' : '';
  if(!await uiConfirm('이 국고 기록을 삭제하시겠습니까?'+what+extra)) return;
  var targetCC = _cc || _adminCC;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'🗑️ 삭제 완료':'⚠️ '+r.msg);
      if(r.success) refreshTreasuryViews();
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .deleteTreasuryRecord(targetCC, rowNo, _isTeacher===true, trChkOf(rowNo));
}

async function approveRecordUI(rowNo){
  if(!await uiConfirm('이 기록을 승인하여 국고에 반영하시겠습니까?')) return;
  var targetCC = _adminCC || _cc;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ loadTaxOfficeDashboard(); if($('teacher-treasury-container')) loadTeacherTreasury(); refreshMasterPendingBadges(); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .approveTreasuryRecord(targetCC, rowNo, trChkOf(rowNo));
}

async function rejectRecordUI(rowNo){
  if(!await uiConfirm('이 기록을 반려하시겠습니까?')) return;
  var targetCC = _adminCC || _cc;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ loadTaxOfficeDashboard(); if($('teacher-treasury-container')) loadTeacherTreasury(); refreshMasterPendingBadges(); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .rejectTreasuryRecord(targetCC, rowNo, trChkOf(rowNo));
}

// ── 마스터 대시보드 국고 승인 탭 ──
function loadTeacherTreasury(){
  var targetCC = _adminCC || _cc;
  if(!targetCC) return;
  var container = $('teacher-treasury-container');
  if(container) container.innerHTML = '<div style="text-align:center;padding:40px;color:#aaa;font-family:Pretendard,sans-serif;">⏳ 불러오는 중...</div>';

  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success){ showToast('⚠️ '+r.msg); return; }
      _allTeacherTreasuryList = r.list || [];
      if($('tt-balance')) $('tt-balance').textContent = (r.balance||0).toLocaleString()+' 머니';
      if($('tt-income'))  $('tt-income').textContent  = (r.totalIncome||0).toLocaleString()+' 머니';
      if($('tt-expense')) $('tt-expense').textContent = (r.totalExpense||0).toLocaleString()+' 머니';
      if($('tt-pending')) $('tt-pending').textContent = r.pendingCount||0;
      filterTeacherTreasury();
    })
    .withFailureHandler(function(err){ showToast('⚠️ 오류: '+err.message); })
    .getTreasuryStatus(targetCC);
}

function filterTeacherTreasury(){
  var status = ($('teacher-treasury-filter')||{}).value||'전체';
  var filtered = status==='전체' ? _allTeacherTreasuryList
    : _allTeacherTreasuryList.filter(function(d){ return d.status===status; });
  renderTeacherTreasuryList(filtered);
}

function renderTeacherTreasuryList(list){
  var container = $('teacher-treasury-container');
  var countEl   = $('teacher-treasury-count');
  if(!container) return;
  if(countEl) countEl.textContent = '총 '+list.length+'건';

  if(!list||list.length===0){
    container.innerHTML = '<div style="text-align:center;padding:40px;color:#CBD5E1;font-family:Pretendard,sans-serif;font-size:15px;"><div style="font-size:48px;margin-bottom:12px;">📋</div>기록이 없습니다.</div>';
    return;
  }

  var h = '';
  list.forEach(function(d){
    var isIncome  = d.type==='수입';
    var isPending = d.status==='대기';
    var isApproved= d.status==='승인';
    var topBar    = isPending?'#F59E0B':isApproved?'#10B981':'#EF4444';
    var statusBg  = isPending?'#FEF3C7':isApproved?'#D1FAE5':'#FEE2E2';
    var statusC   = isPending?'#D97706':isApproved?'#059669':'#DC2626';
    var statusLbl = isPending?'⏳ 승인 대기':isApproved?'✅ 승인':'❌ 반려';
    var amtColor  = isIncome?'#10B981':'#EF4444';
    var amtSign   = isIncome?'+':'-';

    h += '<div style="background:#fff;border:1.5px solid #E2E8F0;border-radius:14px;margin-bottom:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.05);font-family:Pretendard,sans-serif;">';
    h += '<div style="background:'+topBar+';height:4px;"></div>';
    h += '<div style="padding:16px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px;">';
    h += '  <div style="flex:1;">';
    h += '    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">';
    h += '      <span style="font-size:12px;color:#94A3B8;font-weight:600;">📆 '+esc(d.date)+'</span>';
    h += '      <span style="background:'+statusBg+';color:'+statusC+';font-size:11px;font-weight:700;padding:3px 10px;border-radius:20px;">'+statusLbl+'</span>';
    h += '    </div>';
    h += '    <div style="font-family:Jua,sans-serif;font-size:18px;color:#1E293B;margin-bottom:3px;">'+esc(d.memo)+'</div>';
    h += '    <div style="font-size:12px;color:#94A3B8;">등록: '+esc(trRegLabel(d.registeredBy))+' &nbsp;|&nbsp; '+(isIncome?'📈 수입':'📉 지출')+'</div>';
    h += '  </div>';
    h += '  <div style="display:flex;align-items:center;gap:10px;">';
    h += '    <div style="text-align:right;">';
    h += '      <div style="font-family:Jua,sans-serif;font-size:22px;color:'+amtColor+';">'+amtSign+Number(d.amount).toLocaleString()+' 머니</div>';
    if(d.processedAt) h += '      <div style="font-size:11px;color:#94A3B8;">'+(isApproved?'승인일':'반려일')+': '+esc(d.processedAt)+'</div>';
    h += '    </div>';
    if(isPending){
      h += '    <button onclick="approveRecordUI('+d.rowNo+')" style="background:#10B981;color:white;border:none;padding:8px 14px;font-size:13px;font-weight:700;border-radius:9px;cursor:pointer;font-family:Pretendard,sans-serif;white-space:nowrap;">✅ 승인</button>';
      h += '    <button onclick="rejectRecordUI('+d.rowNo+')" style="background:#EF4444;color:white;border:none;padding:8px 14px;font-size:13px;font-weight:700;border-radius:9px;cursor:pointer;font-family:Pretendard,sans-serif;white-space:nowrap;">❌ 반려</button>';
    }
    // 교사는 승인된 기록도 수정·삭제 가능
    h += '    <button onclick="editTreasuryByRow('+d.rowNo+')" title="수정" style="background:#F8FAFC;color:#64748B;border:1.5px solid #E2E8F0;padding:7px 11px;font-size:14px;border-radius:9px;cursor:pointer;">✏️</button>';
    h += '    <button onclick="deleteTreasuryUI('+d.rowNo+')" title="삭제" style="background:#FFF5F5;color:#EF4444;border:1.5px solid #FECACA;padding:7px 11px;font-size:14px;border-radius:9px;cursor:pointer;">🗑️</button>';
    h += '  </div>';
    h += '</div></div>';
  });
  container.innerHTML = h;
}

// ============================================================
// 급여 관리 시스템 (직업 급여표 / 퀵 알바비 / 스마트 월급)
// ============================================================
var _salaryJobs   = [];
var _salaryTable  = {};
var _civilServants= '';
var _payrollColumns = null;   // 스마트 월급 수입·지출 항목 (학급마다 서버에 저장. null = 아직 정한 적 없음 → 소득세만)
var _tempColumns  = [];
var _DEFAULT_JOBS = ['국민','은행청장','국세청장','신용등급관리위원장','재산조사국장','부동산 중개인','통계청장','도매상인','경찰서장','증권회사'];

// ── 급여 지급 화면 움직임 (Anime.js) ──
function _reduceMotion(){ return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
function salMotion(targets, dy){
  var list = Array.prototype.slice.call(targets||[]).filter(function(t){ return t && t.nodeType===1; }).slice(0,40);
  if(!window.anime || _reduceMotion() || !list.length) return;
  anime.remove(list);
  anime({
    targets: list, opacity:[0,1], translateY:[dy||10,0],
    duration:480, delay:anime.stagger(35), easing:'cubicBezier(.2,.7,.2,1)',
    complete:function(){ list.forEach(function(t){ t.style.opacity=''; t.style.transform=''; }); }
  });
  // 안전장치: 애니메이션이 멈춰도 내용은 반드시 보이게
  setTimeout(function(){ list.forEach(function(t){ if(Number(getComputedStyle(t).opacity)<1){ anime.remove(t); t.style.opacity=''; t.style.transform=''; } }); }, 1800);
}

function salaryTab(mode, el) {
  ['table','quick','smart','currency','taxuse','settle'].forEach(function(m){
    var t=$('slt-'+m);
    if(t){ t.style.background='transparent'; t.style.color='#64748B'; t.style.boxShadow='none'; }
    var p=$('sal-panel-'+m);
    if(p) p.style.display='none';
  });
  el.style.background='white'; el.style.color='#7C3AED'; el.style.boxShadow='0 2px 8px rgba(0,0,0,0.08)';
  $('sal-panel-'+mode).style.display='block';
  salMotion($('sal-panel-'+mode).children, 12);
  if(window.anime && !_reduceMotion()) anime({ targets: el, scale:[0.94,1], duration:340, easing:'easeOutBack' });
  if(mode==='table') loadSalaryTable();
  if(mode==='quick') refreshPaySels();
  if(mode==='smart') initSmartPayroll();
  if(mode==='taxuse') loadTaxUsage();
  if(mode==='settle') loadMonthSettle();
}

// ── 🏛️ 매달 세금 사용 (서버 getTaxUsage · setTaxUsage) ──
//  월급 지급 실행 때: 걷은 세금 → 국고 수입, 켜진 항목 → 국고 지출 (항목마다 한 달에 한 번)
var _tu={items:[]};
function loadTaxUsage(){
  var box=$('tu-list'); if(!box||!_adminCC) return;
  box.innerHTML='<div class="empty-msg">불러오는 중...</div>';
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success){ box.innerHTML='<div class="empty-msg">불러오지 못했어요: '+esc(r&&r.msg)+'</div>'; return; }
    _tu=r; if(!_tu.items.length) _tu.items=[{name:'학급 파티 적립',amount:500,on:false},{name:'청소 용품 구입',amount:200,on:false}];
    renderTaxUsage();
  }).withFailureHandler(function(e){ box.innerHTML='<div class="empty-msg">오류: '+esc(e.message)+'</div>'; }).getTaxUsage(_adminCC);
}
function renderTaxUsage(){
  var box=$('tu-list'); if(!box) return;
  if($('tu-treasury')) $('tu-treasury').textContent='🏛️ 지금 국고 '+(_tu.treasury==null?'-':Number(_tu.treasury).toLocaleString()+' 머니');
  var p=String(_tu.month||'').split('-');
  box.innerHTML='<div class="tu-row tu-h"><span>사용</span><span>세금 사용 항목</span><span>매달 금액</span><span>'+(p.length===2?(+p[1])+'월':'이번 달')+'</span><span></span></div>'+
    _tu.items.map(function(it,i){
      return '<div class="tu-row'+(it.on?' on':'')+'"><label class="tu-on"><input type="checkbox"'+(it.on?' checked':'')+' onchange="_tu.items['+i+'].on=this.checked;renderTaxUsage()"></label>'+
        '<input class="tu-name" maxlength="30" value="'+esc(it.name)+'" placeholder="예: 학급 파티 적립" oninput="_tu.items['+i+'].name=this.value">'+
        '<span class="tu-amt"><input type="number" min="0" value="'+(Number(it.amount)||0)+'" oninput="_tu.items['+i+'].amount=this.value;tuSum()"> 머니</span>'+
        '<span class="tu-st">'+(it.usedThisMonth?'✅ 사용함':it.on?'⏳ 다음 월급 때':'-')+'</span>'+
        '<button class="tu-x" onclick="_tu.items.splice('+i+',1);renderTaxUsage()" title="빼기">✕</button></div>';
    }).join('')+(_tu.items.length?'':'<div class="empty-msg">항목이 없어요. + 항목 추가를 눌러 주세요.</div>');
  tuSum();
}
function tuSum(){
  var on=_tu.items.filter(function(x){ return x.on; }), s=on.reduce(function(a,x){ return a+(parseInt(x.amount)||0); },0);
  if($('tu-sum')) $('tu-sum').textContent=on.length?'켜진 항목 '+on.length+'개 · 매달 '+s.toLocaleString()+' 머니':'켜진 항목 없음';
}
function tuAdd(){ if(_tu.items.length>=20) return alert('항목은 20개까지 만들 수 있어요.'); _tu.items.push({name:'',amount:0,on:true}); renderTaxUsage(); }
function tuSave(){
  var items=_tu.items.map(function(x){ return {id:x.id||'', name:String(x.name||'').trim(), amount:parseInt(x.amount)||0, on:!!x.on}; });
  if(items.some(function(x){ return !x.name && x.amount; })) return alert('이름이 빈 항목이 있어요. 이름을 적거나 ✕로 빼 주세요.');
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success) return alert((r&&r.msg)||'저장하지 못했어요.');
    showToast('✅ '+String(r.msg).split('\n')[0]); _tu=r; renderTaxUsage();
  }).withFailureHandler(function(e){ alert('오류: '+e.message); }).setTaxUsage(_adminCC, items, _isTeacher===true);
}

// ── 직업 기본 급여표 ──
function loadSalaryTable() {
  if(!_adminCC) return;
  var c=$('salary-table-grid');
  if(c) c.innerHTML='<div style="text-align:center;padding:30px;color:#CBD5E1;grid-column:span 3;">불러오는 중...</div>';
  google.script.run
    .withSuccessHandler(function(r){
      if(r.success){ _salaryTable=r.table||{}; _civilServants=r.civilServants||''; }
      if($('civil-servant-jobs')) $('civil-servant-jobs').value=_civilServants;
      renderSalaryTableUI();
    })
    .getSalaryTable(_adminCC);
}

function renderSalaryTableUI() {
  var c=$('salary-table-grid'); if(!c) return;
  _salaryJobs=_DEFAULT_JOBS.slice();
  for(var job in _salaryTable){ if(_salaryJobs.indexOf(job)===-1) _salaryJobs.push(job); }
  var h='';
  _salaryJobs.forEach(function(job,idx){
    var salary=_salaryTable[job]||0;
    var isDef=_DEFAULT_JOBS.indexOf(job)!==-1;
    h+='<div style="background:white;border:1.5px solid #E2E8F0;border-radius:14px;padding:16px 18px;display:flex;justify-content:space-between;align-items:center;" onmouseover="this.style.borderColor=\'#C7D2FE\'" onmouseout="this.style.borderColor=\'#E2E8F0\'">';
    h+='<span style="font-family:Pretendard,sans-serif;font-size:15px;font-weight:600;color:#4338CA;">'+esc(job)+'</span>';
    h+='<div style="display:flex;align-items:center;gap:8px;">';
    h+='<input type="number" id="salrow-'+idx+'" value="'+salary+'" min="0" style="width:88px;padding:8px 10px;border:2px solid #E2E8F0;border-radius:10px;font-size:15px;font-weight:700;text-align:center;font-family:Pretendard,sans-serif;outline:none;" onfocus="this.style.borderColor=\'#7C3AED\'" onblur="this.style.borderColor=\'#E2E8F0\'">';
    if(!isDef) h+='<button onclick="deleteSalaryJob('+idx+')" style="background:#FFF5F5;color:#EF4444;border:1.5px solid #FECACA;width:34px;height:34px;border-radius:8px;cursor:pointer;font-size:14px;display:flex;align-items:center;justify-content:center;">🗑️</button>';
    h+='</div></div>';
  });
  c.innerHTML=h;
  salMotion(c.children, 10);
}

function addSalaryJob(){
  var name=($('new-job-name').value||'').trim();
  var salary=parseInt($('new-job-salary').value)||0;
  if(!name) return alert('직업명을 입력해 주세요.');
  if(_salaryJobs.indexOf(name)!==-1) return alert('이미 존재하는 직업명입니다.');
  _salaryTable[name]=salary;
  $('new-job-name').value=''; $('new-job-salary').value='';
  renderSalaryTableUI();
  showToast('✅ '+name+' 직업이 추가되었습니다.');
}

async function deleteSalaryJob(idx){
  var job=_salaryJobs[idx];
  if(_DEFAULT_JOBS.indexOf(job)!==-1) return showToast('⚠️ 기본 직업은 삭제할 수 없습니다.');
  if(!await uiConfirm('"'+job+'" 직업을 급여표에서 삭제하시겠습니까?')) return;
  delete _salaryTable[job]; _salaryJobs.splice(idx,1);
  renderSalaryTableUI();
}

function collectSalaryFromUI(){
  var table={};
  _salaryJobs.forEach(function(job,idx){ var el=$('salrow-'+idx); if(el) table[job]=parseInt(el.value)||0; });
  return table;
}

function saveSalaryTable(){
  var table=collectSalaryFromUI();
  var civil=($('civil-servant-jobs')?$('civil-servant-jobs').value:'').trim();
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ _salaryTable=table; _civilServants=civil; }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .setSalaryTable(_adminCC, JSON.stringify(table), civil);
}

// ── 스마트 월급 지급 ──
function getEffectiveCols(){
  return _payrollColumns ? _payrollColumns : [{id:'tax',name:'소득세',type:'deduct',valueType:'rate',rate:10}];
}

var _payrollList = [];   // 스마트 월급 표에 그려진 학생 순서

// ── 소득세 자동 계산: 기본금의 10%. 단, 학생의 총 자산(카드 + 은행 예금)이 5,000 이상이면 20% (소수점은 버림) ──
var INCOME_TAX_RICH_LINE = 5000;
function isIncomeTaxCol(col){
  return !!col && col.type==='deduct' && (col.id==='tax' || String(col.name||'').indexOf('소득세')!==-1);
}
function totalAssetsOf(s){ return s ? (Number(s.card)||0)+(Number(s.bank)||0)+(Number(s.stock)||0) : 0; }  // 카드 + 은행 + 주식 평가액
function incomeTaxRate(s){ return totalAssetsOf(s)>=INCOME_TAX_RICH_LINE ? 0.2 : 0.1; }
function incomeTaxFor(base, s){
  base=Number(base)||0;
  if(base<=0) return 0;
  return Math.floor(base*incomeTaxRate(s));
}
// 기본금을 바꾸면 그 학생의 소득세를 다시 계산한 뒤 실수령액을 고침 (소득세 칸은 손으로 고쳐 쓸 수도 있음)
// 결석을 체크하거나 기본금을 바꾸면 비율(%) 항목도 받을 기본금으로 다시 계산
function onBaseChange(idx){
  var base=payBase(idx);
  getEffectiveCols().forEach(function(col,cidx){
    var el=$('sp-col-'+idx+'-'+cidx); if(!el) return;
    if(isIncomeTaxCol(col)) el.value=incomeTaxFor(base, _payrollList[idx]);
    else if(col.valueType==='rate') el.value=Math.floor(base*(col.rate/100));
  });
  updateNetPay(idx);
}

// ── 🤒 결석 일수(1~5일): 받을 기본금 = 기본금 − (기본금 ÷ 5일 × 결석 일수). 소수점은 버림, 5일 결석이면 0 ──
//  기본금 칸(sp-base)에는 원래 기본금이 그대로 남고, 계산·지급·인쇄는 모두 payBase()를 씀
var _payAbs={};   // 표의 줄 번호 → 결석 일수 (표를 새로 그리면 비움)
function payBase(idx){
  var base=parseInt(($('sp-base-'+idx)||{}).value)||0;
  return Math.floor(base*(5-(_payAbs[idx]||0))/5);
}
function setPayAbs(idx, n){
  if(_payAbs[idx]===n) delete _payAbs[idx]; else _payAbs[idx]=n;   // 같은 숫자를 또 누르면 해제
  onBaseChange(idx);
}
function clearPayAbs(){
  var on=Object.keys(_payAbs); _payAbs={}; on.forEach(function(i){ onBaseChange(Number(i)); });
  showToast('✅ 결석 표시를 모두 지웠어요.');
}
// 결석 단추 색과 '−1,200 → 1,800' 안내를 지금 값으로
function drawPayAbs(idx){
  var n=_payAbs[idx]||0, box=$('sp-abs-'+idx), nt=$('sp-absnote-'+idx);
  if(box) [].forEach.call(box.children,function(b,i){ var on=i+1===n; b.classList.toggle('on',on); b.setAttribute('aria-pressed',on); });
  if(nt){ var full=parseInt(($('sp-base-'+idx)||{}).value)||0, pay=payBase(idx); nt.textContent=n ? '−'+(full-pay).toLocaleString()+' → '+pay.toLocaleString() : ''; }
}

function initSmartPayroll(){
  var c=$('smart-payroll-table');
  // 소득세율이 총 자산(카드+은행)에 따라 달라지므로, 열 때마다 최신 잔액으로 명단을 새로 받아 옴
  if(c && !_stuList.length) c.innerHTML='<div style="text-align:center;padding:40px;color:#94A3B8;">학생 명단을 불러오는 중...</div>';
  google.script.run.withSuccessHandler(function(r){
    if(r && r.success) _stuList=r.list;
    if(!_stuList.length){
      if(c) c.innerHTML='<div style="text-align:center;padding:40px;color:#94A3B8;">등록된 학생이 없습니다. 국민 관리에서 학생을 먼저 추가해 주세요.</div>';
      return;
    }
    // 선생님이 끌어서 정해 둔 학생 순서도 함께 받아 옴
    google.script.run.withSuccessHandler(function(o){
      _studentOrder = (o && o.success && o.order) || [];
      initSmartPayrollDraw();
    }).withFailureHandler(function(){ initSmartPayrollDraw(); }).getStudentOrder(_adminCC);
  }).withFailureHandler(function(){ if(_stuList.length) initSmartPayrollDraw(); }).getStudentList(_adminCC);
}

// ── 학생 순서: 선생님이 정한 순서 → (없는 학생은) 번호순, 0번(선생님)은 항상 맨 아래 ──
var _studentOrder = [];
function sortByClassOrder(list){
  var pos = {}; _studentOrder.forEach(function(s,i){ pos[String(s)] = i; });
  return list.slice().sort(function(a,b){
    var sa=String(a.studentNo), sb=String(b.studentNo);
    if(sa==='0' || sb==='0') return sa==='0' ? (sb==='0'?0:1) : -1;
    var pa = sa in pos ? pos[sa] : null, pb = sb in pos ? pos[sb] : null;
    if(pa!==null && pb!==null) return pa-pb;
    if(pa!==null) return -1;
    if(pb!==null) return 1;
    var na=parseFloat(sa), nb=parseFloat(sb);
    if(!isNaN(na) && !isNaN(nb) && na!==nb) return na-nb;
    return sa<sb?-1:sa>sb?1:0;
  });
}

// ── 스마트 월급 표에서 ⠿ 손잡이를 끌어 학생 순서 바꾸기 (마우스·터치 모두) ──
//  칸 번호(sp-base-0 …)는 그대로 두고 줄만 옮기므로, 입력해 둔 금액은 그대로 유지됨
function payrollDragStart(ev, handle){
  ev.preventDefault();
  var row = handle.closest('tr'), tbody = row.parentNode;
  row.classList.add('sp-dragging');
  if(handle.setPointerCapture && ev.pointerId!==undefined){ try{ handle.setPointerCapture(ev.pointerId); }catch(e){} }
  var move = function(e){
    var y = e.clientY;
    var rows = Array.prototype.filter.call(tbody.children, function(r){ return r!==row && r.getAttribute('data-sno')!=='0'; });
    var before = null;
    for(var i=0;i<rows.length;i++){ var b=rows[i].getBoundingClientRect(); if(y < b.top + b.height/2){ before = rows[i]; break; } }
    var zero = tbody.querySelector('tr[data-sno="0"]');
    tbody.insertBefore(row, before || zero || null);
  };
  var done = false;
  var up = function(e){
    if(done) return; done = true;
    if(e && e.type==='pointerup' && typeof e.clientY==='number') move(e);   // 놓은 자리에 한 번 더 맞춤
    document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true);
    row.classList.remove('sp-dragging');
    if(window.anime) anime({ targets: row, backgroundColor: ['#EDE9FE', '#FFFFFF'], duration: 900, easing: 'easeOutQuad', complete:function(){ row.style.backgroundColor=''; } });
    savePayrollOrder();
  };
  // 손잡이 밖으로 빨리 움직여도 놓치지 않게 문서 전체에서 받음
  document.addEventListener('pointermove', move, true); document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
}
function savePayrollOrder(){
  var order = Array.prototype.map.call(document.querySelectorAll('#smart-payroll-table tbody tr[data-sno]'), function(r){ return r.getAttribute('data-sno'); })
    .filter(function(s){ return s!=='0'; });
  if(order.join(',')===_studentOrder.join(',')) return;
  _studentOrder = order;
  google.script.run.withSuccessHandler(function(r){ showToast(r && r.success ? '↕️ 학생 순서를 저장했어요.' : '⚠️ '+((r&&r.msg)||'순서를 저장하지 못했어요.')); })
    .withFailureHandler(function(e){ alert('순서 저장 오류: '+e.message); })
    .setStudentOrder(_adminCC, JSON.stringify(order));
}
async function resetPayrollOrder(){
  if(!await uiConfirm('학생 순서를 번호순으로 되돌릴까요?\n(0번 선생님은 맨 아래)')) return;
  _studentOrder = [];
  google.script.run.withSuccessHandler(function(r){
    showToast(r && r.success ? '🔢 번호순으로 되돌렸어요.' : '⚠️ '+((r&&r.msg)||'되돌리지 못했어요.'));
    renderSmartPayrollTable();
  }).withFailureHandler(function(e){ alert('오류: '+e.message); }).setStudentOrder(_adminCC, '[]');
}

// 연체 월세 (Code.gs getRentDues) — 월급에서 먼저 갚을 금액을 명세서에 보여 주고 고칠 수 있게
var _rentDues={};
function payrollHasRent(){ return Object.keys(_rentDues).some(function(k){ return (_rentDues[k].due||0)>0; }); }
function initSmartPayrollDraw(){
  // 저장해 둔 수입·지출 항목부터 받음. 못 받으면 항목이 빠진 채 월급이 나가지 않게 표를 그리지 않음
  var bad=function(m){ var c=$('smart-payroll-table'); _payrollList=[]; if(c) c.innerHTML='<div style="text-align:center;padding:40px;color:#B91C1C;">⚠️ 수입·지출 항목을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.<br><small>'+esc(m||'')+'</small></div>'; };
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.success) return bad(r&&r.msg);
    _payrollColumns=r.items; initSmartPayrollDraw1();
  }).withFailureHandler(function(e){ bad(e.message); }).getPayrollItems(_adminCC);
}
function initSmartPayrollDraw1(){
  google.script.run.withSuccessHandler(function(d){ _rentDues=(d&&d.success&&d.dues)||{}; initSmartPayrollDraw2(); })
    .withFailureHandler(function(){ _rentDues={}; initSmartPayrollDraw2(); }).getRentDues(_adminCC);
}
function initSmartPayrollDraw2(){
  if(Object.keys(_salaryTable).length===0){
    google.script.run
      .withSuccessHandler(function(r){
        if(r.success){ _salaryTable=r.table||{}; _civilServants=r.civilServants||''; }
        renderSmartPayrollTable();
      })
      .getSalaryTable(_adminCC);
  } else { renderSmartPayrollTable(); }
}

function renderSmartPayrollTable(){
  var c=$('smart-payroll-table'); if(!c||!_stuList.length) return;
  _payrollList=sortByClassOrder(_stuList);   // ★ 표를 그린 순간의 명단을 따로 기억 (나중에 명단이 새로고침돼도 칸이 어긋나지 않게). 정한 순서 → 번호순, 0번은 맨 아래
  _payAbs={};
  var cols=getEffectiveCols();
  var more=function(t){ return '<details class="sp-more"><summary>자세히 보기</summary><div>'+t+'</div></details>'; };   // 제목 아래 설명은 눌러야 나옴 (칸이 넓어지지 않게)

  var h='<table style="width:100%;border-collapse:collapse;min-width:700px;font-family:Pretendard,sans-serif;">';

  // ── 헤더 행1: 컬럼 제목 ──
  h+='<thead>';
  h+='<tr style="background:#F8FAFC;">';
  h+='<th style="padding:12px 12px;text-align:left;font-size:15px;font-weight:700;color:#475569;border-bottom:2px solid #E2E8F0;white-space:nowrap;">직업</th>';
  h+='<th style="padding:12px 12px;text-align:left;font-size:15px;font-weight:700;color:#475569;border-bottom:2px solid #E2E8F0;white-space:nowrap;">이름</th>';
  h+='<th style="padding:12px 12px;text-align:center;font-size:15px;font-weight:700;color:#C2410C;border-bottom:2px solid #E2E8F0;white-space:nowrap;">🤒 결석 (일)'+more('하루에 기본금의 1/5씩 빼요')+'</th>';
  h+='<th style="padding:12px 12px;text-align:center;font-size:15px;font-weight:700;color:#3B82F6;border-bottom:2px solid #E2E8F0;white-space:nowrap;">기본금 (+)</th>';
  cols.forEach(function(col){
    var cc=col.type==='deduct'?'#EF4444':'#10B981';
    var sign=col.type==='deduct'?'(-)':'(+)';
    var hint=isIncomeTaxCol(col)?more('기본금의 10% · 총 자산(카드+은행+주식) '+INCOME_TAX_RICH_LINE.toLocaleString()+' 머니 이상은 20%'):'';
    h+='<th style="padding:12px 12px;text-align:center;font-size:15px;font-weight:700;color:'+cc+';border-bottom:2px solid #E2E8F0;white-space:nowrap;">'+esc(col.name)+' '+sign+hint+'</th>';
  });
  var hasRent=payrollHasRent();
  if(hasRent) h+='<th style="padding:12px 12px;text-align:center;font-size:15px;font-weight:700;color:#B45309;border-bottom:2px solid #E2E8F0;white-space:nowrap;background:#FFFBEB;">🏠 연체 월세 상환 (-)'+more('연체 중인 학생만 · 월급에서 먼저 갚아요')+'</th>';
  h+='<th style="padding:12px 12px;text-align:center;font-size:15px;font-weight:700;color:#10B981;border-bottom:2px solid #E2E8F0;white-space:nowrap;background:#F0FDF4;">실수령액</th>';
  h+='</tr>';

  // ── 헤더 행2: 일괄 입력 컨트롤 ──
  h+='<tr style="background:#FAFBFF;border-bottom:2px solid #E2E8F0;">';
  h+='<td colspan="2" style="padding:8px 12px;text-align:center;">';
  h+='  <span style="font-size:13px;font-weight:700;color:#64748B;background:#E2E8F0;padding:5px 12px;border-radius:20px;">일괄 입력</span>';
  h+='  <div class="sp-order-tip">⠿ 를 끌어서 순서 바꾸기 · <a href="javascript:void(0)" onclick="resetPayrollOrder()">번호순으로</a></div>';
  h+='</td>';
  h+='<td style="padding:8px 12px;text-align:center;"><button class="sp-abs-clear" onclick="clearPayAbs()">모두 지우기</button></td>';
  // 기본금 일괄
  h+='<td style="padding:10px 12px;text-align:center;">';
  h+='  <div style="display:flex;flex-direction:column;gap:6px;align-items:center;">';
  h+='    <div style="display:flex;gap:6px;align-items:center;">';
  h+='      <input type="number" id="bulk-base" placeholder="금액" min="0" style="width:75px;padding:7px 9px;border:1.5px solid #BFDBFE;border-radius:8px;font-size:14px;text-align:center;font-family:Pretendard,sans-serif;outline:none;">';
  h+='      <button onclick="bulkFillBase()" style="background:#EFF6FF;color:#3B82F6;border:1.5px solid #BFDBFE;padding:7px 12px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">일괄</button>';
  h+='    </div>';
  h+='    <button onclick="applyHobongTable()" style="background:#7C3AED;color:white;border:none;padding:7px 14px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;box-shadow:0 2px 6px rgba(124,58,237,0.25);">✨ 호봉표 적용</button>';
  h+='  </div>';
  h+='</td>';
  // 각 컬럼 일괄
  cols.forEach(function(col,cidx){
    var bc=col.type==='deduct'?'#FECACA':'#A7F3D0';
    var tc=col.type==='deduct'?'#EF4444':'#10B981';
    var bg=col.type==='deduct'?'#FFF5F5':'#F0FDF4';
    h+='<td style="padding:10px 12px;text-align:center;">';
    h+='  <div style="display:flex;gap:6px;align-items:center;justify-content:center;">';
    h+='    <input type="number" id="bulk-col-'+cidx+'" placeholder="금액" min="0" style="width:75px;padding:7px 9px;border:1.5px solid '+bc+';border-radius:8px;font-size:14px;text-align:center;font-family:Pretendard,sans-serif;outline:none;">';
    h+='    <button onclick="bulkFillCol('+cidx+')" style="background:'+bg+';color:'+tc+';border:1.5px solid '+bc+';padding:7px 12px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">일괄</button>';
    h+='  </div>';
    h+='</td>';
  });
  if(hasRent) h+='<td style="background:#FFFBEB;"></td>';
  h+='<td style="background:#F0FDF4;"></td>';
  h+='</tr>';
  h+='</thead>';

  // ── Body: 학생 행 ──
  h+='<tbody>';
  _payrollList.forEach(function(s,idx){
    var base=jobSalary(s.job);
    var netCalc=base;
    var isZero = String(s.studentNo)==='0';
    h+='<tr data-sno="'+esc(s.studentNo)+'" style="border-bottom:1px solid #F1F5F9;" onmouseover="this.style.background=\'#FAFBFF\'" onmouseout="this.style.background=\'white\'">';
    h+='<td style="padding:10px 12px;white-space:nowrap;">';
    h+= isZero ? '<span class="sp-handle off" title="선생님(0번)은 항상 맨 아래예요">📌</span>'
               : '<span class="sp-handle" title="끌어서 순서 바꾸기" onpointerdown="payrollDragStart(event,this)">⠿</span>';
    h+='  <span style="background:#EEF2FF;color:#4338CA;font-size:14px;font-weight:700;padding:5px 12px;border-radius:20px;">'+esc(s.job||'국민')+'</span>';
    h+='</td>';
    h+='<td style="padding:10px 12px;">';
    h+='  <div style="font-size:17px;font-weight:700;color:#1E293B;">'+esc(s.name||'')+'</div>';
    h+='  <div style="font-size:13px;color:#94A3B8;white-space:nowrap;">'+s.studentNo+'번 · 총 자산 '+totalAssetsOf(s).toLocaleString()+(incomeTaxRate(s)>0.1?' <span style="background:#FFE4E6;color:#E11D48;font-size:11px;font-weight:700;padding:1px 7px;border-radius:10px;">소득세 20%</span>':'')+'</div>';
    h+='</td>';
    h+='<td style="padding:10px 12px;text-align:center;">'+(isZero?'<span style="color:#CBD5E1;">-</span>':'<div class="sp-abs" id="sp-abs-'+idx+'" role="group" aria-label="'+esc(s.name||'')+' 결석 일수">'+[1,2,3,4,5].map(function(n){ return '<button type="button" aria-pressed="false" title="'+n+'일 결석" onclick="setPayAbs('+idx+','+n+')">'+n+'</button>'; }).join('')+'</div>')+'</td>';
    h+='<td style="padding:10px 12px;text-align:center;">';
    h+='  <input type="number" id="sp-base-'+idx+'" value="'+base+'" min="0" onchange="onBaseChange('+idx+')"';
    h+='    style="width:90px;padding:9px 10px;border:2px solid #BFDBFE;border-radius:10px;font-size:16px;font-weight:700;text-align:center;color:#3B82F6;font-family:Pretendard,sans-serif;outline:none;">';
    h+='<div class="sp-absnote" id="sp-absnote-'+idx+'"></div></td>';
    cols.forEach(function(col,cidx){
      var cv=isIncomeTaxCol(col)?incomeTaxFor(base,s):(col.valueType==='rate'?Math.floor(base*(col.rate/100)):(col.amount||0));
      if(col.type==='deduct') netCalc-=cv; else netCalc+=cv;
      var bc=col.type==='deduct'?'#FECACA':'#A7F3D0';
      var tc=col.type==='deduct'?'#EF4444':'#10B981';
      h+='<td style="padding:10px 12px;text-align:center;">';
      h+='  <input type="number" id="sp-col-'+idx+'-'+cidx+'" value="'+cv+'" min="0" onchange="updateNetPay('+idx+')"';
      h+='    style="width:90px;padding:9px 10px;border:2px solid '+bc+';border-radius:10px;font-size:16px;font-weight:600;text-align:center;color:'+tc+';font-family:Pretendard,sans-serif;outline:none;">';
      h+='</td>';
    });
    if(hasRent){
      var rd=_rentDues[String(s.studentNo)], due=rd?(rd.due||0):0;
      netCalc-=due;
      h+='<td style="padding:10px 12px;text-align:center;background:#FFFBEB;">';
      h+= due>0 ? '<input type="number" id="sp-rent-'+idx+'" value="'+due+'" min="0" max="'+due+'" onchange="this.value=Math.max(0,Math.min('+due+',parseInt(this.value)||0));updateNetPay('+idx+')" style="width:90px;padding:9px 10px;border:2px solid #FCD34D;border-radius:10px;font-size:16px;font-weight:600;text-align:center;color:#B45309;font-family:Pretendard,sans-serif;outline:none;"><div style="font-size:12px;color:#B45309;margin-top:2px;">'+(rd.plan?'분할 이번 주 몫':'남은 연체 '+Number(rd.total).toLocaleString())+'</div>'
                  : '<span style="color:#CBD5E1;">-</span>';
      h+='</td>';
    }
    h+='<td style="padding:10px 12px;text-align:center;background:#F0FDF4;">';
    h+='  <span id="sp-net-'+idx+'" style="font-family:Jua,sans-serif;font-size:26px;color:'+(netCalc>=0?'#10B981':'#EF4444')+';">'+netCalc.toLocaleString()+'</span>';
    h+='  <div style="font-size:12px;color:#94A3B8;margin-top:2px;">머니</div>';
    h+='</td>';
    h+='</tr>';
  });
  h+='</tbody>';

  // ── Footer: 합계 행 ──
  h+='<tfoot>';
  h+='<tr style="background:linear-gradient(135deg,#1E293B 0%,#334155 100%);">';
  h+='<td colspan="3" style="padding:12px 12px;text-align:center;">';
  h+='  <span style="font-family:Jua,sans-serif;font-size:16px;color:white;">📊 합 계</span>';
  h+='</td>';
  h+='<td style="padding:12px 12px;text-align:center;">';
  h+='  <div style="font-size:12px;color:#94A3B8;margin-bottom:3px;">총 기본금</div>';
  h+='  <div id="total-base" style="font-family:Jua,sans-serif;font-size:20px;color:#93C5FD;">0</div>';
  h+='</td>';
  cols.forEach(function(col,cidx){
    var tc=col.type==='deduct'?'#FCA5A5':'#6EE7B7';
    h+='<td style="padding:12px 12px;text-align:center;">';
    h+='  <div style="font-size:12px;color:#94A3B8;margin-bottom:3px;">'+esc(col.name)+' 합계</div>';
    h+='  <div id="total-col-'+cidx+'" style="font-family:Jua,sans-serif;font-size:20px;color:'+tc+';">0</div>';
    h+='</td>';
  });
  if(hasRent) h+='<td style="padding:12px 12px;text-align:center;"><div style="font-size:12px;color:#94A3B8;margin-bottom:3px;">연체 월세 상환 합계</div><div id="total-rent" style="font-family:Jua,sans-serif;font-size:20px;color:#FCD34D;">0</div></td>';
  h+='<td style="padding:12px 12px;text-align:center;background:rgba(16,185,129,0.15);">';
  h+='  <div style="font-size:12px;color:#6EE7B7;margin-bottom:3px;">총 실수령액</div>';
  h+='  <div id="total-net" style="font-family:Jua,sans-serif;font-size:26px;color:#34D399;">0</div>';
  h+='  <div style="font-size:12px;color:#6EE7B7;margin-top:2px;">머니</div>';
  h+='</td>';
  h+='</tr>';
  h+='</tfoot>';

  h+='</table>';
  c.innerHTML=h;
  updatePayrollTotals();
  salMotion(c.querySelectorAll('tbody tr, tfoot tr'), 8);
}

// 기본금 일괄 입력
function bulkFillBase(){
  var val=parseInt(($('bulk-base')||{}).value)||0;
  _payrollList.forEach(function(s,idx){
    var el=$('sp-base-'+idx);
    if(el){ el.value=val; onBaseChange(idx); }
  });
  showToast('✅ 기본금 '+val.toLocaleString()+' 머니 일괄 입력 완료');
}

// 호봉표 기준으로 직업별 기본금 자동 적용
function applyHobongTable(){
  if(Object.keys(_salaryTable).length===0){
    showToast('⚠️ 급여표를 먼저 저장해 주세요.');
    return;
  }
  _payrollList.forEach(function(s,idx){
    var salary=jobSalary(s.job);
    var el=$('sp-base-'+idx);
    if(el){ el.value=salary; onBaseChange(idx); }
  });
  showToast('✅ 호봉표 기준으로 직업별 기본금이 적용되었습니다.');
}

// 특정 지출/수입 컬럼 일괄 입력
function bulkFillCol(cidx){
  var val=parseInt(($('bulk-col-'+cidx)||{}).value)||0;
  _payrollList.forEach(function(s,idx){
    var el=$('sp-col-'+idx+'-'+cidx);
    if(el){ el.value=val; updateNetPay(idx); }
  });
  var cols=getEffectiveCols();
  var colName=cols[cidx]?cols[cidx].name:'항목';
  showToast('✅ ['+colName+'] '+val.toLocaleString()+' 머니 일괄 입력 완료');
}

function updateNetPay(idx){
  var cols=getEffectiveCols();
  drawPayAbs(idx);
  var net=payBase(idx);
  cols.forEach(function(col,cidx){
    var v=parseInt(($('sp-col-'+idx+'-'+cidx)||{}).value)||0;
    if(col.type==='deduct') net-=v; else net+=v;
  });
  net-=parseInt(($('sp-rent-'+idx)||{}).value)||0;   // 🏠 연체 월세 상환
  var el=$('sp-net-'+idx);
  if(el){ el.textContent=net.toLocaleString(); el.style.color=net>=0?'#10B981':'#EF4444'; }
  updatePayrollTotals(); // ← 이 줄 추가
}

// 합계 행 업데이트
function updatePayrollTotals(){
  var cols=getEffectiveCols();
  var totalBase=0, totalNet=0, totalRent=0;
  var colTotals=cols.map(function(){ return 0; });
  _payrollList.forEach(function(s,idx){
    var base=payBase(idx);
    totalBase+=base;
    var net=base;
    cols.forEach(function(col,cidx){
      var v=parseInt(($('sp-col-'+idx+'-'+cidx)||{}).value)||0;
      colTotals[cidx]+=v;
      if(col.type==='deduct') net-=v; else net+=v;
    });
    var rv=parseInt(($('sp-rent-'+idx)||{}).value)||0; totalRent+=rv; net-=rv;
    totalNet+=net;
  });
  if($('total-base')) $('total-base').textContent=totalBase.toLocaleString();
  cols.forEach(function(col,cidx){
    var el=$('total-col-'+cidx);
    if(el) el.textContent=colTotals[cidx].toLocaleString();
  });
  if($('total-rent')) $('total-rent').textContent=totalRent.toLocaleString();
  if($('total-net')){ $('total-net').textContent=totalNet.toLocaleString(); $('total-net').style.color=totalNet>=0?'#34D399':'#FCA5A5'; }
}

// 전체 선택 / 해제
function toggleAllStudents(){
  var master=$('check-all-header');
  var checked=master?master.checked:false;
  document.querySelectorAll('.stu-check').forEach(function(cb){ cb.checked=checked; });
  stuSelCount();
}

// ── 국민 관리: 이름·직업·코드를 고친 줄은 자동으로 체크, 체크한 학생 한 번에 저장 ──
function stuRowEdited(tr, ev){
  var t=ev && ev.target;
  var cb=tr.querySelector('.stu-check');
  if(t && t!==cb && cb && t.tagName!=='BUTTON'){ cb.checked=true; tr.classList.add('stu-edited'); }
  stuSelCount();
}
function stuSelCount(){
  var n=document.querySelectorAll('#stu-tbody .stu-check:checked').length;
  if($('stu-sel-cnt')) $('stu-sel-cnt').textContent=n;
  document.querySelectorAll('#stu-tbody tr[data-sno]').forEach(function(tr){
    var cb=tr.querySelector('.stu-check'); tr.classList.toggle('stu-picked', !!(cb&&cb.checked));
  });
}
async function doSaveSelected(){
  var items=[], lines=[];
  document.querySelectorAll('#stu-tbody .stu-check:checked').forEach(function(cb){
    var sno=cb.value, old=(_stuList||[]).find(function(s){ return String(s.studentNo)===String(sno); })||{};
    var name=(($('nm-'+sno)||{}).value||'').trim(), job=($('jb-'+sno)||{}).value||'';
    var code=(($('cd-'+sno)||{}).value||'').trim().toUpperCase();
    var codeChanged = !!code && code!==String(old.code||'').toUpperCase();
    items.push({ sno:sno, name:name, job:job, code: codeChanged ? code : '' });
    var diff=[];
    if(name!==(old.name||'')) diff.push('이름 '+(old.name||'(없음)')+' → '+(name||'(없음)'));
    if(job!==(old.job||'')) diff.push('직업 '+(old.job||'국민')+' → '+(job||'국민'));
    if(codeChanged) diff.push('코드 → '+code);
    lines.push(sno+'번 '+(name||old.name||'')+(diff.length?' : '+diff.join(', '):' (바뀐 것 없음)'));
  });
  if(!items.length) return alert('저장할 학생을 체크해 주세요.\n(이름·직업·코드를 고치면 그 줄은 자동으로 체크돼요)');
  var bad=items.filter(function(it){ return it.code && it.code.length<4; });
  if(bad.length) return alert(bad.map(function(it){ return it.sno+'번'; }).join(', ')+': 접속코드는 4자리 이상 적어 주세요.');
  if(!await uiConfirm('[체크한 학생 '+items.length+'명 저장]\n\n'+lines.slice(0,15).join('\n')+(lines.length>15?'\n… 외 '+(lines.length-15)+'명':'')+'\n\n이대로 저장할까요?')) return;
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    if(!r||!r.success) return alert((r&&r.msg)||'저장하지 못했어요.');
    showToast('✅ '+r.msg);
    var h=$('check-all-header'); if(h) h.checked=false;
    loadList();
  }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); })
  .bulkUpdateStudents(_adminCC, JSON.stringify(items));
}

// 선택 학생 일괄 삭제
async function doDelSelected(){
  var selected=[];
  document.querySelectorAll('.stu-check:checked').forEach(function(cb){ selected.push(cb.value); });
  if(!selected.length) return alert('삭제할 학생을 선택해 주세요.');
  var c=await confirmStudentLeave(selected); if(!c) return;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'🗑️ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ var h=$('check-all-header'); if(h) h.checked=false; loadList(); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .bulkDeleteStudents(_adminCC, selected, c.toTreasury);
}

// 접속 코드 직접 저장
function doUpdateCode(sno){
  var el=$('cd-'+sno); if(!el) return;
  var code=el.value.trim().toUpperCase();
  if(!code||code.length<4) return alert('코드는 4자리 이상 입력해 주세요.');
  google.script.run
    .withSuccessHandler(function(r){
      showToast(r.success?'✅ '+sno+'번 코드 저장: '+r.code:'⚠️ '+r.msg);
      if(r.success&&el) el.value=r.code;
    })
    .updateStudentCode(_adminCC, sno, code);
}

async function resetSmartPayroll(){
  if(!await uiConfirm('모든 입력값을 급여표 기준으로 초기화하시겠습니까?')) return;
  renderSmartPayrollTable(); showToast('✅ 초기화 완료');
}

async function executeSmartPayrollUI(){
  if(!_payrollList.length) return alert('학생 목록이 없습니다. 급여 지급 탭을 다시 열어 주세요.');
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur(); // 입력 중인 칸 값 확정
  var cols=getEffectiveCols();
  var payroll=[], lines=[], total=0;
  var taxTotal=0;
  _payrollList.forEach(function(s,idx){
    var baseEl=$('sp-base-'+idx); if(!baseEl) return;
    var net=payBase(idx), tax=0, abs=_payAbs[idx]||0;
    cols.forEach(function(col,cidx){
      var v=parseInt(($('sp-col-'+idx+'-'+cidx)||{}).value)||0;
      if(col.type==='deduct'){ net-=v; tax+=v; } else net+=v;
    });
    if(net===0) return;   // 0 머니는 지급하지 않음 (내역에 빈 기록이 쌓이지 않게)
    // 🏠 연체 월세: 월급(net)을 넣은 뒤 이 금액만큼 먼저 갚음 → 카드에 남는 돈 = net - rent
    var rentEl=$('sp-rent-'+idx), rent=rentEl?Math.max(0,parseInt(rentEl.value)||0):0;
    payroll.push({studentNo:String(s.studentNo), netPay:net, rentRepay: rentEl?rent:undefined, tax:tax, absent:abs||undefined});   // tax: 🏛️ 국고로 가는 세금
    taxTotal+=tax;
    lines.push(s.studentNo+'번 '+(s.name||'')+' : '+(net-rent>0?'+':'')+(net-rent).toLocaleString()+' 머니'+(abs?' (🤒 결석 '+abs+'일)':'')+(rent?' (🏠 연체 월세 '+rent.toLocaleString()+' 먼저 갚음)':''));
    total+=net-rent;
  });
  if(!payroll.length) return alert('지급할 금액이 없습니다.\n기본급이나 항목 금액을 입력해 주세요.');
  var preview=lines.slice(0,12).join('\n')+(lines.length>12?'\n… 외 '+(lines.length-12)+'명':'');
  if(!await uiConfirm('[스마트 월급 지급]\n\n'+preview+'\n\n총 '+payroll.length+'명 · 합계 '+total.toLocaleString()+' 머니'+(taxTotal?'\n🏛️ 걷는 세금 '+taxTotal.toLocaleString()+' 머니 → 국고 (켜 둔 매달 세금 사용 항목은 국고에서 빠져나가요)':'')+'\n카드로 입금할까요?')) return;
  var btn=$('sp-run-btn'); if(btn) btn.disabled=true;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading(); if(btn) btn.disabled=false;
      if(!r || !r.success){ alert('⚠️ 지급하지 못했습니다.\n\n'+((r&&r.msg)||'알 수 없는 오류')); return; }
      showToast('✅ '+r.msg, 4000);
      try { payrollDoneFlash(); } catch(e) { console.warn(e); }
      setTimeout(function(){ alert('✅ 급여 지급 완료!\n\n'+preview+'\n\n'+r.msg+'\n국민 관리에서 카드 잔액을 확인할 수 있어요.'); }, 60);
      loadList();
      if(_teacherAcc && payroll.some(function(p){ return isTeacherSno(p.studentNo); }))
        ensureTeacherAccountFor(_adminCC);   // 선생님(0번) 잔액 화면도 새로고침
    })
    .withFailureHandler(function(err){ hideLoading(); if(btn) btn.disabled=false; alert('⚠️ 지급 중 오류가 났습니다.\n\n'+err.message); })
    .executeSmartPayroll(_adminCC, JSON.stringify(payroll));
}

// 지급 완료 후 실수령액 칸이 반짝 + 통통
function payrollDoneFlash(){
  var nets=document.querySelectorAll('[id^="sp-net-"]');
  if(window.anime){
    anime({ targets: nets, scale:[1,1.25,1], duration:700, delay:anime.stagger(40), easing:'easeOutBack' });
  }
  nets.forEach(function(el){
    var td=el.closest('td'); if(!td) return;
    td.style.transition='background-color .6s'; td.style.backgroundColor='#BBF7D0';
    setTimeout(function(){ td.style.backgroundColor=''; },900);
  });
}

// ── 항목 설정 모달 ──
function openColumnSettings(){
  if(!$('col-modal')){
    var m=document.createElement('div');
    m.id='col-modal';
    m.style.cssText='display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.55);z-index:99999;justify-content:center;align-items:center;';
    m.innerHTML=
      '<div style="background:#fff;border-radius:22px;padding:36px;width:90%;max-width:560px;font-family:Pretendard,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,0.2);max-height:88vh;overflow-y:auto;">'+
        '<div style="font-family:Jua,sans-serif;font-size:22px;color:#1E293B;margin-bottom:4px;">⚙️ 수입 / 지출 항목 설정</div>'+
        '<div style="font-size:13px;color:#94A3B8;margin-bottom:18px;">스마트 월급 지급 시 적용할 항목을 설정하세요.</div>'+
        '<div id="col-settings-list" style="margin-bottom:14px;"></div>'+
        '<div style="background:#F8FAFC;border:1.5px dashed #CBD5E1;border-radius:12px;padding:18px;margin-bottom:20px;">'+
          '<div style="font-size:13px;font-weight:700;color:#475569;margin-bottom:12px;">새 항목 추가</div>'+
          '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">'+
            '<div><div style="font-size:11px;color:#94A3B8;margin-bottom:4px;">항목명</div><input id="nc-name" type="text" placeholder="급식비" style="padding:9px 12px;border:1.5px solid #E2E8F0;border-radius:9px;font-size:13px;font-family:Pretendard,sans-serif;outline:none;width:100px;"></div>'+
            '<div><div style="font-size:11px;color:#94A3B8;margin-bottom:4px;">유형</div><select id="nc-type" style="padding:9px 12px;border:1.5px solid #E2E8F0;border-radius:9px;font-size:13px;font-family:Pretendard,sans-serif;outline:none;"><option value="deduct">지출 (-)</option><option value="income">수입 (+)</option></select></div>'+
            '<div><div style="font-size:11px;color:#94A3B8;margin-bottom:4px;">값 유형</div><select id="nc-vtype" onchange="toggleColValInput()" style="padding:9px 12px;border:1.5px solid #E2E8F0;border-radius:9px;font-size:13px;font-family:Pretendard,sans-serif;outline:none;"><option value="rate">비율 (%)</option><option value="fixed">고정액</option><option value="individual">개별 입력</option></select></div>'+
            '<div id="nc-val-wrap"><div style="font-size:11px;color:#94A3B8;margin-bottom:4px;">값</div><input id="nc-val" type="number" placeholder="10" style="padding:9px 10px;border:1.5px solid #E2E8F0;border-radius:9px;font-size:13px;font-family:Pretendard,sans-serif;outline:none;width:70px;"></div>'+
            '<button onclick="addColSetting()" style="background:#7C3AED;color:white;border:none;padding:9px 16px;border-radius:9px;font-size:13px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;margin-top:16px;">+ 추가</button>'+
          '</div>'+
        '</div>'+
        '<div style="display:flex;gap:10px;">'+
          '<button onclick="applyColSettings()" style="flex:1;background:#7C3AED;color:white;border:none;padding:13px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">✅ 적용</button>'+
          '<button onclick="closeColModal()" style="flex:1;background:#F1F5F9;color:#64748B;border:none;padding:13px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">취소</button>'+
        '</div>'+
      '</div>';
    document.body.appendChild(m);
  }
  _tempColumns=JSON.parse(JSON.stringify(getEffectiveCols()));
  renderColList();
  $('col-modal').style.display='flex';
}

function closeColModal(){ var m=$('col-modal'); if(m) m.style.display='none'; }

function toggleColValInput(){
  var vt=$('nc-vtype').value;
  var w=$('nc-val-wrap');
  if(w) w.style.display=vt==='individual'?'none':'block';
}

function renderColList(){
  var c=$('col-settings-list'); if(!c) return;
  if(!_tempColumns.length){ c.innerHTML='<div style="text-align:center;padding:15px;color:#CBD5E1;font-size:13px;">항목이 없습니다. 아래에서 추가하세요.</div>'; return; }
  var h='';
  _tempColumns.forEach(function(col,idx){
    var tc=col.type==='deduct'?'#EF4444':'#10B981';
    var tl=col.type==='deduct'?'지출 (-)':'수입 (+)';
    var vl=col.valueType==='rate'?col.rate+'%':col.valueType==='fixed'?col.amount+' 머니':'개별입력';
    h+='<div style="background:#F8FAFC;border:1.5px solid #E2E8F0;border-radius:11px;padding:13px 16px;margin-bottom:9px;display:flex;justify-content:space-between;align-items:center;">';
    h+='<div><div style="font-size:14px;font-weight:700;color:#1E293B;">'+esc(col.name)+'</div>';
    h+='<div style="font-size:12px;color:'+tc+';margin-top:2px;">'+tl+' · '+vl+'</div></div>';
    h+='<button onclick="removeColSetting('+idx+')" style="background:#FFF5F5;color:#EF4444;border:1.5px solid #FECACA;padding:6px 10px;border-radius:8px;cursor:pointer;font-size:13px;">🗑️</button>';
    h+='</div>';
  });
  c.innerHTML=h;
}

function removeColSetting(idx){ _tempColumns.splice(idx,1); renderColList(); }

function addColSetting(){
  var name=($('nc-name').value||'').trim();
  var type=$('nc-type').value;
  var vtype=$('nc-vtype').value;
  var val=parseInt($('nc-val').value)||0;
  if(!name) return alert('항목명을 입력해 주세요.');
  var col={id:'col_'+Date.now(),name:name,type:type,valueType:vtype};
  if(vtype==='rate') col.rate=val;
  if(vtype==='fixed') col.amount=val;
  _tempColumns.push(col);
  $('nc-name').value=''; $('nc-val').value='';
  renderColList();
}

function applyColSettings(){
  var list=_tempColumns.slice();
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    if(!r||!r.success) return alert((r&&r.msg)||'항목을 저장하지 못했어요.');
    _payrollColumns=r.items;
    closeColModal();
    renderSmartPayrollTable();
    showToast('✅ '+r.msg);
  }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); }).setPayrollItems(_adminCC, JSON.stringify(list), _isTeacher===true);
}

// ============================================================
// 교사(마스터) 본인 계정 — 학생번호 0번, 직업 대통령
// 학급에 들어오면 자동으로 만들어지고 학생 명단·지급·구매 목록에 함께 나옵니다.
// ============================================================
var TEACHER_SNO = '0';
var _teacherAcc = null;
var _testStudentCode = '';   // (예전 테스트 계정 기능 삭제 — 다른 코드 호환용으로 이름만 남김)
var _testStudentNo   = '';

function isTeacherSno(sno){ return String(sno) === TEACHER_SNO; }

// 선생님이 직접 구매할 때 쓰는 학생번호 (학생이면 본인 번호)
function buyerSno(){ return _sno || (_isTeacher ? TEACHER_SNO : ''); }

function ensureTeacherAccountFor(classCode, teacherName){
  if(!classCode) return;
  google.script.run
    .withSuccessHandler(function(r){
      if(!r || !r.success) return;
      _teacherAcc = r;
      if(_isTeacher && !_sno){
        initStudentWallet(r);
        loadTx(classCode, TEACHER_SNO, 's-tx-tbody', 's-tx-cnt');
        if($('my-job-label')) $('my-job-label').innerText = '선생님 (마스터) · ' + (r.job || '대통령');
      }
      if(r.created){
        showToast('👑 선생님 계정(0번, 대통령)이 학생 명단에 추가되었습니다.');
        loadList();
      }
    })
    .withFailureHandler(function(){})
    .ensureTeacherAccount(classCode, teacherName || '');
}

// ============================================================
// 도매상인 패널
// ============================================================
var _wsItemsData = [];
var _wsSalesData = [];
var _wsCorpTaxAccrued = 0;

function initWholesalePanel(){
  // ★ 판매 기록 탭이 제일 먼저 나오도록
  wsTab('sales', $('ws-tab-sales'));
}

function wsTab(mode, el){
  ['sales','items','stock','stats'].forEach(function(m){
    var t=$('ws-tab-'+m);
    if(t){ t.style.color='#64748B'; t.style.borderBottomColor='transparent'; }
    var p=$('ws-panel-'+m); if(p) p.style.display='none';
  });
  if(el){ el.style.color='#7C3AED'; el.style.borderBottomColor='#7C3AED'; }
  var panel=$('ws-panel-'+mode); if(panel) panel.style.display='block';
  if(mode==='sales'){ loadWsItems(); loadWsSales(); }
  if(mode==='items') loadWsItems();
  if(mode==='stock') loadStockRequests();
  if(mode==='stats') loadWsStats();
}

// ── 상품 목록 불러오기 ──
function loadWsItems(){
  var targetCC  = _cc||_adminCC;
  var targetSno = _sno||_testStudentNo||'';
  google.script.run
    .withSuccessHandler(function(r){ _wsItemsData=r.success?r.list:[]; renderWsItemsList(); })
    .getWholesaleItems(targetCC, targetSno);
}

function renderWsItemsList(){
  var c=$('ws-items-list'); if(!c) return;
  if(!_wsItemsData.length){ c.innerHTML='<div class="empty-msg">등록된 상품이 없습니다.</div>'; return; }
  var h='<div class="ws-edit-tip">✏️ 상품명 · 내용 · 가격 · 재고를 고친 뒤 그 줄의 💾를 누르면 저장돼요. 내용은 판매 목록 PDF에 나와요.</div>';
  h+='<div class="stw"><table class="stb ws-edit-tb"><thead><tr><th>상품명</th><th>내용</th><th>가격</th><th>재고</th><th>판매수</th><th>관리</th></tr></thead><tbody>';
  _wsItemsData.forEach(function(item,idx){
    if(item.coupon){   // 🎟️ 신용 구제 쿠폰: 선생님이 신용 관리에서 켜고 끔 (재고 무한)
      h+='<tr class="ws-coupon-row"><td style="font-weight:700;color:#9A3412;">'+esc(item.name)+'</td><td style="font-size:12px;color:#B45309;">'+esc(item.note||'')+'</td>';
      h+='<td style="color:#7C3AED;font-weight:700;">'+Number(item.price).toLocaleString()+' 머니</td><td><b>♾️ 무한</b></td>';
      h+='<td style="color:var(--green);font-weight:600;">'+item.sold+'개</td><td style="font-size:12px;color:var(--gray);">선생님이 신용 관리에서<br>켜고 꺼요</td></tr>';
      return;
    }
    h+='<tr>';
    h+='<td><input class="ws-in" id="ws-name-edit-'+idx+'" maxlength="30" value="'+esc(item.name)+'"></td>';
    h+='<td><textarea class="ws-in ws-desc" id="ws-desc-edit-'+idx+'" rows="2" maxlength="120" placeholder="예: 바삭하고 달콤한 초코 과자">'+esc(item.desc||'')+'</textarea></td>';
    h+='<td><input class="ws-in ws-num" type="number" min="0" id="ws-price-edit-'+idx+'" value="'+item.basePrice+'">'+(item.price!==item.basePrice?'<div class="nw-mark">📰 지금 '+item.price.toLocaleString()+'</div>':'')+'</td>';
    h+='<td><input class="ws-in ws-num" type="number" id="ws-stock-edit-'+idx+'" value="'+item.stock+'" min="0"></td>';
    h+='<td style="color:var(--green);font-weight:600;">'+item.sold+'개</td>';
    h+='<td style="display:flex;gap:4px;">';
    h+='<button class="btn btn-sm" style="background:#EFF6FF;color:var(--blue);box-shadow:none;border:1px solid #BFDBFE;" onclick="doUpdateWsStock('+idx+')" title="저장"><i class="fa-solid fa-floppy-disk"></i></button>';
    h+='<button class="btn btn-sm btn-red" onclick="doDeleteWsItem('+idx+')" title="삭제"><i class="fa-solid fa-trash"></i></button>';
    h+='</td></tr>';
  });
  h+='</tbody></table></div>';
  c.innerHTML=h;
}

function doAddWsItem(){
  var name  = ($('ws-reg-name') ||{}).value||'';
  var price = ($('ws-reg-price')||{}).value||'';
  var stock = ($('ws-reg-stock')||{}).value||'0';
  var desc  = ($('ws-reg-desc') ||{}).value||'';
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  if(!name.trim()||!price) return alert('상품명과 가격을 입력해 주세요.');
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading(); showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ $('ws-reg-name').value=''; $('ws-reg-price').value=''; $('ws-reg-stock').value='0'; if($('ws-reg-desc')) $('ws-reg-desc').value=''; loadWsItems(); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .addWholesaleItemBackend(targetCC, targetSno, name.trim(), price, stock, desc);
}

function doUpdateWsStock(idx){
  var item=_wsItemsData[idx]; if(!item) return;
  var el=$('ws-stock-edit-'+idx); if(!el) return;
  var v=function(id){ return ($(id+idx)||{}).value; };
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  if(!String(v('ws-name-edit-')||'').trim()) return alert('상품명을 적어 주세요.');
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){ hideLoading(); if(!r.success) return alert(r.msg); showToast('✅ '+r.msg); loadWsItems(); })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .updateWholesaleItemInfo(targetCC, targetSno, item.rowNo, v('ws-name-edit-'), v('ws-price-edit-'), v('ws-desc-edit-'), el.value, item.chk);
}

async function doDeleteWsItem(idx){
  var item=_wsItemsData[idx]; if(!item) return;
  if(!await uiConfirm('"'+item.name+'" 상품을 삭제하시겠습니까?')) return;
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){ hideLoading(); showToast(r.success?'🗑️ '+r.msg:'⚠️ '+r.msg); if(r.success) loadWsItems(); })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .deleteWholesaleItem(targetCC, targetSno, item.rowNo, item.chk);
}

// ── 구매자 선택 모달 ──
function openWsBuyerSelect(){
  if(!$('ws-buyer-modal')){
    var m=document.createElement('div');
    m.id='ws-buyer-modal';
    m.style.cssText='display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.55);z-index:99999;justify-content:center;align-items:center;';
    m.innerHTML='<div style="background:#fff;border-radius:22px;padding:30px;width:90%;max-width:420px;font-family:Pretendard,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,0.2);">'+
      '<div style="font-family:Jua,sans-serif;font-size:20px;color:#1E293B;margin-bottom:14px;">👤 구매자 선택</div>'+
      '<input id="ws-buyer-search" type="text" placeholder="이름 또는 번호로 검색..." oninput="filterWsBuyers()" style="width:100%;padding:11px 14px;border:1.5px solid #E2E8F0;border-radius:11px;font-size:14px;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;margin-bottom:10px;">'+
      '<div id="ws-buyer-list" style="max-height:300px;overflow-y:auto;"></div>'+
      '<button onclick="closeWsBuyerModal()" style="width:100%;margin-top:12px;background:#F1F5F9;color:#64748B;border:none;padding:12px;border-radius:12px;font-size:14px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">닫기</button>'+
      '</div>';
    document.body.appendChild(m);
  }
  renderWsBuyerList(_stuList);
  if($('ws-buyer-search')) $('ws-buyer-search').value='';
  $('ws-buyer-modal').style.display='flex';
  // 카드 잔액이 최신이어야 인플레이션 가격을 맞게 보여 줄 수 있으므로 명단을 새로 받아 옴
  google.script.run.withSuccessHandler(function(r){
    if(r && r.success){ _stuList=r.list; filterWsBuyers(); }
  }).getStudentList(_cc||_adminCC);
}

// ★ 도매상 인플레이션 (Code.gs calcWholesaleInflation 과 같은 계산)
//   카드 잔액 5,000 이상이면 정가의 1.5배. 한 개씩 차례로 계산해서 5,000 아래로 내려가면 다음 물건부터 정가
var WS_INFLATION_LINE=5000, WS_INFLATION_RATE=1.5;
function calcWsInflation(card, price, qty){
  var bal=Number(card)||0, total=0, inflated=0;
  for(var u=0;u<qty;u++){
    var p=price;
    if(bal>=WS_INFLATION_LINE){ p=Math.round(price*WS_INFLATION_RATE); inflated++; }
    total+=p; bal-=p;
  }
  return {total:total, inflated:inflated};
}
function wsBuyerCard(){
  var sno=String(($('ws-buyer-no')||{}).value||'');
  var s=sno&&_stuList.find(function(x){ return String(x.studentNo)===sno; });
  return s?(Number(s.card)||0):null;
}
function closeWsBuyerModal(){ var m=$('ws-buyer-modal'); if(m) m.style.display='none'; }

function renderWsBuyerList(list){
  var c=$('ws-buyer-list'); if(!c) return;
  var targetSno=String(_sno||_testStudentNo||'');
  var h='';
  list.forEach(function(s){
    if(String(s.studentNo)===targetSno) return;
    h+='<div onclick="selectWsBuyer(\''+s.studentNo+'\',\''+escJs(s.name||'')+'\')" '+
      'style="padding:12px 14px;border:1.5px solid #E2E8F0;border-radius:11px;margin-bottom:7px;cursor:pointer;display:flex;align-items:center;gap:10px;" '+
      'onmouseover="this.style.background=\'#F5F3FF\'" onmouseout="this.style.background=\'white\'">';
    h+='<span class="no-bdg">'+s.studentNo+'</span>';
    h+='<span style="font-size:15px;font-weight:600;color:#1E293B;flex:1;">'+esc(s.name||'')+'</span>';
    h+='<span style="font-size:12px;color:#94A3B8;">💳 '+Number(s.card||0).toLocaleString()+'</span>';
    h+='</div>';
  });
  c.innerHTML=h||'<div class="empty-msg">학생이 없습니다.</div>';
}

function filterWsBuyers(){
  var kw=(($('ws-buyer-search')||{}).value||'').trim().toLowerCase();
  var filtered=kw?_stuList.filter(function(s){ return (s.name||'').toLowerCase().indexOf(kw)!==-1||String(s.studentNo).indexOf(kw)!==-1; }):_stuList;
  renderWsBuyerList(filtered);
}

function selectWsBuyer(sno, name){
  if($('ws-buyer-no')) $('ws-buyer-no').value=sno;
  if($('ws-buyer-label')){ $('ws-buyer-label').textContent=sno+'번 '+name; $('ws-buyer-label').style.color='#1E293B'; }
  calcWsTotal();
  closeWsBuyerModal();
}

// ── 상품 선택 모달 ──
function openWsItemSelect(){
  if(!$('ws-item-sel-modal')){
    var m=document.createElement('div');
    m.id='ws-item-sel-modal';
    m.style.cssText='display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.55);z-index:99999;justify-content:center;align-items:center;';
    m.innerHTML='<div style="background:#fff;border-radius:22px;padding:30px;width:90%;max-width:420px;font-family:Pretendard,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,0.2);">'+
      '<div style="font-family:Jua,sans-serif;font-size:20px;color:#1E293B;margin-bottom:14px;">📦 판매 물건 선택</div>'+
      '<input id="ws-item-search" type="text" placeholder="상품명으로 검색..." oninput="filterWsItemSel()" style="width:100%;padding:11px 14px;border:1.5px solid #E2E8F0;border-radius:11px;font-size:14px;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;margin-bottom:10px;">'+
      '<div id="ws-item-sel-list" style="max-height:300px;overflow-y:auto;"></div>'+
      '<button onclick="closeWsItemModal()" style="width:100%;margin-top:12px;background:#F1F5F9;color:#64748B;border:none;padding:12px;border-radius:12px;font-size:14px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">닫기</button>'+
      '</div>';
    document.body.appendChild(m);
  }
  renderWsItemSelList(_wsItemsData);
  if($('ws-item-search')) $('ws-item-search').value='';
  $('ws-item-sel-modal').style.display='flex';
}
function closeWsItemModal(){ var m=$('ws-item-sel-modal'); if(m) m.style.display='none'; }

function renderWsItemSelList(list){
  var c=$('ws-item-sel-list'); if(!c) return;
  var h='';
  list.forEach(function(item){
    var sBg=item.stock>0?'#ECFDF5':'#FFF5F5';
    var sC =item.stock>0?'#059669':'#EF4444';
    var sTxt=item.unlimited?'재고 ♾️ 무한':'재고 '+item.stock+'개';
    h+='<div onclick="selectWsItem(\''+escJs(item.name)+'\','+item.price+','+item.stock+')" '+
      'style="padding:12px 14px;border:1.5px solid #E2E8F0;border-radius:11px;margin-bottom:7px;cursor:pointer;display:flex;align-items:center;gap:10px;" '+
      'onmouseover="this.style.background=\'#F5F3FF\'" onmouseout="this.style.background=\'white\'">';
    h+='<div style="flex:1;">';
    h+='<div style="font-size:15px;font-weight:700;color:#1E293B;">'+esc(item.name)+'</div>';
    h+='<div style="font-size:13px;color:#7C3AED;font-weight:700;margin-top:2px;">'+Number(item.price).toLocaleString()+' 머니</div>';
    h+=(item.coupon?'<div style="font-size:12px;color:#B45309;margin-top:2px;">'+esc(item.note||'')+'</div>':'')+'</div>';
    h+='<span style="background:'+sBg+';color:'+sC+';font-size:12px;font-weight:700;padding:4px 10px;border-radius:20px;white-space:nowrap;">'+sTxt+'</span>';
    h+='</div>';
  });
  c.innerHTML=h||'<div class="empty-msg">상품 등록/재고 탭에서 먼저 상품을 등록하세요.</div>';
}

function filterWsItemSel(){
  var kw=(($('ws-item-search')||{}).value||'').trim().toLowerCase();
  var filtered=kw?_wsItemsData.filter(function(i){ return (i.name||'').toLowerCase().indexOf(kw)!==-1; }):_wsItemsData;
  renderWsItemSelList(filtered);
}

function selectWsItem(name, price, stock){
  if($('ws-sale-item-name'))  $('ws-sale-item-name').value=name;
  if($('ws-sale-item-price')) $('ws-sale-item-price').value=price;
  if($('ws-sale-item-label')){ $('ws-sale-item-label').textContent=name; $('ws-sale-item-label').style.color='#1E293B'; }
  if($('ws-unit-price-label')) $('ws-unit-price-label').textContent=Number(price).toLocaleString()+' 머니';
  if(name==='🎟️ 신용 구제 쿠폰' && $('ws-qty')){ $('ws-qty').value='1'; showToast('🎟️ 신용 구제 쿠폰은 한 사람에게 1개만 팔아요. 신용 점수가 기준 미만인 학생만 살 수 있어요.', 3500); }
  calcWsTotal();
  closeWsItemModal();
}

function calcWsTotal(){
  var price=parseInt(($('ws-sale-item-price')||{}).value)||0;
  var qty  =parseInt(($('ws-qty')||{}).value)||0;
  var card=wsBuyerCard();
  var infl=card===null?{total:price*qty,inflated:0}:calcWsInflation(card,price,qty);
  var total=infl.total;
  if($('ws-total-label')) $('ws-total-label').textContent=total>0?total.toLocaleString()+' 머니':'- 머니';
  var note=$('ws-infl-note');
  if(note){
    if(total>0 && infl.inflated>0){
      note.innerHTML='📈 <b>인플레이션 적용</b> · 구매자 카드 잔액 '+card.toLocaleString()+' 머니 (5,000 머니 이상)<br>'+
        infl.inflated+'개는 정가의 1.5배('+Math.round(price*WS_INFLATION_RATE).toLocaleString()+' 머니)'+
        (infl.inflated<qty?', 나머지 '+(qty-infl.inflated)+'개는 정가('+price.toLocaleString()+' 머니)':'')+'로 계산했어요.';
      note.style.display='block';
    } else note.style.display='none';
  }
}

// ── 판매 저장 ──
async function doWsSale(){
  var targetCC  = _cc || _adminCC;
  var targetSno = _sno || _testStudentNo || ''; // ★ 비어있으면 교사 모드

  var buyerNo   = ($('ws-buyer-no')        ||{}).value||'';
  var itemName  = ($('ws-sale-item-name')  ||{}).value||'';
  var unitPrice = parseInt(($('ws-sale-item-price')||{}).value)||0;
  var qty       = parseInt(($('ws-qty')    ||{}).value)||0;

  if(!buyerNo)   return alert('구매자를 선택해 주세요.');
  if(!itemName)  return alert('판매 물건을 선택해 주세요.');
  if(qty <= 0)   return alert('수량을 입력해 주세요.');
  if(!unitPrice) return alert('상품 가격이 올바르지 않습니다. 물건을 다시 선택해 주세요.');

  var card       = wsBuyerCard();
  var infl       = card===null ? {total:unitPrice*qty, inflated:0} : calcWsInflation(card, unitPrice, qty);
  var total      = infl.total;
  var inflLine   = infl.inflated>0 ? '\n📈 인플레이션: '+infl.inflated+'개는 1.5배 가격 (카드 5,000 머니 이상)' : '';
  var buyerLabel = ($('ws-buyer-label')||{}).textContent || '';
  var sellerLabel= targetSno ? targetSno+'번' : '교사(마스터)';

  if(!await uiConfirm(
    '[판매 확인]\n\n판매자: '+sellerLabel+
    '\n구매자: '+buyerLabel+
    '\n상품: '+itemName+' × '+qty+'개'+
    '\n금액: '+total.toLocaleString()+' 머니'+inflLine+
    '\n결제: 통장이체\n\n진행하시겠습니까?'
  )) return;

  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success ? '✅ '+r.msg : '⚠️ '+r.msg, 3500);
      if(r.success){
        if($('ws-buyer-no'))        $('ws-buyer-no').value='';
        if($('ws-buyer-label'))     { $('ws-buyer-label').textContent='구매자 이름 검색 및 선택'; $('ws-buyer-label').style.color='#94A3B8'; }
        if($('ws-sale-item-name'))  $('ws-sale-item-name').value='';
        if($('ws-sale-item-price')) $('ws-sale-item-price').value='0';
        if($('ws-sale-item-label')){ $('ws-sale-item-label').textContent='판매 물건 검색 및 선택'; $('ws-sale-item-label').style.color='#94A3B8'; }
        if($('ws-unit-price-label'))$('ws-unit-price-label').textContent='-';
        if($('ws-qty'))             $('ws-qty').value='1';
        if($('ws-total-label'))     $('ws-total-label').textContent='- 머니';
        if($('ws-infl-note'))       $('ws-infl-note').style.display='none';
        loadWsSales();
      }
      loadWsItems(); // 실패해도 새 가격을 다시 받음 (속보로 물가가 바뀌었을 수 있음)
    })
    .withFailureHandler(function(err){ hideLoading(); alert('서버 오류: '+err.message); })
    .recordWholesaleSale(targetCC, targetSno, buyerNo, itemName, unitPrice, qty);
}

// ── 판매 로그 ──
function loadWsSales(){
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  google.script.run
    .withSuccessHandler(function(r){ _wsSalesData=r.success?r.list:[]; renderWsSalesLog(); })
    .getWholesaleSales(targetCC, targetSno);
}

function renderWsSalesLog(){
  var c=$('ws-sales-log'); if(!c) return;
  var cnt=$('ws-log-cnt'); if(cnt) cnt.textContent=_wsSalesData.length+'건';
  if(!_wsSalesData.length){ c.innerHTML='<div class="empty-msg">판매 기록이 없습니다.</div>'; return; }

  var h='';
  _wsSalesData.forEach(function(sale, idx){
    h+='<div id="ws-log-card-'+idx+'" style="background:#F8FAFC;border:1.5px solid #E2E8F0;border-radius:12px;padding:14px 16px;margin-bottom:10px;font-family:Pretendard,sans-serif;">';

    // ── 뷰 모드 ──
    h+='<div id="ws-log-view-'+idx+'">';
    h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">';
    h+='  <div style="font-size:15px;font-weight:700;color:#1E293B;">'+esc(sale.itemName)+'</div>';
    h+='  <div style="display:flex;align-items:center;gap:6px;">';
    h+='    <div style="font-family:Jua,sans-serif;font-size:18px;color:#10B981;">'+Number(sale.total).toLocaleString()+' 머니 차감</div>';
    h+='    <button onclick="startWsLogEdit('+idx+')" title="메모 수정"';
    h+='      style="background:#EFF6FF;color:#3B82F6;border:1px solid #BFDBFE;padding:5px 8px;border-radius:8px;font-size:12px;cursor:pointer;">✏️</button>';
    h+='    <button onclick="deleteWsLog('+idx+')" title="삭제 (환불)"';
    h+='      style="background:#FFF5F5;color:#EF4444;border:1px solid #FECACA;padding:5px 8px;border-radius:8px;font-size:12px;cursor:pointer;">🗑️</button>';
    h+='  </div>';
    h+='</div>';
    h+='<div style="display:flex;gap:10px;font-size:12px;color:#64748B;flex-wrap:wrap;">';
    h+='  <span>👤 '+esc(sale.buyerName)+' ('+sale.buyerNo+'번)</span>';
    h+='  <span>📦 '+sale.quantity+'개 × '+Number(sale.unitPrice).toLocaleString()+' 머니</span>';
    h+='  <span>🏦 통장이체</span>';
    h+='  <span style="margin-left:auto;">📅 '+esc(sale.date)+'</span>';
    h+='</div>';
    if(sale.memo){
      h+='<div style="margin-top:6px;font-size:12px;color:#7C3AED;background:#F5F3FF;border-radius:8px;padding:5px 10px;">📝 '+esc(sale.memo)+'</div>';
    }
    h+='</div>';

    // ── 편집 모드 ──
    h+='<div id="ws-log-edit-'+idx+'" style="display:none;">';
    h+='<div style="font-size:13px;font-weight:700;color:#1E293B;margin-bottom:8px;">📝 메모 수정</div>';
    h+='<input type="text" id="ws-log-memo-'+idx+'" value="'+(sale.memo?esc(sale.memo):'')+'" placeholder="메모를 입력하세요"';
    h+='  style="width:100%;padding:9px 12px;border:1.5px solid #C4B5FD;border-radius:9px;font-size:13px;font-family:Pretendard,sans-serif;outline:none;box-sizing:border-box;margin-bottom:8px;">';
    h+='<div style="display:flex;gap:6px;">';
    h+='  <button onclick="saveWsLogMemo('+idx+')" style="flex:1;background:#7C3AED;color:white;border:none;padding:8px;border-radius:9px;font-size:13px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">✅ 저장</button>';
    h+='  <button onclick="cancelWsLogEdit('+idx+')" style="flex:1;background:#F1F5F9;color:#64748B;border:none;padding:8px;border-radius:9px;font-size:13px;font-weight:700;cursor:pointer;font-family:Pretendard,sans-serif;">취소</button>';
    h+='</div>';
    h+='</div>';

    h+='</div>';
  });
  c.innerHTML=h;
}

function startWsLogEdit(idx){
  var view=$('ws-log-view-'+idx);
  var edit=$('ws-log-edit-'+idx);
  if(view) view.style.display='none';
  if(edit){ edit.style.display='block'; var inp=$('ws-log-memo-'+idx); if(inp) inp.focus(); }
}

function cancelWsLogEdit(idx){
  var view=$('ws-log-view-'+idx);
  var edit=$('ws-log-edit-'+idx);
  if(view) view.style.display='block';
  if(edit) edit.style.display='none';
}

function saveWsLogMemo(idx){
  var memo=($('ws-log-memo-'+idx)||{}).value||'';
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){
        _wsSalesData[idx].memo=memo; _wsSalesData[idx].chk=r.chk;
        cancelWsLogEdit(idx);
        renderWsSalesLog();
      }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .editWholesaleSaleMemo(targetCC, targetSno, idx, memo, (_wsSalesData[idx]||{}).chk);
}

async function deleteWsLog(idx){
  var sale=_wsSalesData[idx];
  if(!sale) return;
  if(!await uiConfirm(
    '[삭제 및 환불 확인]\n\n'+
    '상품: '+sale.itemName+' × '+sale.quantity+'개\n'+
    '구매자: '+sale.buyerName+' ('+sale.buyerNo+'번)\n'+
    '금액: '+Number(sale.total).toLocaleString()+' 머니\n\n'+
    '⚠️ 삭제 시 구매자에게 자동 환불됩니다.\n'+
    '계속하시겠습니까?'
  )) return;
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'🗑️ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ loadWsSales(); loadWsItems(); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .deleteWholesaleSale(targetCC, targetSno, idx, sale.chk);
}

// ── 입고 신청 ──
function doStockRequest(){
  var item=($('ws-stock-req-item')||{}).value||'';
  var qty =($('ws-stock-req-qty') ||{}).value||'1';
  var note=($('ws-stock-req-note')||{}).value||'';
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  if(!item.trim()) return alert('상품명을 입력해 주세요.');
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading(); showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ $('ws-stock-req-item').value=''; $('ws-stock-req-qty').value=''; $('ws-stock-req-note').value=''; loadStockRequests(); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .addStockRequest(targetCC, targetSno, item.trim(), qty, note);
}

function loadStockRequests(){
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  google.script.run
    .withSuccessHandler(function(r){
      var c=$('ws-stock-req-list'); if(!c) return;
      if(!r.success||!r.list.length){ c.innerHTML='<div class="empty-msg">신청 내역이 없습니다.</div>'; return; }
      var h='';
      r.list.forEach(function(req){
        var sBg=req.status==='승인'?'#ECFDF5':req.status==='반려'?'#FFF5F5':'#FFFBEB';
        var sC =req.status==='승인'?'#059669':req.status==='반려'?'#EF4444':'#D97706';
        var sL =req.status==='승인'?'✅ 승인':req.status==='반려'?'❌ 반려':'⏳ 대기';
        h+='<div style="background:white;border:1.5px solid #E2E8F0;border-radius:12px;padding:14px 16px;margin-bottom:9px;font-family:Pretendard,sans-serif;">';
        h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">';
        h+='<span style="font-size:15px;font-weight:700;color:#1E293B;">'+esc(req.itemName)+'</span>';
        h+='<span style="background:'+sBg+';color:'+sC+';font-size:12px;font-weight:700;padding:4px 11px;border-radius:20px;">'+sL+'</span></div>';
        h+='<div style="font-size:12px;color:#64748B;">수량: '+req.quantity+'개 &nbsp;|&nbsp; 📅 '+esc(req.date)+(req.note?' &nbsp;|&nbsp; '+esc(req.note):'')+'</div>';
        h+='</div>';
      });
      c.innerHTML=h;
      msSplit(c, r.list, function(x){ return x.date; }, 'wsStockReq', { keep:function(x){ return x.status!=='승인'&&x.status!=='반려'; } });
    })
    .getStockRequests(targetCC, targetSno);
}

// ── 판매 통계 ──
function loadWsStats(){
  if(_wsSalesData.length){ loadWsCorpTaxThenRender(); return; }
  var c=$('ws-stats-container'); if(c) c.innerHTML='<div class="empty-msg">⏳ 불러오는 중...</div>';
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  google.script.run
    .withSuccessHandler(function(r){ _wsSalesData=r.success?r.list:[]; loadWsCorpTaxThenRender(); })
    .getWholesaleSales(targetCC, targetSno);
}

// ★ 매점 법인세 적립액을 불러온 뒤 통계 화면을 그림
function loadWsCorpTaxThenRender(){
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  google.script.run
    .withSuccessHandler(function(r){
      _wsCorpTaxAccrued = (r && r.success) ? (r.accrued||0) : 0;
      renderWsStats();
    })
    .withFailureHandler(function(){ _wsCorpTaxAccrued = 0; renderWsStats(); })
    .getWholesaleCorpTax(targetCC, targetSno);
}

// ★ 납부 완료 버튼 클릭 핸들러
async function payWsCorpTax(){
  if(_wsCorpTaxAccrued<=0) return showToast('⚠️ 납부할 환수금이 없습니다.');
  if(!await uiConfirm('현재 적립된 '+Number(_wsCorpTaxAccrued).toLocaleString()+' 머니를 국고에 납부하시겠습니까?\n납부 후 적립액은 0원으로 초기화되고, 국세청 세금 내역에 자동 등록됩니다.')) return;
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){ _wsCorpTaxAccrued=0; renderWsStats(); }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .payWholesaleCorpTax(targetCC, targetSno);
}

function renderWsStats(){
  var c=$('ws-stats-container'); if(!c) return;
  if(!_wsSalesData.length){ c.innerHTML='<div class="empty-msg">판매 기록이 없습니다.</div>'; return; }
  var totalSales=0, totalQty=0, itemMap={};
  _wsSalesData.forEach(function(s){
    totalSales+=s.total; totalQty+=s.quantity;
    if(!itemMap[s.itemName]) itemMap[s.itemName]={qty:0,total:0};
    itemMap[s.itemName].qty+=s.quantity; itemMap[s.itemName].total+=s.total;
  });

  var h='<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:20px;">';
  h+='<div class="ac2 tot"><div class="ai">💰</div><div class="al">총 매출</div><div class="av" style="font-size:17px;">'+totalSales.toLocaleString()+' 머니</div></div>';
  h+='<div class="ac2"><div class="ai" style="color:var(--blue);">📦</div><div class="al">총 판매 수량</div><div class="av" style="color:var(--blue);">'+totalQty+'개</div></div>';
  h+='<div class="ac2"><div class="ai" style="color:var(--green);">🛒</div><div class="al">거래 건수</div><div class="av" style="color:var(--green);">'+_wsSalesData.length+'건</div></div>';
  h+='</div>';

  // ★★★ 매점 수익 국고 환수 보고 시스템 ★★★
  var canPay = _wsCorpTaxAccrued > 0;
  h+='<div style="background:linear-gradient(135deg,#FFFBEB 0%,#FEF3C7 100%);border:1.5px solid #FDE68A;border-radius:18px;padding:20px 24px;margin-bottom:20px;">';
  h+='  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;">';
  h+='    <div>';
  h+='      <div style="font-family:Jua,sans-serif;font-size:18px;color:#92400E;margin-bottom:4px;">🏛️ 매점 수익 국고 환수 보고 시스템</div>';
  h+='      <div style="font-size:12px;color:#B45309;">판매 금액의 10%가 자동으로 적립됩니다. 납부 완료 시 국세청 세금 내역에 즉시 반영됩니다.</div>';
  h+='    </div>';
  h+='    <div style="display:flex;align-items:center;gap:14px;">';
  h+='      <div style="text-align:right;">';
  h+='        <div style="font-size:11px;color:#92400E;margin-bottom:2px;">현재 적립액</div>';
  h+='        <div style="font-family:Jua,sans-serif;font-size:24px;color:#D97706;">'+Number(_wsCorpTaxAccrued).toLocaleString()+' 머니</div>';
  h+='      </div>';
  h+='      <button onclick="payWsCorpTax()" '+(canPay?'':'disabled')+'';
  h+='        style="background:'+(canPay?'#F59E0B':'#E5E7EB')+';color:'+(canPay?'white':'#9CA3AF')+';border:none;padding:12px 22px;border-radius:12px;font-size:14px;font-weight:700;cursor:'+(canPay?'pointer':'not-allowed')+';font-family:Pretendard,sans-serif;white-space:nowrap;">';
  h+='        <i class="fa-solid fa-landmark"></i> 납부 완료';
  h+='      </button>';
  h+='    </div>';
  h+='  </div>';
  h+='</div>';
  // ★★★ 여기까지 ★★★

  h+='<div class="st" style="margin-bottom:12px;"><i class="fa-solid fa-chart-bar" style="color:var(--cyan);"></i> 상품별 판매 현황</div>';
  var items=Object.keys(itemMap).map(function(k){ return {name:k,qty:itemMap[k].qty,total:itemMap[k].total}; });
  items.sort(function(a,b){ return b.total-a.total; });
  var maxTotal=items[0]?items[0].total:1;
  h+='<div style="display:flex;flex-direction:column;gap:10px;">';
  items.forEach(function(item){
    var pct=Math.round(item.total/maxTotal*100);
    h+='<div style="background:white;border:1.5px solid #E2E8F0;border-radius:12px;padding:14px 16px;">';
    h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">';
    h+='<span style="font-size:15px;font-weight:700;color:#1E293B;">'+esc(item.name)+'</span>';
    h+='<div style="text-align:right;"><div style="font-family:Jua,sans-serif;font-size:18px;color:#7C3AED;">'+item.total.toLocaleString()+' 머니</div>';
    h+='<div style="font-size:12px;color:#94A3B8;">'+item.qty+'개 판매</div></div></div>';
    h+='<div style="background:#E2E8F0;border-radius:20px;height:8px;overflow:hidden;"><div style="height:100%;background:linear-gradient(90deg,#7C3AED,#9333EA);border-radius:20px;width:'+pct+'%;"></div></div>';
    h+='</div>';
  });
  h+='</div>';
  c.innerHTML=h;
}

// ============================================================
// 전체 로그 패널
// ============================================================
var _fullLogData    = [];
var _fullLogFiltered= [];

var _txTypeMap = {
  '학생직접입력':   {label:'💰 용돈기입장', bg:'#FFF7ED', tc:'#C2410C'},
  '교사지급':       {label:'👨‍🏫 교사지급',  bg:'#F5F3FF', tc:'#5B21B6'},
  '교사수동지급':   {label:'👨‍🏫 교사지급',  bg:'#F5F3FF', tc:'#5B21B6'},
  '교사수동':       {label:'👨‍🏫 교사지급',  bg:'#F5F3FF', tc:'#5B21B6'},
  '개별지급':       {label:'👨‍🏫 개별지급',  bg:'#F5F3FF', tc:'#5B21B6'},
  '일괄지급':       {label:'💸 일괄지급',   bg:'#DBEAFE', tc:'#1E40AF'},
  '월급지급':       {label:'💸 월급',       bg:'#DBEAFE', tc:'#1E40AF'},
  '주급지급':       {label:'💸 주급',       bg:'#DBEAFE', tc:'#1E40AF'},
  '보상지급':       {label:'🎁 특별보상',   bg:'#FEF3C7', tc:'#B45309'},
  '알바비':         {label:'⚡ 알바비',     bg:'#FFFBEB', tc:'#B45309'},
  '스마트월급':     {label:'💸 스마트월급', bg:'#DBEAFE', tc:'#1E40AF'},
  '예금가입':       {label:'🏦 예금가입',   bg:'#EFF6FF', tc:'#1D4ED8'},
  '예금만기':       {label:'🏦 예금만기',   bg:'#ECFDF5', tc:'#065F46'},
  '예금중도해지':   {label:'🏦 중도해지',   bg:'#FEF3C7', tc:'#92400E'},
  '벌금':           {label:'🚨 경찰서',     bg:'#FFF5F5', tc:'#DC2626'},
  '세금':           {label:'🧾 국세청',     bg:'#FEF3C7', tc:'#92400E'},
  '부동산':         {label:'🏠 부동산',     bg:'#ECFDF5', tc:'#065F46'},
  '복권':           {label:'📈 증권회사',   bg:'#F5F3FF', tc:'#5B21B6'},
  '주식매수':       {label:'📈 주식 매수',  bg:'#FFF1F2', tc:'#BE123C'},
  '주식매도':       {label:'📉 주식 매도',  bg:'#EFF6FF', tc:'#1D4ED8'},
  '도매구매':       {label:'🛒 도매구매',   bg:'#FFFBEB', tc:'#B45309'},
  '도매판매':       {label:'🛒 도매판매',   bg:'#ECFDF5', tc:'#065F46'},
  '신용위원장조정': {label:'⭐ 신용조정',   bg:'#FFFBEB', tc:'#B45309'},
};

function getTxTypeInfo(type){
  if(!type) return {label:'기타', bg:'#F1F5F9', tc:'#64748B'};
  if(_txTypeMap[type]) return _txTypeMap[type];
  // 부분 매칭
  var keys=Object.keys(_txTypeMap);
  for(var i=0;i<keys.length;i++){
    if(type.indexOf(keys[i])!==-1) return _txTypeMap[keys[i]];
  }
  return {label:type, bg:'#F1F5F9', tc:'#64748B'};
}

function loadFullLog(){
  var tbody=$('fl-tbody');
  if(tbody) tbody.innerHTML='<tr><td colspan="8" class="empty-msg">⏳ 불러오는 중...</td></tr>';
  google.script.run
    .withSuccessHandler(function(r){
      if(!r.success){ if(tbody) tbody.innerHTML='<tr><td colspan="8" class="empty-msg">오류: '+r.msg+'</td></tr>'; return; }
      _fullLogData = r.list || [];
      // 상단 요약
      if($('fl-total-amount')) $('fl-total-amount').textContent = r.totalAmount.toLocaleString()+' 머니';
      if($('fl-total-count'))  $('fl-total-count').textContent  = r.totalCount.toLocaleString()+'건';
      if($('fl-stu-count'))    $('fl-stu-count').textContent    = r.stuCount+'명';
      filterFullLog();
    })
    .withFailureHandler(function(err){
      if(tbody) tbody.innerHTML='<tr><td colspan="8" class="empty-msg">오류: '+err.message+'</td></tr>';
    })
    .getAllActivityLog(_adminCC);
}

// ── 학급 전체 초기화 (2단계 확인) ──
async function doResetClassEconomy(){
  var targetCC = _adminCC || _cc;
  if(!targetCC) return alert('학급을 먼저 선택해 주세요.');

  if(!await uiConfirm(
    '⚠️ [학급 전체 초기화]\n\n'+
    '다음 항목이 모두 초기화됩니다:\n'+
    '• 전체 학생의 카드·은행 잔액 → 0\n'+
    '• 전체 학생의 신용점수 → 0\n'+
    '• 거래 로그 / 예금 / 국고 기록 전부 삭제\n'+
    '• 신용위원회 대기 내역 전부 삭제\n'+
    '• 도매상 상품·판매기록·법인세 전부 삭제\n'+
    '• 통계청 과제와 제출현황 전부 삭제\n'+
    '• 학생이 가진 주식·복권·연금 전부 삭제\n'+
    '• 간식 신청·벌금 청구·구제 쿠폰·정산 기록 전부 삭제\n'+
    '• 부동산은 소유권만 해제 (매물 정보는 유지)\n\n'+
    '유지되는 것: 학생 명단·이름·직업·접속코드,\n'+
    '이자율·급여표·신용등급 등 설정값\n\n'+
    '계속하시겠습니까?'
  )) return;

  if(!await uiConfirm('❗ 마지막 확인입니다.\n\n초기화하기 전에 지금 상태를 백업 파일로 저장해 둘게요.\n(잘못 눌렀으면 그 파일로 💾 백업에서 되돌리기를 하면 돼요)\n\n정말 학급을 처음 상태로 초기화하시겠습니까?')) return;

  showLoading();
  var saved=await new Promise(function(ok){ backupDownload(function(s){ ok(s); }); });
  if(!saved){ hideLoading(); return; }   // 백업을 못 했으면 초기화하지 않음
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      if(r.success){
        alert('✅ '+r.msg);
        loadFullLog();
        loadList();
        refreshMasterPendingBadges();
      } else {
        alert('⚠️ 초기화 실패: '+r.msg);
      }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .resetClassEconomy(targetCC);
}

function filterFullLog(){
  var kw      = (($('fl-search')     ||{}).value||'').trim().toLowerCase();
  var typeF   = (($('fl-type-filter')||{}).value||'').trim();
  var ioF     = (($('fl-io-filter')  ||{}).value||'').trim();

  _fullLogFiltered = _fullLogData.filter(function(row){
    // 검색
    if(kw && (row.name||'').toLowerCase().indexOf(kw)===-1
           && String(row.sno).indexOf(kw)===-1
           && (row.memo||'').toLowerCase().indexOf(kw)===-1) return false;
    // 패널 필터
    if(typeF){
      var t=row.type||'';
      if(typeF==='예금'    && t.indexOf('예금')===-1) return false;
      if(typeF==='도매'    && t.indexOf('도매')===-1) return false;
      if(typeF==='월급'    && t.indexOf('급')===-1 && t.indexOf('월급')===-1 && t.indexOf('주급')===-1 && t.indexOf('알바')===-1 && t.indexOf('스마트')===-1) return false;
      if(typeF==='교사'    && t.indexOf('교사')===-1 && t.indexOf('개별')===-1 && t.indexOf('일괄')===-1) return false;
      if(typeF!=='예금'&&typeF!=='도매'&&typeF!=='월급'&&typeF!=='교사' && t!==typeF) return false;
    }
    // 수입/지출 필터
    if(ioF==='income'  && !row.income)  return false;
    if(ioF==='expense' && !row.expense) return false;
    return true;
  });

  var cnt=$('fl-shown-count');
  if(cnt) cnt.textContent = _fullLogFiltered.length+'건';
  renderFullLogTable(_fullLogFiltered);
}

function renderFullLogTable(list){
  var tbody=$('fl-tbody'); if(!tbody) return;
  if($('fl-check-all')) $('fl-check-all').checked=false;
  if(!list||!list.length){
    tbody.innerHTML='<tr><td colspan="8" class="empty-msg">해당 내역이 없습니다.</td></tr>';
    flSelChange();
    return;
  }
  var h='';
  list.forEach(function(row){
    var info=getTxTypeInfo(row.type);
    var incTxt = row.income  ? '<span class="tp">+'+Number(row.income).toLocaleString()+'</span>' : '<span style="color:#CBD5E1;">-</span>';
    var expTxt = row.expense ? '<span class="tm">-'+Number(row.expense).toLocaleString()+'</span>': '<span style="color:#CBD5E1;">-</span>';
    var balColor = row.balance>=0?'#1E293B':'#EF4444';

    h+='<tr id="fl-row-'+row.rowNo+'" onmouseover="this.style.background=\'#FAFBFF\'" onmouseout="this.style.background=\'\'">';

    // 체크박스 (한 번에 지우기)
    h+='<td class="fl-chk-col"><input type="checkbox" class="fl-chk fl-row-chk" value="'+row.rowNo+'" onclick="flSelChange()" title="이 기록 고르기"></td>';

    // 날짜
    h+='<td style="font-size:12px;color:#64748B;white-space:nowrap;">'+esc(row.date)+'</td>';

    // 학생 + 패널
    h+='<td>';
    h+='  <div style="display:flex;align-items:center;gap:6px;">';
    h+='    <span class="no-bdg" style="flex-shrink:0;">'+esc(row.sno)+'</span>';
    h+='    <div>';
    h+='      <div style="font-size:14px;font-weight:700;color:#1E293B;">'+esc(row.name||'')+'</div>';
    h+='      <span style="background:'+info.bg+';color:'+info.tc+';font-size:11px;font-weight:700;padding:2px 8px;border-radius:20px;">'+info.label+'</span>';
    h+='    </div>';
    h+='  </div>';
    h+='</td>';

    // 내역 (수정 가능 inline)
    h+='<td>';
    h+='  <div id="fl-memo-view-'+row.rowNo+'" style="font-size:13px;color:#334155;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="'+esc(row.memo)+'">'+esc(row.memo)+'</div>';
    h+='  <input id="fl-memo-edit-'+row.rowNo+'" type="text" value="'+esc(row.memo)+'" style="display:none;width:100%;padding:5px 8px;border:1.5px solid #C4B5FD;border-radius:8px;font-size:13px;font-family:Pretendard,sans-serif;outline:none;">';
    h+='</td>';

    // 수입
    h+='<td style="text-align:right;font-size:14px;font-weight:600;">'+incTxt+'</td>';
    // 지출
    h+='<td style="text-align:right;font-size:14px;font-weight:600;">'+expTxt+'</td>';
    // 잔액
    h+='<td style="text-align:right;font-family:Jua,sans-serif;font-size:15px;color:'+balColor+';">'+Number(row.balance).toLocaleString()+'</td>';

    // 관리
    h+='<td>';
    h+='  <div style="display:flex;gap:4px;" id="fl-btn-view-'+row.rowNo+'">';
    h+='    <button onclick="startEditLog('+row.rowNo+')" title="내역 수정" style="background:#EFF6FF;color:#3B82F6;border:1px solid #BFDBFE;padding:5px 8px;border-radius:7px;font-size:12px;cursor:pointer;">✏️</button>';
    h+='    <button onclick="deleteLog('+row.rowNo+')" title="삭제" style="background:#FFF5F5;color:#EF4444;border:1px solid #FECACA;padding:5px 8px;border-radius:7px;font-size:12px;cursor:pointer;">🗑️</button>';
    h+='  </div>';
    h+='  <div style="display:none;gap:4px;" id="fl-btn-edit-'+row.rowNo+'">';
    h+='    <button onclick="saveEditLog('+row.rowNo+')" style="background:#10B981;color:white;border:none;padding:5px 9px;border-radius:7px;font-size:12px;cursor:pointer;font-weight:700;">✓</button>';
    h+='    <button onclick="cancelEditLog('+row.rowNo+')" style="background:#F1F5F9;color:#64748B;border:none;padding:5px 9px;border-radius:7px;font-size:12px;cursor:pointer;">✕</button>';
    h+='  </div>';
    h+='</td>';

    h+='</tr>';
  });
  tbody.innerHTML=h;
  flSelChange();
}

// ── 전체 로그: 체크한 기록 한 번에 지우기 ──
function flToggleAll(on){
  document.querySelectorAll('#fl-tbody .fl-row-chk').forEach(function(cb){ cb.checked=on; });
  flSelChange();
}
function flSelChange(){
  var all=document.querySelectorAll('#fl-tbody .fl-row-chk'), n=0;
  all.forEach(function(cb){
    if(cb.checked) n++;
    var tr=cb.closest('tr'); if(tr) tr.classList.toggle('fl-picked', cb.checked);
  });
  if($('fl-sel-cnt')) $('fl-sel-cnt').textContent=n;
  if($('fl-bulk-del')) $('fl-bulk-del').disabled = n===0;
  var head=$('fl-check-all'); if(head){ head.checked = all.length>0 && n===all.length; head.indeterminate = n>0 && n<all.length; }
}
async function flBulkDelete(){
  var picked=[];
  document.querySelectorAll('#fl-tbody .fl-row-chk:checked').forEach(function(cb){
    var rn=Number(cb.value), row=_fullLogData.find(function(r){ return r.rowNo===rn; });
    if(row) picked.push(row);
  });
  if(!picked.length) return alert('지울 기록을 먼저 골라 주세요.');
  var net=0, who={};
  picked.forEach(function(r){ net+=(Number(r.income)||0)-(Number(r.expense)||0); who[r.sno]=1; });
  var preview=picked.slice(0,8).map(function(r){ return r.date+' · '+r.sno+'번 '+(r.name||'')+' · '+r.memo; }).join('\n')+(picked.length>8?'\n… 외 '+(picked.length-8)+'개':'');
  if(!await uiConfirm('[기록 '+picked.length+'개 한 번에 삭제]\n\n'+preview+'\n\n⚠️ 지운 기록만큼 학생 '+Object.keys(who).length+'명의 카드 잔액이 자동으로 되돌아가요.\n지운 기록은 되돌릴 수 없어요. 삭제할까요?')) return;
  showLoading();
  google.script.run.withSuccessHandler(function(r){
    hideLoading();
    if(!r||!r.success) return alert((r&&r.msg)||'지우지 못했어요.');
    showToast('🗑️ '+r.msg);
    loadFullLog();
  }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); })
  .bulkDeleteActivityLogs(_adminCC||_cc, JSON.stringify(picked.map(function(r){ return { rowNo:r.rowNo, sno:r.sno, memo:r.memo }; })));
}

function startEditLog(rowNo){
  var view=$('fl-memo-view-'+rowNo);
  var edit=$('fl-memo-edit-'+rowNo);
  var bView=$('fl-btn-view-'+rowNo);
  var bEdit=$('fl-btn-edit-'+rowNo);
  if(view) view.style.display='none';
  if(edit){ edit.style.display='block'; edit.focus(); }
  if(bView) bView.style.display='none';
  if(bEdit) bEdit.style.display='flex';
}

function cancelEditLog(rowNo){
  var view=$('fl-memo-view-'+rowNo);
  var edit=$('fl-memo-edit-'+rowNo);
  var bView=$('fl-btn-view-'+rowNo);
  var bEdit=$('fl-btn-edit-'+rowNo);
  // 원래 값으로 복원
  var orig=_fullLogData.find(function(r){ return r.rowNo===rowNo; });
  if(edit && orig) edit.value=orig.memo||'';
  if(view) view.style.display='block';
  if(edit) edit.style.display='none';
  if(bView) bView.style.display='flex';
  if(bEdit) bEdit.style.display='none';
}

function saveEditLog(rowNo){
  var edit=$('fl-memo-edit-'+rowNo);
  var newMemo=(edit?edit.value:'').trim();
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'✅ '+r.msg:'⚠️ '+r.msg);
      if(r.success){
        // 로컬 데이터 업데이트 후 재렌더
        var found=_fullLogData.find(function(row){ return row.rowNo===rowNo; });
        if(found){ found.memo=newMemo; found.chk=r.chk; }
        cancelEditLog(rowNo);
        var view=$('fl-memo-view-'+rowNo);
        if(view) view.textContent=newMemo;
      }
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .editActivityLogMemo(_adminCC, rowNo, newMemo, chkOf(_fullLogData, rowNo));
}

async function deleteLog(rowNo){
  var found=_fullLogData.find(function(r){ return r.rowNo===rowNo; });
  var name=found?found.name+' ('+found.sno+'번)':'';
  var memo=found?found.memo:'';
  if(!await uiConfirm('[삭제 확인]\n\n학생: '+name+'\n내역: '+memo+'\n\n⚠️ 삭제 시 카드 잔액이 자동으로 복원됩니다.\n계속 진행하시겠습니까?')) return;
  showLoading();
  google.script.run
    .withSuccessHandler(function(r){
      hideLoading();
      showToast(r.success?'🗑️ '+r.msg:'⚠️ '+r.msg);
      if(r.success) loadFullLog();
    })
    .withFailureHandler(function(err){ hideLoading(); alert('오류: '+err.message); })
    .deleteActivityLog(_adminCC, rowNo, found&&found.chk);
}

window.addEventListener('DOMContentLoaded',function(){
  var savedSession=sessionStorage.getItem('smtm_session');
  if(savedSession){
    try{
      var data=JSON.parse(savedSession);

      if(data.role==='teacher'){
        _adminCC=data.classCode;
        _cc=data.classCode;
        _isTeacher=true;
        loadAppSettings(data.classCode);

        if($('dash-title')) $('dash-title').innerText=data.adminName;
        if($('nav-login-btn')) $('nav-login-btn').style.display='none';
        if($('nav-master-btn')) $('nav-master-btn').style.display='block';
        if($('my-job-label')) $('my-job-label').innerText='선생님 (마스터)';
        if($('teacher-to-master-btn')) $('teacher-to-master-btn').style.display='inline-block';

        go('view-student-dashboard');
        renderStudentTiles();
        if(typeof loadList==='function') loadList();
        if(typeof loadBankSettings==='function') loadBankSettings();
        if(typeof refreshMasterPendingBadges==='function') refreshMasterPendingBadges();
        ensureTeacherAccountFor(data.classCode, data.adminName);

      } else if(data.role==='student'){
        _cc=data.classCode;
        _sno=String(data.sno||'');
        _myJob=data.myJob||'';
        _isTeacher=false;

        if($('my-job-label')) $('my-job-label').innerText=_myJob||'국민';
        if($('teacher-to-master-btn')) $('teacher-to-master-btn').style.display='none';

        if(data.studentData) initStudentWallet(data.studentData);
        go('view-student-dashboard');
        renderStudentTiles();
        if(typeof loadTx==='function') loadTx(_cc,_sno,'s-tx-tbody','s-tx-cnt');
      }
      return; // ★ 학급까지 선택된 세션이 이미 복구됐으면 자동 로그인은 건너뜀

    } catch(e){
      sessionStorage.removeItem('smtm_session');
    }
  }

  // ★ 저장된 선생님 계정으로 자동 로그인 시도 (학급 세션 복구가 없을 때만)
  var remembered = null;
  try{ remembered = JSON.parse(localStorage.getItem('smtm_remember_teacher')||'null'); }catch(e){}
  if(remembered && remembered.email && remembered.password){
    google.script.run
      .withSuccessHandler(function(r){
        if(r.success){
          _isTeacher=true;
          if($('lobby-name')) $('lobby-name').innerText=r.name;
          if($('nav-login-btn')) $('nav-login-btn').style.display='none';
          if($('nav-master-btn')) $('nav-master-btn').style.display='block';
          go('view-teacher-lobby');
        } else {
          // 저장된 정보로 로그인 실패(비밀번호 변경 등) → 저장된 정보 삭제
          try{ localStorage.removeItem('smtm_remember_teacher'); }catch(e){}
        }
      })
      .withFailureHandler(function(){
        // 통신 실패 시에는 그냥 홈 화면 유지 (저장 정보는 지우지 않음)
      })
      .loginTeacher(remembered);
  }
});

// ============================================================
// 마스터 대시보드에서 학생 대시보드로 돌아가기
// ============================================================
function returnToStudentDash(){
  // 1. 모든 md-panel 비활성화
  document.querySelectorAll('.md-panel').forEach(function(p){
    p.classList.remove('act');
  });

  // 2. 홈 패널만 다시 act (다음 번 마스터 진입 시 홈이 기본값)
  var homePanel = $('md-home');
  if(homePanel) homePanel.classList.add('act');

  // 3. 마스터 탭 버튼 초기화 (첫 번째 탭만 act)
  document.querySelectorAll('.mh-tab').forEach(function(t){ t.classList.remove('act'); });
  var firstTab = document.querySelector('.mh-tab');
  if(firstTab) firstTab.classList.add('act');

  // 4. 서브패널 전부 숨김 (sal-panel, cad-panel 등 inline display 초기화)
  ['sal-panel-table','sal-panel-quick','sal-panel-smart',
   'cad-panel-report','cad-panel-manual','cad-panel-grade','cad-panel-coupon'].forEach(function(id){
    var p=$(id); if(p) p.style.display='none';
  });

  // 5. 학생 대시보드로 이동
  go('view-student-dashboard');
  renderStudentTiles();
}

// ============================================================
// 📅 이달 기록 / 🗂️ 지난 기록 — 은행청장·국세청장·경찰서장·도매상인·용돈기입장 등의 기록 목록을 달로 나눠 보여 줌
//  목록을 그린 뒤 msSplit(상자, 기록 배열, 날짜 꺼내기, 이름, {keep, sum, sumLabel})
//   - 상자 안의 카드/표 줄 하나 = 기록 하나(같은 순서). 개수가 안 맞으면 아무것도 바꾸지 않음(원래대로 보임)
//   - keep(기록)이 true면 지난달 기록이어도 '이달 기록'에 남김 (진행 중인 예금, 승인 대기처럼 아직 할 일이 있는 것)
//   - 지난 기록은 달마다 접었다 펼 수 있음(가장 최근 달만 펼침). sum이 있으면 달마다 합계
//  수정·삭제 버튼은 원래 카드/줄 그대로라 그대로 동작함
// ============================================================
var _msMode = {}, _msOpen = {}, _msState = {};
function msYm(v){
  if(v instanceof Date) return v.getFullYear()+'-'+('0'+(v.getMonth()+1)).slice(-2);
  var m=String(v==null?'':v).match(/(\d{4})\s*[-.\/년]\s*(\d{1,2})/);
  return m ? m[1]+'-'+('0'+m[2]).slice(-2) : '';
}
function msLabel(ym){ var p=ym.split('-'); return (+p[0])+'년 '+(+p[1])+'월'; }
function msSplit(box, list, dateOf, key, opts){
  opts=opts||{};
  var bar=document.getElementById('ms-bar-'+key);
  if(!box||!list){ if(bar) bar.remove(); return; }
  var kids=[].slice.call(box.children).filter(function(k){ return !k.classList.contains('ms-x'); });
  if(kids.length!==list.length && kids.length===1 && kids[0].children.length===list.length){ box=kids[0]; kids=[].slice.call(box.children); }
  if(!list.length || kids.length!==list.length){ if(bar) bar.remove(); return; }
  // 처음 그린 순서대로 번호를 붙여 둠 → 다시 나눌 때(버튼) 순서가 바뀌어 있어도 기록과 줄이 어긋나지 않음
  if(kids.every(function(k){ return k.dataset.msi!==undefined; })) kids.sort(function(x,y){ return x.dataset.msi-y.dataset.msi; });
  else kids.forEach(function(k,i){ k.dataset.msi=i; });
  var now=msYm(new Date()), cur=[], curOwn=[], past={}, order=[], kept=0;
  list.forEach(function(it,i){
    var ym=msYm(dateOf(it))||now;
    if(ym>=now){ cur.push(i); curOwn.push(i); }
    else if(opts.keep && opts.keep(it)){ cur.push(i); kept++; }
    else { if(!past[ym]){ past[ym]=[]; order.push(ym); } past[ym].push(i); }
  });
  order.sort().reverse();
  var mode=_msMode[key]||'cur'; if(mode==='past'&&!order.length) mode='cur';
  var isRow=kids[0].tagName==='TR', tbl=isRow?box.closest('table'):null;
  var cols=isRow?Math.max((tbl&&tbl.querySelectorAll('thead th').length)||0, kids[0].children.length):0;
  var sumOf=function(idx){ var s=0; idx.forEach(function(i){ s+=Number(opts.sum(list[i]))||0; }); return s; };
  var anchor=isRow?(box.closest('.stw')||tbl):box;
  if(!bar){ bar=document.createElement('div'); bar.id='ms-bar-'+key; bar.className='ms-bar'; anchor.parentNode.insertBefore(bar, anchor); }
  bar.innerHTML='<button class="ms-btn'+(mode==='cur'?' on':'')+'" onclick="msSet(\''+key+'\',\'cur\')">📅 이달 기록 <b>'+cur.length+'</b></button>'+
    '<button class="ms-btn'+(mode==='past'?' on':'')+'"'+(order.length?'':' disabled')+' onclick="msSet(\''+key+'\',\'past\')">🗂️ 지난 기록 <b>'+(list.length-cur.length)+'</b></button>'+
    (mode==='cur'&&opts.sum?'<span class="ms-sum">'+(opts.sumLabel||'이달 합계')+' <b>'+sumOf(curOwn).toLocaleString()+'</b> 머니</span>':'')+
    (mode==='cur'&&kept?'<span class="ms-kept">⏳ 지난달부터 이어진 '+kept+'건 포함</span>':'');
  box.querySelectorAll('.ms-x').forEach(function(x){ x.remove(); });
  var mk=function(html){ var el; if(isRow){ el=document.createElement('tr'); el.innerHTML='<td colspan="'+cols+'" style="padding:0;border:none;">'+html+'</td>'; } else { el=document.createElement('div'); el.innerHTML=html; } el.className='ms-x'; return el; };
  kids.forEach(function(k){ k.style.display='none'; });
  if(mode==='cur'){
    cur.forEach(function(i){ kids[i].style.display=''; box.appendChild(kids[i]); });
    if(!cur.length) box.appendChild(mk('<div class="ms-empty">📅 이번 달 기록은 아직 없어요.'+(order.length?' 🗂️ <b>지난 기록</b>을 눌러 보세요.':'')+'</div>'));
  } else {
    order.forEach(function(ym, n){
      var open=_msOpen[key+'|'+ym]!==undefined?_msOpen[key+'|'+ym]:n===0;
      box.appendChild(mk('<div class="ms-head'+(open?' open':'')+'" onclick="msToggle(\''+key+'\',\''+ym+'\','+(!open)+')"><span>'+(open?'▾':'▸')+' '+msLabel(ym)+'</span><span>'+past[ym].length+'건'+(opts.sum?' · '+sumOf(past[ym]).toLocaleString()+' 머니':'')+'</span></div>'));
      past[ym].forEach(function(i){ box.appendChild(kids[i]); kids[i].style.display=open?'':'none'; });
    });
  }
  _msState[key]={box:box, list:list, dateOf:dateOf, opts:opts};
}
function msSet(key, mode){ _msMode[key]=mode; var s=_msState[key]; if(s) msSplit(s.box, s.list, s.dateOf, key, s.opts); }
function msToggle(key, ym, open){ _msOpen[key+'|'+ym]=open; var s=_msState[key]; if(s) msSplit(s.box, s.list, s.dateOf, key, s.opts); }
// 목록을 그리는 함수 뒤에 자동으로 붙이기 (그 함수를 부르는 곳은 그대로)
(function(){
  function wrap(name, after){
    var f=window[name]; if(typeof f!=='function') return;
    window[name]=function(){ var r=f.apply(this, arguments); try{ after(arguments); }catch(e){ console.warn('[이달/지난 기록]', name, e); } return r; };
  }
  var active=function(d){ return d.status==='활성'; };
  // 🏦 은행: 예금 기록 (진행 중인 예금은 늘 '이달 기록'에)
  wrap('renderDepositList', function(a){ msSplit($('deposit-records-container'), a[0], function(d){ return d.startDate; }, 'deposits', { keep:active, sum:function(d){ return d.principal; }, sumLabel:'이달 예금 원금' }); });
  wrap('renderDepositTable', function(a){ msSplit($('deposit-tbody'), a[0], function(d){ return d.startDate; }, 'depositsTbl', { keep:active, sum:function(d){ return d.principal; }, sumLabel:'이달 예금 원금' }); });
  // 🏛️ 국세청: 국고 기록 (승인 대기는 늘 '이달 기록'에) · 마스터 국고 승인
  var net=function(d){ return d.status==='승인' ? (d.type==='수입'?1:-1)*(Number(d.amount)||0) : 0; };
  wrap('renderTreasuryList', function(a){ msSplit($('treasury-records-container'), a[0], function(d){ return d.date; }, 'treasury', { keep:function(d){ return d.status==='대기'; }, sum:net, sumLabel:'승인된 수입−지출' }); });
  wrap('renderTeacherTreasuryList', function(a){ msSplit($('teacher-treasury-container'), a[0], function(d){ return d.date; }, 'treasuryT', { keep:function(d){ return d.status==='대기'; }, sum:net, sumLabel:'승인된 수입−지출' }); });
  // 🚓 경찰서: 부과된 벌금 내역
  wrap('renderFineLog', function(){ msSplit($('fine-log-tbody'), _fineLogData, function(d){ return d.date; }, 'fineLog', { sum:function(d){ return d.expense; }, sumLabel:'이달 벌금' }); });
  // 🏪 도매상: 판매 기록
  wrap('renderWsSalesLog', function(){ msSplit($('ws-sales-log'), _wsSalesData, function(d){ return d.date; }, 'wsSales', { sum:function(d){ return d.total; }, sumLabel:'이달 매출' }); });
})();

// ============================================================
// 🖨️ 스마트 월급 명세표 인쇄 · PDF 저장 — 지금 표에 적힌 값으로 학급 게시용 A4 한 장
//  인쇄 창에서 '인쇄' 또는 'PDF로 저장'을 고름. 선생님(0번) 줄은 빼고, 항목이 많으면 가로 방향
// ============================================================
async function printSmartPayroll(){
  if(!_payrollList.length || !$('sp-base-0')) return alert('먼저 스마트 월급 표를 불러와 주세요.');
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  var now=new Date(), wk=Math.ceil((now.getDate()+new Date(now.getFullYear(),now.getMonth(),1).getDay())/7);
  var title=await uiPrompt('🖨️ 명세표 제목을 적어 주세요.\n(다음 창에서 📄 PDF 파일로 저장 또는 🖨️ 인쇄를 골라요)', (now.getMonth()+1)+'월 '+wk+'주차 우리 반 급여 명세표');
  if(title===null||title===undefined) return;
  title=String(title).trim()||'우리 반 급여 명세표';
  var h=buildPayrollPrintHtml(title);
  if(!h) return alert('인쇄할 학생이 없어요.');
  printDoc(h, true, title);
}
// ✂️ 학생 개인 급여 명세서 — A4 한 장에 3칸 × 5줄 = 15명, 넘으면 다음 장 (오려서 나눠 줌)
async function printPayslips(){
  if(!_payrollList.length || !$('sp-base-0')) return alert('먼저 스마트 월급 표를 불러와 주세요.');
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  var now=new Date(), wk=Math.ceil((now.getDate()+new Date(now.getFullYear(),now.getMonth(),1).getDay())/7);
  var title=await uiPrompt('✂️ 개인 명세서 제목을 적어 주세요.\n(A4 한 장에 15명씩, 점선을 따라 오려서 나눠 줘요)', (now.getMonth()+1)+'월 '+wk+'주차 급여 명세서');
  if(title===null||title===undefined) return;
  title=String(title).trim()||'급여 명세서';
  var h=buildPayslipsHtml(title);
  if(!h) return alert('인쇄할 학생이 없어요.');
  printDoc(h, false, title+' (개인별)');
}
// 📄 PDF 파일로 저장할지 🖨️ 인쇄할지 고르는 창 → 'pdf' | 'print' | null
function choosePdfOrPrint(){
  return new Promise(function(resolve){
    var m=document.createElement('div'); m.className='pp-choose';
    m.innerHTML='<div class="pp-card"><div class="pp-t">어떻게 할까요?</div>'+
      '<button class="pp-btn pdf" data-v="pdf">📄 PDF 파일로 저장<small>바로 내려받아요 (인쇄 창 없이)</small></button>'+
      '<button class="pp-btn prt" data-v="print">🖨️ 인쇄하기<small>프린터로 바로 뽑아요</small></button>'+
      '<button class="pp-x" data-v="">취소</button></div>';
    m.addEventListener('click',function(e){
      var b=e.target.closest('[data-v]'); if(!b && e.target!==m) return;
      var v=b?b.getAttribute('data-v'):''; m.remove(); resolve(v||null);
    });
    document.body.appendChild(m);
  });
}
var HTML2PDF_SRC='https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
// 숨은 틀에 그려서 📄 PDF 파일로 저장하거나 🖨️ 인쇄 창 열기 (팝업 차단 걱정 없음)
//  fitOne=true면 한 장에 들어가도록 글자를 줄이고 세로·가로 중 고름. fileName = PDF 파일 이름
async function printDoc(h, fitOne, fileName){
  var mode=await choosePdfOrPrint(); if(!mode) return;
  var old=$('sp-print-frame'); if(old) old.remove();
  var fr=document.createElement('iframe'); fr.id='sp-print-frame';
  // 실제 인쇄 영역 크기(A4 − 여백, 96dpi)로 화면 밖에 그려 보고, 넘치면 글자를 줄여 한 장에 맞춤.
  //  세로·가로를 둘 다 해 보고 글자를 더 크게 쓸 수 있는 방향으로 인쇄
  var margin=fitOne?12:8, land=false;
  fr.style.cssText='position:fixed;left:-20000px;top:0;width:'+(fitOne?703:733)+'px;height:1032px;border:0;';
  document.body.appendChild(fr);
  var doc=fr.contentWindow.document; doc.open(); doc.write(h); doc.close();
  var fit=function(){
    if(!fitOne){   // ✂️ 개인 명세서: 내용이 칸보다 긴 학생만 그 칸의 글자를 조금씩 줄여 금액이 잘리지 않게
      [].forEach.call(doc.querySelectorAll('.slip'), function(s){
        var fs=parseFloat(doc.defaultView.getComputedStyle(s).fontSize)||12;
        while((s.scrollHeight>s.clientHeight || s.scrollWidth>s.clientWidth) && fs>6){ fs-=0.25; s.style.fontSize=fs+'px'; }
      });
      return;
    }
    var root=doc.documentElement, fs0=parseFloat(getComputedStyle(root).getPropertyValue('--fs'))||14;
    var setFs=function(fs){ root.style.setProperty('--fs', fs+'px'); root.style.setProperty('--pd', Math.max(2,Math.round(fs*0.3))+'px '+Math.max(3,Math.round(fs*0.45))+'px'); };
    var tryAt=function(land){
      var W=land?1047:703, H=land?703:1032, fs=fs0;
      fr.style.width=W+'px'; fr.style.height=H+'px'; root.style.removeProperty('--fs'); root.style.removeProperty('--pd');
      while((root.scrollHeight>H+2 || root.scrollWidth>W+2) && fs>9){ fs-=0.5; setFs(fs); }
      return fs;
    };
    var p=tryAt(false), l=tryAt(true); land=l>p;
    var pg=doc.getElementById('pg'); if(pg) pg.textContent='@page{size:A4 '+(land?'landscape':'portrait')+';margin:12mm}';
    tryAt(land);
  };
  // 📄 PDF: 틀 안에서 html2pdf(html2canvas + jsPDF)로 A4 PDF를 만들어 바로 내려받음
  var savePdf=function(){
    if(typeof showLoading==='function') showLoading();
    var done=function(msg){ if(typeof hideLoading==='function') hideLoading(); if(msg) alert(msg); };
    var s=doc.createElement('script'); s.src=HTML2PDF_SRC;
    s.onerror=function(){ done('PDF 도구를 불러오지 못했어요. 인터넷 연결을 확인하거나 🖨️ 인쇄하기 → PDF로 저장을 써 주세요.'); };
    s.onload=function(){
      var name=String(fileName||'문서').replace(/[\\\\/:*?"<>|]/g,'_')+'.pdf';
      fr.contentWindow.html2pdf().set({
        margin: margin, filename: name, image: { type:'jpeg', quality:0.96 },
        html2canvas: { scale:2, useCORS:true, backgroundColor:'#ffffff' },
        jsPDF: { unit:'mm', format:'a4', orientation: land?'landscape':'portrait' },
        pagebreak: { mode:['css','legacy'], after:'.page' }
      }).from(doc.body).save().then(function(){ done(); showToast('📄 '+name+' 을(를) 내려받았어요.', 3500); })
        .catch(function(e){ done('PDF를 만들지 못했어요: '+(e&&e.message||e)); });
    };
    doc.head.appendChild(s);
  };
  var go=function(){
    try{ fit(); }catch(e){}
    if(mode==='pdf') return savePdf();
    try{ fr.contentWindow.focus(); fr.contentWindow.print(); }catch(e){ alert('인쇄 창을 열지 못했어요: '+e.message); }
  };
  var waitFonts=function(){ (doc.fonts&&doc.fonts.ready?doc.fonts.ready:Promise.resolve()).then(function(){ setTimeout(go,150); }); };
  if(doc.readyState==='complete') waitFonts(); else fr.onload=waitFonts;
}
// 명세표 HTML 만들기 (지금 스마트 월급 표에 적힌 값). 학생이 없으면 ''
// 지금 스마트 월급 표에 적힌 값 (선생님 0번은 뺌). 명세표·개인 명세서가 함께 씀
//  🏛️ 세금 = 기본금에서 뺀 공제 항목(소득세 등)을 모두 더한 돈 → 국고 (연체 월세는 주인에게 가므로 세금이 아님)
function payrollPrintData(){
  var cols=getEffectiveCols(), hasRent=!!document.querySelector('[id^="sp-rent-"]');
  var num=function(id){ return parseInt(($(id)||{}).value)||0; };
  var hasDed=cols.some(function(c){ return c.type==='deduct'; });
  var rows=[], tot={base:0, cols:cols.map(function(){ return 0; }), tax:0, rent:0, net:0};
  _payrollList.forEach(function(s,idx){
    if(String(s.studentNo)==='0' || !$('sp-base-'+idx)) return;
    var base=payBase(idx), net=base, tax=0, vals=cols.map(function(col,c){ var v=num('sp-col-'+idx+'-'+c); if(col.type==='deduct'){ net-=v; tax+=v; } else net+=v; tot.cols[c]+=v; return v; });
    var rent=num('sp-rent-'+idx); net-=rent;
    tot.base+=base; tot.tax+=tax; tot.rent+=rent; tot.net+=net;
    rows.push({no:s.studentNo, name:s.name||'', job:s.job||'국민', base:base, abs:_payAbs[idx]||0, vals:vals, tax:tax, rent:rent, net:net});
  });
  return {cols:cols, hasRent:hasRent, hasDed:hasDed, rows:rows, tot:tot};
}
// 개인 명세서 HTML: A4 세로, 3칸 × 5줄 = 15명이 한 장, 16명부터 다음 장. 점선 = 자르는 선
function buildPayslipsHtml(title){
  var D=payrollPrintData(), cols=D.cols, rows=D.rows; if(!rows.length) return '';
  var now=new Date(), w=function(n){ return Number(n||0).toLocaleString(); };
  var lines=1+cols.length+(D.hasDed?1:0)+(D.hasRent?1:0), two=lines>7, fs=lines<=4?13:lines<=6?11.5:10.5;   // 줄이 많으면 항목을 두 칸으로 나란히
  var date=now.getFullYear()+'.'+(now.getMonth()+1)+'.'+now.getDate();
  var slip=function(r){
    var it='<div class="ln full"><span>기본금'+(r.abs?' (결석 '+r.abs+'일)':'')+'</span><b>'+w(r.base)+'</b></div>'+
      cols.map(function(c,i){ var d=c.type==='deduct', v=r.vals[i]; return '<div class="ln '+(d?'ded':'add')+'"><span>'+esc(c.name)+'</span><b>'+(v?(d?'−':'+')+w(v):'-')+'</b></div>'; }).join('')+
      (D.hasDed?'<div class="ln tax"><span>🏛️ 세금 합계</span><b>'+w(r.tax)+'</b></div>':'')+
      (D.hasRent?'<div class="ln rent"><span>🏠 연체 월세</span><b>'+(r.rent?'−'+w(r.rent):'-')+'</b></div>':'');
    return '<div class="slip"><div class="st">💰 '+esc(title)+'</div><div class="who"><b>'+esc(r.no)+'번 '+esc(r.name)+'</b><span>'+esc(r.job)+'</span></div>'+
      '<div class="its'+(two?' two':'')+'">'+it+'</div><div class="net"><span>실수령액</span><b>'+w(r.net)+' <small>머니</small></b></div><div class="dt">'+date+(D.hasDed?' · 세금은 국고로':'')+'</div></div>';
  };
  var pages=[]; for(var i=0;i<rows.length;i+=15) pages.push(rows.slice(i,i+15));
  var h='<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>'+esc(title)+'</title>'+
    '<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">'+
    '<style>@page{size:A4 portrait;margin:8mm}'+
    '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
    'body{margin:0;font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#1E293B;font-size:'+fs+'px}'+
    '.page{width:194mm;height:280mm;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(5,1fr);break-after:page;page-break-after:always;overflow:hidden}'+
    '.page:last-child{break-after:auto;page-break-after:auto}'+
    '.slip{border:1px dashed #94A3B8;padding:2.5mm 3mm;display:flex;flex-direction:column;overflow:hidden}'+
    '.st{font-family:Jua,sans-serif;font-size:1.05em;color:#B45309;border-bottom:2px solid #F59E0B;padding-bottom:1mm;margin-bottom:1.2mm;overflow-wrap:anywhere}'+
    // 직업이 길면 이름 아랫줄로 내려가 모두 보임 (이름이 밀려 세로로 꺾이지 않게)
    '.who{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:0 6px;margin-bottom:1mm}.who b{font-size:1.15em;max-width:100%;overflow-wrap:anywhere}.who span{color:#64748B;font-size:.9em;max-width:100%;word-break:keep-all;overflow-wrap:anywhere}'+
    '.its{flex:1}.ln{display:flex;justify-content:space-between;gap:4px;padding:.1em 0;border-bottom:1px dotted #E2E8F0}.ln b{font-variant-numeric:tabular-nums;white-space:nowrap}'+
    '.its.two{display:grid;grid-template-columns:1fr 1fr;gap:0 10px;align-content:start}.two .full,.two .tax,.two .rent{grid-column:1/-1}'+
    '.ln.ded b{color:#DC2626}.ln.add b{color:#059669}.ln.tax{color:#9A3412;font-weight:700;background:#FFF7ED}.ln.rent b{color:#B45309}'+
    '.net{display:flex;justify-content:space-between;align-items:baseline;background:#ECFDF5;border-radius:2mm;padding:1mm 2mm;margin-top:1mm}.net span{color:#047857;font-weight:700}.net b{font-family:Jua,sans-serif;font-weight:400;font-size:1.45em;color:#047857}.net small{font-size:.6em}'+
    '.dt{font-size:.78em;color:#94A3B8;text-align:right;margin-top:.6mm}'+
    '</style></head><body>';
  pages.forEach(function(p){ h+='<div class="page">'+p.map(slip).join('')+'</div>'; });
  return h+'</body></html>';
}
function buildPayrollPrintHtml(title){
  var now=new Date();
  var D=payrollPrintData(), cols=D.cols, hasRent=D.hasRent, hasDed=D.hasDed, rows=D.rows, tot=D.tot;
  var w=function(n){ return Number(n||0).toLocaleString(); };
  if(!rows.length) return '';
  var landscape=cols.length+(hasDed?1:0)+(hasRent?1:0)>3;   // 기본금·실수령액 말고 4칸 이상이면 가로
  // 학생 수에 따라 글자·칸 크기 (게시용이라 적을수록 크게)
  var n=rows.length, fs=n<=10?18:n<=16?16:n<=24?14:n<=32?13:12, pad=n<=10?'10px 10px':n<=16?'7px 9px':n<=24?'5px 8px':n<=32?'4px 6px':'3px 5px', h1=n<=16?38:32;
  var th=function(t,cls){ return '<th class="'+(cls||'')+'">'+t+'</th>'; };
  var h='<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>'+esc(title)+'</title>'+
    '<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">'+
    '<style id="pg">@page{size:A4 '+(landscape?'landscape':'portrait')+';margin:12mm}</style>'+
    '<style>'+
    '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
    'body{margin:0;font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#1E293B}'+
    '.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:4px solid #F59E0B;padding-bottom:8px;margin-bottom:12px}'+
    '.hd h1{font-family:Jua,sans-serif;font-weight:400;font-size:'+h1+'px;margin:0;color:#B45309}'+
    '.hd .sub{font-size:13px;color:#475569;text-align:right;line-height:1.6}'+
    // 글자·칸 크기는 변수로 → 인쇄 직전에 한 장에 들어가도록 줄일 수 있게 (printSmartPayroll)
    ':root{--fs:'+fs+'px;--pd:'+pad+'}'+
    'table{width:100%;border-collapse:collapse;font-size:var(--fs)}'+
    'th,td{border:1px solid #CBD5E1;padding:var(--pd);text-align:center;white-space:nowrap}'+
    'th{background:#1E293B;color:#fff;font-weight:700}'+
    'th.base{background:#2563EB}th.ded{background:#DC2626}th.add{background:#059669}th.rent{background:#D97706}th.net{background:#047857}th.tax{background:#9A3412}'+
    'td.tax{color:#9A3412;font-weight:700;background:#FFF7ED !important}tfoot td.tax{background:#FED7AA !important}'+
    '.taxbox{margin:0 0 10px;line-height:1.5;padding:8px 14px;border-radius:12px;background:#FFF7ED;border:2px solid #FDBA74;color:#7C2D12;font-size:15px}'+
    '.taxbox b{font-family:Jua,sans-serif;font-weight:400;font-size:22px;color:#9A3412}'+
    'tbody tr:nth-child(even) td{background:#F8FAFC}'+
    'td.name{font-weight:700;text-align:left}td.job{color:#475569;font-size:.92em}'+
    'td.m{text-align:right;font-variant-numeric:tabular-nums}td.ded{color:#DC2626}td.add{color:#059669}td.rent{color:#B45309}'+
    'td.net{font-family:Jua,sans-serif;font-size:1.15em;color:#047857;background:#ECFDF5 !important}'+
    'tfoot td{background:#FEF3C7 !important;font-weight:700;border-top:2px solid #F59E0B}tfoot td.net{background:#D1FAE5 !important}'+
    '.ft{display:flex;justify-content:space-between;align-items:flex-end;margin-top:12px;font-size:12px;color:#64748B;gap:16px}'+
    '.sign{font-size:15px;color:#1E293B;white-space:nowrap}.sign span{display:inline-block;width:110px;border-bottom:1.5px solid #1E293B;margin:0 6px}'+
    'tr{page-break-inside:avoid}thead{display:table-header-group}'+
    '</style></head><body>';
  h+='<div class="hd"><h1>💰 '+esc(title)+'</h1><div class="sub">작성일 '+now.getFullYear()+'년 '+(now.getMonth()+1)+'월 '+now.getDate()+'일<br>학생 '+rows.length+'명 · 실수령액 합계 <b>'+w(tot.net)+' 머니</b>'+(hasDed?'<br>걷힌 세금 <b>'+w(tot.tax)+' 머니</b> → 국고':'')+'</div></div>';
  if(hasDed) h+='<div class="taxbox">🏛️ 이번 급여에서 걷힌 세금 <b>'+w(tot.tax)+' 머니</b>는 우리 반 <b style="font-size:18px">국고</b>로 들어가요. <span style="font-size:13px;color:#9A3412;">(세금 = '+cols.filter(function(c){ return c.type==='deduct'; }).map(function(c){ return esc(c.name); }).join(' + ')+')</span></div>';
  h+='<table><thead><tr>'+th('번호')+th('이름')+th('직업')+th('기본금 (+)','base')+
    cols.map(function(c){ return th(esc(c.name)+(c.type==='deduct'?' (−)':' (+)'), c.type==='deduct'?'ded':'add'); }).join('')+
    (hasDed?th('🏛️ 세금 합계','tax'):'')+(hasRent?th('🏠 연체 월세 (−)','rent'):'')+th('실수령액','net')+'</tr></thead><tbody>';
  rows.forEach(function(r){
    h+='<tr><td>'+esc(r.no)+'</td><td class="name">'+esc(r.name)+'</td><td class="job">'+esc(r.job)+'</td><td class="m">'+(r.abs?'<span style="font-size:.75em;color:#C2410C;">결석 '+r.abs+'일</span> ':'')+w(r.base)+'</td>'+
      r.vals.map(function(v,c){ var d=cols[c].type==='deduct'; return '<td class="m '+(d?'ded':'add')+'">'+(v?(d?'−':'+')+w(v):'-')+'</td>'; }).join('')+
      (hasDed?'<td class="m tax">'+w(r.tax)+'</td>':'')+(hasRent?'<td class="m rent">'+(r.rent?'−'+w(r.rent):'-')+'</td>':'')+'<td class="m net">'+w(r.net)+'</td></tr>';
  });
  h+='</tbody><tfoot><tr><td colspan="3">합 계</td><td class="m">'+w(tot.base)+'</td>'+
    tot.cols.map(function(v,c){ return '<td class="m">'+(cols[c].type==='deduct'?'−':'+')+w(v)+'</td>'; }).join('')+
    (hasDed?'<td class="m tax">'+w(tot.tax)+'</td>':'')+(hasRent?'<td class="m">−'+w(tot.rent)+'</td>':'')+'<td class="m net">'+w(tot.net)+'</td></tr></tfoot></table>';
  var notes=[];
  if(cols.some(isIncomeTaxCol)) notes.push('소득세: 기본금의 10% (총 자산 '+INCOME_TAX_RICH_LINE.toLocaleString()+' 머니 이상은 20%)');
  if(rows.some(function(r){ return r.abs; })) notes.push('🤒 결석한 학생의 기본금 = 원래 기본금 − (기본금 ÷ 5일 × 결석 일수)');
  if(hasRent) notes.push('🏠 연체 월세: 월급에서 먼저 갚은 금액');
  if(hasDed) notes.push('🏛️ 세금 합계 = 기본금에서 뺀 공제 항목을 모두 더한 돈 (국고로 들어가요)');
  notes.push('실수령액 = 기본금 + 수입 항목 − 세금'+(hasRent?' − 연체 월세':''));
  h+='<div class="ft"><div>'+notes.map(esc).join(' · ')+'</div><div class="sign">담임 선생님 확인<span></span>(인)</div></div>';
  h+='</body></html>';
  return h;
}

// ============================================================
// 🖨️ 재산조사국: 학생별 자산 보고서 인쇄 · PDF 저장 (A4 한 장에 맞춤)
//  카드 · 예금 · 주식 평가액 · 금융 자산 합계 · 부동산(가진 자리·사물함과 지금 매매가) · 신용점수 — 선생님 0번은 뺌
//  서버: getClassStats · getRealEstateList
// ============================================================
function printAssetReport(){
  var cc=_cc||_adminCC; if(!cc) return alert('학급 정보를 찾을 수 없어요.');
  showLoading();
  google.script.run.withSuccessHandler(function(st){
    google.script.run.withSuccessHandler(function(re){
      hideLoading();
      if(!st||!st.success) return alert((st&&st.msg)||'자산 정보를 불러오지 못했어요.');
      var h=buildAssetReportHtml(st, (re&&re.success)?re.list:[]);
      if(!h) return alert('인쇄할 학생이 없어요.');
      var d=new Date(); printDoc(h, true, '학생별 자산 보고서 '+d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate());
    }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); }).getRealEstateList(cc);
  }).withFailureHandler(function(e){ hideLoading(); alert('오류: '+e.message); }).getClassStats(cc);
}
function buildAssetReportHtml(st, reList){
  var w=function(n){ return Number(n||0).toLocaleString(); }, now=new Date();
  var re={};   // 학생번호 → {names:[], value}
  (reList||[]).forEach(function(x){
    if(String(x.status)==='매물' || x.ownerNo===''||x.ownerNo==null) return;
    var k=String(x.ownerNo); re[k]=re[k]||{names:[],value:0};
    re[k].names.push(String(x.assetNo)+(x.name?' '+x.name:'')); re[k].value+=Number(x.price)||0;
  });
  var rows=(st.students||[]).filter(function(s){ return String(s.no)!=='0'; });
  if(!rows.length) return '';
  var tot={card:0,bank:0,stock:0,fin:0,re:0};
  rows.forEach(function(s){ var r=re[String(s.no)]; tot.card+=s.card||0; tot.bank+=s.bank||0; tot.stock+=s.stock||0; tot.fin+=s.total||0; tot.re+=r?r.value:0; });
  var n=rows.length, fs=n<=12?16:n<=20?14:n<=28?13:12;
  var h='<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>학생별 자산 보고서</title>'+
    '<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">'+
    '<style id="pg">@page{size:A4 portrait;margin:12mm}</style><style>'+
    '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
    'body{margin:0;font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#1E293B}'+
    '.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:4px solid #F97316;padding-bottom:8px;margin-bottom:10px}'+
    '.hd h1{font-family:Jua,sans-serif;font-weight:400;font-size:32px;margin:0;color:#C2410C}.hd .sub{font-size:13px;color:#475569;text-align:right;line-height:1.6}'+
    '.sum{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-bottom:10px}.sum div{border-radius:10px;padding:6px 8px;font-size:12px;color:#475569;background:#F8FAFC;border:1.5px solid #E2E8F0}'+
    '.sum b{display:block;font-family:Jua,sans-serif;font-weight:400;font-size:18px;color:#1E293B}'+
    ':root{--fs:'+fs+'px;--pd:5px 7px}table{width:100%;border-collapse:collapse;font-size:var(--fs)}'+
    'th,td{border:1px solid #CBD5E1;padding:var(--pd);text-align:center;white-space:nowrap}'+
    'th{background:#1E293B;color:#fff}th.card{background:#2563EB}th.bank{background:#059669}th.stock{background:#DC2626}th.fin{background:#7C2D12}th.re{background:#D97706}th.cr{background:#475569}'+
    'tbody tr:nth-child(even) td{background:#F8FAFC}td.m{text-align:right;font-variant-numeric:tabular-nums}td.name{font-weight:700;text-align:left}td.job{color:#475569;font-size:.9em}'+
    'td.fin{font-family:Jua,sans-serif;font-size:1.1em;color:#7C2D12;background:#FFF7ED !important}td.re{white-space:normal;text-align:left;font-size:.88em;color:#92400E;max-width:170px}'+
    'td.rk{font-weight:700}tr.r1 td.rk{color:#CA8A04}tr.r2 td.rk{color:#64748B}tr.r3 td.rk{color:#C2410C}'+
    'tfoot td{background:#FEF3C7 !important;font-weight:700;border-top:2px solid #F59E0B}'+
    '.ft{margin-top:10px;font-size:12px;color:#64748B;display:flex;justify-content:space-between;gap:12px}.sign{font-size:15px;color:#1E293B;white-space:nowrap}.sign span{display:inline-block;width:110px;border-bottom:1.5px solid #1E293B;margin:0 6px}'+
    'tr{page-break-inside:avoid}thead{display:table-header-group}</style></head><body>';
  h+='<div class="hd"><h1>🔍 학생별 자산 보고서</h1><div class="sub">재산조사국 · '+now.getFullYear()+'년 '+(now.getMonth()+1)+'월 '+now.getDate()+'일<br>학생 '+n+'명</div></div>';
  h+='<div class="sum"><div>💳 카드 합계<b>'+w(tot.card)+'</b></div><div>🏦 예금 합계<b>'+w(tot.bank)+'</b></div><div>📈 주식 평가액<b>'+w(tot.stock)+'</b></div>'+
    '<div>💰 금융 자산 합계<b>'+w(tot.fin)+'</b></div><div>🏠 부동산 매매가<b>'+w(tot.re)+'</b></div></div>';
  h+='<table><thead><tr><th>순위</th><th>번호</th><th>이름</th><th>직업</th><th class="card">💳 카드</th><th class="bank">🏦 예금</th><th class="stock">📈 주식</th><th class="fin">💰 금융 자산</th><th class="re">🏠 부동산</th><th class="cr">⭐ 신용</th></tr></thead><tbody>';
  rows.forEach(function(s,i){
    var r=re[String(s.no)], g=(typeof creditGrade==='function')?creditGrade(s.credit||0):{label:''};
    h+='<tr class="r'+(i+1)+'"><td class="rk">'+(i<3?['🥇','🥈','🥉'][i]:i+1)+'</td><td>'+esc(s.no)+'</td><td class="name">'+esc(s.name)+'</td><td class="job">'+esc(s.job||'국민')+'</td>'+
      '<td class="m">'+w(s.card)+'</td><td class="m">'+w(s.bank)+'</td><td class="m">'+w(s.stock)+'</td><td class="m fin">'+w(s.total)+'</td>'+
      '<td class="re">'+(r?esc(r.names.join(', '))+' <b>('+w(r.value)+')</b>':'-')+'</td><td>'+(s.credit||0)+'점'+(g.label?' <small>'+esc(g.label)+'</small>':'')+'</td></tr>';
  });
  h+='</tbody><tfoot><tr><td colspan="4">합 계</td><td class="m">'+w(tot.card)+'</td><td class="m">'+w(tot.bank)+'</td><td class="m">'+w(tot.stock)+'</td><td class="m fin">'+w(tot.fin)+'</td><td class="m">'+w(tot.re)+'</td><td></td></tr></tfoot></table>';
  h+='<div class="ft"><div>금융 자산 = 카드 + 예금 + 주식(지금 시세) · 부동산은 지금 매매가(뉴스 반영)로 따로 적었어요 · 순위는 금융 자산 기준</div><div class="sign">재산조사국장 확인<span></span></div></div>';
  return h+'</body></html>';
}


// ============================================================
// 🧾 주말·월말 정산 (마스터 → 급여 지급 → 🧾 주말·월말 정산, 설정 period로 고름) — 서버 getMonthSettle · previewMonthSettle · confirmMonthSettle · setMonthSettleConfig
// ============================================================
var _ms = null, _msPrev = null;
// 정산 주기 낱말: 주말(한 주) / 월말(한 달)
function msWord(period) {
  return period === 'month' ? { n: '월말', u: '달', t: '이번 달', one: '한 달', eun: '달은' } : { n: '주말', u: '주', t: '이번 주', one: '한 주', eun: '주는' };
}
function msPeriodOf(key) { return String(key || '').split('_')[0].length === 7 ? 'month' : 'week'; }
function msOverlapTxt(p) { return p.overlap && p.overlap.length ? '\n\n⚠️ 날짜가 겹치는 기간을 이미 정산했어요: ' + p.overlap.join(', ') + '\n지금 정산하면 같은 소비가 두 번 계산돼요.' : ''; }
var MS_FIELDS = [
  { k: 'saveBelow', t: '절약세 기준 소비율', u: '% 미만', h: '이보다 적게 쓰면 절약세' },
  { k: 'saveRate', t: '절약세율', u: '%', h: '정산 때 카드 잔액의 몇 % (예금은 빼고)' },
  { k: 'refundAbove', t: '환급 기준 소비율', u: '% 초과', h: '이보다 많이 쓰면 환급' },
  { k: 'refundRate', t: '환급률', u: '%', h: '기준을 넘게 쓴 금액의 몇 %' },
  { k: 'refundCap', t: '1인당 환급 상한', u: '머니', h: '0이면 상한 없음' },
  { k: 'poolPct', t: '환급 재원 한도', u: '% (국고)', h: '이번 정산 절약세 + 국고 잔액의 몇 %까지' }
];
// 📖 정산 기준 설명 (선생님 화면 · 학생 명세서 함께 씀). c = 지금 기준값, 예시 숫자도 기준값으로 계산
function msExplainHtml(c, forStudent) {
  var W = function (n) { return Math.floor(n).toLocaleString() + ' 머니'; }, P = msWord(c.period);
  var inc = 10000, lowPct = Math.max(0, Math.floor(c.saveBelow / 2)), lowSpend = inc * lowPct / 100, card = 6000;
  var tax = Math.floor(card * c.saveRate / 100);
  var midPct = Math.round((c.saveBelow + c.refundAbove) / 2), hiPct = Math.min(100, c.refundAbove + 30), hiSpend = inc * hiPct / 100;
  var over = hiSpend - inc * c.refundAbove / 100, ref = Math.floor(over * c.refundRate / 100), capped = c.refundCap > 0 && ref > c.refundCap;
  var tr = 20000, poolTax = 300, pool = poolTax + Math.floor(tr * c.poolPct / 100), want = pool * 2;
  var sec = function (ic, t, body, cls) { return '<div class="mse-sec' + (cls ? ' ' + cls : '') + '"><div class="mse-t">' + ic + ' ' + t + '</div>' + body + '</div>'; };
  var ex = function (s) { return '<div class="mse-ex">✏️ <b>예시</b> ' + s + '</div>'; };
  var h = '<details class="mse"' + (forStudent ? '' : '') + '><summary>📖 정산 기준 자세히 알아보기 <small>자산 · 인정 소비 · 소비율 · 절약세 · 환급</small></summary><div class="mse-body">';
  h += sec('🤔', P.n + ' 정산은 왜 할까요?', '<p>돈을 모으기만 하고 전혀 쓰지 않으면 우리 반 가게와 나라 살림이 돌아가지 않아요. 그래서 ' + P.one + ' 동안 <b>가진 자산에 비해 얼마나 썼는지</b>를 보고, 너무 적게 쓴 사람은 <b>절약세</b>를 조금 내고, 많이 쓴 사람은 <b>환급</b>으로 조금 돌려받아요. 진짜 나라의 <b>연말정산</b>처럼, 우리 반은 ' + (P.u === '달' ? '한 달' : '한 주(월요일~일요일)') + '마다 해 보는 거예요.</p>');
  h += sec('💼', '현재 자산 — 정산할 때 가진 돈 모두', '<div class="mse-f">현재 자산 = 카드 잔액 + 예금 + 주식 평가액</div><p>' + P.t + '에 주급을 얼마 받았는지가 아니라 <b>지금 가진 돈 전체</b>를 봐요. 그래서 많이 모아 둔 사람은 그만큼 더 써야 절약세를 피할 수 있어요.</p><p>자산도 소비도 <b>0</b>이면 <b>➖ 대상 아님</b>이에요.</p>');
  h += sec('🛒', '인정 소비 — 그 ' + P.u + '에 우리 반 나라 안에서 쓴 돈', '<p>매점·도매상 구매, 간식, 아바타 아이템, 세금, 국고 기부, 월세·전세·자리 매입, 복권, 증권 정보, 지출로 기록한 돈이에요.</p><p>📈 <b>주식</b>은 그 ' + P.u + '에 <b>산 금액 − 판 금액</b>이 남을 때만 소비로 쳐요. (5,000 머니어치 사고 5,000 머니어치 팔면 소비 0)</p><p class="mse-no">❌ 소비가 아닌 것: <b>예금</b>(돈을 모아 두는 것), <b>벌금</b>(벌을 받은 것), 선생님 잔액 조정, 지난 정산 절약세</p>');
  h += sec('📊', '소비율 — 가진 자산에 비해 쓴 돈의 비율', '<div class="mse-f">소비율 = ' + P.t + ' 인정 소비 ÷ 현재 자산 × 100</div>' + ex('자산이 ' + W(inc) + '이고 ' + P.t + '에 ' + W(inc * midPct / 100) + '를 썼어요 → ' + (inc * midPct / 100).toLocaleString() + ' ÷ ' + inc.toLocaleString() + ' × 100 = <b>' + midPct + '%</b>') +
    '<div class="mse-scale"><span class="tax">0% ~ ' + c.saveBelow + '% 미만<br><b>🐷 절약세</b></span><span class="none">' + c.saveBelow + '% ~ ' + c.refundAbove + '%<br><b>🙂 정산 없음</b></span><span class="refund">' + c.refundAbove + '% 초과<br><b>🎁 환급</b></span></div>');
  h += sec('🐷', '절약세 — 너무 적게 썼을 때 (소비율 ' + c.saveBelow + '% 미만)', '<div class="mse-f">절약세 = 정산할 때 카드 잔액 × ' + c.saveRate + '%</div><p>쓰지 않고 쌓아 둔 돈에 조금 붙는 세금이에요. <b>예금에 넣어 둔 돈은 빼고 카드 잔액에만</b> 붙어요. 걷은 절약세는 <b>국고</b>로 들어가요.</p>' +
    ex('자산 ' + W(inc) + ', 소비 ' + W(lowSpend) + ' → 소비율 ' + lowPct + '% (' + c.saveBelow + '% 미만) → 카드 잔액이 ' + W(card) + '면 절약세 <b>' + W(tax) + '</b>'), 'tax');
  h += sec('🙂', '정산 없음 (소비율 ' + c.saveBelow + '% ~ ' + c.refundAbove + '%)', '<p>알맞게 쓰고 알맞게 모았어요. 내는 돈도 받는 돈도 없어요.</p>' + ex('자산 ' + W(inc) + ', 소비 ' + W(inc * midPct / 100) + ' → 소비율 ' + midPct + '% → <b>0 머니</b>'), 'none');
  h += sec('🎁', '환급 — 많이 썼을 때 (소비율 ' + c.refundAbove + '% 초과)', '<div class="mse-f">환급 = (인정 소비 − 현재 자산 × ' + c.refundAbove + '%) × ' + c.refundRate + '%</div><p>기준(' + c.refundAbove + '%)보다 <b>넘게 쓴 부분</b>의 ' + c.refundRate + '%를 국고에서 돌려줘요. 쓴 돈 전부가 아니라 넘게 쓴 부분에만 붙어요.' + (c.refundCap > 0 ? ' 한 사람이 받을 수 있는 환급은 최대 <b>' + W(c.refundCap) + '</b>예요.' : ' 한 사람당 상한은 없어요.') + '</p>' +
    ex('자산 ' + W(inc) + ', 소비 ' + W(hiSpend) + ' → 소비율 ' + hiPct + '% → 넘게 쓴 금액 ' + hiSpend.toLocaleString() + ' − ' + (inc * c.refundAbove / 100).toLocaleString() + ' = ' + W(over) + ' → × ' + c.refundRate + '% = <b>' + W(ref) + '</b>' + (capped ? ' → 상한 때문에 <b>' + W(c.refundCap) + '</b>' : '')) +
    '<p class="mse-no">⚠️ 환급을 받으려고 일부러 많이 쓰면 손해예요. ' + W(over) + '를 더 써서 ' + W(ref) + '만 돌려받으니까요.</p>', 'refund');
  h += sec('💰', '환급 재원 한도 — 국고가 모자랄 때', '<div class="mse-f">환급에 쓸 수 있는 돈 = ' + P.t + ' 절약세 합계 + 국고 잔액 × ' + c.poolPct + '%</div><p>환급하려는 돈을 모두 합친 금액이 이 한도보다 많으면, 환급받는 <b>모든 사람의 금액을 같은 비율로</b> 줄여요. 줄인 비율은 결과와 명세서에 나와요.</p>' +
    ex('국고 ' + W(tr) + ', ' + P.t + ' 절약세 ' + W(poolTax) + ' → 한도 ' + poolTax.toLocaleString() + ' + ' + Math.floor(tr * c.poolPct / 100).toLocaleString() + ' = ' + W(pool) + '. 환급 합계가 ' + W(want) + '면 한도의 2배라서 모두 <b>50%</b>만 받아요 (300 → 150).'));
  h += sec('📌', '알아 두기', '<ul><li>모든 금액은 1 머니보다 작은 부분을 <b>버려요</b>(내림).</li><li>같은 ' + P.eun + ' <b>한 번만</b> 정산해요.</li><li>정산 결과는 용돈기입장에 <b>[' + P.n + '정산]</b>으로 남고, 내 결과는 🧾 ' + P.n + '정산 명세서에서 볼 수 있어요.</li>' + (forStudent ? '' : '<li>기준을 바꾸면 <b>다음 정산부터</b> 적용돼요. 이미 정산한 ' + P.eun + ' 그때 기준으로 남아요.</li><li>국고가 너무 줄지 않도록 환급 재원 한도와 1인당 상한을 함께 정해 주세요.</li>') + '</ul>');
  return h + '</div></details>';
}
var MS_KIND = { tax: ['🐷 절약세', 'tax'], none: ['🙂 정산 없음', 'none'], refund: ['🎁 환급', 'refund'], na: ['➖ 대상 아님', 'na'] };
function msWon(n) { return (Number(n) || 0).toLocaleString() + ' 머니'; }

function loadMonthSettle() {
  var box = $('ms-body'); if (!box || !_adminCC) return;
  google.script.run.withSuccessHandler(function (r) {
    if (!r || !r.success) { box.innerHTML = '<div class="empty-msg">불러오지 못했어요: ' + esc(r && r.msg) + '</div>'; return; }
    _ms = r; _msPrev = null;
    renderMonthSettle();
  }).withFailureHandler(function (e) { box.innerHTML = '<div class="empty-msg">오류: ' + esc(e.message) + '</div>'; }).getMonthSettle(_adminCC, _isTeacher === true);
}
function renderMonthSettle() {
  var box = $('ms-body'), c = _ms.cfg, P = msWord(_ms.cfg.period), keep = ($('ms-month') || {}).value;
  if (!_ms.weeks.some(function (w) { return w.key === keep; })) keep = _ms.defaultWeek;
  if ($('ms-title')) $('ms-title').textContent = '🧾 ' + P.n + ' 정산';
  if ($('ms-treasury')) $('ms-treasury').textContent = '🏛️ 지금 국고 ' + msWon(_ms.treasury);
  var h = '<div class="ms-rule">' +
    '<div class="ms-rule-c tax"><b>🐷 절약세</b><span>소비율 <b>' + c.saveBelow + '% 미만</b><br>카드 잔액의 ' + c.saveRate + '% → 국고</span></div>' +
    '<div class="ms-rule-c none"><b>🙂 정산 없음</b><span>소비율 <b>' + c.saveBelow + '% ~ ' + c.refundAbove + '%</b></span></div>' +
    '<div class="ms-rule-c refund"><b>🎁 환급</b><span>소비율 <b>' + c.refundAbove + '% 초과</b><br>넘게 쓴 금액의 ' + c.refundRate + '% ← 국고</span></div></div>';
  h += msExplainHtml(c, false);
  h += '<details class="ms-card ms-set"><summary>⚙️ 정산 기준 바꾸기 <small>저장하면 다음 정산부터 적용돼요</small></summary><div class="ms-period" role="radiogroup" aria-label="정산 주기">' +
    [['week', '🗓️ 주말 정산', '한 주(월~일)마다'], ['month', '📆 월말 정산', '한 달마다']].map(function (x) {
      return '<label><input type="radio" name="ms-period" value="' + x[0] + '"' + (c.period === x[0] ? ' checked' : '') + '><span><b>' + x[1] + '</b>' + x[2] + '</span></label>';
    }).join('') + '</div><div class="ms-set-grid">' +
    MS_FIELDS.map(function (f) {
      return '<label class="ms-f"><span class="ms-f-t">' + f.t + '</span><span class="ms-f-in"><input type="number" min="0" step="' + (f.k === 'refundCap' ? 1 : 0.5) + '" id="ms-c-' + f.k + '" value="' + c[f.k] + '"><em>' + f.u + '</em></span><small>' + f.h + '</small></label>';
    }).join('') + '</div><div class="ms-set-btns"><button class="btn btn-outline btn-sm" onclick="msCfgDefault()">↩️ 기본값</button><button class="btn btn-green btn-sm" onclick="msCfgSave()"><i class="fa-solid fa-floppy-disk"></i> 기준 저장</button></div></details>';
  h += '<div class="ms-card ms-run"><div class="ms-run-row"><label class="ms-month-lb">정산할 ' + P.u + ' <select id="ms-month" onchange="msMonthChanged()">' + _ms.weeks.map(function (w) { return '<option value="' + w.key + '"' + (w.key === keep ? ' selected' : '') + '>' + w.label + '</option>'; }).join('') + '</select></label>' +
    '<span id="ms-month-st" class="ms-st"></span>' +
    '<button class="btn ms-btn-pre" onclick="msPreview()">🔍 미리보기</button>' +
    '<button class="btn ms-btn-go" id="ms-go" onclick="msConfirm()" disabled>✅ 정산 확정</button></div>' +
    '<div class="ms-test-row"><button type="button" class="ms-btn-test" onclick="msTest()">🧪 교사 권한으로 바로 정산 (테스트)</button></div>' +
    '<div class="ms-note">💡 <b>미리보기</b>는 돈을 움직이지 않고 계산만 보여 줘요. 미리보기를 본 뒤에 <b>정산 확정</b>을 누를 수 있어요. 같은 ' + P.eun + ' 한 번만 정산돼요.</div>' +
    '<div id="ms-result"></div></div>';
  h += '<div class="ms-card"><div class="ms-h">📚 정산 기록</div>' + (_ms.history.length ? '<div class="ms-hist">' + _ms.history.map(function (x, i) {
    var s = x.summary || {};
    return '<button class="ms-hist-i" onclick="msShowHist(' + i + ')"><b>' + x.label + '</b><span>🐷 ' + msWon(s.taxTotal) + ' · 🎁 ' + msWon(s.refundPaid) + (s.ratioPct < 100 ? ' (' + s.ratioPct + '%)' : '') + '</span></button>';
  }).join('') + '</div>' : '<div class="empty-msg">아직 정산한 기록이 없어요.</div>') + '</div>';
  box.innerHTML = h;
  msMonthChanged();
}
function msMonthChanged() {
  var ym = ($('ms-month') || {}).value, st = $('ms-month-st'), done = _ms && _ms.doneWeeks.indexOf(ym) >= 0;
  _msPrev = null; if ($('ms-go')) $('ms-go').disabled = true; if ($('ms-result')) $('ms-result').innerHTML = '';
  if (st) { st.className = 'ms-st' + (done ? ' done' : ''); st.textContent = !ym ? '' : done ? '✅ 정산 완료' : ym === _ms.thisWeek ? '⏳ ' + msWord(_ms.cfg.period).t + ' (아직 정산 안 함)' : '🕓 아직 정산 안 함'; }
}
function msCfgRead() { var o = {}; MS_FIELDS.forEach(function (f) { o[f.k] = Number(($('ms-c-' + f.k) || {}).value); }); o.period = (document.querySelector('input[name=ms-period]:checked') || {}).value || _ms.cfg.period; return o; }
function msCfgDefault() { MS_FIELDS.forEach(function (f) { if ($('ms-c-' + f.k)) $('ms-c-' + f.k).value = _ms.defaults[f.k]; }); }
function msCfgSave() {
  var c = msCfgRead();
  for (var i = 0; i < MS_FIELDS.length; i++) { var v = c[MS_FIELDS[i].k]; if (!isFinite(v) || v < 0) return alert(MS_FIELDS[i].t + '을(를) 0 이상의 숫자로 적어 주세요.'); }
  if (c.saveBelow >= c.refundAbove) return alert('절약세 기준 소비율은 환급 기준 소비율보다 작아야 해요.');
  google.script.run.withSuccessHandler(function (r) {
    if (!r || !r.success) return alert((r && r.msg) || '저장하지 못했어요.');
    showToast('✅ ' + r.msg); loadMonthSettle();
  }).withFailureHandler(function (e) { alert('오류: ' + e.message); }).setMonthSettleConfig(_adminCC, c, _isTeacher === true);
}
function msPreview() {
  var ym = ($('ms-month') || {}).value; if (!ym) return alert('정산할 기간을 골라 주세요.');
  showLoading();
  google.script.run.withSuccessHandler(function (r) {
    hideLoading();
    if (!r || !r.success) return alert((r && r.msg) || '계산하지 못했어요.');
    _msPrev = r.done ? null : r;
    $('ms-go').disabled = !!r.done;
    $('ms-result').innerHTML = msTable(r, r.done ? '✅ ' + r.label + '은(는) 이미 정산했어요. (저장된 결과)' : '🔍 ' + r.label + ' 미리보기 — 아직 돈은 움직이지 않았어요' + (r.isThisWeek ? ' · ⚠️ ' + msWord(msPeriodOf(ym)).t + ' 지금까지의 기록이에요' : '') + (r.overlap && r.overlap.length ? '<div class="ms-note">⚠️ 날짜가 겹치는 기간을 이미 정산했어요: <b>' + r.overlap.join(', ') + '</b> — 정산하면 같은 소비가 두 번 계산돼요.</div>' : ''));
    if (typeof salMotion === 'function') salMotion($('ms-result').children, 10);
  }).withFailureHandler(function (e) { hideLoading(); alert('오류: ' + e.message); }).previewMonthSettle(_adminCC, ym, _isTeacher === true);
}
function msTable(r, title) {
  var s = r.summary || {}, c = r.cfg || {}, old = !!(r.rows || []).length && r.rows[0].asset == null;   // old = 예전 월말 정산 기록(소득 기준)
  var h = '<div class="ms-res-title">' + title + '</div><div class="ms-sum">' +
    '<div class="ms-tile tax"><small>🐷 절약세 총액</small><b>' + msWon(s.taxTotal) + '</b><span>' + (s.taxCnt || 0) + '명 → 국고</span></div>' +
    '<div class="ms-tile refund"><small>🎁 환급 총액</small><b>' + msWon(s.refundPaid) + '</b><span>' + (s.refundCnt || 0) + '명' + (s.ratioPct < 100 ? ' · 조정 전 ' + msWon(s.refundRaw) + ' → <b>' + s.ratioPct + '%</b>로 줄임' : ' · 조정 없음') + '</span></div>' +
    '<div class="ms-tile pool"><small>💰 환급 재원 한도</small><b>' + msWon(s.pool) + '</b><span>절약세 + 국고의 ' + c.poolPct + '%</span></div>' +
    '<div class="ms-tile tr"><small>🏛️ 정산 후 국고</small><b>' + msWon(s.treasuryAfter) + '</b><span>지금 ' + msWon(s.treasuryBefore) + '</span></div></div>';
  h += '<div class="ms-tbl-wrap"><table class="ms-tbl"><thead><tr><th>학생</th><th>' + (old ? '소득' : '현재 자산') + '</th><th>인정 소비</th><th>소비율</th><th>구분</th><th>금액</th></tr></thead><tbody>' +
    (r.rows || []).map(function (x) {
      var k = MS_KIND[x.kind] || ['-', ''], amt = x.kind === 'tax' ? '−' + msWon(x.amount) : x.kind === 'refund' ? '+' + msWon(x.amount) + (x.raw !== x.amount ? '<small>원래 ' + msWon(x.raw) + '</small>' : '') : '-';
      return '<tr class="k-' + k[1] + '"><td>' + esc(x.no) + '번 ' + esc(x.name) + '</td><td>' + msWon(old ? x.income : x.asset) + '</td><td>' + msWon(x.spend) + '</td><td>' + (x.ratio == null ? '-' : x.ratio + '%') +
        '</td><td><span class="ms-kind ' + k[1] + '">' + k[0] + '</span></td><td class="ms-amt">' + amt + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  h += '<div class="ms-note">📌 현재 자산: 카드 + 예금 + 주식 평가액 / 인정 소비: 매점·도매 구매, 간식, 아바타, 세금, 기부, 부동산(임대료·매입), 복권, 증권 정보, 지출 기록, 주식(산 금액 − 판 금액) / 제외: 예금, 벌금, 교사 조정, 지난 정산</div>';
  return h;
}
function msShowHist(i) {
  var x = _ms.history[i]; if (!x) return;
  if ($('ms-month') && _ms.weeks.some(function (w) { return w.key === x.ym; })) $('ms-month').value = x.ym;
  msMonthChanged();
  $('ms-result').innerHTML = msTable(x, '📚 ' + x.label + ' 정산 기록 (' + new Date(x.at).toLocaleDateString('ko-KR') + ' 확정)');
  $('ms-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
// 🧪 선생님 테스트 정산: 미리보기 없이 바로, 이미 정산한 주라도 다시 할 수 있음 (돈은 진짜로 움직임)
function msTest() {
  var ym = ($('ms-month') || {}).value; if (!ym) return alert('정산할 기간을 골라 주세요.');
  var err = function (e) { hideLoading(); alert('오류: ' + e.message); };
  showLoading();
  google.script.run.withSuccessHandler(async function (p) {
    hideLoading();
    if (!p || !p.success) return alert((p && p.msg) || '계산하지 못했어요.');
    var s = p.summary;
    if (!await uiConfirm('🧪 [' + p.label + ' 테스트 정산]\n\n🐷 절약세 ' + msWon(s.taxTotal) + ' (' + s.taxCnt + '명) → 국고\n🎁 환급 ' + msWon(s.refundPaid) + ' (' + s.refundCnt + '명) ← 국고\n\n⚠️ 테스트지만 학생 카드와 국고의 돈이 진짜로 움직여요.\n같은 기간을 여러 번 할 수 있고, 진짜 정산 확정은 따로 할 수 있어요.' + msOverlapTxt(p) + '\n\n지금 정산할까요?')) return;
    showLoading();
    google.script.run.withSuccessHandler(function (r) {
      hideLoading();
      if (!r || !r.success) return alert((r && r.msg) || '정산하지 못했어요.');
      showToast('✅ ' + r.msg); loadMonthSettle();
      if (typeof loadList === 'function') loadList();
    }).withFailureHandler(err).confirmMonthSettle(_adminCC, ym, p.sig, _isTeacher === true, true);
  }).withFailureHandler(err).previewMonthSettle(_adminCC, ym, _isTeacher === true, true);
}
async function msConfirm() {
  var p = _msPrev; if (!p) return alert('먼저 미리보기를 눌러 결과를 확인해 주세요.');
  var s = p.summary, P = msWord(msPeriodOf(p.ym));
  if (!await uiConfirm('🧾 [' + p.label + ' ' + P.n + ' 정산 확정]\n\n🐷 절약세 ' + msWon(s.taxTotal) + ' (' + s.taxCnt + '명) → 국고\n🎁 환급 ' + msWon(s.refundPaid) + ' (' + s.refundCnt + '명) ← 국고' + (s.ratioPct < 100 ? '\n   (재원이 모자라 ' + s.ratioPct + '%로 줄여서 지급)' : '') + '\n🏛️ 정산 후 국고 ' + msWon(s.treasuryAfter) + (p.isThisWeek ? '\n\n⚠️ 이번 ' + P.eun + ' 아직 끝나지 않았어요. 지금 정산하면 남은 날의 거래는 반영되지 않아요.' : '') + msOverlapTxt(p) + '\n\n같은 ' + P.eun + ' 다시 정산할 수 없어요. 확정할까요?')) return;
  showLoading();
  google.script.run.withSuccessHandler(function (r) {
    hideLoading();
    if (!r || !r.success) { alert((r && r.msg) || '정산하지 못했어요.'); if (r && r.changed) msMonthChanged(); return; }
    showToast('✅ ' + r.msg);
    var ym = p.ym; loadMonthSettle();
    setTimeout(function () { if ($('ms-month')) { $('ms-month').value = ym; msMonthChanged(); msPreview(); } }, 900);
    if (typeof loadList === 'function') loadList();
  }).withFailureHandler(function (e) { hideLoading(); alert('오류: ' + e.message); }).confirmMonthSettle(_adminCC, p.ym, p.sig, _isTeacher === true);
}

// ============================================================
// 🖨️ 도매상 상품 목록 PDF 저장 · 인쇄 (도매상인 → 상품 관리 → 상품 목록의 'PDF · 인쇄')
//  서버에서 지금 목록을 다시 받아 학급 게시용 A4로. 40개까지는 한 장에 맞추고, 넘으면 여러 장
// ============================================================
function printWsItems(){
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  var targetCC=_cc||_adminCC, targetSno=_sno||_testStudentNo||'';
  if(typeof showLoading==='function') showLoading();
  google.script.run.withSuccessHandler(async function(r){
    if(typeof hideLoading==='function') hideLoading();
    if(!r||!r.success) return alert((r&&r.msg)||'상품 목록을 불러오지 못했어요.');
    _wsItemsData=r.list; renderWsItemsList();
    if(!r.list.length) return alert('등록된 상품이 없어요. 먼저 상품을 등록해 주세요.');
    var site=((document.querySelector('[data-site-name]')||{}).textContent||'쇼미더머니 나라').trim();
    var title=await uiPrompt('🖨️ 판매 목록 제목을 적어 주세요.\n(다음 창에서 📄 PDF 파일로 저장 또는 🖨️ 인쇄를 골라요)', site+' 판매 목록');
    if(title===null||title===undefined) return;
    title=String(title).trim()||site+' 판매 목록';
    printDoc(buildWsItemsPrintHtml(r.list, title), r.list.length<=45, title);
  }).withFailureHandler(function(e){ if(typeof hideLoading==='function') hideLoading(); alert('오류: '+e.message); })
    .getWholesaleItems(targetCC, targetSno);
}
// 🛒 판매 목록: 목록(상품명) · 내용 · 가격 — 재고는 넣지 않음. 가격은 정가(원가), 뉴스로 바뀐 값은 작게
function buildWsItemsPrintHtml(list, title){
  var cur=esc(window.CURRENCY_NAME||'머니'), n=list.length, now=new Date();
  var w=function(x){ return Number(x||0).toLocaleString('ko-KR'); };
  var fs=n<=12?19:n<=20?17:n<=28?15:n<=36?14:13;
  var h='<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>'+esc(title)+'</title>'+
    '<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">'+
    '<style id="pg">@page{size:A4 portrait;margin:12mm}</style><style>'+
    '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
    'body{margin:0;font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#1E293B}'+
    ':root{--fs:'+fs+'px;--pd:6px 10px}'+
    '.hd{text-align:center;background:#FEF3C7;border:2.5px solid #F59E0B;border-radius:18px 18px 0 0;padding:10px 12px 8px;border-bottom:0}'+
    '.hd h1{font-family:Jua,sans-serif;font-weight:400;font-size:calc(var(--fs) * 1.75);margin:0;color:#1E293B;letter-spacing:1px}'+
    '.hd h1 .c{color:#F97316}.hd .sub{font-size:calc(var(--fs) * .62);color:#92400E;margin-top:2px}'+
    'table{width:100%;border-collapse:separate;border-spacing:0;font-size:var(--fs);border:2.5px solid #F59E0B;border-radius:0 0 18px 18px;overflow:hidden}'+
    'th{background:#F59E0B;color:#fff;font-family:Jua,sans-serif;font-weight:400;font-size:1.08em;padding:var(--pd);letter-spacing:1px}'+
    'th .c{color:#FFF7ED}td{padding:var(--pd);border-top:1px solid #FDE68A;vertical-align:middle}'+
    'td+td,th+th{border-left:1px solid #FDE68A}th+th{border-left-color:#FBBF24}'+
    'tbody tr:nth-child(even) td{background:#FFFBEB}'+
    'td.nm{font-family:Jua,sans-serif;font-size:1.05em;text-align:center;color:#7C2D12;width:23%;word-break:keep-all}'+
    'td.ds{color:#334155;font-size:.86em;line-height:1.45;word-break:keep-all}td.ds div{padding-left:.9em;text-indent:-.9em}'+
    'td.pr{text-align:center;width:19%;white-space:nowrap;font-family:Jua,sans-serif;font-size:1.08em;color:#1E293B}td.pr .c{color:#F97316;font-size:.85em;margin-left:2px}'+
    'td.pr small{display:block;font-family:"Pretendard",sans-serif;font-size:.6em;color:#94A3B8}'+
    'tr.cp td{background:#FFF7ED !important}tr.cp td.nm{color:#C2410C}'+
    '.ft{margin-top:6px;font-size:calc(var(--fs) * .6);color:#94A3B8;text-align:right}tr{page-break-inside:avoid}thead{display:table-header-group}</style></head><body>';
  var t=esc(title).replace(cur,'<span class="c">'+cur+'</span>');
  h+='<div class="hd"><h1>🛒 '+t+'</h1><div class="sub">'+now.getFullYear()+'년 '+(now.getMonth()+1)+'월 '+now.getDate()+'일 · 상품 '+n+'개</div></div>';
  h+='<table><thead><tr><th>목록</th><th>내용</th><th>가격(<span class="c">'+cur+'</span>)</th></tr></thead><tbody>';
  list.forEach(function(x){
    var d=String(x.coupon?(x.note||''):(x.desc||'')).split('\n').filter(function(l){ return l.trim(); });
    var price=x.coupon?x.price:x.basePrice;
    h+='<tr'+(x.coupon?' class="cp"':'')+'><td class="nm">'+esc(x.name)+'</td>'+
      '<td class="ds">'+(d.length?d.map(function(l){ l=l.trim(); return '<div>'+(/^[-·•]/.test(l)?'':'- ')+esc(l)+'</div>'; }).join(''):'')+'</td>'+
      '<td class="pr">'+w(price)+'<span class="c">'+cur+'</span>'+(!x.coupon&&x.price!==x.basePrice?'<small>📰 지금 '+w(x.price)+'</small>':'')+'</td></tr>';
  });
  h+='</tbody></table><div class="ft">물건은 도매상인에게 사요 · '+now.getFullYear()+'.'+(now.getMonth()+1)+'.'+now.getDate()+' 기준</div>';
  return h+'</body></html>';
}
