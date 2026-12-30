/**
 * もくひょうの山：保存・読みアプリ連動・カレンダー連携（スプレッドシートに紐づけた Apps Script に貼る）
 *
 * はじめに1回だけ setup() を実行する。
 *   ・「設定」「データ」「きろく」「ふりかえり」「ちょうせん」タブを作る
 *   ・アクセスキーを作って「実行ログ」に出す
 *   ・Seed.gs があれば、最初の内容を入れる
 *   ・15分ごとに動く tick を登録する（読みアプリの回数、カレンダー、きろくの更新）
 * そのあと「デプロイ → 新しいデプロイ → ウェブアプリ」で公開する。
 */

var TZ = 'Asia/Tokyo';
var YEAR = 2027;
var SH_SET = '設定', SH_DATA = 'データ', SH_LOG = 'きろく', SH_REV = 'ふりかえり', SH_CHA = 'ちょうせん', SH_IG = 'インスタ';
var COLS = ['kids', 'areas', 'week', 'lessons', 'events', 'logs', 'reviews', 'seeds', 'photos'];
var CAL_COLS = ['kids', 'week', 'lessons', 'events'];
var DATA_HEADERS = ['ID', '種類', '中身', '番号', '更新日時'];
var LOG_HEADERS = ['日付', '曜日', 'なまえ', '毎日やること', '回数', '目標の回数', '全部できた', '家でやること', 'できた'];
var REV_HEADERS = ['月', 'なまえ', '分野', '評価', 'ひとこと'];
var CHA_HEADERS = ['なまえ', '種類', '内容', '月', '日', 'やった', 'メモ'];
var IG_HEADERS = ['日付', 'なまえ', '投稿', 'フォロワー', 'フォロワーの目標'];
var WD = ['月', '火', '水', '木', '金', '土', '日'];
var CAL_DAYS = 56;       // 習い事と家でやることは、8週間先まで入れる
var CAL_BATCH = 120;     // 1回に作る予定の上限（多すぎると Google に止められるため）
var MAX_JSON = 40000;

/* ---------- はじめの準備 ---------- */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TZ);
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', ss.getId());
  sheet_(SH_SET, ['設定', '値', '状態']);
  sheet_(SH_DATA, DATA_HEADERS);
  sheet_(SH_LOG, LOG_HEADERS);
  sheet_(SH_REV, REV_HEADERS);
  sheet_(SH_CHA, CHA_HEADERS);
  sheet_(SH_IG, IG_HEADERS);

  var seed = (typeof SEED !== 'undefined') ? SEED : { docs: {}, settings: {} };
  if (!Object.keys(load_().docs).length) {
    commit_(Object.keys(seed.docs || {}).map(function (p) { return { op: 'set', path: p, data: seed.docs[p] }; }));
  }
  var set = settings_(), sh = book_().getSheetByName(SH_SET);
  var want = [['記録をはじめる日', YEAR + '-01-01'], ['カレンダーに入れる', 'はい']];
  kids_(load_().docs).forEach(function (k) { want.push([k.name + '：読みアプリのシートURL', '']); });
  want.forEach(function (w) {
    if (set[w[0]] === undefined) {
      sh.getRange(sh.getLastRow() + 1, 1, 1, 2).setNumberFormat('@').setValues([[w[0], (seed.settings || {})[w[0]] || w[1]]]);
    }
  });

  var key = props.getProperty('ACCESS_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
    props.setProperty('ACCESS_KEY', key);
  }
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(15).create();
  props.setProperty('CAL_DIRTY', '1');
  props.setProperty('LOG_DIRTY', '1');
  folder_();
  tick();
  console.log('アクセスキー：' + key);
  console.log('入っている内容：' + Object.keys(load_().docs).length + '件');
}

/** アクセスキーをもう一度見たいとき */
function showKey() {
  console.log('アクセスキー：' + PropertiesService.getScriptProperties().getProperty('ACCESS_KEY'));
}

/** 15分ごと。読みアプリの回数をとり、変わったものがあればカレンダーと見やすい表を作りなおす */
function tick() {
  var props = PropertiesService.getScriptProperties();
  var today = today_(), newDay = props.getProperty('LAST_DAY') !== today;
  pullYomi_();
  if (newDay || props.getProperty('CAL_DIRTY') === '1') {
    props.setProperty('CAL_DIRTY', '0');
    try {
      if (syncCalendar_()) props.setProperty('CAL_DIRTY', '1');
      status_('カレンダーに入れる', stamp_() + ' 更新');
    } catch (err) {
      props.setProperty('CAL_DIRTY', '1');
      status_('カレンダーに入れる', 'エラー：' + msg_(err));
    }
  }
  if (newDay || props.getProperty('LOG_DIRTY') === '1') {
    props.setProperty('LOG_DIRTY', '0');
    writeTables_();
  }
  props.setProperty('LAST_DAY', today);
}

