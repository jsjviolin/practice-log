(function () {
  'use strict';

  var API = (window.PRACTICE_API_URL || '').trim();
  var DEMO = !API;
  var TZ = 'America/New_York';
  var ITEMS = ['스케일', '에튀드', '곡', '오케스트라 발췌', '초견', '이론 · 청음'];
  var KEY = { auth: 'pr.auth', timer: 'pr.timer', demo: 'pr.demo' };

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  var state = { name: '', pin: '', student: null, logs: [] };

  /* ───────── 날짜 ───────── */

  function ymd(d) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  }
  function addDays(str, n) {
    var p = str.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n, 12));
    return d.toISOString().slice(0, 10);
  }
  function weekday(str) {
    var p = str.split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)).getUTCDay();
  }
  function prettyDate(str) {
    var p = str.split('-').map(Number);
    return p[1] + '월 ' + p[2] + '일 (' + '일월화수목금토'[weekday(str)] + ')';
  }

  /* ───────── API ───────── */

  function call(payload) {
    if (DEMO) return demoCall(payload);
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow'
    }).then(function (r) {
      if (!r.ok) throw new Error('서버에 연결하지 못했어요.');
      return r.json();
    }).then(function (res) {
      if (!res.ok) throw new Error(res.error || '문제가 생겼어요.');
      return res;
    });
  }

  // 체험 모드: 시트 대신 localStorage 를 써요.
  function demoCall(p) {
    var db = JSON.parse(localStorage.getItem(KEY.demo) || 'null') || {
      students: [{ name: '예시 학생', pin: '1234', instrument: '바이올린', assignment: '카이저 8번: 활 나누기 정확하게' }],
      logs: [
        { date: addDays(ymd(new Date()), -1), name: '예시 학생', mode: '타이머', minutes: 40, items: '스케일 10분, 에튀드 30분', goal: '활 나누기 고르게', goalMet: '절반', wentWell: '현 이동이 깔끔해졌다', hard: '끝부분 활이 모자람', question: '', condition: 4, memo: '', hasPhoto: false, comment: '좋아요! 활을 시작부터 조금 아껴 써보세요.' },
        { date: addDays(ymd(new Date()), -2), name: '예시 학생', mode: '직접 입력', minutes: 25, items: '곡 25분', goal: '', goalMet: '', wentWell: '', hard: '', question: '비브라토 연습은 언제부터?', condition: 3, memo: '', hasPhoto: false, comment: '' }
      ]
    };
    var save = function () { localStorage.setItem(KEY.demo, JSON.stringify(db)); };
    var s = db.students.filter(function (x) { return x.name === String(p.name).trim() && x.pin === String(p.pin).trim(); })[0];
    var mine = function () { return db.logs.filter(function (l) { return l.name === s.name; }).slice().reverse(); };

    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        if (!s) return reject(new Error('이름 또는 PIN이 맞지 않아요.'));
        if (p.action === 'login') return resolve({ ok: true, student: s, config: {}, logs: mine() });
        if (p.action === 'submit') {
          var l = p.log;
          db.logs.push({ submitted: new Date().toISOString(), date: l.date, name: s.name, mode: l.mode, minutes: l.minutes, items: l.items, goal: l.goal, goalMet: l.goalMet, wentWell: l.wentWell, hard: l.hard, question: l.question, condition: l.condition, memo: l.memo, hasPhoto: !!l.photo, comment: '' });
          save();
          return resolve({ ok: true, logs: mine() });
        }
        reject(new Error('알 수 없는 요청'));
      }, 250);
    });
  }

  function loadConfig() {
    if (DEMO) return;
    fetch(API + '?action=config').then(function (r) { return r.json(); }).then(function (res) {
      if (res.ok) applyConfig(res.config);
    }).catch(function () {});
  }
  function applyConfig(c) {
    if (!c) return;
    if (c.studio) { $('#studio').textContent = c.studio; document.title = c.studio; $('.foot').textContent = c.studio; }
    if (c.tagline) $('#tagline').textContent = c.tagline;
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
    toastTimer = setTimeout(function () { t.hidden = true; }, 2800);
  }

  function renderHome() {
    var s = state.student;
    $('#hello-name').textContent = s.name + ' 님, 안녕하세요';
    $('#hello-sub').textContent = (s.instrument ? s.instrument + ' · ' : '') + prettyDate(ymd(new Date()));
    $('#assignment').hidden = !s.assignment;
    $('#assignment-text').textContent = s.assignment || '';
    renderStats();
    renderHistory();
  }

  function minutesByDate() {
    var m = {};
    state.logs.forEach(function (l) { m[l.date] = (m[l.date] || 0) + (Number(l.minutes) || 0); });
    return m;
  }

  function renderStats() {
    var m = minutesByDate();
    var today = ymd(new Date());

    // 연속 기록: 오늘 기록이 없으면 어제부터 셈
    var d = m[today] ? today : addDays(today, -1), streak = 0;
    while (m[d] !== undefined) { streak++; d = addDays(d, -1); }

    // 이번 주 (월요일 시작)
    var monday = addDays(today, -((weekday(today) + 6) % 7));
    var week = 0, days = 0;
    for (var i = 0; i < 7; i++) {
      var k = addDays(monday, i);
      if (m[k] !== undefined) { week += m[k]; days++; }
    }
    $('#stat-streak').textContent = streak;
    $('#stat-week').textContent = week;
    $('#stat-days').textContent = days;

    // 최근 7일 막대
    var keys = [];
    for (var j = 6; j >= 0; j--) keys.push(addDays(today, -j));
    var max = Math.max.apply(null, keys.map(function (k) { return m[k] || 0; }).concat([30]));
    $('#week-bars').innerHTML = keys.map(function (k) {
      var v = m[k] || 0;
      var h = v ? Math.max(4, Math.round(v / max * 100)) : 2;
      return '<div class="bar' + (k === today ? ' today' : '') + '" title="' + k + ': ' + v + '분">' +
        '<b>' + (v || '') + '</b><div class="track"><i class="' + (v ? '' : 'zero') + '" style="height:' + h + '%"></i></div>' +
        '<span>' + '일월화수목금토'[weekday(k)] + '</span></div>';
    }).join('');

    $('#today-done').hidden = m[today] === undefined;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderHistory() {
    var list = $('#history');
    $('#history-empty').hidden = state.logs.length > 0;
    var sorted = state.logs.slice().sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : String(b.submitted || '').localeCompare(String(a.submitted || ''));
    });
    list.innerHTML = sorted.map(function (l) {
      var rows = [
        ['항목', l.items], ['목표', l.goal ? l.goal + (l.goalMet ? ' — ' + l.goalMet : '') : ''],
        ['잘된 점', l.wentWell], ['어려운 점', l.hard], ['질문', l.question],
        ['컨디션', l.condition ? '●'.repeat(l.condition) + '○'.repeat(5 - l.condition) : ''],
        ['메모', l.memo], ['사진', l.hasPhoto ? '올림' : '']
      ].filter(function (r) { return r[1]; });
      return '<li class="entry"><header><h3>' + esc(prettyDate(l.date)) + '</h3><span class="min">' + esc(l.minutes) + '분</span></header>' +
        (rows.length ? '<dl>' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('') + '</dl>' : '') +
        (l.comment ? '<div class="comment"><b>선생님 코멘트</b>' + esc(l.comment) + '</div>' : '') +
        '</li>';
    }).join('');
  }

  /* ───────── 로그인 ───────── */

  function login(name, pin, remember) {
    return call({ action: 'login', name: name, pin: pin }).then(function (res) {
      state.name = name; state.pin = pin;
      state.student = res.student; state.logs = res.logs || [];
      applyConfig(res.config);
      if (remember) localStorage.setItem(KEY.auth, JSON.stringify({ name: name, pin: pin }));
      renderHome();
      resetForm();
      show('home');
    });
  }

  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = $('button', f);
    $('#login-error').textContent = '';
    btn.disabled = true;
    login(f.name.value.trim(), f.pin.value.trim(), f.remember.checked)
      .catch(function (err) { $('#login-error').textContent = err.message; })
      .then(function () { btn.disabled = false; });
  });

  $('#logout').addEventListener('click', function () {
    localStorage.removeItem(KEY.auth);
    state = { name: '', pin: '', student: null, logs: [] };
    $('#login-form').reset();
    show('login');
  });

  /* ───────── 탭 ───────── */

  $$('.tab').forEach(function (t) {
    t.addEventListener('click', function () {
      $$('.tab').forEach(function (x) { x.classList.toggle('active', x === t); });
      $$('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== t.dataset.tab; });
    });
  });

  /* ───────── 연습 항목 ───────── */

  $('#items').innerHTML = ITEMS.map(function (name, i) {
    return '<div class="item"><label><input type="checkbox" data-item="' + i + '"> ' + name + '</label>' +
      '<input type="number" min="0" max="600" inputmode="numeric" placeholder="분" aria-label="' + name + ' 분" data-min="' + i + '"></div>';
  }).join('');
  $('#items').addEventListener('input', function (e) {
    var row = e.target.closest('.item');
    var cb = $('input[type=checkbox]', row);
    if (e.target.type === 'number' && e.target.value) cb.checked = true;
    row.classList.toggle('on', cb.checked);
  });

  function collectItems() {
    var out = [], sum = 0;
    $$('.item').forEach(function (row, i) {
      if (!$('input[type=checkbox]', row).checked) return;
      var m = parseInt($('input[type=number]', row).value, 10);
      if (m > 0) sum += m;
      out.push(ITEMS[i] + (m > 0 ? ' ' + m + '분' : ''));
    });
    var other = $('#log-form').itemOther.value.trim();
    if (other) out.push(other);
    return { text: out.join(', '), sum: sum };
  }

  /* ───────── 타이머 ───────── */

  // { start: epoch ms | null, acc: 누적 ms }
  function getTimer() { return JSON.parse(localStorage.getItem(KEY.timer) || '{"start":null,"acc":0}'); }
  function setTimer(t) { localStorage.setItem(KEY.timer, JSON.stringify(t)); }
  function elapsed(t) { return t.acc + (t.start ? Date.now() - t.start : 0); }
  function timerMinutes() { return Math.round(elapsed(getTimer()) / 60000); }

  function paintTimer() {
    var t = getTimer(), s = Math.floor(elapsed(t) / 1000);
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    $('#timer-display').textContent = pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
    $('#timer-start').textContent = t.start ? '일시정지' : (t.acc ? '계속' : '시작');
    $('#timer-box').classList.toggle('running', !!t.start);
  }
  $('#timer-start').addEventListener('click', function () {
    var t = getTimer();
    if (t.start) { t.acc += Date.now() - t.start; t.start = null; } else { t.start = Date.now(); }
    setTimer(t); paintTimer();
  });
  $('#timer-reset').addEventListener('click', function () {
    if (elapsed(getTimer()) > 60000 && !confirm('타이머를 0으로 돌릴까요?')) return;
    setTimer({ start: null, acc: 0 }); paintTimer();
  });
  setInterval(paintTimer, 1000);

  function syncMode() {
    var manual = $('#log-form').mode.value === '직접 입력';
    $('#timer-box').hidden = manual;
    $('#manual-box').hidden = !manual;
  }
  $$('input[name=mode]').forEach(function (r) { r.addEventListener('change', syncMode); });

  /* ───────── 사진 ───────── */

  var photo = null;
  $('#log-form').photo.addEventListener('change', function (e) {
    var file = e.target.files[0];
    photo = null; $('#photo-preview').hidden = true;
    if (!file) return;
    shrink(file, 1600, 0.82).then(function (dataUrl) {
      photo = { type: 'image/jpeg', data: dataUrl };
      $('#photo-preview').src = dataUrl; $('#photo-preview').hidden = false;
      $('.file span').textContent = file.name;
    }).catch(function () { toast('사진을 읽지 못했어요. 다른 사진을 골라주세요.'); });
  });

  function shrink(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  /* ───────── 제출 ───────── */

  function resetForm() {
    var f = $('#log-form');
    f.reset();
    f.date.value = ymd(new Date());
    f.date.max = ymd(new Date());
    $$('.item').forEach(function (r) { r.classList.remove('on'); });
    photo = null; $('#photo-preview').hidden = true;
    $('.file span').textContent = '악보나 연습 사진 올리기 (선택)';
    $('#log-error').textContent = '';
    syncMode();
  }

  $('#log-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, err = $('#log-error');
    err.textContent = '';

    var items = collectItems();
    var mode = f.mode.value;
    var minutes = mode === '타이머' ? timerMinutes() : parseInt(f.minutes.value, 10) || 0;
    if (!minutes && items.sum) minutes = items.sum;
    if (!minutes) {
      err.textContent = mode === '타이머' ? '타이머를 켜고 연습하거나, "직접 입력"으로 시간을 적어주세요.' : '연습 시간을 분으로 적어주세요.';
      return;
    }

    var btn = $('#submit-btn');
    btn.disabled = true; btn.textContent = '저장하는 중…';

    call({
      action: 'submit', name: state.name, pin: state.pin,
      log: {
        date: f.date.value, mode: mode, minutes: minutes, items: items.text,
        goal: f.goal.value.trim(), goalMet: f.goalMet.value,
        wentWell: f.wentWell.value.trim(), hard: f.hard.value.trim(), question: f.question.value.trim(),
        condition: f.condition.value, memo: f.memo.value.trim(), photo: photo
      }
    }).then(function (res) {
      state.logs = res.logs || state.logs;
      if (mode === '타이머') setTimer({ start: null, acc: 0 });
      resetForm(); paintTimer(); renderStats(); renderHistory();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast(minutes + '분 연습을 기록했어요. 수고했어요!');
    }).catch(function (e2) {
      err.textContent = e2.message + ' 잠시 후 다시 눌러주세요.';
    }).then(function () {
      btn.disabled = false; btn.textContent = '기록 남기기';
    });
  });

  /* ───────── 시작 ───────── */

  $('#demo-banner').hidden = !DEMO;
  loadConfig();
  paintTimer();
  syncMode();

  var saved = JSON.parse(localStorage.getItem(KEY.auth) || 'null');
  if (saved) {
    login(saved.name, saved.pin, true).catch(function () {
      localStorage.removeItem(KEY.auth);
      show('login');
    });
  } else {
    show('login');
  }
})();
