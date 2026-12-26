/* 洗车模拟器 · Service Worker（本地缓存 / 离线可玩）
 * 策略：页面导航（html）走 network-first —— 每次打开都拿最新页面，离线再用缓存兜底；
 *       脚本、贴图仍走 cache-first —— 首次联网后存进本地 CacheStorage，之后秒开。
 * 发版注意：
 *   - 页面 / 脚本改动：递增 APP_VER（与 index.html 里的 VER 一致），脚本 URL 的 ?v= 同步改 → 新缓存 wash-app-<APP_VER>，旧 app 缓存自动清掉
 *   - 贴图改动：递增 cars.js 的 ASSET_VER（这里的 ASSET_VER 同步改）→ 新缓存 wash-img-<ASSET_VER>，旧图缓存自动清掉
 *   - 只改代码不改贴图时 ASSET_VER 不动 → 老玩家不用重新下 7MB 贴图
 *   - jsDelivr 的 URL 用版本 tag（CDN 常量里的 @m13r4）：分支 @main 有最长 12h 缓存会读到旧脚本，新 tag 是全新地址立刻生效；发版时 workflow 会打同名 tag
 */
var APP_VER = 'm13r8';
var ASSET_VER = 'm13';
var C_APP = 'wash-app-' + APP_VER;
var C_IMG = 'wash-img-' + ASSET_VER;
var CDN = 'https://cdn.jsdelivr.net/gh/linwanwanwa/wash-simulator@m13r8/';

/* 安装：预缓存页面壳 + 6 个脚本（贴图不预缓存，玩到哪辆车就顺手缓存哪辆车） */
self.addEventListener('install', function (e) {
  var root = self.registration.scope;
  var shell = [
    root, root + 'index.html', root + 'manifest.json',
    root + 'assets/icons/icon-192.png', root + 'assets/icons/icon-512.png',
    root + 'assets/garage/wang/bg.webp', root + 'assets/garage/wang/lamp.webp', root + 'assets/garage/wang/meta.json',
    root + 'assets/garage/wang/bg_tall.webp?v=m13r7', root + 'assets/garage/wang/lamp_tall.webp?v=m13r7', root + 'assets/garage/wang/meta_tall.json?v=m13r7',
    CDN + 'src/config.js?v=' + APP_VER,
    CDN + 'src/theme.js?v=' + APP_VER,
    CDN + 'src/sfx.js?v=' + APP_VER,
    CDN + 'src/cars.js?v=' + APP_VER,
    CDN + 'src/garage_wang.js?v=' + APP_VER,
    CDN + 'src/orbit_wang.js?v=' + APP_VER,
    CDN + 'src/main.js?v=' + APP_VER
  ];
  e.waitUntil(caches.open(C_APP).then(function (cache) {
    // 逐个下、失败不阻断（某个源挂了下次打开走网络再补缓存）
    return Promise.all(shell.map(function (url) {
      return fetch(new Request(url, { cache: 'reload' })).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) return cache.put(url, res);
      }).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

/* 激活：清掉旧版本缓存，立刻接管当前页面 */
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) {
      if (k.indexOf('wash-') === 0 && k !== C_APP && k !== C_IMG) return caches.delete(k);
    }));
  }).then(function () { return self.clients.claim(); }));
});

function isOurs(u) {
  if (u.origin === self.location.origin) return true;
  return /(^|\.)jsdelivr\.net$/.test(u.hostname) || /(^|\.)jsdmirror\.com$/.test(u.hostname);
}

/* 取网络：跨域 CDN 用 cors 模式拿正常响应（jsDelivr 带 ACAO *，避免 opaque 响应占配额）；失败再退回普通请求 */
function netFetch(req, u) {
  if (u.origin === self.location.origin) return fetch(req);
  return fetch(new Request(req.url, { mode: 'cors', credentials: 'omit' })).catch(function () {
    return fetch(req);
  });
}

/* 请求处理：
 *   - 页面导航（打开 / 刷新）：network-first，拿最新 index.html 并回写缓存；断网才用缓存兜底
 *   - 其它（脚本、贴图）：cache-first，命中直接返回；没命中走网络并顺手写入缓存 */
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var u;
  try { u = new URL(req.url); } catch (err) { return; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
  if (!isOurs(u)) return;

  // 页面导航：network-first（避免旧的缓存页面一直把玩家锁在老版本）
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'no-store' }).then(function (res) {
        if (res && res.ok) {
          var c1 = res.clone(), c2 = res.clone();
          caches.open(C_APP).then(function (cache) {
            cache.put(self.registration.scope + 'index.html', c1).catch(function () {});
            cache.put(self.registration.scope, c2).catch(function () {});
          }).catch(function () {});
        }
        return res;
      }).catch(function () {
        return caches.match(self.registration.scope + 'index.html', { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match(self.registration.scope, { ignoreSearch: true });
        });
      })
    );
    return;
  }

  var isImg = /\/assets\/cars3d\//.test(u.pathname);
  var cacheName = isImg ? C_IMG : C_APP;

  e.respondWith(caches.open(cacheName).then(function (cache) {
    return cache.match(req).then(function (hit) {
      if (hit) return hit;
      return netFetch(req, u).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) {
          try { cache.put(req, res.clone()); } catch (err) {}
        }
        return res;
      });
    });
  }));
});