/* ---------- API ---------- */

function doGet() {
  return ContentService.createTextOutput('ok');
}

function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var key = PropertiesService.getScriptProperties().getProperty('ACCESS_KEY');
    if (!key || body.key !== key) return json_({ ok: false, error: 'bad-key' });
    switch (body.action) {
      case 'ping': out = { ok: true, kids: kids_(load_().docs).map(function (k) { return { id: k.id, name: k.name }; }) }; break;
      case 'sync': out = since_(body.since); break;
      case 'pull': pullYomi_(true); out = since_(body.since); break;
      case 'write': commit_(body.ops || []); out = since_(body.since); break;
      case 'photoPut': out = { ok: true, id: photoPut_(body.data) }; break;
      case 'photoGet': out = { ok: true, data: photoGet_(body.id) }; break;
      case 'photoDel': photoDel_(body.id); out = { ok: true }; break;
      default: out = { ok: false, error: 'unknown-action' };
    }
  } catch (err) {
    out = { ok: false, error: msg_(err) };
  }
  return json_(out);
}

/* ---------- データ（1行に1つ。中身は JSON） ---------- */

function load_() {
  var sh = book_().getSheetByName(SH_DATA), n = sh.getLastRow() - 1;
  var docs = {}, rows = {}, revs = {}, max = 0;
  if (n > 0) {
    sh.getRange(2, 1, n, 4).getValues().forEach(function (r, i) {
      if (!r[0]) return;
      rows[r[0]] = i + 2;
      revs[r[0]] = Number(r[3]) || 0;
      if (revs[r[0]] > max) max = revs[r[0]];
      if (r[2]) docs[r[0]] = JSON.parse(r[2]);
    });
  }
  return { docs: docs, rows: rows, revs: revs, max: max, sheet: sh, last: n + 1 };
}

function since_(since) {
  var props = PropertiesService.getScriptProperties();
  var from = Number(since) || 0;
  if (from && from === Number(props.getProperty('REV'))) return { ok: true, rev: from, changes: [] };
  var d = load_();
  var changes = Object.keys(d.revs).filter(function (p) { return d.revs[p] > from; }).map(function (p) {
    return { path: p, data: d.docs[p] || null };
  });
  return { ok: true, rev: d.max, changes: changes };
}

function merge_(a, b) {
  var o = {};
  Object.keys(a || {}).forEach(function (k) { o[k] = a[k]; });
  Object.keys(b).forEach(function (k) {
    var v = b[k];
    o[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge_(o[k] && typeof o[k] === 'object' ? o[k] : {}, v) : v;
  });
  return o;
}

function commit_(ops) {
  if (!ops.length) return;
  ops.forEach(function (o) {
    var m = /^([a-z]+)\/([\w-]{1,80})$/.exec(String(o.path));
    if (!m || COLS.indexOf(m[1]) < 0 || ['set', 'update', 'delete'].indexOf(o.op) < 0) throw new Error('bad-op');
    if (o.op !== 'delete' && (!o.data || typeof o.data !== 'object' || Array.isArray(o.data))) throw new Error('bad-op');
  });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var d = load_(), rev = d.max, touched = {}, props = PropertiesService.getScriptProperties();
    ops.forEach(function (o) {
      if (o.op === 'delete') { if (d.docs[o.path]) { delete d.docs[o.path]; touched[o.path] = true; } return; }
      if (o.op === 'update' && !d.docs[o.path]) return;   // ほかの端末で消されたものは、作りなおさない
      var next = o.op === 'set' ? o.data : merge_(d.docs[o.path], o.data);
      if (JSON.stringify(next).length > MAX_JSON) throw new Error('too-large');
      if (JSON.stringify(next) === JSON.stringify(d.docs[o.path])) return;
      d.docs[o.path] = next;
      touched[o.path] = true;
    });
    var paths = Object.keys(touched), now = stamp_(), added = [];
    if (!paths.length) return;
    paths.forEach(function (p) {
      rev++;
      var row = [p, p.split('/')[0], d.docs[p] ? JSON.stringify(d.docs[p]) : '', rev, now];
      if (d.rows[p]) d.sheet.getRange(d.rows[p], 1, 1, 5).setValues([row]);
      else added.push(row);
    });
    if (added.length) d.sheet.getRange(d.last + 1, 1, added.length, 5).setValues(added);
    SpreadsheetApp.flush();
    props.setProperty('REV', String(rev));
    var cols = paths.map(function (p) { return p.split('/')[0]; });
    if (cols.some(function (c) { return CAL_COLS.indexOf(c) >= 0; })) props.setProperty('CAL_DIRTY', '1');
    props.setProperty('LOG_DIRTY', '1');
  } finally {
    lock.releaseLock();
  }
}

