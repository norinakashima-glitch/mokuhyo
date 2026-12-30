/* 電波がないときも画面を開けるようにする。いつも新しいものを先にとり、だめなら端末のものを出す */
var SHELL = 'mk-shell-v4';
var FILES = ['./', './index.html', './backend.js', './manifest.webmanifest', './icons/icon-192.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SHELL).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  // 同じ場所にある読みアプリのものは消さない（mk- で始まるものだけ片づける）
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return /^mk-shell/.test(k) && k !== SHELL; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  var key = e.request.mode === 'navigate' && !/(setup|demo)\.html$/.test(u.pathname) ? './index.html' : e.request;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var c = r.clone(); caches.open(SHELL).then(function (x) { x.put(key, c); }); }
    return r;
  }).catch(function () { return caches.open(SHELL).then(function (x) { return x.match(key); }).then(function (h) { return h || Response.error(); }); }));
});
