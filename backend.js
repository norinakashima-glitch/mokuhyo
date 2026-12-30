/* 保存先（Apps Script）とのやりとり。画面（index.html）からは claude.use('db') と claude.use('assets') の形で使う。
   端末にも同じ内容を持ち、つながらないときの変更は「あとで送る箱」に入れておく */
(function () {
  // おためし版（demo.html）：何をしても送らず、端末にも残さない。保存する場所も本番と分ける
  var DEMO = window.MK_DEMO || null, PRE = DEMO ? 'mkd_' : 'mk_';
  var K = { cfg: PRE + 'config', docs: PRE + 'docs', rev: PRE + 'rev', box: PRE + 'box' };
  function load(k, f) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch (e) { return f; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 端末がいっぱいでも画面は動かす */ } }

  // 設定リンク（#u=…&k=…&c=…）で開いたときに保存する。# 以降はサーバーに送られない
  function readLink(hash) {
    var p = new URLSearchParams(hash), u = p.get('u'), k = p.get('k'), c = p.get('c');
    if (!u || !k) return false;
    var old = load(K.cfg, null);
    if (!old || old.url !== u) [K.docs, K.rev, K.box].forEach(function (x) { localStorage.removeItem(x); });
    save(K.cfg, { url: u, key: k });
    if (c) localStorage.setItem((DEMO ? PRE : '') + 'kid', c);
    return true;
  }
  // iPhone は、ホーム画面のアプリと Safari で保存場所が別になる。Safari で開いている間はリンクを残し、
  // そのまま「ホーム画面に追加」すれば、設定ごと入るようにする（manifest があると残らないので外す）
  var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (readLink(location.hash.slice(1))) {
    if (ios && !navigator.standalone) { var mf = document.querySelector('link[rel=manifest]'); if (mf) mf.remove(); }
    else history.replaceState(null, '', location.pathname + location.search);
  }

  var cfg = load(K.cfg, null), docs = load(K.docs, {}), rev = load(K.rev, 0), box = DEMO ? [] : load(K.box, []);
  if (DEMO && !cfg) docs = DEMO.docs;
  var subs = [], busy = null, timer = 0, ready = rev > 0 || !!(DEMO && !cfg), photos = {};
  var MK = window.MK = { lost: 'この端末は、まだ設定されていません。おうちの人に、設定の QRコードを出してもらってください。', changed: function () {}, pre: DEMO ? PRE : '', real: !!cfg };

  function api(action, extra, ms) {
    var ctrl = new AbortController(), t = setTimeout(function () { ctrl.abort(); }, ms || 25000);
    // 文字列で送ると、Apps Script でも事前確認なしで通る
    return fetch(cfg.url, { method: 'POST', body: JSON.stringify(Object.assign({ key: cfg.key, action: action }, extra)), signal: ctrl.signal, redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .then(function (d) { clearTimeout(t); if (!d || !d.ok) throw new Error((d && d.error) || 'error'); return d; },
        function (e) { clearTimeout(t); throw e; });
  }

  function merge(a, b) {
    var o = Object.assign({}, a);
    Object.keys(b).forEach(function (k) {
      var v = b[k];
      o[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(o[k] && typeof o[k] === 'object' ? o[k] : {}, v) : v;
    });
    return o;
  }
  function apply(m, o) {
    if (o.op === 'delete') delete m[o.path];
    else if (o.op === 'set') m[o.path] = o.data;
    else if (m[o.path]) m[o.path] = merge(m[o.path], o.data);
  }
  function view() { var m = Object.assign({}, docs); box.forEach(function (o) { apply(m, o); }); return m; }
  function emit() {
    var m = view();
    subs.forEach(function (s) {
      s.next({ metadata: { fromCache: !ready, hasPendingWrites: box.length > 0 }, docs: Object.keys(m).filter(function (p) { return p.indexOf(s.col + '/') === 0; }).sort().map(function (p) {
        return { id: p.slice(s.col.length + 1), exists: true, data: function () { return m[p]; } };
      }) });
    });
    note();
  }

  // 送れていない記録があるときだけ、小さく知らせる
  var bar, failed = false;
  function note(text) {
    if (!bar) { bar = document.createElement('p'); bar.setAttribute('role', 'status'); bar.style.cssText = 'margin:0;padding:8px 16px;text-align:center;font-weight:700'; document.body.prepend(bar); }
    bar.textContent = text || (failed && box.length ? 'つながったら保存します（' + box.length + '件）' : '');
    bar.hidden = !bar.textContent;
  }

  function take(d) {
    d.changes.forEach(function (c) { if (c.data) docs[c.path] = c.data; else delete docs[c.path]; });
    rev = d.rev; ready = true; failed = false;
    save(K.docs, docs); save(K.rev, rev);
  }
  // 変更があれば先に送り、そのあと新しい内容をもらう。同時には1つだけ
  function sync(action) {
    if (!cfg) return Promise.resolve();
    if (busy) return busy;
    var sent = DEMO ? [] : box.slice(0, 50);
    if (DEMO) action = 'sync';
    busy = api(sent.length ? 'write' : action || 'sync', sent.length ? { ops: sent, since: rev } : { since: rev }).then(function (d) {
      if (sent.length) { box = box.slice(sent.length); save(K.box, box); }
      take(d); busy = null; emit();
      if (box.length && !DEMO) return sync();
    }).catch(function (e) {
      busy = null; failed = true;
      if (sent.length && /^(bad-op|too-large)$/.test(e.message)) { box = box.slice(sent.length); save(K.box, box); emit(); note('保存できない内容がありました。もう一度入れてください'); return; }
      if (e.message === 'bad-key') { note('設定が古くなっています。QRコードを読みなおしてください'); return; }
      note(ready ? '' : 'つながりません。電波のあるところで、もう一度ひらいてください');
    });
    return busy;
  }
  function push(o) {
    box.push(o); if (DEMO) { emit(); return Promise.resolve(); }
    save(K.box, box); emit();
    clearTimeout(timer); timer = setTimeout(function () { sync(); }, 400);
    return Promise.resolve();
  }

  var db = {
    doc: function (path) {
      return {
        set: function (data) { return push({ op: 'set', path: path, data: data }); },
        update: function (data) { return view()[path] ? push({ op: 'update', path: path, data: data }) : Promise.reject({ code: 'invalid_argument' }); },
        delete: function () { return push({ op: 'delete', path: path }); }
      };
    },
    collection: function (col) {
      return { onSnapshot: function (next) { subs.push({ col: col, next: next }); setTimeout(emit, 0); } };
    }
  };

  function b64(blob) {
    return new Promise(function (ok, ng) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = ng; r.readAsDataURL(blob); });
  }
  function keep(id, blob) {
    photos[id] = URL.createObjectURL(blob);
    if (window.caches) caches.open('mk-photos').then(function (c) { return c.put('./photo/' + id, new Response(blob)); }).catch(function () {});
  }
  var made = 0, assets = DEMO ? {
    upload: function (blob) { var id = 'demo' + (++made); photos[id] = URL.createObjectURL(blob); return Promise.resolve({ id: id }); },
    delete: function () { return Promise.resolve(); }
  } : {
    upload: function (blob) { return b64(blob).then(function (d) { return api('photoPut', { data: d }, 60000); }).then(function (d) { keep(d.id, blob); return { id: d.id }; }); },
    delete: function (id) { return api('photoDel', { id: id }); }
  };
  // 写真は、端末にあればそれを、なければ1回だけとりに行く
  MK.src = function (id) {
    if (photos[id] === undefined) {
      photos[id] = '';
      (window.caches ? caches.open('mk-photos').then(function (c) { return c.match('./photo/' + id); }).catch(function () {}) : Promise.resolve())
        .then(function (hit) { return hit ? hit.blob() : api('photoGet', { id: id }, 60000).then(function (d) {
          var s = atob(d.data), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
          return new Blob([a], { type: 'image/jpeg' });
        }); })
        .then(function (blob) { keep(id, blob); MK.changed(); }, function () { setTimeout(function () { delete photos[id]; }, 60000); });
    }
    return photos[id] || 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';
  };

  window.claude = { use: function (n) { return Promise.resolve(!cfg && !DEMO ? null : n === 'db' ? db : n === 'assets' ? assets : null); } };

  // まだ設定がないとき：QRコードのほかに、設定リンクを貼っても入れるようにする
  if (!cfg && !DEMO) {
    var f = document.createElement('form');
    f.style.cssText = 'max-width:480px;margin:12px auto;padding:0 16px;display:grid;gap:10px';
    f.innerHTML = '<label for="mk-link" style="font-weight:700">設定リンクを貼る（おうちの人）</label><input id="mk-link" type="text" autocomplete="off" spellcheck="false" style="min-height:44px;font-size:16px;padding:8px 12px;border:2px solid currentColor;border-radius:12px;width:100%"><button class="on">この端末で使う</button><p role="alert" style="margin:0;font-weight:700"></p>';
    f.onsubmit = function (e) {
      e.preventDefault();
      if (readLink(f.querySelector('input').value.trim().split('#')[1] || '')) location.reload();
      else f.querySelector('p').textContent = 'setup.html の「リンクをコピー」でコピーしたリンクを、そのまま貼ってください。';
    };
    document.getElementById('msg').after(f);
  }

  if (cfg) {
    sync().then(function () { return sync('pull'); });   // まず今の内容を出し、そのあと読みアプリの回数をとる
    var again = function () { if (document.visibilityState === 'visible') sync('pull'); };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', again);
    setInterval(again, 60000);
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
