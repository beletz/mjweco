// ==========================================================================
// schools.js — 🏫 홈페이지 하나를 여러 학급이 함께 쓰기 (Firebase는 반마다 따로)
//
//  · 주소 끝에 아무것도 없으면      → firebase-config.js (원래 우리 반)
//  · 주소 끝에 ?school=이름 이 있으면 → 아래 SCHOOLS에서 그 이름의 Firebase
//
//  새 학급을 넣는 법: 아래 "보기"처럼 한 묶음을 { } 안에 추가합니다. (docs/다른반_연결하기.md)
//    - 이름은 영어 소문자와 숫자만. 이 이름이 주소가 됩니다.
//    - 묶음 끝의 쉼표( , )를 빠뜨리지 마세요.
//
//  보기)
//    haetsal: {
//      apiKey: "...", authDomain: "...", projectId: "...",
//      storageBucket: "...", messagingSenderId: "...", appId: "..."
//    },
// ==========================================================================
window.SCHOOLS = {

};

// ── 여기부터는 고칠 필요가 없습니다 ──────────────────────────────────────
(function () {
  var q = new URLSearchParams(location.search);
  if (q.has('school')) pickSchool(String(q.get('school')).trim().toLowerCase());
  watchUpdate();

  function pickSchool(name) {
    var main = window.FIREBASE_CONFIG || {}, c = Object.prototype.hasOwnProperty.call(window.SCHOOLS, name) ? window.SCHOOLS[name] : null;
    window.FIREBASE_CONFIG = {};   // 문제가 있으면 원래 반 Firebase에 절대 연결하지 않음
    separateStorage(name);
    if (!c) return block('주소를 다시 확인해 주세요', '이 주소로 등록된 학급이 없어요. 선생님이 알려 준 주소와 똑같은지 확인해 주세요.');
    if (!c.apiKey || !c.projectId || /여기에|\.\.\./.test(c.apiKey + c.projectId)) return block('아직 준비 중이에요', '이 학급의 Firebase 설정값이 비어 있어요. (schools.js)');
    if (c.projectId === main.projectId) return block('설정을 확인해 주세요', '이 학급의 Firebase가 원래 학급과 같아요. 새로 만든 Firebase 값을 넣어 주세요. (schools.js)');
    window.FIREBASE_CONFIG = c;
    window.SSM_SCHOOL = name;
  }

  // 같은 홈페이지 주소를 쓰므로 로그인 정보·화면 이름 같은 브라우저 저장값도 학급마다 나눔
  function separateStorage(name) {
    var P = window.Storage && Storage.prototype; if (!P) return;
    ['getItem', 'setItem', 'removeItem'].forEach(function (fn) {
      var org = P[fn];
      P[fn] = function (k) {
        var a = Array.prototype.slice.call(arguments);
        if (/^(ssm|smtm)/i.test(String(k))) a[0] = '@' + name + ':' + k;
        return org.apply(this, a);
      };
    });
  }

  function block(title, msg) {
    var d = document.createElement('div');
    d.id = 'school-block';
    d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#FFF8EC;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;font-family:Jua,sans-serif;color:#1E293B';
    d.innerHTML = '<div style="font-size:64px">🏫</div><div style="font-size:30px"></div><div style="font-size:19px;line-height:1.6;max-width:520px;color:#475569"></div>';
    d.children[1].textContent = title; d.children[2].textContent = msg;
    document.body.appendChild(d);
  }

  // 새 기능이 올라오면 열어 둔 화면에도 알려 줌. 적던 내용이 사라지지 않게 저절로 새로고침하지는 않음
  // (GitHub Pages는 새로 올릴 때 모든 파일의 Last-Modified가 바뀜)
  function watchUpdate() {
    if (!/^https?:$/.test(location.protocol)) return;
    var mine = Date.parse(document.lastModified), last = 0, shown = false;
    function check() {
      if (shown || document.hidden || Date.now() - last < 60000) return;
      last = Date.now();
      fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
        var t = r.ok ? Date.parse(r.headers.get('Last-Modified') || '') : NaN;
        if (t > mine + 1000) { shown = true; banner(); }
      }).catch(function () {});
    }
    setTimeout(check, 5000);
    setInterval(check, 180000);
    document.addEventListener('visibilitychange', check);
  }
  function banner() {
    var b = document.createElement('div');
    b.id = 'update-banner';
    b.setAttribute('role', 'status');
    b.innerHTML = '<span>✨ 새 기능이 올라왔어요!</span><button type="button" class="ub-go">새로고침</button><button type="button" class="ub-x" aria-label="닫기">✕</button>';
    b.querySelector('.ub-x').onclick = function () { b.remove(); };
    b.querySelector('.ub-go').onclick = function () {
      this.disabled = true; this.textContent = '불러오는 중...';
      var files = [location.pathname, 'Code.gs'];
      document.querySelectorAll('script[src],link[rel="stylesheet"]').forEach(function (e) { var u = e.src || e.href; if (u.indexOf(location.origin) === 0) files.push(u); });
      Promise.all(files.map(function (u) { return fetch(u, { cache: 'reload' }).catch(function () {}); })).then(function () { location.reload(); });
    };
    document.body.appendChild(b);
  }
})();