function kids_(docs) {
  return list_(docs, 'kids').sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
}

function list_(docs, col, kid) {
  return Object.keys(docs).filter(function (p) { return p.indexOf(col + '/') === 0; }).map(function (p) {
    return merge_(docs[p], { id: p.slice(col.length + 1) });
  }).filter(function (x) { return !kid || x.kid === kid; });
}

/* ---------- 読みアプリの回数 ---------- */

/** 「結果」の行から、日ごとの「最後までやった回数」を数える（読みアプリの画面の回数と同じ数え方） */
function countGames_(rows) {
  var by = {};
  rows.forEach(function (r) {
    if (!r[0] || !r[2] || Number(r[2]) !== Number(r[3])) return;
    (by[r[0]] || (by[r[0]] = {}))[r[1]] = true;
  });
  var out = {};
  Object.keys(by).forEach(function (d) { out[d] = Object.keys(by[d]).length; });
  return out;
}

function pullYomi_(quick) {
  var cache = CacheService.getScriptCache();
  if (quick && cache.get('YOMI')) return;
  cache.put('YOMI', '1', 45);
  var set = settings_(), d = load_().docs, today = today_(), ops = [];
  var start = dateStr_(set['記録をはじめる日']) || YEAR + '-01-01';
  kids_(d).forEach(function (k) {
    var name = k.name + '：読みアプリのシートURL', url = set[name] || '';
    if (!!k.auto !== !!url) ops.push({ op: 'update', path: 'kids/' + k.id, data: { auto: !!url } });
    if (!url) return;
    try {
      var sh = SpreadsheetApp.openByUrl(url).getSheetByName('結果');
      var heads = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
      var c = ['日付', 'セッション', '何問目', '全問数'].map(function (h) { return heads.indexOf(h); });
      if (c.some(function (i) { return i < 0; })) throw new Error('「結果」タブの列が見つかりません');
      var last = sh.getLastRow(), n = Math.min(last - 1, 3000);
      if (n < 1) return;
      var rows = sh.getRange(last - n + 1, 1, n, Math.max.apply(null, c) + 1).getValues().map(function (r) {
        return [dateStr_(r[c[0]]), String(r[c[1]]), r[c[2]], r[c[3]]];
      });
      var games = countGames_(rows), cut = n < last - 1 ? rows[0][0] : '';   // 途中から読んだ日は数えない
      Object.keys(games).forEach(function (day) {
        if (day < start || day > today || day <= cut || day < addDays_(today, -14)) return;
        if (k.dailyFrom && day < k.dailyFrom) return;
        var p = 'logs/' + k.id + '-' + day, old = d[p], cnt = games[day];
        if (old && (old.n || 0) >= cnt) return;
        var full = cnt >= (Number(k.dailyCount) || 1);
        ops.push(old ? { op: 'update', path: p, data: { n: cnt, full: full } }
          : { op: 'set', path: p, data: { kid: k.id, date: day, n: cnt, full: full } });
      });
      if (!quick) status_(name, stamp_() + ' 読みこみ済み（今日 ' + (games[today] || 0) + '回）');
    } catch (err) {
      status_(name, 'エラー：' + msg_(err));
    }
  });
  commit_(ops);
}

/* ---------- Google カレンダー ---------- */

