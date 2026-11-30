/**
 * 연습 기록실 — Google Apps Script 백엔드
 *
 * 「연습 기록실 (티칭 사이트 데이터)」 시트를 SPREADSHEET_ID 로 열어서 씁니다.
 * 처음 한 번 setup 을 실행하고, "배포 → 새 배포 → 웹 앱"으로 배포하세요.
 */

var TZ = 'America/New_York';
var SPREADSHEET_ID = '1IsJJjl7pjGh_GK4dhgBztDhz0cWikVotUuREbVgP7Qc';
function ss_() { return SpreadsheetApp.openById(SPREADSHEET_ID); }
var SHEET = { STUDENTS: '학생', LOGS: '연습기록', ALERTS: '알림기록', CONFIG: '설정' };

// 학생 시트 열 (1부터)
var S = { NAME: 1, PIN: 2, INSTRUMENT: 3, EMAIL: 4, PHONE: 5, ALERT: 6, ASSIGNMENT: 7, LAST_ALERT: 8 };
// 연습기록 시트 열 (1부터)
var L = {
  SUBMITTED: 1, DATE: 2, NAME: 3, MODE: 4, MINUTES: 5, ITEMS: 6, GOAL: 7, GOAL_MET: 8,
  WENT_WELL: 9, HARD: 10, QUESTION: 11, CONDITION: 12, MEMO: 13, PHOTO: 14, COMMENT: 15
};

/* ───────────── 설치 ───────────── */

function setup() {
  var cfg = getConfig_();

  // 사진 폴더 만들기 (없을 때만)
  if (!cfg['사진 폴더 ID']) {
    var folder = DriveApp.createFolder('연습 기록실 사진');
    setConfig_('사진 폴더 ID', folder.getId());
  }

  // 매일 알림 트리거 다시 만들기
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'nightlyReminder') ScriptApp.deleteTrigger(t);
  });
  var hour = parseInt(cfg['알림 시각'], 10);
  if (isNaN(hour) || hour < 0 || hour > 23) hour = 22;
  ScriptApp.newTrigger('nightlyReminder').timeBased().atHour(hour).everyDays(1).inTimezone(TZ).create();

  Logger.log('설치 완료: 매일 ' + hour + '시(뉴욕)에 알림을 확인해요.');
}

/* ───────────── 웹 API ───────────── */

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'config';
  if (action === 'config') return json_({ ok: true, config: publicConfig_() });
  return json_({ ok: false, error: '알 수 없는 요청이에요.' });
}

// 사이트는 text/plain 으로 JSON 을 보내요 (CORS 사전 요청을 피하려고).
function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: '요청 형식이 잘못됐어요.' }); }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (String(body.action || '').indexOf('teacher') === 0) return json_(teacher_(body));

    var student = auth_(body.name, body.pin);
    if (!student) return json_({ ok: false, error: '이름 또는 PIN이 맞지 않아요.' });

    switch (body.action) {
      case 'login':   return json_({ ok: true, student: studentView_(student), config: publicConfig_(), logs: recentLogs_(student.name, 60) });
      case 'submit':  return json_(submit_(student, body.log || {}));
      case 'history': return json_({ ok: true, logs: recentLogs_(student.name, 60) });
      default:        return json_({ ok: false, error: '알 수 없는 요청이에요.' });
    }
  } catch (err) {
    return json_({ ok: false, error: '서버 오류: ' + err.message });
  } finally {
    lock.releaseLock();
  }
}

/* ───────────── 선생님 ───────────── */

// 「설정」 시트의 "선생님 PIN" 으로 들어와요. 10분에 10번 틀리면 잠시 막혀요.
function teacher_(body) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('teacherFails') || 0);
  if (fails >= 10) return { ok: false, error: '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해주세요.' };

  var pin = String(getConfig_()['선생님 PIN'] || '').trim();
  if (!pin || String(body.pin || '').trim() !== pin) {
    cache.put('teacherFails', String(fails + 1), 600);
    return { ok: false, error: '선생님 PIN이 맞지 않아요.' };
  }

  switch (body.action) {
    case 'teacherLogin':
    case 'teacherData':
      return teacherData_();
    case 'teacherComment':
      return teacherComment_(body);
    case 'teacherAssignment':
      return teacherAssignment_(body);
    default:
      return { ok: false, error: '알 수 없는 요청이에요.' };
  }
}

