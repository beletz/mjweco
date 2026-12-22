// ==========================================
// 쇼미더머니 나라 - 백엔드 (Code.gs) v2.0
// ==========================================

// ==========================================
// 웹앱 초기 실행 (템플릿 평가 방식 적용)
// ==========================================
function doGet() {
  // 기존 createHtmlOutputFromFile 대신 createTemplateFromFile을 사용합니다.
  return HtmlService.createTemplateFromFile('Index')
    .evaluate() // 분리된 파일들을 합쳐서 HTML로 굽는(평가하는) 명령어입니다.
    .setTitle('쇼미더머니 나라')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// 다른 HTML 파일의 내용을 본문에 쏙 넣어주는 헬퍼 함수
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function cleanText(text) {
  if (!text) return "";
  return String(text).replace(/[\s\uFEFF\xA0]/g, '');
}

function getTodayStr() {
  var d = new Date();
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

// ── 목록의 줄이 그사이 바뀌었는지 확인 ──
// 목록을 줄 때 그 줄의 지문(chk)도 함께 주고, 고치거나 지울 때 돌려받아 비교함.
// 다른 사람이 먼저 지워 줄 번호가 밀렸거나 같은 것을 두 번 눌렀으면 엉뚱한 줄을 건드리지 않고 거절
var ROW_MOVED_MSG = '그사이 목록이 바뀌었어요. 새로고침한 뒤 다시 해 주세요.';
function _rowChk(row) {
  var r = row.slice(0); while (r.length && r[r.length - 1] === '') r.pop();
  var s = JSON.stringify(r), h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return 'k' + h.toString(36) + '_' + s.length;
}
function _rowMoved(row, chk) { return chk !== undefined && chk !== null && chk !== '' && String(chk) !== _rowChk(row); }
// 시트는 '0301'을 301로 저장하므로 숫자 글자는 숫자로 비교
function _sameCode(a, b) { return a === b || (/^\d+$/.test(a) && /^\d+$/.test(b) && Number(a) === Number(b)); }
function _normNo(v) { var s = cleanText(String(v == null ? '' : v)); return /^\d+$/.test(s) ? String(Number(s)) : s; }

// ============================================================
// 캐시 헬퍼 (CacheService로 반복 시트 읽기 방지)
// ============================================================
function _getCache(type, classCode) {
  try {
    var raw = CacheService.getScriptCache().get(type+'_'+cleanText(classCode));
    return raw ? JSON.parse(raw) : null;
  } catch(e) { return null; }
}

function _setCache(type, classCode, data, ttl) {
  try {
    CacheService.getScriptCache().put(
      type+'_'+cleanText(classCode),
      JSON.stringify(data),
      ttl || 60
    );
  } catch(e) {}
}

function _clearCache(classCode) {
  try {
    var cc = cleanText(classCode);
    CacheService.getScriptCache().removeAll([
      'students_'     + cc,
      'stats_'        + cc,
      'banksettings_' + cc,
      'depcredit_'    + cc
    ]);
  } catch(e) {}
}

// ==========================================
// [교사] 회원가입 / 로그인
// Teachers: [0]이름 [1]이메일 [2]비밀번호 [3]보안질문 [4]보안답변
// ==========================================
function registerTeacher(form) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Teachers');
    if (!sheet) {
      sheet = ss.insertSheet('Teachers');
      sheet.appendRow(['이름','이메일','비밀번호','보안질문','보안답변']);
    }
    var data = sheet.getDataRange().getValues();
    var inputEmail = cleanText(form.email).toLowerCase();
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][1]).toLowerCase() === inputEmail)
        return { success: false, msg: "이미 가입된 이메일 주소입니다." };
    }
    sheet.appendRow([form.name, inputEmail, cleanText(form.password), form.securityQ, form.securityA]);
    return { success: true, msg: "회원가입이 완료되었습니다! 로그인해 주세요." };
  } catch(e) { return { success: false, msg: "오류: " + e.message }; }
}

function loginTeacher(form) {
  try {
    var email   = cleanText(form.email   || form.loginEmail).toLowerCase();
    var inputPw = cleanText(form.password|| form.loginPw);
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Teachers');
    if (!sheet) return { success: false, msg: "가입 정보가 없습니다." };
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][1]).toLowerCase() === email && cleanText(data[i][2]) === inputPw)
        return { success: true, name: data[i][0], isTeacher: true };
    }
    return { success: false, msg: "이메일 또는 비밀번호가 일치하지 않습니다." };
  } catch(e) { return { success: false, msg: "시스템 에러: " + e.message }; }
}

// ==========================================
// [학급] 개설 / 관리자 로그인
// Classes: [0]학급명칭 [1]학급코드 [2]선생님성함 [3]관리자비밀번호
// ==========================================
function createClass(form) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Classes');
    if (!sheet) {
      sheet = ss.insertSheet('Classes');
      sheet.appendRow(['학급명칭','학급코드','선생님성함','관리자비밀번호']);
    }
    var data = sheet.getDataRange().getValues();
    var newCode = cleanText(form.classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][1]) === newCode)
        return { success: false, msg: "이미 존재하는 학급 코드입니다." };
    }
    sheet.appendRow([form.className, newCode, form.adminName, cleanText(form.adminPassword)]);
    return { success: true, msg: "학급이 성공적으로 개설되었습니다!" };
  } catch(e) { return { success: false, msg: "오류: " + e.message }; }
}

function loginClassAdmin(classCode, password) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Classes');
    if (!sheet) return { success: false, msg: "개설된 학급 정보가 없습니다." };
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), cp = cleanText(password);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][1]) === cc && cleanText(data[i][3]) === cp)
        return { success: true, className: data[i][0], adminName: data[i][2], classCode: data[i][1] };
    }
    return { success: false, msg: "학급 코드 또는 비밀번호가 틀렸습니다." };
  } catch(e) { return { success: false, msg: "오류: " + e.message }; }
}

// ==========================================
// [학생] 명단 관리
// Students: [0]학급코드 [1]학생번호 [2]이름 [3]직업 [4]카드잔액 [5]은행잔액 [6]신용점수 [7]학생코드
// ==========================================
function getOrCreateStudentsSheet(ss) {
  var sheet = ss.getSheetByName('Students');
  if (!sheet) {
    sheet = ss.insertSheet('Students');
    sheet.appendRow(['학급코드','학생번호','이름','직업','카드잔액','은행잔액','신용점수','학생코드']);
  }
  return sheet;
}

function generateCode() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var code = '';
  for (var i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function getStudentList(classCode) {
  try {
    var cached = _getCache('students', classCode);
    if (cached) return cached;
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var list = [];
    var stockMap = _stockValueMap(cc);   // 주식 평가액 (총 자산에 포함)
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        list.push({
          studentNo: String(data[i][1]),
          name:      data[i][2] || '',
          job:       data[i][3] || '',
          card:      Number(data[i][4]) || 0,
          bank:      Number(data[i][5]) || 0,
          credit:    Number(data[i][6]) || 0,
          code:      data[i][7] || '',
          stock:     stockMap[cleanText(String(data[i][1]))] || 0
        });
      }
    }
    list.sort(function(a,b){ return Number(a.studentNo)-Number(b.studentNo); });
    var result = { success: true, list: list };
    _setCache('students', classCode, result, 15);
    return result;
  } catch(e) { return { success: false, msg: e.message }; }
}
function addStudent(classCode, studentNo, name, job) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = _normNo(studentNo);
    if (!sno) return { success: false, msg: "학생번호를 적어 주세요." };
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc && cleanText(String(data[i][1])) === sno)
        return { success: false, msg: "이미 존재하는 학생번호입니다." };
    }
    var code = generateCode();
    sheet.appendRow([cc, sno, name||'', job||'', 0, 0, 0, code]);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    return { success: true, msg: "학생이 추가되었습니다.", code: code };
  } catch(e) { return { success: false, msg: e.message }; }
}
 
function bulkCreateStudents(classCode, count, startNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var start = parseInt(startNo)||1, cnt = parseInt(count);
    if (isNaN(cnt)||cnt<1||cnt>100) return { success: false, msg: "1~100명 사이로 입력해 주세요." };
    var existing = {};
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) existing[String(data[i][1])] = true;
    }
    var rows = [], added = 0;
    for (var n = start; n < start+cnt; n++) {
      if (!existing[String(n)]) {
        rows.push([cc, String(n), '', '', 0, 0, 0, generateCode()]);
        added++;
      }
    }
    if (rows.length > 0)
      sheet.getRange(sheet.getLastRow()+1, 1, rows.length, 8).setValues(rows);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    return { success: true, msg: added + "명이 생성되었습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}
 
function updateStudent(classCode, studentNo, name, job) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && cleanText(String(data[i][1]))===sno) {
        sheet.getRange(i+1,3).setValue(name||'');
        sheet.getRange(i+1,4).setValue(job||'');
        try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
        return { success: true, msg: "수정되었습니다." };
      }
    }
    return { success: false, msg: "학생을 찾을 수 없습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}
 
function deleteStudent(classCode, studentNo, toTreasury) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var left = _studentLeave(ss, cc, sno, true, toTreasury);   // 남은 재산·기록 정리 (#78)
    var data = sheet.getDataRange().getValues();
    for (var i = data.length-1; i >= 1; i--) {
      if (cleanText(data[i][0])===cc && cleanText(String(data[i][1]))===sno) {
        sheet.deleteRow(i+1);
        try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
        return { success: true, msg: "삭제되었습니다." + (left && left.total > 0 ? (toTreasury === true ? ' 남은 재산 ' + left.total.toLocaleString() + ' 머니는 국고에 넣었어요.' : ' 남은 재산은 없앴어요.') : '') };
      }
    }
    return { success: false, msg: "학생을 찾을 수 없습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}
 
function regenerateStudentCode(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && cleanText(String(data[i][1]))===sno) {
        var newCode = generateCode();
        sheet.getRange(i+1,8).setValue(newCode);
        try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
        return { success: true, code: newCode };
      }
    }
    return { success: false, msg: "학생을 찾을 수 없습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}
 
function regenerateAllCodes(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), cnt = 0;
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc) {
        sheet.getRange(i+1,8).setValue(generateCode());
        cnt++;
      }
    }
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    return { success: true, msg: cnt + "명의 코드가 재생성되었습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [학생] 로그인
// ==========================================
function loginStudent(classCode, studentNo, studentCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc  = cleanText(classCode);
    var sno = _normNo(studentNo);
    var sc  = cleanText(studentCode).toUpperCase();
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && cleanText(String(data[i][1]))===sno) {
        if (!sc || !_sameCode(cleanText(String(data[i][7]||'')).toUpperCase(), sc))
          return { success: false, msg: "학생 코드가 올바르지 않습니다." };
        return {
          success:   true,
          studentNo: data[i][1],
          name:      data[i][2]||'',
          job:       data[i][3]||'',
          card:      Number(data[i][4])||0,
          bank:      Number(data[i][5])||0,
          credit:    Number(data[i][6])||0,
          stock:     _stockValueMap(cc)[sno] || 0
        };
      }
    }
    return { success: false, msg: "학급코드 또는 학생번호가 올바르지 않습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [거래] 트랜잭션 시트
// Transactions: [0]날짜 [1]학급코드 [2]학생번호 [3]내역 [4]수입 [5]지출 [6]누적잔액(카드) [7]구분
// ==========================================
function getOrCreateTransSheet(ss) {
  var sheet = ss.getSheetByName('Transactions');
  if (!sheet) {
    sheet = ss.insertSheet('Transactions');
    sheet.appendRow(['날짜','학급코드','학생번호','내역','수입','지출','누적잔액(카드)','구분']);
  }
  return sheet;
}

function getTransactions(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet = getOrCreateTransSheet(ss);
    var data = tSheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var list = [];
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][1])===cc && cleanText(String(data[i][2]))===sno) {
        list.push({
          rowNo:   i,
          chk:     _rowChk(data[i]),
          date:    data[i][0],
          memo:    data[i][3],
          income:  data[i][4]||'',
          expense: data[i][5]||'',
          balance: data[i][6]||0,
          type:    data[i][7]||''
        });
      }
    }
    list.reverse();
    return { success: true, list: list.slice(0,50) };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 잔액 검증 헬퍼 (파산 방지) ──
function checkBankruptcy(card, bank) {
  return (Number(card)||0) < 0 || (Number(bank)||0) < 0;
}

// ==========================================
// [지출] 학생 직접 지출 기록
// ==========================================
// ==========================================
// [지출] 학생 직접 지출 기록 (LockService 적용)
// ==========================================
function recordExpense(classCode, studentNo, memo, amount) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000); // 5초 대기
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var cc  = cleanText(classCode), sno = cleanText(String(studentNo));
    var amt = parseInt(amount);
    
    if (isNaN(amt)||amt<=0) return { success: false, msg: "금액을 올바르게 입력해 주세요." };
    if (!memo||cleanText(memo)==='') return { success: false, msg: "내역을 입력해 주세요." };
    
    var stuRowIdx = -1, cardBalance = 0;
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
        stuRowIdx = i+1; cardBalance = Number(stuData[i][4])||0; break;
      }
    }
    if (stuRowIdx===-1) return { success: false, msg: "학생 정보를 찾을 수 없습니다." };
    
    var newCard = cardBalance - amt;
    if (newCard < 0) return { success: false, msg: "잔액이 부족합니다. 파산 위기! 카드 잔액: " + cardBalance + " 머니" };
    
    stuSheet.getRange(stuRowIdx,5).setValue(newCard);
    tSheet.appendRow([getTodayStr(), cc, sno, cleanText(memo), '', amt, newCard, '학생직접입력']);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    
    // SpreadSheet가 완전히 업데이트 되도록 강제 적용 (안정성 증가)
    SpreadsheetApp.flush(); 
    
    return { success: true, msg: "지출이 기록되었습니다.", newCard: newCard };
    
  } catch(e) { 
    if(e.message.match(/lock/i)) return { success: false, msg: "🚦 현재 처리량이 많습니다. 2~3초 뒤에 다시 시도해주세요." };
    return { success: false, msg: e.message }; 
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// [수입] 교사 → 학생 지급 (월급/주급/보상)
// ==========================================
function recordIncome(classCode, studentNo, memo, amount, type) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var cc  = cleanText(classCode), sno = cleanText(String(studentNo));
    var amt = parseInt(amount);
    if (isNaN(amt)||amt<=0) return { success: false, msg: "금액을 올바르게 입력해 주세요." };
    if (!memo||cleanText(memo)==='') return { success: false, msg: "내역을 입력해 주세요." };
    var stuRowIdx = -1, cardBalance = 0;
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
        stuRowIdx = i+1; cardBalance = Number(stuData[i][4])||0; break;
      }
    }
    if (stuRowIdx===-1) return { success: false, msg: "학생 정보를 찾을 수 없습니다." };
    var newCard = cardBalance + amt;
    stuSheet.getRange(stuRowIdx,5).setValue(newCard);
    tSheet.appendRow([getTodayStr(), cc, sno, cleanText(memo), amt, '', newCard, type||'교사지급']);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    var rp = _autoRepayAfterIncome(cc, [sno])[sno] || 0;   // 연체 월세부터 먼저 갚음
    return { success: true, msg: "지급 완료!" + (rp ? " (🏠 연체 월세 " + rp + " 머니 자동 상환)" : ""), newCard: newCard - rp };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 전체 학생 일괄 지급 (월급/주급) ──
function recordIncomeBulk(classCode, memo, amount, type) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var cc  = cleanText(classCode);
    var amt = parseInt(amount);
    if (isNaN(amt)||amt<=0) return { success: false, msg: "금액을 올바르게 입력해 주세요." };
    var count = 0, today = getTodayStr();
    var rows = [];
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc) {
        var card = Number(stuData[i][4])||0;
        var newCard = card + amt;
        stuSheet.getRange(i+1,5).setValue(newCard);
        rows.push([today, cc, String(stuData[i][1]), cleanText(memo), amt, '', newCard, type||'일괄지급']);
        count++;
      }
    }
    if (rows.length>0)
      tSheet.getRange(tSheet.getLastRow()+1,1,rows.length,8).setValues(rows);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    var rp = _autoRepayAfterIncome(cc, rows.map(function (r) { return r[2]; })), rpSum = 0;   // 연체 월세부터 먼저 갚음
    Object.keys(rp).forEach(function (k) { rpSum += rp[k]; });
    return { success: true, msg: count + "명에게 " + amt + " 머니 지급 완료!" + (rpSum ? " (🏠 연체 월세 " + Object.keys(rp).length + "명 · " + rpSum + " 머니 자동 상환)" : "") };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [은행] 예금 기능
// Deposits: [0]학급코드 [1]학생번호 [2]예금종류(1~4주) [3]원금 [4]이자율 [5]시작일 [6]만기일 [7]상태(활성/만기/해지)
// ==========================================
function getOrCreateDepositsSheet(ss) {
  var sheet = ss.getSheetByName('Deposits');
  if (!sheet) {
    sheet = ss.insertSheet('Deposits');
    sheet.appendRow(['학급코드','학생번호','예금종류','원금','이자율','시작일','만기일','상태']);
  }
  return sheet;
}

// ── 예금 이자율 설정/조회 (BankSettings 시트) ──
// BankSettings: [0]학급코드 [1]1주이자율 [2]2주이자율 [3]3주이자율 [4]4주이자율 [5]우대금리 [6]우대 기준 신용점수(이상이면 자동 우대)
var PRIME_MIN_DEFAULT = 80;
// 예금 이율: 기간별 이자율(뉴스 반영) + 신용점수가 선생님이 정한 기준 이상이면 우대 금리를 자동으로 더함
function _depositRate(settings, wk, credit) {
  var base = Number({ 1: settings.r1, 2: settings.r2, 3: settings.r3, 4: settings.r4 }[wk]) || 0;
  var min = settings.primeMin == null ? PRIME_MIN_DEFAULT : Number(settings.primeMin);
  var prime = Number(settings.prime) > 0 && (Number(credit) || 0) >= min;
  return { rate: prime ? Math.round((base + Number(settings.prime)) * 100) / 100 : base, base: base, prime: prime, min: min };
}
function getOrCreateBankSettingsSheet(ss) {
  var sheet = ss.getSheetByName('BankSettings');
  if (!sheet) {
    sheet = ss.insertSheet('BankSettings');
    sheet.appendRow(['학급코드','1주이자율','2주이자율','3주이자율','4주이자율','우대금리','우대기준신용']);
  }
  return sheet;
}

function getBankSettings(classCode) {
  try {
    var cached = _getCache('banksettings', classCode);
    if (cached) return cached;
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateBankSettingsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        var p = (data[i][5] !== undefined && data[i][5] !== '') ? Number(data[i][5]) : 2.0;
        var pm = (data[i][6] !== undefined && data[i][6] !== '') ? Number(data[i][6]) : PRIME_MIN_DEFAULT;
        var result = { success: true, r1: Number(data[i][1])||3, r2: Number(data[i][2])||5, r3: Number(data[i][3])||8, r4: Number(data[i][4])||12, prime: p, primeMin: pm };
        _newsBankRates(classCode, result);
        _setCache('banksettings', classCode, result, 120);
        return result;
      }
    }
    var def = _newsBankRates(classCode, { success: true, r1: 3, r2: 5, r3: 8, r4: 12, prime: 2.0, primeMin: PRIME_MIN_DEFAULT });
    _setCache('banksettings', classCode, def, 120);
    return def;
  } catch(e) { return { success: false, msg: e.message }; }
}

function setBankSettings(classCode, r1, r2, r3, r4, prime, primeMin) {
  try {
    var pm = (primeMin === undefined || primeMin === null || String(primeMin).trim() === '') ? PRIME_MIN_DEFAULT : Number(primeMin);
    if (!isFinite(pm) || pm < 0 || pm > 100) return { success: false, msg: '우대 기준 신용점수는 0~100점으로 적어 주세요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateBankSettingsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        sheet.getRange(i+1,2,1,6).setValues([[Number(r1)||0, Number(r2)||0, Number(r3)||0, Number(r4)||0, Number(prime)||0, pm]]);
        try { CacheService.getScriptCache().remove('banksettings_'+cc); } catch(e){}
        return { success: true, msg: "이자율과 우대금리가 저장되었습니다." };
      }
    }
    sheet.appendRow([cc, Number(r1)||0, Number(r2)||0, Number(r3)||0, Number(r4)||0, Number(prime)||0, pm]);
    try { CacheService.getScriptCache().remove('banksettings_'+cc); } catch(e){}
    return { success: true, msg: "이자율과 우대금리가 저장되었습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 은행청장이 날짜·이율을 직접 지정해서 예금 등록 ──
// 예전 이름 — 이율은 서버가 정함 (createDepositByBankerWithCredit 참고)
function createDepositByBanker(classCode, studentNo, weeks, amount, finalRate, startDate) {
  return createDepositByBankerWithCredit(classCode, studentNo, weeks, amount, finalRate, startDate);
}

// ── 예금 기록 수정 (은행청장: 이자율 + 만기일 변경) ──
// byTeacher=true(교사)만 수정 가능 (만기일을 앞당겨 중도 해지 신용점수 하락을 피하지 못하게)
function editDepositByBanker(classCode, rowNo, newRate, newExpireDate, byTeacher, chk) {
  try {
    if (byTeacher !== true) return { success: false, msg: "예금 수정은 선생님만 할 수 있어요." };
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var depSheet = getOrCreateDepositsSheet(ss);
    var depData  = depSheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var rn = parseInt(rowNo); // depData[rn] = 해당 행, 시트 행 = rn+1

    if(rn < 1 || rn >= depData.length)
      return { success: false, msg: "해당 예금 기록을 찾을 수 없습니다." };
    if(cleanText(depData[rn][0]) !== cc)
      return { success: false, msg: "접근 권한이 없습니다." };
    if (_rowMoved(depData[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };

    // Deposits: col5=이자율, col7=만기일 (1-indexed)
    depSheet.getRange(rn + 1, 5).setValue(parseFloat(newRate) || 0);
    depSheet.getRange(rn + 1, 7).setValue(newExpireDate);
    SpreadsheetApp.flush();
    return { success: true, msg: "수정 완료" };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 예금 기록 삭제 (은행청장) ──
// byTeacher=true(교사)만 진행 중인 예금을 삭제할 수 있음 (중도 해지 신용점수 하락을 삭제로 피하지 못하게)
function deleteDepositByBanker(classCode, rowNo, byTeacher, chk) {
  try {
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var depSheet = getOrCreateDepositsSheet(ss);
    var depData  = depSheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var rn = parseInt(rowNo);

    if(rn < 1 || rn >= depData.length)
      return { success: false, msg: "해당 예금 기록을 찾을 수 없습니다." };
    if(cleanText(depData[rn][0]) !== cc)
      return { success: false, msg: "접근 권한이 없습니다." };
    if (_rowMoved(depData[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };

    if (cleanText(depData[rn][7]) === '활성' && byTeacher !== true)
      return { success: false, msg: "진행 중인 예금은 선생님만 삭제할 수 있어요. 해지하려면 중도 해지를 눌러 주세요. 잘못 만든 예금이면 선생님께 말씀드려 주세요." };

    // ★ 아직 살아 있는(활성) 예금이면, 은행에 묶인 원금을 카드로 돌려준 뒤 지움
    //   (예전에는 기록만 지워서 은행 잔액이 그대로 남는 오류가 있었음)
    var refundMsg = '';
    if (cleanText(depData[rn][7]) === '활성') {
      var sno       = cleanText(String(depData[rn][1]));
      var principal = Number(depData[rn][3]) || 0;
      var stuSheet  = getOrCreateStudentsSheet(ss);
      var stuData   = stuSheet.getDataRange().getValues();
      for (var i = 1; i < stuData.length; i++) {
        if (cleanText(stuData[i][0]) === cc && cleanText(String(stuData[i][1])) === sno) {
          var newBank = (Number(stuData[i][5]) || 0) - principal;
          var newCard = (Number(stuData[i][4]) || 0) + principal;
          stuSheet.getRange(i + 1, 5).setValue(newCard);
          stuSheet.getRange(i + 1, 6).setValue(newBank);
          getOrCreateTransSheet(ss).appendRow([getTodayStr(), cc, sno,
            String(depData[rn][2]) + ' 예금 삭제 (원금 ' + principal + '머니 카드로 반환)', principal, '', newCard, '예금삭제']);
          refundMsg = ' 원금 ' + principal + ' 머니를 카드로 돌려줬어요.';
          break;
        }
      }
      try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    }

    depSheet.deleteRow(rn + 1); // 시트 행 = 배열 인덱스 + 1
    SpreadsheetApp.flush();
    return { success: true, msg: "삭제 완료!" + refundMsg };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 은행 잔액 점검·정리 (선생님) ──
// 은행 잔액은 '활성' 예금 원금의 합과 같아야 함. 예금 없이 은행에 남은 돈은 카드로 돌려줌.
// apply=false 이면 점검만 하고 바꾸지 않음.
function repairBankBalances(classCode, apply) {
  try {
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var cc       = cleanText(classCode);
    var stuSheet = getOrCreateStudentsSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var depData  = getOrCreateDepositsSheet(ss).getDataRange().getValues();
    var active = {};
    for (var j = 1; j < depData.length; j++) {
      if (cleanText(depData[j][0]) !== cc || cleanText(depData[j][7]) !== '활성') continue;
      var k = cleanText(String(depData[j][1]));
      active[k] = (active[k] || 0) + (Number(depData[j][3]) || 0);
    }
    var fixes = [], short = [], tSheet = null;
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0]) !== cc) continue;
      var sno = cleanText(String(stuData[i][1]));
      var bank = Number(stuData[i][5]) || 0, card = Number(stuData[i][4]) || 0;
      var should = active[sno] || 0;
      if (bank > should) {
        var extra = bank - should;
        fixes.push({ studentNo: sno, name: stuData[i][2] || '', bank: bank, should: should, extra: extra });
        if (apply) {
          stuSheet.getRange(i + 1, 5).setValue(card + extra);
          stuSheet.getRange(i + 1, 6).setValue(should);
          tSheet = tSheet || getOrCreateTransSheet(ss);
          tSheet.appendRow([getTodayStr(), cc, sno, '은행 잔액 정리 (예금 없이 남은 ' + extra + '머니 카드로 반환)', extra, '', card + extra, '은행정리']);
        }
      } else if (bank < should) {
        short.push({ studentNo: sno, name: stuData[i][2] || '', bank: bank, should: should });
      }
    }
    if (apply && fixes.length) {
      try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
      SpreadsheetApp.flush();
    }
    return { success: true, fixes: fixes, short: short, applied: !!apply };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 은행청장: 만기 지급 처리 ──
function redeemDepositByBanker(classCode, studentNo, depositRowNo, chk) {
  try {
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var depSheet = getOrCreateDepositsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var depData  = depSheet.getDataRange().getValues();
    var cc  = cleanText(classCode);
    var sno = cleanText(String(studentNo));

    var depRowIdx = parseInt(depositRowNo) + 1;
    if (depRowIdx < 2 || depRowIdx >= depData.length + 1)
      return { success: false, msg: '예금 기록을 찾을 수 없습니다.' };

    var rowData = depData[depRowIdx - 1];
    if (_rowMoved(rowData, chk) || cleanText(String(rowData[1])) !== sno || cleanText(rowData[0]) !== cc) return { success: false, msg: ROW_MOVED_MSG };
    if (cleanText(rowData[7]) !== '활성')
      return { success: false, msg: '이미 처리된 예금입니다.' };
    if (_msYmd(rowData[6]) > getTodayStr()) return { success: false, msg: '아직 만기일이 아니에요. (만기일 ' + _msYmd(rowData[6]) + ')' };

    var principal = Number(rowData[3]) || 0;
    var rate      = Number(rowData[4]) || 0;
    var wkLabel   = String(rowData[2]);          // "1주", "2주" 등
    var wkNum     = parseInt(wkLabel) || 0;       // 숫자만 추출
    var interest  = Math.floor(principal * rate / 100);
    var total     = principal + interest;

    // ★ 만기 해지 신용점수 조회
    var creditSettings = getDepositCreditSettings(classCode);
    var creditMap = {
      1: creditSettings.c1||0, 2: creditSettings.c2||0,
      3: creditSettings.c3||0, 4: creditSettings.c4||0
    };
    var creditGain = creditMap[wkNum] || 0;

    var stuRowIdx = -1, cardBalance = 0, bankBalance = 0, currentCredit = 0;
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0]) === cc && cleanText(String(stuData[i][1])) === sno) {
        stuRowIdx     = i + 1;
        cardBalance   = Number(stuData[i][4]) || 0;
        bankBalance   = Number(stuData[i][5]) || 0;
        currentCredit = Number(stuData[i][6]) || 0;
        break;
      }
    }
    if (stuRowIdx === -1) return { success: false, msg: '학생 정보를 찾을 수 없습니다.' };

    var newBank   = bankBalance - principal;
    var newCard   = cardBalance + total;
    var boost = _creditBoost(cc, sno, creditGain, wkLabel + ' 예금 만기'); creditGain = boost.delta;   // 🎟️ 구제 쿠폰
    var newCredit = Math.min(100, currentCredit + creditGain);

    stuSheet.getRange(stuRowIdx, 5).setValue(newCard);
    stuSheet.getRange(stuRowIdx, 6).setValue(newBank);
    if (creditGain > 0) stuSheet.getRange(stuRowIdx, 7).setValue(newCredit); // ★ 신용점수 부여

    depSheet.getRange(depRowIdx, 8).setValue('만기해지');
    tSheet.appendRow([getTodayStr(), cc, sno,
      wkLabel+' 만기해지 (원금+이자) — 신용점수 +'+creditGain+'점 자동 부여',
      total, '', newCard, '예금만기']);

    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return {
      success: true,
      msg: '만기 지급 완료! '+total.toLocaleString()+'머니 지급 + 신용점수 +'+creditGain+'점 부여'+boost.note,
      creditGain: creditGain,
      newCredit: newCredit
    };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 은행청장: 중도 해지 처리 ──
function cancelDepositByBanker(classCode, studentNo, depositRowNo, chk) {
  try {
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var depSheet = getOrCreateDepositsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var depData  = depSheet.getDataRange().getValues();
    var cc  = cleanText(classCode);
    var sno = cleanText(String(studentNo));
 
    var depRowIdx = parseInt(depositRowNo) + 1;
    if (depRowIdx < 2 || depRowIdx >= depData.length + 1)
      return { success: false, msg: "예금 기록을 찾을 수 없습니다." };
 
    var rowData   = depData[depRowIdx - 1];
    if (_rowMoved(rowData, chk) || cleanText(String(rowData[1])) !== sno || cleanText(rowData[0]) !== cc) return { success: false, msg: ROW_MOVED_MSG };
    if (cleanText(rowData[7]) !== '활성')
      return { success: false, msg: "이미 처리된 예금입니다." };
 
    var principal = Number(rowData[3]) || 0;
    var wkLabel   = rowData[2];
 
    // ★ 예금 기간별 신용점수 하락 (0점 아래로는 내려가지 않음)
    var creditSettings = getDepositCreditSettings(classCode);
    if (!creditSettings.success) return creditSettings;
    var penalty = creditSettings.penalties[(parseInt(wkLabel) || 0) - 1] || 0;

    var stuRowIdx = -1, cardBalance = 0, bankBalance = 0, currentCredit = 0;
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0]) === cc && cleanText(String(stuData[i][1])) === sno) {
        stuRowIdx = i + 1; cardBalance = Number(stuData[i][4]) || 0; bankBalance = Number(stuData[i][5]) || 0;
        currentCredit = Number(stuData[i][6]) || 0; break;
      }
    }
    if (stuRowIdx === -1) return { success: false, msg: "학생 정보를 찾을 수 없습니다." };
 
    var newBank = bankBalance - principal;
    var newCard = cardBalance + principal;
    var newCredit = penalty > 0 ? Math.max(0, currentCredit - penalty) : currentCredit;
    var creditLoss = currentCredit - newCredit;
 
    stuSheet.getRange(stuRowIdx, 5).setValue(newCard);
    stuSheet.getRange(stuRowIdx, 6).setValue(newBank);
    if (creditLoss > 0) stuSheet.getRange(stuRowIdx, 7).setValue(newCredit);
    depSheet.getRange(depRowIdx, 8).setValue('중도해지');
    tSheet.appendRow([getTodayStr(), cc, sno, wkLabel + ' 중도해지 (원금만 반환)' + (creditLoss > 0 ? ' — 신용점수 -' + creditLoss + '점' : ''), principal, '', newCard, '예금중도해지']);
 
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return { success: true, newCredit: newCredit, creditLoss: creditLoss,
      msg: "중도 해지 완료! 원금 " + principal + " 머니 반환" + (creditLoss > 0 ? "\n신용점수 -" + creditLoss + "점 (" + currentCredit + " → " + newCredit + "점)" : "") };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 내 예금 목록 조회 ──
function getMyDeposits(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var depSheet = getOrCreateDepositsSheet(ss);
    var data = depSheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var list = [];
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && cleanText(String(data[i][1]))===sno) {
        list.push({
          idx:       list.length,
          type:      data[i][2],
          principal: Number(data[i][3])||0,
          rate:      Number(data[i][4])||0,
          startDate: data[i][5],
          expireDate:data[i][6],
          status:    data[i][7]
        });
      }
    }
    list.reverse();
    return { success: true, list: list };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 전체 예금 목록 (은행청장용) ──
function getAllDeposits(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var depSheet = getOrCreateDepositsSheet(ss);
    var stuSheet = getOrCreateStudentsSheet(ss);
    var depData = depSheet.getDataRange().getValues();
    var stuData = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    // 학생 이름 맵
    var nameMap = {};
    for (var i=1; i<stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc) nameMap[String(stuData[i][1])]=stuData[i][2]||'';
    }
    var list = [];
    for (var j = 1; j < depData.length; j++) {
      if (cleanText(depData[j][0])===cc) {
        var sno = String(depData[j][1]);
        list.push({
  rowNo:      j,
  chk:        _rowChk(depData[j]),
  studentNo:  sno,
  name:       nameMap[sno] || '',
  type:       String(depData[j][2] || ''),
  principal:  Number(depData[j][3]) || 0,
  rate:       Number(depData[j][4]) || 0,
  // ★ 날짜가 Date 객체인 경우 강제로 문자열 변환
  startDate:  depData[j][5] instanceof Date
                ? Utilities.formatDate(depData[j][5], Session.getScriptTimeZone(), 'yyyy-MM-dd')
                : String(depData[j][5] || ''),
  expireDate: depData[j][6] instanceof Date
                ? Utilities.formatDate(depData[j][6], Session.getScriptTimeZone(), 'yyyy-MM-dd')
                : String(depData[j][6] || ''),
  status:     String(depData[j][7] || '')
});
      }
    }
    list.reverse();
    return { success: true, list: list };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 학생 직접 예금 가입 (카드 → 은행) ──
function createDeposit(classCode, studentNo, weeks, amount) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var depSheet = getOrCreateDepositsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var cc  = cleanText(classCode), sno = cleanText(String(studentNo));
    var amt = parseInt(amount), wk = parseInt(weeks);
    if (isNaN(amt)||amt<=0) return { success: false, msg: "금액을 올바르게 입력해 주세요." };
    if ([1,2,3,4].indexOf(wk)===-1) return { success: false, msg: "예금 기간을 선택해 주세요." };
 
    var settings = getBankSettings(classCode);
    var rate;

    var stuRowIdx=-1, cardBalance=0, bankBalance=0;
    for (var i=1; i<stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
        stuRowIdx=i+1; cardBalance=Number(stuData[i][4])||0; bankBalance=Number(stuData[i][5])||0;
        rate = _depositRate(settings, wk, stuData[i][6]).rate;   // 신용점수가 기준 이상이면 우대 금리 자동
        break;
      }
    }
    if (stuRowIdx===-1) return { success: false, msg: "학생 정보를 찾을 수 없습니다." };
    if (cardBalance < amt) return { success: false, msg: "카드 잔액이 부족합니다. (보유: "+cardBalance+" 머니)" };
 
    var today     = new Date();
    var expire    = new Date(today.getTime() + wk*7*24*60*60*1000);
    var todayStr  = getTodayStr();
    var expireStr = Utilities.formatDate(expire, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var newCard   = cardBalance - amt;
    var newBank   = bankBalance + amt;
 
    stuSheet.getRange(stuRowIdx,5).setValue(newCard);
    stuSheet.getRange(stuRowIdx,6).setValue(newBank);
    depSheet.appendRow([cc, sno, wk+'주', amt, rate, todayStr, expireStr, '활성']);
    tSheet.appendRow([todayStr, cc, sno, wk+'주 예금 가입 ('+rate+'%)', '', amt, newCard, '예금가입']);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return { success: true, msg: wk+"주 예금 가입 완료! (이자율 "+rate+"%)", newCard: newCard, newBank: newBank };
 
  } catch(e) {
    if(e.message.match(/lock/i)) return { success: false, msg: "🚦 은행에 손님이 많습니다. 잠시 후 다시 눌러주세요." };
    return { success: false, msg: e.message };
  } finally {
    lock.releaseLock();
  }
}

// ── 학생 직접 예금 만기 해지 (은행 → 카드, 이자 포함) ──
function redeemDeposit(classCode, studentNo, depositIdx) {
  try {
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var depSheet = getOrCreateDepositsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var depData  = depSheet.getDataRange().getValues();
    var cc  = cleanText(classCode), sno = cleanText(String(studentNo));

    var stuRowIdx = -1, cardBalance = 0, bankBalance = 0, currentCredit = 0;
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
        stuRowIdx     = i+1;
        cardBalance   = Number(stuData[i][4])||0;
        bankBalance   = Number(stuData[i][5])||0;
        currentCredit = Number(stuData[i][6])||0;
        break;
      }
    }
    if (stuRowIdx===-1) return { success: false, msg: '학생 정보를 찾을 수 없습니다.' };

    var depRowIdx = -1, principal = 0, rate = 0, wkLabel = '';
    var rowNum = 0;
    for (var j = 1; j < depData.length; j++) {
      if (cleanText(depData[j][0])===cc && cleanText(String(depData[j][1]))===sno) {   // 번호는 getMyDeposits의 idx와 똑같이 셈 (끝난 예금도 포함)
        if (rowNum === parseInt(depositIdx)) {
          if (cleanText(depData[j][7]) !== '활성') return { success: false, msg: '이미 처리된 예금입니다.' };
          if (_msYmd(depData[j][6]) > getTodayStr()) return { success: false, msg: '아직 만기일이 아니에요. (만기일 ' + _msYmd(depData[j][6]) + ')' };
          depRowIdx = j+1;
          principal = Number(depData[j][3])||0;
          rate      = Number(depData[j][4])||0;
          wkLabel   = String(depData[j][2]);
          break;
        }
        rowNum++;
      }
    }
    if (depRowIdx===-1) return { success: false, msg: '예금을 찾을 수 없습니다.' };

    var interest = Math.floor(principal * rate / 100);
    var total    = principal + interest;
    var newBank  = bankBalance - principal;
    var newCard  = cardBalance + total;

    // ★ 만기 해지 신용점수 조회 및 부여
    var wkNum          = parseInt(wkLabel) || 0;
    var creditSettings = getDepositCreditSettings(classCode);
    var creditMap      = {
      1: creditSettings.c1||0, 2: creditSettings.c2||0,
      3: creditSettings.c3||0, 4: creditSettings.c4||0
    };
    var creditGain = creditMap[wkNum] || 0;
    var boost = _creditBoost(cc, sno, creditGain, wkLabel + ' 예금 만기'); creditGain = boost.delta;   // 🎟️ 구제 쿠폰
    var newCredit  = Math.min(100, currentCredit + creditGain);

    stuSheet.getRange(stuRowIdx,5).setValue(newCard);
    stuSheet.getRange(stuRowIdx,6).setValue(newBank);
    if (creditGain > 0) stuSheet.getRange(stuRowIdx,7).setValue(newCredit);

    depSheet.getRange(depRowIdx,8).setValue('만기해지');
    tSheet.appendRow([getTodayStr(), cc, sno,
      wkLabel+' 예금 만기해지 (원금+이자) — 신용점수 +'+creditGain+'점 자동 부여',
      total, '', newCard, '예금만기']);

    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}

    return {
      success: true,
      msg: '만기 해지 완료! 원금'+principal+' + 이자'+interest+' = '+total+'머니 지급 + 신용점수 +'+creditGain+'점 부여'+boost.note,
      newCard: newCard, newBank: newBank, interest: interest,
      creditGain: creditGain, newCredit: newCredit
    };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [신용] 신용점수 수동 조정
// ==========================================
function adjustCredit(classCode, studentNo, delta, reason) {
  try {
    if (isNaN(parseInt(delta))) return { success: false, msg: '점수를 숫자로 적어 주세요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var data = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && cleanText(String(data[i][1]))===sno) {
        var cur = Number(data[i][6])||0;
        var boost = _creditBoost(cc, sno, parseInt(delta), '신용점수 조정' + (reason ? ' · ' + reason : ''));   // 🎟️ 구제 쿠폰 (오를 때만)
        var next = Math.max(0, Math.min(100, cur + boost.delta));
        stuSheet.getRange(i+1,7).setValue(next);
        try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
        return { success: true, msg: "신용점수 조정 완료 ("+cur+" → "+next+")" + boost.note, newCredit: next, boosted: boost.boosted };
      }
    }
    return { success: false, msg: "학생을 찾을 수 없습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 신용점수 일괄 조정 ──
function adjustCreditBulk(classCode, delta, reason) {
  try {
    if (isNaN(parseInt(delta))) return { success: false, msg: '점수를 숫자로 적어 주세요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var data = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode), cnt = 0, boostedCnt = 0;
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc) {
        var cur = Number(data[i][6])||0;
        var boost = _creditBoost(cc, cleanText(String(data[i][1])), parseInt(delta), '신용점수 일괄 조정' + (reason ? ' · ' + reason : ''));   // 🎟️ 구제 쿠폰
        var next = Math.max(0, Math.min(100, cur + boost.delta));
        stuSheet.getRange(i+1,7).setValue(next);
        cnt++; if (boost.boosted) boostedCnt++;
      }
    }
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    return { success: true, msg: cnt+"명 신용점수 일괄 조정 완료" + (boostedCnt ? " (🎟️ 구제 쿠폰 사용 중 " + boostedCnt + "명은 배율 적용)" : "") };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [신용] 대기(CreditPending) 큐에 델타를 자동 반영하는 헬퍼
// - 상태가 '승인'이 아닌 기존 항목이 있으면 델타를 가산 (누적)
// - 없으면 false를 반환 (호출부에서 신규 생성하거나 직접 반영하도록 함)
// ==========================================
function _adjustPendingIfExists(classCode, studentNo, delta) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getOrCreateCreditPendingSheet(ss);
  var data  = sheet.getDataRange().getValues();
  var cc    = cleanText(classCode), sno = cleanText(String(studentNo));
  for (var i = 1; i < data.length; i++) {
    if (cleanText(data[i][0]) === cc && cleanText(String(data[i][1])) === sno
        && String(data[i][4]) !== '승인') {
      var newDelta = (Number(data[i][3]) || 0) + delta;
      sheet.getRange(i+1, 4).setValue(newDelta);
      sheet.getRange(i+1, 5).setValue('대기');
      sheet.getRange(i+1, 6).setValue(getTodayStr());
      sheet.getRange(i+1, 7).setValue('');
      SpreadsheetApp.flush();
      return true;
    }
  }
  return false;
}

// ── 경찰서(벌금) 등 자동화된 소스에서 신용위원회 "대기" 큐에 델타 등록 ──
function queuePendingCreditDelta(classCode, studentNo, studentName, delta) {
  try {
    var d = parseInt(delta);
    if (isNaN(d) || d === 0) return { success: false, msg: '변화량이 올바르지 않습니다.' };

    if (_adjustPendingIfExists(classCode, studentNo, d)) {
      return { success: true, msg: '신용위원회 대기 큐에 반영되었습니다.' };
    }

    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateCreditPendingSheet(ss);
    sheet.appendRow([cleanText(classCode), cleanText(String(studentNo)), studentName||'', d, '대기', getTodayStr(), '']);
    SpreadsheetApp.flush();
    return { success: true, msg: '신용위원회 대기 큐에 등록되었습니다.', delta: d };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [국고] 국세청 예산 관리
// Treasury: [0]학급코드 [1]날짜 [2]내용 [3]구분(수입/지출) [4]금액 [5]상태(대기/승인/반려) [6]등록자번호 [7]처리일
// ==========================================
function getOrCreateTreasurySheet(ss) {
  var sheet = ss.getSheetByName('Treasury');
  if (!sheet) {
    sheet = ss.insertSheet('Treasury');
    sheet.appendRow(['학급코드','날짜','내용','구분','금액','상태','등록자번호','처리일']);
  }
  return sheet;
}

function getTreasuryStatus(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateTreasurySheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var list = [], balance = 0, totalIncome = 0, totalExpense = 0, pendingCount = 0;
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) !== cc) continue;
      var type   = String(data[i][3] || '');
      var amount = Number(data[i][4]) || 0;
      var status = String(data[i][5] || '대기');
      if (status === '승인') {
        if (type === '수입') { balance += amount; totalIncome += amount; }
        else if (type === '지출') { balance -= amount; totalExpense += amount; }
      }
      if (status === '대기') pendingCount++;
      var dateVal = data[i][1];
      var dateStr = dateVal instanceof Date ? Utilities.formatDate(dateVal, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(dateVal || '');
      var procVal = data[i][7];
      var procStr = procVal instanceof Date ? Utilities.formatDate(procVal, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(procVal || '');
      list.push({ rowNo: i, chk: _rowChk(data[i]), date: dateStr, memo: String(data[i][2]||''), type: type, amount: amount, status: status, registeredBy: String(data[i][6]||''), processedAt: procStr });
    }
    list.reverse();
    return { success: true, list: list, balance: balance, totalIncome: totalIncome, totalExpense: totalExpense, pendingCount: pendingCount };
  } catch(e) { return { success: false, msg: e.message }; }
}

function addTreasuryRecord(classCode, studentNo, date, memo, type, amount) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateTreasurySheet(ss);
    var amt = parseInt(amount);
    if (isNaN(amt)||amt<=0) return { success: false, msg: "금액을 올바르게 입력해 주세요." };
    if (!memo||cleanText(memo)==='') return { success: false, msg: "내용을 입력해 주세요." };
    if (!date) return { success: false, msg: "날짜를 입력해 주세요." };
    if (type!=='수입'&&type!=='지출') return { success: false, msg: "구분을 선택해 주세요." };
    sheet.appendRow([cleanText(classCode), date, cleanText(memo), type, amt, '대기', String(studentNo||''), '']);
    return { success: true, msg: "저장 완료! 교사 승인 후 국고에 반영됩니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}

// byTeacher=true(교사·마스터 계정)이면 승인된 기록도 수정 가능. 교사가 고친 기록은 승인 상태를 그대로 유지
function editTreasuryRecord(classCode, rowNo, date, memo, type, amount, byTeacher, chk) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateTreasurySheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), rn = parseInt(rowNo);
    var teacher = byTeacher === true;
    if (rn<1||rn>=data.length) return { success: false, msg: "기록을 찾을 수 없습니다." };
    if (cleanText(data[rn][0])!==cc) return { success: false, msg: "접근 권한이 없습니다." };
    if (_rowMoved(data[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };
    if (String(data[rn][5])==='승인' && !teacher) return { success: false, msg: "승인된 기록은 선생님만 수정할 수 있습니다." };
    var amt = parseInt(amount);
    if (isNaN(amt)||amt<=0) return { success: false, msg: "금액을 올바르게 입력해 주세요." };
    if (type!=='수입'&&type!=='지출') return { success: false, msg: "구분을 선택해 주세요." };
    var text = String(memo||'').trim();
    if (!text) return { success: false, msg: "내용을 입력해 주세요." };
    sheet.getRange(rn+1,2).setValue(date);
    sheet.getRange(rn+1,3).setValue(text);
    sheet.getRange(rn+1,4).setValue(type);
    sheet.getRange(rn+1,5).setValue(amt);
    if (!teacher) {
      sheet.getRange(rn+1,6).setValue('대기');
      sheet.getRange(rn+1,8).setValue('');
    }
    SpreadsheetApp.flush();
    return { success: true, msg: teacher ? "수정 완료! 국고에 바로 반영됩니다." : "수정 완료. 교사 승인이 다시 필요합니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}

function deleteTreasuryRecord(classCode, rowNo, byTeacher, chk) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateTreasurySheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), rn = parseInt(rowNo);
    if (rn<1||rn>=data.length) return { success: false, msg: "기록을 찾을 수 없습니다." };
    if (cleanText(data[rn][0])!==cc) return { success: false, msg: "접근 권한이 없습니다." };
    if (_rowMoved(data[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };
    if (String(data[rn][5])==='승인' && byTeacher !== true) return { success: false, msg: "승인된 기록은 선생님만 삭제할 수 있습니다." };
    sheet.deleteRow(rn+1);
    SpreadsheetApp.flush();
    return { success: true, msg: "삭제 완료" };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [국고 메뉴] 국고로 할 수 있는 것들 (선생님이 마스터 → 국고 승인에서 적음, 국세청 화면에서 보여 줌)
// TreasuryMenu: [0]학급코드 [1]메뉴(JSON 배열: {name, price, desc})
// ==========================================
function getTreasuryMenu(classCode) {
  try {
    var cc = cleanText(classCode);
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('TreasuryMenu');
    if (sheet) {
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (cleanText(data[i][0]) === cc) {
          var list = [];
          try { list = JSON.parse(String(data[i][1] || '[]')); } catch (pe) { list = []; }
          return { success: true, list: Array.isArray(list) ? list : [] };
        }
      }
    }
    return { success: true, list: [] };
  } catch(e) { return { success: false, msg: e.message }; }
}

function setTreasuryMenu(classCode, menuJson) {
  try {
    var cc = cleanText(classCode);
    if (!cc) return { success: false, msg: "학급 코드가 없습니다. 다시 로그인해 주세요." };
    var raw = typeof menuJson === 'string' ? JSON.parse(menuJson || '[]') : (menuJson || []);
    if (!Array.isArray(raw)) return { success: false, msg: "메뉴 형식이 올바르지 않습니다." };
    var list = [];
    raw.forEach(function (m) {
      var name = String((m && m.name) || '').trim().slice(0, 40);
      if (!name) return;
      var price = parseInt(m.price);
      list.push({ name: name, price: isNaN(price) || price < 0 ? 0 : price, desc: String(m.desc || '').trim().slice(0, 100) });
    });
    if (list.length > 50) return { success: false, msg: "국고 메뉴는 50개까지 적을 수 있습니다." };
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('TreasuryMenu');
    if (!sheet) { sheet = ss.insertSheet('TreasuryMenu'); sheet.appendRow(['학급코드','메뉴']); }
    var data = sheet.getDataRange().getValues();
    var json = JSON.stringify(list);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        sheet.getRange(i + 1, 2).setValue(json);
        return { success: true, list: list, msg: "국고 메뉴 " + list.length + "개를 저장했습니다!" };
      }
    }
    sheet.appendRow([cc, json]);
    return { success: true, list: list, msg: "국고 메뉴 " + list.length + "개를 저장했습니다!" };
  } catch(e) { return { success: false, msg: "오류: " + e.message }; }
}

function approveTreasuryRecord(classCode, rowNo, chk) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateTreasurySheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), rn = parseInt(rowNo);
    if (rn<1||rn>=data.length) return { success: false, msg: "기록을 찾을 수 없습니다." };
    if (cleanText(data[rn][0])!==cc) return { success: false, msg: "접근 권한이 없습니다." };
    if (_rowMoved(data[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };
    sheet.getRange(rn+1,6).setValue('승인');
    sheet.getRange(rn+1,8).setValue(getTodayStr());
    SpreadsheetApp.flush();
    return { success: true, msg: "승인 완료! 국고에 반영되었습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}

function rejectTreasuryRecord(classCode, rowNo, chk) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateTreasurySheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), rn = parseInt(rowNo);
    if (rn<1||rn>=data.length) return { success: false, msg: "기록을 찾을 수 없습니다." };
    if (cleanText(data[rn][0])!==cc) return { success: false, msg: "접근 권한이 없습니다." };
    if (_rowMoved(data[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };
    sheet.getRange(rn+1,6).setValue('반려');
    sheet.getRange(rn+1,8).setValue(getTodayStr());
    SpreadsheetApp.flush();
    return { success: true, msg: "반려 처리 완료." };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [벌금] 경찰서장 벌금 부과
// ==========================================
function chargeFine(classCode, studentNo, reason, amount) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var cc  = cleanText(classCode), sno = cleanText(String(studentNo));
    var amt = parseInt(amount);
    if (isNaN(amt)||amt<=0) return { success: false, msg: "벌금 금액을 입력해 주세요." };
    var stuRowIdx=-1, cardBalance=0, studentName='';
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
        stuRowIdx=i+1; cardBalance=Number(stuData[i][4])||0; studentName=stuData[i][2]||''; break;
      }
    }
    if (stuRowIdx===-1) return { success: false, msg: "학생 정보를 찾을 수 없습니다." };
    if (cardBalance < amt) return { success: false, msg: "잔액이 부족합니다. (파산 방지)" };
    var newCard = cardBalance - amt;
    stuSheet.getRange(stuRowIdx,5).setValue(newCard);
    tSheet.appendRow([getTodayStr(), cc, sno, '[벌금] '+(reason||'규정위반'), '', amt, newCard, '벌금']);
 
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
 
    // ★ 신용점수는 즉시 차감하지 않고, 신용등급관리위원회 "대기" 큐에 -5점 등록
    var pend = queuePendingCreditDelta(cc, sno, studentName, -5);
 
    return {
      success: true,
      msg: "벌금 부과 완료! 신용등급관리위원회에 -5점이 대기 등록되었습니다.",
      newCard: newCard,
      pendingDelta: (pend && pend.delta) || -5
    };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [부동산] 사물함/자리 거래
// RealEstate: [0]학급코드 [1]자산번호 [2]자산명 [3]종류 [4]소유자학생번호 [5]가격 [6]임대료 [7]상태(매물/소유/임대중)
//             [8]세입자학생번호 [9]임대방식(월세/전세) [10]전세금 [11]월세 낸 주('W'+월요일)   ← editRealEstate가 적음
// ==========================================
function getOrCreateRealEstateSheet(ss) {
  var sheet = ss.getSheetByName('RealEstate');
  if (!sheet) {
    sheet = ss.insertSheet('RealEstate');
    sheet.appendRow(['학급코드','자산번호','자산명','종류','소유자학생번호','가격','임대료','상태']);
  }
  return sheet;
}

function getRealEstateList(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var reSheet = getOrCreateRealEstateSheet(ss);
    var stuSheet = getOrCreateStudentsSheet(ss);
    var reData = reSheet.getDataRange().getValues();
    var stuData = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var nameMap = {};
    for (var i=1; i<stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc) nameMap[String(stuData[i][1])]=stuData[i][2]||'';
    }
    // 연체 상태 (RentDebts): '자산번호|세입자' → 연체/분할
    var dState = {}, dd = getOrCreateRentDebtSheet(ss).getDataRange().getValues();
    for (var q = 1; q < dd.length; q++) if (cleanText(dd[q][0]) === cc && String(dd[q][10]) === '진행' && String(dd[q][11] || '월세') === '월세') {
      var dk = String(dd[q][4]) + '|' + cleanText(String(dd[q][2]));
      if (!(Number(dd[q][7]) > 0)) dState[dk] = '연체'; else if (!dState[dk]) dState[dk] = '분할';
    }
    var list = [], fx = _newsEffects(cc);
    for (var j = 1; j < reData.length; j++) {
      if (cleanText(reData[j][0])===cc) {
        var owner = String(reData[j][4]);
        list.push({
          idx:       j-1,
          assetNo:   reData[j][1],
          name:      reData[j][2],
          type:      reData[j][3],
          ownerNo:   owner,
          ownerName: nameMap[owner]||'국가',
          tenantNo:   String(reData[j][8] == null ? '' : reData[j][8]),
          tenantName: reData[j][8] !== '' && reData[j][8] != null ? (nameMap[String(reData[j][8])] || '') : '',
          leaseType:  String(reData[j][9] || ''),
          leaseAmt:   Number(reData[j][10]) || 0,
          rentPaid:   String(reData[j][11] || '') === 'W' + _newsWeek(),   // 이번 주 월세 정산을 했는지
          leaseState: dState[String(reData[j][1]) + '|' + cleanText(String(reData[j][8] == null ? '' : reData[j][8]))] || '정상',
          isPublic:   String(reData[j][13] || '') === 'Y',   // 공공임대
          lateCount:  Number(reData[j][12]) || 0,
          price:     _newsPrice(Number(reData[j][5])||0, fx.estate),
          rent:      _newsPrice(Number(reData[j][6])||0, fx.rent),
          basePrice: Number(reData[j][5])||0,
          baseRent:  Number(reData[j][6])||0,
          status:    reData[j][7]
        });
      }
    }
    return { success: true, list: list };
  } catch(e) { return { success: false, msg: e.message }; }
}

// perk: 자리 혜택 (선택, 자리 배치도에 보임)
function addRealEstate(classCode, assetNo, name, type, price, rent, perk) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var reSheet = getOrCreateRealEstateSheet(ss), cc = cleanText(classCode), no = String(assetNo || '').trim();
    if (!no) return { success: false, msg: '자산 번호를 적어 주세요.' };
    var dup = reSheet.getDataRange().getValues().some(function (r, i) { return i && cleanText(r[0]) === cc && String(r[1]).trim() === no; });
    if (dup) return { success: false, msg: '자산 번호 ' + no + '은(는) 이미 있어요. 다른 번호를 적어 주세요.' };
    reSheet.appendRow([cc, no, name, type||'기타', '', Number(price)||0, Number(rent)||0, '매물']);
    perk = String(perk || '').trim().slice(0, SEAT_PERK_MAX);
    if (perk) { var m = _seatLoad(cc); m.seats[no] = m.seats[no] || {}; m.seats[no].perks = [{ t: perk, k: 'user' }]; _seatSave(cc, m); }
    return { success: true, msg: "부동산 자산이 등록되었습니다." };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [부동산] 매입 기록 (LockService 적용)
// ==========================================
function buyRealEstate(classCode, studentNo, assetNo) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var reSheet = getOrCreateRealEstateSheet(ss);
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var reData = reSheet.getDataRange().getValues();
    var stuData = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
 
    var reRowIdx=-1, price=0, assetName='';
    for (var j=1; j<reData.length; j++) {
      if (cleanText(reData[j][0])===cc && String(reData[j][1])===String(assetNo)) {
        if (cleanText(reData[j][7]) !== '매물') {
          return { success: false, msg: "앗! 누군가 방금 먼저 구매했습니다. 😭" };
        }
        reRowIdx=j+1; price=_newsPrice(Number(reData[j][5])||0, _newsEffects(cc).estate); assetName=reData[j][2]; break;
      }
    }
    if (reRowIdx===-1) return { success: false, msg: "해당 매물을 찾을 수 없습니다." };
 
    var stuRowIdx=-1, cardBalance=0;
    for (var i=1; i<stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
        stuRowIdx=i+1; cardBalance=Number(stuData[i][4])||0; break;
      }
    }
    if (stuRowIdx===-1) return { success: false, msg: "학생 정보를 찾을 수 없습니다." };
    if (cardBalance < price) return { success: false, msg: "잔액이 부족합니다." };
 
    var newCard = cardBalance - price;
    stuSheet.getRange(stuRowIdx,5).setValue(newCard);
    reSheet.getRange(reRowIdx,5).setValue(sno);
    reSheet.getRange(reRowIdx,8).setValue('소유');
    tSheet.appendRow([getTodayStr(), cc, sno, '[부동산매입] '+assetName, '', price, newCard, '부동산']);
    
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return { success: true, msg: assetName+" 구매 완료!", newCard: newCard };
    
  } catch(e) { 
    if(e.message.match(/lock/i)) return { success: false, msg: "🚦 부동산 중개소 서버가 혼잡합니다. 다시 시도해주세요." };
    return { success: false, msg: e.message }; 
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// [복권/투자] 증권회사
// ==========================================
function buyLottery(classCode, studentNo, amount) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var amt = parseInt(amount);
    if (isNaN(amt)||amt<=0) return { success: false, msg: "복권 금액을 입력해 주세요." };
 
    var stuRowIdx=-1, cardBalance=0;
    for (var i=1; i<stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
        stuRowIdx=i+1; cardBalance=Number(stuData[i][4])||0; break;
      }
    }
    if (stuRowIdx===-1) return { success: false, msg: "학생 정보를 찾을 수 없습니다." };
    if (cardBalance < amt) return { success: false, msg: "잔액이 부족합니다." };
 
    var rand = Math.random() * 100;
    var prize = 0, result = '';
    if (rand < 0.5)       { prize = amt * 10; result = '🎉 1등 당첨! x10배'; }
    else if (rand < 3.5)  { prize = amt * 5;  result = '🎊 2등 당첨! x5배'; }
    else if (rand < 13.5) { prize = amt * 2;  result = '🙂 3등 당첨! x2배'; }
    else                   { prize = 0;        result = '😢 꽝! 다음 기회에~'; }
 
    var newCard = cardBalance - amt + prize;
    stuSheet.getRange(stuRowIdx,5).setValue(newCard);
    var memo = '[복권] '+result;
    if (prize>0) tSheet.appendRow([getTodayStr(), cc, sno, memo, prize, amt, newCard, '복권']);
    else         tSheet.appendRow([getTodayStr(), cc, sno, memo, '', amt, newCard, '복권']);
 
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
 
    return { success: true, result: result, prize: prize, newCard: newCard };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [증권] AI 모의 투자 — 가상 주식 3종목
// 가격은 저장된 값이 "돌릴 때"만 바뀝니다.
//  - 직접 돌리기: 선생님이 버튼을 누를 때마다 한 번 바뀜 (runStockStep)
//  - 자동으로 돌리기: 켜 두면 평일(월~금) 오전 8시 45분마다 한 번 바뀜.
//    서버 예약 작업이 없으므로, 그 시각이 지난 뒤 누군가 시장을 처음 열 때 밀린 만큼 돌립니다(_stockLoad).
//  - 한 번 돌릴 때 종목마다 [최소%, 최대%] 사이에서 무작위로 바뀜. 기본 -3% ~ +3%, 선생님이 마스터 → 증권회사에서 바꿈.
//  - 크게 움직이면 "AI 뉴스" 문장이 붙습니다. 외부 AI(API 키)는 쓰지 않습니다(공개 사이트라 키가 노출됨).
// StockMarket:   [0]학급코드 [1]시장 상태(JSON)
// StockHoldings: [0]학급코드 [1]학생번호 [2]종목ID [3]보유수량 [4]평균매수가
// ==========================================
var STOCK_HISTORY_MAX = 150;         // 그래프에 남길 가격 개수 (전체 그래프용. 카드에는 최근 7일만 보임)
var STOCK_AUTO_HOUR = 8, STOCK_AUTO_MIN = 45;
var STOCK_DEFAULTS = [
  { id: 'cookie', name: '달콤쿠키',     emoji: '🍪', sector: '과자·식품', price: 100 },
  { id: 'rocket', name: '별빛우주항공', emoji: '🚀', sector: '우주·과학', price: 100 },
  { id: 'game',   name: '픽셀게임즈',   emoji: '🎮', sector: '게임·놀이', price: 100 }
];
var STOCK_NEWS_GOOD = ['{n}의 새 상품이 큰 인기를 끌었어요', '{n}이(가) 큰 계약을 따냈어요', '{n}의 이번 달 판매가 아주 좋았대요',
                       '{n}에 대한 좋은 소식이 퍼졌어요', '{n}이(가) 새 기술 개발에 성공했어요', '{n}의 손님이 크게 늘었어요'];
var STOCK_NEWS_BAD  = ['{n}의 새 상품이 기대보다 덜 팔렸어요', '{n}의 공장에 문제가 생겼어요', '{n}의 재료 값이 크게 올랐어요',
                       '{n}에 대한 걱정스러운 소식이 퍼졌어요', '{n}의 경쟁 회사가 더 좋은 상품을 내놓았어요', '{n}의 손님이 줄었어요'];

// 🔮 다음 정보(호재 50 · 악재 50): 다음 변동이 오를 예정이면 호재, 내릴 예정이면 악재. 날마다 다른 문장
var STOCK_TIPS_GOOD = [
  "{n}의 신제품 예약이 하루 만에 모두 끝났대요",
  "{n}이(가) 큰 회사와 함께 일하기로 했대요",
  "{n}의 이번 달 판매가 지난달보다 훨씬 늘었대요",
  "{n}의 새 기술이 상을 받았대요",
  "{n}에 투자하고 싶다는 사람이 많아졌대요",
  "{n}의 상품이 TV에 소개됐대요",
  "{n}이(가) 새 공장을 지어 더 많이 만들 수 있게 됐대요",
  "{n}의 손님 만족도가 1등을 했대요",
  "{n}이(가) 해외 수출을 시작한대요",
  "{n}의 인기 캐릭터가 큰 화제래요",
  "{n}의 재료 값이 내려가 이익이 늘 거래요",
  "{n}이(가) 새 가게를 열었대요",
  "{n}의 앱 내려받기가 크게 늘었대요",
  "{n}의 사장님이 좋은 계획을 발표했대요",
  "{n}이(가) 경쟁 회사보다 앞서 나갔대요",
  "{n}의 상품이 학생들 사이에서 유행이래요",
  "{n}이(가) 착한 회사 상을 받았대요",
  "{n}의 주문이 밀려 공장이 바쁘대요",
  "{n}이(가) 새로운 특허를 얻었대요",
  "{n}의 신상품 후기가 칭찬 일색이래요",
  "{n}의 이익이 예상보다 많이 나왔대요",
  "{n}이(가) 유명 연예인과 광고를 찍었대요",
  "{n}의 기술로 문제를 해결했다는 소식이에요",
  "{n}에 큰 상금이 걸린 대회에서 우승했대요",
  "{n}의 상품이 품절 행진이래요",
  "{n}이(가) 빚을 모두 갚았대요",
  "{n}의 직원들이 멋진 아이디어를 냈대요",
  "{n}의 회원 수가 두 배가 됐대요",
  "{n}이(가) 새로운 시장에 진출한대요",
  "{n}의 배달이 더 빨라져 손님이 늘었대요",
  "{n}의 친환경 상품이 큰 관심을 받고 있대요",
  "{n}이(가) 정부의 지원을 받게 됐대요",
  "{n}의 새 서비스가 문을 열자마자 인기래요",
  "{n}의 공장 기계가 더 좋아졌대요",
  "{n}이(가) 축제의 공식 후원사가 됐대요",
  "{n}의 상품 가격을 올려도 잘 팔린대요",
  "{n}의 연구팀이 놀라운 발명을 했대요",
  "{n}이(가) 다른 회사를 사들여 더 커진대요",
  "{n}의 고객 센터가 친절하다고 소문났대요",
  "{n}의 다음 달 계획이 아주 밝대요",
  "{n}의 상품이 올해의 상품으로 뽑혔대요",
  "{n}이(가) 큰 박람회에서 주목을 받았대요",
  "{n}의 매장 앞에 줄이 길게 섰대요",
  "{n}이(가) 비용을 아끼는 방법을 찾았대요",
  "{n}의 새 버전이 예전보다 훨씬 좋대요",
  "{n}의 단골손님이 크게 늘었대요",
  "{n}이(가) 날씨 덕분에 판매가 늘 거래요",
  "{n}의 주주들이 기뻐할 소식이 있대요",
  "{n}의 인터넷 검색량이 크게 늘었대요",
  "{n}에 대한 전문가 평가가 좋아졌대요"
];
var STOCK_TIPS_BAD = [
  "{n}의 신제품에 문제가 있어 되돌려 받는대요",
  "{n}의 큰 계약이 취소됐대요",
  "{n}의 이번 달 판매가 줄었대요",
  "{n}의 공장 기계가 고장 났대요",
  "{n}의 재료 값이 크게 올랐대요",
  "{n}의 경쟁 회사가 더 싼 상품을 내놓았대요",
  "{n}에 대한 나쁜 소문이 퍼졌대요",
  "{n}의 손님 불만이 늘었대요",
  "{n}의 수출이 막혔대요",
  "{n}의 인기 상품 유행이 끝났대요",
  "{n}의 배달이 늦어 손님이 줄었대요",
  "{n}이(가) 가게 문을 몇 곳 닫는대요",
  "{n}의 앱에 오류가 생겼대요",
  "{n}의 사장님 계획이 실망스럽다는 평이에요",
  "{n}이(가) 경쟁에서 뒤처졌대요",
  "{n}의 상품 후기가 나빠졌대요",
  "{n}의 창고에 안 팔린 물건이 쌓였대요",
  "{n}이(가) 벌금을 내게 됐대요",
  "{n}의 중요한 직원이 회사를 떠났대요",
  "{n}의 이익이 예상보다 적게 나왔대요",
  "{n}의 광고가 반응이 별로였대요",
  "{n}의 연구가 계획대로 되지 않았대요",
  "{n}이(가) 빚이 늘었대요",
  "{n}의 공장이 잠시 멈췄대요",
  "{n}의 상품 가격을 내려야 할 것 같대요",
  "{n}의 회원 수가 줄었대요",
  "{n}이(가) 새 시장 진출을 미뤘대요",
  "{n}의 날씨 탓에 판매가 줄 거래요",
  "{n}의 고객 센터 전화가 잘 안 된대요",
  "{n}의 다음 달 계획이 어둡대요",
  "{n}의 새 서비스가 인기를 끌지 못했대요",
  "{n}이(가) 받던 지원이 끊겼대요",
  "{n}의 상품 안전 검사를 다시 받는대요",
  "{n}의 주문이 크게 줄었대요",
  "{n}이(가) 큰 대회에서 탈락했대요",
  "{n}의 비용이 많이 늘었대요",
  "{n}의 인터넷 검색량이 줄었대요",
  "{n}에 대한 전문가 평가가 나빠졌대요",
  "{n}의 매장이 한산하대요",
  "{n}의 새 버전이 예전보다 불편하대요",
  "{n}의 단골손님이 경쟁 회사로 옮겼대요",
  "{n}이(가) 박람회에서 관심을 받지 못했대요",
  "{n}의 특허 다툼에서 졌대요",
  "{n}의 재고가 너무 많대요",
  "{n}의 이번 계획이 늦어진대요",
  "{n}의 상품이 비싸다는 말이 많대요",
  "{n}의 공급 회사와 다툼이 생겼대요",
  "{n}의 주주들이 걱정하는 소식이 있대요",
  "{n}의 인기 캐릭터 계약이 끝났대요",
  "{n}의 회사 분위기가 어수선하대요"
];
var STOCK_TIP_PRICE_DEFAULT = 50;

// 한국 시간(UTC+9, 서머타임 없음) 기준 계산
var KST_MS = 9 * 60 * 60 * 1000;
function _stockNextAutoAt(fromMs) {           // fromMs 이후 첫 평일 08:45
  var k = new Date(fromMs + KST_MS);
  var t = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate(), STOCK_AUTO_HOUR, STOCK_AUTO_MIN) - KST_MS;
  for (var i = 0; i < 10; i++) {
    var dow = new Date(t + KST_MS).getUTCDay();   // 0=일, 6=토
    if (t > fromMs && dow !== 0 && dow !== 6) return t;
    t += 24 * 60 * 60 * 1000;
  }
  return t;
}
function _stockWhenLabel(ms) {
  if (!ms) return '';
  var k = new Date(ms + KST_MS), days = ['일','월','화','수','목','금','토'];
  var h = k.getUTCHours(), m = k.getUTCMinutes();
  return (k.getUTCMonth() + 1) + '월 ' + k.getUTCDate() + '일(' + days[k.getUTCDay()] + ') ' + (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + ':' + (m < 10 ? '0' : '') + m;
}

function _stockDefaultState() {
  return {
    round: 0, auto: false, nextAutoAt: 0, lastRunAt: 0, lastRunBy: '',
    stocks: STOCK_DEFAULTS.map(function (d) {
      return { id: d.id, name: d.name, emoji: d.emoji, sector: d.sector, price: d.price, minPct: -3, maxPct: 3, history: [d.price], historyAt: [Date.now()], lastPct: 0 };
    }),
    news: []
  };
}

function _stockSheet(ss, create) {
  var sheet = ss.getSheetByName('StockMarket');
  if (!sheet && create) { sheet = ss.insertSheet('StockMarket'); sheet.appendRow(['학급코드', '시장상태']); }
  return sheet;
}

function _stockSave(cc, state) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sheet = _stockSheet(ss, true);
  var data = sheet.getDataRange().getValues(), json = JSON.stringify(state);
  for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { sheet.getRange(i + 1, 2).setValue(json); return; }
  sheet.appendRow([cc, json]);
}

// 고정 % (없으면 null). 고정 해제하면 다시 무작위로 바뀜
function _stockFixedOf(s) {
  if (s.fixedPct === null || s.fixedPct === undefined || s.fixedPct === '') return null;
  var f = Number(s.fixedPct);
  return isNaN(f) ? null : f;
}

// 가격 기록마다 바뀐 시각 (예전에 날짜 없이 저장된 가격은 null로 채워 길이를 맞춤)
function _stockTimesOf(s) {
  var n = (s.history || []).length, t = Array.isArray(s.historyAt) ? s.historyAt.slice(-n) : [];
  while (t.length < n) t.unshift(null);
  return t;
}

// 한 번 돌리기 (가격 변동)
// atMs: 바뀐 시각 (자동으로 밀린 만큼 돌릴 때는 원래 예정 시각). 가격마다 날짜를 historyAt에 함께 남김
function _stockStep(state, by, atMs) {
  var at = atMs || Date.now();
  state.stocks.forEach(function (s) {
    var lo = Number(s.minPct), hi = Number(s.maxPct);
    if (isNaN(lo)) lo = -3; if (isNaN(hi)) hi = 3; if (hi < lo) { var t = lo; lo = hi; hi = t; }
    // 선생님이 % 고정을 켜 두면 그 값으로, 아니면 [최소, 최대] 사이 무작위
    var fixed = _stockFixedOf(s);
    var pct = fixed !== null ? fixed : (s.next && isFinite(s.next.pct) && s.next.pct >= lo && s.next.pct <= hi) ? s.next.pct : Math.round((lo + Math.random() * (hi - lo)) * 10) / 10;
    s.price = Math.max(10, Math.round(s.price * (1 + pct / 100)));
    s.lastPct = pct;
    var hist = s.history || [], times = _stockTimesOf(s);
    s.history = hist.concat([s.price]).slice(-STOCK_HISTORY_MAX);
    s.historyAt = times.concat([at]).slice(-STOCK_HISTORY_MAX);
    var big = Math.max(Math.abs(lo), Math.abs(hi)) * 0.6;            // 범위의 60% 넘게 움직이면 뉴스
    if (big > 0 && Math.abs(pct) >= big) {
      var pool = pct > 0 ? STOCK_NEWS_GOOD : STOCK_NEWS_BAD;
      state.news.unshift({ at: at, stockId: s.id, up: pct > 0, pct: pct, text: pool[Math.floor(Math.random() * pool.length)].replace('{n}', s.name) });
    }
  });
  state.news = state.news.slice(0, 15);
  state.round = (state.round || 0) + 1;
  state.stocks.forEach(_stockDecideNext);   // 🔮 바로 다음 변동(오를지 내릴지)을 AI가 미리 정함
  state.lastRunAt = at;
  state.lastRunBy = by || '';
}

// 시장 상태 읽기 (+ 자동 돌리기 시각이 지났으면 밀린 만큼 돌리고 저장)
function _stockLoad(classCode) {
  var cc = cleanText(classCode);
  var sheet = _stockSheet(SpreadsheetApp.getActiveSpreadsheet(), false), state = null;
  if (sheet) {
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { try { state = JSON.parse(String(data[i][1] || '')); } catch (pe) { state = null; } break; }
  }
  var fresh = !state;
  if (fresh) state = _stockDefaultState();
  var ran = 0;
  if (state.auto && state.nextAutoAt) {
    while (Date.now() >= state.nextAutoAt && ran < 20) {   // 오래 안 열었으면 밀린 평일 수만큼 (최대 20번)
      _stockStep(state, '자동', state.nextAutoAt);
      state.lastRunAt = state.nextAutoAt;
      state.nextAutoAt = _stockNextAutoAt(state.nextAutoAt);
      ran++;
    }
  }
  var needNext = state.stocks.some(function (s) { return !s.next; });
  if (needNext) state.stocks.forEach(function (s) { if (!s.next) _stockDecideNext(s); });
  if (ran > 0 || needNext) _stockSave(cc, state);
  return state;
}

// 🔮 연속으로 오르거나 내린 횟수 (+면 오름 연속, -면 내림 연속)
function _stockStreak(s) {
  var h = s.history || [], k = 0, dir = 0;
  for (var i = h.length - 1; i > 0; i--) {
    var d = h[i] > h[i - 1] ? 1 : h[i] < h[i - 1] ? -1 : 0;
    if (!d) break;
    if (!dir) dir = d; else if (d !== dir) break;
    k++;
  }
  return dir * k;
}
// 🔮 AI가 다음 변동을 정함: 기본 오를 확률 50%. 연속으로 오르면 내릴 확률↑, 연속으로 내리면 오를 확률↑ (한 번마다 12%씩, 15%~85%)
function _stockDecideNext(s) {
  var fixed = _stockFixedOf(s);
  if (fixed !== null) { s.next = { pct: fixed, at: Date.now() }; return; }
  var lo = Number(s.minPct), hi = Number(s.maxPct);
  if (isNaN(lo)) lo = -3; if (isNaN(hi)) hi = 3; if (hi < lo) { var t = lo; lo = hi; hi = t; }
  var st = _stockStreak(s), pUp = Math.max(0.15, Math.min(0.85, 0.5 - 0.12 * st));
  var up = Math.random() < pUp, pct;
  var rnd = function (a, b) { return Math.round((a + Math.random() * (b - a)) * 10) / 10; };
  if (up && hi > 0) pct = Math.max(0.1, rnd(Math.max(0.1, lo), hi));
  else if (!up && lo < 0) pct = Math.min(-0.1, rnd(lo, Math.min(-0.1, hi)));
  else pct = rnd(lo, hi);   // 정한 폭이 한쪽뿐이면 그 안에서
  s.next = { pct: pct, at: Date.now(), pUp: Math.round(pUp * 100) };
}
// 🔮 정보 문장: 오를 예정이면 호재, 내릴 예정이면 악재 — 같은 날·같은 종목·같은 차례면 같은 문장, 날이 바뀌면 다른 문장
// 🔮 선생님이 고친 문장이 있으면 그것을, 없으면 기본 50개씩
function _stockTipPools(state) {
  var g = state && Array.isArray(state.tipsGood) && state.tipsGood.length ? state.tipsGood : STOCK_TIPS_GOOD;
  var b = state && Array.isArray(state.tipsBad) && state.tipsBad.length ? state.tipsBad : STOCK_TIPS_BAD;
  return { good: g, bad: b };
}
function _stockTipText(s, round, state) {
  var p = s.next ? s.next.pct : 0, day = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  if (!p) return { up: null, text: s.name + '에 대해 이렇다 할 소식이 없대요. 가격이 크게 움직이지 않을 것 같아요.' };
  var key = day + '|' + s.id + '|' + round, hsh = 0;
  for (var i = 0; i < key.length; i++) hsh = (hsh * 31 + key.charCodeAt(i)) % 1000003;
  var pools = _stockTipPools(state), pool = p > 0 ? pools.good : pools.bad;
  return { up: p > 0, text: pool[hsh % pool.length].replace(/\{n\}/g, s.name) };
}

function _stockComment(s) {
  var h = s.history || [], n = h.length, now = h[n - 1];
  if (n < 2) return '아직 가격이 한 번도 바뀌지 않았어요. 첫 변동을 기다려 봐요.';
  var last = s.lastPct || 0;
  var back = h[Math.max(0, n - 6)], five = back ? (now - back) / back : 0;
  var msg;
  if (last >= 2) msg = '지난번에 많이 올랐어요. 많이 오른 뒤에는 다시 내려가기도 해요.';
  else if (last <= -2) msg = '지난번에 많이 내렸어요. 왜 내렸는지 뉴스를 살펴봐요.';
  else if (last > 0) msg = '지난번에 조금 올랐어요.';
  else if (last < 0) msg = '지난번에 조금 내렸어요.';
  else msg = '지난번과 가격이 같아요.';
  if (n >= 6) msg += five > 0.05 ? ' 최근 5번 동안 꾸준히 오르는 편이에요.' : five < -0.05 ? ' 최근 5번 동안 내려가는 편이에요.' : ' 최근 5번 동안은 비슷한 가격이었어요.';
  var range = Math.max(Math.abs(s.minPct), Math.abs(s.maxPct));
  msg += range >= 8 ? ' 한 번에 크게 움직이는 종목이라 위험도 커요.' : '';
  return msg;
}

function _stockPublic(state) {
  return state.stocks.map(function (s) {
    return { id: s.id, name: s.name, emoji: s.emoji, sector: s.sector, price: s.price, change: s.lastPct || 0,
             history: s.history || [s.price], historyAt: _stockTimesOf(s), minPct: s.minPct, maxPct: s.maxPct, fixedPct: _stockFixedOf(s), comment: _stockComment(s) };
  });
}

function getStockMarket(classCode, studentNo) {
  try {
    var cc = cleanText(classCode);
    var state = _stockLoad(cc);
    var stocks = _stockPublic(state), byId = {};
    stocks.forEach(function (s) { byId[s.id] = s; });
    var news = (state.news || []).map(function (e) {
      var s = byId[e.stockId] || { emoji: '📈', name: '' };
      return { when: _stockWhenLabel(e.at), stockId: e.stockId, emoji: s.emoji, name: s.name, up: e.up, pct: e.pct, text: e.text };
    });
    var res = { success: true, round: state.round || 0, auto: !!state.auto, nextAutoAt: state.auto ? state.nextAutoAt : 0,
                nextAutoLabel: state.auto ? _stockWhenLabel(state.nextAutoAt) : '', lastRunLabel: _stockWhenLabel(state.lastRunAt),
                lastRunBy: state.lastRunBy || '', stocks: stocks, news: news };
    if (studentNo !== undefined && studentNo !== null && String(studentNo) !== '') res.holdings = _stockHoldingsOf(cc, String(studentNo), stocks);
    return res;
  } catch(e) { return { success: false, msg: e.message }; }
}

// 직접 돌리기 (선생님)
function runStockStep(classCode) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var cc = cleanText(classCode);
    var state = _stockLoad(cc);
    _stockStep(state, '직접');
    _stockSave(cc, state);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    var lines = state.stocks.map(function (s) { return s.emoji + ' ' + s.name + ' ' + (s.lastPct > 0 ? '▲ +' : s.lastPct < 0 ? '▼ ' : '') + s.lastPct + '% → ' + s.price.toLocaleString(); });
    return { success: true, msg: state.round + '번째 가격 변동 완료!\n' + lines.join('\n') };
  } catch(e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

// 자동으로 돌리기 켜기/끄기
function setStockAuto(classCode, on) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var cc = cleanText(classCode);
    var state = _stockLoad(cc);
    state.auto = on === true;
    state.nextAutoAt = state.auto ? _stockNextAutoAt(Date.now()) : 0;
    _stockSave(cc, state);
    return { success: true, auto: state.auto, nextAutoLabel: state.auto ? _stockWhenLabel(state.nextAutoAt) : '',
             msg: state.auto ? '자동으로 돌리기를 켰어요. 다음 변동: ' + _stockWhenLabel(state.nextAutoAt) + ' (토·일 제외)' : '자동으로 돌리기를 껐어요. 이제 직접 돌릴 때만 바뀌어요.' };
  } catch(e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

// 종목 이름·이모지·업종·변동 폭 설정 (선생님)
function setStockSettings(classCode, settingsJson) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var cc = cleanText(classCode);
    var list = typeof settingsJson === 'string' ? JSON.parse(settingsJson || '[]') : (settingsJson || []);
    var state = _stockLoad(cc), byId = {};
    list.forEach(function (x) { if (x && x.id) byId[x.id] = x; });
    for (var i = 0; i < state.stocks.length; i++) {
      var s = state.stocks[i], x = byId[s.id]; if (!x) continue;
      var name = String(x.name || '').trim().slice(0, 20);
      if (!name) return { success: false, msg: (i + 1) + '번째 종목 이름을 적어 주세요.' };
      var lo = Number(x.minPct), hi = Number(x.maxPct);
      if (isNaN(lo) || isNaN(hi)) return { success: false, msg: name + ': 변동 폭을 숫자로 적어 주세요.' };
      if (lo < -30 || hi > 30) return { success: false, msg: name + ': 변동 폭은 -30% ~ +30% 사이로 적어 주세요.' };
      if (lo > hi) return { success: false, msg: name + ': 최소(%)가 최대(%)보다 클 수 없어요.' };
      s.name = name;
      s.emoji = String(x.emoji || s.emoji).trim().slice(0, 4) || s.emoji;
      s.sector = String(x.sector || '').trim().slice(0, 20);
      s.minPct = Math.round(lo * 10) / 10; s.maxPct = Math.round(hi * 10) / 10;
      // 고정 %: 비어 있으면(null/'') 고정 해제 → 무작위
      if (!('fixedPct' in x)) { /* 고정 칸을 보내지 않은 예전 화면 → 그대로 둠 */ }
      else if (x.fixedPct === null || String(x.fixedPct).trim() === '') s.fixedPct = null;
      else {
        var fx = Number(x.fixedPct);
        if (isNaN(fx)) return { success: false, msg: name + ': 고정 %를 숫자로 적어 주세요.' };
        if (fx < -30 || fx > 30) return { success: false, msg: name + ': 고정 %는 -30% ~ +30% 사이로 적어 주세요.' };
        s.fixedPct = Math.round(fx * 10) / 10;
      }
    }
    state.stocks.forEach(function (s) {
      var fx = _stockFixedOf(s), n = s.next;
      if (!n || (fx !== null ? n.pct !== fx : (n.pct < s.minPct || n.pct > s.maxPct))) _stockDecideNext(s);
    });
    _stockSave(cc, state);
    return { success: true, msg: '증권회사 종목 설정을 저장했어요!' };
  } catch(e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

function getOrCreateStockHoldingsSheet(ss) {
  var sheet = ss.getSheetByName('StockHoldings');
  if (!sheet) { sheet = ss.insertSheet('StockHoldings'); sheet.appendRow(['학급코드','학생번호','종목ID','보유수량','평균매수가']); }
  return sheet;
}

function _stockHoldingsOf(cc, sno, stocks) {
  var data = getOrCreateStockHoldingsSheet(SpreadsheetApp.getActiveSpreadsheet()).getDataRange().getValues();
  var priceOf = {}; stocks.forEach(function (s) { priceOf[s.id] = s; });
  var list = [], total = 0, cost = 0;
  for (var i = 1; i < data.length; i++) {
    if (cleanText(data[i][0]) !== cc || cleanText(String(data[i][1])) !== sno) continue;
    var qty = Number(data[i][3]) || 0; if (qty <= 0) continue;
    var s = priceOf[String(data[i][2])]; if (!s) continue;
    var avg = Number(data[i][4]) || 0, value = qty * s.price;
    total += value; cost += qty * avg;
    list.push({ stockId: s.id, name: s.name, emoji: s.emoji, qty: qty, avg: avg, price: s.price, value: value,
                profit: value - qty * avg, pct: avg ? Math.round((s.price - avg) / avg * 1000) / 10 : 0 });
  }
  return { list: list, totalValue: total, totalCost: cost, profit: total - cost };
}

// 학생별 주식 평가액 { 학생번호: 지금 가격 × 보유 수량 } — 총 자산 계산에 씀 (주식이 없으면 빈 객체)
function _stockValueMap(classCode) {
  var cc = cleanText(classCode), map = {};
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('StockHoldings');
  if (!sheet) return map;
  var data = sheet.getDataRange().getValues(), any = false;
  for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc && (Number(data[i][3]) || 0) > 0) { any = true; break; }
  if (!any) return map;
  var price = {};
  _stockLoad(cc).stocks.forEach(function (s) { price[s.id] = s.price; });
  for (var j = 1; j < data.length; j++) {
    if (cleanText(data[j][0]) !== cc) continue;
    var qty = Number(data[j][3]) || 0, p2 = price[String(data[j][2])];
    if (qty <= 0 || !p2) continue;
    var sno = cleanText(String(data[j][1]));
    map[sno] = (map[sno] || 0) + qty * p2;
  }
  return map;
}

// 주식 사고팔기 (증권회사 직원이 고객 대신 처리). side: 'buy' | 'sell'
function tradeStock(classCode, operatorNo, customerNo, stockId, side, quantity) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var cc = cleanText(classCode), sno = cleanText(String(customerNo || ''));
    var qty = parseInt(quantity);
    if (!sno) return { success: false, msg: '고객을 선택해 주세요.' };
    if (isNaN(qty) || qty <= 0) return { success: false, msg: '수량을 1주 이상 입력해 주세요.' };
    if (qty > 1000) return { success: false, msg: '한 번에 1000주까지 거래할 수 있어요.' };
    if (side !== 'buy' && side !== 'sell') return { success: false, msg: '사기/팔기를 골라 주세요.' };
    var s = null; _stockLoad(cc).stocks.forEach(function (x) { if (x.id === stockId) s = x; });
    if (!s) return { success: false, msg: '종목을 찾을 수 없습니다.' };
    var price = s.price, total = price * qty;

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss), tSheet = getOrCreateTransSheet(ss), hSheet = getOrCreateStockHoldingsSheet(ss);
    var stuData = stuSheet.getDataRange().getValues();
    var rowIdx = -1, card = 0, name = '';
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0]) === cc && cleanText(String(stuData[i][1])) === sno) { rowIdx = i + 1; card = Number(stuData[i][4]) || 0; name = stuData[i][2] || ''; break; }
    }
    if (rowIdx === -1) return { success: false, msg: '고객 정보를 찾을 수 없습니다.' };

    var hData = hSheet.getDataRange().getValues(), hRow = -1, have = 0, avg = 0;
    for (var j = 1; j < hData.length; j++) {
      if (cleanText(hData[j][0]) === cc && cleanText(String(hData[j][1])) === sno && String(hData[j][2]) === s.id) { hRow = j + 1; have = Number(hData[j][3]) || 0; avg = Number(hData[j][4]) || 0; break; }
    }

    var newCard, memo, today = getTodayStr();
    if (side === 'buy') {
      if (card < total) return { success: false, msg: (name || sno + '번') + ' 카드 잔액이 부족해요. (필요: ' + total.toLocaleString() + ' 머니, 보유: ' + card.toLocaleString() + ' 머니)' };
      newCard = card - total;
      var newQty = have + qty, newAvg = Math.round((have * avg + total) / newQty);
      if (hRow === -1) hSheet.appendRow([cc, sno, s.id, newQty, newAvg]);
      else { hSheet.getRange(hRow, 4).setValue(newQty); hSheet.getRange(hRow, 5).setValue(newAvg); }
      memo = '[주식] ' + s.emoji + ' ' + s.name + ' ' + qty + '주 매수 (1주 ' + price.toLocaleString() + ')';
      stuSheet.getRange(rowIdx, 5).setValue(newCard);
      tSheet.appendRow([today, cc, sno, memo, '', total, newCard, '주식매수']);
    } else {
      if (have < qty) return { success: false, msg: (name || sno + '번') + '은(는) ' + s.name + ' 주식을 ' + have + '주만 가지고 있어요.' };
      newCard = card + total;
      var left = have - qty;
      hSheet.getRange(hRow, 4).setValue(left);
      if (left === 0) hSheet.getRange(hRow, 5).setValue(0);
      var gain = (price - avg) * qty;
      memo = '[주식] ' + s.emoji + ' ' + s.name + ' ' + qty + '주 매도 (1주 ' + price.toLocaleString() + ', ' + (gain >= 0 ? '이익 +' : '손해 ') + gain.toLocaleString() + ')';
      stuSheet.getRange(rowIdx, 5).setValue(newCard);
      tSheet.appendRow([today, cc, sno, memo, total, '', newCard, '주식매도']);
    }
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    SpreadsheetApp.flush();
    return { success: true, price: price, total: total, newCard: newCard,
             msg: (name || sno + '번') + ' 고객: ' + s.emoji + ' ' + s.name + ' ' + qty + '주 ' + (side === 'buy' ? '매수' : '매도') + ' 완료! (' + total.toLocaleString() + ' 머니)' };
  } catch(e) {
    if (String(e.message).match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// [통계] 전체 자산 현황
// ==========================================
function getClassStats(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var data = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var students = [];
    var totalCard=0, totalBank=0, totalStock=0;
    var stockMap = _stockValueMap(cc);   // 주식 평가액 (총 자산에 포함)
    for (var i=1; i<data.length; i++) {
      if (cleanText(data[i][0])===cc) {
        var card=Number(data[i][4])||0, bank=Number(data[i][5])||0, credit=Number(data[i][6])||0;
        var stock = stockMap[cleanText(String(data[i][1]))] || 0;
        students.push({ no: String(data[i][1]), name: data[i][2]||'', job: data[i][3]||'', card: card, bank: bank, stock: stock, credit: credit, total: card+bank+stock });
        totalCard += card; totalBank += bank; totalStock += stock;
      }
    }
    students.sort(function(a,b){ return b.total - a.total; });
    return { success: true, students: students, totalCard: totalCard, totalBank: totalBank, totalStock: totalStock, count: students.length };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [급여] 직업별 기본 급여표 & 스마트 월급
// SalaryTable: [0]학급코드 [1]항목키 [2]값
// ==========================================
function getOrCreateSalaryTableSheet(ss) {
  var sheet = ss.getSheetByName('SalaryTable');
  if (!sheet) {
    sheet = ss.insertSheet('SalaryTable');
    sheet.appendRow(['학급코드','항목키','값']);
  }
  return sheet;
}

function getSalaryTable(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateSalaryTableSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var table = {}, civilServants = '';
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) !== cc) continue;
      if (String(data[i][1]) === '__civil__') civilServants = String(data[i][2]||'');
      else table[String(data[i][1])] = Number(data[i][2])||0;
    }
    return { success: true, table: table, civilServants: civilServants };
  } catch(e) { return { success: false, msg: e.message }; }
}

// 스마트 월급의 수입·지출 항목 — 시트 PayrollItems [학급코드, 항목JSON]. 정한 적 없으면 items: null
//  항목: {id, name, type: 'deduct'|'income', valueType: 'rate'|'fixed'|'individual', rate, amount}
function getPayrollItems(classCode) {
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('PayrollItems'), cc = cleanText(classCode);
    var d = sh ? sh.getDataRange().getValues() : [];
    for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) return { success: true, items: JSON.parse(String(d[i][1] || '[]')) };
    return { success: true, items: null };
  } catch (e) { return { success: false, msg: e.message }; }
}

function setPayrollItems(classCode, itemsJson, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '항목은 선생님만 바꿀 수 있어요.' };
    var raw = JSON.parse(itemsJson || '[]'), cc = cleanText(classCode), items = [], bad = '';
    if (!Array.isArray(raw)) return { success: false, msg: '항목 형식이 올바르지 않아요.' };
    if (raw.length > 20) return { success: false, msg: '항목은 20개까지 넣을 수 있어요.' };
    raw.forEach(function (x, i) {
      var it = { id: String(x.id || 'col_' + i), name: String(x.name || '').trim().slice(0, 20), type: x.type === 'income' ? 'income' : 'deduct',
                 valueType: x.valueType === 'rate' || x.valueType === 'fixed' ? x.valueType : 'individual' };
      if (!it.name) bad = bad || '항목 이름을 적어 주세요.';
      if (it.valueType === 'rate') { it.rate = Number(x.rate) || 0; if (it.rate < 0 || it.rate > 100) bad = bad || '"' + it.name + '" 비율은 0~100 사이로 적어 주세요.'; }
      if (it.valueType === 'fixed') { it.amount = Number(x.amount) || 0; if (it.amount < 0) bad = bad || '"' + it.name + '" 금액은 0 이상으로 적어 주세요.'; }
      items.push(it);
    });
    if (bad) return { success: false, msg: bad };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('PayrollItems'), json = JSON.stringify(items), ok = { success: true, items: items, msg: '수입·지출 항목을 저장했어요. 새로고침해도 그대로 남아요.' };
    if (!sh) { sh = ss.insertSheet('PayrollItems'); sh.appendRow(['학급코드', '항목JSON']); }
    var d = sh.getDataRange().getValues();
    for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) { sh.getRange(i + 1, 2).setValue(json); return ok; }
    sh.appendRow([cc, json]);
    return ok;
  } catch (e) { return { success: false, msg: e.message }; }
}

function setSalaryTable(classCode, tableJson, civilServants) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateSalaryTableSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    for (var i = data.length-1; i >= 1; i--) {
      if (cleanText(data[i][0]) === cc) sheet.deleteRow(i+1);
    }
    var table = JSON.parse(tableJson);
    var rows = [];
    for (var job in table) rows.push([cc, job, Number(table[job])||0]);
    rows.push([cc, '__civil__', String(civilServants||'')]);
    if (rows.length > 0) sheet.getRange(sheet.getLastRow()+1,1,rows.length,3).setValues(rows);
    SpreadsheetApp.flush();
    return { success: true, msg: '급여표가 저장되었습니다!' };
  } catch(e) { return { success: false, msg: e.message }; }
}

function executeSmartPayroll(classCode, payrollJson) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tSheet = getOrCreateTransSheet(ss);
    var stuData = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var payroll = typeof payrollJson === 'string' ? JSON.parse(payrollJson) : (payrollJson || []);
    var today = getTodayStr(), count = 0, rows = [], total = 0, missing = [], paidSnos = [], rentCaps = {}, taxSum = 0, taxCnt = 0;
    for (var p = 0; p < payroll.length; p++) {
      var item = payroll[p];
      if (!item || item.studentNo === null || item.studentNo === undefined || String(item.studentNo) === '') continue;
      var sno = cleanText(String(item.studentNo));
      var net = Math.round(Number(item.netPay)||0);
      if (net === 0) continue;
      var stuRowIdx = -1, cardBalance = 0;
      for (var i = 1; i < stuData.length; i++) {
        if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
          stuRowIdx=i+1; cardBalance=Number(stuData[i][4])||0; break;
        }
      }
      if (stuRowIdx===-1) { missing.push(sno); continue; }
      var newCard = cardBalance + net;
      stuSheet.getRange(stuRowIdx,5).setValue(newCard);
      stuData[stuRowIdx-1][4] = newCard;   // 같은 학생이 두 번 있어도 누적되게
      var abs = Number(item.absent); abs = abs >= 1 && abs <= 5 ? Math.floor(abs) : 0;   // 🤒 결석 일수 (기본금 나누기는 화면에서 이미 계산됨)
      rows.push([today, cc, sno, '[스마트월급] 실수령액 '+net+'머니'+(abs ? ' (결석 '+abs+'일)' : ''), net>0?net:'', net<0?Math.abs(net):'', newCard, '스마트월급']);
      count++; total += net;
      if (net > 0) { paidSnos.push(sno); if (item.rentRepay !== undefined && item.rentRepay !== null && item.rentRepay !== '') rentCaps[sno] = Number(item.rentRepay) || 0; }
      var tx = Math.max(0, Math.round(Number(item.tax) || 0)); if (tx > 0) { taxSum += tx; taxCnt++; }   // 🏛️ 이 학생에게서 걷은 세금(공제 항목 합)
    }
    if (count === 0) {
      return { success: false, msg: missing.length
        ? '학생을 찾지 못했습니다 (번호: ' + missing.join(', ') + '). 국민 관리에서 새로고침 후 다시 시도해 주세요.'
        : '지급할 금액이 없습니다.' };
    }
    for (var w = 0; w < rows.length; w++) tSheet.appendRow(rows[w]);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    // 연체 월세: 월급 명세서의 '🏠 연체 월세 상환' 칸 금액만큼 (칸이 없으면 갚을 수 있는 만큼) 먼저 갚음
    var rp = _autoRepayAfterIncome(cc, paidSnos, rentCaps), rpSum = 0;
    Object.keys(rp).forEach(function (k) { rpSum += rp[k]; });
    // 🏛️ 걷은 세금 → 국고 수입, 그다음 '매달 세금 사용' 항목만큼 국고에서 지출 (한 달에 한 번)
    var taxLines = _payrollTaxToTreasury(cc, taxSum, taxCnt);
    return { success: true, msg: count+'명에게 총 '+total+'머니 스마트 월급 지급 완료!' + (rpSum ? '\n🏠 연체 월세 ' + Object.keys(rp).length + '명 · ' + rpSum + ' 머니를 먼저 갚았어요.' : '') + (taxLines.length ? '\n' + taxLines.join('\n') : '') + (missing.length ? ' (찾지 못한 번호: '+missing.join(', ')+')' : ''), count: count, total: total, rentRepaid: rp, taxIn: taxSum };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 학생 일괄 삭제 ──
function bulkDeleteStudents(classCode, studentNos, toTreasury) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var cc = cleanText(classCode);
    var nos = studentNos.map(function(n){ return cleanText(String(n)); });
    var gone = 0;
    nos.forEach(function (n) { var l = _studentLeave(ss, cc, n, true, toTreasury); if (l) gone += l.total; });   // 남은 재산·기록 정리 (#78)
    var data = sheet.getDataRange().getValues();
    var count = 0;
    for (var i = data.length-1; i >= 1; i--) {
      if (cleanText(data[i][0])===cc && nos.indexOf(cleanText(String(data[i][1])))!==-1) {
        sheet.deleteRow(i+1); count++;
      }
    }
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    return { success: true, msg: count+'명이 삭제되었습니다.' + (gone > 0 ? (toTreasury === true ? ' 남은 재산 ' + gone.toLocaleString() + ' 머니는 국고에 넣었어요.' : ' 남은 재산은 없앴어요.') : '') };
  } catch(e) { return { success: false, msg: e.message }; }
}
 
function updateStudentCode(classCode, studentNo, newCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var code = cleanText(newCode).toUpperCase();
    if (!code || code.length < 4) return { success: false, msg: '코드는 4자리 이상이어야 합니다.' };
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && cleanText(String(data[i][1]))===sno) {
        sheet.getRange(i+1,8).setValue(code);
        try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
        return { success: true, msg: '코드가 변경되었습니다.', code: code };
      }
    }
    return { success: false, msg: '학생을 찾을 수 없습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [예금 신용점수] 기간별 신용점수 설정
// DepositCredit: [0]학급코드 [1]1주점수 [2]2주점수 [3]3주점수 [4]4주점수
// ==========================================
function getOrCreateDepositCreditSheet(ss) {
  var sheet = ss.getSheetByName('DepositCredit');
  if (!sheet) {
    sheet = ss.insertSheet('DepositCredit');
    sheet.appendRow(['학급코드','1주점수','2주점수','3주점수','4주점수','1주하락','2주하락','3주하락','4주하락']);
  }
  return sheet;
}

// 중도 해지 때 깎이는 신용점수 [1주,2주,3주,4주]. 아직 저장한 적 없는 칸은 기본값 (0으로 저장하면 하락 없음)
var DEPOSIT_PENALTY_DEFAULTS = [1, 2, 3, 5];
function _depositPenalties(row) {
  return DEPOSIT_PENALTY_DEFAULTS.map(function(def, k) {
    var v = row ? row[5 + k] : '';
    return (v === '' || v === undefined || v === null) ? def : Math.max(0, Number(v) || 0);
  });
}
function getDepositCreditSettings(classCode) {
  try {
    var cached = _getCache('depcredit', classCode);
    if (cached) return cached;
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateDepositCreditSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        var result = {
          success: true,
          c1: Number(data[i][1]) || 0,
          c2: Number(data[i][2]) || 0,
          c3: Number(data[i][3]) || 0,
          c4: Number(data[i][4]) || 0,
          penalties: _depositPenalties(data[i])
        };
        _setCache('depcredit', classCode, result, 300);
        return result;
      }
    }
    var def = { success: true, c1: 1, c2: 2, c3: 3, c4: 5, penalties: _depositPenalties(null) };
    _setCache('depcredit', classCode, def, 300);
    return def;
  } catch(e) { return { success: false, msg: e.message }; }
}

function setDepositPenaltySettings(classCode, d1, d2, d3, d4) {
  try {
    var vals = [d1, d2, d3, d4].map(function(v) { return String(v == null ? '' : v).trim() === '' ? NaN : Number(v); });
    if (vals.some(function(v) { return !(v >= 0 && v <= 100) || v % 1 !== 0; }))
      return { success: false, msg: '하락 점수는 0에서 100 사이의 숫자로 적어 주세요.' };
    var sheet = getOrCreateDepositCreditSheet(SpreadsheetApp.getActiveSpreadsheet());
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), row = -1;
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { row = i + 1; break; }
    if (row === -1) sheet.appendRow([cc, 1, 2, 3, 5].concat(vals));
    else sheet.getRange(row, 6, 1, 4).setValues([vals]);
    try { CacheService.getScriptCache().remove('depcredit_'+cc); } catch(e){}
    SpreadsheetApp.flush();
    return { success: true, msg: '예금 해지 신용등급 하락 설정이 저장되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}
function setDepositCreditSettings(classCode, c1, c2, c3, c4) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateDepositCreditSheet(ss);
    var data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        sheet.getRange(i+1,2,1,4).setValues([[Number(c1)||0, Number(c2)||0, Number(c3)||0, Number(c4)||0]]);
        try { CacheService.getScriptCache().remove('depcredit_'+cc); } catch(e){}
        SpreadsheetApp.flush();
        return { success: true, msg: '신용점수 설정이 저장되었습니다.' };
      }
    }
    sheet.appendRow([cc, Number(c1)||0, Number(c2)||0, Number(c3)||0, Number(c4)||0]);
    try { CacheService.getScriptCache().remove('depcredit_'+cc); } catch(e){}
    SpreadsheetApp.flush();
    return { success: true, msg: '신용점수 설정이 저장되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 예금 가입 시 신용점수 부여 (은행청장 전용) ──
function createDepositByBankerWithCredit(classCode, studentNo, weeks, amount, finalRate, startDate) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    try { CacheService.getScriptCache().removeAll(['students_'+cleanText(classCode)]); } catch(ce){}

    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var depSheet = getOrCreateDepositsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var cc   = cleanText(classCode);
    var sno  = cleanText(String(studentNo));
    var amt  = parseInt(amount);
    var wk   = parseInt(weeks);
    // finalRate(화면 값)는 쓰지 않음: 기간 이자율 + 신용점수가 선생님 기준 이상이면 우대 금리를 서버에서 계산
    var rate, primeInfo;

    if (isNaN(amt) || amt <= 0) return { success: false, msg: '금액을 올바르게 입력해 주세요.' };
    if ([1,2,3,4].indexOf(wk) === -1) return { success: false, msg: '예금 기간을 선택해 주세요.' };

    // 만기 해지 시 부여될 신용점수 미리 조회 (안내용)
    var creditSettings   = getDepositCreditSettings(classCode);
    var creditMap        = { 1: creditSettings.c1||0, 2: creditSettings.c2||0, 3: creditSettings.c3||0, 4: creditSettings.c4||0 };
    var creditGainPreview = creditMap[wk] || 0;

    var stuRowIdx = -1, cardBalance = 0, bankBalance = 0;
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0]) === cc && cleanText(String(stuData[i][1])) === sno) {
        stuRowIdx   = i + 1;
        cardBalance = Number(stuData[i][4]) || 0;
        bankBalance = Number(stuData[i][5]) || 0;
        primeInfo   = _depositRate(getBankSettings(classCode), wk, stuData[i][6]);
        rate        = primeInfo.rate;
        break;
      }
    }
    if (stuRowIdx === -1) return { success: false, msg: '학생 정보를 찾을 수 없습니다.' };
    if (cardBalance < amt) return { success: false, msg: '카드 잔액이 부족합니다. (보유: ' + cardBalance + ' 머니)' };

    var start     = new Date(startDate);
    var expire    = new Date(start.getTime() + wk * 7 * 24 * 60 * 60 * 1000);
    var expireStr = Utilities.formatDate(expire, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var newCard   = cardBalance - amt;
    var newBank   = bankBalance + amt;

    stuSheet.getRange(stuRowIdx, 5).setValue(newCard);
    stuSheet.getRange(stuRowIdx, 6).setValue(newBank);
    // ★ 신용점수는 여기서 부여하지 않음 → 만기 해지 시 자동 부여

    depSheet.appendRow([cc, sno, wk+'주', amt, rate, startDate, expireStr, '활성']);
    tSheet.appendRow([startDate, cc, sno,
      wk+'주 예금 가입 ('+rate+'%) — 만기 해지 시 신용 +'+creditGainPreview+'점 예정',
      '', amt, newCard, '예금가입']);

    SpreadsheetApp.flush();
    return {
      success: true,
      msg: wk+'주 예금 등록 완료! 이율 '+rate+'%'+(primeInfo.prime ? ' (👑 우대 금리 자동 적용)' : '')+'\n(만기 해지 시 신용점수 +'+creditGainPreview+'점 자동 부여 예정)',
      creditGainPreview: creditGainPreview, rate: rate, prime: primeInfo.prime
    };

  } catch(e) {
    if (e.message.match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally {
    lock.releaseLock();
  }
}

// ── 교사(마스터) 본인 계정: 학생번호 0번, 직업 대통령 ──
// 학급에 들어올 때마다 호출. 없으면 새로 만들고, 있으면 그대로 돌려줌.
function ensureTeacherAccount(classCode, teacherName) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    var sno   = '0';
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc && cleanText(String(data[i][1])) === sno) {
        return {
          success: true, created: false, studentNo: sno,
          name: data[i][2] || '', job: data[i][3] || '',
          card: Number(data[i][4]) || 0, bank: Number(data[i][5]) || 0,
          credit: Number(data[i][6]) || 0, code: data[i][7] || ''
        };
      }
    }
    var name = String(teacherName || '').trim() || '선생님';
    var code = generateCode();
    sheet.appendRow([cc, sno, name, '대통령', 0, 0, 0, code]);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    return { success: true, created: true, studentNo: sno, name: name, job: '대통령', card: 0, bank: 0, credit: 0, code: code };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 교사 테스트 계정 조회 ──
function getTeacherTestStudent(classCode, studentNo) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateStudentsSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    var sno   = cleanText(String(studentNo));
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && cleanText(String(data[i][1]))===sno) {
        return {
          success: true,
          found: true,
          studentNo: String(data[i][1]),
          name:      data[i][2]||'',
          job:       data[i][3]||'',
          card:      Number(data[i][4])||0,
          bank:      Number(data[i][5])||0,
          credit:    Number(data[i][6])||0,
          stock:     _stockValueMap(cc)[sno] || 0,
          code:      data[i][7]||''
        };
      }
    }
    return { success: true, found: false };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [신용] 신용위원장 보고 시스템
// CreditPending: [0]학급코드 [1]학생번호 [2]이름 [3]변화량 [4]상태(대기/보고/승인/반려) [5]등록일 [6]처리일
// ==========================================
function getOrCreateCreditPendingSheet(ss) {
  var sheet = ss.getSheetByName('CreditPending');
  if (!sheet) {
    sheet = ss.insertSheet('CreditPending');
    sheet.appendRow(['학급코드','학생번호','이름','변화량','상태','등록일','처리일']);
  }
  return sheet;
}

function savePendingCredit(classCode, studentNo, studentName, delta) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateCreditPendingSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode), sno = cleanText(String(studentNo));
    var d     = parseInt(delta);
    if (isNaN(d) || d === 0) return { success: false, msg: '변화량을 입력해 주세요.' };
    // 기존 대기/반려 항목 있으면 업데이트
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && cleanText(String(data[i][1]))===sno
          && (data[i][4]==='대기'||data[i][4]==='반려')) {
        sheet.getRange(i+1,3).setValue(studentName||'');
        sheet.getRange(i+1,4).setValue(d);
        sheet.getRange(i+1,5).setValue('대기');
        sheet.getRange(i+1,6).setValue(getTodayStr());
        sheet.getRange(i+1,7).setValue('');
        SpreadsheetApp.flush();
        return { success: true, msg: '저장되었습니다.', delta: d };
      }
    }
    sheet.appendRow([cc, sno, studentName||'', d, '대기', getTodayStr(), '']);
    SpreadsheetApp.flush();
    return { success: true, msg: '저장되었습니다.', delta: d };
  } catch(e) { return { success: false, msg: e.message }; }
}

function submitCreditReport(classCode) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateCreditPendingSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode), count = 0;
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && (data[i][4]==='대기'||data[i][4]==='반려')) {
        sheet.getRange(i+1,5).setValue('보고'); count++;
      }
    }
    SpreadsheetApp.flush();
    return { success: true, msg: count+'건이 보고되었습니다.', count: count };
  } catch(e) { return { success: false, msg: e.message }; }
}

function getCreditPendingMap(classCode) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateCreditPendingSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode), map = {};
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])!==cc) continue;
      var s = String(data[i][4]||'');
      if (s==='대기'||s==='반려') {
        map[String(data[i][1])] = { rowNo: i, delta: Number(data[i][3])||0, status: s };
      }
    }
    return { success: true, map: map };
  } catch(e) { return { success: false, msg: e.message }; }
}

function getPendingCredits(classCode, status) {
  try {
    var ss      = SpreadsheetApp.getActiveSpreadsheet();
    var sheet   = getOrCreateCreditPendingSheet(ss);
    var stuSheet= getOrCreateStudentsSheet(ss);
    var data    = sheet.getDataRange().getValues();
    var stuData = stuSheet.getDataRange().getValues();
    var cc      = cleanText(classCode);
    var creditMap = {};
    for (var j = 1; j < stuData.length; j++) {
      if (cleanText(stuData[j][0])===cc) creditMap[String(stuData[j][1])] = Number(stuData[j][6])||0;
    }
    var list = [];
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])!==cc) continue;
      if (status && String(data[i][4])!==status) continue;
      var sno = String(data[i][1]);
      var dateVal = data[i][5];
      var dateStr = dateVal instanceof Date ? Utilities.formatDate(dateVal, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(dateVal||'');
      list.push({ rowNo: i, studentNo: sno, name: String(data[i][2]||''),
        delta: Number(data[i][3])||0, status: String(data[i][4]||''),
        date: dateStr, currentCredit: creditMap[sno]||0 });
    }
    list.reverse();
    return { success: true, list: list };
  } catch(e) { return { success: false, msg: e.message }; }
}

function approvePendingCredit(classCode, rowNo) {
  try {
    var ss      = SpreadsheetApp.getActiveSpreadsheet();
    var pending = getOrCreateCreditPendingSheet(ss);
    var stuSheet= getOrCreateStudentsSheet(ss);
    var data    = pending.getDataRange().getValues();
    var stuData = stuSheet.getDataRange().getValues();
    var cc      = cleanText(classCode), rn = parseInt(rowNo);
    if (rn<1||rn>=data.length) return { success: false, msg: '항목을 찾을 수 없습니다.' };
    if (cleanText(data[rn][0])!==cc) return { success: false, msg: '접근 권한이 없습니다.' };
    if (String(data[rn][4]) !== '보고') return { success: false, msg: String(data[rn][4]) === '승인' ? '이미 승인된 항목이에요.' : '보고된 항목만 처리할 수 있어요. 새로고침해 주세요.' };
    var sno   = cleanText(String(data[rn][1]));
    var delta = Number(data[rn][3])||0, boostNote = '';
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
        var cur  = Number(stuData[i][6])||0;
        var boost = _creditBoost(cc, sno, delta, '신용위원회 승인');   // 🎟️ 구제 쿠폰 (오를 때만)
        var next = Math.max(0, Math.min(100, cur + boost.delta)); boostNote = boost.note;
        stuSheet.getRange(i+1,7).setValue(next); break;
      }
    }
    pending.getRange(rn+1,5).setValue('승인');
    pending.getRange(rn+1,7).setValue(getTodayStr());
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return { success: true, msg: '승인 완료! 신용점수가 반영되었습니다.' + boostNote };
  } catch(e) { return { success: false, msg: e.message }; }
}

function rejectPendingCredit(classCode, rowNo) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateCreditPendingSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode), rn = parseInt(rowNo);
    if (rn<1||rn>=data.length) return { success: false, msg: '항목을 찾을 수 없습니다.' };
    if (cleanText(data[rn][0])!==cc) return { success: false, msg: '접근 권한이 없습니다.' };
    if (String(data[rn][4]) !== '보고') return { success: false, msg: String(data[rn][4]) === '승인' ? '이미 승인된 항목이에요.' : '보고된 항목만 처리할 수 있어요. 새로고침해 주세요.' };
    sheet.getRange(rn+1,5).setValue('반려');
    sheet.getRange(rn+1,7).setValue(getTodayStr());
    SpreadsheetApp.flush();
    return { success: true, msg: '반려 처리되었습니다. 신용위원장 패널에 다시 표시됩니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [신용] 등급 급간 설정
// CreditGradeSettings: [0]학급코드 [1]JSON
// ==========================================
function getOrCreateCreditGradeSheet(ss) {
  var sheet = ss.getSheetByName('CreditGradeSettings');
  if (!sheet) {
    sheet = ss.insertSheet('CreditGradeSettings');
    sheet.appendRow(['학급코드','설정JSON']);
  }
  return sheet;
}

function getCreditGradeSettings(classCode) {
  try {
    var cached = _getCache('gradeSettings', classCode);
    if (cached) return cached;
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateCreditGradeSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        var result = { success: true, settings: JSON.parse(data[i][1]||'[]') };
        _setCache('gradeSettings', classCode, result, 300);
        return result;
      }
    }
    var def = { success: true, settings: [
      {grade:1,minScore:90,emoji:'👑'},{grade:2,minScore:80,emoji:'💎'},
      {grade:3,minScore:70,emoji:'🏆'},{grade:4,minScore:60,emoji:'⭐'},
      {grade:5,minScore:50,emoji:'🌟'},{grade:6,minScore:40,emoji:'🌿'},
      {grade:7,minScore:30,emoji:'🌱'},{grade:8,minScore:20,emoji:'🍂'},
      {grade:9,minScore:10,emoji:'🌧️'},{grade:10,minScore:0,emoji:'⚡'}
    ]};
    _setCache('gradeSettings', classCode, def, 300);
    return def;
  } catch(e) { return { success: false, msg: e.message }; }
}

function setCreditGradeSettings(classCode, settingsJson) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateCreditGradeSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        sheet.getRange(i+1,2).setValue(settingsJson);
        try { CacheService.getScriptCache().remove('gradeSettings_'+cc); } catch(e){}
        SpreadsheetApp.flush();
        return { success: true, msg: '등급 설정이 저장되었습니다.' };
      }
    }
    sheet.appendRow([cc, settingsJson]);
    try { CacheService.getScriptCache().remove('gradeSettings_'+cc); } catch(e){}
    SpreadsheetApp.flush();
    return { success: true, msg: '등급 설정이 저장되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [과제] 통계청 과제 제출 현황
// Homework: [0]학급코드 [1]과제ID [2]과제명 [3]날짜 [4]보고상태 [5]생성일
// HomeworkStatus: [0]학급코드 [1]과제ID [2]학생번호 [3]상태 [4]수정일
// ==========================================
function getOrCreateHomeworkSheet(ss) {
  var sheet = ss.getSheetByName('Homework');
  if (!sheet) {
    sheet = ss.insertSheet('Homework');
    sheet.appendRow(['학급코드','과제ID','과제명','날짜','보고상태','생성일']);
  }
  return sheet;
}

function getOrCreateHomeworkStatusSheet(ss) {
  var sheet = ss.getSheetByName('HomeworkStatus');
  if (!sheet) {
    sheet = ss.insertSheet('HomeworkStatus');
    sheet.appendRow(['학급코드','과제ID','학생번호','상태','수정일']);
  }
  return sheet;
}

function addHomework(classCode, title, date) {
  try {
    try { CacheService.getScriptCache().removeAll(['homework_'+cleanText(classCode),'hwreport_'+cleanText(classCode)]); } catch(ce){}
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateHomeworkSheet(ss);
    var cc    = cleanText(classCode);
    if (!title || !date) return { success: false, msg: '과제명과 날짜를 입력해 주세요.' };
    var hwId = 'HW_' + new Date().getTime();
    sheet.appendRow([cc, hwId, title, date, '대기', getTodayStr()]);
    SpreadsheetApp.flush();
    return { success: true, msg: '과제가 추가되었습니다.', hwId: hwId };
  } catch(e) { return { success: false, msg: e.message }; }
}

function getHomeworkList(classCode) {
  var cached = _getCache('homework', classCode);
  if(cached) return cached;
  try {
    var ss      = SpreadsheetApp.getActiveSpreadsheet();
    var hwSheet = getOrCreateHomeworkSheet(ss);
    var stSheet = getOrCreateHomeworkStatusSheet(ss);
    var hwData  = hwSheet.getDataRange().getValues();
    var stData  = stSheet.getDataRange().getValues();
    var cc      = cleanText(classCode);
    var statusMap = {};
    for (var i = 1; i < stData.length; i++) {
      if (cleanText(stData[i][0]) !== cc) continue;
      var hwId = String(stData[i][1]);
      var sno  = String(stData[i][2]);
      if (!statusMap[hwId]) statusMap[hwId] = {};
      statusMap[hwId][sno] = String(stData[i][3]);
    }
    var list = [];
    for (var j = 1; j < hwData.length; j++) {
      if (cleanText(hwData[j][0]) !== cc) continue;
      var id      = String(hwData[j][1]);
      var dateVal = hwData[j][3];
      var dateStr = dateVal instanceof Date
        ? Utilities.formatDate(dateVal, Session.getScriptTimeZone(), 'yyyy-MM-dd')
        : String(dateVal||'');
      list.push({ hwId: id, title: String(hwData[j][2]||''),
        date: dateStr, reportStatus: String(hwData[j][4]||'대기'),
        statuses: statusMap[id] || {} });
    }
    list.reverse();
    var result = { success: true, list: list };
    _setCache('homework', classCode, result, 30); // ★ 30초 캐싱
    return result;
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 통계청장 패널 초기 데이터 통합 조회 (과제목록 + 학생목록, 통신 1회로 통합) ──
function getStatsOfficeData(classCode) {
  try {
    var hwResult  = getHomeworkList(classCode);   // 내부적으로 30초 캐시 재사용
    var stuResult = getStudentList(classCode);    // 내부적으로 15초 캐시 재사용
    return {
      success: true,
      hwList:  hwResult.success  ? hwResult.list  : [],
      stuList: stuResult.success ? stuResult.list : []
    };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 과제 상태 일괄 저장 (debounce 배치 처리용) ──
function updateHomeworkStatusBatch(classCode, updatesJson) {
  try {
    var ss      = SpreadsheetApp.getActiveSpreadsheet();
    var sheet   = getOrCreateHomeworkStatusSheet(ss);
    var hwSheet = getOrCreateHomeworkSheet(ss);
    var data    = sheet.getDataRange().getValues();
    var hwData  = hwSheet.getDataRange().getValues();
    var cc      = cleanText(classCode);
    var today   = getTodayStr();
    var updates = JSON.parse(updatesJson);

    // ★ 보고/승인 상태(잠긴) 과제 목록 파악
    var lockedHw = {};
    for (var h = 1; h < hwData.length; h++) {
      if (cleanText(hwData[h][0]) !== cc) continue;
      var st = String(hwData[h][4]||'');
      if (st === '보고' || st === '승인') lockedHw[String(hwData[h][1])] = true;
    }

    // ★ 캐시 초기화
    try {
      CacheService.getScriptCache().removeAll(['homework_'+cc, 'hwreport_'+cc]);
    } catch(ce){}

    // 기존 행 인덱스 구성
    var rowIndex = {};
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) !== cc) continue;
      var key = String(data[i][1])+'|'+cleanText(String(data[i][2]));
      rowIndex[key] = i+1;
    }

    var newRows = [];
    var blocked = 0;
    updates.forEach(function(u){
      if (lockedHw[u.hwId]) { blocked++; return; } // ★ 잠긴 과제는 무시
      var sno = cleanText(String(u.studentNo));
      var k   = u.hwId+'|'+sno;
      if (rowIndex[k]) {
        sheet.getRange(rowIndex[k], 4, 1, 2).setValues([[u.status, today]]);
      } else {
        newRows.push([cc, u.hwId, sno, u.status, today]);
      }
    });
    if (newRows.length > 0) {
      sheet.getRange(sheet.getLastRow()+1, 1, newRows.length, 5).setValues(newRows);
    }

    SpreadsheetApp.flush();
    return { success: true, blocked: blocked };
  } catch(e) { return { success: false, msg: e.message }; }
}

function submitHomeworkReport(classCode, hwId) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateHomeworkSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && String(data[i][1])===hwId) {
        var cur = String(data[i][4]||'대기');
        if (cur === '보고') return { success: false, msg: '이미 대통령에게 보고된 과제입니다.' };
        if (cur === '승인') return { success: false, msg: '이미 결재 완료된 과제는 다시 보고할 수 없습니다.' };
        try { CacheService.getScriptCache().removeAll(['homework_'+cc,'hwreport_'+cc]); } catch(ce){}
        sheet.getRange(i+1,5).setValue('보고');
        SpreadsheetApp.flush();
        return { success: true, msg: '대통령에게 보고되었습니다!' };
      }
    }
    return { success: false, msg: '과제를 찾을 수 없습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 과제 보고 결재 완료 (교사) ──
// ── 과제 보고 결재 완료 (교사) — 결재 시 제출 상태별 신용점수 자동 대기 등록 ──
function approveHomeworkReport(classCode, hwId) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateHomeworkSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    var hwRowIdx = -1;
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && String(data[i][1])===hwId) {
        if (String(data[i][4]||'') !== '보고') return { success: false, msg: '보고된 과제만 결재할 수 있습니다.' };
        hwRowIdx = i + 1;
        break;
      }
    }
    if (hwRowIdx === -1) return { success: false, msg: '과제를 찾을 수 없습니다.' };

    // ★ 제출/지각/미제출 상태에 따라 신용점수를 신용위원회 "대기" 큐에 자동 등록
    var creditSettings = getHomeworkCreditSettings(cc);
    var scoreMap = { 'O': creditSettings.oScore || 0, '△': creditSettings.dScore || 0, 'X': creditSettings.xScore || 0 };

    var stSheet  = getOrCreateHomeworkStatusSheet(ss);
    var stData   = stSheet.getDataRange().getValues();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var nameMap  = {};
    for (var k = 1; k < stuData.length; k++) {
      if (cleanText(stuData[k][0]) === cc) nameMap[String(stuData[k][1])] = stuData[k][2] || '';
    }

    var affected = 0;
    for (var j = 1; j < stData.length; j++) {
      if (cleanText(stData[j][0]) !== cc) continue;
      if (String(stData[j][1]) !== hwId) continue;
      var sno   = String(stData[j][2]);
      var st    = String(stData[j][3] || '');
      var delta = scoreMap[st];
      if (!delta) continue; // 상태 없음(미기록) 또는 설정 점수가 0이면 스킵
      queuePendingCreditDelta(cc, sno, nameMap[sno] || '', delta);
      affected++;
    }

    sheet.getRange(hwRowIdx, 5).setValue('승인');
    try { CacheService.getScriptCache().removeAll(['homework_'+cc,'hwreport_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return { success: true, msg: '결재 완료되었습니다! '+affected+'명의 신용점수가 대기 등록되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 과제 보고 반려 (교사) ──
function rejectHomeworkReport(classCode, hwId) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateHomeworkSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && String(data[i][1])===hwId) {
        if (String(data[i][4]||'') !== '보고') return { success: false, msg: '보고된 과제만 반려할 수 있습니다.' };
        sheet.getRange(i+1,5).setValue('반려');
        try { CacheService.getScriptCache().removeAll(['homework_'+cc,'hwreport_'+cc]); } catch(ce){}
        SpreadsheetApp.flush();
        return { success: true, msg: '반려 처리되었습니다. 통계청장이 다시 수정 후 재보고할 수 있습니다.' };
      }
    }
    return { success: false, msg: '과제를 찾을 수 없습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

function deleteHomework(classCode, hwId) {
  try {
    var ss      = SpreadsheetApp.getActiveSpreadsheet();
    var hwSheet = getOrCreateHomeworkSheet(ss);
    var stSheet = getOrCreateHomeworkStatusSheet(ss);
    var hwData  = hwSheet.getDataRange().getValues();
    var stData  = stSheet.getDataRange().getValues();
    var cc      = cleanText(classCode);
    for (var i = hwData.length-1; i >= 1; i--) {
      if (cleanText(hwData[i][0])===cc && String(hwData[i][1])===hwId) {
        var st = String(hwData[i][4]||'');
        if (st === '보고' || st === '승인') {
          return { success: false, msg: '보고 중이거나 결재 완료된 과제는 삭제할 수 없습니다.' };
        }
        try { CacheService.getScriptCache().removeAll(['homework_'+cc,'hwreport_'+cc]); } catch(ce){}
        hwSheet.deleteRow(i+1); break;
      }
    }
    for (var j = stData.length-1; j >= 1; j--) {
      if (cleanText(stData[j][0])===cc && String(stData[j][1])===hwId) {
        stSheet.deleteRow(j+1);
      }
    }
    SpreadsheetApp.flush();
    return { success: true, msg: '삭제되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

function getHomeworkReports(classCode) {
  var cached = _getCache('hwreport', classCode);
  if(cached) return cached;
  try {
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var hwSheet  = getOrCreateHomeworkSheet(ss);
    var stSheet  = getOrCreateHomeworkStatusSheet(ss);
    var stuSheet = getOrCreateStudentsSheet(ss);
    var hwData   = hwSheet.getDataRange().getValues();
    var stData   = stSheet.getDataRange().getValues();
    var stuData  = stuSheet.getDataRange().getValues();
    var cc       = cleanText(classCode);
    var nameMap  = {};
    for (var k = 1; k < stuData.length; k++) {
      if (cleanText(stuData[k][0])===cc) nameMap[String(stuData[k][1])] = stuData[k][2]||'';
    }
    var statusMap = {};
    for (var i = 1; i < stData.length; i++) {
      if (cleanText(stData[i][0])!==cc) continue;
      var hwId = String(stData[i][1]);
      if (!statusMap[hwId]) statusMap[hwId] = {};
      statusMap[hwId][String(stData[i][2])] = String(stData[i][3]);
    }
    var list = [];
    for (var j = 1; j < hwData.length; j++) {
      if (cleanText(hwData[j][0])!==cc) continue;
      if (String(hwData[j][4])!=='보고') continue;
      var id      = String(hwData[j][1]);
      var dateVal = hwData[j][3];
      var dateStr = dateVal instanceof Date
        ? Utilities.formatDate(dateVal, Session.getScriptTimeZone(), 'yyyy-MM-dd')
        : String(dateVal||'');
      var statuses     = statusMap[id] || {};
      var submitCount  = 0, lateCount = 0, missCount = 0;
      for (var sno in statuses) {
        if (statuses[sno]==='O') submitCount++;
        else if (statuses[sno]==='△') lateCount++;
        else if (statuses[sno]==='X') missCount++;
      }
      list.push({ hwId:id, title:String(hwData[j][2]||''), date:dateStr,
        statuses:statuses, submitCount:submitCount, lateCount:lateCount, missCount:missCount });
    }
    list.reverse();
    var result = { success: true, list: list, nameMap: nameMap };
    _setCache('hwreport', classCode, result, 60); // ★ 60초 캐싱
    return result;
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [통계] 과제 제출 상태별 신용점수 설정
// HomeworkCreditSettings: [0]학급코드 [1]제출점수 [2]지각점수 [3]미제출점수
// ==========================================
function getOrCreateHomeworkCreditSheet(ss) {
  var sheet = ss.getSheetByName('HomeworkCreditSettings');
  if (!sheet) {
    sheet = ss.insertSheet('HomeworkCreditSettings');
    sheet.appendRow(['학급코드','제출점수','지각점수','미제출점수']);
  }
  return sheet;
}

function getHomeworkCreditSettings(classCode) {
  try {
    var cached = _getCache('hwcredit', classCode);
    if (cached) return cached;
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateHomeworkCreditSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        var result = {
          success: true,
          oScore: Number(data[i][1]) || 0,
          dScore: Number(data[i][2]) || 0,
          xScore: Number(data[i][3]) || 0
        };
        _setCache('hwcredit', classCode, result, 300);
        return result;
      }
    }
    var def = { success: true, oScore: 2, dScore: -1, xScore: -3 };
    _setCache('hwcredit', classCode, def, 300);
    return def;
  } catch(e) { return { success: false, msg: e.message, oScore:0, dScore:0, xScore:0 }; }
}

function setHomeworkCreditSettings(classCode, oScore, dScore, xScore) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateHomeworkCreditSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        sheet.getRange(i+1,2,1,3).setValues([[Number(oScore)||0, Number(dScore)||0, Number(xScore)||0]]);
        try { CacheService.getScriptCache().remove('hwcredit_'+cc); } catch(e){}
        SpreadsheetApp.flush();
        return { success: true, msg: '과제 신용점수 설정이 저장되었습니다.' };
      }
    }
    sheet.appendRow([cc, Number(oScore)||0, Number(dScore)||0, Number(xScore)||0]);
    try { CacheService.getScriptCache().remove('hwcredit_'+cc); } catch(e){}
    SpreadsheetApp.flush();
    return { success: true, msg: '과제 신용점수 설정이 저장되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [도매상] 상품/판매/입고 관리
// ==========================================
function getOrCreateWholesaleItemsSheet(ss) {
  var sheet = ss.getSheetByName('WholesaleItems');
  if (!sheet) {
    sheet = ss.insertSheet('WholesaleItems');
    sheet.appendRow(['학급코드','판매자번호','상품명','가격','재고','판매수']);
  }
  return sheet;
}

function getOrCreateWholesaleSalesSheet(ss) {
  var sheet = ss.getSheetByName('WholesaleSales');
  if (!sheet) {
    sheet = ss.insertSheet('WholesaleSales');
    sheet.appendRow(['학급코드','판매자번호','구매자번호','구매자이름','상품명','단가','수량','총액','결제방법','날짜']);
  }
  return sheet;
}

function getOrCreateWholesaleStockSheet(ss) {
  var sheet = ss.getSheetByName('WholesaleStock');
  if (!sheet) {
    sheet = ss.insertSheet('WholesaleStock');
    sheet.appendRow(['학급코드','요청자번호','상품명','수량','상태','날짜','메모']);
  }
  return sheet;
}

function getWholesaleItems(classCode, studentNo) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleItemsSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode), sno = cleanText(String(studentNo));
    var list  = [], newsPct = _newsEffects(cc).price;
    // 상품 목록은 학급 전체가 함께 씀(선생님·도매상인 학생 누가 등록해도 모두 보임). 판매 기록·법인세는 판 사람 것
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc) {
        list.push({ rowNo: i, chk: _rowChk(data[i]), name: String(data[i][2]||''), price: _newsPrice(Number(data[i][3])||0, newsPct), basePrice: Number(data[i][3])||0, stock: Number(data[i][4])||0, sold: Number(data[i][5])||0, desc: String(data[i][6]||'') });
      }
    }
    // 🎟️ 신용 구제 쿠폰: 선생님이 '팔기'로 저장했으면 모든 도매상인 목록에 (재고 무한, 뉴스 물가 영향 없음)
    var cpn = _couponCfg(ss, cc);
    if (cpn.on) {
      var sold = 0, sd = getOrCreateWholesaleSalesSheet(ss).getDataRange().getValues();
      for (var q = 1; q < sd.length; q++) if (cleanText(sd[q][0]) === cc && String(sd[q][4]) === COUPON_ITEM && cleanText(String(sd[q][1])) === (sno || '교사')) sold += Number(sd[q][6]) || 0;
      list.unshift({ rowNo: -1, name: COUPON_ITEM, price: cpn.price, basePrice: cpn.price, stock: 999999, sold: sold, unlimited: true, coupon: true,
        note: '신용 ' + cpn.threshold + '점 미만 · ' + cpn.days + '일 동안 오르는 점수 ' + cpn.mult + '배 · 1명 1개' });
    }
    return { success: true, list: list };
  } catch(e) { return { success: false, msg: e.message }; }
}

function addWholesaleItemBackend(classCode, studentNo, name, price, stock, desc) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleItemsSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode), sno = cleanText(String(studentNo));
    var itemName = String(name||'').trim();
    if (!itemName || isNaN(parseInt(price))) return { success: false, msg: '상품명과 가격을 입력해 주세요.' };
    var pr = Number(price), st = Number(stock || 0);
    if (!(pr >= 1) || Math.floor(pr) !== pr) return { success: false, msg: '가격은 1 이상의 자연수로 적어 주세요.' };
    if (!(st >= 0) || Math.floor(st) !== st) return { success: false, msg: '재고는 0 이상의 자연수로 적어 주세요.' };
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])===cc && cleanText(data[i][2])===cleanText(itemName))
        return { success: false, msg: '이미 등록된 상품명입니다.' };
    }
    var d = _wsDesc(desc); if (d === null) return { success: false, msg: '상품 내용은 120글자까지 적을 수 있어요.' };
    sheet.appendRow([cc, sno, itemName, Number(price)||0, Number(stock)||0, 0, d]);
    SpreadsheetApp.flush();
    return { success: true, msg: '상품이 등록되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

function updateWholesaleItemStock(classCode, studentNo, rowNo, stock) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleItemsSheet(ss);
    sheet.getRange(parseInt(rowNo)+1, 5).setValue(Number(stock)||0);
    SpreadsheetApp.flush();
    return { success: true };
  } catch(e) { return { success: false, msg: e.message }; }
}

function deleteWholesaleItem(classCode, studentNo, rowNo, chk) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleItemsSheet(ss);
    var rn = parseInt(rowNo), row = sheet.getDataRange().getValues()[rn];
    if (!(rn >= 1) || !row || cleanText(row[0]) !== cleanText(classCode) || _rowMoved(row, chk)) return { success: false, msg: ROW_MOVED_MSG };
    sheet.deleteRow(rn+1);
    SpreadsheetApp.flush();
    return { success: true, msg: '삭제되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ★ 도매상 인플레이션: 구매자 카드 잔액이 5,000 이상이면 정가의 1.5배로 판매
//   여러 개를 살 때는 한 개씩 차례로 계산 → 사고 나서 5,000 아래로 내려가면 다음 물건부터 정가
//   예) 카드 5,200 / 300짜리 2개 → 1개째 450(1.5배), 남은 4,750 → 2개째 300(정가) = 750
var WS_INFLATION_LINE = 5000;
var WS_INFLATION_RATE = 1.5;
function calcWholesaleInflation(card, price, qty) {
  var bal = Number(card) || 0, total = 0, inflated = 0;
  for (var u = 0; u < qty; u++) {
    var p = price;
    if (bal >= WS_INFLATION_LINE) { p = Math.round(price * WS_INFLATION_RATE); inflated++; }
    total += p; bal -= p;
  }
  return { total: total, inflated: inflated };
}

function recordWholesaleSale(classCode, sellerNo, buyerNo, itemName, unitPrice, quantity) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    try { CacheService.getScriptCache().removeAll(['students_'+cleanText(classCode)]); } catch(ce){}

    var ss        = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet  = getOrCreateStudentsSheet(ss);
    var saleSheet = getOrCreateWholesaleSalesSheet(ss);
    var itemSheet = getOrCreateWholesaleItemsSheet(ss);
    var tSheet    = getOrCreateTransSheet(ss);
    var stuData   = stuSheet.getDataRange().getValues();
    var itemData  = itemSheet.getDataRange().getValues();
    var cc        = cleanText(classCode);
    var sellerSno = cleanText(String(sellerNo || ''));
    var buyerSno  = cleanText(String(buyerNo  || ''));
    var qty       = parseInt(quantity);
    var price     = parseInt(unitPrice);
    var total     = qty * price;
    var today     = getTodayStr();

    if (isNaN(qty)   || qty   <= 0) return { success: false, msg: '수량을 올바르게 입력해 주세요.' };
    if (isNaN(price) || price <= 0) return { success: false, msg: '가격이 올바르지 않습니다.' };

    // ★ 판매자 ≠ 구매자 검증
    if (sellerSno && buyerSno && sellerSno === buyerSno)
      return { success: false, msg: '판매자와 구매자가 동일합니다.' };

    // ── 구매자 조회 ──
    var buyerRowIdx = -1, buyerCard = 0, buyerName = '';
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0]) === cc &&
          cleanText(String(stuData[i][1])) === buyerSno) {
        buyerRowIdx = i + 1;
        buyerCard   = Number(stuData[i][4]) || 0;
        buyerName   = stuData[i][2] || '';
        break;
      }
    }
    if (buyerRowIdx === -1) return { success: false, msg: '구매자를 찾을 수 없습니다.' };

    // ── 판매자 조회 (학생 판매자일 때만) ──
    var sellerRowIdx = -1, sellerCard = 0;
    var isTeacherSeller = !sellerSno; // sellerSno 없으면 교사 모드
    if (!isTeacherSeller) {
      for (var j = 1; j < stuData.length; j++) {
        if (cleanText(stuData[j][0]) === cc &&
            cleanText(String(stuData[j][1])) === sellerSno) {
          sellerRowIdx = j + 1;
          sellerCard   = Number(stuData[j][4]) || 0;
          break;
        }
      }
      // 학생 번호가 있지만 DB에서 못 찾으면 교사로 처리
      if (sellerRowIdx === -1) isTeacherSeller = true;
    }

    // ★ 판매자·구매자 행이 같으면 중단 (이중 업데이트 방지)
    if (!isTeacherSeller && sellerRowIdx === buyerRowIdx)
      return { success: false, msg: '판매자와 구매자 정보가 충돌합니다. 다시 시도해 주세요.' };

    // ── 🎟️ 신용 구제 쿠폰: 구매자 점수·진행 중인 쿠폰을 판매 처리 안에서 다시 확인 ──
    var isCoupon = String(itemName) === COUPON_ITEM, buyerCredit = Number(stuData[buyerRowIdx - 1][6]) || 0;
    if (isCoupon) {
      var cpErr = _couponSaleCheck(ss, cc, buyerSno, buyerCredit, qty, price);
      if (cpErr) return { success: false, msg: cpErr };
    }

    // ── 재고 확인 및 차감 ──
    var itemRowIdx = -1, itemStock = 0, curSold = 0;
    for (var k = 1; k < itemData.length; k++) {
      if (cleanText(itemData[k][0]) === cc &&
          cleanText(String(itemData[k][2])) === cleanText(String(itemName))) {
        // 상품은 학급 공용. 같은 이름이 여러 줄이면(공용으로 바뀌기 전 등록) 재고가 넉넉한 줄을 씀
        var kStock = Number(itemData[k][4]) || 0;
        if (itemRowIdx === -1 || (itemStock < qty && kStock >= qty)) {
          itemRowIdx = k + 1;
          itemStock  = kStock;
          curSold    = Number(itemData[k][5]) || 0;
        }
      }
    }
    if (itemRowIdx !== -1 && itemStock < qty)
      return { success: false, msg: '재고가 부족합니다. (현재 재고: ' + itemStock + '개)' };

    // ★ 뉴스룸 속보 물가: 화면에 남아 있던 옛 가격으로 팔리지 않게 서버 가격과 비교
    if (itemRowIdx !== -1) {
      var nowPrice = _newsPrice(Number(itemData[itemRowIdx - 1][3]) || 0, _newsEffects(cc).price);
      if (nowPrice > 0 && nowPrice !== price)
        return { success: false, msg: '지금 ' + itemName + ' 가격은 ' + nowPrice.toLocaleString() + ' 머니예요. 물건을 다시 골라 주세요.' };
    }

    // ★ 인플레이션 적용 (카드 5,000 이상일 때 1.5배)
    var infl = calcWholesaleInflation(buyerCard, price, qty);
    total = infl.total;
    var inflNote = infl.inflated > 0 ? ' (인플레이션 1.5배 ' + infl.inflated + '개)' : '';

    if (buyerCard < total)  return { success: false, msg: '구매자 카드 잔액이 부족합니다. (보유: ' + buyerCard + ' 머니, 필요: ' + total + ' 머니)' };

    // ── ★ 구매자 카드 차감 먼저 처리 ──
    var newBuyerCard = buyerCard - total;
    stuSheet.getRange(buyerRowIdx, 5).setValue(newBuyerCard);
    tSheet.appendRow([today, cc, buyerSno,
      '[도매상] ' + itemName + ' ' + qty + '개 구매 (통장이체)' + inflNote,
      '', total, newBuyerCard, '도매구매']);

    // ── ★ 판매자 카드 지급 (학생 판매자일 때만, 구매자 업데이트와 별도) ──
    var newSellerCard = sellerCard;
    if (!isTeacherSeller && sellerRowIdx !== -1) {
      newSellerCard = sellerCard + total;
      stuSheet.getRange(sellerRowIdx, 5).setValue(newSellerCard);
      tSheet.appendRow([today, cc, sellerSno,
        '[도매상] ' + itemName + ' ' + qty + '개 판매 (통장이체)' + inflNote,
        total, '', newSellerCard, '도매판매']);
    }

    // ── 재고 업데이트 ──
    if (itemRowIdx !== -1) {
      itemSheet.getRange(itemRowIdx, 5).setValue(itemStock - qty);
      itemSheet.getRange(itemRowIdx, 6).setValue(curSold + qty);
    }

       // ── 판매 기록 저장 ──
    saleSheet.appendRow([
      cc, sellerSno || '교사', buyerSno, buyerName,
      itemName, price, qty, total, '통장이체', today
    ]);

    // ★ 매점 법인세(국고 환수) 10% 자동 적립
    _addWholesaleCorpTaxAccrual(cc, sellerSno || '교사', Math.floor(total * 0.1));

    var cpNote = isCoupon ? _couponGrant(ss, cc, buyerSno, buyerCredit, price) : '';   // 🎟️ 쿠폰 효과 시작

    SpreadsheetApp.flush();
    return {
  success: true,
  msg: buyerName + '님 카드에서 ' + total.toLocaleString() + ' 머니 차감 완료!' + inflNote + cpNote,
  total: total,
  inflated: infl.inflated,
  newSellerCard: newSellerCard
};

  } catch(e) {
    if (e.message.match(/lock/i))
      return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally {
    lock.releaseLock();
  }
}

function getWholesaleSales(classCode, studentNo) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleSalesSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode);
    var sno   = cleanText(String(studentNo || ''));

    // ★ 학생번호 없음 = 교사 모드 → '교사'로 조회
    var sellerKey = sno ? sno : '교사';

    var list = [];
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) !== cc) continue;
      if (cleanText(String(data[i][1] || '')) !== sellerKey) continue;
      var dv = data[i][9];
      var ds = dv instanceof Date
        ? Utilities.formatDate(dv, Session.getScriptTimeZone(), 'yyyy-MM-dd')
        : String(dv || '');
      list.push({
        chk:       _rowChk(data[i]),
        memo:      String(data[i][10] == null ? '' : data[i][10]),
        buyerNo:   String(data[i][2]  || ''),
        buyerName: String(data[i][3]  || ''),
        itemName:  String(data[i][4]  || ''),
        unitPrice: Number(data[i][5]) || 0,
        quantity:  Number(data[i][6]) || 0,
        total:     Number(data[i][7]) || 0,
        payMethod: String(data[i][8]  || ''),
        date:      ds
      });
    }
    list.reverse();
    return { success: true, list: list };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 마스터 대시보드 결재 대기 배지 - 3개를 한 번의 통신으로 가져옴 (속도 개선) ──
function getMasterPendingBadgeCounts(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode);

    var tSheet = getOrCreateTreasurySheet(ss);
    var tData  = tSheet.getDataRange().getValues();
    var treasuryPending = 0;
    for (var i = 1; i < tData.length; i++) {
      if (cleanText(tData[i][0]) === cc && String(tData[i][5]||'') === '대기') treasuryPending++;
    }

    var cSheet = getOrCreateCreditPendingSheet(ss);
    var cData  = cSheet.getDataRange().getValues();
    var creditPending = 0;
    for (var j = 1; j < cData.length; j++) {
      if (cleanText(cData[j][0]) === cc && String(cData[j][4]||'') === '보고') creditPending++;
    }

    var hSheet = getOrCreateHomeworkSheet(ss);
    var hData  = hSheet.getDataRange().getValues();
    var hwPending = 0;
    for (var k = 1; k < hData.length; k++) {
      if (cleanText(hData[k][0]) === cc && String(hData[k][4]||'') === '보고') hwPending++;
    }

    var fineSheet = ss.getSheetByName('FineRequests'), finePending = 0;
    if (fineSheet) {
      var fData = fineSheet.getDataRange().getValues();
      for (var f = 1; f < fData.length; f++) if (cleanText(fData[f][0]) === cc && String(fData[f][6] || '') === '대기') finePending++;
    }

    return { success: true, treasury: treasuryPending, credit: creditPending, stats: hwPending, police: finePending };
  } catch(e) { return { success: false, msg: e.message }; }
}

function addStockRequest(classCode, studentNo, itemName, quantity, note) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleStockSheet(ss);
    var cc    = cleanText(classCode), sno = cleanText(String(studentNo));
    if (!itemName) return { success: false, msg: '상품명을 입력해 주세요.' };
    sheet.appendRow([cc, sno, cleanText(itemName), Number(quantity)||1, '대기', getTodayStr(), note||'']);
    SpreadsheetApp.flush();
    return { success: true, msg: '입고 신청이 완료되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

function getStockRequests(classCode, studentNo) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleStockSheet(ss);
    var data  = sheet.getDataRange().getValues();
    var cc    = cleanText(classCode), sno = cleanText(String(studentNo));
    var list  = [];
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0])!==cc || cleanText(String(data[i][1]))!==sno) continue;
      var dv = data[i][5];
      var ds = dv instanceof Date ? Utilities.formatDate(dv, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(dv||'');
      list.push({ rowNo:i, itemName:String(data[i][2]||''), quantity:Number(data[i][3])||0, status:String(data[i][4]||'대기'), date:ds, note:String(data[i][6]||'') });
    }
    list.reverse();
    return { success: true, list: list };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [도매상] 매점 수익 국고 환수(법인세) 시스템
// WholesaleCorpTax: [0]학급코드 [1]판매자번호(또는'교사') [2]누적액
// ==========================================
function getOrCreateWholesaleCorpTaxSheet(ss) {
  var sheet = ss.getSheetByName('WholesaleCorpTax');
  if (!sheet) {
    sheet = ss.insertSheet('WholesaleCorpTax');
    sheet.appendRow(['학급코드','판매자번호','누적액']);
  }
  return sheet;
}

function _findWholesaleCorpTaxRow(sheet, cc, sellerKey) {
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (cleanText(data[i][0]) === cc && cleanText(String(data[i][1])) === sellerKey) return i + 1;
  }
  return -1;
}

// 판매 성사 시 10% 적립 (recordWholesaleSale 안에서 호출 — 자체 lock 없음, 부모 lock에 편승)
function _addWholesaleCorpTaxAccrual(classCode, sellerKey, amount) {
  try {
    if (!amount) return;
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleCorpTaxSheet(ss);
    var cc    = cleanText(classCode);
    var key   = sellerKey || '교사';
    var rowIdx = _findWholesaleCorpTaxRow(sheet, cc, key);
    if (rowIdx === -1) {
      sheet.appendRow([cc, key, amount]);
    } else {
      var cur = Number(sheet.getRange(rowIdx, 3).getValue()) || 0;
      sheet.getRange(rowIdx, 3).setValue(cur + amount);
    }
  } catch(e) {}
}

// 판매 취소 시 적립분 되돌리기 (deleteWholesaleSale 안에서 호출)
function _subWholesaleCorpTaxAccrual(classCode, sellerKey, amount) {
  try {
    if (!amount) return;
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleCorpTaxSheet(ss);
    var cc    = cleanText(classCode);
    var key   = sellerKey || '교사';
    var rowIdx = _findWholesaleCorpTaxRow(sheet, cc, key);
    if (rowIdx !== -1) {
      var cur = Number(sheet.getRange(rowIdx, 3).getValue()) || 0;
      sheet.getRange(rowIdx, 3).setValue(Math.max(0, cur - amount));
    }
  } catch(e) {}
}

// ── 현재 적립액 조회 ──
function getWholesaleCorpTax(classCode, studentNo) {
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getOrCreateWholesaleCorpTaxSheet(ss);
    var cc    = cleanText(classCode);
    var key   = cleanText(String(studentNo || '')) || '교사';
    var rowIdx = _findWholesaleCorpTaxRow(sheet, cc, key);
    var accrued = rowIdx === -1 ? 0 : (Number(sheet.getRange(rowIdx, 3).getValue()) || 0);
    return { success: true, accrued: accrued };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 납부 완료: 국세청 Treasury에 자동 승인 상태로 등록 + 적립액 0 리셋 ──
function payWholesaleCorpTax(classCode, studentNo) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss     = SpreadsheetApp.getActiveSpreadsheet();
    var sheet  = getOrCreateWholesaleCorpTaxSheet(ss);
    var tSheet = getOrCreateTreasurySheet(ss);
    var cc     = cleanText(classCode);
    var key    = cleanText(String(studentNo || '')) || '교사';
    var rowIdx = _findWholesaleCorpTaxRow(sheet, cc, key);
    var accrued = rowIdx === -1 ? 0 : (Number(sheet.getRange(rowIdx, 3).getValue()) || 0);

    if (accrued <= 0) return { success: false, msg: '납부할 환수금이 없습니다.' };

    var today = getTodayStr();
    // ★ 자동 계산된 법인세이므로 교사 승인 없이 즉시 '승인' 상태로 국고에 반영
    tSheet.appendRow([cc, today, '[매점 법인세] 주간 판매 수익 환수금 납부', '수입', accrued, '승인', key, today]);

    if (rowIdx === -1) sheet.appendRow([cc, key, 0]);
    else sheet.getRange(rowIdx, 3).setValue(0);

    SpreadsheetApp.flush();
    return { success: true, msg: accrued.toLocaleString() + ' 머니 납부 완료! 국세청 세금 내역에 반영되었습니다.', amount: accrued };
  } catch(e) {
    if (e.message.match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// [전체 로그] 학급 전체 활동 내역
// ==========================================
function getAllActivityLog(classCode) {
  try {
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet   = getOrCreateTransSheet(ss);
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tData    = tSheet.getDataRange().getValues();
    var stuData  = stuSheet.getDataRange().getValues();
    var cc       = cleanText(classCode);

    // 학생 정보 맵
    var nameMap = {}, jobMap = {};
    var totalCard = 0, totalBank = 0, stuCount = 0;
    for (var k = 1; k < stuData.length; k++) {
      if (cleanText(stuData[k][0]) !== cc) continue;
      var sno = String(stuData[k][1]);
      nameMap[sno] = stuData[k][2] || '';
      jobMap[sno]  = stuData[k][3] || '';
      totalCard   += Number(stuData[k][4]) || 0;
      totalBank   += Number(stuData[k][5]) || 0;
      stuCount++;
    }

    var list = [];
    for (var i = 1; i < tData.length; i++) {
      if (cleanText(tData[i][1]) !== cc) continue;
      var dateVal = tData[i][0];
      var dateStr = dateVal instanceof Date
        ? Utilities.formatDate(dateVal, Session.getScriptTimeZone(), 'yyyy-MM-dd')
        : String(dateVal || '');
      var sno2 = String(tData[i][2] || '');
      list.push({
        rowNo:   i,
        chk:     _rowChk(tData[i]),
        date:    dateStr,
        sno:     sno2,
        name:    nameMap[sno2] || '',
        job:     jobMap[sno2]  || '',
        memo:    String(tData[i][3] || ''),
        income:  Number(tData[i][4]) || 0,
        expense: Number(tData[i][5]) || 0,
        balance: Number(tData[i][6]) || 0,
        type:    String(tData[i][7] || '')
      });
    }

    list.reverse();
    return {
      success: true, list: list.slice(0, 300),
      totalCount: list.length,
      totalCard: totalCard, totalBank: totalBank,
      totalAmount: totalCard + totalBank,
      stuCount: stuCount
    };
  } catch(e) { return { success: false, msg: e.message }; }
}

function deleteActivityLog(classCode, rowNo, chk) {
  try {
    var ss      = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet  = getOrCreateTransSheet(ss);
    var stuSheet= getOrCreateStudentsSheet(ss);
    var tData   = tSheet.getDataRange().getValues();
    var stuData = stuSheet.getDataRange().getValues();
    var cc      = cleanText(classCode);
    var rn      = parseInt(rowNo);
    if (rn < 1 || rn >= tData.length) return { success: false, msg: '기록을 찾을 수 없습니다.' };
    if (cleanText(tData[rn][1]) !== cc) return { success: false, msg: '접근 권한이 없습니다.' };
    if (_rowMoved(tData[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };
    var linkMsg = _txLinkedMsg(tData[rn]); if (linkMsg) return { success: false, msg: linkMsg };
    var trBack = _txTreasuryBack(ss, cc, tData[rn]);

    var sno     = cleanText(String(tData[rn][2]));
    var income  = Number(tData[rn][4]) || 0;
    var expense = Number(tData[rn][5]) || 0;
    var net     = income - expense;

    // 카드 잔액 역산 (거래 취소 효과)
    if (net !== 0) {
      for (var i = 1; i < stuData.length; i++) {
        if (cleanText(stuData[i][0]) === cc && cleanText(String(stuData[i][1])) === sno) {
          var cur = Number(stuData[i][4]) || 0;
          stuSheet.getRange(i+1, 5).setValue(cur - net);
          break;
        }
      }
    }

    tSheet.deleteRow(rn + 1);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return { success: true, msg: '삭제 완료. 카드 잔액이 자동 복원되었습니다.' + (trBack ? ' 국고에서 ' + trBack.toLocaleString() + ' 머니를 돌려줬어요.' : '') };
  } catch(e) { return { success: false, msg: e.message }; }
}

function editActivityLogMemo(classCode, rowNo, newMemo, chk) {
  try {
    var ss     = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet = getOrCreateTransSheet(ss);
    var tData  = tSheet.getDataRange().getValues();
    var cc     = cleanText(classCode);
    var rn     = parseInt(rowNo);
    if (rn < 1 || rn >= tData.length) return { success: false, msg: '기록을 찾을 수 없습니다.' };
    if (cleanText(tData[rn][1]) !== cc) return { success: false, msg: '접근 권한이 없습니다.' };
    if (_rowMoved(tData[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };
    tSheet.getRange(rn+1, 4).setValue(String(newMemo||''));
    SpreadsheetApp.flush();
    return { success: true, msg: '메모가 수정되었습니다.', chk: _rowChk(tSheet.getDataRange().getValues()[rn]) };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 전체 로그 초기화 (해당 학급의 거래 내역만 삭제, 다른 학급 데이터/현재 잔액은 유지) ──
function resetActivityLog(classCode) {
  try {
    var ss     = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet = getOrCreateTransSheet(ss);
    var data   = tSheet.getDataRange().getValues();
    var cc     = cleanText(classCode);
    var header = data[0];
    var kept   = [];
    var count  = 0;

    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][1]) === cc) {
        count++; // 이 학급 것만 카운트 (삭제 대상)
      } else {
        kept.push(data[i]); // 다른 학급 데이터는 보존
      }
    }

    tSheet.clearContents();
    tSheet.appendRow(header);
    if (kept.length > 0) {
      tSheet.getRange(2, 1, kept.length, header.length).setValues(kept);
    }

    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return { success: true, msg: count + '건의 로그가 초기화되었습니다.' };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 공통 헬퍼: 특정 시트에서 classCode가 일치하는 행만 삭제 (다른 학급 데이터는 보존) ──
function _clearSheetForClass(sheetName, classCode, ccColIndex) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return 0;
  var data = sheet.getDataRange().getValues();
  if (data.length < 1) return 0;
  var header = data[0];
  var kept = [];
  var count = 0;
  var cc = cleanText(classCode);
  var col = (typeof ccColIndex === 'number') ? ccColIndex : 0;
  for (var i = 1; i < data.length; i++) {
    if (cleanText(data[i][col]) === cc) count++;
    else kept.push(data[i]);
  }
  if (count === 0) return 0;
  sheet.clearContents();
  sheet.appendRow(header);
  if (kept.length > 0) sheet.getRange(2, 1, kept.length, header.length).setValues(kept);
  return count;
}

// ── 학급 전체 초기화 (잔액·신용점수·모든 거래/기록 초기화. 설정값·학생명단은 유지) ──
// ==========================================
// [평가] 📝 형성평가·단원평가 · 🏅 과목 우수 학생 · 🎓 레벨 · 성과금 (#80)
//  - 선생님: 마스터 → 📝 평가 관리. 형성평가는 통과(P)/미통과(F), 단원평가는 0~100점
//  - 레벨: 경험치(XP) = 단원평가 점수 합 × unitXp + 형성평가 통과 수 × passXp + 📗 수학 익힘책 한 번에 통과 수 × onceXp (선생님이 설정). 레벨 = 1 + floor(XP / xpPerLevel)
//  - 성과금: 레벨이 처음으로 오를 때마다 (오른 레벨 수 × bonus) 를 국고에서 학생 카드로 (거래 구분 '성과금')
//            점수를 고쳐 레벨이 내려가도 이미 받은 성과금은 그대로, 같은 레벨로 다시 올라도 또 주지 않음 (paid에 기록)
//  - 과목 우수 학생: 선생님이 골라 기록 → 국민 → 🏆 명예의 전당에 그 달 기록으로 보임
//  - 학생: 국민 → 🎓 나의 레벨 (자기 것만)
//  - 저장: 시트 Assessments [학급코드, JSON {cfg, tests, awards, paid}]
// ==========================================
var ASM_CFG = { subjects: ['국어', '수학', '사회', '과학', '영어'], xpPerLevel: 300, bonus: 100, unitXp: 1, passXp: 10, onceXp: 15 };
var ASM_LV = ['🌱 새싹', '🌿 새잎', '🍀 클로버', '🌷 꽃봉오리', '🌳 나무', '⭐ 별', '🌙 달', '☀️ 해', '💎 보석', '👑 왕관'];
function _asmSheet(ss) {
  var sh = ss.getSheetByName('Assessments');
  if (!sh) { sh = ss.insertSheet('Assessments'); sh.appendRow(['학급코드', '평가JSON']); }
  return sh;
}
function _asmLoad(ss, cc) {
  var sh = ss.getSheetByName('Assessments'), o = null;
  if (sh) { var d = sh.getDataRange().getValues(); for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) { try { o = JSON.parse(String(d[i][1] || '{}')); } catch (e) {} break; } }
  o = o || {};
  o.cfg = o.cfg || {};
  for (var k in ASM_CFG) if (o.cfg[k] == null) o.cfg[k] = JSON.parse(JSON.stringify(ASM_CFG[k]));
  o.tests = o.tests || []; o.awards = o.awards || []; o.paid = o.paid || {};
  return o;
}
function _asmSave(ss, cc, o) {
  var sh = _asmSheet(ss), d = sh.getDataRange().getValues(), json = JSON.stringify(o);
  for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) { sh.getRange(i + 1, 2).setValue(json); return; }
  sh.appendRow([cc, json]);
}
function _asmId(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function _asmLvName(lv) { return ASM_LV[Math.min(lv, ASM_LV.length) - 1] + (lv > ASM_LV.length ? ' ' + (lv - ASM_LV.length + 1) + '단계' : ''); }
function _asmStudents(ss, cc) {
  var d = getOrCreateStudentsSheet(ss).getDataRange().getValues(), list = [];
  for (var i = 1; i < d.length; i++) {
    if (cleanText(d[i][0]) !== cc) continue;
    var no = cleanText(String(d[i][1])); if (!no || no === '0') continue;
    list.push({ no: no, name: String(d[i][2] || '') });
  }
  return list.sort(function (a, b) { return Number(a.no) - Number(b.no); });
}
// 학생 한 명 요약: XP·레벨·과목별 평균·형성평가 통과 수
function _asmSum(o, sno) {
  var xp = 0, sub = {}, fp = 0, ff = 0, bo = 0, br = 0, uX = Number(o.cfg.unitXp), pX = Number(o.cfg.passXp), oX = Number(o.cfg.onceXp);
  if (!isFinite(uX) || uX < 0) uX = 1; if (!isFinite(pX) || pX < 0) pX = 0; if (!isFinite(oX) || oX < 0) oX = 0;
  o.tests.forEach(function (t) {
    var v = t.scores ? t.scores[sno] : null; if (v == null || v === '') return;
    var s = sub[t.subject] = sub[t.subject] || { sum: 0, n: 0, pass: 0, fail: 0, once: 0, retry: 0 };
    if (t.kind === 'unit') { var n = Number(v) || 0; xp += n * uX; s.sum += n; s.n++; }
    else if (t.kind === 'book') { if (v === 'O') { s.once++; bo++; xp += oX; } else if (v === 'R') { s.retry++; br++; } }
    else if (v === 'P') { s.pass++; fp++; xp += pX; } else if (v === 'F') { s.fail++; ff++; }
  });
  xp = Math.round(xp);
  Object.keys(sub).forEach(function (k) { sub[k].avg = sub[k].n ? Math.round(sub[k].sum / sub[k].n * 10) / 10 : null; });
  var per = Math.max(1, Number(o.cfg.xpPerLevel) || 300), lv = 1 + Math.floor(xp / per);
  return { xp: xp, level: lv, levelName: _asmLvName(lv), inLevel: xp % per, per: per, sub: sub, pass: fp, fail: ff, once: bo, retry: br };
}
// 레벨이 처음 오른 학생에게 성과금 (국고 지출). 안내 줄 목록
function _asmPay(ss, cc, o) {
  var out = [], bonus = Math.max(0, Number(o.cfg.bonus) || 0), today = getTodayStr();
  var sh = getOrCreateStudentsSheet(ss), d = sh.getDataRange().getValues(), tx = getOrCreateTransSheet(ss), tr = getOrCreateTreasurySheet(ss);
  _asmStudents(ss, cc).forEach(function (s) {
    var lv = _asmSum(o, s.no).level, was = Number(o.paid[s.no]) || 1;
    if (lv <= was) return;
    o.paid[s.no] = lv;
    var amt = bonus * (lv - was);
    if (amt > 0) {
      var i = _stuRowOf(d, cc, s.no); if (i === -1) return;
      var nc = (Number(d[i][4]) || 0) + amt; d[i][4] = nc;
      sh.getRange(i + 1, 5).setValue(nc);
      tx.appendRow([today, cc, s.no, '[성과금] 🎓 레벨 ' + lv + ' (' + _asmLvName(lv) + ') 달성', amt, '', nc, '성과금']);
      tr.appendRow([cc, today, '[성과금] ' + s.no + '번 ' + s.name + ' · 레벨 ' + was + ' → ' + lv, '지출', amt, '승인', '교사', today]);
    }
    out.push(s.no + '번 ' + s.name + ' 레벨 ' + was + ' → ' + lv + (amt > 0 ? ' (성과금 ' + amt.toLocaleString() + ' 머니)' : ''));
  });
  if (out.length) try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
  return out;
}

function getAssessments(classCode, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '평가 관리는 선생님만 볼 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _asmLoad(ss, cc);
    var stu = _asmStudents(ss, cc).map(function (s) { var x = _asmSum(o, s.no); x.no = s.no; x.name = s.name; x.paid = Number(o.paid[s.no]) || 1; return x; });
    var tests = o.tests.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)) || (b.at || 0) - (a.at || 0); });
    return { success: true, cfg: o.cfg, tests: tests, awards: o.awards.slice().reverse(), students: stu, levels: ASM_LV };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 평가 저장 (id가 없으면 새로). scores: {번호: 'P'|'F'|''} 또는 {번호: 0~100|''}
function saveAssessment(classCode, testJson, byTeacher) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    if (byTeacher !== true) return { success: false, msg: '평가는 선생님만 적을 수 있어요.' };
    var t = typeof testJson === 'string' ? JSON.parse(testJson || '{}') : testJson;
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _asmLoad(ss, cc);
    var kind = t.kind === 'unit' ? 'unit' : t.kind === 'book' ? 'book' : 'form', subject = String(t.subject || '').trim().slice(0, 12), title = String(t.title || '').trim().slice(0, 40);
    var date = /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) ? String(t.date) : getTodayStr();
    if (!subject) return { success: false, msg: '과목을 골라 주세요.' };
    if (!title) return { success: false, msg: '평가 이름을 적어 주세요. (예: 1단원 분수의 덧셈)' };
    var names = {}; _asmStudents(ss, cc).forEach(function (s) { names[s.no] = s.name; });
    var sc = {}, bad = '', cnt = 0, src = t.scores || {};
    Object.keys(src).forEach(function (k) {
      var no = cleanText(String(k)), v = src[k]; if (!(no in names)) return;
      if (v === '' || v == null) return;
      if (kind === 'form') { v = String(v).toUpperCase(); if (v !== 'P' && v !== 'F') { bad = bad || no + '번: 통과/미통과 중에서 골라 주세요.'; return; } }
      else if (kind === 'book') { v = String(v).toUpperCase(); if (v !== 'O' && v !== 'R') { bad = bad || no + '번: 한 번에 통과/다시 해서 통과 중에서 골라 주세요.'; return; } }
      else { var n = Number(v); if (!isFinite(n) || n < 0 || n > 100 || Math.round(n) !== n) { bad = bad || no + '번 ' + names[no] + ': 점수는 0~100 사이의 자연수로 적어 주세요.'; return; } v = n; }
      sc[no] = v; cnt++;
    });
    if (bad) return { success: false, msg: bad };
    var old = t.id ? o.tests.filter(function (x) { return x.id === String(t.id); })[0] : null;
    if (t.id && !old) return { success: false, msg: '이 평가를 찾을 수 없어요. 새로고침해 주세요.' };
    if (old) { old.kind = kind; old.subject = subject; old.title = title; old.date = date; old.scores = sc; }
    else o.tests.push({ id: _asmId('t'), kind: kind, subject: subject, title: title, date: date, scores: sc, at: Date.now() });
    var ups = _asmPay(ss, cc, o);   // 형성평가 통과도 경험치가 될 수 있음
    _asmSave(ss, cc, o);
    return { success: true, levelUps: ups,
             msg: ({ unit: '📝 단원평가', form: '✅ 형성평가', book: '📗 수학 익힘책' }[kind]) + ' "' + title + '" 저장 완료! (' + cnt + '명)' + (ups.length ? '\n\n🎉 레벨이 올랐어요!\n' + ups.join('\n') : '') };
  } catch (e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

function deleteAssessment(classCode, testId, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '평가는 선생님만 지울 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _asmLoad(ss, cc), n = o.tests.length;
    o.tests = o.tests.filter(function (x) { return x.id !== String(testId); });
    if (o.tests.length === n) return { success: false, msg: '이 평가를 찾을 수 없어요. 새로고침해 주세요.' };
    _asmSave(ss, cc, o);
    return { success: true, msg: '평가를 지웠어요. (이미 받은 성과금은 그대로예요)' };
  } catch (e) { return { success: false, msg: e.message }; }
}

function setAssessmentConfig(classCode, cfgJson, byTeacher) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    if (byTeacher !== true) return { success: false, msg: '설정은 선생님만 바꿀 수 있어요.' };
    var c = typeof cfgJson === 'string' ? JSON.parse(cfgJson || '{}') : cfgJson;
    var subs = (Array.isArray(c.subjects) ? c.subjects : String(c.subjects || '').split(','))
      .map(function (s) { return String(s).trim().slice(0, 12); }).filter(function (s, i, a) { return s && a.indexOf(s) === i; });
    var per = Number(c.xpPerLevel), bonus = Number(c.bonus), uX = Number(c.unitXp), pX = Number(c.passXp), oX = Number(c.onceXp);
    if (!subs.length) return { success: false, msg: '과목을 하나 이상 적어 주세요.' };
    if (subs.length > 12) return { success: false, msg: '과목은 12개까지 적을 수 있어요.' };
    if (!(per >= 50 && per <= 2000 && Math.round(per) === per)) return { success: false, msg: '레벨 한 칸 경험치는 50~2000 사이로 적어 주세요.' };
    if (!(bonus >= 0 && bonus <= 100000 && Math.round(bonus) === bonus)) return { success: false, msg: '성과금은 0 이상의 자연수로 적어 주세요.' };
    if (!(uX >= 0 && uX <= 10 && Math.abs(Math.round(uX * 10) - uX * 10) < 1e-9)) return { success: false, msg: '단원평가 1점당 경험치는 0~10 사이로 적어 주세요. (소수는 한 자리까지, 예: 0.5)' };
    if (!(pX >= 0 && pX <= 1000 && Math.round(pX) === pX)) return { success: false, msg: '형성평가 통과 1번당 경험치는 0~1000 사이의 자연수로 적어 주세요.' };
    if (!(oX >= 0 && oX <= 1000 && Math.round(oX) === oX)) return { success: false, msg: '수학 익힘책 한 번에 통과 1번당 경험치는 0~1000 사이의 자연수로 적어 주세요.' };
    if (uX === 0 && pX === 0 && oX === 0) return { success: false, msg: '경험치가 모두 0이면 레벨이 오르지 않아요. 하나는 0보다 크게 적어 주세요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _asmLoad(ss, cc);
    o.cfg = { subjects: subs, xpPerLevel: per, bonus: bonus, unitXp: uX, passXp: pX, onceXp: oX };
    var ups = _asmPay(ss, cc, o);   // 한 칸 경험치를 줄이면 레벨이 오를 수 있음
    _asmSave(ss, cc, o);
    return { success: true, msg: '평가 설정을 저장했어요.' + (ups.length ? '\n\n🎉 레벨이 올랐어요!\n' + ups.join('\n') : '') };
  } catch (e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

function addSubjectAward(classCode, subject, title, studentNo, why, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '우수 학생은 선생님만 뽑을 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _asmLoad(ss, cc), sno = cleanText(String(studentNo || ''));
    var s = _asmStudents(ss, cc).filter(function (x) { return x.no === sno; })[0];
    var sub = String(subject || '').trim().slice(0, 12), ti = String(title || '').trim().slice(0, 30);
    if (!sub) return { success: false, msg: '과목을 골라 주세요.' };
    if (!s) return { success: false, msg: '학생을 골라 주세요.' };
    if (!ti) ti = sub + ' 우수 학생';
    var today = getTodayStr(), ym = today.slice(0, 7);
    if (o.awards.some(function (a) { return a.sno === sno && a.subject === sub && a.title === ti && String(a.date).slice(0, 7) === ym; }))
      return { success: false, msg: s.no + '번 ' + s.name + '은(는) 이번 달에 이미 "' + ti + '"에 뽑혔어요.' };
    o.awards.push({ id: _asmId('a'), subject: sub, title: ti, sno: sno, why: String(why || '').trim().slice(0, 60), date: today });
    _asmSave(ss, cc, o);
    return { success: true, msg: '🏅 ' + s.no + '번 ' + s.name + ' · ' + ti + '\n명예의 전당에 기록했어요!' };
  } catch (e) { return { success: false, msg: e.message }; }
}
function deleteSubjectAward(classCode, awardId, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '선생님만 지울 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _asmLoad(ss, cc), n = o.awards.length;
    o.awards = o.awards.filter(function (a) { return a.id !== String(awardId); });
    if (o.awards.length === n) return { success: false, msg: '기록을 찾을 수 없어요.' };
    _asmSave(ss, cc, o);
    return { success: true, msg: '우수 학생 기록을 지웠어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 학생: 🎓 나의 레벨 (자기 것만)
function getMyLevel(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(studentNo || '')), o = _asmLoad(ss, cc);
    var x = _asmSum(o, sno), tests = [];
    o.tests.forEach(function (t) { var v = t.scores ? t.scores[sno] : null; if (v == null || v === '') return; tests.push({ kind: t.kind, subject: t.subject, title: t.title, date: t.date, v: v }); });
    tests.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    x.success = true; x.tests = tests; x.subjects = o.cfg.subjects; x.bonus = Number(o.cfg.bonus) || 0; x.levels = ASM_LV; x.unitXp = Number(o.cfg.unitXp); x.passXp = Number(o.cfg.passXp); x.onceXp = Number(o.cfg.onceXp);
    x.nextName = _asmLvName(x.level + 1);
    x.awards = o.awards.filter(function (a) { return a.sno === sno; }).reverse();
    return x;
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [국고 예산 투표] 🗳️ 국고를 어디에 쓸지 학생이 제안하고 투표로 정하기 (#81)
//  순서: propose(제안) → vote(투표) → result(개표) → done(국고에서 씀). 한 번에 한 투표만 진행
//  - 비밀투표: 누가 투표했는지(voters)와 후보별 표 수(votes)를 따로 저장. 누가 무엇을 골랐는지는 저장하지 않음
//    표 수는 개표 전에는 선생님에게도 보내지 않음
//  - 한 사람 한 표, 바꿀 수 없음. 선생님(0번)은 투표하지 않음. 1등이 동점이면 결선 투표를 할 수 있음
//  - 쓰기: 1등 후보만. 국고에 '지출'(승인)로 적음. 국고 잔액이 모자라면 쓸 수 없음
//  - 저장: 시트 BudgetVotes [학급코드, JSON {rounds: [{id,title,limit,per,stage,date,items,voters,runoff}]}] (맨 뒤가 최근)
//    items: {id, name, cost, why, sno, by, st: 'wait'|'ok'|'no', votes, out(결선에서 빠짐)}
// ==========================================
function _budLoad(ss, cc) {
  var sh = ss.getSheetByName('BudgetVotes'), o = null;
  if (sh) { var d = sh.getDataRange().getValues(); for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) { try { o = JSON.parse(String(d[i][1] || '{}')); } catch (e) {} break; } }
  o = o || {}; o.rounds = o.rounds || [];
  return o;
}
function _budSave(ss, cc, o) {
  var sh = ss.getSheetByName('BudgetVotes'), json = JSON.stringify(o);
  if (!sh) { sh = ss.insertSheet('BudgetVotes'); sh.appendRow(['학급코드', '투표JSON']); }
  var d = sh.getDataRange().getValues();
  for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) { sh.getRange(i + 1, 2).setValue(json); return; }
  sh.appendRow([cc, json]);
}
function _budCur(o) { var r = o.rounds[o.rounds.length - 1]; return r && r.stage !== 'done' ? r : null; }
function _budRun(r) { return r.items.filter(function (x) { return x.st === 'ok' && !x.out; }); }   // 지금 투표할 수 있는 후보
function _budTop(r) {
  var run = _budRun(r), max = run.reduce(function (m, x) { return Math.max(m, x.votes || 0); }, 0);
  return max > 0 ? run.filter(function (x) { return (x.votes || 0) === max; }) : [];
}
function _budItem(r, id) { return r ? r.items.filter(function (x) { return x.id === String(id); })[0] : null; }
function _budHistory(o) {
  return o.rounds.filter(function (r) { return r.stage === 'done'; }).reverse().map(function (r) {
    var w = _budItem(r, r.win) || {};
    return { id: r.id, title: r.title, date: r.doneAt || r.date, name: w.name || '', cost: Number(w.cost) || 0, by: w.by || '', votes: w.votes || 0, voters: r.voters.length };
  });
}
// 화면에 보낼 내용. 개표 전에는 표 수를 빼고, 투표가 끝나기 전에는 학생에게 제안한 사람을 알리지 않음
function _budView(ss, cc, r, sno, teacher) {
  if (!r) return null;
  var open = r.stage === 'result', stu = _asmStudents(ss, cc), names = {}; stu.forEach(function (s) { names[s.no] = s.name; });
  var top = open ? _budTop(r).map(function (x) { return x.id; }) : [];
  var v = { id: r.id, title: r.title, limit: r.limit, per: r.per, stage: r.stage, date: r.date, runoff: r.runoff || 0,
    total: stu.length, voted: r.voters.length, me: sno ? r.voters.indexOf(sno) > -1 : false, top: top,
    items: r.items.filter(function (x) { return teacher || (x.st === 'ok' && !x.out) || (r.stage === 'propose' && sno && x.sno === sno); }).map(function (x) {
      var i = { id: x.id, name: x.name, cost: x.cost, why: x.why, st: x.st, out: !!x.out, mine: !!sno && x.sno === sno };
      if (teacher || open) i.by = x.by;
      if (open) i.votes = x.votes || 0;
      return i;
    }) };
  if (teacher) {   // 투표한 학생·안 한 학생 이름은 선생님에게만 (무엇을 골랐는지는 저장하지 않음)
    v.did = stu.filter(function (s) { return r.voters.indexOf(s.no) > -1; });
    v.left = stu.filter(function (s) { return r.voters.indexOf(s.no) === -1; });
  }
  return v;
}

function getBudgetAdmin(classCode, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '예산 투표 관리는 선생님만 볼 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _budLoad(ss, cc);
    return { success: true, balance: getTreasuryStatus(cc).balance || 0, round: _budView(ss, cc, _budCur(o), '', true), history: _budHistory(o) };
  } catch (e) { return { success: false, msg: e.message }; }
}

function getMyBudget(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _budLoad(ss, cc);
    return { success: true, balance: getTreasuryStatus(cc).balance || 0, round: _budView(ss, cc, _budCur(o), cleanText(String(studentNo || '')), false), history: _budHistory(o) };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 새 투표 열기 (제안 받기 시작). {title, limit: 예산 한도, per: 한 사람이 낼 수 있는 제안 수}
function startBudget(classCode, roundJson, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '투표는 선생님만 열 수 있어요.' };
    var f = JSON.parse(roundJson || '{}'), ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _budLoad(ss, cc);
    var title = String(f.title || '').trim().slice(0, 40), limit = Number(f.limit), per = Number(f.per), bal = getTreasuryStatus(cc).balance || 0;
    if (_budCur(o)) return { success: false, msg: '아직 끝나지 않은 투표가 있어요. 먼저 마무리해 주세요.' };
    if (!title) return { success: false, msg: '투표 이름을 적어 주세요. (예: 12월 우리 반 국고 쓰기)' };
    if (!(limit >= 1 && Math.floor(limit) === limit)) return { success: false, msg: '쓸 수 있는 예산을 1 이상의 자연수로 적어 주세요.' };
    if (limit > bal) return { success: false, msg: '국고에 있는 돈보다 많이 쓸 수 없어요. (국고 ' + bal.toLocaleString() + ' 머니)' };
    if (!(per >= 1 && per <= 5 && Math.floor(per) === per)) return { success: false, msg: '한 사람이 낼 수 있는 제안은 1~5개로 정해 주세요.' };
    o.rounds.push({ id: _asmId('b'), title: title, limit: limit, per: per, stage: 'propose', date: getTodayStr(), items: [], voters: [], runoff: 0 });
    _budSave(ss, cc, o);
    return { success: true, msg: '💡 "' + title + '" 제안 받기를 시작했어요!\n학생은 국민 → 🗳️ 예산 투표에서 제안할 수 있어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 제안 내기. 선생님이 내면 바로 후보가 되고, 0 머니(국고에 모아 두기)도 낼 수 있음
function addBudgetItem(classCode, studentNo, itemJson, byTeacher) {
  try {
    var f = JSON.parse(itemJson || '{}'), t = byTeacher === true, ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = t ? '' : cleanText(String(studentNo || ''));
    var o = _budLoad(ss, cc), r = _budCur(o), name = String(f.name || '').trim().slice(0, 30), why = String(f.why || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80), cost = f.cost === '' || f.cost == null ? NaN : Number(f.cost);
    if (!r || r.stage !== 'propose') return { success: false, msg: '지금은 제안을 받는 때가 아니에요.' };
    if (!name) return { success: false, msg: '무엇을 하고 싶은지 적어 주세요.' };
    if (!(cost >= (t ? 0 : 1) && Math.floor(cost) === cost)) return { success: false, msg: '필요한 돈을 ' + (t ? '0' : '1') + ' 이상의 자연수로 적어 주세요.' };
    if (cost > r.limit) return { success: false, msg: '이번 예산은 ' + r.limit.toLocaleString() + ' 머니까지예요. 금액을 줄여 주세요.' };
    if (r.items.some(function (x) { return x.st !== 'no' && x.name.replace(/\s/g, '') === name.replace(/\s/g, ''); })) return { success: false, msg: '똑같은 제안이 이미 있어요. 다른 생각을 적어 주세요.' };
    if (r.items.length >= 100) return { success: false, msg: '제안이 너무 많아요. 선생님께 말씀드려 주세요.' };
    var by = '선생님';
    if (!t) {
      var me = _asmStudents(ss, cc).filter(function (s) { return s.no === sno; })[0];
      if (!me) return { success: false, msg: '학생 정보를 찾을 수 없어요.' };
      if (r.items.filter(function (x) { return x.sno === sno; }).length >= r.per) return { success: false, msg: '한 사람이 ' + r.per + '개까지 제안할 수 있어요.' };
      by = me.no + '번 ' + me.name;
    }
    r.items.push({ id: _asmId('i'), name: name, cost: cost, why: why, sno: sno, by: by, st: t ? 'ok' : 'wait', votes: 0 });
    _budSave(ss, cc, o);
    return { success: true, msg: t ? '후보에 넣었어요.' : '💡 제안을 냈어요! 선생님이 확인하면 투표 후보가 돼요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 학생이 낸 제안 거두기 (선생님이 확인하기 전까지)
function withdrawBudgetItem(classCode, studentNo, itemId) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(studentNo || '')), o = _budLoad(ss, cc), r = _budCur(o), x = _budItem(r, itemId);
    if (!x || !sno || x.sno !== sno) return { success: false, msg: '내가 낸 제안을 찾을 수 없어요. 새로고침해 주세요.' };
    if (r.stage !== 'propose' || x.st !== 'wait') return { success: false, msg: '선생님이 이미 확인한 제안은 거둘 수 없어요.' };
    r.items = r.items.filter(function (y) { return y !== x; });
    _budSave(ss, cc, o);
    return { success: true, msg: '제안을 거두었어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 선생님이 제안 확인하기. act: 'ok' 후보로 | 'no' 빼기 | 'cost' 금액 고치기(value)
function reviewBudgetItem(classCode, itemId, act, value, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '제안은 선생님만 확인할 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _budLoad(ss, cc), r = _budCur(o), x = _budItem(r, itemId);
    if (!x) return { success: false, msg: '제안을 찾을 수 없어요. 새로고침해 주세요.' };
    if (r.stage !== 'propose') return { success: false, msg: '투표를 시작한 뒤에는 후보를 바꿀 수 없어요.' };
    if (act === 'cost') {
      var c = value === '' || value == null ? NaN : Number(value);
      if (!(c >= 0 && Math.floor(c) === c)) return { success: false, msg: '금액을 0 이상의 자연수로 적어 주세요.' };
      if (c > r.limit) return { success: false, msg: '이번 예산은 ' + r.limit.toLocaleString() + ' 머니까지예요.' };
      x.cost = c;
    } else if (act === 'ok' || act === 'no') x.st = act;
    else return { success: false, msg: '알 수 없는 요청이에요.' };
    _budSave(ss, cc, o);
    return { success: true, msg: act === 'ok' ? '"' + x.name + '" 후보로 올렸어요.' : act === 'no' ? '"' + x.name + '" 후보에서 뺐어요.' : '금액을 고쳤어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 다음 단계로. to: 'vote' 투표 시작 | 'result' 개표 | 'runoff' 동점 후보만 다시 투표 | 'cancel' 투표 없던 일로
function setBudgetStage(classCode, to, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '투표 진행은 선생님만 할 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _budLoad(ss, cc), r = _budCur(o), msg;
    if (!r) return { success: false, msg: '진행 중인 투표가 없어요. 새로고침해 주세요.' };
    if (to === 'vote' && r.stage === 'propose') {
      if (_budRun(r).length < 2) return { success: false, msg: '후보가 2개 이상 있어야 투표를 시작할 수 있어요.' };
      r.items.forEach(function (x) { if (x.st === 'wait') x.st = 'no'; });
      r.stage = 'vote'; msg = '🗳️ 투표를 시작했어요!';
    } else if (to === 'result' && r.stage === 'vote') {
      if (!r.voters.length) return { success: false, msg: '아직 투표한 학생이 없어요.' };
      r.stage = 'result'; msg = '🎉 개표했어요! 결과를 확인해 보세요.';
    } else if (to === 'runoff' && r.stage === 'result') {
      var top = _budTop(r); if (top.length < 2) return { success: false, msg: '1등이 동점일 때만 결선 투표를 할 수 있어요.' };
      r.items.forEach(function (x) { if (top.indexOf(x) === -1) x.out = true; x.votes = 0; });
      r.voters = []; r.runoff = (r.runoff || 0) + 1; r.stage = 'vote'; msg = '🔁 동점 후보 ' + top.length + '개로 결선 투표를 시작했어요!';
    } else if (to === 'cancel') { o.rounds.pop(); msg = '투표를 없던 일로 했어요.'; }
    else return { success: false, msg: '지금은 할 수 없어요. 새로고침해 주세요.' };
    _budSave(ss, cc, o);
    return { success: true, msg: msg };
  } catch (e) { return { success: false, msg: e.message }; }
}

function voteBudget(classCode, studentNo, itemId) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(studentNo || '')), o = _budLoad(ss, cc), r = _budCur(o);
    if (!r || r.stage !== 'vote') return { success: false, msg: '지금은 투표하는 때가 아니에요.' };
    if (!_asmStudents(ss, cc).some(function (s) { return s.no === sno; })) return { success: false, msg: '투표는 우리 반 학생만 할 수 있어요.' };
    if (r.voters.indexOf(sno) > -1) return { success: false, already: true, msg: '이미 투표했어요. 한 사람이 한 표만 낼 수 있어요.' };
    var x = _budRun(r).filter(function (y) { return y.id === String(itemId); })[0];
    if (!x) return { success: false, msg: '이 후보에는 투표할 수 없어요. 새로고침해 주세요.' };
    x.votes = (x.votes || 0) + 1;
    r.voters.push(sno); r.voters.sort(function (a, b) { return Number(a) - Number(b); });   // 투표한 순서도 남기지 않음
    _budSave(ss, cc, o);
    return { success: true, msg: '🗳️ 투표했어요! 소중한 한 표 고마워요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 뽑힌 일에 국고 쓰기 (국고 지출로 기록하고 투표를 마침)
function spendBudget(classCode, itemId, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '국고는 선생님만 쓸 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _budLoad(ss, cc), r = _budCur(o), today = getTodayStr();
    if (!r || r.stage !== 'result') return { success: false, msg: '개표한 투표가 없어요. 새로고침해 주세요.' };
    var x = _budTop(r).filter(function (y) { return y.id === String(itemId); })[0];
    if (!x) return { success: false, msg: '가장 많은 표를 받은 후보만 고를 수 있어요.' };
    var bal = getTreasuryStatus(cc).balance || 0;
    if (x.cost > bal) return { success: false, msg: '국고에 돈이 모자라요. (필요한 돈 ' + x.cost.toLocaleString() + ' 머니 · 국고 ' + bal.toLocaleString() + ' 머니)' };
    if (x.cost > 0) getOrCreateTreasurySheet(ss).appendRow([cc, today, '[예산 투표] ' + x.name, '지출', x.cost, '승인', '교사', today]);
    r.stage = 'done'; r.win = x.id; r.doneAt = today;
    _budSave(ss, cc, o);
    return { success: true, msg: '🏛️ "' + x.name + '" 확정!\n' + (x.cost > 0 ? '국고에서 ' + x.cost.toLocaleString() + ' 머니 사용 · 남은 국고 ' + (bal - x.cost).toLocaleString() + ' 머니' : '국고를 쓰지 않고 모아 둬요.') };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 지난 투표 기록 지우기 (국고 지출 기록은 그대로)
function deleteBudgetRound(classCode, roundId, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '기록은 선생님만 지울 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _budLoad(ss, cc), n = o.rounds.length;
    o.rounds = o.rounds.filter(function (r) { return !(r.stage === 'done' && r.id === String(roundId)); });
    if (o.rounds.length === n) return { success: false, msg: '기록을 찾을 수 없어요. 새로고침해 주세요.' };
    _budSave(ss, cc, o);
    return { success: true, msg: '투표 기록을 지웠어요. (국고에서 쓴 돈은 그대로예요)' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [백업] 학급 자료 백업·되돌리기 (#78)
//  exportClassBackup: 이 학급의 모든 시트를 JSON으로 돌려줌 (화면이 파일로 저장)
//  importClassBackup: 그 파일 내용으로 이 학급 시트를 통째로 바꿈 (공용 시트 Teachers·Classes·SiteSettings는 건드리지 않음)
//  새 학급 시트를 만들면 BACKUP_SHEETS에도 꼭 추가할 것
// ==========================================
var BACKUP_SHEETS = ['Students', 'Transactions', 'Deposits', 'BankSettings', 'DepositCredit', 'Treasury', 'TreasuryMenu', 'TaxUsage',
  'RealEstate', 'RentDebts', 'SeatMap', 'StockMarket', 'StockHoldings', 'SalaryTable', 'StudentOrder', 'CurrencySettings',
  'CreditPending', 'CreditGradeSettings', 'CreditCoupons', 'CreditCouponSettings', 'Homework', 'HomeworkStatus', 'HomeworkCreditSettings',
  'WholesaleItems', 'WholesaleSales', 'WholesaleStock', 'WholesaleCorpTax', 'FineLaw', 'FineRequests', 'Avatars', 'AvatarPrices',
  'SnackMenu', 'SnackRequests', 'Newsroom', 'DonationSettings', 'MonthSettle', 'Lottery', 'Assessments', 'BudgetVotes', 'PayrollItems'];

function exportClassBackup(classCode, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '선생님만 백업할 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sheets = {}, rows = 0, name = '';
    BACKUP_SHEETS.forEach(function (n) {
      var sh = ss.getSheetByName(n); if (!sh) return;
      var v = sh.getDataRange().getValues();
      sheets[n] = v.map(function (r) { return r.map(function (c) { return c instanceof Date ? { $d: c.getTime() } : c; }); });
      rows += Math.max(0, v.length - 1);
    });
    var cl = ss.getSheetByName('Classes');
    if (cl) cl.getDataRange().getValues().forEach(function (r) { if (cleanText(String(r[1])) === cc) name = String(r[0] || ''); });
    return { success: true, rows: rows, backup: { app: 'smtm-backup', v: 1, classCode: cc, className: name, at: Date.now(), sheets: sheets } };
  } catch (e) { return { success: false, msg: e.message }; }
}

function importClassBackup(classCode, backupJson, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '선생님만 되돌릴 수 있어요.' };
    var b = typeof backupJson === 'string' ? JSON.parse(backupJson) : backupJson, cc = cleanText(classCode);
    if (!b || b.app !== 'smtm-backup' || !b.sheets || !b.sheets.Students) return { success: false, msg: '쇼미더머니 나라 백업 파일이 아니에요.' };
    if (cleanText(String(b.classCode)) !== cc) return { success: false, msg: '다른 학급(' + b.classCode + ')의 백업 파일이에요. 그 학급에서 되돌려 주세요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), rows = 0;
    BACKUP_SHEETS.forEach(function (n) {
      var src = b.sheets[n], sh = ss.getSheetByName(n);
      if (!src) {   // 백업할 때 없던 시트 → 제목 줄만 남기고 비움
        if (sh && sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
        return;
      }
      if (!sh) sh = ss.insertSheet(n);
      sh.clearContents();
      if (!src.length) return;
      var w = 1; src.forEach(function (r) { w = Math.max(w, r.length); });
      sh.getRange(1, 1, src.length, w).setValues(src.map(function (r) {
        var o = r.map(function (c) { return c && typeof c === 'object' && '$d' in c ? new Date(c.$d) : c; });
        while (o.length < w) o.push('');
        return o;
      }));
      rows += src.length - 1;
    });
    try { CacheService.getScriptCache().removeAll(['students_' + cc, 'homework_' + cc, 'hwreport_' + cc]); } catch (ce) {}
    return { success: true, msg: '백업한 때로 되돌렸어요. (' + rows.toLocaleString() + '줄)' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [학생 삭제] 그 번호에 남은 재산·기록 정리 (#78)
//  정리하지 않으면 같은 번호로 새 학생을 만들 때 예전 재산·기록을 그대로 이어받음
//  돈(카드 + 은행 + 주식 값)은 toTreasury면 국고 수입으로, 아니면 없어짐
//  부동산: 주인이면 매물로(세입자 보증금은 남은 돈에서 돌려줌), 세입자면 계약만 끝냄(주인이 맡은 보증금은 주인 카드에서 남은 돈으로)
// ==========================================
function _rowsDel(ss, name, ccCol, test) {
  var sh = ss.getSheetByName(name); if (!sh) return 0;
  var d = sh.getDataRange().getValues(), n = 0;
  for (var i = d.length - 1; i >= 1; i--) if (test(d[i], ccCol)) { sh.deleteRow(i + 1); n++; }
  return n;
}
function _studentLeave(ss, cc, sno, apply, toTreasury) {
  var stuSheet = getOrCreateStudentsSheet(ss), sd = stuSheet.getDataRange().getValues(), si = _stuRowOf(sd, cc, sno);
  if (si === -1) return null;
  var r = { sno: sno, name: String(sd[si][2] || ''), card: Number(sd[si][4]) || 0, bank: Number(sd[si][5]) || 0, stock: 0, re: 0, lot: 0, tx: 0 };
  var mine = function (col) { return function (row, ccCol) { return cleanText(String(row[ccCol || 0])) === cc && cleanText(String(row[col])) === sno; }; };
  // 주식 값
  var hs = ss.getSheetByName('StockHoldings'), st = null;
  if (hs) {
    var price = {};
    try { st = _stockLoad(cc); (st.stocks || []).forEach(function (s) { price[s.id] = Number(s.price) || 0; }); } catch (se) {}
    hs.getDataRange().getValues().forEach(function (row, i) { if (i && mine(1)(row)) r.stock += (Number(row[3]) || 0) * (price[String(row[2])] || 0); });
  }
  // 부동산
  var reSh = ss.getSheetByName('RealEstate'), reData = reSh ? reSh.getDataRange().getValues() : [], back = 0, gotDep = 0;
  for (var j = 1; j < reData.length; j++) {
    if (cleanText(reData[j][0]) !== cc) continue;
    var own = cleanText(String(reData[j][4])) === sno, ten = cleanText(String(reData[j][8])) === sno;
    if (!own && !ten) continue;
    r.re++;
    var dep = Number(reData[j][10]) || 0;
    if (own && reData[j][8] !== '' && dep > 0) back += dep;   // 세입자에게 돌려줄 보증금
    if (ten && !own && dep > 0 && reData[j][4] !== '') gotDep += dep;
  }
  r.tx = 0;
  var tSh = ss.getSheetByName('Transactions');
  if (tSh) tSh.getDataRange().getValues().forEach(function (row, i) { if (i && cleanText(String(row[1])) === cc && cleanText(String(row[2])) === sno) r.tx++; });
  var lo = ss.getSheetByName('Lottery') ? _lotLoad(ss, cc) : null;
  if (lo) r.lot = lo.lotto.tickets.concat(lo.pension.tickets, lo.ann).filter(function (t) { return cleanText(String(t.sno)) === sno; }).length;
  r.total = Math.max(0, r.card + r.bank + r.stock + gotDep - back);
  if (!apply) return r;

  var today = getTodayStr(), tr = getOrCreateTransSheet(ss), estate = r.card + r.bank + r.stock;
  // 부동산 정리
  for (var k = 1; k < reData.length; k++) {
    if (cleanText(reData[k][0]) !== cc) continue;
    var o2 = cleanText(String(reData[k][4])) === sno, t2 = cleanText(String(reData[k][8])) === sno, d2 = Number(reData[k][10]) || 0;
    if (o2) {
      var tn = cleanText(String(reData[k][8]));
      if (tn && tn !== sno && d2 > 0) {   // 세입자 보증금 돌려주기
        var give = Math.min(d2, Math.max(0, estate)), ti = _stuRowOf(stuSheet.getDataRange().getValues(), cc, tn);
        if (ti !== -1 && give > 0) {
          var tc = (Number(stuSheet.getRange(ti + 1, 5).getValue()) || 0) + give;
          stuSheet.getRange(ti + 1, 5).setValue(tc); estate -= give;
          tr.appendRow([today, cc, tn, '[부동산] ' + reData[k][2] + ' 주인(' + sno + '번)이 떠나 보증금 반환', give, '', tc, '부동산']);
        }
      }
      reSh.getRange(k + 1, 5).setValue('');
      reSh.getRange(k + 1, 8).setValue('매물');
      reSh.getRange(k + 1, 9, 1, 8).setValues([['', '', '', '', '', '', '', '']]);
    } else if (t2) {
      var on = cleanText(String(reData[k][4]));
      if (on && d2 > 0) {   // 주인이 맡아 둔 보증금 → 떠나는 학생의 재산으로
        var oi = _stuRowOf(stuSheet.getDataRange().getValues(), cc, on);
        if (oi !== -1) {
          var oc = Number(stuSheet.getRange(oi + 1, 5).getValue()) || 0, take = Math.min(d2, Math.max(0, oc));
          if (take > 0) {
            stuSheet.getRange(oi + 1, 5).setValue(oc - take); estate += take;
            tr.appendRow([today, cc, on, '[부동산] ' + reData[k][2] + ' 세입자(' + sno + '번)가 떠나 보증금 반환', '', take, oc - take, '부동산']);
          }
        }
      }
      reSh.getRange(k + 1, 8).setValue(on ? '소유' : '매물');
      reSh.getRange(k + 1, 9, 1, 8).setValues([['', '', '', '', '', '', '', '']]);
    }
  }
  r.total = Math.max(0, estate);
  // 그 학생의 기록 지우기
  _rowsDel(ss, 'Transactions', 1, mine(2));
  ['Deposits', 'StockHoldings', 'CreditPending', 'CreditCoupons', 'Avatars'].forEach(function (n) { _rowsDel(ss, n, 0, mine(1)); });
  ['HomeworkStatus', 'SnackRequests', 'FineRequests'].forEach(function (n) { _rowsDel(ss, n, 0, mine(2)); });
  _rowsDel(ss, 'RentDebts', 0, function (row) { return cleanText(String(row[0])) === cc && (cleanText(String(row[2])) === sno || cleanText(String(row[3])) === sno); });
  if (lo) {
    var keep = function (t) { return cleanText(String(t.sno)) !== sno; };
    lo.lotto.tickets = lo.lotto.tickets.filter(keep); lo.pension.tickets = lo.pension.tickets.filter(keep); lo.ann = lo.ann.filter(keep);
    _lotSave(ss, cc, lo);
  }
  if (ss.getSheetByName('Assessments')) {
    var ao = _asmLoad(ss, cc);
    ao.tests.forEach(function (t) { if (t.scores) delete t.scores[sno]; });
    ao.awards = ao.awards.filter(function (a) { return a.sno !== sno; }); delete ao.paid[sno]; _asmSave(ss, cc, ao);
  }
  if (ss.getSheetByName('BudgetVotes')) {   // 예산 투표: 확인 전 제안은 빼고, 나머지는 번호만 떼어 냄 (비밀투표라 이미 낸 표는 뺄 수 없음)
    var bo = _budLoad(ss, cc);
    bo.rounds.forEach(function (r) {
      r.items = r.items.filter(function (x) { return !(x.sno === sno && x.st === 'wait'); });
      r.items.forEach(function (x) { if (x.sno === sno) x.sno = ''; });
    });
    _budSave(ss, cc, bo);
  }
  if (st && st.tips && st.tips.length) { st.tips = st.tips.filter(function (t) { return cleanText(String(t.sno)) !== sno; }); _stockSave(cc, st); }
  if (ss.getSheetByName('SeatMap')) {
    try {
      var m = _seatLoad(cc);
      Object.keys(m.assign).forEach(function (q) { if (_sNo(m.assign[q]) === sno) delete m.assign[q]; });
      m.desks.forEach(function (x) { if (_sNo(x.assignNo) === sno) x.assignNo = ''; });
      if (m.unseated) m.unseated = m.unseated.filter(function (x) { return _sNo(x) !== sno; });
      _seatSave(cc, m);
    } catch (sme) {}
  }
  if (toTreasury === true && r.total > 0)
    getOrCreateTreasurySheet(ss).appendRow([cc, today, '[학생 삭제] ' + sno + '번 ' + r.name + ' 남은 재산', '수입', r.total, '승인', '교사', today]);
  return r;
}

// 지우기 전에 보여 줄 남은 재산 (화면의 확인 창용)
function previewStudentLeave(classCode, studentNos) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), list = [], total = 0;
    (studentNos || []).forEach(function (n) {
      var r = _studentLeave(ss, cc, cleanText(String(n)), false);
      if (r) { list.push(r); total += r.total; }
    });
    return { success: true, list: list, total: total };
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [기록 삭제] 다른 곳과 연결된 거래 기록 (#78)
//  예금·주식·부동산 같은 기록은 용돈기입장에서 지우면 돈만 돌아오고 예금·주식은 그대로 남음 → 지우거나 금액을 못 바꾸게 막음
//  세금·기부 기록은 국고와 연결 → 지우면 국고에서 그만큼 지출로 돌려줌
// ==========================================
var TX_LINKED = { '예금가입': '🏦 은행', '예금만기': '🏦 은행', '예금중도해지': '🏦 은행', '예금삭제': '🏦 은행', '은행정리': '🏦 은행',
  '주식매수': '📈 증권회사', '주식매도': '📈 증권회사', '증권정보': '📈 증권회사', '도매구매': '📦 도매상', '도매판매': '📦 도매상', '도매취소': '📦 도매상',
  '부동산': '🏠 부동산', '복권': '🎫 복권', '아바타': '👕 아바타 꾸미기', '벌금': '🚓 경찰서' };
function _txLinkedMsg(row) {
  var w = TX_LINKED[cleanText(String(row[7] || ''))];
  return w ? '이 기록은 ' + w + ' 기록과 이어져 있어서 여기서 지우거나 금액을 바꿀 수 없어요.\n여기서 바꾸면 돈만 바뀌고 ' + w + ' 기록은 그대로 남아요.\n' + w + ' 화면에서 취소해 주세요.\n(돈만 고쳐야 하면 국민 관리에서 잔액을 직접 고쳐 주세요.)' : '';
}
// 세금·기부 기록을 지울 때 국고에서 그만큼 빼기. 국고에 들어간 적 없는 옛 세금 기록이면 빼지 않음
function _txTreasuryBack(ss, cc, row) {
  var type = cleanText(String(row[7] || '')), amt = (Number(row[5]) || 0) - (Number(row[4]) || 0);
  if (amt <= 0 || (type !== '세금' && type !== '기부')) return 0;
  var day = _msYmd(row[0]), tr = getOrCreateTreasurySheet(ss);
  if (type === '세금') {
    var found = tr.getDataRange().getValues().some(function (t, i) {
      return i && cleanText(String(t[0])) === cc && _msYmd(t[1]) === day && String(t[3]) === '수입' && /^\[세금\]/.test(String(t[2])) && String(t[2]).indexOf('스마트 월급') === -1;
    });
    if (!found) return 0;
  }
  var today = getTodayStr();
  tr.appendRow([cc, today, '[' + (type === '세금' ? '세금 환급' : '기부 취소') + '] ' + row[2] + '번 · ' + String(row[3] || '').slice(0, 30), '지출', amt, '승인', '교사', today]);
  return amt;
}

function resetClassEconomy(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode);

    // 1. 학생 잔액/신용점수 초기화 (이름·직업·접속코드는 유지)
    var stuSheet = getOrCreateStudentsSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var stuCount = 0;
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0]) === cc) {
        stuSheet.getRange(i+1, 5, 1, 3).setValues([[0, 0, 0]]); // 카드,은행,신용
        stuCount++;
      }
    }

    // 2. 거래 로그 초기화 (기존 resetActivityLog 재사용 — Transactions는 학급코드가 2번째 열)
    resetActivityLog(cc);

    // 3. 각종 학급 데이터 시트 초기화 (해당 학급分만, 다른 학급은 보존)
    var depCount   = _clearSheetForClass('Deposits', cc);
    var credCount  = _clearSheetForClass('CreditPending', cc);
    var treCount   = _clearSheetForClass('Treasury', cc);
    var wsItemCnt  = _clearSheetForClass('WholesaleItems', cc);
    var wsSaleCnt  = _clearSheetForClass('WholesaleSales', cc);
    var wsStockCnt = _clearSheetForClass('WholesaleStock', cc);
    var wsTaxCnt   = _clearSheetForClass('WholesaleCorpTax', cc);
    var hwCnt      = _clearSheetForClass('Homework', cc);
    var hwStCnt    = _clearSheetForClass('HomeworkStatus', cc);
    _clearSheetForClass('Newsroom', cc);   // 뉴스룸 속보도 해제
    _clearSheetForClass('RentDebts', cc);  // 연체 월세
    ['StockHoldings', 'SnackRequests', 'FineRequests', 'CreditCoupons', 'BudgetVotes'].forEach(function (n) { _clearSheetForClass(n, cc); });   // 가진 주식 · 간식 신청 · 벌금 청구 · 구제 쿠폰
    if (ss.getSheetByName('Lottery')) { var lo = _lotLoad(ss, cc); _lotSave(ss, cc, { cfg: lo.cfg }); }
    if (ss.getSheetByName('Assessments')) { var ao = _asmLoad(ss, cc); _asmSave(ss, cc, { cfg: ao.cfg, tests: [], awards: [], paid: {} }); }   // 평가·레벨 (과목·레벨 설정은 유지)          // 산 복권 · 받던 연금 (금액 설정은 유지)
    if (ss.getSheetByName('MonthSettle')) { var mo = _msLoad(ss, cc); mo.done = {}; _msSave(ss, cc, mo); }       // 정산 기록 (기준은 유지)
    if (ss.getSheetByName('StockMarket')) { var so = _stockLoad(cc); so.tips = []; _stockSave(cc, so); }         // 산 주식 정보
    try { var smR = _seatLoad(cc); smR.assign = {}; smR.unseated = []; smR.lastSettle = null; _seatSave(cc, smR); } catch (se) {}   // 랜덤 자리 결과

    // 4. 부동산은 매물 정보(이름/가격 등)는 유지, 소유권만 초기화
    var reSheet = ss.getSheetByName('RealEstate');
    var reCount = 0;
    if (reSheet) {
      var reData = reSheet.getDataRange().getValues();
      for (var j = 1; j < reData.length; j++) {
        if (cleanText(reData[j][0]) === cc) {
          reSheet.getRange(j+1, 5).setValue('');      // 소유자학생번호
          reSheet.getRange(j+1, 8).setValue('매물');  // 상태
          reSheet.getRange(j+1, 9, 1, 8).setValues([['', '', '', '', '', '', '', '']]);  // 세입자·방식·보증금·정산 주·연체 횟수·공공임대·보류액·지급 주
          reCount++;
        }
      }
    }

    try {
      CacheService.getScriptCache().removeAll(['students_'+cc, 'homework_'+cc, 'hwreport_'+cc]);
    } catch(ce){}

    SpreadsheetApp.flush();
    return {
      success: true,
      msg: '학급이 초기화되었습니다! (학생 '+stuCount+'명 잔액·신용 0으로, 예금 '+depCount+'건·국고 '+treCount+'건·신용대기 '+credCount+'건·도매 '+(wsItemCnt+wsSaleCnt+wsStockCnt+wsTaxCnt)+'건·과제 '+(hwCnt+hwStCnt)+'건 삭제, 부동산 '+reCount+'건 매물 전환)'
    };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 도매 판매 기록 삭제 (잔액 복원) ──
function deleteWholesaleSale(classCode, studentNo, saleIndex, chk) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    try { CacheService.getScriptCache().removeAll(['students_'+cleanText(classCode)]); } catch(ce){}

    var ss        = SpreadsheetApp.getActiveSpreadsheet();
    var saleSheet = getOrCreateWholesaleSalesSheet(ss);
    var stuSheet  = getOrCreateStudentsSheet(ss);
    var itemSheet = getOrCreateWholesaleItemsSheet(ss);
    var tSheet    = getOrCreateTransSheet(ss);
    var saleData  = saleSheet.getDataRange().getValues();
    var stuData   = stuSheet.getDataRange().getValues();
    var itemData  = itemSheet.getDataRange().getValues();
    var cc        = cleanText(classCode);
    var sno       = cleanText(String(studentNo || ''));
    var sellerKey = sno ? sno : '교사';
    var today     = getTodayStr();

    // ★ 해당 판매자의 기록 중 saleIndex 번째 (역순) 찾기
    var matchRows = [];
    for (var i = 1; i < saleData.length; i++) {
      if (cleanText(saleData[i][0]) === cc &&
          cleanText(String(saleData[i][1] || '')) === sellerKey) {
        matchRows.push(i);
      }
    }
    // list.reverse() 했으므로 화면상 idx = matchRows 역순
    matchRows.reverse();
    var idx = parseInt(saleIndex);
    if (idx < 0 || idx >= matchRows.length)
      return { success: false, msg: '삭제할 기록을 찾을 수 없습니다.' };

    var sheetRowIdx = matchRows[idx]; // 0-based data array
    var row         = saleData[sheetRowIdx];
    if (_rowMoved(row, chk)) return { success: false, msg: ROW_MOVED_MSG };
    var buyerSno    = cleanText(String(row[2] || ''));
    var itemName    = String(row[4] || '');
    var unitPrice   = Number(row[5]) || 0;
    var quantity    = Number(row[6]) || 0;
    var total       = Number(row[7]) || 0;

    // 판매자(학생)가 판 돈을 이미 써 버렸으면 취소하면 마이너스가 됨 → 막음 (#78)
    if (sno) {
      var si0 = _stuRowOf(stuData, cc, sno), sc0 = si0 === -1 ? 0 : Number(stuData[si0][4]) || 0;
      if (si0 !== -1 && sc0 < total)
        return { success: false, msg: '판매자(' + sno + '번)의 카드에 ' + sc0.toLocaleString() + ' 머니밖에 없어서 판매 금액 ' + total.toLocaleString() + ' 머니를 돌려받을 수 없어요.\n판매자가 돈을 더 모은 뒤 취소하거나, 선생님이 국민 관리에서 잔액을 직접 고쳐 주세요.' };
    }

    // ── 구매자 잔액 복원 (환불) ──
    for (var b = 1; b < stuData.length; b++) {
      if (cleanText(stuData[b][0]) === cc &&
          cleanText(String(stuData[b][1])) === buyerSno) {
        var newBuyerCard = (Number(stuData[b][4]) || 0) + total;
        stuSheet.getRange(b + 1, 5).setValue(newBuyerCard);
        tSheet.appendRow([today, cc, buyerSno,
          '[도매상 취소] ' + itemName + ' ' + quantity + '개 구매 취소 (환불)',
          total, '', newBuyerCard, '도매취소']);
        break;
      }
    }

    // ── 판매자가 학생이면 잔액 회수 ──
    if (sno) {
      for (var s = 1; s < stuData.length; s++) {
        if (cleanText(stuData[s][0]) === cc &&
            cleanText(String(stuData[s][1])) === sno) {
          var newSellerCard = (Number(stuData[s][4]) || 0) - total;
          stuSheet.getRange(s + 1, 5).setValue(newSellerCard);
          tSheet.appendRow([today, cc, sno,
            '[도매상 취소] ' + itemName + ' ' + quantity + '개 판매 취소 (회수)',
            '', total, newSellerCard, '도매취소']);
          break;
        }
      }
    }

    // ── 재고 복원 ──
    for (var k = 1; k < itemData.length; k++) {
      if (cleanText(itemData[k][0]) === cc &&
          cleanText(String(itemData[k][2])) === cleanText(itemName)) {
        var curStock = Number(itemData[k][4]) || 0;
        var curSold  = Number(itemData[k][5]) || 0;
        itemSheet.getRange(k + 1, 5).setValue(curStock + quantity);
        itemSheet.getRange(k + 1, 6).setValue(Math.max(0, curSold - quantity));
        break;
      }
    }

    // ★ 매점 법인세 누적액도 취소분만큼 차감
    _subWholesaleCorpTaxAccrual(cc, sellerKey, Math.floor(total * 0.1));

    // ── 🎟️ 쿠폰 판매를 지우면 쿠폰 효과도 끝냄 ──
    var cpRevoked = itemName === COUPON_ITEM && _couponRevoke(ss, cc, buyerSno);

    // ── 판매 기록 삭제 ──
    saleSheet.deleteRow(sheetRowIdx + 1);
    SpreadsheetApp.flush();
    return { success: true, msg: total.toLocaleString() + ' 머니가 구매자에게 환불되었습니다.' + (cpRevoked ? '\n🎟️ 신용 구제 쿠폰 효과도 끝났어요.' : '') };

  } catch(e) {
    if (e.message.match(/lock/i))
      return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally {
    lock.releaseLock();
  }
}

// ── 도매 판매 메모 수정 ──
function editWholesaleSaleMemo(classCode, studentNo, saleIndex, newMemo, chk) {
  try {
    var ss       = SpreadsheetApp.getActiveSpreadsheet();
    var saleSheet= getOrCreateWholesaleSalesSheet(ss);
    var saleData = saleSheet.getDataRange().getValues();
    var cc       = cleanText(classCode);
    var sno      = cleanText(String(studentNo || ''));
    var sellerKey= sno ? sno : '교사';

    var matchRows = [];
    for (var i = 1; i < saleData.length; i++) {
      if (cleanText(saleData[i][0]) === cc &&
          cleanText(String(saleData[i][1] || '')) === sellerKey) {
        matchRows.push(i);
      }
    }
    matchRows.reverse();
    var idx = parseInt(saleIndex);
    if (idx < 0 || idx >= matchRows.length)
      return { success: false, msg: '기록을 찾을 수 없습니다.' };

    // WholesaleSales 시트에 메모 열이 없으므로 상품명 옆(col 11)에 저장
    var sheetRowIdx = matchRows[idx];
    if (_rowMoved(saleData[sheetRowIdx], chk)) return { success: false, msg: ROW_MOVED_MSG };
    saleSheet.getRange(sheetRowIdx + 1, 11).setValue(String(newMemo || ''));
    SpreadsheetApp.flush();
    return { success: true, msg: '메모가 수정되었습니다.', chk: _rowChk(saleSheet.getDataRange().getValues()[sheetRowIdx]) };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [벌칙 법전] 위반 사유와 벌금 (선생님이 경찰서 → 벌칙 법전 조회에서 적음)
// FineLaw: [0]학급코드 [1]법전(JSON 배열: {name, price, desc})
// 경찰서 벌금 부과의 "위반 사유" 버튼으로 그대로 나옵니다.
// ==========================================
function getFineLaw(classCode) {
  try {
    var cc = cleanText(classCode);
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('FineLaw');
    if (sheet) {
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (cleanText(data[i][0]) === cc) {
          var list = [];
          try { list = JSON.parse(String(data[i][1] || '[]')); } catch (pe) { list = []; }
          return { success: true, list: Array.isArray(list) ? list : [] };
        }
      }
    }
    return { success: true, list: [] };
  } catch(e) { return { success: false, msg: e.message }; }
}

function setFineLaw(classCode, lawJson) {
  try {
    var cc = cleanText(classCode);
    if (!cc) return { success: false, msg: "학급 코드가 없습니다. 다시 로그인해 주세요." };
    var raw = typeof lawJson === 'string' ? JSON.parse(lawJson || '[]') : (lawJson || []);
    if (!Array.isArray(raw)) return { success: false, msg: "법전 형식이 올바르지 않습니다." };
    var list = [];
    raw.forEach(function (m) {
      var name = String((m && m.name) || '').trim().slice(0, 40);
      if (!name) return;
      var price = parseInt(m.price);
      list.push({ name: name, price: isNaN(price) || price < 0 ? 0 : price, desc: String(m.desc || '').trim().slice(0, 100) });
    });
    if (list.length > 50) return { success: false, msg: "벌칙 법전은 50개까지 적을 수 있습니다." };
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('FineLaw');
    if (!sheet) { sheet = ss.insertSheet('FineLaw'); sheet.appendRow(['학급코드','법전']); }
    var data = sheet.getDataRange().getValues();
    var json = JSON.stringify(list);
    var msg = "벌칙 법전 " + list.length + "개 조항을 저장했습니다!";
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        sheet.getRange(i + 1, 2).setValue(json);
        return { success: true, list: list, msg: msg };
      }
    }
    sheet.appendRow([cc, json]);
    return { success: true, list: list, msg: msg };
  } catch(e) { return { success: false, msg: "오류: " + e.message }; }
}

// ── 학급 전체 벌금 내역 조회 (경찰서장용) ──
function getAllFines(classCode) {
  try {
    var ss      = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet  = getOrCreateTransSheet(ss);
    var stuSheet= getOrCreateStudentsSheet(ss);
    var tData   = tSheet.getDataRange().getValues();
    var stuData = stuSheet.getDataRange().getValues();
    var cc      = cleanText(classCode);

    var nameMap = {};
    for (var k = 1; k < stuData.length; k++) {
      if (cleanText(stuData[k][0]) === cc)
        nameMap[String(stuData[k][1])] = stuData[k][2] || '';
    }

    var list = [];
    for (var i = 1; i < tData.length; i++) {
      if (cleanText(tData[i][1]) !== cc) continue;
      // ★ 벌금 타입 체크 — 부분 매칭으로 변경
      var txType = String(tData[i][7] || '');
      if (txType !== '벌금') continue;
      var dateVal = tData[i][0];
      var dateStr = dateVal instanceof Date
        ? Utilities.formatDate(dateVal, Session.getScriptTimeZone(), 'yyyy-MM-dd')
        : String(dateVal || '');
      var sno = tData[i][2] == null ? '' : String(tData[i][2]);   // 0번(선생님)도 빈칸이 되지 않게
      var memo = String(tData[i][3] || '');
      // [벌금] 접두사 제거해서 사유만 표시
      var reason = memo.replace(/^\[벌금\]\s*/,'');
      list.push({
        chk:     _rowChk(tData[i]),
        rowNo:   i,           // ★ 시트 행 번호 (삭제/수정에 사용)
        date:    dateStr,
        sno:     sno,
        name:    nameMap[sno] || '',
        memo:    memo,
        reason:  reason,
        expense: Number(tData[i][5]) || 0,
        balance: Number(tData[i][6]) || 0
      });
    }
    list.reverse();
    return { success: true, list: list.slice(0, 50) };
  } catch(e) { return { success: false, msg: e.message }; }
}

// ── 벌금 기록 삭제 (잔액 + 신용점수 복원) ──
function deleteFineRecord(classCode, rowNo, chk) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    try { CacheService.getScriptCache().removeAll(['students_'+cleanText(classCode)]); } catch(ce){}

    var ss      = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet  = getOrCreateTransSheet(ss);
    var stuSheet= getOrCreateStudentsSheet(ss);
    var tData   = tSheet.getDataRange().getValues();
    var stuData = stuSheet.getDataRange().getValues();
    var cc      = cleanText(classCode);
    var rn      = parseInt(rowNo);

    if (rn < 1 || rn >= tData.length)
      return { success: false, msg: '기록을 찾을 수 없습니다.' };
    if (cleanText(tData[rn][1]) !== cc)
      return { success: false, msg: '접근 권한이 없습니다.' };
    if (String(tData[rn][7]) !== '벌금') return { success: false, msg: ROW_MOVED_MSG };
    if (_rowMoved(tData[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };

    var sno     = cleanText(String(tData[rn][2] || ''));
    var expense = Number(tData[rn][5]) || 0;

    // 카드 잔액 복원
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0]) === cc &&
          cleanText(String(stuData[i][1])) === sno) {
        var curCard = Number(stuData[i][4]) || 0;
        stuSheet.getRange(i+1, 5).setValue(curCard + expense);
        break;
      }
    }

    // ★ 신용점수 복원: 아직 승인 전(대기/반려/보고) 대기 큐가 있으면 그 안에서 +5로 상쇄,
    //    없으면(이미 승인되어 실제 점수에 반영된 예전 기록) 실제 점수를 +5 복원
    var restoredInQueue = _adjustPendingIfExists(cc, sno, 5);
    if (!restoredInQueue) {
      for (var j = 1; j < stuData.length; j++) {
        if (cleanText(stuData[j][0]) === cc && cleanText(String(stuData[j][1])) === sno) {
          var curCredit = Number(stuData[j][6]) || 0;
          stuSheet.getRange(j+1, 7).setValue(Math.min(100, curCredit + 5));
          break;
        }
      }
    }

    tSheet.deleteRow(rn + 1);
    SpreadsheetApp.flush();
    return { success: true, msg: expense.toLocaleString() + ' 머니 환불 + 신용점수 +5점 복원 완료' };

  } catch(e) {
    if (e.message.match(/lock/i))
      return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

// ── 벌금 사유 수정 ──
function editFineReason(classCode, rowNo, newReason, chk) {
  try {
    var ss     = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet = getOrCreateTransSheet(ss);
    var tData  = tSheet.getDataRange().getValues();
    var cc     = cleanText(classCode);
    var rn     = parseInt(rowNo);

    if (rn < 1 || rn >= tData.length)
      return { success: false, msg: '기록을 찾을 수 없습니다.' };
    if (cleanText(tData[rn][1]) !== cc)
      return { success: false, msg: '접근 권한이 없습니다.' };
    if (String(tData[rn][7]) !== '벌금') return { success: false, msg: ROW_MOVED_MSG };
    if (_rowMoved(tData[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };

    tSheet.getRange(rn+1, 4).setValue('[벌금] ' + String(newReason || ''));
    SpreadsheetApp.flush();
    return { success: true, msg: '사유가 수정되었습니다.', chk: _rowChk(tSheet.getDataRange().getValues()[rn]) };
  } catch(e) { return { success: false, msg: e.message }; }
}

function chargeTax(classCode, studentNo, reason, amount) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var amt = parseInt(amount);
    if (isNaN(amt)||amt<=0) return { success: false, msg: '금액을 입력해 주세요.' };
    var stuRowIdx=-1, cardBalance=0;
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0])===cc && cleanText(String(stuData[i][1]))===sno) {
        stuRowIdx=i+1; cardBalance=Number(stuData[i][4])||0; break;
      }
    }
    if (stuRowIdx===-1) return { success: false, msg: '학생을 찾을 수 없습니다.' };
    if (cardBalance < amt) return { success: false, msg: '잔액 부족 (보유: '+cardBalance+' 머니)' };
    var newCard = cardBalance - amt;
    stuSheet.getRange(stuRowIdx,5).setValue(newCard);
    tSheet.appendRow([getTodayStr(), cc, sno, '[세금] '+(reason||'세금'), '', amt, newCard, '세금']);
    getOrCreateTreasurySheet(ss).appendRow([cc, getTodayStr(), '[세금] '+(reason||'세금')+' ('+sno+'번)', '수입', amt, '승인', '', getTodayStr()]);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return { success: true, msg: '세금 부과 완료! ('+Number(amt).toLocaleString()+' 머니 → 국고)', newCard: newCard };
  } catch(e) { return { success: false, msg: e.message }; }
}

function chargeTaxBulk(classCode, rate, reason) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss);
    var tSheet   = getOrCreateTransSheet(ss);
    var stuData  = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode);
    var r = parseFloat(rate);
    if (isNaN(r)||r<=0) return { success: false, msg: '세율을 입력해 주세요.' };
    if (r > 100) return { success: false, msg: '세율은 100% 이하로 적어 주세요.' };
    var count=0, total=0, today=getTodayStr(), rows=[];
    for (var i = 1; i < stuData.length; i++) {
      if (cleanText(stuData[i][0])!==cc) continue;
      var card = Number(stuData[i][4])||0;
      var tax  = Math.floor(card * r / 100);
      if (tax <= 0) continue;
      var newCard = card - tax;
      stuSheet.getRange(i+1,5).setValue(newCard);
      rows.push([today, cc, String(stuData[i][1]), '[세금] '+(reason||'일괄세금')+' ('+r+'%)', '', tax, newCard, '세금']);
      count++; total += tax;
    }
    if (rows.length > 0) tSheet.getRange(tSheet.getLastRow()+1,1,rows.length,8).setValues(rows);
    if (total > 0) getOrCreateTreasurySheet(ss).appendRow([cc, today, '[세금] '+(reason||'일괄세금')+' '+r+'% ('+count+'명)', '수입', total, '승인', '', today]);
    try { CacheService.getScriptCache().removeAll(['students_'+cc]); } catch(ce){}
    SpreadsheetApp.flush();
    return { success: true, msg: count+'명 세율 '+r+'% 세금 징수 완료! ('+total.toLocaleString()+' 머니 → 국고)' };
  } catch(e) { return { success: false, msg: e.message }; }
}
// ==========================================
// [사이트] 홈페이지 이름 (사이트 관리자 비밀번호로만 변경)
// SiteSettings: [0]항목키 [1]값   — siteName, adminPassword
// ==========================================
var DEFAULT_SITE_NAME = '쇼미더머니 나라';

function _readSiteSettings(sheet) {
  var map = {};
  if (!sheet) return map;
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    var k = cleanText(data[i][0]);
    if (k) map[k] = { row: i + 1, value: data[i][1] };
  }
  return map;
}

function _setSiteSetting(sheet, map, key, value) {
  if (map[key]) sheet.getRange(map[key].row, 2).setValue(value);
  else { sheet.appendRow([key, value]); map[key] = { row: sheet.getLastRow(), value: value }; }
}

function getSiteSettings() {
  try {
    var map = _readSiteSettings(SpreadsheetApp.getActiveSpreadsheet().getSheetByName('SiteSettings'));
    var name = map.siteName ? String(map.siteName.value).trim() : '';
    return {
      success: true,
      siteName: name || DEFAULT_SITE_NAME,
      hasPassword: !!(map.adminPassword && cleanText(map.adminPassword.value))
    };
  } catch(e) { return { success: false, msg: e.message }; }
}

function setSiteName(adminPassword, newName) {
  try {
    var pw = cleanText(adminPassword);
    var name = String(newName || '').trim();
    if (!name) return { success: false, msg: "새 홈페이지 이름을 입력해 주세요." };
    if (name.length > 30) return { success: false, msg: "홈페이지 이름은 30자 이내로 입력해 주세요." };
    if (!pw) return { success: false, msg: "사이트 관리자 비밀번호를 입력해 주세요." };

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('SiteSettings');
    if (!sheet) {
      sheet = ss.insertSheet('SiteSettings');
      sheet.appendRow(['항목키','값']);
    }
    var map = _readSiteSettings(sheet);
    var saved = map.adminPassword ? cleanText(map.adminPassword.value) : '';
    var firstTime = !saved;
    if (firstTime) _setSiteSetting(sheet, map, 'adminPassword', pw);       // 처음 입력한 비밀번호가 관리자 비밀번호가 됨
    else if (saved !== pw) return { success: false, msg: "사이트 관리자 비밀번호가 틀렸습니다." };

    _setSiteSetting(sheet, map, 'siteName', name);
    return {
      success: true,
      siteName: name,
      msg: firstTime ? "홈페이지 이름이 바뀌었습니다! 방금 입력한 비밀번호가 사이트 관리자 비밀번호로 정해졌습니다."
                     : "홈페이지 이름이 바뀌었습니다!"
    };
  } catch(e) { return { success: false, msg: "오류: " + e.message }; }
}

// ==========================================
// [화폐] 학급마다 화폐 이름을 정함 (기본: 머니)
// CurrencySettings: [0]학급코드 [1]화폐이름
// ==========================================
var DEFAULT_CURRENCY = '머니';

function getCurrencyName(classCode) {
  try {
    var cc = cleanText(classCode);
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CurrencySettings');
    if (sheet) {
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (cleanText(data[i][0]) === cc) {
          var n = String(data[i][1] || '').trim();
          return { success: true, name: n || DEFAULT_CURRENCY };
        }
      }
    }
    return { success: true, name: DEFAULT_CURRENCY };
  } catch(e) { return { success: false, msg: e.message }; }
}

function setCurrencyName(classCode, newName) {
  try {
    var cc = cleanText(classCode);
    var name = String(newName || '').replace(/[<>"'&]/g, '').trim();
    if (!cc) return { success: false, msg: "학급 코드가 없습니다. 다시 로그인해 주세요." };
    if (!name) return { success: false, msg: "새 화폐 이름을 입력해 주세요." };
    if (name.length > 10) return { success: false, msg: "화폐 이름은 10자 이내로 입력해 주세요." };
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('CurrencySettings');
    if (!sheet) { sheet = ss.insertSheet('CurrencySettings'); sheet.appendRow(['학급코드','화폐이름']); }
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) {
        sheet.getRange(i + 1, 2).setValue(name);
        return { success: true, name: name, msg: "화폐 이름이 '" + name + "'(으)로 바뀌었습니다!" };
      }
    }
    sheet.appendRow([cc, name]);
    return { success: true, name: name, msg: "화폐 이름이 '" + name + "'(으)로 바뀌었습니다!" };
  } catch(e) { return { success: false, msg: "오류: " + e.message }; }
}

// ==========================================
// [아바타] 나의 아바타 꾸미기
// Avatars:      [0]학급코드 [1]학생번호 [2]착용(JSON) [3]보유(JSON 배열)
// AvatarPrices: [0]학급코드 [1]아이템ID [2]가격 [3]판매(Y/N)   ← 선생님이 바꾼 가격만 저장
// 기본 의류(가격 0)는 누구나 무료로 착용. 멋질수록 비쌈.
// ==========================================
var AVATAR_SLOTS = ['bg','skin','hair','top','hat','face','pet'];
var AVATAR_ITEMS = [
  // 배경
  {id:'bg_sky',     slot:'bg',   name:'하늘색 배경',     price:0},
  {id:'bg_mint',    slot:'bg',   name:'민트 배경',       price:0},
  {id:'bg_cream',   slot:'bg',   name:'크림 배경',       price:0},
  {id:'bg_dots',    slot:'bg',   name:'물방울 무늬',     price:50},
  {id:'bg_class',   slot:'bg',   name:'우리 반 칠판',    price:150},
  {id:'bg_night',   slot:'bg',   name:'별이 빛나는 밤',  price:400},
  {id:'bg_rainbow', slot:'bg',   name:'무지개 언덕',     price:800},
  {id:'bg_palace',  slot:'bg',   name:'황금 궁전',       price:2000},
  // 피부색
  {id:'sk_1', slot:'skin', name:'피부색 1', price:0},
  {id:'sk_2', slot:'skin', name:'피부색 2', price:0},
  {id:'sk_3', slot:'skin', name:'피부색 3', price:0},
  {id:'sk_4', slot:'skin', name:'피부색 4', price:0},
  // 머리
  {id:'hr_short',   slot:'hair', name:'기본 짧은 머리',  price:0},
  {id:'hr_bob',     slot:'hair', name:'기본 단발',       price:0},
  {id:'hr_spiky',   slot:'hair', name:'기본 삐죽 머리',  price:0},
  {id:'hr_pony',    slot:'hair', name:'포니테일',        price:80},
  {id:'hr_twin',    slot:'hair', name:'핑크 양갈래',     price:300},
  {id:'hr_gold',    slot:'hair', name:'금발 웨이브',     price:600},
  {id:'hr_rainbow', slot:'hair', name:'무지개 머리',     price:1500},
  // 옷
  {id:'tp_white',   slot:'top',  name:'기본 흰 티셔츠',  price:0},
  {id:'tp_gray',    slot:'top',  name:'기본 회색 맨투맨',price:0},
  {id:'tp_navy',    slot:'top',  name:'기본 남색 티셔츠',price:0},
  {id:'tp_stripe',  slot:'top',  name:'줄무늬 티셔츠',   price:60},
  {id:'tp_hoodie',  slot:'top',  name:'노랑 후드티',     price:120},
  {id:'tp_school',  slot:'top',  name:'교복 셔츠와 넥타이', price:250},
  {id:'tp_soccer',  slot:'top',  name:'축구 유니폼',     price:400},
  {id:'tp_suit',    slot:'top',  name:'정장과 나비넥타이', price:800},
  {id:'tp_space',   slot:'top',  name:'우주복',          price:1200},
  {id:'tp_king',    slot:'top',  name:'왕실 망토',       price:2500},
  {id:'tp_gold',    slot:'top',  name:'황금 턱시도',     price:4000},
  // 모자
  {id:'hat_none',   slot:'hat',  name:'모자 없음',       price:0},
  {id:'hat_cap',    slot:'hat',  name:'빨간 야구모자',   price:50},
  {id:'hat_ribbon', slot:'hat',  name:'리본 머리띠',     price:80},
  {id:'hat_beanie', slot:'hat',  name:'털 비니',         price:100},
  {id:'hat_straw',  slot:'hat',  name:'밀짚모자',        price:200},
  {id:'hat_wizard', slot:'hat',  name:'마법사 모자',     price:500},
  {id:'hat_crown',  slot:'hat',  name:'황금 왕관',       price:3000},
  // 안경·얼굴
  {id:'face_none',  slot:'face', name:'안경 없음',       price:0},
  {id:'face_round', slot:'face', name:'동그란 안경',     price:40},
  {id:'face_sun',   slot:'face', name:'선글라스',        price:150},
  {id:'face_heart', slot:'face', name:'하트 안경',       price:300},
  {id:'face_mono',  slot:'face', name:'신사 외눈 안경',  price:700},
  {id:'face_star',  slot:'face', name:'스타 선글라스',   price:1000},
  // 펫
  {id:'pet_none',   slot:'pet',  name:'펫 없음',         price:0},
  {id:'pet_chick',  slot:'pet',  name:'병아리',          price:200},
  {id:'pet_cat',    slot:'pet',  name:'고양이',          price:500},
  {id:'pet_dog',    slot:'pet',  name:'강아지',          price:500},
  {id:'pet_dragon', slot:'pet',  name:'아기 용',         price:3000}
];
var AVATAR_DEFAULT = {bg:'bg_sky', skin:'sk_1', hair:'hr_short', top:'tp_white', hat:'hat_none', face:'face_none', pet:'pet_none'};

function getOrCreateAvatarsSheet(ss) {
  var sheet = ss.getSheetByName('Avatars');
  if (!sheet) { sheet = ss.insertSheet('Avatars'); sheet.appendRow(['학급코드','학생번호','착용','보유']); }
  return sheet;
}
function getOrCreateAvatarPricesSheet(ss) {
  var sheet = ss.getSheetByName('AvatarPrices');
  if (!sheet) { sheet = ss.insertSheet('AvatarPrices'); sheet.appendRow(['학급코드','아이템ID','가격','판매']); }
  return sheet;
}
function _parseJson(text, fallback) {
  try { var v = JSON.parse(String(text || '')); return v == null ? fallback : v; } catch (e) { return fallback; }
}
// 학급의 실제 판매 목록 (선생님이 바꾼 가격 반영)
function _avatarShopMap(ss, cc) {
  var map = {};
  AVATAR_ITEMS.forEach(function (it) { map[it.id] = { id: it.id, slot: it.slot, name: it.name, basePrice: it.price, price: it.price, onSale: true }; });
  var data = getOrCreateAvatarPricesSheet(ss).getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (cleanText(data[i][0]) !== cc) continue;
    var m = map[String(data[i][1])];
    if (!m) continue;
    var p = parseInt(data[i][2]);
    if (!isNaN(p) && p >= 0) m.price = p;
    m.onSale = String(data[i][3]) !== 'N';
  }
  return map;
}
function _cleanEquipped(eq, owned, shop) {
  var out = {};
  AVATAR_SLOTS.forEach(function (slot) {
    var id = eq && eq[slot], it = id && shop[id];
    var ok = it && it.slot === slot && (it.price === 0 || owned.indexOf(id) >= 0);
    out[slot] = ok ? id : AVATAR_DEFAULT[slot];
  });
  return out;
}
function _findAvatarRow(data, cc, sno) {
  for (var i = 1; i < data.length; i++) {
    if (cleanText(data[i][0]) === cc && cleanText(String(data[i][1])) === sno) return i;
  }
  return -1;
}

function getAvatarShop(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var map = _avatarShopMap(ss, cleanText(classCode));
    return { success: true, slots: AVATAR_SLOTS, items: AVATAR_ITEMS.map(function (it) { return map[it.id]; }), defaults: AVATAR_DEFAULT };
  } catch (e) { return { success: false, msg: e.message }; }
}

function getMyAvatar(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var shop = _avatarShopMap(ss, cc);
    var data = getOrCreateAvatarsSheet(ss).getDataRange().getValues();
    var r = _findAvatarRow(data, cc, sno);
    var owned = r >= 0 ? _parseJson(data[r][3], []) : [];
    var eq = _cleanEquipped(r >= 0 ? _parseJson(data[r][2], {}) : {}, owned, shop);
    var card = 0, name = '';
    var stu = getOrCreateStudentsSheet(ss).getDataRange().getValues();
    for (var i = 1; i < stu.length; i++) {
      if (cleanText(stu[i][0]) === cc && cleanText(String(stu[i][1])) === sno) { card = Number(stu[i][4]) || 0; name = stu[i][2] || ''; break; }
    }
    return { success: true, equipped: eq, owned: owned, card: card, name: name };
  } catch (e) { return { success: false, msg: e.message }; }
}

function getClassAvatars(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode);
    var shop = _avatarShopMap(ss, cc);
    var data = getOrCreateAvatarsSheet(ss).getDataRange().getValues();
    var map = {};
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) !== cc) continue;
      map[String(data[i][1])] = _cleanEquipped(_parseJson(data[i][2], {}), _parseJson(data[i][3], []), shop);
    }
    return { success: true, map: map, defaults: AVATAR_DEFAULT };
  } catch (e) { return { success: false, msg: e.message }; }
}

function buyAvatarItem(classCode, studentNo, itemId) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var it = _avatarShopMap(ss, cc)[String(itemId)];
    if (!it) return { success: false, msg: '없는 아이템입니다.' };
    if (!it.onSale) return { success: false, msg: '지금은 판매하지 않는 아이템입니다.' };
    if (it.price <= 0) return { success: false, msg: '무료 아이템은 사지 않아도 바로 입을 수 있어요.' };

    var avSheet = getOrCreateAvatarsSheet(ss);
    var avData = avSheet.getDataRange().getValues();
    var r = _findAvatarRow(avData, cc, sno);
    var owned = r >= 0 ? _parseJson(avData[r][3], []) : [];
    if (owned.indexOf(it.id) >= 0) return { success: false, msg: '이미 가지고 있는 아이템입니다.' };

    var stuSheet = getOrCreateStudentsSheet(ss);
    var stu = stuSheet.getDataRange().getValues();
    var row = -1, card = 0;
    for (var i = 1; i < stu.length; i++) {
      if (cleanText(stu[i][0]) === cc && cleanText(String(stu[i][1])) === sno) { row = i + 1; card = Number(stu[i][4]) || 0; break; }
    }
    if (row === -1) return { success: false, msg: '학생 정보를 찾을 수 없습니다.' };
    if (card < it.price) return { success: false, msg: '카드 잔액이 부족해요. (필요: ' + it.price + ' 머니 / 보유: ' + card + ' 머니)' };

    var newCard = card - it.price;
    stuSheet.getRange(row, 5).setValue(newCard);
    getOrCreateTransSheet(ss).appendRow([getTodayStr(), cc, sno, '[아바타] ' + it.name, '', it.price, newCard, '아바타']);
    owned.push(it.id);
    if (r >= 0) avSheet.getRange(r + 1, 4).setValue(JSON.stringify(owned));
    else avSheet.appendRow([cc, sno, JSON.stringify(AVATAR_DEFAULT), JSON.stringify(owned)]);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    SpreadsheetApp.flush();
    return { success: true, msg: it.name + ' 구매 완료!', newCard: newCard, owned: owned };
  } catch (e) {
    if (e.message.match(/lock/i)) return { success: false, msg: '🚦 현재 처리량이 많습니다. 2~3초 뒤에 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

function saveAvatar(classCode, studentNo, equippedJson) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var shop = _avatarShopMap(ss, cc);
    var want = typeof equippedJson === 'string' ? _parseJson(equippedJson, {}) : (equippedJson || {});
    var avSheet = getOrCreateAvatarsSheet(ss);
    var avData = avSheet.getDataRange().getValues();
    var r = _findAvatarRow(avData, cc, sno);
    var owned = r >= 0 ? _parseJson(avData[r][3], []) : [];
    var bad = [];
    AVATAR_SLOTS.forEach(function (slot) {
      var it = shop[want[slot]];
      if (it && it.slot === slot && it.price > 0 && owned.indexOf(it.id) < 0) bad.push(it.name);
    });
    if (bad.length) return { success: false, msg: '아직 사지 않은 아이템이 있어요: ' + bad.join(', ') };
    var eq = _cleanEquipped(want, owned, shop);
    if (r >= 0) avSheet.getRange(r + 1, 3).setValue(JSON.stringify(eq));
    else avSheet.appendRow([cc, sno, JSON.stringify(eq), '[]']);
    return { success: true, msg: '아바타를 저장했어요!', equipped: eq };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 선생님: 아이템 가격·판매 여부 바꾸기  changesJson = [{id, price, onSale}]
function setAvatarPrices(classCode, changesJson) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode);
    var changes = typeof changesJson === 'string' ? _parseJson(changesJson, []) : (changesJson || []);
    var valid = {};
    AVATAR_ITEMS.forEach(function (it) { valid[it.id] = it; });
    var sheet = getOrCreateAvatarPricesSheet(ss);
    var data = sheet.getDataRange().getValues();
    var rowOf = {};
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) rowOf[String(data[i][1])] = i + 1;
    var n = 0;
    changes.forEach(function (c) {
      var base = valid[c.id];
      if (!base) return;
      var p = parseInt(c.price);
      if (isNaN(p) || p < 0) p = base.price;
      var sale = c.onSale === false ? 'N' : 'Y';
      if (rowOf[c.id]) sheet.getRange(rowOf[c.id], 3, 1, 2).setValues([[p, sale]]);
      else sheet.appendRow([cc, c.id, p, sale]);
      n++;
    });
    return { success: true, msg: n + '개 아이템 설정을 저장했어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [국민 용돈기입장 탭] 매점 시세표 · 간식 신청
// ==========================================

// ── 매점 시세표: 우리 반 도매상인들이 파는 모든 상품 + 내가 지금 사면 얼마인지(인플레이션) ──
function getStorePriceBoard(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo));
    var stuData = getOrCreateStudentsSheet(ss).getDataRange().getValues();
    var nameMap = {}, card = 0;
    for (var k = 1; k < stuData.length; k++) {
      if (cleanText(stuData[k][0]) !== cc) continue;
      var no = cleanText(String(stuData[k][1]));
      nameMap[no] = String(stuData[k][2] || '');
      if (no === sno) card = Number(stuData[k][4]) || 0;
    }
    var data = getOrCreateWholesaleItemsSheet(ss).getDataRange().getValues();
    var list = [], newsPct = _newsEffects(cc).price;
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) !== cc) continue;
      var seller = cleanText(String(data[i][1]));
      var price = _newsPrice(Number(data[i][3]) || 0, newsPct);
      list.push({ seller: seller, sellerName: nameMap[seller] || '', name: String(data[i][2] || ''), price: price,
                  stock: Number(data[i][4]) || 0, sold: Number(data[i][5]) || 0,
                  myPrice: card >= WS_INFLATION_LINE ? Math.round(price * WS_INFLATION_RATE) : price });
    }
    list.sort(function (a, b) { return a.price - b.price; });
    return { success: true, list: list, card: card, inflated: sno !== '' && card >= WS_INFLATION_LINE,
             line: WS_INFLATION_LINE, rate: WS_INFLATION_RATE, newsPct: newsPct };
  } catch (e) { return { success: false, msg: e.message }; }
}

// ── 간식 신청 ──
// SnackMenu:     [0]학급코드 [1]메뉴(JSON 배열: {name, price, desc})
// SnackRequests: [0]학급코드 [1]신청ID [2]학생번호 [3]이름 [4]간식 [5]단가 [6]수량 [7]총액 [8]메모 [9]상태(대기/승인/반려/취소) [10]신청일 [11]처리일 [12]처리메모
// 학생이 신청 → 선생님이 승인하면 그때 카드에서 돈이 빠지고 용돈기입장에 "[간식] 이름 N개"로 남습니다.
function _snackMenuSheet(ss, create) {
  var sheet = ss.getSheetByName('SnackMenu');
  if (!sheet && create) { sheet = ss.insertSheet('SnackMenu'); sheet.appendRow(['학급코드', '메뉴']); }
  return sheet;
}
function _snackReqSheet(ss) {
  var sheet = ss.getSheetByName('SnackRequests');
  if (!sheet) {
    sheet = ss.insertSheet('SnackRequests');
    sheet.appendRow(['학급코드','신청ID','학생번호','이름','간식','단가','수량','총액','메모','상태','신청일','처리일','처리메모']);
  }
  return sheet;
}
function _snackMenuOf(cc) {
  var sheet = _snackMenuSheet(SpreadsheetApp.getActiveSpreadsheet(), false);
  if (!sheet) return [];
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (cleanText(data[i][0]) === cc) {
      try { var l = JSON.parse(String(data[i][1] || '[]')); return Array.isArray(l) ? l : []; } catch (pe) { return []; }
    }
  }
  return [];
}

function getSnackMenu(classCode) {
  try { return { success: true, list: _snackMenuOf(cleanText(classCode)) }; }
  catch (e) { return { success: false, msg: e.message }; }
}

function setSnackMenu(classCode, menuJson) {
  try {
    var cc = cleanText(classCode);
    if (!cc) return { success: false, msg: '학급 코드가 없습니다. 다시 로그인해 주세요.' };
    var raw = typeof menuJson === 'string' ? JSON.parse(menuJson || '[]') : (menuJson || []);
    if (!Array.isArray(raw)) return { success: false, msg: '메뉴 형식이 올바르지 않습니다.' };
    var list = [], seen = {};
    for (var r = 0; r < raw.length; r++) {
      var m = raw[r] || {};
      var name = String(m.name || '').trim().slice(0, 30);
      if (!name) continue;
      if (seen[name]) return { success: false, msg: '"' + name + '" 간식이 두 번 적혀 있어요.' };
      seen[name] = 1;
      var price = parseInt(m.price);
      list.push({ name: name, price: isNaN(price) || price < 0 ? 0 : price, desc: String(m.desc || '').trim().slice(0, 60) });
    }
    if (list.length > 50) return { success: false, msg: '간식 메뉴는 50개까지 적을 수 있습니다.' };
    var sheet = _snackMenuSheet(SpreadsheetApp.getActiveSpreadsheet(), true);
    var data = sheet.getDataRange().getValues(), json = JSON.stringify(list);
    var msg = '간식 메뉴 ' + list.length + '개를 저장했습니다!';
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) { sheet.getRange(i + 1, 2).setValue(json); return { success: true, list: list, msg: msg }; }
    }
    sheet.appendRow([cc, json]);
    return { success: true, list: list, msg: msg };
  } catch (e) { return { success: false, msg: e.message }; }
}

// studentNo를 비우면(선생님) 반 전체 신청을 돌려줍니다.
function getSnackRequests(classCode, studentNo) {
  try {
    var cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo));
    var data = _snackReqSheet(SpreadsheetApp.getActiveSpreadsheet()).getDataRange().getValues();
    var list = [], pending = 0;
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) !== cc) continue;
      var who = cleanText(String(data[i][2]));
      if (sno !== '' && who !== sno) continue;
      var st = String(data[i][9] || '대기');
      if (st === '대기') pending++;
      var d = data[i][10];
      list.push({ id: String(data[i][1]), studentNo: who, name: String(data[i][3] || ''), item: String(data[i][4] || ''),
                  price: Number(data[i][5]) || 0, qty: Number(data[i][6]) || 0, total: Number(data[i][7]) || 0,
                  memo: String(data[i][8] || ''), status: st,
                  date: d instanceof Date ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(d || ''),
                  note: String(data[i][12] || ''), custom: String(data[i][13] || '') === 'Y' });
    }
    list.reverse();
    return { success: true, list: list.slice(0, 200), pending: pending };
  } catch (e) { return { success: false, msg: e.message }; }
}

// isCustom이 true면 메뉴에 없는 간식을 직접 적어 신청 (customPrice: 1개 가격, 모르면 0 → 선생님이 승인할 때 정함)
function requestSnack(classCode, studentNo, itemName, qty, memo, customPrice, isCustom) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo));
    if (!cc || sno === '') return { success: false, msg: '로그인 정보가 없습니다. 다시 로그인해 주세요.' };
    var n = parseInt(qty);
    if (isNaN(n) || n < 1 || n > 20) return { success: false, msg: '수량은 1개에서 20개 사이로 적어 주세요.' };
    var name = String(itemName == null ? '' : itemName).trim();
    var item = null, custom = isCustom === true;
    if (custom) {
      if (!name) return { success: false, msg: '신청할 간식 이름을 적어 주세요.' };
      if (name.length > 30) return { success: false, msg: '간식 이름은 30자 이내로 적어 주세요.' };
      var cp = customPrice === '' || customPrice == null ? 0 : parseInt(customPrice);
      if (isNaN(cp) || cp < 0) return { success: false, msg: '가격은 0 이상의 숫자로 적어 주세요. 모르면 비워 두세요.' };
      item = { name: name, price: cp };
    } else {
      _snackMenuOf(cc).forEach(function (m) { if (m.name === name) item = m; });
      if (!item) return { success: false, msg: '간식 메뉴에 없는 간식입니다. 화면을 새로고침해 주세요.' };
    }
    var stuData = getOrCreateStudentsSheet(ss).getDataRange().getValues();
    var stuName = null, card = 0;
    for (var k = 1; k < stuData.length; k++) {
      if (cleanText(stuData[k][0]) === cc && cleanText(String(stuData[k][1])) === sno) { stuName = String(stuData[k][2] || ''); card = Number(stuData[k][4]) || 0; break; }
    }
    if (stuName === null) return { success: false, msg: '학생 정보를 찾을 수 없습니다.' };
    var total = item.price * n;
    var sheet = _snackReqSheet(ss), data = sheet.getDataRange().getValues(), waiting = 0;
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc && cleanText(String(data[i][2])) === sno && String(data[i][9]) === '대기') waiting += Number(data[i][7]) || 0;
    }
    if (card < waiting + total) return { success: false, msg: '카드 잔액이 부족해요.\n카드: ' + card.toLocaleString() + ' 머니\n이번 신청: ' + total.toLocaleString() + ' 머니' + (waiting ? '\n이미 기다리는 신청: ' + waiting.toLocaleString() + ' 머니' : '') };
    var id = 'SN_' + new Date().getTime() + '_' + Math.floor(Math.random() * 1000);
    sheet.appendRow([cc, id, sno, stuName, item.name, item.price, n, total, String(memo || '').trim().slice(0, 60), '대기', getTodayStr(), '', '', custom ? 'Y' : '']);
    if (custom && !total) return { success: true, msg: item.name + ' ' + n + '개를 신청했어요! 가격은 선생님이 승인할 때 정해요.' };
    return { success: true, msg: item.name + ' ' + n + '개를 신청했어요! 선생님이 승인하면 카드에서 ' + total.toLocaleString() + ' 머니가 빠져요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

function _snackFind(sheet, cc, reqId) {
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc && String(data[i][1]) === String(reqId)) return { row: i + 1, v: data[i] };
  return null;
}

function cancelSnackRequest(classCode, studentNo, reqId) {
  try {
    var cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo));
    var sheet = _snackReqSheet(SpreadsheetApp.getActiveSpreadsheet()), f = _snackFind(sheet, cc, reqId);
    if (!f) return { success: false, msg: '신청을 찾을 수 없습니다.' };
    if (cleanText(String(f.v[2])) !== sno) return { success: false, msg: '내 신청만 취소할 수 있어요.' };
    if (String(f.v[9]) !== '대기') return { success: false, msg: '이미 ' + f.v[9] + '된 신청은 취소할 수 없어요.' };
    sheet.getRange(f.row, 10).setValue('취소'); sheet.getRange(f.row, 12).setValue(getTodayStr());
    return { success: true, msg: f.v[4] + ' 신청을 취소했어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 선생님 승인: 이때 카드에서 돈이 빠짐
// unitPrice: 직접 적어 신청한 간식일 때 선생님이 정한 1개 가격 (메뉴 간식은 무시)
function approveSnackRequest(classCode, reqId, unitPrice) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode);
    var sheet = _snackReqSheet(ss), f = _snackFind(sheet, cc, reqId);
    if (!f) return { success: false, msg: '신청을 찾을 수 없습니다.' };
    if (String(f.v[9]) !== '대기') return { success: false, msg: '이미 ' + f.v[9] + '된 신청입니다.' };
    var sno = cleanText(String(f.v[2])), total = Number(f.v[7]) || 0;
    if (String(f.v[13] || '') === 'Y' && unitPrice !== undefined && unitPrice !== null && unitPrice !== '') {
      var up = parseInt(unitPrice);
      if (isNaN(up) || up < 0) return { success: false, msg: '가격은 0 이상의 숫자로 적어 주세요.' };
      total = up * (Number(f.v[6]) || 0);
      sheet.getRange(f.row, 6).setValue(up); sheet.getRange(f.row, 8).setValue(total);
    }
    var stuSheet = getOrCreateStudentsSheet(ss), stuData = stuSheet.getDataRange().getValues(), row = -1, card = 0;
    for (var k = 1; k < stuData.length; k++) {
      if (cleanText(stuData[k][0]) === cc && cleanText(String(stuData[k][1])) === sno) { row = k + 1; card = Number(stuData[k][4]) || 0; break; }
    }
    if (row === -1) return { success: false, msg: sno + '번 학생을 찾을 수 없습니다.' };
    if (card < total) return { success: false, msg: sno + '번 ' + f.v[3] + '의 카드 잔액이 부족해요. (카드 ' + card.toLocaleString() + ' / 필요 ' + total.toLocaleString() + ' 머니)' };
    var newCard = card - total;
    stuSheet.getRange(row, 5).setValue(newCard);
    getOrCreateTransSheet(ss).appendRow([getTodayStr(), cc, sno, '[간식] ' + f.v[4] + ' ' + f.v[6] + '개', '', total, newCard, '간식']);
    sheet.getRange(f.row, 10).setValue('승인'); sheet.getRange(f.row, 12).setValue(getTodayStr());
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    return { success: true, msg: sno + '번 ' + f.v[3] + ' · ' + f.v[4] + ' ' + f.v[6] + '개 승인! 카드에서 ' + total.toLocaleString() + ' 머니를 뺐어요.', newCard: newCard };
  } catch (e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

function rejectSnackRequest(classCode, reqId, reason) {
  try {
    var cc = cleanText(classCode);
    var sheet = _snackReqSheet(SpreadsheetApp.getActiveSpreadsheet()), f = _snackFind(sheet, cc, reqId);
    if (!f) return { success: false, msg: '신청을 찾을 수 없습니다.' };
    if (String(f.v[9]) !== '대기') return { success: false, msg: '이미 ' + f.v[9] + '된 신청입니다.' };
    sheet.getRange(f.row, 10).setValue('반려'); sheet.getRange(f.row, 12, 1, 2).setValues([[getTodayStr(), String(reason || '').trim().slice(0, 60)]]);
    return { success: true, msg: f.v[3] + '의 ' + f.v[4] + ' 신청을 반려했어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [학생 순서] 스마트 월급 표 등에서 선생님이 끌어서 정한 순서
// StudentOrder: [0]학급코드 [1]학생번호 순서(JSON 배열). 0번(선생님)은 항상 맨 아래라 저장하지 않음
// ==========================================
function getStudentOrder(classCode) {
  try {
    var cc = cleanText(classCode);
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('StudentOrder');
    if (sheet) {
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (cleanText(data[i][0]) === cc) {
          var l = []; try { l = JSON.parse(String(data[i][1] || '[]')); } catch (pe) { l = []; }
          return { success: true, order: Array.isArray(l) ? l.map(String) : [] };
        }
      }
    }
    return { success: true, order: [] };
  } catch (e) { return { success: false, msg: e.message }; }
}

function setStudentOrder(classCode, orderJson) {
  try {
    var cc = cleanText(classCode);
    if (!cc) return { success: false, msg: '학급 코드가 없습니다.' };
    var raw = typeof orderJson === 'string' ? JSON.parse(orderJson || '[]') : (orderJson || []);
    if (!Array.isArray(raw)) return { success: false, msg: '순서 형식이 올바르지 않습니다.' };
    var seen = {}, list = [];
    raw.forEach(function (s) { s = cleanText(String(s)); if (s !== '' && s !== '0' && !seen[s]) { seen[s] = 1; list.push(s); } });
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('StudentOrder');
    if (!sheet) { sheet = ss.insertSheet('StudentOrder'); sheet.appendRow(['학급코드', '순서']); }
    var data = sheet.getDataRange().getValues(), json = JSON.stringify(list);
    for (var i = 1; i < data.length; i++) {
      if (cleanText(data[i][0]) === cc) { sheet.getRange(i + 1, 2).setValue(json); return { success: true, msg: '학생 순서를 저장했어요.' }; }
    }
    sheet.appendRow([cc, json]);
    return { success: true, msg: '학생 순서를 저장했어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [교사] 학생 용돈기입장 기록 수정·삭제, 자산(카드·은행) 직접 수정
//  - 기록을 고치거나 지우면 그 차이만큼 카드 잔액을 고치고,
//    그 기록과 그 뒤 기록들의 "누적 잔액"도 같은 만큼 옮겨서 표가 맞게 보이도록 함
//  - rowNo는 getTransactions가 준 번호. 혹시 그사이 기록이 바뀌었으면 학생 번호가 달라 거절됨
// ==========================================
function _txShiftBalances(tSheet, tData, cc, sno, fromRow, diff) {
  if (!diff) return;
  for (var j = fromRow; j < tData.length; j++) {
    if (cleanText(tData[j][1]) === cc && cleanText(String(tData[j][2])) === sno) {
      tSheet.getRange(j + 1, 7).setValue((Number(tData[j][6]) || 0) + diff);
    }
  }
}
function _stuRowOf(stuData, cc, sno) {
  for (var i = 1; i < stuData.length; i++) if (cleanText(stuData[i][0]) === cc && cleanText(String(stuData[i][1])) === sno) return i;
  return -1;
}

function editStudentTx(classCode, rowNo, studentNo, memo, income, expense, chk) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet = getOrCreateTransSheet(ss), tData = tSheet.getDataRange().getValues();
    var stuSheet = getOrCreateStudentsSheet(ss), stuData = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo)), rn = parseInt(rowNo);
    if (!(rn >= 1 && rn < tData.length) || cleanText(tData[rn][1]) !== cc || cleanText(String(tData[rn][2])) !== sno)
      return { success: false, msg: '기록을 찾을 수 없어요. 화면을 새로고침한 뒤 다시 해 주세요.' };
    if (_rowMoved(tData[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };
    var m = String(memo == null ? '' : memo).trim();
    var inc0 = income === '' || income == null ? 0 : parseInt(income), exp0 = expense === '' || expense == null ? 0 : parseInt(expense);
    var linked = _txLinkedMsg(tData[rn]) || (/^(세금|기부)$/.test(cleanText(String(tData[rn][7] || ''))) ? '세금·기부 기록은 국고와 이어져 있어서 금액을 바꿀 수 없어요. 지운 뒤 다시 매겨 주세요.' : '');
    if (linked && (inc0 !== (Number(tData[rn][4]) || 0) || exp0 !== (Number(tData[rn][5]) || 0))) return { success: false, msg: linked };
    if (!m) return { success: false, msg: '내역을 적어 주세요.' };
    var inc = income === '' || income == null ? 0 : parseInt(income), exp = expense === '' || expense == null ? 0 : parseInt(expense);
    if (isNaN(inc) || isNaN(exp) || inc < 0 || exp < 0) return { success: false, msg: '수입·지출은 0 이상의 숫자로 적어 주세요.' };
    var oldNet = (Number(tData[rn][4]) || 0) - (Number(tData[rn][5]) || 0), diff = (inc - exp) - oldNet;
    var si = _stuRowOf(stuData, cc, sno);
    if (si === -1) return { success: false, msg: sno + '번 학생을 찾을 수 없어요.' };
    var newCard = (Number(stuData[si][4]) || 0) + diff;
    tSheet.getRange(rn + 1, 4, 1, 3).setValues([[m, inc || '', exp || '']]);
    _txShiftBalances(tSheet, tData, cc, sno, rn, diff);
    if (diff) stuSheet.getRange(si + 1, 5).setValue(newCard);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    return { success: true, newCard: newCard, msg: '기록을 고쳤어요.' + (diff ? ' 카드 잔액이 ' + (diff > 0 ? '+' : '') + diff.toLocaleString() + ' 머니 바뀌었어요. (지금 ' + newCard.toLocaleString() + ' 머니)' : '') };
  } catch (e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

function deleteStudentTx(classCode, rowNo, studentNo, chk) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var tSheet = getOrCreateTransSheet(ss), tData = tSheet.getDataRange().getValues();
    var stuSheet = getOrCreateStudentsSheet(ss), stuData = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo)), rn = parseInt(rowNo);
    if (!(rn >= 1 && rn < tData.length) || cleanText(tData[rn][1]) !== cc || cleanText(String(tData[rn][2])) !== sno)
      return { success: false, msg: '기록을 찾을 수 없어요. 화면을 새로고침한 뒤 다시 해 주세요.' };
    if (_rowMoved(tData[rn], chk)) return { success: false, msg: ROW_MOVED_MSG };
    var linkMsg = _txLinkedMsg(tData[rn]); if (linkMsg) return { success: false, msg: linkMsg };
    var trBack = _txTreasuryBack(ss, cc, tData[rn]);
    var net = (Number(tData[rn][4]) || 0) - (Number(tData[rn][5]) || 0);
    var si = _stuRowOf(stuData, cc, sno);
    var newCard = si === -1 ? null : (Number(stuData[si][4]) || 0) - net;
    _txShiftBalances(tSheet, tData, cc, sno, rn + 1, -net);
    if (si !== -1 && net) stuSheet.getRange(si + 1, 5).setValue(newCard);
    tSheet.deleteRow(rn + 1);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    return { success: true, newCard: newCard, msg: '기록을 지웠어요.' + (net ? ' 카드 잔액이 ' + (-net > 0 ? '+' : '') + (-net).toLocaleString() + ' 머니 바뀌었어요.' : '') + (trBack ? ' 국고에서 ' + trBack.toLocaleString() + ' 머니를 돌려줬어요.' : '') };
  } catch (e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

// 카드·은행 잔액을 선생님이 직접 정함. 카드가 바뀌면 용돈기입장에 "[교사 조정]" 기록을 남김
function setStudentAssets(classCode, studentNo, card, bank, reason) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var stuSheet = getOrCreateStudentsSheet(ss), stuData = stuSheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo));
    var si = _stuRowOf(stuData, cc, sno);
    if (si === -1) return { success: false, msg: sno + '번 학생을 찾을 수 없어요.' };
    var c = parseInt(card), b = parseInt(bank);
    if (isNaN(c) || isNaN(b)) return { success: false, msg: '카드·은행 잔액을 숫자로 적어 주세요.' };
    if (c < 0 || b < 0) return { success: false, msg: '잔액은 0 이상이어야 해요.' };
    var oldC = Number(stuData[si][4]) || 0, oldB = Number(stuData[si][5]) || 0;
    if (c === oldC && b === oldB) return { success: false, msg: '바뀐 금액이 없어요.' };
    var why = String(reason == null ? '' : reason).trim().slice(0, 40);
    stuSheet.getRange(si + 1, 5, 1, 2).setValues([[c, b]]);
    var tSheet = getOrCreateTransSheet(ss), today = getTodayStr();
    if (c !== oldC) {
      var d = c - oldC;
      tSheet.appendRow([today, cc, sno, '[교사 조정] 카드 잔액 ' + oldC.toLocaleString() + ' → ' + c.toLocaleString() + (why ? ' (' + why + ')' : ''), d > 0 ? d : '', d < 0 ? -d : '', c, '교사조정']);
    }
    if (b !== oldB) {
      tSheet.appendRow([today, cc, sno, '[교사 조정] 은행 잔액 ' + oldB.toLocaleString() + ' → ' + b.toLocaleString() + (why ? ' (' + why + ')' : ''), '', '', c, '교사조정']);
    }
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    return { success: true, card: c, bank: b, msg: sno + '번 ' + (stuData[si][2] || '') + '의 자산을 고쳤어요.\n카드 ' + oldC.toLocaleString() + ' → ' + c.toLocaleString() + ' / 은행 ' + oldB.toLocaleString() + ' → ' + b.toLocaleString() };
  } catch (e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

// ==========================================
// [경찰서] 벌금 결재 청구 → 대통령(선생님) 승인 후 부과
// FineRequests: [0]학급코드 [1]청구ID [2]학생번호 [3]이름 [4]사유 [5]금액 [6]상태(대기/승인/반려/취소) [7]청구일 [8]처리일 [9]청구자 [10]반려이유
//  - 경찰서장이 "벌금 부과"를 누르면 청구만 올라감 (돈·신용은 그대로)
//  - 선생님이 승인하면: 카드에서 벌금을 빼고, 용돈기입장에 [벌금] 기록, 신용점수 -5점을 바로 반영
//  - 선생님이 경찰서에서 직접 부과하면(autoApprove) 청구와 동시에 승인
// ==========================================
var FINE_CREDIT_PENALTY = -5;
function _fineReqSheet(ss) {
  var sheet = ss.getSheetByName('FineRequests');
  if (!sheet) {
    sheet = ss.insertSheet('FineRequests');
    sheet.appendRow(['학급코드','청구ID','학생번호','이름','사유','금액','상태','청구일','처리일','청구자','반려이유']);
  }
  return sheet;
}
function _fineReqFind(sheet, cc, id) {
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc && String(data[i][1]) === String(id)) return { row: i + 1, v: data[i] };
  return null;
}

function requestFine(classCode, studentNo, reason, amount, requester, autoApprove) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo));
    var amt = parseInt(amount), why = String(reason == null ? '' : reason).trim().slice(0, 60);
    if (!cc) return { success: false, msg: '학급 코드가 없습니다. 다시 로그인해 주세요.' };
    if (sno === '') return { success: false, msg: '학생을 선택해 주세요.' };
    if (!why) return { success: false, msg: '위반 사유를 적어 주세요.' };
    if (isNaN(amt) || amt <= 0) return { success: false, msg: '벌금 금액을 입력해 주세요.' };
    var stuData = getOrCreateStudentsSheet(ss).getDataRange().getValues(), name = null;
    for (var k = 1; k < stuData.length; k++) if (cleanText(stuData[k][0]) === cc && cleanText(String(stuData[k][1])) === sno) { name = String(stuData[k][2] || ''); break; }
    if (name === null) return { success: false, msg: '학생 정보를 찾을 수 없습니다.' };
    var id = 'FN_' + new Date().getTime() + '_' + Math.floor(Math.random() * 1000);
    _fineReqSheet(ss).appendRow([cc, id, sno, name, why, amt, '대기', getTodayStr(), '', String(requester == null ? '' : requester), '']);
    if (autoApprove === true) {
      var r = approveFineRequest(cc, id);
      if (!r.success) { cancelFineRequest(cc, id, null, true); return r; }
      return r;
    }
    return { success: true, id: id, msg: sno + '번 ' + name + ' · ' + why + ' ' + amt.toLocaleString() + ' 머니\n대통령(선생님)에게 결재를 청구했어요. 승인되면 벌금과 신용점수 ' + FINE_CREDIT_PENALTY + '점이 반영돼요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// status를 비우면 전부. 최근 것이 위로
function getFineRequests(classCode, status) {
  try {
    var cc = cleanText(classCode), want = String(status == null ? '' : status);
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('FineRequests');
    var list = [], pending = 0;
    if (sheet) {
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (cleanText(data[i][0]) !== cc) continue;
        var st = String(data[i][6] || '대기');
        if (st === '대기') pending++;
        if (want && st !== want) continue;
        var d = data[i][7];
        list.push({ id: String(data[i][1]), studentNo: data[i][2] == null ? '' : String(data[i][2]), name: String(data[i][3] || ''),
                    reason: String(data[i][4] || ''), amount: Number(data[i][5]) || 0, status: st,
                    date: d instanceof Date ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(d || ''),
                    doneDate: String(data[i][8] || ''), requester: String(data[i][9] || ''), note: String(data[i][10] || '') });
      }
    }
    list.reverse();
    return { success: true, list: list.slice(0, 200), pending: pending };
  } catch (e) { return { success: false, msg: e.message }; }
}

function approveFineRequest(classCode, id) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode);
    var sheet = _fineReqSheet(ss), f = _fineReqFind(sheet, cc, id);
    if (!f) return { success: false, msg: '청구를 찾을 수 없습니다.' };
    if (String(f.v[6]) !== '대기') return { success: false, msg: '이미 ' + f.v[6] + '된 청구입니다.' };
    var sno = cleanText(String(f.v[2])), amt = Number(f.v[5]) || 0, why = String(f.v[4] || '규정위반');
    var stuSheet = getOrCreateStudentsSheet(ss), stuData = stuSheet.getDataRange().getValues(), si = -1;
    for (var k = 1; k < stuData.length; k++) if (cleanText(stuData[k][0]) === cc && cleanText(String(stuData[k][1])) === sno) { si = k; break; }
    if (si === -1) return { success: false, msg: sno + '번 학생을 찾을 수 없습니다.' };
    var card = Number(stuData[si][4]) || 0;
    if (card < amt) return { success: false, msg: sno + '번 ' + (stuData[si][2] || '') + '의 카드 잔액이 부족해요. (카드 ' + card.toLocaleString() + ' / 벌금 ' + amt.toLocaleString() + ' 머니)\n반려하거나 금액을 확인해 주세요.' };
    var newCard = card - amt;
    var oldCredit = Number(stuData[si][6]) || 0, newCredit = Math.max(0, Math.min(100, oldCredit + FINE_CREDIT_PENALTY));
    stuSheet.getRange(si + 1, 5).setValue(newCard);
    stuSheet.getRange(si + 1, 7).setValue(newCredit);
    getOrCreateTransSheet(ss).appendRow([getTodayStr(), cc, sno, '[벌금] ' + why, '', amt, newCard, '벌금']);
    sheet.getRange(f.row, 7).setValue('승인'); sheet.getRange(f.row, 9).setValue(getTodayStr());
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    return { success: true, newCard: newCard, newCredit: newCredit,
             msg: sno + '번 ' + (stuData[si][2] || '') + ' · ' + why + '\n벌금 ' + amt.toLocaleString() + ' 머니 부과 완료! (카드 ' + newCard.toLocaleString() + ' 머니)\n신용점수 ' + oldCredit + ' → ' + newCredit + '점' };
  } catch (e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

function rejectFineRequest(classCode, id, reason) {
  try {
    var cc = cleanText(classCode);
    var sheet = _fineReqSheet(SpreadsheetApp.getActiveSpreadsheet()), f = _fineReqFind(sheet, cc, id);
    if (!f) return { success: false, msg: '청구를 찾을 수 없습니다.' };
    if (String(f.v[6]) !== '대기') return { success: false, msg: '이미 ' + f.v[6] + '된 청구입니다.' };
    sheet.getRange(f.row, 7).setValue('반려'); sheet.getRange(f.row, 9).setValue(getTodayStr());
    sheet.getRange(f.row, 11).setValue(String(reason == null ? '' : reason).trim().slice(0, 60));
    return { success: true, msg: f.v[2] + '번 ' + f.v[3] + '의 벌금 청구(' + f.v[4] + ')를 반려했어요. 돈과 신용점수는 그대로예요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 경찰서장이 결재 전에 청구를 취소 (silent: 자동 승인 실패 때 안에서 쓰는 용도)
function cancelFineRequest(classCode, id, requester, silent) {
  try {
    var cc = cleanText(classCode);
    var sheet = _fineReqSheet(SpreadsheetApp.getActiveSpreadsheet()), f = _fineReqFind(sheet, cc, id);
    if (!f) return { success: false, msg: '청구를 찾을 수 없습니다.' };
    if (String(f.v[6]) !== '대기') return { success: false, msg: '이미 ' + f.v[6] + '된 청구는 취소할 수 없어요.' };
    sheet.getRange(f.row, 7).setValue('취소'); sheet.getRange(f.row, 9).setValue(getTodayStr());
    return { success: true, msg: silent ? '' : f.v[3] + '의 벌금 청구를 취소했어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [증권] 처음으로 초기화 (선생님) — 모든 종목 가격을 STOCK_START_PRICE(100)로
//  - 학생들이 가진 주식은 초기화 직전 가격으로 모두 팔아 카드로 돌려줌 (용돈기입장에 [주식 초기화] 매도 기록)
//  - 종목 이름·업종·변동 폭·% 고정·자동 돌리기 설정은 그대로, 가격 기록·뉴스·변동 횟수는 처음부터
// ==========================================
var STOCK_START_PRICE = 100;
function resetStockMarket(classCode, by) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode);
    if (!cc) return { success: false, msg: '학급 코드가 없습니다.' };
    var state = _stockLoad(cc), byId = {};
    state.stocks.forEach(function (s) { byId[s.id] = s; });

    // 1) 가진 주식을 지금 가격으로 팔아 카드로
    var hSheet = getOrCreateStockHoldingsSheet(ss), hData = hSheet.getDataRange().getValues();
    var stuSheet = getOrCreateStudentsSheet(ss), stuData = stuSheet.getDataRange().getValues();
    var tSheet = getOrCreateTransSheet(ss), today = getTodayStr();
    var rowOf = {}, cardOf = {};
    for (var k = 1; k < stuData.length; k++) if (cleanText(stuData[k][0]) === cc) { var no = cleanText(String(stuData[k][1])); rowOf[no] = k + 1; cardOf[no] = Number(stuData[k][4]) || 0; }
    var paidTo = {}, total = 0, delRows = [];
    for (var i = 1; i < hData.length; i++) {
      if (cleanText(hData[i][0]) !== cc) continue;
      delRows.push(i + 1);
      var sno = cleanText(String(hData[i][1])), qty = Number(hData[i][3]) || 0, s = byId[String(hData[i][2])];
      if (qty <= 0 || !s || !rowOf[sno]) continue;
      var value = qty * s.price;
      cardOf[sno] += value; total += value; paidTo[sno] = (paidTo[sno] || 0) + value;
      tSheet.appendRow([today, cc, sno, '[주식 초기화] ' + s.emoji + ' ' + s.name + ' ' + qty + '주 매도 (1주 ' + s.price.toLocaleString() + ')', value, '', cardOf[sno], '주식매도']);
    }
    Object.keys(paidTo).forEach(function (no) { stuSheet.getRange(rowOf[no], 5).setValue(cardOf[no]); });
    for (var d = delRows.length - 1; d >= 0; d--) hSheet.deleteRow(delRows[d]);

    // 2) 가격을 처음으로
    var now = Date.now();
    state.stocks.forEach(function (s) { s.price = STOCK_START_PRICE; s.history = [STOCK_START_PRICE]; s.historyAt = [now]; s.lastPct = 0; });
    state.news = []; state.round = 0; state.lastRunAt = now; state.lastRunBy = '초기화' + (by ? ' (' + by + ')' : '');
    state.tips = []; state.stocks.forEach(_stockDecideNext);   // 🔮 산 정보도 비우고 다음 변동을 새로 정함
    if (state.auto) state.nextAutoAt = _stockNextAutoAt(now);
    _stockSave(cc, state);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}

    var n = Object.keys(paidTo).length;
    return { success: true, refunded: n, total: total,
             msg: '증권회사를 처음으로 초기화했어요! 모든 종목이 ' + STOCK_START_PRICE + ' 머니에서 다시 시작해요.' +
                  (n ? '\n가지고 있던 주식은 ' + n + '명에게 모두 팔아 카드로 ' + total.toLocaleString() + ' 머니를 돌려줬어요.' : '\n주식을 가진 학생은 없었어요.') };
  } catch (e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

// ==========================================
// [전체 로그] 체크한 기록 한 번에 삭제 (선생님)
//  items: [{rowNo, sno, memo}] — 그사이 기록이 바뀌어 번호가 어긋나면 그 기록은 건너뜀
//  하나씩 지울 때(deleteActivityLog)처럼 그 거래만큼 카드 잔액을 되돌림
// ==========================================
function bulkDeleteActivityLogs(classCode, itemsJson) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var items = typeof itemsJson === 'string' ? JSON.parse(itemsJson || '[]') : (itemsJson || []);
    if (!Array.isArray(items) || !items.length) return { success: false, msg: '지울 기록을 골라 주세요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode);
    var tSheet = getOrCreateTransSheet(ss), tData = tSheet.getDataRange().getValues();
    var stuSheet = getOrCreateStudentsSheet(ss), stuData = stuSheet.getDataRange().getValues();
    var stuRow = {}, card = {};
    for (var k = 1; k < stuData.length; k++) if (cleanText(stuData[k][0]) === cc) { var no = cleanText(String(stuData[k][1])); stuRow[no] = k + 1; card[no] = Number(stuData[k][4]) || 0; }
    var rows = [], skipped = 0, seen = {}, changed = {}, linked = 0, trBack = 0;
    items.forEach(function (it) {
      var rn = parseInt(it && it.rowNo);
      if (!(rn >= 1 && rn < tData.length) || seen[rn]) { skipped++; return; }
      var row = tData[rn];
      if (cleanText(row[1]) !== cc || cleanText(String(row[2])) !== cleanText(String(it.sno)) || String(row[3] || '') !== String(it.memo == null ? '' : it.memo)) { skipped++; return; }
      if (_txLinkedMsg(row)) { linked++; return; }   // 예금·주식 등과 이어진 기록은 건너뜀 (#78)
      seen[rn] = 1; rows.push(rn); trBack += _txTreasuryBack(ss, cc, row);
      var sno = cleanText(String(row[2])), net = (Number(row[4]) || 0) - (Number(row[5]) || 0);
      if (net && stuRow[sno]) { card[sno] -= net; changed[sno] = 1; }
    });
    if (!rows.length) return { success: false, msg: linked ? '고른 기록이 모두 예금·주식·부동산 등과 이어진 기록이라 여기서 지울 수 없어요. 그 화면에서 취소해 주세요.' : '지울 수 있는 기록이 없어요. 새로고침한 뒤 다시 골라 주세요.' };
    Object.keys(changed).forEach(function (no) { stuSheet.getRange(stuRow[no], 5).setValue(card[no]); });
    rows.sort(function (a, b) { return b - a; }).forEach(function (rn) { tSheet.deleteRow(rn + 1); });
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    return { success: true, deleted: rows.length, skipped: skipped,
             msg: rows.length + '개 기록을 지웠어요.' + (Object.keys(changed).length ? ' 학생 ' + Object.keys(changed).length + '명의 카드 잔액을 되돌렸어요.' : '') +
                  (trBack ? ' 국고에서 ' + trBack.toLocaleString() + ' 머니를 돌려줬어요.' : '') +
                  (linked ? '\n(' + linked + '개는 예금·주식·부동산 등과 이어진 기록이라 건너뛰었어요. 그 화면에서 취소해 주세요.)' : '') +
                  (skipped ? '\n(' + skipped + '개는 그사이 바뀌어 건너뛰었어요.)' : '') };
  } catch (e) { return { success: false, msg: e.message }; }
  finally { lock.releaseLock(); }
}

// ==========================================
// [국민 관리] 체크한 학생들의 이름·직업·접속코드를 한 번에 저장
//  items: [{sno, name, job, code}]  (code가 비었으면 코드는 그대로)
// ==========================================
function bulkUpdateStudents(classCode, itemsJson) {
  try {
    var items = typeof itemsJson === 'string' ? JSON.parse(itemsJson || '[]') : (itemsJson || []);
    if (!Array.isArray(items) || !items.length) return { success: false, msg: '저장할 학생을 골라 주세요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode);
    var sheet = getOrCreateStudentsSheet(ss), data = sheet.getDataRange().getValues();
    var rowOf = {};
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) rowOf[cleanText(String(data[i][1]))] = i;
    var saved = 0, bad = [];
    items.forEach(function (it) {
      var sno = cleanText(String(it && it.sno)), r = rowOf[sno];
      if (r === undefined) { bad.push(sno + '번(학생 없음)'); return; }
      var code = cleanText(String(it.code || '')).toUpperCase();
      if (code && code.length < 4) { bad.push(sno + '번(코드는 4자리 이상)'); return; }
      sheet.getRange(r + 1, 3, 1, 2).setValues([[String(it.name || ''), String(it.job || '')]]);
      if (code) sheet.getRange(r + 1, 8).setValue(code);
      saved++;
    });
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    if (!saved) return { success: false, msg: '저장하지 못했어요.\n' + bad.join(', ') };
    return { success: true, saved: saved, msg: saved + '명의 정보를 저장했어요.' + (bad.length ? '\n저장하지 못한 학생: ' + bad.join(', ') : '') };
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// 📰 학급 경제 뉴스룸 (마스터 → 뉴스룸)
// 학급의 돈·예금·매점·투자 상태를 보고 사이트 안의 계산 규칙("AI 뉴스 엔진")이 매주 뉴스를 만듦 (외부 AI 사용 안 함)
// Newsroom: [0]학급코드 [1]상태JSON { issue, draft(이번 주에 만든 다음 주 전망), announced(공표한 전망), active(지금 적용 중), snaps(주별 기록), history }
// 공표하면 고른 적용 날짜(기본: 다음 주 월요일) 0시에 active가 됨. 원래 값은 그대로 두고 active.effects(%)를 덮어씌워 계산함 → 해제하면 원래 값으로 돌아감
// ==========================================
function _newsLoad(classCode) {
  var cc = cleanText(classCode), sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Newsroom'), state = null;
  if (sheet) {
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { try { state = JSON.parse(String(data[i][1] || '')); } catch (e) { state = null; } break; }
  }
  state = state || { issue: 0, draft: null, active: null, snaps: [], history: [] };
  // 공표한 전망은 적용일 0시(기본: 다음 주 월요일)가 되면 저절로 실현됨 (저장은 다음에 상태를 저장할 때 함께)
  if (state.announced && Date.now() >= state.announced.effectiveAt) { state.active = state.announced; state.announced = null; }
  // 끝나는 날(endAt = 마지막 날 다음 날 0시)이 지나면 저절로 해제 → 원래 값으로
  if (state.active && state.active.endAt && Date.now() >= state.active.endAt) state.active = null;
  return state;
}
function _newsSave(classCode, state) {
  var cc = cleanText(classCode), ss = SpreadsheetApp.getActiveSpreadsheet(), sheet = ss.getSheetByName('Newsroom');
  if (!sheet) { sheet = ss.insertSheet('Newsroom'); sheet.appendRow(['학급코드', '상태JSON']); }
  var data = sheet.getDataRange().getValues(), json = JSON.stringify(state);
  for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { sheet.getRange(i + 1, 2).setValue(json); return; }
  sheet.appendRow([cc, json]);
}
// 지금 적용 중인 소식의 변동 % (없으면 모두 0)
var NEWS_MAX_PCT = 5;                                   // 뉴스 한 번에 바뀌는 폭: -5% ~ +5% (학급 운영이 흔들리지 않게)
function _newsCap(v) { v = Number(v) || 0; return Math.max(-NEWS_MAX_PCT, Math.min(NEWS_MAX_PCT, v)); }
function _newsEffects(classCode) {
  var a = _newsLoad(classCode).active, e = (a && a.effects) || {};
  return { rate: _newsCap(e.rate), price: _newsCap(e.price), rent: _newsCap(e.rent), estate: _newsCap(e.estate) };
}
function _newsPrice(base, pct) { return (pct && base > 0) ? Math.max(1, Math.round(base * (1 + pct / 100))) : base; }
function _newsRate(base, pct) { return (pct && base > 0) ? Math.max(0.1, Math.round(base * (100 + pct) / 10) / 10) : base; }
// 은행 이자율에 적용 중인 소식을 덮어씌움. 원래 이자율은 base에 남김
function _newsBankRates(classCode, r) {
  var pct = _newsEffects(classCode).rate;
  r.base = { r1: r.r1, r2: r.r2, r3: r.r3, r4: r.r4 };
  r.newsPct = pct;
  ['r1', 'r2', 'r3', 'r4'].forEach(function (k) { r[k] = _newsRate(r[k], pct); });
  return r;
}

function _newsYmd(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : String(v || '').slice(0, 10); }
function _newsDay(offset) { return Utilities.formatDate(new Date(Date.now() + offset * 86400000), 'Asia/Seoul', 'yyyy-MM-dd'); }
function _newsNextMonday() {                            // 다음 주 월요일 0시 (한국 시간)
  var p = _newsWeek().split('-');
  return Date.UTC(+p[0], +p[1] - 1, +p[2] + 7) - KST_MS;
}
function _newsWeek() {                                  // 이번 주 월요일 (한국 시간)
  var k = new Date(Date.now() + KST_MS);
  return _newsDay(-((k.getUTCDay() + 6) % 7));
}

// 학급 경제 상태 모으기 (선생님 0번 계정은 빼고 학생만)
function _newsStats(classCode) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode);
  var st = { count: 0, card: 0, bank: 0, stock: 0, rich: 0 };
  var stockMap = _stockValueMap(cc), students = {};
  getOrCreateStudentsSheet(ss).getDataRange().getValues().forEach(function (r, i) {
    var sno = cleanText(String(r[1]));
    if (!i || cleanText(r[0]) !== cc || sno === '0') return;
    students[sno] = true;
    st.count++; st.card += Number(r[4]) || 0; st.bank += Number(r[5]) || 0; st.stock += stockMap[sno] || 0;
    if ((Number(r[4]) || 0) >= WS_INFLATION_LINE) st.rich++;
  });
  st.total = st.card + st.bank + st.stock;
  st.avg = st.count ? Math.round(st.total / st.count) : 0;

  var from = _newsDay(-6), before = _newsDay(-13);      // 최근 7일 / 그 앞 7일
  st.newDep = 0; st.newDepAmt = 0; st.early = 0; st.buyAmt = 0; st.sellAmt = 0;
  getOrCreateTransSheet(ss).getDataRange().getValues().forEach(function (r, i) {
    if (!i || cleanText(r[1]) !== cc || !students[cleanText(String(r[2]))] || _newsYmd(r[0]) < from) return;
    var type = String(r[7]);
    if (type === '예금가입') { st.newDep++; st.newDepAmt += Number(r[5]) || 0; }
    else if (type === '예금중도해지') st.early++;
    else if (type === '주식매수') st.buyAmt += Number(r[5]) || 0;
    else if (type === '주식매도') st.sellAmt += Number(r[4]) || 0;
  });
  st.activeDep = 0;
  getOrCreateDepositsSheet(ss).getDataRange().getValues().forEach(function (r, i) {
    if (i && cleanText(r[0]) === cc && cleanText(r[7]) === '활성') st.activeDep++;
  });

  st.sold = 0; st.soldAmt = 0; st.soldBefore = 0;
  var by = {};
  getOrCreateWholesaleSalesSheet(ss).getDataRange().getValues().forEach(function (r, i) {
    if (!i || cleanText(r[0]) !== cc) return;
    var d = _newsYmd(r[9]), q = Number(r[6]) || 0;
    if (d >= from) { st.sold += q; st.soldAmt += Number(r[7]) || 0; by[String(r[4])] = (by[String(r[4])] || 0) + q; }
    else if (d >= before) st.soldBefore += q;
  });
  st.top = Object.keys(by).map(function (n) { return { name: n, qty: by[n] }; }).sort(function (a, b) { return b.qty - a.qty; }).slice(0, 3);
  var prices = [], out = 0;
  getOrCreateWholesaleItemsSheet(ss).getDataRange().getValues().forEach(function (r, i) {
    if (!i || cleanText(r[0]) !== cc) return;
    prices.push(Number(r[3]) || 0); if ((Number(r[4]) || 0) <= 0) out++;
  });
  st.items = prices.length; st.soldOut = out;
  st.avgPrice = prices.length ? Math.round(prices.reduce(function (a, b) { return a + b; }, 0) / prices.length) : 0;

  st.estates = 0;
  getOrCreateRealEstateSheet(ss).getDataRange().getValues().forEach(function (r, i) { if (i && cleanText(r[0]) === cc) st.estates++; });

  var weekAgo = Date.now() - 7 * 86400000, pcts = [];
  st.stocks = _stockLoad(cc).stocks.map(function (s) {
    var h = s.history || [s.price], t = _stockTimesOf(s), k = h.length - 1;
    while (k > 0 && t[k] && t[k] > weekAgo) k--;        // 7일 전 가격
    var pct = h[k] ? Math.round((s.price - h[k]) / h[k] * 1000) / 10 : 0;
    pcts.push(pct);
    return { name: s.name, emoji: s.emoji, price: s.price, pct: pct };
  });
  st.stockPct = pcts.length ? Math.round(pcts.reduce(function (a, b) { return a + b; }, 0) / pcts.length * 10) / 10 : 0;
  return st;
}

function _newsClamp(v, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(v))); }
function _newsPick(list, avoid) {
  var l = list.filter(function (x) { return x !== avoid; });
  if (!l.length) l = list;
  return l[Math.floor(Math.random() * l.length)];
}
function _newsFill(text, map) { return text.replace(/\{(\w+)\}/g, function (m, k) { return map[k] !== undefined ? map[k] : m; }); }

// 상태 → 점수 (-2 아주 적음 ~ +2 아주 많음)
function _newsScores(st, prev) {
  var z = { M: 0, B: 0, S: 0, I: 0 };
  if (!st.total) return z;
  var cash = st.card / st.total, bank = st.bank / st.total, inv = st.stock / st.total;
  if (prev && prev.avg > 0) {
    var g = (st.avg - prev.avg) / prev.avg * 100;
    st.growth = Math.round(g * 10) / 10;
    z.M += g >= 25 ? 2 : g >= 10 ? 1 : g <= -25 ? -2 : g <= -10 ? -1 : 0;
  }
  if (st.avgPrice) { var power = st.card / st.count / st.avgPrice; z.M += power >= 20 ? 1 : power <= 3 ? -1 : 0; }
  if (st.rich / st.count >= 0.3) z.M += 1;
  z.M += cash >= 0.7 ? 1 : cash <= 0.25 ? -1 : 0;
  z.B = bank >= 0.5 ? 2 : bank >= 0.35 ? 1 : bank <= 0.05 ? -2 : bank <= 0.15 ? -1 : 0;
  if (st.soldBefore > 0) {
    var s = (st.sold - st.soldBefore) / st.soldBefore * 100;
    z.S = s >= 80 ? 2 : s >= 30 ? 1 : s <= -80 ? -2 : s <= -30 ? -1 : 0;
  } else if (st.items) { var per = st.sold / st.count; z.S = per >= 2 ? 2 : per >= 1 ? 1 : st.sold === 0 ? -2 : per < 0.3 ? -1 : 0; }
  z.I = inv >= 0.4 ? 2 : inv >= 0.25 ? 1 : inv <= 0.03 ? -1 : 0;
  z.M = _newsClamp(z.M, -2, 2);
  return z;
}

var NEWS_CATS = {
  money: { emoji: '💸', tag: '돈이 넘쳐요', titles: ['주머니 두둑! 우리 반에 돈이 넘친다', '돈이 많아진 교실, 물건값이 들썩들썩', '“사고 싶은 건 많은데…” 넘치는 돈, 커지는 물가 걱정'],
    leads: ['요즘 우리 반 친구들의 손에 돈이 많아졌어요. 돈이 흔해지면 물건을 사려는 사람이 늘고, 물건값이 오르기 쉬워요.', '친구들이 가진 돈이 많아졌습니다. 같은 물건을 사려는 사람이 많아지면 값이 오를 수 있어요.'],
    world: '실제 사회에서도 시중에 돈이 많이 풀리면 물건값이 전체적으로 오르는데, 이것을 “인플레이션”이라고 해요. 이럴 때 한국은행은 기준금리를 올려 사람들이 돈을 쓰기보다 저축하게 만듭니다.',
    tips: ['꼭 필요한 물건과 갖고 싶은 물건을 나눠서 적어 봐요.', '값이 더 오르기 전이라고 서둘러 사지 말고, 정말 필요한지 하루만 더 생각해요.'] },
  tight: { emoji: '🪙', tag: '돈이 귀해요', titles: ['지갑이 얇아졌다! 아껴 쓰기 나선 우리 반', '돈이 귀해진 교실, 알뜰 소비가 대세', '“한 번 더 생각하고 사자” 조용해진 교실 경제'],
    leads: ['우리 반 친구들이 가진 돈이 줄었어요. 돈이 귀해지면 물건을 덜 사게 되고, 가게는 값을 내려서라도 팔고 싶어 해요.', '쓸 수 있는 돈이 넉넉하지 않은 한 주입니다. 모두가 지갑을 닫으면 가게도 어려워질 수 있어요.'],
    world: '실제 사회에서 사람들이 돈을 쓰지 않아 물건이 안 팔리고 값이 내려가는 것을 “경기 침체”라고 해요. 이럴 때 한국은행은 기준금리를 내려서 돈이 다시 돌게 합니다.',
    tips: ['일자리(직업)와 과제에 집중해서 수입을 늘려 봐요.', '이번 주에 꼭 써야 할 돈부터 순서를 정해요.'] },
  saving: { emoji: '🏦', tag: '저축 열풍', titles: ['은행이 꽉 찼다! 저축 열풍 부는 우리 반', '너도나도 예금, 은행 금고가 빵빵', '“맡길 사람은 많은데…” 은행의 행복한 고민'],
    leads: ['은행에 돈을 맡긴 친구들이 아주 많아졌어요. 맡기려는 돈이 넘치면 은행은 이자를 많이 주지 않아도 됩니다.', '예금이 크게 늘었습니다. 은행은 이미 돈이 충분해서 이자를 높게 줄 필요가 줄었어요.'],
    world: '실제 사회에서도 은행에 돈이 많이 몰리면 예금 이자가 내려가요. 사람들이 저축만 하고 돈을 쓰지 않으면 가게와 회사가 어려워져서, 이자를 내려 소비와 투자를 돕기도 합니다.',
    tips: ['이자가 내려갔다면 예금 기간을 어떻게 고를지 다시 계산해 봐요.', '저축, 소비, 투자를 골고루 나누는 것도 좋은 방법이에요.'] },
  nosave: { emoji: '🐷', tag: '저축이 필요해요', titles: ['은행 금고가 텅텅! 예금 손님을 찾습니다', '저축을 잊은 교실, 은행이 나섰다', '“이자 더 드려요” 예금 손님 모시기 경쟁'],
    leads: ['은행에 맡긴 돈이 아주 적어요. 은행은 손님을 모으려고 이자를 더 주겠다고 합니다.', '우리 반 돈이 대부분 은행 밖에 있습니다. 은행은 더 좋은 이자로 친구들을 부르고 있어요.'],
    world: '실제 은행도 맡긴 돈이 부족하면 “특판 예금”처럼 이자를 높인 상품을 내놓아요. 은행은 그 돈을 필요한 사람과 회사에 빌려주기 때문에 예금이 꼭 필요합니다.',
    tips: ['당장 쓰지 않을 돈은 예금하면 이자를 받을 수 있어요.', '만기까지 기다릴 수 있는 금액만 맡겨요. 중도 해지하면 신용점수가 내려가요.'] },
  boom: { emoji: '🛒', tag: '매점이 북적북적', titles: ['매점에 줄이 길다! 소비 열기 후끈', '없어서 못 판다! 매점 대박 행진', '장바구니가 꽉꽉, 우리 반 소비 폭발'],
    leads: ['이번 주 매점이 아주 바빴어요. 찾는 사람이 많은데 물건 수는 정해져 있으면 값이 오르게 됩니다.', '매점 물건이 빠르게 팔리고 있습니다. 인기가 많은 물건은 값이 오르기 쉬워요.'],
    world: '실제 시장에서도 사려는 양(수요)이 팔려는 양(공급)보다 많으면 값이 올라요. 인기 장난감이나 명절 과일값이 오르는 것도 같은 까닭이에요.',
    tips: ['사기 전에 매점 시세표에서 값을 견주어 봐요.', '친구들이 산다고 따라 사지 않아도 괜찮아요.'] },
  slump: { emoji: '🍂', tag: '매점이 한산해요', titles: ['썰렁한 매점, 손님을 기다립니다', '“값을 내려야 하나…” 고민에 빠진 매점', '소비가 꽁꽁! 조용해진 매점 골목'],
    leads: ['이번 주에는 매점을 찾는 친구가 줄었어요. 물건이 안 팔리면 가게는 값을 내려 손님을 부르려고 합니다.', '매점 판매가 눈에 띄게 줄었습니다. 돈이 돌지 않으면 물건을 파는 친구들의 수입도 줄어요.'],
    world: '실제 가게도 손님이 줄면 할인 행사를 해요. 나라에서는 소비 쿠폰을 나눠 주거나 금리를 내려서 사람들이 다시 돈을 쓰도록 돕기도 합니다.',
    tips: ['필요했던 물건이 있다면 값이 내린 지금이 좋은 기회예요.', '도매상인이라면 친구들이 좋아할 새 상품을 찾아봐요.'] },
  invest: { emoji: '📈', tag: '투자 열풍', titles: ['너도나도 주식! 투자 열풍 부는 교실', '증권회사에 몰린 돈, 괜찮을까?', '“오를까 내릴까” 온 교실이 주식 이야기'],
    leads: ['우리 반 돈이 주식으로 많이 몰렸어요. 투자는 이익을 볼 수도 있지만 손해를 볼 수도 있습니다.', '주식에 들어간 돈이 크게 늘었습니다. 한쪽으로 돈이 몰리면 값이 실제 가치보다 부풀 수 있어요.'],
    world: '실제 사회에서도 투자에 돈이 너무 몰려 값이 부풀어 오르는 것을 “거품(버블)”이라고 해요. 그래서 전문가들은 한 곳에 모두 넣지 말고 나눠서 투자하라고 말합니다.',
    tips: ['한 종목에 모두 넣지 말고 나눠서 투자해요.', '잃어도 괜찮은 만큼만 투자하고 나머지는 예금해요.'] },
  stable: { emoji: '⚖️', tag: '안정된 한 주', titles: ['고르게 돌아가는 우리 반 경제', '저축도 소비도 알맞게! 균형 잡힌 한 주', '큰 바람 없이 잔잔한 교실 경제'],
    leads: ['이번 주 우리 반 경제는 크게 치우치지 않았어요. 돈이 저축과 소비, 투자로 알맞게 나뉘어 있습니다.', '큰 변화 없이 안정된 한 주입니다. 이런 때일수록 다음 목표를 세우기 좋아요.'],
    world: '실제 사회에서도 물가가 천천히, 조금씩 움직이는 것이 가장 건강한 경제예요. 한국은행은 물가가 1년에 2% 정도 오르는 것을 목표로 삼고 있습니다.',
    tips: ['한 달 뒤에 하고 싶은 일을 정하고 저축 계획을 세워요.', '수입과 지출을 적어 보고 줄일 수 있는 곳을 찾아봐요.'] }
};
// 실제 사회의 계절 소식 (1월~12월): 매점 물가에 아주 조금 반영
var NEWS_SEASONS = [
  ['새해가 되면 세뱃돈과 새 다짐으로 저축하는 사람이 늘어요.', 0], ['졸업과 설 무렵에는 꽃과 선물을 찾는 사람이 많아져요.', 2], ['새 학기가 시작되면 학용품을 사는 사람이 늘어 값이 오르기 쉬워요.', 2],
  ['봄나들이 철에는 간식과 도시락 재료가 잘 팔려요.', 1], ['가정의 달 5월에는 선물을 사는 사람이 많아요.', 2], ['초여름에는 햇과일과 채소가 많이 나와 값이 안정돼요.', -1],
  ['여름 휴가철에는 얼음과 아이스크림, 숙박 값이 올라요.', 2], ['무더위에는 전기를 많이 써서 생활비가 늘어요.', 1], ['추석 무렵에는 과일과 선물 값이 올라요.', 2],
  ['가을걷이 철에는 쌀과 과일이 많이 나와 값이 내려가요.', -2], ['김장철에는 배추와 무를 찾는 집이 늘어 채솟값이 움직여요.', 1], ['연말에는 선물과 모임으로 소비가 늘어요.', 2]
];
var NEWS_WHY = {
  rate: { 'M+': '친구들 손에 돈이 많아서, 저축하도록 이자를 올릴 예정이에요.', 'M-': '돈이 잘 돌지 않아서, 쓰고 투자하도록 이자를 내릴 예정이에요.', 'B-': '은행에 돈이 너무 많이 모여서 이자를 내릴 예정이에요.', 'B+': '은행에 맡긴 돈이 적어서, 손님을 모으려고 이자를 올릴 예정이에요.',
    'S+': '소비가 너무 뜨거워서, 식히려고 이자를 올릴 예정이에요.', 'S-': '매점이 한산해서, 돈을 쓰도록 이자를 내릴 예정이에요.', 'I+': '투자로 돈이 몰려서, 은행도 손님을 붙잡으려고 이자를 올릴 예정이에요.', 'I-': '투자가 조용해서 은행도 이자를 조금 내릴 예정이에요.' },
  price: { 'M+': '쓸 돈이 많아져서 물건값이 오를 예정이에요.', 'M-': '쓸 돈이 줄어서 물건값이 내릴 예정이에요.', 'B-': '돈이 은행에 묶여 있어서 물건값이 내릴 예정이에요.', 'B+': '저축보다 소비에 돈이 몰려서 물건값이 오를 예정이에요.',
    'S+': '찾는 사람이 많아서 물건값이 오를 예정이에요.', 'S-': '물건이 잘 안 팔려서 값을 내릴 예정이에요.', 'N+': '계절 영향으로 물건값이 조금 오를 예정이에요.', 'N-': '계절 영향으로 물건값이 조금 내릴 예정이에요.' },
  estate: { 'M+': '돈이 많아져서 자리를 사려는 친구가 늘어날 거예요.', 'M-': '돈이 귀해져서 자리를 사려는 친구가 줄어들 거예요.', 'I+': '투자 열기가 부동산까지 번질 거예요.', 'I-': '투자가 조용해서 자리 값도 내려갈 거예요.', 'R-': '이자가 오르면 자리보다 예금을 고르는 친구가 늘어날 거예요.', 'R+': '이자가 내리면 예금 대신 자리를 사려는 친구가 늘어날 거예요.' }
};
function _newsSum(kind, parts, lo, hi) {                // 영향들을 더하고, 가장 큰 이유 한 가지를 고름
  var sum = 0; Object.keys(parts).forEach(function (k) { sum += parts[k]; });
  var v = _newsClamp(sum, lo, hi), best = '', size = 0;
  Object.keys(parts).forEach(function (k) {
    if (v !== 0 && parts[k] * v > 0 && Math.abs(parts[k]) > size && NEWS_WHY[kind][k + (v > 0 ? '+' : '-')]) { size = Math.abs(parts[k]); best = NEWS_WHY[kind][k + (v > 0 ? '+' : '-')]; }
  });
  return { v: v, why: v === 0 ? '큰 변화가 없어서 지금처럼 둘 예정이에요.' : (best || '시장 분위기에 따라 조금 움직일 예정이에요.') };
}
// "12월 1일(월)부터 예금 이자율은 20% 오르고, 매점 물가는 12% 오를 예정이에요."
function _newsDayLabel(ms) {                            // "11월 30일(월)" (한국 시간)
  var k = new Date(ms + KST_MS);
  return (k.getUTCMonth() + 1) + '월 ' + k.getUTCDate() + '일(' + '일월화수목금토'.charAt(k.getUTCDay()) + ')';
}
// 뉴스의 변동 %로 전망 문장 만들기 (적용 날짜를 바꾸면 다시 만듦)
function _newsForecastOf(n, ms) {
  var e = n.effects || {};
  return _newsForecast(new Date(ms + KST_MS), [['예금 이자율은', e.rate], ['매점 물가는', e.price]].concat(n.estates ? [['자리 매매가는', e.estate], ['자리 임대료는', e.rent]] : []), n.endAt);
}
// endAt(마지막 날 다음 날 0시)이 있으면 "12월 7일(월)부터 12월 11일(금)까지"
function _newsForecast(next, list, endAt) {
  var when = _newsDayLabel(next.getTime() - KST_MS) + '부터 ' + (endAt ? _newsDayLabel(endAt - 86400000) + '까지 ' : '');
  var moves = list.filter(function (x) { return x[1]; });
  if (!moves.length) return '그래서 ' + when + '예금 이자율과 물가는 지금처럼 그대로일 예정이에요.';
  return '그래서 ' + when + moves.map(function (x, i) {
    var up = x[1] > 0, last = i === moves.length - 1;
    return x[0] + ' ' + Math.abs(x[1]) + '% ' + (last ? (up ? '오를 예정이에요.' : '내릴 예정이에요.') : (up ? '오르고' : '내리고'));
  }).join(', ');
}

function _newsBuild(classCode, state) {
  var st = _newsStats(classCode), week = _newsWeek();
  var prev = null;
  (state.snaps || []).forEach(function (s) { if (s.week < week) prev = s; });
  var z = _newsScores(st, prev);
  var nextAt = _newsNextMonday(), next = new Date(nextAt + KST_MS);
  var season = NEWS_SEASONS[next.getUTCMonth()], live = st.total > 0;   // 다음 주의 계절
  // 영향 계산: 돈이 많으면 이자↑ 물가↑, 예금이 너무 많으면 이자↓, 이자가 오르면 집값↓
  // 모든 변동은 -5% ~ +5% 안에서만 (NEWS_MAX_PCT)
  var X = NEWS_MAX_PCT;
  var rate = _newsSum('rate', { M: 1.25 * z.M, B: -1.5 * z.B, S: 0.5 * z.S, I: 0.4 * z.I, X: live ? Math.random() - 0.5 : 0 }, -X, X);
  var price = _newsSum('price', { M: 1.2 * z.M, B: -0.5 * z.B, S: 0.9 * z.S, N: live ? season[1] * 0.5 : 0, X: live ? Math.random() * 0.6 - 0.3 : 0 }, -X, X);
  var estate = _newsSum('estate', { M: 0.8 * z.M, I: 0.6 * z.I, R: -0.25 * rate.v }, -X, X);
  var rent = _newsClamp(price.v * 0.6, -X, X);

  var weight = [['money', z.M * 1.1], ['tight', -z.M], ['saving', z.B * 1.2], ['nosave', -z.B * 0.9], ['boom', z.S], ['slump', -z.S * 0.95], ['invest', z.I * 1.15]]
    .sort(function (a, b) { return b[1] - a[1]; })[0];
  var key = weight[1] >= 0.9 ? weight[0] : 'stable', cat = NEWS_CATS[key];
  var last = state.draft && state.draft.title;
  var won = function (n) { return Math.round(n).toLocaleString() + ' 머니'; };
  var ratio = function (n) { return st.total ? Math.round(n / st.total * 100) : 0; };
  var word = function (n, names) { return names[n + 2]; };

  var signals = [
    { key: 'M', icon: '💰', name: '학급 총 자산', value: won(st.total), sub: '한 사람 평균 ' + won(st.avg) + (st.growth !== undefined ? ' · 지난번보다 ' + (st.growth > 0 ? '+' : '') + st.growth + '%' : ''), score: z.M, word: word(z.M, ['돈이 아주 귀함', '돈이 귀함', '알맞음', '돈이 많음', '돈이 아주 많음']) },
    { key: 'B', icon: '🏦', name: '은행 예금', value: won(st.bank), sub: '전체의 ' + ratio(st.bank) + '% · 최근 7일 새 예금 ' + st.newDep + '건', score: z.B, word: word(z.B, ['아주 적음', '적음', '알맞음', '많음', '너무 많음']) },
    { key: 'S', icon: '🛒', name: '매점 구매', value: st.sold + '개', sub: '최근 7일 ' + won(st.soldAmt) + ' · 그 전 7일 ' + st.soldBefore + '개', score: z.S, word: word(z.S, ['꽁꽁 얼었음', '한산함', '알맞음', '북적임', '아주 뜨거움']) },
    { key: 'I', icon: '📈', name: '투자(주식)', value: won(st.stock), sub: '전체의 ' + ratio(st.stock) + '% · 평균 주가 ' + (st.stockPct > 0 ? '+' : '') + st.stockPct + '%', score: z.I, word: word(z.I, ['아주 조용함', '조용함', '알맞음', '활발함', '열풍']) }
  ];
  var top = st.top.length ? '가장 인기 있는 물건은 ' + st.top[0].name + '(' + st.top[0].qty + '개)였어요.' : '';
  var best = st.stocks.slice().sort(function (a, b) { return b.pct - a.pct; })[0];
  var articles = [
    { icon: '💰', title: '이번 주 우리 반 살림', text: '친구 ' + st.count + '명이 가진 돈은 모두 ' + won(st.total) + '예요. 한 사람 평균은 ' + won(st.avg) + (st.growth === undefined ? '입니다.' : '로, 지난번보다 ' + (st.growth > 0 ? st.growth + '% 늘었어요.' : st.growth < 0 ? Math.abs(st.growth) + '% 줄었어요.' : '그대로예요.')) },
    { icon: '🏦', title: '이번 주 은행', text: '은행에는 ' + won(st.bank) + '가 들어 있어요(전체의 ' + ratio(st.bank) + '%). 최근 7일 동안 새 예금 ' + st.newDep + '건, 중도 해지 ' + st.early + '건이 있었어요.' },
    { icon: '🛒', title: '이번 주 매점', text: st.items ? '최근 7일 동안 물건 ' + st.sold + '개가 팔렸어요. ' + top + (st.soldOut ? ' 다 팔린 물건도 ' + st.soldOut + '가지 있어요.' : '') : '아직 매점에 등록된 물건이 없어요.' },
    { icon: '📈', title: '이번 주 증권', text: '친구들이 가진 주식은 ' + won(st.stock) + '어치예요. ' + (best && best.pct !== 0 ? '최근 7일 동안 ' + best.emoji + ' ' + best.name + ' 주가가 ' + (best.pct > 0 ? best.pct + '% 올랐어요.' : Math.abs(best.pct) + '% 내렸어요.') : '최근 7일 동안 주가는 크게 움직이지 않았어요.') }
  ];
  var b = getBankSettings(classCode);
  if (!b.success) throw new Error(b.msg);
  return {
    id: 'NW_' + Date.now() + '_' + Math.floor(Math.random() * 1000), week: week, createdAt: Date.now(), issue: state.issue || 1,
    category: key, emoji: cat.emoji, tag: cat.tag, title: _newsPick(cat.titles, last), lead: _newsPick(cat.leads),
    articles: articles, world: cat.world, season: season[0], tips: cat.tips, signals: signals,
    effects: { rate: rate.v, price: price.v, rent: rent, estate: estate.v },
    forecast: _newsForecast(next, [['예금 이자율은', rate.v], ['매점 물가는', price.v]].concat(st.estates ? [['자리 매매가는', estate.v], ['자리 임대료는', rent]] : [])),
    effectiveAt: nextAt,
    why: { rate: rate.why, price: price.why, rent: rent === 0 ? '큰 변화가 없어서 지금처럼 둘 예정이에요.' : '물가를 따라 자리 임대료도 함께 ' + (rent > 0 ? '오를 예정이에요.' : '내릴 예정이에요.'), estate: estate.why },
    baseRates: b.base, share: { card: ratio(st.card), bank: ratio(st.bank), stock: st.total ? 100 - ratio(st.card) - ratio(st.bank) : 0 },
    top: st.top, stocks: st.stocks, estates: st.estates, snap: { week: week, avg: st.avg, total: st.total }
  };
}
function _newsMakeDraft(classCode, state) {
  var week = _newsWeek();
  if (!state.draft || state.draft.week !== week) state.issue = (state.issue || 0) + 1;
  var d = _newsBuild(classCode, state);
  d.anchor = state.anchor || null;   // 새 뉴스도 지금 정해 둔 앵커 그대로
  state.draft = d;
  state.snaps = (state.snaps || []).filter(function (s) { return s.week !== week; }).concat([d.snap]).slice(-12);
  _newsSave(classCode, state);
}
function _newsView(classCode, state, msg) {
  var cc = cleanText(classCode), name = '';
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Classes');
  if (sheet) sheet.getDataRange().getValues().forEach(function (r, i) { if (i && cleanText(r[1]) === cc) name = String(r[0] || ''); });
  // 이자율 그림은 지금의 원래 이자율로 (선생님이 그사이 바꿨을 수 있음)
  var b = getBankSettings(classCode);
  [state.draft, state.announced, state.active].forEach(function (n) { if (n && b.success) n.baseRates = b.base; });
  // 적용 날짜가 생기기 전(2026-11-26 이전)에 만든 뉴스는 날짜와 전망 문장을 채워 줌
  [state.draft, state.announced, state.active].concat(state.history || []).forEach(function (n) {
    if (!n) return;
    if (!n.effectiveAt) n.effectiveAt = n.appliedAt || _newsNextMonday();
    // 폭을 줄이기 전(±40%)에 만든 뉴스도 -5% ~ +5%로 맞춰 보여 줌 (실제 적용도 _newsEffects에서 같은 폭)
    var e = n.effects || {}, big = ['rate', 'price', 'rent', 'estate'].some(function (k) { return Math.abs(Number(e[k]) || 0) > NEWS_MAX_PCT; });
    if (big) { ['rate', 'price', 'rent', 'estate'].forEach(function (k) { if (k in e) e[k] = _newsCap(e[k]); }); n.forecast = _newsForecastOf(n, n.effectiveAt); }
    if (!n.forecast) n.forecast = _newsForecastOf(n, n.effectiveAt);
    if (!n.announcedAt) n.announcedAt = n.appliedAt || n.createdAt;
  });
  return { success: true, msg: msg || '', className: name, draft: state.draft, announced: state.announced || null, active: state.active, history: state.history || [] };
}

// 학생 화면용 — 공표한 전망과 지금 적용 중인 소식만 돌려줌 (공표 전 뉴스는 보여 주지 않음)
function getActiveNews(classCode) {
  try {
    var v = _newsView(classCode, _newsLoad(classCode));
    return { success: true, className: v.className, announced: v.announced, active: v.active };
  } catch (e) { return { success: false, msg: e.message }; }
}
// 뉴스룸 열기 — 이번 주 뉴스가 아직 없으면 자동으로 만듦
function getNewsroom(classCode) {
  try {
    var state = _newsLoad(classCode);
    if (!state.draft || state.draft.week !== _newsWeek()) _newsMakeDraft(classCode, state);
    var v = _newsView(classCode, state);
    v.students = _newsStudents(classCode);
    return v;
  } catch (e) { return { success: false, msg: e.message }; }
}
// 🎤 뉴스 앵커 후보: 우리 반 학생 번호 · 이름 · 지금 아바타
function _newsStudents(classCode) {
  var cc = cleanText(classCode), ss = SpreadsheetApp.getActiveSpreadsheet(), shop = _avatarShopMap(ss, cc), av = {};
  getOrCreateAvatarsSheet(ss).getDataRange().getValues().forEach(function (r, i) {
    if (i && cleanText(r[0]) === cc) av[String(r[1])] = _cleanEquipped(_parseJson(r[2], {}), _parseJson(r[3], []), shop);
  });
  return getOrCreateStudentsSheet(ss).getDataRange().getValues()
    .filter(function (r, i) { return i && cleanText(r[0]) === cc; })
    .map(function (r) { var s = String(r[1]); return { sno: s, name: String(r[2] || ''), eq: av[s] || AVATAR_DEFAULT }; })
    .sort(function (a, b) { return (Number(a.sno) || 0) - (Number(b.sno) || 0); });
}
// 🎤 이번 주 뉴스 앵커 정하기 — 고른 순간의 아바타와 이름을 이번 전망(공표 전·공표한 것)에 넣음. sno를 비우면 기본 앵커
function setNewsAnchor(classCode, sno) {
  try {
    var state = _newsLoad(classCode), list = _newsStudents(classCode), a = null;
    if (sno !== '' && sno != null) {
      var s = list.filter(function (x) { return x.sno === String(sno); })[0];
      if (!s) return { success: false, msg: '그 학생을 찾지 못했어요. 화면을 다시 열어 주세요.' };
      a = { sno: s.sno, name: s.name, eq: s.eq };
    }
    state.anchor = a;
    var ids = {};
    [state.draft, state.announced].forEach(function (n) { if (n) ids[n.id] = 1; });
    [state.draft, state.announced].concat(state.history || []).forEach(function (n) { if (n && ids[n.id]) n.anchor = a; });
    _newsSave(classCode, state);
    var v = _newsView(classCode, state, a ? a.name + ' 학생을 이번 주 뉴스 앵커로 정했어요!' : '기본 앵커로 바꿨어요.');
    v.students = list;
    return v;
  } catch (e) { return { success: false, msg: e.message }; }
}
function generateNews(classCode) {
  try {
    var state = _newsLoad(classCode);
    _newsMakeDraft(classCode, state);
    return _newsView(classCode, state, 'AI가 지금 학급 상태로 새 뉴스를 만들었어요.');
  } catch (e) { return { success: false, msg: e.message }; }
}
// 다음 주 전망 공표 — 시작 날 0시에 저절로 적용, endYmd 다음 날 0시에 저절로 해제 (_newsLoad)
// ymd: 적용할 날짜 'yyyy-MM-dd' (그날 0시, 한국 시간). 비우면 다음 주 월요일
function announceNews(classCode, newsId, ymd, endYmd) {
  try {
    var state = _newsLoad(classCode);
    if (!state.draft || state.draft.id !== newsId) return { success: false, msg: '그사이 뉴스가 새로 만들어졌어요. 화면을 다시 열어 확인해 주세요.' };
    var at = _newsNextMonday(), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    if (m) at = Date.UTC(+m[1], +m[2] - 1, +m[3]) - KST_MS;
    else if (ymd) return { success: false, msg: '적용 날짜를 달력에서 골라 주세요.' };
    if (at <= Date.now()) return { success: false, msg: '적용 날짜는 내일부터 고를 수 있어요. (미리 알려 주는 전망이라서요)' };
    if (at > Date.now() + 90 * 86400000) return { success: false, msg: '적용 날짜는 90일 안으로 골라 주세요.' };
    // 끝나는 날: 그날까지 적용(다음 날 0시에 해제). 비우면 해제할 때까지 계속
    var endAt = 0, me = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(endYmd || ''));
    if (me) endAt = Date.UTC(+me[1], +me[2] - 1, +me[3] + 1) - KST_MS;
    else if (endYmd) return { success: false, msg: '끝나는 날짜를 달력에서 골라 주세요.' };
    if (endAt && endAt <= at) return { success: false, msg: '끝나는 날짜는 시작 날짜와 같거나 그 뒤여야 해요.' };
    if (endAt && endAt - at > 60 * 86400000) return { success: false, msg: '적용 기간은 60일까지 정할 수 있어요.' };
    state.draft.announcedAt = Date.now();
    state.draft.effectiveAt = at;
    state.draft.endAt = endAt || 0;
    state.draft.forecast = _newsForecastOf(state.draft, at);
    state.announced = state.draft;
    state.history = [state.draft].concat((state.history || []).filter(function (h) { return h.id !== newsId; })).slice(0, 10);
    _newsSave(classCode, state);
    return _newsView(classCode, state, '경제 전망을 공표했어요! ' + _newsDayLabel(at) + ' 0시부터 ' + (endAt ? _newsDayLabel(endAt - 86400000) + '까지 적용되고, 그다음 날 원래 값으로 돌아와요.' : '저절로 적용돼요.'));
  } catch (e) { return { success: false, msg: e.message }; }
}
function cancelAnnouncement(classCode) {
  try {
    var state = _newsLoad(classCode);
    if (!state.announced) return { success: false, msg: '공표해 둔 전망이 없어요. (이미 적용됐다면 "현재 소식 해제"를 눌러 주세요.)' };
    var id = state.announced.id;
    state.announced = null;
    state.history = (state.history || []).filter(function (h) { return h.id !== id; });
    _newsSave(classCode, state);
    return _newsView(classCode, state, '공표를 취소했어요. 다음 주에도 지금 값 그대로예요.');
  } catch (e) { return { success: false, msg: e.message }; }
}
function resetNews(classCode) {
  try {
    var state = _newsLoad(classCode);
    if (!state.active) return { success: false, msg: '지금 적용 중인 경제 소식이 없어요.' };
    state.active = null;
    _newsSave(classCode, state);
    return _newsView(classCode, state, '적용 중인 소식을 해제했어요. 이자율과 물가가 원래대로 돌아왔습니다.');
  } catch (e) { return { success: false, msg: e.message }; }
}


// ==========================================
// [경찰서] 벌금 수익 국고 환수 보고 — 부과된 벌금 총액의 10%를 국고에 납부 (도매상 법인세와 같은 방식)
//  적립액 = 벌금 총액의 10% − 이미 납부한 '[벌금 환수]' 국고 기록 합계
//  (따로 시트 없이 매번 계산 → 벌금을 지우거나 국고 기록을 지워도 숫자가 저절로 맞음)
// ==========================================
var FINE_TREASURY_RATE = 0.1;
var FINE_TREASURY_TAG = '[벌금 환수]';
function getFineTreasury(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode);
    var total = 0, count = 0, paid = 0, payCount = 0, by = {}, people = {};
    getOrCreateTransSheet(ss).getDataRange().getValues().forEach(function (r, i) {
      if (!i || cleanText(r[1]) !== cc || String(r[7] || '') !== '벌금') return;
      var a = Number(r[5]) || 0, why = String(r[3] || '').replace(/^\[벌금\]\s*/, '') || '규정위반';
      total += a; count++; people[String(r[2])] = 1;
      by[why] = by[why] || { reason: why, count: 0, total: 0 };
      by[why].count++; by[why].total += a;
    });
    getOrCreateTreasurySheet(ss).getDataRange().getValues().forEach(function (r, i) {
      if (i && cleanText(r[0]) === cc && String(r[2] || '').indexOf(FINE_TREASURY_TAG) === 0 && String(r[5]) === '승인') { paid += Number(r[4]) || 0; payCount++; }
    });
    var due = Math.floor(total * FINE_TREASURY_RATE);
    var reasons = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.total - a.total; });
    return { success: true, total: total, count: count, people: Object.keys(people).length, due: due, paid: paid, payCount: payCount,
             accrued: Math.max(0, due - paid), reasons: reasons };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 납부 완료: 국세청 국고에 바로 '승인' 상태로 적음 (자동 계산된 금액이라 선생님 승인 없이)
function payFineTreasury(classCode, studentNo) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var r = getFineTreasury(classCode);
    if (!r.success) return r;
    if (r.accrued <= 0) return { success: false, msg: '납부할 환수금이 없습니다.' };
    var cc = cleanText(classCode), key = cleanText(String(studentNo || '')) || '교사', today = getTodayStr();
    getOrCreateTreasurySheet(SpreadsheetApp.getActiveSpreadsheet()).appendRow([cc, today,
      FINE_TREASURY_TAG + ' 벌금 수익 10% 국고 납부 (벌금 총액 ' + r.total.toLocaleString() + ' 머니)', '수입', r.accrued, '승인', key, today]);
    SpreadsheetApp.flush();
    return { success: true, amount: r.accrued, msg: r.accrued.toLocaleString() + ' 머니 납부 완료! 국세청 국고에 반영되었습니다.' };
  } catch (e) {
    if (e.message.match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}


// ==========================================
// [부동산] 학급 자리 배치도 · 임대 계약 · 월세 정산 · 랜덤 자리
//  핵심 원칙: 월세는 임대 계약을 맺은 사람만 낸다. 랜덤으로 배정된 자리는 항상 무료다.
//
// 자리 종류
//  - 소유 자리: RealEstate 종류 '자리' (사고팔고 빌려줌)
//  - 공용 자리 / 교사배정 자리: SeatMap.desks (사고팔 수 없음, 무료)
//
// SeatMap: [0]학급코드 [1]배치JSON
//   { seats:{자산번호:{x,y,perks:[{t,k}]}},  k = 'user'(앉은 사람 혜택) | 'owner'(주인 혜택)
//     items:[{id,kind,x,y}],                   칠판·교탁 같은 가구
//     desks:[{id,kind:'public'|'teacher',x,y,assignNo}],
//     assign:{'RE:자산번호'|'D:책상id': 학생번호}, assignAt, unseated:[번호],   랜덤 자리 결과
//     cfg:{pubPct,capPct,lateFee,graceDays,creditPenalty}, lastSettle:{at,wk,log,alerts} }
//
// RealEstate 열: [0]학급코드 [1]자산번호 [2]자산명 [3]종류 [4]소유자 [5]가격 [6]임대료/주 [7]상태(매물/소유/임대중)
//   [8]세입자 [9]방식(월세/전세) [10]보증금(남은 돈, 주인이 맡아 둠) [11]월세 정산한 주('W'+월요일)
//   [12]연속 연체 횟수 [13]공공임대('Y') [14]공공임대 보류액(국고가 모자라 못 준 돈) [15]공공임대 지급한 주
//
// RentDebts: [0]학급코드 [1]ID [2]낼 사람 [3]받을 사람 [4]자산번호 [5]남은 금액 [6]시작일 [7]분할 1회 금액(0=한 번에)
//   [8]분할 낸 주 [9]연체료(갚을 때 더함) [10]상태(진행/완료) [11]종류(월세/보증금 반환) [12]신용 반영('Y')
// ==========================================
var SEAT_PERK_MAX = 120;
var SEAT_KINDS = ['board', 'tdesk', 'door', 'window', 'locker', 'plant', 'tv'];
var LEASE_CFG_DEFAULT = { pubPct: 50, capPct: 30, lateFee: 50, graceDays: 3, creditPenalty: 5 };
function _seatDefault() {
  return { seats: {}, items: [
    { id: 'board', kind: 'board', x: 50, y: 7 }, { id: 'tdesk', kind: 'tdesk', x: 50, y: 17 },
    { id: 'door', kind: 'door', x: 96, y: 93 }, { id: 'win1', kind: 'window', x: 2, y: 35 }, { id: 'win2', kind: 'window', x: 2, y: 72 }
  ] };
}
function _seatLoad(classCode) {
  var cc = cleanText(classCode), sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('SeatMap'), m = null;
  if (sheet) {
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { try { m = JSON.parse(String(data[i][1] || '')); } catch (e) { m = null; } break; }
  }
  m = m || _seatDefault();
  m.seats = m.seats || {}; m.items = m.items || []; m.desks = m.desks || []; m.assign = m.assign || {};
  return m;
}
function _seatSave(classCode, m) {
  var cc = cleanText(classCode), ss = SpreadsheetApp.getActiveSpreadsheet(), sheet = ss.getSheetByName('SeatMap');
  if (!sheet) { sheet = ss.insertSheet('SeatMap'); sheet.appendRow(['학급코드', '배치JSON']); }
  var data = sheet.getDataRange().getValues(), json = JSON.stringify(m);
  for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { sheet.getRange(i + 1, 2).setValue(json); return; }
  sheet.appendRow([cc, json]);
}
function _seatPos(v) { v = Number(v); return isFinite(v) ? Math.max(2, Math.min(98, Math.round(v * 10) / 10)) : null; }
function _leaseCfg(m) {
  var c = (m && m.cfg) || {}, o = {};
  Object.keys(LEASE_CFG_DEFAULT).forEach(function (k) { o[k] = (c[k] === undefined || c[k] === null || c[k] === '') ? LEASE_CFG_DEFAULT[k] : Number(c[k]); });
  return o;
}
function _seatPerks(s) { return (s && s.perks) || (s && s.perk ? [{ t: s.perk, k: 'user' }] : []); }
function _sNo(v) { return cleanText(String(v == null ? '' : v)); }
function _dayNum(s) { var p = String(s || '').split('-'); return p.length === 3 ? Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5 : NaN; }
function _reNames(ss, cc) {
  var data = getOrCreateStudentsSheet(ss).getDataRange().getValues(), o = {};
  for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) o[_sNo(data[i][1])] = { name: String(data[i][2] || ''), job: String(data[i][3] || '') };
  return o;
}
function _isRealtor(names, sno) { var s = names[_sNo(sno)]; return !!s && s.job.split(/\s*,\s*/).indexOf('부동산 중개인') !== -1; }

// ── 연체금(RentDebts) ──
function getOrCreateRentDebtSheet(ss) {
  var sheet = ss.getSheetByName('RentDebts');
  if (!sheet) { sheet = ss.insertSheet('RentDebts'); sheet.appendRow(['학급코드', 'ID', '낼사람', '받을사람', '자산번호', '남은금액', '시작일', '분할1회', '분할낸주', '연체료', '상태', '종류', '신용반영']); }
  return sheet;
}
// 정산·상환에 함께 쓰는 묶음: 학생 카드(money), 연체금 목록, 설정, 이번 주
function _leaseCtx(classCode) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), m = _seatLoad(cc);
  var dSheet = getOrCreateRentDebtSheet(ss), dd = dSheet.getDataRange().getValues(), debts = [];
  for (var i = 1; i < dd.length; i++) if (cleanText(dd[i][0]) === cc && String(dd[i][10]) === '진행')
    debts.push({ row: i + 1, id: String(dd[i][1]), payer: _sNo(dd[i][2]), payee: _sNo(dd[i][3]), asset: String(dd[i][4]), amount: Number(dd[i][5]) || 0,
      created: String(dd[i][6] || ''), perWeek: Number(dd[i][7]) || 0, paidWeek: String(dd[i][8] || ''), fee: Number(dd[i][9]) || 0,
      status: '진행', kind: String(dd[i][11] || '월세'), penalized: String(dd[i][12] || '') === 'Y' });
  return { ss: ss, cc: cc, m: m, cfg: _leaseCfg(m), money: _reMoney(ss, cc), debts: debts, dSheet: dSheet, added: [],
    wk: 'W' + _newsWeek(), today: getTodayStr() };
}
// 분할 상환: 이번 주에 이미 낸 금액 (paidWeek = 'W월요일|금액')
function _planPaid(d, wk) { var p = String(d.paidWeek || '').split('|'); return p[0] === wk ? (p.length > 1 ? Number(p[1]) || 0 : d.perWeek) : 0; }
function _planDue(d, wk) { return Math.max(0, Math.min(d.perWeek - _planPaid(d, wk), d.amount)); }
function _debtAdd(ctx, payer, payee, asset, amount, fee, kind) {
  var d = { row: 0, id: 'D' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), payer: payer, payee: payee, asset: String(asset), amount: amount,
    created: ctx.today, perWeek: 0, paidWeek: '', fee: fee || 0, status: '진행', kind: kind || '월세', penalized: false, dirty: true };
  ctx.debts.push(d); ctx.added.push(d);
  return d;
}
function _leaseCommit(ctx) {
  ctx.money.commit();
  ctx.debts.forEach(function (d) {
    var row = [d.amount, d.created, d.perWeek, d.paidWeek, d.fee, d.status, d.kind, d.penalized ? 'Y' : ''];
    if (!d.row) ctx.dSheet.appendRow([ctx.cc, d.id, d.payer, d.payee, d.asset].concat(row));
    else if (d.dirty) ctx.dSheet.getRange(d.row, 6, 1, 8).setValues([row]);
  });
}
// 이 학생이 낼 연체금을 카드에서 갚음 (오래된 것부터). cap = 이번에 갚을 수 있는 최대 금액(없으면 카드 잔액만큼)
//  한 번에 갚는 연체금은 연체료를 먼저, 분할 상환은 이번 주 몫(1회 금액)만
function _repayDebts(ctx, sno, cap) {
  var paid = 0;
  ctx.debts.forEach(function (d) {
    if (d.status !== '진행' || d.payer !== sno) return;
    var room = Math.min(ctx.money.card(sno), cap == null ? Infinity : cap - paid);
    if (room <= 0) return;
    var want = d.perWeek > 0 ? _planDue(d, ctx.wk) : d.amount + d.fee;
    var pay = Math.min(room, want);
    if (pay <= 0) return;
    var fee = d.perWeek > 0 ? 0 : Math.min(d.fee, pay);
    var label = d.kind === '보증금 반환' ? '[보증금 반환] ' : d.perWeek > 0 ? '[연체 월세 분할 상환] ' : '[연체 월세 상환] ';
    if (ctx.money.move(sno, d.payee, pay, label + d.asset + (fee ? ' (연체료 ' + fee + ' 포함)' : ''))) return;   // 받을 사람이 없으면 건너뜀
    d.fee -= fee; d.amount -= pay - fee; d.dirty = true; paid += pay;
    if (d.perWeek > 0) d.paidWeek = ctx.wk + '|' + (_planPaid(d, ctx.wk) + pay);
    if (d.amount <= 0 && d.fee <= 0) { d.amount = 0; d.fee = 0; d.status = '완료'; }
  });
  return paid;
}
// 돈을 받은 학생(월급·지급)의 연체금을 먼저 갚음. caps = {학생번호: 최대 금액} (월급 명세서에서 적은 금액)
function _autoRepayAfterIncome(classCode, snos, caps) {
  try {
    var ctx = _leaseCtx(classCode), out = {}, any = false;
    if (!ctx.debts.length) return out;
    snos.forEach(function (s) {
      s = _sNo(s);
      var cap = caps && caps[s] !== undefined && caps[s] !== null && caps[s] !== '' ? Math.max(0, Number(caps[s]) || 0) : null;
      var p = _repayDebts(ctx, s, cap); if (p > 0) { out[s] = p; any = true; }
    });
    if (any) { _leaseCommit(ctx); SpreadsheetApp.flush(); }
    return out;
  } catch (e) { return {}; }
}
// 학생별로 지금 갚아야 할 연체금 (월급 명세서·화면 표시용)
function _debtDueBySno(ctx) {
  var o = {};
  ctx.debts.forEach(function (d) {
    if (d.status !== '진행') return;
    var due = d.perWeek > 0 ? _planDue(d, ctx.wk) : d.amount + d.fee;
    var x = o[d.payer] = o[d.payer] || { due: 0, total: 0, plan: false };
    x.due += due; x.total += d.amount + d.fee; if (d.perWeek > 0) x.plan = true;
  });
  return o;
}

// ── 부동산 시트 행 읽기/쓰기 (자리 계약 정보) ──
function _reRows(ss, cc) {
  var sheet = getOrCreateRealEstateSheet(ss), data = sheet.getDataRange().getValues(), rows = [];
  for (var j = 1; j < data.length; j++) if (cleanText(data[j][0]) === cc) {
    var r = data[j].slice(0); while (r.length < 16) r.push('');
    rows.push({ row: j + 1, r: r });
  }
  return { sheet: sheet, rows: rows };
}
function _reRowsSave(R) {
  R.rows.forEach(function (o) { if (o.dirty) R.sheet.getRange(o.row, 8, 1, 9).setValues([o.r.slice(7, 16)]); });
}
// 주인 → 세입자 보증금 돌려주기 (주인 잔액이 모자라면 남은 돈은 '보증금 반환' 빚으로)
function _refundDeposit(ctx, owner, tenant, asset, dep, log) {
  if (dep <= 0) return;
  var part = Math.min(dep, ctx.money.card(owner));
  if (part > 0) ctx.money.move(owner, tenant, part, '[보증금 반환] ' + asset);
  if (dep - part > 0) { _debtAdd(ctx, owner, tenant, asset, dep - part, 0, '보증금 반환'); log.push('⚠️ ' + ctx.money.name(owner) + '의 잔액이 모자라 보증금 ' + (dep - part) + ' 머니는 빚으로 남겼어요.'); }
}
// 이 계약의 연체 월세를 보증금에서 빼서 주인에게 (주인이 이미 보증금을 맡고 있으므로 돈은 움직이지 않음) + 신용 하락
function _deductFromDeposit(ctx, o, d, log) {
  var r = o.r, dep = Number(r[10]) || 0, take = Math.min(dep, d.amount);
  if (take <= 0 && d.penalized) return;   // 이미 처리한 연체 (보증금도 없음)
  r[10] = dep - take; o.dirty = true;
  d.amount -= take; d.fee = 0; d.dirty = true;
  if (d.amount <= 0) { d.amount = 0; d.status = '완료'; }
  if (take > 0) ctx.money.note(d.payer, '[보증금 차감] ' + d.asset + ' 연체 월세 ' + take + ' 머니 (남은 보증금 ' + r[10] + ' 머니)');
  var pen = !d.penalized && ctx.cfg.creditPenalty > 0;
  if (pen) queuePendingCreditDelta(ctx.cc, d.payer, (ctx.money.name(d.payer) || '').replace(/^\S+번 /, ''), -ctx.cfg.creditPenalty);
  d.penalized = true;
  log.push('⏰ ' + ctx.money.name(d.payer) + ' · ' + d.asset + ' 연체 월세 ' + take + ' 머니를 보증금에서 뺐어요' +
    (d.amount > 0 ? ' (보증금이 모자라 ' + d.amount + ' 머니는 빚으로 남음)' : '') + (pen ? ' · 신용 -' + ctx.cfg.creditPenalty + '점 대기' : ''));
}
// 계약 해지: 남은 연체 월세는 보증금에서 빼고, 남은 보증금은 돌려줌 → 세입자는 다음 랜덤 자리 대상
function _terminateLease(ctx, o, why, log) {
  var r = o.r, tenant = _sNo(r[8]), owner = _sNo(r[4]), asset = String(r[1]);
  ctx.debts.forEach(function (d) { if (d.status === '진행' && d.kind === '월세' && d.perWeek === 0 && d.payer === tenant && d.asset === asset) _deductFromDeposit(ctx, o, d, log); });
  _refundDeposit(ctx, owner, tenant, asset, Number(r[10]) || 0, log);
  log.push('📤 ' + asset + ' ' + r[2] + ' 계약 해지 (' + why + ') → ' + ctx.money.name(tenant) + '은(는) 다음 랜덤 자리 대상이에요.');
  r[7] = '소유'; r[8] = ''; r[9] = ''; r[10] = 0; r[11] = ''; r[12] = 0; o.dirty = true;
}
// 유예 기간이 지난 연체 → 보증금에서 빼기, 보증금이 바닥나면 해지
function _processOverdue(ctx, R, log) {
  ctx.debts.forEach(function (d) {
    if (d.status !== '진행' || d.kind !== '월세' || d.perWeek > 0) return;
    if (!(_dayNum(ctx.today) - _dayNum(d.created) >= ctx.cfg.graceDays)) return;
    var o = R.rows.filter(function (x) { return String(x.r[1]) === d.asset && String(x.r[7]) === '임대중' && _sNo(x.r[8]) === d.payer; })[0];
    if (!o) return;
    _deductFromDeposit(ctx, o, d, log);
    if ((Number(o.r[10]) || 0) <= 0) _terminateLease(ctx, o, '보증금이 바닥남', log);
  });
}

// ==========================================
// 자리 배치도 보기
// ==========================================
function getSeatMap(classCode) {
  try {
    var r = getRealEstateList(classCode);
    if (!r.success) return r;
    var cc = cleanText(classCode), m = _seatLoad(cc), names = _reNames(SpreadsheetApp.getActiveSpreadsheet(), cc);
    var nm = function (s) { s = _sNo(s); return s && names[s] ? names[s].name : ''; };
    var seats = r.list.filter(function (x) { return String(x.type).trim() === '자리'; }).map(function (x) {
      var no = String(x.assetNo).trim(), s = m.seats[no] || {}, sale = String(x.status) === '매물';
      var sitter = sale ? '' : x.tenantNo ? x.tenantNo : x.isPublic ? _sNo(m.assign['RE:' + no]) : _sNo(x.ownerNo);
      if (sitter && !names[sitter]) sitter = '';
      return { key: 'RE:' + no, assetNo: no, name: x.name, price: x.price, rent: x.rent, basePrice: x.basePrice, status: String(x.status || ''),
        ownerNo: sale ? '' : _sNo(x.ownerNo), ownerName: sale ? '' : x.ownerName, x: s.x == null ? null : s.x, y: s.y == null ? null : s.y, perks: _seatPerks(s),
        tenantNo: x.tenantNo, tenantName: x.tenantName, leaseType: x.leaseType, leaseAmt: x.leaseAmt, rentPaid: x.rentPaid, leaseState: x.leaseState,
        isPublic: x.isPublic, sitter: sitter, sitterName: nm(sitter) };
    });
    var desks = m.desks.map(function (d) {
      var sitter = d.kind === 'teacher' ? _sNo(d.assignNo) : _sNo(m.assign['D:' + d.id]);
      if (sitter && !names[sitter]) sitter = '';
      return { key: 'D:' + d.id, id: d.id, kind: d.kind, x: d.x, y: d.y, assignNo: _sNo(d.assignNo), sitter: sitter, sitterName: nm(sitter) };
    });
    return { success: true, seats: seats, items: m.items, desks: desks, assignAt: m.assignAt || '',
      unseated: (m.unseated || []).map(function (s) { return { no: s, name: nm(s) }; }), cfg: _leaseCfg(m) };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 선생님이 옮긴 위치 저장. layout = {seats:{자산번호:{x,y}}, items:[{id,kind,x,y}], desks:[{id,kind,x,y}]}
function saveSeatLayout(classCode, layout, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '자리 배치는 선생님만 바꿀 수 있어요.' };
    var m = _seatLoad(classCode), L = layout || {}, items = [], desks = [], old = {};
    Object.keys(L.seats || {}).slice(0, 100).forEach(function (no) {
      var p = L.seats[no] || {}, x = _seatPos(p.x), y = _seatPos(p.y);
      if (x === null || y === null) return;
      no = String(no).trim().slice(0, 30);
      m.seats[no] = m.seats[no] || {}; m.seats[no].x = x; m.seats[no].y = y;
    });
    (L.items || []).slice(0, 40).forEach(function (it, i) {
      var x = _seatPos(it && it.x), y = _seatPos(it && it.y);
      if (!it || SEAT_KINDS.indexOf(it.kind) < 0 || x === null || y === null) return;
      items.push({ id: String(it.id || it.kind + i).replace(/[^\w-]/g, '').slice(0, 30) || (it.kind + i), kind: it.kind, x: x, y: y });
    });
    m.desks.forEach(function (d) { old[d.id] = d; });
    (L.desks || []).slice(0, 60).forEach(function (d, i) {
      var x = _seatPos(d && d.x), y = _seatPos(d && d.y);
      if (!d || (d.kind !== 'public' && d.kind !== 'teacher') || x === null || y === null) return;
      var id = String(d.id || 'dk' + i).replace(/[^\w-]/g, '').slice(0, 30) || ('dk' + i);
      desks.push({ id: id, kind: d.kind, x: x, y: y, assignNo: d.kind === 'teacher' && old[id] ? (old[id].assignNo || '') : '' });
    });
    m.items = items; m.desks = desks;
    var keep = {}; desks.forEach(function (d) { keep['D:' + d.id] = 1; });
    Object.keys(m.assign).forEach(function (k) { if (k.indexOf('D:') === 0 && !keep[k]) delete m.assign[k]; });
    _seatSave(classCode, m);
    var r = getSeatMap(classCode); r.msg = '자리 배치를 저장했어요.';
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}

// 선생님이 자리 혜택 쓰기. perks = [{t:'급식 먼저', k:'user'|'owner'}] (빈 배열이면 지움)
//  user(사용자형) = 실제로 앉은 사람에게, owner(주인형) = 자리 주인에게
function setSeatPerks(classCode, assetNo, perks, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '자리 혜택은 선생님만 쓸 수 있어요.' };
    var no = String(assetNo || '').trim();
    if (!no) return { success: false, msg: '자리를 골라 주세요.' };
    var list = (perks || []).slice(0, 8).map(function (p) { return { t: String((p && p.t) || '').trim().slice(0, SEAT_PERK_MAX), k: p && p.k === 'owner' ? 'owner' : 'user' }; })
      .filter(function (p) { return p.t; });
    var m = _seatLoad(classCode);
    m.seats[no] = m.seats[no] || {}; m.seats[no].perks = list; delete m.seats[no].perk;
    _seatSave(classCode, m);
    var r = getSeatMap(classCode); r.msg = list.length ? '자리 혜택 ' + list.length + '개를 저장했어요.' : '자리 혜택을 지웠어요.';
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}
function setSeatPerk(classCode, assetNo, perk, byTeacher) {   // 예전 이름 (혜택 하나, 사용자형)
  return setSeatPerks(classCode, assetNo, String(perk || '').trim() ? [{ t: perk, k: 'user' }] : [], byTeacher);
}

// 교사배정 자리에 학생 정하기 (학습 지원이 필요한 학생용 · 랜덤과 거래에서 빠짐). sno '' = 비우기
function setTeacherDesk(classCode, deskId, studentNo, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '교사배정 자리는 선생님만 정할 수 있어요.' };
    var cc = cleanText(classCode), m = _seatLoad(cc), sno = _sNo(studentNo), names = _reNames(SpreadsheetApp.getActiveSpreadsheet(), cc);
    var d = m.desks.filter(function (x) { return x.id === String(deskId) && x.kind === 'teacher'; })[0];
    if (!d) return { success: false, msg: '교사배정 자리를 찾을 수 없어요.' };
    if (sno && !names[sno]) return { success: false, msg: sno + '번 학생을 찾을 수 없어요.' };
    if (sno) {
      m.desks.forEach(function (x) { if (x.kind === 'teacher' && x !== d && _sNo(x.assignNo) === sno) x.assignNo = ''; });
      Object.keys(m.assign).forEach(function (k) { if (_sNo(m.assign[k]) === sno) delete m.assign[k]; });
    }
    d.assignNo = sno;
    _seatSave(cc, m);
    var r = getSeatMap(cc); r.msg = sno ? sno + '번 ' + names[sno].name + '을(를) 교사배정 자리에 앉혔어요.' : '교사배정 자리를 비웠어요.';
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}

// 공공임대 등록/해제: 주인(본인) 또는 선생님. 등록한 자리는 랜덤 자리에 들어가고 앉은 학생은 무료,
//  주인은 매주 정산 때 국고에서 시장 월세의 pubPct%를 받음
function setPublicLease(classCode, assetNo, on, actorSno, byTeacher) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), R = _reRows(ss, cc), no = String(assetNo || '').trim();
    var o = R.rows.filter(function (x) { return String(x.r[1]).trim() === no; })[0];
    if (!o || String(o.r[3]).trim() !== '자리') return { success: false, msg: '자리를 찾을 수 없어요.' };
    var owner = _sNo(o.r[4]);
    if (!owner || String(o.r[7]) === '매물') return { success: false, msg: '주인이 있는 자리만 공공임대에 등록할 수 있어요.' };
    if (byTeacher !== true && _sNo(actorSno) !== owner) return { success: false, msg: '자기 자리만 공공임대에 등록하거나 해제할 수 있어요.' };
    if (on && String(o.r[7]) === '임대중') return { success: false, msg: '지금 세입자가 있는 자리예요. 계약이 끝난 뒤에 등록해 주세요.' };
    o.r[13] = on ? 'Y' : ''; o.dirty = true;
    _reRowsSave(R);
    if (!on) { var m = _seatLoad(cc); delete m.assign['RE:' + no]; _seatSave(cc, m); }
    SpreadsheetApp.flush();
    var r = getSeatMap(cc);
    r.msg = on ? no + ' ' + o.r[2] + '을(를) 공공임대에 등록했어요. 다음 랜덤 자리부터 다른 학생이 무료로 앉고, 매주 국고에서 월세의 ' + _leaseCfg(_seatLoad(cc)).pubPct + '%를 받아요.'
               : no + ' ' + o.r[2] + '을(를) 공공임대에서 뺐어요.';
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}

// 🎲 랜덤 자리 배치 (선생님)
//  고정: 교사배정 자리 학생 → 그 자리 / 세입자 → 계약한 자리 / 주인 → 자기 자리(빌려주거나 공공임대가 아닌 자리)
//  랜덤 학생: 위에 해당하지 않는 학생 / 랜덤 자리: 빈 공용 자리 + 공공임대에 등록된 빈 소유 자리 (모두 무료)
function randomSeats(classCode, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '랜덤 자리 배치는 선생님만 할 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), m = _seatLoad(cc), names = _reNames(ss, cc), R = _reRows(ss, cc);
    var fixed = {}, assign = {}, pool = [];
    m.desks.forEach(function (d) { var s = _sNo(d.assignNo); if (d.kind === 'teacher' && s && names[s] && !fixed[s]) fixed[s] = 'D:' + d.id; });
    var seatRows = R.rows.filter(function (o) { return String(o.r[3]).trim() === '자리'; });
    seatRows.forEach(function (o) { var t = _sNo(o.r[8]); if (String(o.r[7]) === '임대중' && t && names[t] && !fixed[t]) fixed[t] = 'RE:' + String(o.r[1]).trim(); });
    seatRows.forEach(function (o) {
      var w = _sNo(o.r[4]);
      if (String(o.r[7]) === '소유' && String(o.r[13]) !== 'Y' && w && names[w] && !fixed[w]) fixed[w] = 'RE:' + String(o.r[1]).trim();
    });
    m.desks.forEach(function (d) { if (d.kind === 'public') pool.push('D:' + d.id); });
    seatRows.forEach(function (o) { if (String(o.r[7]) === '소유' && String(o.r[13]) === 'Y') pool.push('RE:' + String(o.r[1]).trim()); });
    var students = Object.keys(names).filter(function (s) { return s !== '0' && !fixed[s]; });
    var shuffle = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
    shuffle(students); shuffle(pool);
    students.forEach(function (s, i) { if (i < pool.length) assign[pool[i]] = s; });
    m.assign = assign; m.assignAt = getTodayStr();
    m.unseated = students.slice(pool.length);
    _seatSave(cc, m);
    var r = getSeatMap(cc);
    r.msg = '🎲 랜덤 자리 배치 완료! 랜덤 ' + Math.min(students.length, pool.length) + '명 · 고정 ' + Object.keys(fixed).length + '명' +
      (m.unseated.length ? '\n⚠️ 공용 자리가 모자라 ' + m.unseated.length + '명이 자리를 못 받았어요. 자리 옮기기 → + 공용 자리로 책상을 더 넣고 다시 돌려 주세요.' : '');
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// 임대 계약 · 월세 정산 (선생님) · 연체 처리 · 분할 상환 · 설정
// ==========================================
function getLeaseBoard(classCode) {
  try {
    var ctx = _leaseCtx(classCode), cc = ctx.cc, R = _reRows(ctx.ss, cc), fx = _newsEffects(cc), names = _reNames(ctx.ss, cc);
    var nm = function (s) { return s && names[s] ? s + '번 ' + names[s].name : (s ? s + '번' : ''); };
    var contracts = [], publics = [];
    R.rows.forEach(function (o) {
      var r = o.r, asset = String(r[1]);
      if (String(r[7]) === '임대중' && _sNo(r[8])) {
        var t = _sNo(r[8]), open = ctx.debts.filter(function (d) { return d.status === '진행' && d.kind === '월세' && d.payer === t && d.asset === asset; });
        var late = open.filter(function (d) { return d.perWeek === 0; })[0];
        contracts.push({ assetNo: asset, name: String(r[2]), owner: nm(_sNo(r[4])), tenant: nm(t), tenantNo: t, type: String(r[9] || ''),
          rent: String(r[9]) === '월세' ? _newsPrice(Number(r[6]) || 0, fx.rent) : 0, deposit: Number(r[10]) || 0,
          paidWeek: String(r[11] || '') === ctx.wk, lateCount: Number(r[12]) || 0,
          state: late ? '연체' : open.length ? '분할' : '정상',
          graceLeft: late ? Math.max(0, ctx.cfg.graceDays - (_dayNum(ctx.today) - _dayNum(late.created))) : null });
      }
      if (String(r[13]) === 'Y' || (Number(r[14]) || 0) > 0)
        publics.push({ assetNo: asset, name: String(r[2]), owner: nm(_sNo(r[4])), on: String(r[13]) === 'Y',
          pay: Math.floor(_newsPrice(Number(r[6]) || 0, fx.rent) * ctx.cfg.pubPct / 100), held: Number(r[14]) || 0, paidWeek: String(r[15] || '') === ctx.wk });
    });
    var debts = ctx.debts.map(function (d) {
      return { id: d.id, payer: nm(d.payer), payerNo: d.payer, payee: nm(d.payee), asset: d.asset, amount: d.amount, fee: d.fee, created: d.created,
        perWeek: d.perWeek, kind: d.kind, paidThisWeek: d.perWeek > 0 && _planDue(d, ctx.wk) === 0, paidWeekAmt: d.perWeek > 0 ? _planPaid(d, ctx.wk) : 0,
        days: _dayNum(ctx.today) - _dayNum(d.created), penalized: d.penalized };
    });
    var tr = getTreasuryStatus(cc);
    return { success: true, cfg: ctx.cfg, contracts: contracts, debts: debts, publics: publics, wk: ctx.wk,
      treasury: tr.success ? tr.balance : null, lastSettle: ctx.m.lastSettle || null };
  } catch (e) { return { success: false, msg: e.message }; }
}

function setLeaseConfig(classCode, cfg, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '설정은 선생님만 바꿀 수 있어요.' };
    var m = _seatLoad(classCode), c = cfg || {}, o = {};
    var lim = { pubPct: [0, 100], capPct: [1, 100], lateFee: [0, 100000], graceDays: [0, 30], creditPenalty: [0, 50] };
    for (var k in lim) {
      var v = Number(c[k]);
      if (!isFinite(v) || v < lim[k][0] || v > lim[k][1]) return { success: false, msg: '설정 값이 올바르지 않아요. (' + k + ': ' + lim[k][0] + '~' + lim[k][1] + ')' };
      o[k] = Math.round(v);
    }
    m.cfg = o; _seatSave(classCode, m);
    var r = getLeaseBoard(classCode); r.msg = '임대 설정을 저장했어요.';
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}

// 💸 이번 주 월세 정산 (선생님 버튼) — 같은 주에 다시 눌러도 이미 정산한 계약은 건너뜀
//  0) 낼 연체금이 있는 학생의 카드에 돈이 있으면 먼저 갚음 (분할 상환 이번 주 몫 포함)
//  1) 유예 기간이 지난 연체 → 보증금에서 빼서 주인에게 + 신용 하락 대기, 보증금이 바닥나면 해지
//  2) 월세 계약마다 이번 주 월세: 잔액이 되면 세입자 → 주인, 모자라면 '연체'(유예 시작) + 연속 연체 +1
//  3) 2회 연속 연체 → 해지
//  4) 공공임대: 국고 → 주인 (시장 월세 × pubPct%), 국고가 모자라면 보류하고 알림
function settleRent(classCode, byTeacher) { return _runSettle(classCode, byTeacher, true); }
// ⏰ 연체 처리 (선생님 버튼) — 위 0)·1)만
function processOverdueNow(classCode, byTeacher) { return _runSettle(classCode, byTeacher, false); }
function _runSettle(classCode, byTeacher, full) {
  var lock = LockService.getScriptLock();
  try {
    if (byTeacher !== true) return { success: false, msg: '월세 정산은 선생님만 할 수 있어요.' };
    lock.waitLock(5000);
    var ctx = _leaseCtx(classCode), cc = ctx.cc, R = _reRows(ctx.ss, cc), fx = _newsEffects(cc), log = [], alerts = [];
    // 0) 먼저 갚기
    var payers = {}; ctx.debts.forEach(function (d) { if (d.status === '진행') payers[d.payer] = 1; });
    Object.keys(payers).forEach(function (s) { var p = _repayDebts(ctx, s, null); if (p > 0) log.push('💰 ' + ctx.money.name(s) + ' 연체금 ' + p + ' 머니를 갚았어요.'); });
    // 1) 유예 지난 연체
    _processOverdue(ctx, R, log);
    if (full) {
      // 2) 이번 주 월세
      R.rows.forEach(function (o) {
        var r = o.r;
        if (String(r[7]) !== '임대중' || String(r[9]) !== '월세' || String(r[11] || '') === ctx.wk) return;
        var tenant = _sNo(r[8]), owner = _sNo(r[4]), rent = _newsPrice(Number(r[6]) || 0, fx.rent), asset = String(r[1]);
        if (rent > 0) {
          if (ctx.money.card(tenant) >= rent && !ctx.money.move(tenant, owner, rent, '[월세] ' + asset + ' ' + r[2])) {
            r[12] = 0; log.push('✅ ' + ctx.money.name(tenant) + ' → ' + ctx.money.name(owner) + ' 월세 ' + rent + ' 머니 (' + asset + ')');
          } else {
            _debtAdd(ctx, tenant, owner, asset, rent, ctx.cfg.lateFee, '월세');
            r[12] = (Number(r[12]) || 0) + 1;
            log.push('⏰ ' + ctx.money.name(tenant) + ' 월세 ' + rent + ' 머니 연체 (' + asset + ') · ' + ctx.cfg.graceDays + '일 안에 내면 연체료 ' + ctx.cfg.lateFee + ' 머니를 더해 처리 · 연속 연체 ' + r[12] + '회');
          }
        }
        r[11] = ctx.wk; o.dirty = true;
      });
      // 3) 2회 연속 연체 → 해지
      R.rows.forEach(function (o) { if (String(o.r[7]) === '임대중' && (Number(o.r[12]) || 0) >= 2) _terminateLease(ctx, o, '2회 연속 연체', log); });
      // 4) 공공임대 국고 지급
      var tr = getTreasuryStatus(cc), bal = tr.success ? tr.balance : 0, tSheet = getOrCreateTreasurySheet(ctx.ss);
      R.rows.forEach(function (o) {
        var r = o.r, on = String(r[13]) === 'Y', held = Number(r[14]) || 0, owner = _sNo(r[4]);
        if ((!on && held <= 0) || !owner) return;
        var cur = on && String(r[15] || '') !== ctx.wk ? Math.floor(_newsPrice(Number(r[6]) || 0, fx.rent) * ctx.cfg.pubPct / 100) : 0;
        var due = cur + held;
        if (on) r[15] = ctx.wk;
        if (due <= 0) { o.dirty = true; return; }
        if (bal >= due) {
          tSheet.appendRow([cc, ctx.today, '[공공임대] ' + r[1] + ' ' + r[2] + ' 주인 ' + ctx.money.name(owner) + ' 월세 지원' + (held ? ' (보류분 ' + held + ' 포함)' : ''), '지출', due, '승인', '교사', ctx.today]);
          ctx.money.give(owner, due, '[공공임대 월세] ' + r[1] + ' ' + r[2] + ' ← 국고');
          bal -= due; r[14] = 0;
          log.push('🏛️ 국고 → ' + ctx.money.name(owner) + ' 공공임대 월세 ' + due + ' 머니 (' + r[1] + ')');
        } else {
          r[14] = due;
          alerts.push('🏛️ 국고가 모자라 ' + ctx.money.name(owner) + '의 공공임대 월세 ' + due + ' 머니(' + r[1] + ')를 보류했어요. (국고 ' + bal + ' 머니)');
        }
        o.dirty = true;
      });
    }
    _reRowsSave(R);
    _leaseCommit(ctx);
    if (full) { ctx.m.lastSettle = { at: ctx.today, wk: ctx.wk, log: log.slice(0, 80), alerts: alerts }; _seatSave(cc, ctx.m); }
    SpreadsheetApp.flush();
    var b = getLeaseBoard(cc);
    b.log = log; b.alerts = alerts;
    b.msg = (full ? '💸 이번 주 월세 정산 완료!' : '⏰ 연체 처리 완료!') + (log.length || alerts.length ? '\n' + log.concat(alerts).slice(0, 12).join('\n') + (log.length + alerts.length > 12 ? '\n…' : '') : '\n처리할 것이 없었어요.');
    return b;
  } catch (e) {
    if (e.message.match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

// 연체금을 분할 상환으로 바꾸기 (선생님). weeks 주에 나눠 갚음 — 연체료는 원금에 합치고, 보증금 차감·신용 하락 대상에서 빠짐
//  weeks = 0 이면 분할을 풀고 한 번에 갚기로 (오늘부터 유예 기간 다시 시작)
function setDebtPlan(classCode, payerNo, weeks, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '분할 상환은 선생님만 정할 수 있어요.' };
    var w = parseInt(weeks, 10);
    if (isNaN(w) || w < 0 || w > 20) return { success: false, msg: '0~20주로 적어 주세요. (0 = 분할 풀기)' };
    var ctx = _leaseCtx(classCode), sno = _sNo(payerNo), n = 0;
    ctx.debts.forEach(function (d) {
      if (d.status !== '진행' || d.payer !== sno) return;
      d.amount += d.fee; d.fee = 0;
      if (w > 0) { d.perWeek = Math.ceil(d.amount / w); d.paidWeek = ''; }
      else { d.perWeek = 0; d.created = ctx.today; }
      d.dirty = true; n++;
    });
    if (!n) return { success: false, msg: '이 학생은 갚을 연체금이 없어요.' };
    _leaseCommit(ctx); SpreadsheetApp.flush();
    var r = getLeaseBoard(classCode);
    r.msg = ctx.money.name(sno) + '의 연체금 ' + n + '건을 ' + (w > 0 ? w + '주에 나눠 갚기로 바꿨어요. 매주 정산 때와 돈을 받을 때 1회분씩 갚아요.' : '한 번에 갚기로 되돌렸어요. 오늘부터 유예 기간이 다시 시작돼요.');
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}

// ==========================================
// [부동산] 매물 수정 — 이름·종류·가격·임대료·소유자·세입자(월세/전세)·보증금
//  선생님(byTeacher) 또는 부동산 중개인 학생(editorSno)만
//  d = {name, type, price, rent, ownerNo, tenantNo, leaseType, leaseAmt(보증금/전세금)}
//  돈: 새 계약이면 보증금(전세금)을 세입자 → 주인. 계약이 끝나면 남은 보증금을 주인 → 세입자.
//      월세는 선생님의 '이번 주 월세 정산'에서 걷음. 이름·가격만 고치면 돈은 그대로.
//  안전장치: 주간 월세가 세입자 주급의 capPct%를 넘으면 계약 불가
// ==========================================
function editRealEstate(classCode, assetNo, d, byTeacher, editorSno) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), no = String(assetNo || '').trim();
    var names = _reNames(ss, cc);
    if (byTeacher !== true && !_isRealtor(names, editorSno)) return { success: false, msg: '매물 수정은 선생님이나 부동산 중개인만 할 수 있어요.' };
    d = d || {};
    var name = String(d.name || '').trim().slice(0, 40), type = String(d.type || '').trim() || '기타';
    var price = Number(d.price), rent = Number(d.rent || 0), amt = Number(d.leaseAmt || 0);
    if (!name) return { success: false, msg: '자산 이름을 적어 주세요.' };
    if (!isFinite(price) || price < 0 || !isFinite(rent) || rent < 0 || !isFinite(amt) || amt < 0) return { success: false, msg: '가격과 임대료는 0 이상의 숫자로 적어 주세요.' };
    var owner = _sNo(d.ownerNo), tenant = _sNo(d.tenantNo), lease = String(d.leaseType || '');
    if (owner && !names[owner]) return { success: false, msg: owner + '번 학생을 찾을 수 없어요.' };
    if (!owner) tenant = '';
    if (tenant) {
      if (!names[tenant]) return { success: false, msg: tenant + '번 학생을 찾을 수 없어요.' };
      if (tenant === owner) return { success: false, msg: '소유자와 세입자가 같아요. 다른 학생을 골라 주세요.' };
      if (lease !== '월세' && lease !== '전세') return { success: false, msg: '월세인지 전세인지 골라 주세요.' };
    } else { lease = ''; amt = 0; }
    var R = _reRows(ss, cc), o = R.rows.filter(function (x) { return String(x.r[1]).trim() === no; })[0];
    if (!o) return { success: false, msg: '매물을 찾을 수 없어요.' };
    price = Math.round(price); rent = Math.round(rent); amt = Math.round(amt);
    var r = o.r, oTenant = String(r[7]) === '임대중' ? _sNo(r[8]) : '';
    var old = { owner: _sNo(r[4]), tenant: oTenant, lease: String(r[9] || ''), amt: Number(r[10]) || 0 };
    var same = old.tenant && old.tenant === tenant && old.owner === owner && old.lease === lease;
    if (same && amt !== old.amt) return { success: false, msg: '계약 중에는 보증금을 바꿀 수 없어요. 바꾸려면 세입자를 빼서 계약을 끝낸 뒤 다시 맺어 주세요.' };
    // 안전장치: 주간 월세 ≤ 세입자 주급 × capPct%
    if (tenant && lease === '월세' && !same) {
      var cfg = _leaseCfg(_seatLoad(cc)), st = getSalaryTable(cc), table = (st && st.table) || {};
      var jobs = names[tenant].job.split(/\s*,\s*/).filter(String); if (!jobs.length) jobs = ['국민'];
      var pay = jobs.reduce(function (s, j) { return s + (Number(table[j]) || Number(table['국민']) || 0); }, 0);
      var weekRent = _newsPrice(rent, _newsEffects(cc).rent), limit = Math.floor(pay * cfg.capPct / 100);
      if (weekRent > limit) return { success: false, msg: '계약할 수 없어요: 주간 월세 ' + weekRent + ' 머니가 ' + tenant + '번 ' + names[tenant].name + '의 주급(' + pay + ' 머니)의 ' + cfg.capPct + '%(' + limit + ' 머니)를 넘어요.\n월세를 낮추거나 다른 학생을 골라 주세요.' };
    }
    var ctx = _leaseCtx(cc), log = [], moved = [];
    if (!same) {
      if (old.tenant && old.amt > 0) { _refundDeposit(ctx, old.owner, old.tenant, no, old.amt, log); moved.push((old.lease === '전세' ? '전세금' : '보증금') + ' ' + old.amt + ' 머니를 ' + ctx.money.name(old.tenant) + '에게 돌려줌'); }
      if (tenant && amt > 0) {
        var err = ctx.money.move(tenant, owner, amt, '[' + (lease === '전세' ? '전세금' : '보증금') + '] ' + no + ' ' + name);
        if (err) return { success: false, msg: err + '\n저장하지 않았어요. 돈은 그대로예요.' };
        moved.push((lease === '전세' ? '전세금' : '보증금') + ' ' + amt + ' 머니를 ' + ctx.money.name(owner) + '에게 냄');
      }
    }
    var ownerChanged = old.owner !== owner;
    r[2] = name; r[3] = type; r[4] = owner; r[5] = price; r[6] = rent;
    r[7] = !owner ? '매물' : tenant ? '임대중' : '소유';
    r[8] = tenant; r[9] = lease; r[10] = same ? old.amt : amt;
    if (!same) { r[11] = ''; r[12] = 0; }
    if (tenant || ownerChanged || !owner) r[13] = '';
    R.sheet.getRange(o.row, 3, 1, 14).setValues([r.slice(2, 16)]);
    _leaseCommit(ctx);
    SpreadsheetApp.flush();
    var who = !owner ? '매물(주인 없음)' : '소유자 ' + names[owner].name + (tenant ? ' · ' + lease + ' ' + names[tenant].name : '');
    return { success: true, msg: no + ' ' + name + ' 수정 완료! (' + who + ')' + (moved.length ? '\n💸 ' + moved.join('\n💸 ') : '') + (log.length ? '\n' + log.join('\n') : '') +
      (tenant && lease === '월세' && !same ? '\n📅 월세는 선생님이 매주 "이번 주 월세 정산"을 누를 때 걷혀요.' : '') };
  } catch (e) {
    if (e.message.match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

// 학생 카드끼리 돈 옮기기. move()/give()로 메모리에서 먼저 계산하고 commit()에서 한 번에 적음
//  잔액이 모자라면 move()가 안내 글을 돌려주고 아무것도 바꾸지 않음
function _reMoney(ss, cc) {
  var sheet = getOrCreateStudentsSheet(ss), data = sheet.getDataRange().getValues(), st = {}, rows = [], today = getTodayStr();
  for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc)
    st[cleanText(String(data[i][1]))] = { row: i + 1, card: Number(data[i][4]) || 0, name: String(data[i][2] || ''), changed: false };
  return {
    name: function (sno) { var s = st[sno]; return s ? sno + '번 ' + s.name : sno + '번'; },
    card: function (sno) { return st[sno] ? st[sno].card : 0; },
    move: function (from, to, amt, memo) {
      var a = st[from], b = st[to];
      if (!a || !b) return (a ? to : from) + '번 학생을 찾을 수 없어요.';
      if (a.card < amt) return from + '번 ' + a.name + '의 카드 잔액이 부족해요. (카드 ' + a.card.toLocaleString() + ' / 필요 ' + amt.toLocaleString() + ' 머니)';
      a.card -= amt; b.card += amt; a.changed = b.changed = true;
      rows.push([today, cc, from, memo + ' → ' + to + '번 ' + b.name, '', amt, a.card, '부동산']);
      rows.push([today, cc, to, memo + ' ← ' + from + '번 ' + a.name, amt, '', b.card, '부동산']);
      return '';
    },
    give: function (to, amt, memo) {   // 국고 등 바깥에서 들어오는 돈
      var b = st[to]; if (!b) return to + '번 학생을 찾을 수 없어요.';
      b.card += amt; b.changed = true;
      rows.push([today, cc, to, memo, amt, '', b.card, '부동산']);
      return '';
    },
    note: function (sno, memo) { var s = st[sno]; if (s) rows.push([today, cc, sno, memo, '', '', s.card, '부동산']); },
    commit: function () {
      if (!rows.length) return;
      Object.keys(st).forEach(function (k) { if (st[k].changed) sheet.getRange(st[k].row, 5).setValue(st[k].card); });
      var t = getOrCreateTransSheet(ss); rows.forEach(function (r) { t.appendRow(r); });
      rows = [];
      try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    }
  };
}

// 월급 명세서 '🏠 연체 월세 상환' 칸에 미리 채울 금액 {학생번호: {due, total, plan}}
function getRentDues(classCode) {
  try { var ctx = _leaseCtx(classCode); return { success: true, dues: _debtDueBySno(ctx), graceDays: ctx.cfg.graceDays }; }
  catch (e) { return { success: false, msg: e.message }; }
}


// ==========================================
// [국고 기부] 학생이 자기 카드에서 국고로 기부 — 승인 없이 바로 국고에 들어감
//  1주(월요일~일요일, 한국 시간)마다 한 사람이 기부할 수 있는 한도 = 선생님이 마스터 → 세금 관리에서 정함
// DonationSettings: [0]학급코드 [1]1주 한도(0 = 지금은 기부를 받지 않음)
// 기부 기록: Treasury [내용 '[기부] 3번 박산 · 한마디', 구분 '수입', 상태 '승인', 등록자번호 = 학생번호]
//           + 학생 용돈기입장 '[국고 기부]' (종류 '기부')
// ==========================================
var DONATION_LIMIT_DEFAULT = 500;
var DONATION_TAG = '[기부]';
function _donationLimit(ss, cc) {
  var sheet = ss.getSheetByName('DonationSettings');
  if (sheet) {
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc && data[i][1] !== '' && data[i][1] !== null) return Math.max(0, Number(data[i][1]) || 0);
  }
  return DONATION_LIMIT_DEFAULT;
}
// 이번 주 기부 기록 (학급 전체) — {sno: 합계}, 목록
function _donationsThisWeek(ss, cc) {
  var data = getOrCreateTreasurySheet(ss).getDataRange().getValues(), mon = _newsWeek(), by = {}, list = [];
  for (var i = 1; i < data.length; i++) {
    if (cleanText(data[i][0]) !== cc || String(data[i][2] || '').indexOf(DONATION_TAG) !== 0 || String(data[i][5]) !== '승인') continue;
    var d = data[i][1], ds = d instanceof Date ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '');
    var sno = cleanText(String(data[i][6] == null ? '' : data[i][6])), amt = Number(data[i][4]) || 0;
    list.push({ date: ds, sno: sno, amount: amt, memo: String(data[i][2] || '').replace(DONATION_TAG, '').trim(), thisWeek: ds >= mon });
    if (ds >= mon) by[sno] = (by[sno] || 0) + amt;
  }
  return { by: by, list: list, monday: mon };
}

// 기부 화면용: 한도·이번 주에 낸 돈·남은 한도·내 기부 기록·우리 반 이번 주 합계 (studentNo가 비면 선생님용 학생별 목록)
function getDonationInfo(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo));
    var limit = _donationLimit(ss, cc), w = _donationsThisWeek(ss, cc), names = {}, card = 0;
    var sd = getOrCreateStudentsSheet(ss).getDataRange().getValues();
    for (var i = 1; i < sd.length; i++) if (cleanText(sd[i][0]) === cc) {
      var k = cleanText(String(sd[i][1])); names[k] = String(sd[i][2] || '');
      if (k === sno) card = Number(sd[i][4]) || 0;
    }
    var used = sno ? (w.by[sno] || 0) : 0, total = 0, count = 0;
    Object.keys(w.by).forEach(function (k) { total += w.by[k]; count++; });
    var res = { success: true, limit: limit, used: used, left: Math.max(0, limit - used), card: card, monday: w.monday,
      weekTotal: total, weekCount: count,
      mine: sno ? w.list.filter(function (x) { return x.sno === sno; }).reverse().slice(0, 30) : [] };
    if (!sno) res.byStudent = Object.keys(w.by).map(function (k) { return { no: k, name: names[k] || '', amount: w.by[k] }; })
      .sort(function (a, b) { return b.amount - a.amount; });
    return res;
  } catch (e) { return { success: false, msg: e.message }; }
}

// 학생이 기부하기 (선생님 승인 없이 바로 국고에)
function donateToTreasury(classCode, studentNo, amount, memo) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo));
    var amt = Number(amount);
    if (!sno) return { success: false, msg: '학생을 먼저 골라 주세요.' };
    if (!isFinite(amt) || amt <= 0 || Math.floor(amt) !== amt) return { success: false, msg: '기부할 금액을 1 머니 이상, 자연수로 적어 주세요.' };
    var limit = _donationLimit(ss, cc);
    if (limit <= 0) return { success: false, msg: '지금은 선생님이 기부를 받지 않아요.' };
    var used = _donationsThisWeek(ss, cc).by[sno] || 0, left = Math.max(0, limit - used);
    if (amt > left) return { success: false, msg: '이번 주 기부 한도를 넘어요. (1주 한도 ' + limit.toLocaleString() + ' 머니 · 이번 주에 ' + used.toLocaleString() + ' 머니 기부 · 남은 한도 ' + left.toLocaleString() + ' 머니)' };
    var stuSheet = getOrCreateStudentsSheet(ss), sd = stuSheet.getDataRange().getValues(), row = -1, card = 0, name = '';
    for (var i = 1; i < sd.length; i++) if (cleanText(sd[i][0]) === cc && cleanText(String(sd[i][1])) === sno) { row = i + 1; card = Number(sd[i][4]) || 0; name = String(sd[i][2] || ''); break; }
    if (row === -1) return { success: false, msg: '학생 정보를 찾을 수 없어요.' };
    if (card < amt) return { success: false, msg: '카드 잔액이 부족해요. (카드 ' + card.toLocaleString() + ' 머니)' };
    var note = String(memo || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 30), today = getTodayStr(), newCard = card - amt;
    stuSheet.getRange(row, 5).setValue(newCard);
    getOrCreateTransSheet(ss).appendRow([today, cc, sno, '[국고 기부] 우리 반 국고에 기부' + (note ? ' · ' + note : ''), '', amt, newCard, '기부']);
    getOrCreateTreasurySheet(ss).appendRow([cc, today, DONATION_TAG + ' ' + sno + '번 ' + name + (note ? ' · ' + note : ''), '수입', amt, '승인', sno, today]);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    SpreadsheetApp.flush();
    return { success: true, newCard: newCard, left: left - amt,
      msg: '💝 ' + amt.toLocaleString() + ' 머니를 우리 반 국고에 기부했어요. 고마워요!\n(카드 ' + newCard.toLocaleString() + ' 머니 · 이번 주 남은 기부 한도 ' + (left - amt).toLocaleString() + ' 머니)' };
  } catch (e) {
    if (e.message.match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

// 선생님: 1주 기부 한도 정하기 (0 = 기부 받지 않음)
function setDonationLimit(classCode, limit, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '기부 한도는 선생님만 정할 수 있어요.' };
    var v = Number(limit);
    if (!isFinite(v) || v < 0 || v > 1000000 || Math.floor(v) !== v) return { success: false, msg: '한도는 0 이상의 자연수로 적어 주세요. (0 = 기부 받지 않음)' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sheet = ss.getSheetByName('DonationSettings');
    if (!sheet) { sheet = ss.insertSheet('DonationSettings'); sheet.appendRow(['학급코드', '1주한도']); }
    var data = sheet.getDataRange().getValues(), done = false;
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { sheet.getRange(i + 1, 2).setValue(v); done = true; break; }
    if (!done) sheet.appendRow([cc, v]);
    SpreadsheetApp.flush();
    var r = getDonationInfo(cc, ''); r.msg = v > 0 ? '1주 기부 한도를 ' + v.toLocaleString() + ' 머니로 정했어요.' : '이제 기부를 받지 않아요. (한도 0)';
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}


// ==========================================
// [명예의 전당] 국민(용돈기입장) → 🏆 명예의 전당 — 달마다 분야별 순위 (선생님 0번은 빠짐)
//  ym = 'yyyy-MM' (비우면 이번 달, 한국 시간)
//  이달 기록: 🛒 구매왕(매점 구매 '도매구매') · 💝 기부왕(국고 '[기부]') · 📈 주식 트레이더(주식을 팔아 낸 이익 합)
//            🏦 저축왕(예금에 넣은 돈 '예금가입') · 💸 월급왕(스마트 월급 받은 돈)
//  지금 기록: 💰 자산왕(카드+은행+주식) · ⭐ 신용왕(신용점수)
// ==========================================
function getHallOfFame(classCode, ym) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode);
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM');
    var m = /^\d{4}-\d{2}$/.test(String(ym || '')) ? String(ym) : now;
    var names = {}, live = getClassStats(cc);
    ((live && live.students) || []).forEach(function (s) { names[cleanText(s.no)] = s.name; });
    var dstr = function (d) { return d instanceof Date ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || ''); };
    var cat = { buy: {}, stock: {}, save: {}, pay: {}, give: {}, stockCnt: {}, buyCnt: {} };
    var add = function (k, sno, v) { if (!sno || sno === '0' || !(sno in names)) return; cat[k][sno] = (cat[k][sno] || 0) + v; };
    var td = getOrCreateTransSheet(ss).getDataRange().getValues();
    for (var i = 1; i < td.length; i++) {
      if (cleanText(td[i][1]) !== cc || dstr(td[i][0]).slice(0, 7) !== m) continue;
      var sno = cleanText(String(td[i][2] == null ? '' : td[i][2])), type = String(td[i][7] || ''), inc = Number(td[i][4]) || 0, exp = Number(td[i][5]) || 0;
      if (type === '도매구매') { add('buy', sno, exp); add('buyCnt', sno, 1); }
      else if (type === '주식매도') {
        var g = String(td[i][3] || '').match(/(이익 \+|손해 )(-?[\d,]+)/);
        if (g) add('stock', sno, Number(g[2].replace(/,/g, '')) || 0);
        add('stockCnt', sno, 1);
      }
      else if (type === '주식매수') add('stockCnt', sno, 1);
      else if (type === '예금가입') add('save', sno, exp);
      else if (type === '스마트월급' && inc > 0) add('pay', sno, inc);
    }
    var tr = getOrCreateTreasurySheet(ss).getDataRange().getValues();
    for (var j = 1; j < tr.length; j++) {
      if (cleanText(tr[j][0]) !== cc || String(tr[j][2] || '').indexOf('[기부]') !== 0 || String(tr[j][5]) !== '승인' || dstr(tr[j][1]).slice(0, 7) !== m) continue;
      add('give', cleanText(String(tr[j][6] == null ? '' : tr[j][6])), Number(tr[j][4]) || 0);
    }
    // 큰 순서로, 0보다 큰 사람만. 같은 값이면 같은 등수
    var rank = function (obj, extra) {
      var list = Object.keys(obj).filter(function (k) { return obj[k] > 0; }).map(function (k) { var o = { no: k, name: names[k] || '', value: obj[k] }; if (extra) o.sub = extra[k] || 0; return o; })
        .sort(function (a, b) { return b.value - a.value || (Number(a.no) - Number(b.no)); });
      list.forEach(function (x, n) { x.rank = n && list[n - 1].value === x.value ? list[n - 1].rank : n + 1; });
      return list;
    };
    var assets = {}, credit = {};
    ((live && live.students) || []).forEach(function (s) { var k = cleanText(s.no); if (k === '0') return; assets[k] = s.total; credit[k] = s.credit; });
    var cats = [
      { id: 'buy',    icon: '🛒', title: '이달의 구매왕',     how: '매점에서 물건을 가장 많이 산 사람',      unit: '머니', list: rank(cat.buy, cat.buyCnt), subUnit: '번 구매' },
      { id: 'give',   icon: '💝', title: '이달의 기부왕',     how: '우리 반 국고에 가장 많이 기부한 사람',  unit: '머니', list: rank(cat.give) },
      { id: 'stock',  icon: '📈', title: '이달의 주식 트레이더', how: '주식을 팔아서 이익을 가장 많이 낸 사람', unit: '머니 이익', list: rank(cat.stock, cat.stockCnt), subUnit: '번 거래' },
      { id: 'save',   icon: '🏦', title: '이달의 저축왕',     how: '예금에 가장 많이 넣은 사람',           unit: '머니', list: rank(cat.save) },
      { id: 'pay',    icon: '💸', title: '이달의 월급왕',     how: '스마트 월급을 가장 많이 받은 사람',     unit: '머니', list: rank(cat.pay) },
      { id: 'asset',  icon: '💰', title: '자산왕',           how: '지금 카드+은행+주식이 가장 많은 사람',  unit: '머니', list: rank(assets), now: true },
      { id: 'credit', icon: '⭐', title: '신용왕',           how: '지금 신용점수가 가장 높은 사람',        unit: '점',   list: rank(credit), now: true }
    ];
    var awards = [];
    if (ss.getSheetByName('Assessments')) _asmLoad(ss, cc).awards.forEach(function (a) { if (String(a.date).slice(0, 7) === m && (a.sno in names)) awards.push({ subject: a.subject, title: a.title, no: a.sno, name: names[a.sno] || '', why: a.why || '', date: a.date }); });
    return { success: true, month: m, thisMonth: now, cats: cats, awards: awards };
  } catch (e) { return { success: false, msg: e.message }; }
}


// ==========================================
// [🎟️ 신용 구제 쿠폰] 매점 상품 — 신용점수가 낮은 학생이 사서, 정해진 기간 동안 오르는 점수를 배율만큼 받음
//  - 살 수 있는 사람: 지금 신용점수 < 기준 점수, 쿠폰 효과가 진행 중이 아닐 때 (겹치기·연장 없음)
//  - 효과: 구매 시각부터 days일 동안 점수가 '오르는' 모든 경우 × mult (깎이는 점수는 그대로)
//          기간 중 점수가 기준 이상이 되어도 기간 끝까지 유지. 만료는 점수를 줄 때마다 '구매 시각 + 기간'과 지금 시각을 비교
//  - 판매: 선생님이 '팔기'로 저장하면 모든 도매상인의 판매 목록에 '🎟️ 신용 구제 쿠폰'(재고 무한)이 뜨고, 끄면 사라짐.
//          다른 물건처럼 도매상인이 팔고(구매자 → 판매자, 법인세 10%, 인플레이션 같음), 팔 때 점수·중복을 다시 확인
//  - 쿠폰 사용 현황 목록은 본인·선생님·신용등급관리위원장만 볼 수 있음 (판매 기록은 파는 도매상인도 봄)
// CreditCouponSettings: [0]학급코드 [1]설정JSON {on, price, threshold, mult, days}
// CreditCoupons: [0]학급코드 [1]학생번호 [2]구매시각(ms) [3]만료시각(ms) [4]배율 [5]가격 [6]기준점수 [7]구매 때 점수 [8]구매일
//  ※ 이 사이트는 서버 없이 브라우저에서 계산하므로 '지금 시각'은 사이트를 연 기기의 시계입니다.
//  ※ Firestore 보안 규칙은 시트를 통째로 글자로 저장하는 구조라 점수 조건을 검사할 수 없어, 앱 안(이 함수들)에서만 막습니다.
// ==========================================
var COUPON_DEFAULT = { on: true, price: 300, threshold: 50, mult: 2, days: 14 };
var COUPON_ITEM = '🎟️ 신용 구제 쿠폰';   // 도매상인 판매 목록에 보이는 이름
function _couponCfg(ss, cc) {
  var sheet = ss.getSheetByName('CreditCouponSettings'), c = {};
  if (sheet) {
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { try { c = JSON.parse(String(data[i][1] || '{}')); } catch (e) { c = {}; } break; }
  }
  var o = {};
  Object.keys(COUPON_DEFAULT).forEach(function (k) { o[k] = (c[k] === undefined || c[k] === null || c[k] === '') ? COUPON_DEFAULT[k] : c[k]; });
  o.on = o.on === true || o.on === 'true'; o.price = Number(o.price); o.threshold = Number(o.threshold); o.mult = Number(o.mult); o.days = Number(o.days);
  return o;
}
function _couponSheet(ss) {
  var sheet = ss.getSheetByName('CreditCoupons');
  if (!sheet) { sheet = ss.insertSheet('CreditCoupons'); sheet.appendRow(['학급코드', '학생번호', '구매시각', '만료시각', '배율', '가격', '기준점수', '구매때점수', '구매일']); }
  return sheet;
}
// 이 학생의 진행 중인 쿠폰 (없으면 null). now = 지금 시각(ms)
function _couponActive(ss, cc, sno, now) {
  var sheet = ss.getSheetByName('CreditCoupons'); if (!sheet) return null;
  var data = sheet.getDataRange().getValues(), best = null;
  for (var i = 1; i < data.length; i++) {
    if (cleanText(data[i][0]) !== cc || cleanText(String(data[i][1])) !== sno) continue;
    var b = Number(data[i][2]) || 0, e = Number(data[i][3]) || 0;
    if (b <= now && now < e && (!best || e > best.expiresAt)) best = { boughtAt: b, expiresAt: e, mult: Number(data[i][4]) || 1 };
  }
  return best;
}
function _couponWhen(ms) { return Utilities.formatDate(new Date(ms), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
function _couponDaysLeft(a, now) { return Math.max(0, Math.ceil((a.expiresAt - now) / 864e5)); }

// 점수를 줄 때 부름: 오르는 점수(delta > 0)이고 쿠폰이 진행 중이면 × 배율, 학생 용돈기입장에 안내 한 줄
//  돌려줌 {delta, boosted, note}  (note는 결과 문구 끝에 붙임)
function _creditBoost(classCode, studentNo, delta, why) {
  var res = { delta: delta, boosted: false, note: '' };
  if (!(Number(delta) > 0)) return res;
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(studentNo)), now = Date.now();
    var a = _couponActive(ss, cc, sno, now);
    if (!a || !(a.mult > 1)) return res;
    var d2 = Math.round(Number(delta) * a.mult);
    var sd = getOrCreateStudentsSheet(ss).getDataRange().getValues(), card = 0;
    for (var i = 1; i < sd.length; i++) if (cleanText(sd[i][0]) === cc && cleanText(String(sd[i][1])) === sno) { card = Number(sd[i][4]) || 0; break; }
    getOrCreateTransSheet(ss).appendRow([getTodayStr(), cc, sno, '[신용] ' + (why || '신용점수') + ' +' + d2 + '점 (🎟️ 구제 쿠폰 ' + a.mult + '배 적용: ' + delta + '점 → ' + d2 + '점)', '', '', card, '신용']);
    return { delta: d2, boosted: true, note: ' (🎟️ 구제 쿠폰 ' + a.mult + '배 적용: ' + delta + '점 → ' + d2 + '점)' };
  } catch (e) { return res; }
}

// 학생 화면(매점 시세표): 쿠폰 정보 + 내가 살 수 있는지 + 이유 — 자기 것만
function getCouponInfo(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo)), now = Date.now();
    var cfg = _couponCfg(ss, cc), res = { success: true, cfg: cfg, active: null, canBuy: false, reason: '' };
    if (!sno) { res.reason = '학생을 먼저 골라 주세요.'; return res; }
    var sd = getOrCreateStudentsSheet(ss).getDataRange().getValues(), found = false;
    for (var i = 1; i < sd.length; i++) if (cleanText(sd[i][0]) === cc && cleanText(String(sd[i][1])) === sno) { res.credit = Number(sd[i][6]) || 0; res.card = Number(sd[i][4]) || 0; found = true; break; }
    if (!found) { res.reason = '학생 정보를 찾을 수 없어요.'; return res; }
    var a = _couponActive(ss, cc, sno, now);
    if (a) res.active = { mult: a.mult, boughtAt: _couponWhen(a.boughtAt), expiresAt: _couponWhen(a.expiresAt), daysLeft: _couponDaysLeft(a, now) };
    res.reason = a ? '이미 쿠폰을 사용하고 있어요. (겹쳐 사거나 기간을 늘릴 수 없어요)'
      : !cfg.on ? '지금은 쿠폰을 팔지 않아요.'
      : res.credit >= cfg.threshold ? '신용 점수 ' + cfg.threshold + '점 미만만 구매할 수 있어요. (지금 ' + res.credit + '점)'
      : res.card < cfg.price ? '카드 잔액이 부족해요. (가격 ' + cfg.price.toLocaleString() + ' 머니 · 카드 ' + res.card.toLocaleString() + ' 머니)' : '';
    res.canBuy = !res.reason;
    return res;
  } catch (e) { return { success: false, msg: e.message }; }
}

// 도매상인이 쿠폰을 팔 때 (recordWholesaleSale 안에서) — 점수·중복을 다시 확인. 문제가 없으면 '' 를 돌려줌
function _couponSaleCheck(ss, cc, sno, credit, qty, price) {
  var cfg = _couponCfg(ss, cc), now = Date.now();
  if (!cfg.on) return '지금은 신용 구제 쿠폰을 팔지 않아요.';
  if (qty !== 1) return '신용 구제 쿠폰은 한 번에 1개만 팔 수 있어요.';
  if (price !== cfg.price) return '지금 신용 구제 쿠폰 가격은 ' + cfg.price.toLocaleString() + ' 머니예요. 물건을 다시 골라 주세요.';
  if (!(Number(credit) < cfg.threshold)) return '이 학생은 살 수 없어요: 신용 점수 ' + cfg.threshold + '점 미만만 구매할 수 있어요. (지금 ' + credit + '점)';
  var a = _couponActive(ss, cc, sno, now);
  if (a) return '이 학생은 이미 쿠폰 효과가 진행 중이에요. (' + _couponWhen(a.expiresAt) + '까지 · 겹쳐 사거나 기간을 늘릴 수 없어요)';
  return '';
}
// 판매가 끝난 뒤 쿠폰 효과 시작 (구매 시각부터 cfg.days일)
function _couponGrant(ss, cc, sno, credit, price) {
  var cfg = _couponCfg(ss, cc), now = Date.now(), exp = now + cfg.days * 864e5;
  _couponSheet(ss).appendRow([cc, sno, now, exp, cfg.mult, price, cfg.threshold, Number(credit) || 0, getTodayStr()]);
  return '\n🎟️ ' + _couponWhen(exp) + '까지(' + cfg.days + '일) 오르는 신용점수 ' + cfg.mult + '배!';
}
// 판매 기록을 지우면(환불) 진행 중인 쿠폰 효과도 바로 끝냄
function _couponRevoke(ss, cc, sno) {
  var sheet = ss.getSheetByName('CreditCoupons'); if (!sheet) return false;
  var data = sheet.getDataRange().getValues(), now = Date.now(), done = false;
  for (var i = data.length - 1; i >= 1; i--) {
    if (cleanText(data[i][0]) === cc && cleanText(String(data[i][1])) === sno && Number(data[i][2]) <= now && now < Number(data[i][3])) { sheet.getRange(i + 1, 4).setValue(now); done = true; break; }
  }
  return done;
}

// 선생님 · 신용등급관리위원장: 쿠폰 사용 중인 학생 목록과 만료일 (+ 최근 끝난 쿠폰)
function getCouponUsers(classCode, byTeacher, viewerSno) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), now = Date.now(), names = {}, credit = {}, job = {};
    var sd = getOrCreateStudentsSheet(ss).getDataRange().getValues();
    for (var i = 1; i < sd.length; i++) if (cleanText(sd[i][0]) === cc) { var k = cleanText(String(sd[i][1])); names[k] = String(sd[i][2] || ''); credit[k] = Number(sd[i][6]) || 0; job[k] = String(sd[i][3] || ''); }
    var v = cleanText(String(viewerSno == null ? '' : viewerSno));
    var mgr = v && job[v] && job[v].split(/\s*,\s*/).indexOf('신용등급관리위원장') !== -1;
    if (byTeacher !== true && !mgr) return { success: false, msg: '쿠폰 사용 현황은 선생님과 신용등급관리위원장만 볼 수 있어요.' };
    var sheet = ss.getSheetByName('CreditCoupons'), active = [], past = [];
    if (sheet) {
      var data = sheet.getDataRange().getValues();
      for (var j = 1; j < data.length; j++) {
        if (cleanText(data[j][0]) !== cc) continue;
        var s = cleanText(String(data[j][1])), b = Number(data[j][2]) || 0, e = Number(data[j][3]) || 0;
        var o = { no: s, name: names[s] || '', boughtAt: _couponWhen(b), expiresAt: _couponWhen(e), mult: Number(data[j][4]) || 1,
          creditAtBuy: Number(data[j][7]) || 0, creditNow: credit[s] == null ? null : credit[s], daysLeft: Math.max(0, Math.ceil((e - now) / 864e5)), _e: e };
        if (now < e) active.push(o); else past.push(o);
      }
    }
    active.sort(function (a, b) { return a._e - b._e; });
    past.sort(function (a, b) { return b._e - a._e; });
    return { success: true, cfg: _couponCfg(ss, cc), active: active, past: past.slice(0, 15) };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 선생님: 쿠폰 설정 (판매 여부·가격·기준 점수·배율·기간)
function setCouponConfig(classCode, cfg, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '쿠폰 설정은 선생님만 바꿀 수 있어요.' };
    var c = cfg || {}, o = { on: c.on === true || c.on === 'true' };
    var lim = { price: [0, 1000000], threshold: [1, 101], mult: [1, 10], days: [1, 60] };
    for (var k in lim) {
      var v = Number(c[k]);
      if (!isFinite(v) || v < lim[k][0] || v > lim[k][1]) return { success: false, msg: '설정 값이 올바르지 않아요. (' + { price: '가격', threshold: '기준 점수', mult: '배율', days: '효과 기간' }[k] + ': ' + lim[k][0] + '~' + lim[k][1] + ')' };
      o[k] = k === 'mult' ? Math.round(v * 10) / 10 : Math.round(v);
    }
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sheet = ss.getSheetByName('CreditCouponSettings');
    if (!sheet) { sheet = ss.insertSheet('CreditCouponSettings'); sheet.appendRow(['학급코드', '설정JSON']); }
    var data = sheet.getDataRange().getValues(), done = false;
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { sheet.getRange(i + 1, 2).setValue(JSON.stringify(o)); done = true; break; }
    if (!done) sheet.appendRow([cc, JSON.stringify(o)]);
    SpreadsheetApp.flush();
    var r = getCouponUsers(cc, true, '');
    r.msg = '쿠폰 설정을 저장했어요.\n' + (o.on ? '🛒 도매상인 판매 목록에 "' + COUPON_ITEM + '"(재고 무한)을 올렸어요.' : '🛒 도매상인 판매 목록에서 쿠폰을 내렸어요.') + '\n(이미 산 쿠폰은 산 때의 배율·기간 그대로예요)';
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}


// ==========================================
// [🏛️ 매달 세금 사용] 스마트 월급에서 걷은 세금(공제 항목)은 국고로 → 선생님이 정한 세금 사용 항목만큼 국고에서 지출
//  월급 지급 실행 때 함께 처리. 사용 항목은 항목마다 한 달(한국 시간)에 한 번만. 국고가 모자라면 그 항목은 건너뜀
// TaxUsage: [0]학급코드 [1]설정JSON {items:[{id, name, amount, on}], done:{항목id: 'yyyy-MM'}}
// ==========================================
function _taxUsageLoad(ss, cc) {
  var sheet = ss.getSheetByName('TaxUsage'), m = null, row = -1;
  if (sheet) {
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { try { m = JSON.parse(String(data[i][1] || '')); } catch (e) { m = null; } row = i + 1; break; }
  }
  m = m || {}; m.items = m.items || []; m.done = m.done || {};
  return m;
}
function _taxUsageSave(ss, cc, m) {
  var sheet = ss.getSheetByName('TaxUsage');
  if (!sheet) { sheet = ss.insertSheet('TaxUsage'); sheet.appendRow(['학급코드', '설정JSON']); }
  var data = sheet.getDataRange().getValues(), json = JSON.stringify(m);
  for (var i = 1; i < data.length; i++) if (cleanText(data[i][0]) === cc) { sheet.getRange(i + 1, 2).setValue(json); return; }
  sheet.appendRow([cc, json]);
}
function _taxMonth() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM'); }

// 월급 지급 뒤 부름: 세금 수입 기록 + 이번 달 아직 안 쓴 세금 사용 항목 지출. 결과 문장 목록을 돌려줌
function _payrollTaxToTreasury(cc, taxSum, taxCnt) {
  var lines = [];
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), tSheet = getOrCreateTreasurySheet(ss), today = getTodayStr(), month = _taxMonth();
    if (taxSum > 0) {
      tSheet.appendRow([cc, today, '[세금] 스마트 월급 공제 (' + taxCnt + '명)', '수입', taxSum, '승인', '교사', today]);
      lines.push('🏛️ 걷은 세금 ' + taxSum.toLocaleString() + ' 머니가 국고에 들어갔어요.');
    }
    var m = _taxUsageLoad(ss, cc), st = getTreasuryStatus(cc), bal = st.success ? st.balance : 0, used = 0, changed = false;
    m.items.forEach(function (it) {
      var amt = Math.round(Number(it.amount) || 0);
      if (!it.on || amt <= 0 || m.done[it.id] === month) return;
      if (bal < amt) { lines.push('⚠️ 국고가 모자라 "' + it.name + '"(' + amt.toLocaleString() + ' 머니)은 이번에 쓰지 못했어요. (국고 ' + bal.toLocaleString() + ' 머니)'); return; }
      tSheet.appendRow([cc, today, '[세금 사용] ' + it.name + ' (' + month.replace('-', '년 ') + '월)', '지출', amt, '승인', '교사', today]);
      bal -= amt; used += amt; m.done[it.id] = month; changed = true;
      lines.push('💸 세금 사용: ' + it.name + ' ' + amt.toLocaleString() + ' 머니');
    });
    if (changed) _taxUsageSave(ss, cc, m);
    if (used) lines.push('🏛️ 이번 달 세금 사용 ' + used.toLocaleString() + ' 머니가 국고에서 빠져나갔어요. (남은 국고 ' + bal.toLocaleString() + ' 머니)');
    SpreadsheetApp.flush();
  } catch (e) { lines.push('⚠️ 세금 처리 중 문제가 있었어요: ' + e.message); }
  return lines;
}

// 매달 세금 사용 화면: 항목·이번 달 사용 여부·국고 잔액
function getTaxUsage(classCode) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), m = _taxUsageLoad(ss, cc), month = _taxMonth(), st = getTreasuryStatus(cc);
    return { success: true, month: month, treasury: st.success ? st.balance : null,
      items: m.items.map(function (it) { return { id: it.id, name: it.name, amount: Number(it.amount) || 0, on: !!it.on, usedThisMonth: m.done[it.id] === month }; }) };
  } catch (e) { return { success: false, msg: e.message }; }
}
// 선생님: 세금 사용 항목 저장 items=[{id?, name, amount, on}] (20개까지)
function setTaxUsage(classCode, items, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '세금 사용 항목은 선생님만 정할 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), m = _taxUsageLoad(ss, cc), list = [];
    (items || []).slice(0, 20).forEach(function (it, i) {
      var name = String((it && it.name) || '').trim().slice(0, 30), amt = Number(it && it.amount);
      if (!name) return;
      if (!isFinite(amt) || amt < 0 || Math.floor(amt) !== amt) throw new Error('"' + name + '" 금액을 0 이상의 자연수로 적어 주세요.');
      var id = String((it && it.id) || '').replace(/[^\w-]/g, '').slice(0, 30) || ('t' + Date.now().toString(36) + i);
      list.push({ id: id, name: name, amount: amt, on: !!(it && it.on) });
    });
    var keep = {}; list.forEach(function (x) { if (m.done[x.id]) keep[x.id] = m.done[x.id]; });
    m.items = list; m.done = keep;
    _taxUsageSave(ss, cc, m); SpreadsheetApp.flush();
    var r = getTaxUsage(cc), on = list.filter(function (x) { return x.on; }), sum = on.reduce(function (s, x) { return s + x.amount; }, 0);
    r.msg = '세금 사용 항목 ' + list.length + '개를 저장했어요.' + (on.length ? '\n다음 월급 지급 때 켜진 항목 ' + on.length + '개(' + sum.toLocaleString() + ' 머니)가 국고에서 빠져나가요. (항목마다 한 달에 한 번)' : '');
    return r;
  } catch (e) { return { success: false, msg: e.message }; }
}


// ==========================================
// [🔮 증권회사 다음 정보] 다음 변동이 오를 예정이면 호재, 내릴 예정이면 악재를 돈 받고 알려 줌
//  - 정보는 다음 변동 전까지만 쓸모 있음(차례 round). 같은 차례에 같은 종목은 한 번만 사면 다시 볼 수 있음
//  - 정보 값은 선생님이 정함(기본 50). 판매 금액은 국고 수입 '[증권 정보] 정보 판매 수익'(학생 이름 없이)
//  - 공개 화면(getStockMarket)에는 다음 변동을 절대 넣지 않음
// ==========================================
// forDesk=true: 증권회사 창구용 — 정보 내용(호재·악재·문장) 없이 이번 차례 구매자·종목·시각만 (학급 전체)
function getStockTips(classCode, studentNo, forDesk) {
  try {
    var cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo)), state = _stockLoad(cc), round = state.round || 0, byId = {};
    state.stocks.forEach(function (s) { byId[s.id] = s; });
    if (forDesk === true) {
      var names = {};
      getOrCreateStudentsSheet(SpreadsheetApp.getActiveSpreadsheet()).getDataRange().getValues().forEach(function (r, i) { if (i && cleanText(r[0]) === cc) names[cleanText(String(r[1]))] = String(r[2] || ''); });
      var sales = (state.tips || []).filter(function (x) { return x.round === round; }).map(function (x) {
        var s = byId[x.stockId] || {}; return { sno: x.sno, name: names[x.sno] || '', emoji: s.emoji || '📈', stockName: s.name || '', at: x.at, when: _stockWhenLabel(x.at) };
      }).sort(function (a, b) { return b.at - a.at; });
      return { success: true, price: state.tipPrice == null ? STOCK_TIP_PRICE_DEFAULT : state.tipPrice, round: round, sales: sales, bought: [] };
    }
    var bought = (state.tips || []).filter(function (x) { return x.sno === sno && x.round === round; }).map(function (x) {
      var s = byId[x.stockId] || {}; return { stockId: x.stockId, emoji: s.emoji || '📈', name: s.name || '', up: x.up, text: x.text, when: _stockWhenLabel(x.at) };
    });
    return { success: true, price: state.tipPrice == null ? STOCK_TIP_PRICE_DEFAULT : state.tipPrice, round: round,
      nextLabel: state.auto ? _stockWhenLabel(state.nextAutoAt) : '', bought: sno ? bought : [] };
  } catch (e) { return { success: false, msg: e.message }; }
}

function buyStockTip(classCode, operatorNo, customerNo, stockId) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(customerNo || ''));
    if (!sno) return { success: false, msg: '고객을 선택해 주세요.' };
    var state = _stockLoad(cc), round = state.round || 0, s = null;
    state.stocks.forEach(function (x) { if (x.id === stockId) s = x; });
    if (!s) return { success: false, msg: '종목을 찾을 수 없어요.' };
    state.tips = state.tips || [];
    var had = state.tips.filter(function (x) { return x.sno === sno && x.round === round && x.stockId === s.id; })[0];
    // 창구(증권회사 직원)에게는 정보 내용을 보여 주지 않음 → 학생은 나의 주식에서 확인
    if (had) return { success: true, already: true, msg: '이미 산 정보예요. 돈은 다시 내지 않아요.\n학생의 나의 주식 → 구매한 주식 정보에서 볼 수 있어요.' };
    var price = state.tipPrice == null ? STOCK_TIP_PRICE_DEFAULT : Number(state.tipPrice) || 0;
    var stuSheet = getOrCreateStudentsSheet(ss), sd = stuSheet.getDataRange().getValues(), row = -1, card = 0, name = '';
    for (var i = 1; i < sd.length; i++) if (cleanText(sd[i][0]) === cc && cleanText(String(sd[i][1])) === sno) { row = i + 1; card = Number(sd[i][4]) || 0; name = String(sd[i][2] || ''); break; }
    if (row === -1) return { success: false, msg: '고객 정보를 찾을 수 없어요.' };
    if (card < price) return { success: false, msg: (name || sno + '번') + ' 카드 잔액이 부족해요. (정보 값 ' + price.toLocaleString() + ' 머니 · 카드 ' + card.toLocaleString() + ' 머니)' };
    var tip = _stockTipText(s, round, state), today = getTodayStr(), newCard = card - price;
    if (price > 0) {
      stuSheet.getRange(row, 5).setValue(newCard);
      getOrCreateTransSheet(ss).appendRow([today, cc, sno, '[증권 정보] ' + s.emoji + ' ' + s.name + ' 다음 변동 정보', '', price, newCard, '증권정보']);
      getOrCreateTreasurySheet(ss).appendRow([cc, today, '[증권 정보] 정보 판매 수익', '수입', price, '승인', '', today]);
    }
    state.tips.push({ sno: sno, stockId: s.id, round: round, at: Date.now(), up: tip.up, text: tip.text, by: cleanText(String(operatorNo || '')) });
    state.tips = state.tips.filter(function (x) { return x.round >= round - 5; }).slice(-400);
    _stockSave(cc, state);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    SpreadsheetApp.flush();
    return { success: true, newCard: newCard,
      msg: (name || sno + '번') + ' 고객이 ' + s.emoji + ' ' + s.name + ' 정보를 샀어요 (' + price.toLocaleString() + ' 머니).\n정보 내용은 학생의 나의 주식 → 구매한 주식 정보에서 볼 수 있어요.' };
  } catch (e) {
    if (e.message.match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

function setStockTipPrice(classCode, price, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '정보 값은 선생님만 정할 수 있어요.' };
    var v = Number(price);
    if (!isFinite(v) || v < 0 || v > 100000 || Math.floor(v) !== v) return { success: false, msg: '정보 값은 0 이상의 자연수로 적어 주세요.' };
    var cc = cleanText(classCode), state = _stockLoad(cc);
    state.tipPrice = v; _stockSave(cc, state);
    return { success: true, price: v, msg: '🔮 다음 정보 값을 ' + v.toLocaleString() + ' 머니로 정했어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 🔮 마스터 → 증권회사 (선생님만): 정보 값 · 호재/악재 문장 · 종목마다 다음 변동 확률
function getStockTipAdmin(classCode, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '선생님만 볼 수 있어요.' };
    var state = _stockLoad(cleanText(classCode)), pools = _stockTipPools(state);
    return { success: true, round: state.round || 0, price: state.tipPrice == null ? STOCK_TIP_PRICE_DEFAULT : state.tipPrice,
      good: pools.good.slice(), bad: pools.bad.slice(),
      goodCustom: Array.isArray(state.tipsGood) && state.tipsGood.length > 0, badCustom: Array.isArray(state.tipsBad) && state.tipsBad.length > 0,
      nextLabel: state.auto ? _stockWhenLabel(state.nextAutoAt) : '',
      stocks: state.stocks.map(function (s) {
        var fixed = _stockFixedOf(s), st = _stockStreak(s), n = s.next || {};
        var pUp = fixed !== null ? (fixed > 0 ? 100 : fixed < 0 ? 0 : 50) : (isFinite(n.pUp) ? n.pUp : Math.round(Math.max(0.15, Math.min(0.85, 0.5 - 0.12 * st)) * 100));
        return { id: s.id, emoji: s.emoji, name: s.name, price: s.price, streak: st, fixed: fixed, pUp: pUp, nextPct: isFinite(n.pct) ? n.pct : null };
      }) };
  } catch (e) { return { success: false, msg: e.message }; }
}

// good/bad: 문장 배열(한 줄에 하나, {n} = 종목 이름). null이면 기본 문장으로 되돌림
function setStockTipTexts(classCode, good, bad, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '정보 문장은 선생님만 고칠 수 있어요.' };
    var clean = function (arr, label) {
      if (arr === null) return null;
      if (!Array.isArray(arr)) throw new Error(label + ' 문장을 읽지 못했어요.');
      var out = arr.map(function (x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); }).filter(function (x) { return x; });
      if (!out.length) throw new Error(label + ' 문장을 1개 이상 적어 주세요.');
      if (out.length > 100) throw new Error(label + ' 문장은 100개까지 적을 수 있어요. (지금 ' + out.length + '개)');
      out.forEach(function (x, i) { if (x.length > 80) throw new Error(label + ' ' + (i + 1) + '번째 문장이 너무 길어요. (80글자까지)'); });
      return out;
    };
    var g = clean(good, '📈 호재'), b = clean(bad, '📉 악재');
    var cc = cleanText(classCode), state = _stockLoad(cc);
    if (g) state.tipsGood = g; else delete state.tipsGood;
    if (b) state.tipsBad = b; else delete state.tipsBad;
    _stockSave(cc, state);
    var p = _stockTipPools(state);
    return { success: true, msg: (g || b ? '🔮 정보 문장을 저장했어요.' : '🔮 기본 문장으로 되돌렸어요.') + ' (호재 ' + p.good.length + '개 · 악재 ' + p.bad.length + '개)' };
  } catch (e) { return { success: false, msg: e.message }; }
}


// ==========================================
// 🧾 주말·월말 정산 — 마스터 → 급여 지급 → 🧾 주말·월말 정산. cfg.period = 'week'(주말, 기본) | 'month'(월말). 월말이면 아래 '주' 대신 '달'(열쇠 'yyyy-MM')
//  - 한 주(월~일)의 인정 소비 ÷ 현재 자산(카드+예금+주식)으로 소비율을 계산해, 너무 적게 쓰면 절약세(국고로), 많이 쓰면 환급(국고에서)
//  - 같은 주는 한 번만(MonthSettle 시트의 done[그 주 월요일]로 막음). 선생님 테스트 정산은 done['월요일_t시각']으로 따로 남김. 옛 월말 정산 기록(done['yyyy-MM'])은 그대로 보여 줌. 한 번 실행이 한 Firestore 트랜잭션이라 중간에 끊겨도 잔액이 어긋나지 않음
//  - 시트 MonthSettle [학급코드, JSON {cfg, done:{'yyyy-MM-dd':{at, by, summary, cfg, rows}}}]
// ==========================================
var MS_DEFAULT = { saveBelow: 5, saveRate: 2, refundAbove: 15, refundRate: 10, refundCap: 1000, poolPct: 10 };
// 거래 기록 '구분'별 인정 소비 (여기와 아래 규칙에 없는 것은 모두 제외)
var MS_SPEND = { '도매구매': 1, '아바타': 1, '간식': 1, '세금': 1, '기부': 1, '증권정보': 1, '학생직접입력': 1 };
// 복권·부동산: 나간 돈은 소비 / 도매취소: 산 사람 환불은 소비에서 뺌
// 주식: 그 주 (산 금액 − 판 금액)이 +일 때만 소비 (사고팔기를 되풀이해 소비율을 부풀리지 못하게)

function _msSheet(ss) {
  var sh = ss.getSheetByName('MonthSettle');
  if (!sh) { sh = ss.insertSheet('MonthSettle'); sh.appendRow(['학급코드', '설정JSON']); }
  return sh;
}
function _msLoad(ss, cc) {
  var d = _msSheet(ss).getDataRange().getValues();
  for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) {
    try { var o = JSON.parse(String(d[i][1] || '{}')); o.cfg = _msCfg(o.cfg); o.done = o.done || {};
      // 소득 기준일 때의 옛 기본값(20%·50%)이 저장돼 있으면 자산 기준 기본값으로. 선생님이 새로 저장한 뒤(v=2)에는 그대로 둠
      if (!o.v && o.cfg.saveBelow === 20 && o.cfg.refundAbove === 50) { o.cfg.saveBelow = MS_DEFAULT.saveBelow; o.cfg.refundAbove = MS_DEFAULT.refundAbove; }
      return o; } catch (e) {}
  }
  return { cfg: _msCfg(null), done: {} };
}
function _msSave(ss, cc, o) {
  var sh = _msSheet(ss), d = sh.getDataRange().getValues(), json = JSON.stringify(o);
  for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) { sh.getRange(i + 1, 2).setValue(json); return; }
  sh.appendRow([cc, json]);
}
function _msCfg(c) {
  var o = {}; c = c || {};
  Object.keys(MS_DEFAULT).forEach(function (k) { var v = Number(c[k]); o[k] = isFinite(v) && c[k] !== '' && c[k] != null ? v : MS_DEFAULT[k]; });
  o.period = c.period === 'month' ? 'month' : 'week';
  return o;
}
function _msCheckCfg(c) {
  var pct = { saveBelow: '절약세 기준 소비율', saveRate: '절약세율', refundAbove: '환급 기준 소비율', refundRate: '환급률', poolPct: '환급 재원(국고 %)' };
  for (var k in pct) if (!(c[k] >= 0 && c[k] <= 100)) return pct[k] + '은(는) 0 ~ 100 사이로 적어 주세요.';
  if (!(c.saveBelow < c.refundAbove)) return '절약세 기준 소비율(' + c.saveBelow + '%)은 환급 기준 소비율(' + c.refundAbove + '%)보다 작아야 해요.';
  if (!(c.refundCap >= 0) || Math.floor(c.refundCap) !== c.refundCap || c.refundCap > 10000000) return '1인당 환급 상한은 0 이상의 자연수로 적어 주세요. (0 = 상한 없음)';
  return '';
}
function _msYmd(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  return String(v || '').trim().slice(0, 10);
}
// 'yyyy-MM-dd'에 k일 더하기 / 그 날짜가 있는 주의 월요일 (잘못된 날짜는 '')
function _msAdd(ymd, k) { var p = ymd.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + k)).toISOString().slice(0, 10); }
function _msDow(ymd) { return new Date(ymd + 'T00:00:00Z').getUTCDay(); }
function _msWeekOf(ymd) { return /^\d{4}-\d{2}-\d{2}$/.test(ymd) && !isNaN(_msDow(ymd)) ? _msAdd(ymd, -((_msDow(ymd) + 6) % 7)) : ''; }
// 정산 열쇠: 'yyyy-MM'(달) 또는 그 주 월요일 'yyyy-MM-dd'
function _msIsMonth(key) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(key).split('_')[0]); }
function _msThis(month) { var d = _msYmd(new Date()); return month ? d.slice(0, 7) : _msWeekOf(d); }
function _msPrevMonth(ym, k) { var p = ym.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1 - k, 1)).toISOString().slice(0, 7); }
function _msBad(key) {
  var m = _msIsMonth(key);
  if (!m && (!key || _msWeekOf(key) !== key)) return '정산할 기간을 골라 주세요.';
  return key > _msThis(m) ? '아직 오지 않은 ' + (m ? '달은' : '주는') + ' 정산할 수 없어요.' : '';
}
// 이미 정산한 것 중 날짜가 겹치는 것 (주말 ↔ 월말을 바꿔 쓰면 같은 소비가 두 번 정산될 수 있어 알려 줌)
function _msOverlap(o, key) {
  var m = _msIsMonth(key);
  return Object.keys(o.done).filter(function (k) {
    if (k.indexOf('_t') > 0 || _msIsMonth(k) === m) return false;
    var ym = m ? key : k, wk = m ? k : key;
    return wk.slice(0, 7) === ym || _msAdd(wk, 6).slice(0, 7) === ym;
  }).sort().map(_msLabel);
}
function _msLabel(key) {
  var p = key.split('_')[0].split('-');
  if (p.length < 3) return (+p[0]) + '년 ' + (+p[1]) + '월' + (key.indexOf('_t') > 0 ? ' 🧪테스트' : '');
  var e = _msAdd(p.join('-'), 6).split('-');
  return (+p[1]) + '월 ' + (+p[2]) + '일(월) ~ ' + (+e[1]) + '월 ' + (+e[2]) + '일(일)' + (key.indexOf('_t') > 0 ? ' 🧪테스트' : '');
}

// 계산만 (돈은 안 움직임)
function _msCompute(ss, cc, ym, cfg) {
  var stu = getOrCreateStudentsSheet(ss).getDataRange().getValues(), list = [], by = {}, stockMap = _stockValueMap(cc), month = _msIsMonth(ym);
  for (var i = 1; i < stu.length; i++) {
    if (cleanText(stu[i][0]) !== cc) continue;
    var sno = cleanText(String(stu[i][1])); if (!sno || sno === '0' || by[sno]) continue;
    var card0 = Number(stu[i][4]) || 0;
    by[sno] = { no: sno, name: String(stu[i][2] || ''), card: card0, asset: Math.max(0, Math.round(card0 + (Number(stu[i][5]) || 0) + (stockMap[sno] || 0))), spend: 0, buy: 0, sell: 0 };
    list.push(by[sno]);
  }
  var tx = getOrCreateTransSheet(ss).getDataRange().getValues();
  for (var j = 1; j < tx.length; j++) {
    var r = tx[j]; if (cleanText(r[1]) !== cc || (month ? _msYmd(r[0]).slice(0, 7) : _msWeekOf(_msYmd(r[0]))) !== ym) continue;
    var s = by[cleanText(String(r[2]))]; if (!s) continue;
    var t = String(r[7] || '').trim(), inc = Number(r[4]) || 0, exp = Number(r[5]) || 0;
    if (MS_SPEND[t]) s.spend += exp - inc;
    else if (t === '복권' || t === '부동산') s.spend += exp;
    else if (t === '도매취소') s.spend -= inc;
    else if (t === '주식매수') s.buy += exp;
    else if (t === '주식매도') s.sell += inc;
  }
  var tres = 0; try { tres = Number(getTreasuryStatus(cc).balance) || 0; } catch (te) {}
  var taxTotal = 0, rawTotal = 0;
  list.forEach(function (s) {
    s.spend += Math.max(0, s.buy - s.sell);
    s.spend = Math.max(0, Math.round(s.spend));
    delete s.buy; delete s.sell;
    s.ratio = s.asset > 0 ? Math.round(s.spend / s.asset * 1000) / 10 : null;   // 자산이 0이면 나눌 수 없음
    if (!s.asset && !s.spend) { s.kind = 'na'; s.amount = 0; return; }
    if (s.spend * 100 < s.asset * cfg.saveBelow) { s.kind = 'tax'; s.amount = Math.floor(Math.max(0, s.card) * cfg.saveRate / 100); taxTotal += s.amount; }
    else if (s.spend * 100 > s.asset * cfg.refundAbove) {
      var raw = Math.floor((s.spend - s.asset * cfg.refundAbove / 100) * cfg.refundRate / 100);
      if (cfg.refundCap > 0) raw = Math.min(raw, cfg.refundCap);
      s.kind = 'refund'; s.raw = Math.max(0, raw); s.amount = s.raw; rawTotal += s.raw;
    } else { s.kind = 'none'; s.amount = 0; }
  });
  var pool = taxTotal + Math.floor(Math.max(0, tres) * cfg.poolPct / 100), ratioPct = 100, paid = rawTotal;
  if (rawTotal > pool) {
    var k = rawTotal > 0 ? pool / rawTotal : 0; paid = 0;
    list.forEach(function (s) { if (s.kind === 'refund') { s.amount = Math.floor(s.raw * k); paid += s.amount; } });
    ratioPct = Math.floor(k * 1000) / 10;
  }
  var sig = list.map(function (s) { return s.no + ':' + s.kind + ':' + s.amount; }).join('|');
  return { rows: list, sig: sig, summary: {
    taxTotal: taxTotal, taxCnt: list.filter(function (s) { return s.kind === 'tax'; }).length,
    refundRaw: rawTotal, refundPaid: paid, refundCnt: list.filter(function (s) { return s.kind === 'refund'; }).length,
    noneCnt: list.filter(function (s) { return s.kind === 'none'; }).length, naCnt: list.filter(function (s) { return s.kind === 'na'; }).length,
    pool: pool, ratioPct: ratioPct, treasuryBefore: tres, treasuryAfter: tres + taxTotal - paid } };
}

function getMonthSettle(classCode, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '선생님만 볼 수 있어요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _msLoad(ss, cc), month = o.cfg.period === 'month', now = _msThis(month), weeks = [];
    for (var w = 0; w < 10; w++) { var wk = month ? _msPrevMonth(now, w) : _msAdd(now, -7 * w); weeks.push({ key: wk, label: _msLabel(wk) }); }
    // 기본 선택 — 주말 정산: 금·토·일이면 이번 주, 아니면 지난주 / 월말 정산: 25일부터 이번 달, 아니면 지난달
    var td = _msYmd(new Date()), dow = _msDow(td), cur = month ? +td.slice(8) >= 25 : (dow === 0 || dow >= 5);
    var hist = Object.keys(o.done).sort(function (a, b) { return (o.done[b].at || 0) - (o.done[a].at || 0); }).map(function (ym) { var d = o.done[ym]; return { ym: ym, label: _msLabel(ym), at: d.at, by: d.by, summary: d.summary, cfg: d.cfg, rows: d.rows }; });
    var tres = 0; try { tres = Number(getTreasuryStatus(cc).balance) || 0; } catch (te) {}
    return { success: true, cfg: o.cfg, defaults: MS_DEFAULT, thisWeek: now, weeks: weeks, defaultWeek: cur ? now : weeks[1].key, doneWeeks: Object.keys(o.done), history: hist, treasury: tres };
  } catch (e) { return { success: false, msg: e.message }; }
}

function setMonthSettleConfig(classCode, cfg, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '정산 설정은 선생님만 바꿀 수 있어요.' };
    var c = _msCfg(cfg), bad = _msCheckCfg(c); if (bad) return { success: false, msg: bad };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _msLoad(ss, cc);
    o.cfg = c; o.v = 2; _msSave(ss, cc, o);
    return { success: true, cfg: c, msg: '🧾 ' + (c.period === 'month' ? '월말' : '주말') + ' 정산 설정을 저장했어요. 다음 정산부터 적용돼요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}

// test=true: 선생님 테스트 정산용 — 이미 정산한 주라도 지금 값으로 다시 계산
function previewMonthSettle(classCode, ym, byTeacher, test) {
  try {
    if (byTeacher !== true) return { success: false, msg: '선생님만 볼 수 있어요.' };
    ym = String(ym || '');
    var bad = _msBad(ym); if (bad) return { success: false, msg: bad };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _msLoad(ss, cc);
    if (o.done[ym] && test !== true) { var d = o.done[ym]; return { success: true, done: true, ym: ym, label: _msLabel(ym), rows: d.rows, summary: d.summary, cfg: d.cfg, at: d.at }; }
    var r = _msCompute(ss, cc, ym, o.cfg);
    return { success: true, done: false, ym: ym, label: _msLabel(ym), isThisWeek: ym === _msThis(_msIsMonth(ym)), overlap: _msOverlap(o, ym), rows: r.rows, summary: r.summary, cfg: o.cfg, sig: r.sig };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 확정: 미리보기 때와 결과(sig)가 같아야 실행. 학생 카드 · 거래 기록 · 국고 · 정산 기록을 한 번에 씀
// test=true: 선생님 테스트 정산 — 같은 주라도 몇 번이든 실행(돈은 진짜로 움직임). 그 주의 진짜 정산을 막지 않음
function confirmMonthSettle(classCode, ym, sig, byTeacher, test) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    if (byTeacher !== true) return { success: false, msg: '정산은 선생님만 할 수 있어요.' };
    ym = String(ym || '');
    var bad = _msBad(ym), nm = _msIsMonth(ym) ? '월말' : '주말'; if (bad) return { success: false, msg: bad };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _msLoad(ss, cc);
    if (o.done[ym] && test !== true) return { success: false, msg: _msLabel(ym) + '은(는) 이미 정산했어요. 같은 ' + (nm === '월말' ? '달은' : '주는') + ' 한 번만 정산할 수 있어요.' };
    var key = test === true ? ym + '_t' + Date.now() : ym;
    var r = _msCompute(ss, cc, ym, o.cfg);
    if (r.sig !== String(sig || '')) return { success: false, changed: true, msg: '미리보기 뒤에 거래나 잔액이 바뀌었어요. 미리보기를 다시 눌러 확인한 뒤 확정해 주세요.' };
    var stuSheet = getOrCreateStudentsSheet(ss), sd = stuSheet.getDataRange().getValues(), rowOf = {};
    for (var i = 1; i < sd.length; i++) if (cleanText(sd[i][0]) === cc) { var k = cleanText(String(sd[i][1])); if (!rowOf[k]) rowOf[k] = i; }
    var tSheet = getOrCreateTransSheet(ss), today = getTodayStr(), lb = _msLabel(key), c = o.cfg;
    r.rows.forEach(function (s) {
      if (!(s.amount > 0) || rowOf[s.no] == null) return;
      var idx = rowOf[s.no], card = Number(sd[idx][4]) || 0, newCard;
      if (s.kind === 'tax') {
        newCard = card - s.amount;
        tSheet.appendRow([today, cc, s.no, '[' + nm + '정산] ' + lb + ' 절약세 (소비율 ' + (s.ratio == null ? '-' : s.ratio) + '% < ' + c.saveBelow + '%, 잔액의 ' + c.saveRate + '%)', '', s.amount, newCard, nm + '정산']);
      } else if (s.kind === 'refund') {
        newCard = card + s.amount;
        tSheet.appendRow([today, cc, s.no, '[' + nm + '정산] ' + lb + ' 소비 환급 (' + (s.ratio == null ? '자산 0' : '소비율 ' + s.ratio + '%') + ' > ' + c.refundAbove + '%' + (r.summary.ratioPct < 100 ? ', ' + r.summary.ratioPct + '%로 줄여 지급' : '') + ')', s.amount, '', newCard, nm + '정산']);
      } else return;
      stuSheet.getRange(idx + 1, 5).setValue(newCard); sd[idx][4] = newCard;
    });
    var tr = getOrCreateTreasurySheet(ss);
    if (r.summary.taxTotal > 0) tr.appendRow([cc, today, '[' + nm + '정산] ' + lb + ' 절약세 (' + r.summary.taxCnt + '명)', '수입', r.summary.taxTotal, '승인', '교사', today]);
    if (r.summary.refundPaid > 0) tr.appendRow([cc, today, '[' + nm + '정산] ' + lb + ' 소비 환급 (' + r.summary.refundCnt + '명)', '지출', r.summary.refundPaid, '승인', '교사', today]);
    o.done[key] = { at: Date.now(), by: '선생님', summary: r.summary, cfg: c, rows: r.rows };
    _msSave(ss, cc, o);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    SpreadsheetApp.flush();
    return { success: true, msg: '🧾 ' + lb + ' ' + nm + ' 정산을 마쳤어요.\n절약세 ' + r.summary.taxTotal.toLocaleString() + ' 머니(' + r.summary.taxCnt + '명) → 국고\n환급 ' + r.summary.refundPaid.toLocaleString() + ' 머니(' + r.summary.refundCnt + '명) ← 국고' + (r.summary.ratioPct < 100 ? '\n(재원이 모자라 환급을 ' + r.summary.ratioPct + '%로 줄였어요)' : '') };
  } catch (e) {
    if (e.message.match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

// 학생 명세서: 그 학생 줄만 돌려줌 (다른 학생 기록은 보내지 않음)
function getMyMonthSettle(classCode, studentNo) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo));
    if (!sno) return { success: false, msg: '학생을 골라 주세요.' };
    var o = _msLoad(ss, cc), list = [];
    Object.keys(o.done).sort(function (a, b) { return (o.done[b].at || 0) - (o.done[a].at || 0); }).forEach(function (ym) {
      var d = o.done[ym], me = (d.rows || []).filter(function (x) { return x.no === sno; })[0];
      if (me) list.push({ ym: ym, label: _msLabel(ym), asset: me.asset, income: me.income, spend: me.spend, ratio: me.ratio, kind: me.kind, amount: me.amount, raw: me.raw || 0,
        ratioPct: me.kind === 'refund' ? d.summary.ratioPct : 100, cfg: d.cfg, card: me.card });
    });
    return { success: true, list: list, cfg: o.cfg };
  } catch (e) { return { success: false, msg: e.message }; }
}

// 📝 도매상 상품 내용(설명) — WholesaleItems 7번째 칸. 줄바꿈 허용, 120글자까지 (넘으면 null)
function _wsDesc(v) {
  var s = String(v == null ? '' : v).replace(/\r/g, '').split('\n').map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(function (x) { return x; }).join('\n');
  return s.length > 120 ? null : s;
}
// 상품 이름 · 가격(정가) · 내용 · 재고를 한 번에 고침 (도매상인 화면 상품 목록의 💾)
function updateWholesaleItemInfo(classCode, studentNo, rowNo, name, price, desc, stock, chk) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sheet = getOrCreateWholesaleItemsSheet(ss), data = sheet.getDataRange().getValues();
    var cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo)), r = parseInt(rowNo, 10);
    if (!(r >= 1 && r < data.length) || cleanText(data[r][0]) !== cc) return { success: false, msg: '상품을 찾을 수 없어요. 새로고침 후 다시 해 주세요.' };
    if (_rowMoved(data[r], chk)) return { success: false, msg: ROW_MOVED_MSG };
    var nm = String(name || '').trim(), pr = Number(price), st = Number(stock), d = _wsDesc(desc);
    if (!nm) return { success: false, msg: '상품명을 적어 주세요.' };
    if (nm.length > 30) return { success: false, msg: '상품명은 30글자까지 적을 수 있어요.' };
    if (!isFinite(pr) || pr < 1 || Math.floor(pr) !== pr) return { success: false, msg: '가격은 1 이상의 자연수로 적어 주세요.' };
    if (!isFinite(st) || st < 0 || Math.floor(st) !== st) return { success: false, msg: '재고는 0 이상의 자연수로 적어 주세요.' };
    if (d === null) return { success: false, msg: '상품 내용은 120글자까지 적을 수 있어요.' };
    for (var i = 1; i < data.length; i++) if (i !== r && cleanText(data[i][0]) === cc && cleanText(data[i][2]) === cleanText(nm))
      return { success: false, msg: '같은 이름의 상품이 이미 있어요.' };
    sheet.getRange(r + 1, 3).setValue(nm);
    sheet.getRange(r + 1, 4).setValue(pr);
    sheet.getRange(r + 1, 5).setValue(st);
    sheet.getRange(r + 1, 7).setValue(d);
    SpreadsheetApp.flush();
    return { success: true, msg: '"' + nm + '" 상품을 저장했어요.' };
  } catch (e) { return { success: false, msg: e.message }; }
}


// ==========================================
// [🎫 복권] 증권회사 → 🎫 복권 탭 (lottery.js) — 회차제 복권 2가지
//  🎱 로또: 1~20 중 6개. 선생님이 공을 하나씩 6개 뽑음. 6개 1등 · 5개 2등 · 4개 3등 · 3개 4등
//  🎟️ 연금복권: 대한민국 연금복권720+ 방식. 조(1~5) + 여섯 자리 숫자, 보너스 여섯 자리
//     1등 조+6자리 / 2등 6자리(조 다름) / 보너스 6자리 / 3등 끝 5자리 … 7등 끝 1자리
//     1등·2등·보너스는 '연금': 매주 정한 금액을 정한 횟수만큼 (첫 회는 추첨할 때, 다음은 매주 월요일부터)
//  - 학생이 용돈기입장 → 🎫 나의 복권에서 직접 삼. 증권회사(직원·선생님)는 산 학생 현황을 보고 추첨함.
//    추첨이 시작되면 그 회차 판매 마감, 다 뽑으면 자동 정산 후 다음 회차
//  - 판매 금액은 국고 수입, 당첨금·연금은 국고 지출. 학생 거래 기록 구분은 '복권'(산 돈은 정산의 인정 소비)
//  - 구매 금액·당첨 금액·1인 최대 장수는 선생님이 정함(setLotteryConfig). 이미 시작한 연금은 그때 금액 그대로
//  - 저장: 시트 Lottery [학급코드, JSON {cfg:{lotto,pension}, lotto:{round,tickets,draw,hist}, pension:{…}, ann:[연금]}]
// ==========================================
var LOT_DEFAULT = {
  lotto: { price: 100, maxPer: 5, p1: 20000, p2: 3000, p3: 500, p4: 100 },
  pension: { price: 100, maxPer: 5, p1Each: 1000, p1Times: 20, p2Each: 300, p2Times: 10, bEach: 300, bTimes: 10, p3: 3000, p4: 1000, p5: 500, p6: 200, p7: 100 }
};
var LOT_NAME = { lotto: '로또', pension: '연금복권' };

function _lotSheet(ss) {
  var sh = ss.getSheetByName('Lottery');
  if (!sh) { sh = ss.insertSheet('Lottery'); sh.appendRow(['학급코드', '복권JSON']); }
  return sh;
}
function _lotCfg(c) {
  var o = {}; c = c || {};
  ['lotto', 'pension'].forEach(function (g) {
    var src = c[g] || {}; o[g] = {};
    Object.keys(LOT_DEFAULT[g]).forEach(function (k) { var v = Number(src[k]); o[g][k] = src[k] !== '' && src[k] != null && isFinite(v) ? v : LOT_DEFAULT[g][k]; });
  });
  return o;
}
function _lotLoad(ss, cc) {
  var d = _lotSheet(ss).getDataRange().getValues(), o = null;
  for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) { try { o = JSON.parse(String(d[i][1] || '{}')); } catch (e) {} break; }
  o = o || {};
  o.cfg = _lotCfg(o.cfg);
  ['lotto', 'pension'].forEach(function (g) { var x = o[g] = o[g] || {}; x.round = x.round || 1; x.tickets = x.tickets || []; x.draw = x.draw || null; x.hist = x.hist || []; });
  o.ann = o.ann || [];
  return o;
}
function _lotSave(ss, cc, o) {
  var sh = _lotSheet(ss), d = sh.getDataRange().getValues(), json = JSON.stringify(o);
  for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) { sh.getRange(i + 1, 2).setValue(json); return; }
  sh.appendRow([cc, json]);
}
// 학생 카드 읽고 바꾸기 (메모리에서 계산하고 바뀐 칸만 적음)
function _lotStudents(ss, cc) {
  var sh = getOrCreateStudentsSheet(ss), d = sh.getDataRange().getValues(), by = {};
  for (var i = 1; i < d.length; i++) if (cleanText(d[i][0]) === cc) by[cleanText(String(d[i][1]))] = { row: i + 1, card: Number(d[i][4]) || 0, name: String(d[i][2] || ''), job: String(d[i][3] || '') };
  return { sh: sh, by: by, add: function (sno, amt) { var s = by[sno]; if (!s) return null; s.card += amt; sh.getRange(s.row, 5).setValue(s.card); return s.card; } };
}
function _lotWeeksSince(start) { return Math.max(0, Math.round((Date.parse(_msThis(false) + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 604800000)); }

// 연금: 이번 주까지 받을 횟수만큼 밀린 것을 줌. 바뀌었으면 true
function _lotPayAnnuities(ss, cc, o) {
  var stu = null, tr = getOrCreateTransSheet(ss), today = getTodayStr(), total = 0, cnt = 0;
  o.ann.forEach(function (a) {
    var due = Math.min(a.times, _lotWeeksSince(a.start) + 1);
    while (a.paid < due) {
      stu = stu || _lotStudents(ss, cc);
      var nc = stu.add(a.sno, a.each);
      if (nc == null) return;   // 학생이 없어졌으면 멈춤(다시 생기면 이어서 줌)
      a.paid++; total += a.each; cnt++;
      tr.appendRow([today, cc, a.sno, '[연금복권] ' + a.round + '회 ' + a.label + ' 연금 (' + a.paid + '/' + a.times + '회)', a.each, '', nc, '복권']);
    }
  });
  if (!cnt) return false;
  getOrCreateTreasurySheet(ss).appendRow([cc, today, '[연금복권] 연금 지급 (' + cnt + '건)', '지출', total, '승인', '', today]);
  o.ann = o.ann.filter(function (a) { return a.paid < a.times || Date.now() - (a.at || 0) < 60 * 86400000; });
  try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
  return true;
}

function _lotTicketText(g, t) { return g === 'lotto' ? t.nums.join(', ') : t.jo + '조 ' + t.num; }
// 연금복권 등수: 1·2·3…7, 'b'(보너스), 0(꽝). 값이 큰 쪽 하나만
function _lotPensionRank(t, d, c) {
  var r = 0;
  if (t.num === d.num) r = t.jo === d.jo ? 1 : 2;
  else for (var k = 5; k >= 1; k--) if (t.num.slice(6 - k) === d.num.slice(6 - k)) { r = 8 - k; break; }
  if (t.num === d.bonus && (r === 0 || r >= 3)) {
    var lump = r ? c['p' + r] : 0;
    if (c.bEach * c.bTimes > lump) r = 'b';
  }
  return r;
}
function _lotRankLabel(r) { return r === 'b' ? '보너스' : r + '등'; }

// 추첨이 끝나면 정산: 당첨금(연금은 첫 회) 지급 → 기록 → 다음 회차
function _lotSettle(ss, cc, o, g) {
  var x = o[g], c = o.cfg[g], d = x.draw, today = getTodayStr(), tr = getOrCreateTransSheet(ss), stu = _lotStudents(ss, cc);
  var counts = {}, paid = 0, winN = 0, saved = [];
  x.tickets.forEach(function (t) {
    var r = 0, prize = 0;
    if (g === 'lotto') {
      var m = t.nums.filter(function (n) { return d.nums.indexOf(n) >= 0; }).length;
      r = m >= 3 ? 7 - m : 0; prize = r ? c['p' + r] : 0;
    } else {
      r = _lotPensionRank(t, d, c);
      if (r === 1 || r === 2 || r === 'b') {
        var key = r === 'b' ? 'b' : 'p' + r;
        o.ann.push({ id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), sno: t.sno, round: x.round, label: _lotRankLabel(r), each: c[key + 'Each'], times: c[key + 'Times'], paid: 0, start: _msThis(false), at: Date.now() });
      } else prize = r ? c['p' + r] : 0;
    }
    if (r) { counts[r] = (counts[r] || 0) + 1; winN++; }
    if (prize > 0) {
      var nc = stu.add(t.sno, prize);
      if (nc != null) { paid += prize; tr.appendRow([today, cc, t.sno, '[' + LOT_NAME[g] + '] ' + x.round + '회 ' + _lotRankLabel(r) + ' 당첨 (' + _lotTicketText(g, t) + ')', prize, '', nc, '복권']); }
    }
    saved.push({ sno: t.sno, nums: t.nums, jo: t.jo, num: t.num, rank: r, prize: prize });
  });
  if (paid > 0) getOrCreateTreasurySheet(ss).appendRow([cc, today, '[복권] ' + LOT_NAME[g] + ' ' + x.round + '회 당첨금 (' + winN + '장)', '지출', paid, '승인', '', today]);
  var h = { round: x.round, at: Date.now(), sold: x.tickets.length, counts: counts, paid: paid, tickets: saved };
  if (g === 'lotto') h.nums = d.nums.slice(); else { h.jo = d.jo; h.num = d.num; h.bonus = d.bonus; }
  x.hist.unshift(h); x.hist = x.hist.slice(0, 8);
  x.round++; x.tickets = []; x.draw = null;
  if (g === 'pension') _lotPayAnnuities(ss, cc, o);   // 연금 첫 회는 바로
  return h;
}

function _lotPublic(o, g, names, sno, teacherView) {
  var x = o[g], counts = {}, tk = {};
  x.tickets.forEach(function (t) { counts[t.sno] = (counts[t.sno] || 0) + 1; (tk[t.sno] = tk[t.sno] || []).push(_lotTicketText(g, t)); });
  return {
    round: x.round, open: !x.draw, draw: x.draw, sold: x.tickets.length,
    sales: Object.keys(counts).map(function (s) { var e = { sno: s, name: names[s] || '', count: counts[s] }; if (teacherView) e.tickets = tk[s]; return e; }).sort(function (a, b) { return Number(a.sno) - Number(b.sno); }),
    mine: sno ? x.tickets.filter(function (t) { return t.sno === sno; }) : [],
    hist: x.hist.map(function (h) {
      var r = { round: h.round, at: h.at, sold: h.sold, counts: h.counts, paid: h.paid, nums: h.nums, jo: h.jo, num: h.num, bonus: h.bonus,
        mine: sno ? h.tickets.filter(function (t) { return t.sno === sno; }) : [] };
      if (teacherView) r.winners = h.tickets.filter(function (t) { return t.rank; }).map(function (t) { return { sno: t.sno, name: names[t.sno] || '', rank: t.rank, prize: t.prize, text: _lotTicketText(g, t) }; });
      return r;
    })
  };
}

// 화면용: 설정 · 두 복권의 이번 회차 · 지난 결과 · (sno가 있으면) 그 학생 복권·연금. 받을 연금이 밀려 있으면 먼저 줌
// desk=true(증권회사 화면): 산 학생별 번호 · 당첨자 이름 · 모든 연금도 줌
function getLottery(classCode, studentNo, desk) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(studentNo == null ? '' : studentNo)), o = _lotLoad(ss, cc);
    if (_lotPayAnnuities(ss, cc, o)) { _lotSave(ss, cc, o); SpreadsheetApp.flush(); }
    var names = {};
    var sd = _lotStudents(ss, cc).by; Object.keys(sd).forEach(function (k) { names[k] = sd[k].name; });
    var tv = desk === true;
    return { success: true, cfg: o.cfg, lotto: _lotPublic(o, 'lotto', names, sno, tv), pension: _lotPublic(o, 'pension', names, sno, tv),
      ann: o.ann.filter(function (a) { return tv ? true : a.sno === sno; }).map(function (a) {
        return { sno: a.sno, name: names[a.sno] || '', round: a.round, label: a.label, each: a.each, times: a.times, paid: a.paid, next: a.paid < a.times ? _msAdd(a.start, 7 * a.paid) : '' };
      }) };
  } catch (e) {
    if (String(e.message).match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

// 복권 사기: picks = 로또 [[6개 숫자]…] / 연금복권 [{jo, num:'123456'}…]. auto = 자동으로 고른 장수(기록용)
function buyLotteryTickets(classCode, operatorNo, customerNo, game, picks, auto) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), sno = cleanText(String(customerNo || ''));
    if (game !== 'lotto' && game !== 'pension') return { success: false, msg: '복권 종류를 골라 주세요.' };
    if (!sno) return { success: false, msg: '고객을 선택해 주세요.' };
    if (!Array.isArray(picks) || !picks.length) return { success: false, msg: '살 복권을 한 장 이상 담아 주세요.' };
    var o = _lotLoad(ss, cc), x = o[game], c = o.cfg[game], nm = LOT_NAME[game];
    if (x.draw) return { success: false, msg: '🎱 ' + nm + ' ' + x.round + '회 추첨이 진행 중이라 판매가 마감됐어요. 추첨이 끝나면 다음 회차를 살 수 있어요.' };
    var have = x.tickets.filter(function (t) { return t.sno === sno; }).length;
    if (have + picks.length > c.maxPer) return { success: false, msg: '한 사람은 한 회차에 ' + (game === 'lotto' ? '로또를 ' : '연금복권을 ') + c.maxPer + '장까지만 살 수 있어요. (이미 ' + have + '장)' };
    var tickets = [];
    for (var i = 0; i < picks.length; i++) {
      var p = picks[i];
      if (game === 'lotto') {
        var nums = (Array.isArray(p) ? p : []).map(Number).filter(function (n) { return n >= 1 && n <= 20 && Math.floor(n) === n; });
        nums = nums.filter(function (n, k) { return nums.indexOf(n) === k; }).sort(function (a, b) { return a - b; });
        if (nums.length !== 6) return { success: false, msg: (i + 1) + '번째 복권: 1~20 중 서로 다른 숫자 6개를 골라 주세요.' };
        tickets.push({ sno: sno, nums: nums });
      } else {
        var jo = Number(p && p.jo), num = String((p && p.num) || '');
        if (!(jo >= 1 && jo <= 5 && Math.floor(jo) === jo) || !/^\d{6}$/.test(num)) return { success: false, msg: (i + 1) + '번째 복권: 조(1~5)와 여섯 자리 숫자를 정해 주세요.' };
        tickets.push({ sno: sno, jo: jo, num: num });
      }
    }
    var stu = _lotStudents(ss, cc), s = stu.by[sno], cost = c.price * tickets.length;
    if (!s) return { success: false, msg: '고객 정보를 찾을 수 없어요.' };
    if (s.card < cost) return { success: false, msg: (s.name || sno + '번') + ' 카드 잔액이 부족해요. (' + tickets.length + '장 ' + cost.toLocaleString() + ' 머니 · 카드 ' + s.card.toLocaleString() + ' 머니)' };
    var today = getTodayStr(), nAuto = Math.max(0, Math.min(tickets.length, parseInt(auto, 10) || 0));
    if (cost > 0) {
      var nc = stu.add(sno, -cost);
      getOrCreateTransSheet(ss).appendRow([today, cc, sno, '[' + nm + '] ' + x.round + '회 ' + tickets.length + '장' + (nAuto ? ' (자동 ' + nAuto + '장)' : ''), '', cost, nc, '복권']);
      getOrCreateTreasurySheet(ss).appendRow([cc, today, '[복권] ' + nm + ' ' + x.round + '회 판매 수익', '수입', cost, '승인', '', today]);
    }
    var by = cleanText(String(operatorNo || ''));
    tickets.forEach(function (t) { t.at = Date.now(); t.by = by; x.tickets.push(t); });
    _lotSave(ss, cc, o);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    SpreadsheetApp.flush();
    return { success: true, newCard: s.card, msg: '🎫 ' + (s.name || sno + '번') + ' 고객이 ' + nm + ' ' + x.round + '회를 ' + tickets.length + '장 샀어요 (' + cost.toLocaleString() + ' 머니).\n' + tickets.map(function (t) { return '· ' + _lotTicketText(game, t); }).join('\n') };
  } catch (e) {
    if (String(e.message).match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

// 선생님 또는 증권회사 직원: 추첨. 한 번 부를 때마다 공(숫자) 하나, all=true면 남은 것 모두. 다 뽑으면 자동 정산
function drawLottery(classCode, game, all, byTeacher, operatorNo, seenRound) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    if (game !== 'lotto' && game !== 'pension') return { success: false, msg: '복권 종류를 골라 주세요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode);
    if (byTeacher !== true) {
      var op = _lotStudents(ss, cc).by[cleanText(String(operatorNo || ''))];
      if (!op || String(op.job).split(/\s*,\s*/).indexOf('증권회사') < 0) return { success: false, msg: '추첨은 선생님이나 증권회사 직원만 할 수 있어요.' };
    }
    var o = _lotLoad(ss, cc), x = o[game], round = x.round, rnd = function (n) { return Math.floor(Math.random() * n); };
    if (seenRound && Number(seenRound) !== round) return { success: false, stale: true, msg: LOT_NAME[game] + ' ' + seenRound + '회는 이미 추첨이 끝났어요. 새로고침해 주세요.' };
    if (!x.draw) x.draw = game === 'lotto' ? { nums: [] } : { jo: null, num: '', bonus: '' };
    var d = x.draw, done = false, picked = [];
    do {
      if (game === 'lotto') {
        var left = []; for (var n = 1; n <= 20; n++) if (d.nums.indexOf(n) < 0) left.push(n);
        var b = left[rnd(left.length)]; d.nums.push(b); picked.push(b);
        done = d.nums.length >= 6;
      } else {
        var v;
        if (d.jo == null) { v = 1 + rnd(5); d.jo = v; }
        else if (d.num.length < 6) { v = rnd(10); d.num += v; }
        else { v = rnd(10); d.bonus += v; }
        picked.push(v);
        done = d.bonus.length >= 6;
      }
    } while (all === true && !done);
    var res = null;
    if (done) res = _lotSettle(ss, cc, o, game);
    _lotSave(ss, cc, o);
    try { CacheService.getScriptCache().removeAll(['students_' + cc]); } catch (ce) {}
    SpreadsheetApp.flush();
    var msg = '';
    if (res) {
      var ks = game === 'lotto' ? [1, 2, 3, 4] : [1, 2, 'b', 3, 4, 5, 6, 7];
      msg = '🎉 ' + LOT_NAME[game] + ' ' + round + '회 추첨이 끝났어요! (' + res.sold + '장 판매)\n' +
        (game === 'lotto' ? '당첨 번호: ' + res.nums.join(', ') : '1등: ' + res.jo + '조 ' + res.num + ' · 보너스: 각조 ' + res.bonus) + '\n' +
        ks.map(function (k) { return _lotRankLabel(k) + ' ' + (res.counts[k] || 0) + '장'; }).join(' · ') +
        (res.paid ? '\n당첨금 ' + res.paid.toLocaleString() + ' 머니를 국고에서 지급했어요.' : '') +
        (game === 'pension' && (res.counts[1] || res.counts[2] || res.counts.b) ? '\n연금 당첨자는 오늘 첫 회를 받고, 매주 월요일부터 다음 회를 받아요.' : '') +
        '\n이제 ' + (round + 1) + '회 판매가 시작돼요.';
    }
    return { success: true, done: done, picked: picked, draw: res ? null : x.draw, result: res ? { round: res.round, nums: res.nums, jo: res.jo, num: res.num, bonus: res.bonus, counts: res.counts, sold: res.sold, paid: res.paid } : null, msg: msg };
  } catch (e) {
    if (String(e.message).match(/lock/i)) return { success: false, msg: '🚦 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.' };
    return { success: false, msg: e.message };
  } finally { lock.releaseLock(); }
}

// 선생님: 구매 금액 · 당첨 금액 · 1인 최대 장수
function setLotteryConfig(classCode, game, cfg, byTeacher) {
  try {
    if (byTeacher !== true) return { success: false, msg: '복권 설정은 선생님만 바꿀 수 있어요.' };
    if (game !== 'lotto' && game !== 'pension') return { success: false, msg: '복권 종류를 골라 주세요.' };
    var ss = SpreadsheetApp.getActiveSpreadsheet(), cc = cleanText(classCode), o = _lotLoad(ss, cc), c = {};
    for (var k in LOT_DEFAULT[game]) {
      var v = Number(cfg && cfg[k]);
      if (!isFinite(v) || v < 0 || v > 10000000 || Math.floor(v) !== v) return { success: false, msg: '금액과 횟수는 0 이상의 자연수로 적어 주세요.' };
      c[k] = v;
    }
    if (c.maxPer < 1 || c.maxPer > 100) return { success: false, msg: '1인 최대 장수는 1 ~ 100장으로 적어 주세요.' };
    if (game === 'pension' && (c.p1Times < 1 || c.p2Times < 1 || c.bTimes < 1 || c.p1Times > 200 || c.p2Times > 200 || c.bTimes > 200)) return { success: false, msg: '연금 지급 횟수는 1 ~ 200회로 적어 주세요.' };
    o.cfg[game] = c; _lotSave(ss, cc, o); SpreadsheetApp.flush();
    return { success: true, cfg: o.cfg, msg: '🎫 ' + LOT_NAME[game] + ' 설정을 저장했어요.' + (game === 'pension' ? '\n이미 받고 있는 연금은 당첨될 때 금액 그대로예요.' : '') };
  } catch (e) { return { success: false, msg: e.message }; }
}
