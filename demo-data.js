/* おためし版（demo.html）の見本。名前も記録も作りもの。日付は、上の欄で好きな日に変えられる */
(function () {
  var S = window.sessionStorage, Real = Date, real = false;
  try { real = !!localStorage.getItem('mkd_config') || /[#&]u=/.test(location.hash); } catch (e) { /* 使えなくても動かす */ }
  var day = S.getItem('mkd_day') || (real ? '' : '2027-02-10');
  if (day) {
    var p = day.split('-').map(Number), n0 = new Real(), shift = new Real(p[0], p[1] - 1, p[2], n0.getHours(), n0.getMinutes()) - n0;
    window.Date = class extends Real { constructor() { if (arguments.length) super(...arguments); else super(Real.now() + shift); } static now() { return Real.now() + shift; } };
  }
  var docs = {}, add = function (p, d) { docs[p] = d; };
  var kids = [['taro', 'たろう', 'a', false], ['hana', 'はなこ', 'b', true]];
  add('kids/taro', { name: 'たろう', order: 1, theme: 'a', simple: false, lang: 'both', apex: 'あこがれの先輩みたいに、力強く踊る', dailyText: '読みアプリ', dailyCount: 5, dailyFrom: '', auto: true, insta: { every: 2, posts: 2, goal: 300, due: '2027-12-31', show: '1' } });
  add('kids/hana', { name: 'はなこ', order: 2, theme: 'b', simple: true, lang: 'both', apex: '', dailyText: 'よみアプリ', dailyCount: 5, dailyFrom: '2027-04-01' });
  add('areas/taro-hobby', { kid: 'taro', kind: 'hobby', label: 'しゅみ：ダンス', goal: '1月の自分より、かっこよく踊る', sign: '同じ曲を踊った動画を見くらべる' });
  add('areas/taro-study', { kid: 'taro', kind: 'study', label: '学習：英語', goal: '好きな本を、自分で読む', sign: '1冊、さいごまで読めた' });
  add('areas/taro-new', { kid: 'taro', kind: 'new', label: '新しいちょうせん', goal: 'はじめてのことを、ひとつ始める', sign: '始めたらOK' });
  add('areas/hana-hobby', { kid: 'hana', kind: 'hobby', label: 'しゅみ：こうさく', goal: 'つくりたいものを つくる', sign: '12がつに さくひんてん' });
  add('areas/hana-study', { kid: 'hana', kind: 'study', label: 'がくしゅう：えいご', goal: 'えいごで じこしょうかいを する', sign: 'かぞくの まえで いえた' });
  add('areas/hana-new', { kid: 'hana', kind: 'new', label: 'あたらしい ちょうせん', goal: 'はじめてを、ひとつ', sign: 'はじめたら OK' });
  var tasks = { taro: ['', '', '', '', '', 'ダンス動画を1本とる', '1週間のふりかえり 5分'], hana: ['', 'こうさくの つづき', '', 'えいごを 1かい きいてもらう', '', '', 'こうさくの つづき'] };
  kids.forEach(function (k) { tasks[k[0]].forEach(function (t, i) { add('week/' + k[0] + '-' + i, { kid: k[0], dow: i, task: t }); }); });
  add('lessons/taro-1', { kid: 'taro', name: 'ダンス', days: [0, 2], times: ['18:00-19:30', '', '17:00-18:00', '', '', '', ''], every: 1, order: 1 });
  add('lessons/taro-2', { kid: 'taro', name: 'サッカー', days: [6], times: ['', '', '', '', '', '', '09:00-11:00'], every: 2, from: '2027-01-10', order: 2 });
  add('lessons/hana-1', { kid: 'hana', name: 'こうさく', days: [5], times: ['', '', '', '', '', '10:00-11:30', ''], every: 1, order: 1 });
  [['taro-1', 1, 23, '発表会', true, true], ['taro-2', 3, 20, '春のステージ', true, false], ['taro-3', 2, 13, '振りを一度しあげる', false, false], ['taro-4', 0, 0, '英語のスピーチ', true, false],
    ['hana-1', 1, 17, 'えほんを だす', true, true], ['hana-2', 2, 19, 'ひょうしの えを だす', true, false], ['hana-3', 9, 0, 'こうさくを だす', true, false]].forEach(function (e) {
    add('events/' + e[0], { kid: e[0].split('-')[0], month: e[1], day: e[2], title: e[3], flag: e[4], done: e[5], note: '' });
  });
  [['taro-1', '水泳を1回体験する', 'からだ', true], ['taro-2', '家族に料理を1つ出す', '料理', false], ['taro-3', 'かんたんなゲームを作る', 'プログラミング', false],
    ['hana-1', 'さくひんが うごく どうが', 'コマどり', false], ['hana-2', 'かぞくの まえで かみしばい', 'おしばい', false], ['hana-3', 'ひとりで おにぎり', 'りょうり', false]].forEach(function (s, i) {
    add('seeds/' + s[0], { kid: s[0].split('-')[0], order: i, title: s[1], genre: s[2], picked: s[3], done: s[3], ex: true });
  });
  add('reviews/taro-2027-01', { kid: 'taro', month: 1, marks: { hobby: 'o', study: 't', new: 'o' }, memo: '発表会が楽しかった' });
  add('reviews/hana-2027-01', { kid: 'hana', month: 1, marks: { hobby: 'o', study: 'o', new: 'x' } });
  // その日までの記録を作る。ときどき休みの日もまぜる
  for (var t = new Real(2027, 0, 1), i = 0; i < 365; i++, t.setDate(t.getDate() + 1)) {
    var d = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2), w = (t.getDay() + 6) % 7, now = day || '2027-01-01';
    if (d > now) break;
    var n = d === now ? 3 : i % 6 === 4 ? 2 : 5;
    add('logs/taro-' + d, { kid: 'taro', date: d, n: n, full: n >= 5, task: d < now && !!tasks.taro[w] && i % 5 !== 3 });
    if (tasks.hana[w] && d < now && i % 4 !== 2) add('logs/hana-' + d, { kid: 'hana', date: d, task: true });
  }
  [['2027-01-03', 1, 180], ['2027-01-12', 1, 186], ['2027-01-20', 1], ['2027-01-24', 1, 201], ['2027-02-02', 1], ['2027-02-07', 1, 214]].forEach(function (x) {
    var k = 'logs/taro-' + x[0]; if (!docs[k]) return; docs[k].ig = x[1]; if (x[2]) docs[k].fol = x[2];
  });
  window.MK_DEMO = { docs: docs };

  document.addEventListener('DOMContentLoaded', function () {
    var b = document.createElement('div');
    b.style.cssText = 'background:#151a3d;color:#fff;padding:10px 16px;display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;font-size:14px';
    b.innerHTML = '<strong style="flex:1 1 260px">おためし版：何を押しても、記録には残りません。開きなおすと元にもどります。</strong>' +
      '<label>この日のつもりで見る <input id="mk-day" type="date" min="2026-12-01" max="2027-12-31"></label>' +
      '<label>ことば <select id="mk-lang"><option value="ja">日本語</option><option value="both">見出しに英語</option><option value="en">English</option></select></label>';
    b.querySelectorAll('input,select').forEach(function (x) { x.style.cssText = 'font-size:16px;min-height:44px;border:0;border-radius:10px;padding:6px 10px;background:#fff;color:#151a3d'; });
    document.body.prepend(b);
    var i = b.querySelector('#mk-day'), l = b.querySelector('#mk-lang'), n = new Date();
    i.value = day || [n.getFullYear(), ('0' + (n.getMonth() + 1)).slice(-2), ('0' + n.getDate()).slice(-2)].join('-');
    i.onchange = function () { if (i.value) { S.setItem('mkd_day', i.value); S.setItem('mkd_lang', l.value); location.reload(); } };
    var put = function (v) {
      window.claude.use('db').then(function (db) {
        var off = false;
        db.collection('kids').onSnapshot(function (s) { if (off || !s.docs.length) return; off = true; s.docs.forEach(function (k) { db.doc('kids/' + k.id).update({ lang: v }); }); });
      });
    };
    l.value = S.getItem('mkd_lang') || 'both';
    if (l.value !== 'both' || real) put(l.value);
    l.onchange = function () { S.setItem('mkd_lang', l.value); put(l.value); };
  });
})();