function teacherData_() {
  var rows = sheet_(SHEET.STUDENTS).getDataRange().getValues();
  var students = [];
  for (var i = 1; i < rows.length; i++) {
    var name = String(rows[i][S.NAME - 1]).trim();
    if (!name) continue;
    students.push({
      name: name,
      instrument: rows[i][S.INSTRUMENT - 1] || '',
      assignment: rows[i][S.ASSIGNMENT - 1] || '',
      alert: rows[i][S.ALERT - 1] || '',
      hasEmail: !!String(rows[i][S.EMAIL - 1]).trim()
    });
  }

  var since = Utilities.formatDate(new Date(Date.now() - 60 * 86400000), TZ, 'yyyy-MM-dd');
  var logRows = sheet_(SHEET.LOGS).getDataRange().getValues();
  var logs = [];
  for (var j = logRows.length - 1; j >= 1; j--) {
    var r = logRows[j];
    var n = String(r[L.NAME - 1]).trim();
    if (!n) continue;
    var d = r[L.DATE - 1] instanceof Date ? Utilities.formatDate(r[L.DATE - 1], TZ, 'yyyy-MM-dd') : String(r[L.DATE - 1]);
    if (d < since) continue;
    logs.push({
      row: j + 1,
      submitted: r[L.SUBMITTED - 1] instanceof Date ? r[L.SUBMITTED - 1].toISOString() : String(r[L.SUBMITTED - 1]),
      date: d,
      name: n,
      mode: r[L.MODE - 1],
      minutes: Number(r[L.MINUTES - 1]) || 0,
      items: r[L.ITEMS - 1],
      goal: r[L.GOAL - 1],
      goalMet: r[L.GOAL_MET - 1],
      wentWell: r[L.WENT_WELL - 1],
      hard: r[L.HARD - 1],
      question: r[L.QUESTION - 1],
      condition: Number(r[L.CONDITION - 1]) || 0,
      memo: r[L.MEMO - 1],
      photo: r[L.PHOTO - 1],
      comment: r[L.COMMENT - 1]
    });
  }

  return {
    ok: true,
    today: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'),
    config: publicConfig_(),
    sheetUrl: ss_().getUrl(),
    students: students,
    logs: logs
  };
}

function teacherComment_(body) {
  var row = parseInt(body.row, 10);
  var sh = sheet_(SHEET.LOGS);
  if (!(row >= 2 && row <= sh.getLastRow())) return { ok: false, error: '기록을 찾지 못했어요. 새로고침해 주세요.' };
  // 줄이 밀렸을 때 다른 학생 기록에 쓰지 않도록 이름을 한 번 더 확인해요.
  if (String(sh.getRange(row, L.NAME).getValue()).trim() !== String(body.name || '').trim()) {
    return { ok: false, error: '시트가 바뀌었어요. 새로고침한 뒤 다시 써주세요.' };
  }
  sh.getRange(row, L.COMMENT).setValue(clip_(body.comment, 2000));
  return { ok: true };
}

function teacherAssignment_(body) {
  var name = String(body.name || '').trim();
  var sh = sheet_(SHEET.STUDENTS);
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][S.NAME - 1]).trim() === name) {
      sh.getRange(i + 1, S.ASSIGNMENT).setValue(clip_(body.assignment, 500));
      return { ok: true };
    }
  }
  return { ok: false, error: '학생을 찾지 못했어요.' };
}

/* ───────────── 학생 ───────────── */