/** そのとき入っているべき予定を計算する（カレンダーにはさわらない） */
function plan_(docs, kid, today) {
  var out = [];
  var lessons = list_(docs, 'lessons', kid), week = {};
  list_(docs, 'week', kid).forEach(function (w) { week[w.dow] = w; });
  for (var n = 0; n < CAL_DAYS; n++) {
    var day = addDays_(today, n), i = dow_(day);
    lessons.forEach(function (l) {
      var t = String((l.times || [])[i] || '').split('-');
      if ((l.days || []).indexOf(i) < 0 || !t[0] || !t[1]) return;
      if (Number(l.every) === 2 && l.from && Math.abs(weekNo_(day) - weekNo_(l.from)) % 2) return;
      out.push({ id: 'l-' + l.id, title: l.name, day: day, s: t[0], e: t[1] });
    });
    var w = week[i];
    if (w && w.task && w.time) out.push({ id: 'w-' + w.id, title: w.task, day: day, s: w.time, e: plus_(w.time, 30) });
  }
  list_(docs, 'events', kid).forEach(function (v) {
    if (!v.month || !v.day) return;
    var day = YEAR + '-' + two_(v.month) + '-' + two_(v.day);
    if (day < today || new Date(day + 'T00:00:00Z').getUTCMonth() + 1 !== Number(v.month)) return;
    out.push({ id: 'e-' + v.id, title: (v.flag ? '【挑戦】' : '') + v.title, day: day, s: v.time || '', e: v.time ? plus_(v.time, 60) : '', note: v.note || '' });
  });
  out.forEach(function (x) { x.tag = [x.id, x.day, x.s, x.e, x.title, x.note || ''].join('|').slice(0, 900); });
  return out;
}

/** 今日から先だけを直す。すぎた予定と、手で入れた予定にはさわらない。まだ残りがあれば true */
function syncCalendar_() {
  var docs = load_().docs, today = today_(), on = settings_()['カレンダーに入れる'] === 'はい', left = false;
  var props = PropertiesService.getScriptProperties(), made = 0;
  kids_(docs).forEach(function (k) {
    var id = props.getProperty('CAL_' + k.id), cal = id && CalendarApp.getCalendarById(id);
    if (!cal) {
      if (!on) return;
      cal = CalendarApp.createCalendar(k.name + 'の予定', { timeZone: TZ });
      props.setProperty('CAL_' + k.id, cal.getId());
    }
    var want = {};
    (on ? plan_(docs, k.id, today) : []).forEach(function (x) { want[x.tag] = x; });
    cal.getEvents(at_(today, '00:00'), at_(addDays_(today, 400), '00:00')).forEach(function (ev) {
      var tag = ev.getTag('mokuhyo');
      if (!tag) return;
      if (want[tag]) delete want[tag];
      else if (tag.split('|')[1] < today) return;   // すぎた予定は残す
      else { ev.deleteEvent(); Utilities.sleep(60); }
    });
    Object.keys(want).forEach(function (tag) {
      if (made >= CAL_BATCH) { left = true; return; }
      var x = want[tag], opt = { description: x.note || '' };
      var ev = x.s ? cal.createEvent(x.title, at_(x.day, x.s), at_(x.day, x.e), opt) : cal.createAllDayEvent(x.title, allDay_(x.day), opt);
      ev.setTag('mokuhyo', tag);
      made++;
      Utilities.sleep(60);
    });
  });
  return left;
}

/* ---------- 見やすい表（あとで見返す・ほかで使うため） ---------- */

function tables_(docs) {
  var kids = kids_(docs), name = {}, area = {}, mark = { o: '○', t: '△', x: '×' };
  kids.forEach(function (k) { name[k.id] = k; });
  list_(docs, 'areas').forEach(function (a) { area[a.id] = a.label; });
  var all = list_(docs, 'logs').filter(function (l) { return name[l.kid]; }).sort(function (a, b) {
    return a.date < b.date ? -1 : a.date > b.date ? 1 : (name[a.kid].order || 0) - (name[b.kid].order || 0);
  });
  var insta = all.filter(function (l) { return l.ig || l.fol !== undefined; }).map(function (l) {
    return [l.date, name[l.kid].name, l.ig || 0, l.fol === undefined ? '' : l.fol, (name[l.kid].insta || {}).goal || ''];
  });
  var logs = all.filter(function (l) { return l.n !== undefined || l.task !== undefined; }).map(function (l) {
    var k = name[l.kid];
    return [l.date, WD[dow_(l.date)], k.name, l.n === undefined ? '' : k.dailyText || '', l.n === undefined ? '' : l.n,
      l.n === undefined ? '' : Number(k.dailyCount) || '', l.full ? '○' : '', l.what || '', l.task ? '○' : ''];
  });
  var revs = [];
  list_(docs, 'reviews').filter(function (r) { return name[r.kid]; }).sort(function (a, b) { return a.month - b.month; }).forEach(function (r) {
    ['hobby', 'study', 'new'].forEach(function (v, i) {
      var m = (r.marks || {})[v];
      if (m || (i === 0 && r.memo)) revs.push([r.month, name[r.kid].name, area[r.kid + '-' + v] || v, mark[m] || '', i === 0 ? r.memo || '' : '']);
    });
  });
  var cha = list_(docs, 'events').filter(function (e) { return e.flag && name[e.kid]; }).map(function (e) {
    return [name[e.kid].name, '挑戦の旗', e.title, e.month || '', e.day || '', e.done ? '○' : '', e.note || ''];
  }).concat(list_(docs, 'seeds').filter(function (s) { return s.picked && name[s.kid]; }).map(function (s) {
    return [name[s.kid].name, '新しいちょうせん', s.title, '', '', s.done ? '○' : '', s.genre || ''];
  }));
  return { logs: logs, revs: revs, cha: cha, insta: insta };
}

