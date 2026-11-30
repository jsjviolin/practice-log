(function () {
  'use strict';

  // ?demo 를 붙이면 예시 데이터로 열려요 (시트에 저장 안 됨).
  var DEMO = /[?&]demo\b/.test(location.search) || !(window.PRACTICE_API_URL || '').trim();
  var API = (window.PRACTICE_API_URL || '').trim();
  var TZ = 'America/New_York';
  var KEY = 'pr.teacher';

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  var state = { pin: '', data: null };

  /* ───────── 날짜 ───────── */

  function ymd(d) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  }
  function addDays(str, n) {
    var p = str.split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n, 12)).toISOString().slice(0, 10);
  }
  function weekday(str) {
    var p = str.split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)).getUTCDay();
  }
  function prettyDate(str) {
    var p = str.split('-').map(Number);
    return p[1] + '월 ' + p[2] + '일 (' + '일월화수목금토'[weekday(str)] + ')';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ───────── API ───────── */

  function call(payload) {
    payload.pin = state.pin;
    if (DEMO) return demo(payload);
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      if (!r.ok) throw new Error('서버에 연결하지 못했어요.');
      return r.json();
    }).then(function (res) {
      if (!res.ok) throw new Error(res.error || '문제가 생겼어요.');
      return res;
    });
  }

  var demoDb = null;
  function demo(p) {
    if (!demoDb) {
      var t = ymd(new Date());
      demoDb = {
        ok: true, today: t, config: { studio: '연습 기록실' }, sheetUrl: '#',
        students: [
          { name: '김하은', instrument: '바이올린', assignment: '카이저 8번: 활 나누기 정확하게', alert: '켜기', hasEmail: true },
          { name: '이준서', instrument: '바이올린', assignment: '스즈키 2권 미뉴에트: 음정', alert: '켜기', hasEmail: true },
          { name: '박서윤', instrument: '바이올린', assignment: '세브칙 Op.1: 4번 줄 이동', alert: '끄기', hasEmail: false }
        ],
        logs: [
          { row: 6, date: t, name: '김하은', mode: '타이머', minutes: 35, items: '스케일 10분, 에튀드 25분', goal: '활 나누기', goalMet: '절반', wentWell: '시작 음이 깨끗해짐', hard: '마지막 마디 활 부족', question: '활을 아끼려면 어디서부터 생각해야 하나요?', condition: 4, memo: '', photo: '', comment: '' },
          { row: 5, date: addDays(t, -1), name: '이준서', mode: '직접 입력', minutes: 20, items: '곡 20분', goal: '', goalMet: '', wentWell: '', hard: '3번 손가락 음정', question: '', condition: 3, memo: '', photo: 'https://drive.google.com', comment: '' },
          { row: 4, date: addDays(t, -1), name: '김하은', mode: '타이머', minutes: 40, items: '에튀드 40분', goal: '', goalMet: '', wentWell: '', hard: '', question: '', condition: 5, memo: '', photo: '', comment: '좋아요! 내일은 템포를 조금 올려봐요.' },
          { row: 3, date: addDays(t, -3), name: '박서윤', mode: '타이머', minutes: 15, items: '스케일 15분', goal: '', goalMet: '', wentWell: '', hard: '', question: '비브라토는 언제 배워요?', condition: 2, memo: '감기', photo: '', comment: '' }
        ]
      };
    }
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        if (!p.pin) return reject(new Error('선생님 PIN을 넣어주세요.'));
        if (p.action === 'teacherComment') {
          demoDb.logs.forEach(function (l) { if (l.row === p.row) l.comment = p.comment; });
          return resolve({ ok: true });
        }
        if (p.action === 'teacherAssignment') {
          demoDb.students.forEach(function (s) { if (s.name === p.name) s.assignment = p.assignment; });
          return resolve({ ok: true });
        }
        resolve(JSON.parse(JSON.stringify(demoDb)));
      }, 250);
    });
  }

  /* ───────── 화면 ───────── */

  function show(view) {
    $('#view-login').hidden = view !== 'login';
    $('#view-home').hidden = view !== 'home';
  }

  var toastTimer;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2500);
  }

  function load() {
    return call({ action: 'teacherData' }).then(function (res) {
      state.data = res;
      render();
    });
  }

  function minutesBy(name) {
    var m = {};
    state.data.logs.forEach(function (l) {
      if (l.name === name) m[l.date] = (m[l.date] || 0) + l.minutes;
    });
    return m;
  }

  function render() {
    var d = state.data, today = d.today;
    if (d.config && d.config.studio) $('#studio').textContent = d.config.studio;
    $('#sheet-link').href = d.sheetUrl;

    var real = d.students.filter(function (s) { return s.name !== '예시 학생'; });
    var list = real.length ? real : d.students;

    var doneToday = {};
    d.logs.forEach(function (l) { if (l.date === today) doneToday[l.name] = true; });
    var done = list.filter(function (s) { return doneToday[s.name]; });
    var missing = list.filter(function (s) { return !doneToday[s.name]; });

    var monday = addDays(today, -((weekday(today) + 6) % 7));
    var weekTotal = d.logs.reduce(function (a, l) { return a + (l.date >= monday ? l.minutes : 0); }, 0);
    var openQ = d.logs.filter(function (l) { return l.question && !l.comment; }).length;

    $('#today-title').textContent = prettyDate(today);
    $('#today-sub').textContent = '학생 ' + list.length + '명';
    $('#s-done').textContent = done.length + '/' + list.length;
    $('#s-questions').textContent = openQ;
    $('#s-week').textContent = weekTotal;

    $('#missing').hidden = !list.length;
    $('#missing .eyebrow').textContent = missing.length ? '오늘 아직 안 한 학생' : '오늘 모두 기록했어요';
    $('#missing-list').innerHTML = (missing.length ? missing : done).map(function (s) {
      return '<button class="pill' + (missing.length ? '' : ' done') + '" data-name="' + esc(s.name) + '">' + esc(s.name) + '</button>';
    }).join('');

    var sel = $('#f-student'), cur = sel.value;
    sel.innerHTML = '<option value="">모든 학생</option>' + d.students.map(function (s) {
      return '<option>' + esc(s.name) + '</option>';
    }).join('');
    sel.value = cur;

    renderFeed();
    renderStudents(list, today);
  }

  function renderFeed() {
    var who = $('#f-student').value;
    var kind = $('input[name=f-kind]:checked').value;
    var logs = state.data.logs.filter(function (l) {
      if (who && l.name !== who) return false;
      if (kind === 'question') return !!l.question;
      if (kind === 'nocomment') return !l.comment;
      return true;
    }).sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : String(b.submitted || '').localeCompare(String(a.submitted || ''));
    });

    $('#feed-empty').hidden = logs.length > 0;
    $('#feed').innerHTML = logs.map(function (l) {
      var rows = [
        ['항목', esc(l.items)],
        ['목표', l.goal ? esc(l.goal) + (l.goalMet ? ' — ' + esc(l.goalMet) : '') : ''],
        ['잘된 점', esc(l.wentWell)], ['어려운 점', esc(l.hard)],
        ['질문', l.question ? '<span class="qline">' + esc(l.question) + '</span>' : ''],
        ['컨디션', l.condition ? '●'.repeat(l.condition) + '○'.repeat(5 - l.condition) : ''],
        ['메모', esc(l.memo)],
        ['사진', l.photo ? '<a href="' + esc(l.photo) + '" target="_blank" rel="noopener">사진 보기</a>' : '']
      ].filter(function (r) { return r[1]; });
      return '<li class="entry" data-row="' + l.row + '" data-name="' + esc(l.name) + '">' +
        '<header><div><span class="who">' + esc(prettyDate(l.date)) + '</span><h3>' + esc(l.name) +
        (l.question && !l.comment ? '<span class="tag q">질문</span>' : '') +
        (l.comment ? '<span class="tag c">코멘트 완료</span>' : '') +
        '</h3></div><span class="min">' + l.minutes + '분</span></header>' +
        (rows.length ? '<dl>' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>' : '') +
        '<div class="reply"><textarea rows="2" placeholder="코멘트 쓰기 (학생 「지난 기록」에 보여요)">' + esc(l.comment) + '</textarea>' +
        '<div class="row"><span class="saved"></span><button class="btn primary small save-comment">저장</button></div></div>' +
        '</li>';
    }).join('');
  }

  function renderStudents(list, today) {
    var keys = [];
    for (var i = 6; i >= 0; i--) keys.push(addDays(today, -i));
    $('#students').innerHTML = list.map(function (s) {
      var m = minutesBy(s.name);
      var dates = Object.keys(m).sort();
      var last = dates.length ? dates[dates.length - 1] : '';
      var d = m[today] ? today : addDays(today, -1), streak = 0;
      while (m[d] !== undefined) { streak++; d = addDays(d, -1); }
      var week7 = keys.reduce(function (a, k) { return a + (m[k] || 0); }, 0);
      return '<li class="entry student" data-name="' + esc(s.name) + '">' +
        '<h3>' + esc(s.name) + '</h3>' +
        '<div class="meta"><span>최근 7일 <b>' + week7 + '분</b></span><span>연속 <b>' + streak + '일</b></span>' +
        '<span>마지막 ' + (last ? '<b>' + esc(prettyDate(last)) + '</b>' : '<b>없음</b>') + '</span>' +
        '<span>알림 <b>' + (s.alert === '켜기' && s.hasEmail ? '켜짐' : '꺼짐') + '</b></span></div>' +
        '<div class="week">' + keys.map(function (k) {
          return '<span class="' + (m[k] ? 'on' : '') + '" title="' + k + '">' + (m[k] ? m[k] : '일월화수목금토'[weekday(k)]) + '</span>';
        }).join('') + '</div>' +
        '<label>이번 주 과제<input class="assign-input" value="' + esc(s.assignment) + '" placeholder="예: 카이저 8번: 활 나누기 정확하게"></label>' +
        '<div class="row"><button class="btn ghost small view-logs">기록 보기</button>' +
        '<span><span class="saved small" style="color:var(--ok)"></span> <button class="btn primary small save-assignment">과제 저장</button></span></div>' +
        '</li>';
    }).join('');
  }

  function switchTab(name) {
    $$('.tab').forEach(function (x) { x.classList.toggle('active', x.dataset.tab === name); });
    $$('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== name; });
  }

  function showStudentLogs(name) {
    $('#f-student').value = name;
    $('input[name=f-kind][value=all]').checked = true;
    renderFeed();
    switchTab('feed');
    $('.tabs').scrollIntoView({ behavior: 'smooth' });
  }

  /* ───────── 이벤트 ───────── */

  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = $('button', f);
    $('#login-error').textContent = '';
    btn.disabled = true;
    state.pin = f.pin.value.trim();
    load().then(function () {
      if (f.remember.checked) localStorage.setItem(KEY, state.pin);
      show('home');
    }).catch(function (err) {
      $('#login-error').textContent = err.message;
    }).then(function () { btn.disabled = false; });
  });

  $('#logout').addEventListener('click', function () {
    localStorage.removeItem(KEY);
    state = { pin: '', data: null };
    $('#login-form').reset();
    show('login');
  });

  $('#refresh').addEventListener('click', function (e) {
    var b = e.target; b.disabled = true;
    load().then(function () { toast('새로 불러왔어요.'); })
      .catch(function (err) { toast(err.message); })
      .then(function () { b.disabled = false; });
  });

  $$('.tab').forEach(function (t) {
    t.addEventListener('click', function () { switchTab(t.dataset.tab); });
  });

  $('#f-student').addEventListener('change', renderFeed);
  $$('input[name=f-kind]').forEach(function (r) { r.addEventListener('change', renderFeed); });

  $('#missing-list').addEventListener('click', function (e) {
    var p = e.target.closest('.pill');
    if (p) showStudentLogs(p.dataset.name);
  });

  $('#feed').addEventListener('click', function (e) {
    var btn = e.target.closest('.save-comment');
    if (!btn) return;
    var li = btn.closest('.entry'), text = $('textarea', li).value.trim(), row = Number(li.dataset.row);
    btn.disabled = true; btn.textContent = '저장 중…';
    call({ action: 'teacherComment', row: row, name: li.dataset.name, comment: text }).then(function () {
      state.data.logs.forEach(function (l) { if (l.row === row) l.comment = text; });
      $('.saved', li).textContent = '저장했어요';
      var openQ = state.data.logs.filter(function (l) { return l.question && !l.comment; }).length;
      $('#s-questions').textContent = openQ;
    }).catch(function (err) {
      toast(err.message);
    }).then(function () {
      btn.disabled = false; btn.textContent = '저장';
    });
  });

  $('#students').addEventListener('click', function (e) {
    var li = e.target.closest('.student');
    if (!li) return;
    if (e.target.closest('.view-logs')) return showStudentLogs(li.dataset.name);
    var btn = e.target.closest('.save-assignment');
    if (!btn) return;
    var val = $('.assign-input', li).value.trim();
    btn.disabled = true;
    call({ action: 'teacherAssignment', name: li.dataset.name, assignment: val }).then(function () {
      state.data.students.forEach(function (s) { if (s.name === li.dataset.name) s.assignment = val; });
      $('.saved', li).textContent = '저장했어요';
    }).catch(function (err) {
      toast(err.message);
    }).then(function () { btn.disabled = false; });
  });

  /* ───────── 시작 ───────── */

  $('#demo-banner').hidden = !DEMO;
  var saved = localStorage.getItem(KEY);
  if (saved && !DEMO) {
    state.pin = saved;
    load().then(function () { show('home'); }).catch(function () {
      localStorage.removeItem(KEY);
      state.pin = '';
      show('login');
    });
  } else {
    show('login');
  }
})();