function auth_(name, pin) {
  name = String(name || '').trim();
  pin = String(pin || '').trim();
  if (!name || !pin) return null;
  var sh = sheet_(SHEET.STUDENTS);
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][S.NAME - 1]).trim() === name && String(rows[i][S.PIN - 1]).trim() === pin) {
      return {
        row: i + 1,
        name: name,
        instrument: rows[i][S.INSTRUMENT - 1],
        email: rows[i][S.EMAIL - 1],
        alert: rows[i][S.ALERT - 1],
        assignment: rows[i][S.ASSIGNMENT - 1]
      };
    }
  }
  return null;
}

function studentView_(s) {
  return { name: s.name, instrument: s.instrument || '', assignment: s.assignment || '' };
}

/* ───────────── 연습 기록 ───────────── */

function submit_(student, log) {
  var today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  var date = /^\d{4}-\d{2}-\d{2}$/.test(log.date || '') ? log.date : today;
  var minutes = Math.max(0, Math.min(1440, parseInt(log.minutes, 10) || 0));
  var condition = Math.max(1, Math.min(5, parseInt(log.condition, 10) || 3));

  var photoUrl = '';
  if (log.photo && log.photo.data) {
    photoUrl = savePhoto_(student.name, date, log.photo);
  }

  var row = [];
  row[L.SUBMITTED - 1] = new Date();
  row[L.DATE - 1] = date;
  row[L.NAME - 1] = student.name;
  row[L.MODE - 1] = clip_(log.mode, 20);
  row[L.MINUTES - 1] = minutes;
  row[L.ITEMS - 1] = clip_(log.items, 1000);
  row[L.GOAL - 1] = clip_(log.goal, 500);
  row[L.GOAL_MET - 1] = clip_(log.goalMet, 20);
  row[L.WENT_WELL - 1] = clip_(log.wentWell, 1000);
  row[L.HARD - 1] = clip_(log.hard, 1000);
  row[L.QUESTION - 1] = clip_(log.question, 1000);
  row[L.CONDITION - 1] = condition;
  row[L.MEMO - 1] = clip_(log.memo, 1000);
  row[L.PHOTO - 1] = photoUrl;
  row[L.COMMENT - 1] = '';

  var sh = sheet_(SHEET.LOGS);
  sh.appendRow(row.map(function (v) { return v === undefined ? '' : v; }));
  sh.getRange(sh.getLastRow(), L.DATE).setNumberFormat('@'); // 날짜를 글자로 유지

  return { ok: true, logs: recentLogs_(student.name, 60) };
}

function recentLogs_(name, limit) {
  var sh = sheet_(SHEET.LOGS);
  var rows = sh.getDataRange().getValues();
  var out = [];
  for (var i = rows.length - 1; i >= 1 && out.length < limit; i--) {
    var r = rows[i];
    if (String(r[L.NAME - 1]).trim() !== name) continue;
    out.push({
      submitted: r[L.SUBMITTED - 1] instanceof Date ? r[L.SUBMITTED - 1].toISOString() : String(r[L.SUBMITTED - 1]),
      date: r[L.DATE - 1] instanceof Date ? Utilities.formatDate(r[L.DATE - 1], TZ, 'yyyy-MM-dd') : String(r[L.DATE - 1]),
      mode: r[L.MODE - 1],
      minutes: Number(r[L.MINUTES - 1]) || 0,
      items: r[L.ITEMS - 1],
      goal: r[L.GOAL - 1],
      goalMet: r[L.GOAL_MET - 1],
      wentWell: r[L.WENT_WELL - 1],
      hard: r[L.HARD - 1],
      question: r[L.QUESTION - 1],
      condition: Number(r[L.CONDITION - 1]) || 0,
      memo: r[L.MEMO - 1],
      hasPhoto: !!r[L.PHOTO - 1],
      comment: r[L.COMMENT - 1]
    });
  }
  return out;
}

function savePhoto_(name, date, photo) {
  var folderId = getConfig_()['사진 폴더 ID'];
  if (!folderId) return '';
  var mime = /^image\/(jpeg|png|webp|heic)$/.test(photo.type) ? photo.type : 'image/jpeg';
  var bytes = Utilities.base64Decode(String(photo.data).replace(/^data:[^,]+,/, ''));
  if (bytes.length > 8 * 1024 * 1024) return '';
  var blob = Utilities.newBlob(bytes, mime, date + '_' + name + '.jpg');
  var file = DriveApp.getFolderById(folderId).createFile(blob);
  return file.getUrl();
}