function writeTables_() {
  var t = tables_(load_().docs);
  table_(SH_LOG, LOG_HEADERS, t.logs);
  table_(SH_REV, REV_HEADERS, t.revs);
  table_(SH_CHA, CHA_HEADERS, t.cha);
  table_(SH_IG, IG_HEADERS, t.insta);
}

function table_(name, heads, rows) {
  var sh = sheet_(name, heads), old = sh.getLastRow();
  if (old > 1) sh.getRange(2, 1, old - 1, heads.length).clearContent();
  if (!rows.length) return;
  if (heads[0] === '日付') sh.getRange(2, 1, rows.length, 1).setNumberFormat('@');
  sh.getRange(2, 1, rows.length, heads.length).setValues(rows.map(function (r) { return r.map(safe_); }));
}

// 子どもが書いた文が「=」などで始まっても、計算式にしない
function safe_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }

/* ---------- 写真（自分のドライブのフォルダに入れる。公開はしない） ---------- */

function folder_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('PHOTO_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (err) { /* 消されていたら作りなおす */ } }
  var f = DriveApp.createFolder('もくひょうの山 写真');
  props.setProperty('PHOTO_FOLDER', f.getId());
  return f;
}

function photoPut_(data) {
  var bytes = Utilities.base64Decode(String(data || ''));
  if (bytes.length < 100 || bytes.length > 3000000) throw new Error('bad-photo');
  return folder_().createFile(Utilities.newBlob(bytes, 'image/jpeg', stamp_().replace(/[ :]/g, '-') + '.jpg')).getId();
}

// このアプリの写真フォルダに入っているものだけを返す（ドライブのほかのファイルは読めない）
function photoFile_(id) {
  if (!/^[\w-]{10,100}$/.test(String(id))) throw new Error('bad-photo');
  var file = DriveApp.getFileById(id), ps = file.getParents(), want = folder_().getId();
  while (ps.hasNext()) if (ps.next().getId() === want) return file;
  throw new Error('bad-photo');
}

function photoGet_(id) { return Utilities.base64Encode(photoFile_(id).getBlob().getBytes()); }
function photoDel_(id) { photoFile_(id).setTrashed(true); }

/* ---------- 小さい部品 ---------- */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function book_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(name, heads) {
  var ss = book_(), sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (!sh.getLastRow()) {
    sh.getRange(1, 1, 1, heads.length).setValues([heads]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function settings_() {
  var sh = book_().getSheetByName(SH_SET), n = sh.getLastRow() - 1, out = {};
  if (n > 0) sh.getRange(2, 1, n, 2).getValues().forEach(function (r) {
    if (r[0]) out[String(r[0]).trim()] = r[1] instanceof Date ? dateStr_(r[1]) : String(r[1]).trim();
  });
  return out;
}

function status_(name, text) {
  var sh = book_().getSheetByName(SH_SET), n = sh.getLastRow() - 1;
  if (n < 1) return;
  sh.getRange(2, 1, n, 1).getValues().forEach(function (r, i) {
    if (String(r[0]).trim() === name) sh.getRange(i + 2, 3).setValue(text);
  });
}

function msg_(err) { return String((err && err.message) || err).slice(0, 200); }
function two_(n) { return ('0' + n).slice(-2); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function stamp_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function dateStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var m = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/.exec(String(v || ''));
  return m ? m[1] + '-' + two_(m[2]) + '-' + two_(m[3]) : '';
}
function addDays_(day, n) { return new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
function dow_(day) { return (new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7; }
function weekNo_(day) { return Math.floor((Date.parse(day + 'T00:00:00Z') / 864e5 + 3) / 7); }
function at_(day, hm) { return new Date(day + 'T' + hm + ':00+09:00'); }
// 終日の予定は、スクリプトの時間帯で日付が決まるので、その時間帯の0時で作る
function allDay_(day) { var p = day.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function plus_(hm, min) {
  var p = hm.split(':').map(Number), m = Math.min(p[0] * 60 + p[1] + min, 23 * 60 + 59);
  return two_(Math.floor(m / 60)) + ':' + two_(m % 60);
}