/* ───────────── 매일 밤 알림 ───────────── */

function nightlyReminder() {
  var cfg = getConfig_();
  var today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  var submitted = submittedNames_(today);

  var students = sheet_(SHEET.STUDENTS).getDataRange().getValues();
  var done = [], missing = [];
  var emailOn = cfg['이메일 알림'] === '켜기';
  var siteUrl = cfg['사이트 주소'] || '';
  var studio = cfg['스튜디오 이름'] || '연습 기록실';

  for (var i = 1; i < students.length; i++) {
    var r = students[i];
    var name = String(r[S.NAME - 1]).trim();
    if (!name || name === '예시 학생') continue;

    if (submitted[name]) { done.push(name + ' (' + submitted[name] + '분)'); continue; }
    missing.push(name);

    var email = String(r[S.EMAIL - 1]).trim();
    if (!emailOn || r[S.ALERT - 1] !== '켜기' || !email) continue;

    var result = '보냄';
    try {
      MailApp.sendEmail({
        to: email,
        subject: '[' + studio + '] 오늘 연습 기록을 남겨주세요',
        body: name + ' 님, 오늘 연습 기록이 아직 없어요.\n\n' +
              (r[S.ASSIGNMENT - 1] ? '이번 주 과제: ' + r[S.ASSIGNMENT - 1] + '\n\n' : '') +
              '짧게라도 오늘 한 연습을 적어주세요.\n' + (siteUrl ? siteUrl + '\n' : '') +
              '\n— ' + studio
      });
      sheet_(SHEET.STUDENTS).getRange(i + 1, S.LAST_ALERT).setValue(new Date());
    } catch (err) {
      result = '실패: ' + err.message;
    }
    sheet_(SHEET.ALERTS).appendRow([new Date(), today, name, '이메일', result]);
  }

  var teacher = String(cfg['선생님 이메일'] || '').trim();
  if (teacher) {
    MailApp.sendEmail({
      to: teacher,
      subject: '[' + studio + '] ' + today + ' 제출 현황 (' + done.length + '/' + (done.length + missing.length) + ')',
      body: '제출: ' + (done.length ? done.join(', ') : '없음') + '\n' +
            '미제출: ' + (missing.length ? missing.join(', ') : '없음') + '\n\n' +
            '시트: ' + ss_().getUrl()
    });
  }
}

function submittedNames_(date) {
  var rows = sheet_(SHEET.LOGS).getDataRange().getValues();
  var map = {};
  for (var i = 1; i < rows.length; i++) {
    var d = rows[i][L.DATE - 1];
    d = d instanceof Date ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : String(d);
    if (d !== date) continue;
    var n = String(rows[i][L.NAME - 1]).trim();
    map[n] = (map[n] || 0) + (Number(rows[i][L.MINUTES - 1]) || 0);
  }
  return map;
}

/* ───────────── 설정 ───────────── */

function getConfig_() {
  var rows = sheet_(SHEET.CONFIG).getDataRange().getValues();
  var cfg = {};
  for (var i = 1; i < rows.length; i++) cfg[String(rows[i][0]).trim()] = rows[i][1];
  return cfg;
}

function setConfig_(key, value) {
  var sh = sheet_(SHEET.CONFIG);
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === key) { sh.getRange(i + 1, 2).setValue(value); return; }
  }
  sh.appendRow([key, value, '']);
}

function publicConfig_() {
  var cfg = getConfig_();
  return { studio: cfg['스튜디오 이름'] || '연습 기록실', tagline: cfg['소개 문구'] || '' };
}

/* ───────────── 도구 ───────────── */

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('「' + name + '」 시트가 없어요.');
  return sh;
}

function clip_(v, n) { return String(v == null ? '' : v).slice(0, n); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
