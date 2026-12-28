/* 洗车模拟器 · 方案 B 场地渲染（8 场地 × 5 站位底图 + 17 车 clean/dirty 贴图叠合）
 * 数据来源：src/venues_data.js（由 venues_b_full v1.2 生成）
 * 坐标约定（主程序 VEN 模式）：
 *   - 世界坐标 = 底图像素坐标（1 世界单位 = 1 底图像素），底图 1200×900；
 *   - 底图锚点 (ox, oy)（世界原点投影）对齐到停车位世界点 (CFG.CAR_X, CFG.FLOOR_Y)；
 *   - 车贴图按 k = bg.ppm / car.ppm 缩放，左上角放在底图 (dx, dy) = (bg.ox - car.ox*k, bg.oy - car.oy*k)，alpha 叠到底图上；
 *   - 污渍层 dirty 与 clean 同机位同尺寸，复用同一套 k / dx / dy。
 */
window.WASH = window.WASH || {};
(function (W) {
  var D = W.VEN_DATA || { venues: {}, cars: {}, order: ['wide', 'front', 'side', 'top', 'back'] };
  var ORDER = D.order || ['wide', 'front', 'side', 'top', 'back'];
  var VER = W.VEN_VER || 'm14';
  var base = '';
  (function () { var sc = document.currentScript; if (sc && sc.src) base = sc.src.replace(/src\/venues\.js(\?.*)?$/, ''); })();
  if (!base) base = W.RES_BASE || '';

  /* ---------- 懒加载（多源兜底同 cars.js） ---------- */
  var _imgs = {};
  function _alt(url) {
    var bs = (typeof window !== 'undefined' && window.WASH_ASSET_BASES) || null;
    if (!bs || !bs.length) return '';
    for (var i = 0; i < bs.length; i++) {
      if (url.indexOf(bs[i]) === 0) return bs[(i + 1) % bs.length] + url.slice(bs[i].length);
    }
    return '';
  }
  function _reg(key, rel) {
    if (_imgs[key]) return _imgs[key];
    var im = new Image();
    var rec = { img: im, ok: false, started: false, url: base + rel + '?v=' + VER };
    im.decoding = 'async';
    if (/^https?:/i.test(rec.url)) im.crossOrigin = 'anonymous';
    var bs = (typeof window !== 'undefined' && window.WASH_ASSET_BASES) || null;
    var tries = 0, round = 0, timer = 0, srcTimer = 0;
    function clearSrc() { clearTimeout(srcTimer); srcTimer = 0; }
    function armSrc() {
      clearSrc();
      // 非最后一个源 4 秒没加载完就换下一个源（避免某个镜像挂起时一直卡在它上面）；最后兜底源不设超时
      if (!bs || bs.length < 2 || tries >= bs.length - 1) return;
      srcTimer = setTimeout(function () { failover(); }, 4000);
    }
    function scheduleRetry() {
      round++;
      var wait = Math.min(15000, 3000 * round);
      (function retry() {
        timer = setTimeout(function () {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') { retry(); return; }
          tries = 0;
          im.removeAttribute('src');
          im.src = rec.url;
          armSrc();
        }, wait);
      })();
    }
    function failover() {
      clearSrc();
      tries++;
      if (bs && tries < bs.length) {
        var alt = _alt(im.src);
        if (alt && alt !== im.src) { im.src = alt; armSrc(); return; }
      }
      scheduleRetry();
    }
    im.onload = function () { clearSrc(); rec.ok = im.naturalWidth > 0; tries = 0; round = 0; };
    if (bs && bs.length > 1) {
      im.onerror = function () { failover(); };
    }
    rec.arm = armSrc;
    _imgs[key] = rec;
    return rec;
  }
  function _load(rec) {
    if (rec.started) return;
    rec.started = true;
    rec.img.src = rec.url;
    if (rec.arm) rec.arm();
  }

  /* ---------- 元数据 ---------- */
  function hasVenue(v) { return !!(D.venues && D.venues[v]); }
  function hasCar(cid) { return !!(D.cars && D.cars[cid]); }
  function has(venue, cid) { return hasVenue(venue) && (!cid || hasCar(cid)); }
  function hasForCar(cid, shop) { return has(venueFor(cid, shop), cid); }
  function venueFor(cid, shop) {
    if (D.venueByCar && D.venueByCar[cid]) return D.venueByCar[cid];
    var arr = D.smallByShop || ['small_wang'];
    return arr[Math.max(0, Math.min(arr.length - 1, shop | 0))];
  }
  function stIdx(key) { var i = ORDER.indexOf(key); return i < 0 ? 0 : i; }
  function bgKey(venue, key) { return 'bg:' + venue + ':' + stIdx(key); }
  function carKey(rig, cid, key) { return 'c:' + rig + ':' + cid + ':' + stIdx(key); }
  function dirtKey(rig, cid, key) { return 'd:' + rig + ':' + cid + ':' + stIdx(key); }
  function bgRec(venue, key, make) {
    var k = bgKey(venue, key);
    return _imgs[k] || (make ? _reg(k, 'assets/venues/bg/' + venue + '/st' + stIdx(key) + '.webp') : null);
  }
  function carRec(cid, key, make) {
    var c = D.cars[cid]; if (!c) return null;
    var k = carKey(c.rig, cid, key);
    return _imgs[k] || (make ? _reg(k, 'assets/venues/cars/' + c.rig + '/' + cid + '/st' + stIdx(key) + '.webp') : null);
  }
  function dirtRec(cid, key, make) {
    var c = D.cars[cid]; if (!c) return null;
    var k = dirtKey(c.rig, cid, key);
    return _imgs[k] || (make ? _reg(k, 'assets/venues/cars/' + c.rig + '/' + cid + '/dirt_st' + stIdx(key) + '.webp') : null);
  }
  function bgMeta(venue, key) { return D.venues[venue].stations[key]; }
  function carMeta(cid, key) { return D.cars[cid].stations[key]; }
  function kd(venue, cid, key) {
    var b = bgMeta(venue, key), c = carMeta(cid, key);
    var k = b.ppm / c.ppm;
    return { k: k, dx: b.ox - c.ox * k, dy: b.oy - c.oy * k, bg: b, car: c, rig: D.cars[cid].rig };
  }

  /* ---------- 一体化重渲 plate（场地灯光里带车一起渲的整幅底图 + 同机位全幅 dirty 层） ---------- */
  function hasPlate(venue, cid, key) {
    var v = D.plates && D.plates[venue]; if (!v) return false;
    var c = v[cid]; if (!c || !c.stations) return false;
    if (key) return !!c.stations[key];
    for (var i = 0; i < ORDER.length; i++) if (!c.stations[ORDER[i]]) return false;
    return true;
  }
  function plateMeta(venue, cid, key) {
    var v = D.plates && D.plates[venue];
    return (v && v[cid] && v[cid].stations && v[cid].stations[key]) || null;
  }
  function viewMeta(venue, cid, key) {
    var pm = (cid && hasPlate(venue, cid, key)) ? plateMeta(venue, cid, key) : null;
    return pm || bgMeta(venue, key);
  }
  function plateKey(venue, cid, key) { return 'p:' + venue + ':' + cid + ':' + stIdx(key); }
  function plateDirtKey(venue, cid, key) { return 'pd:' + venue + ':' + cid + ':' + stIdx(key); }
  function plateRec(venue, cid, key, make) {
    var k = plateKey(venue, cid, key);
    return _imgs[k] || (make ? _reg(k, 'assets/venues/plates/' + venue + '/' + cid + '/st' + stIdx(key) + '.webp') : null);
  }
  function plateDirtRec(venue, cid, key, make) {
    var k = plateDirtKey(venue, cid, key);
    return _imgs[k] || (make ? _reg(k, 'assets/venues/plates/' + venue + '/' + cid + '/dirt_st' + stIdx(key) + '.webp') : null);
  }
  function plateReady(venue, cid, key) { var r = plateRec(venue, cid, key, false); return !!(r && r.ok); }
  function plateDirtReady(venue, cid, key) { var r = plateDirtRec(venue, cid, key, false); return !!(r && r.ok); }
  // 同机位「无车空场景」：Blender 按 plate 同一相机渲的 clean wide 底图（不含车、不含车影）
  function cleanKey(venue) { return 'cl:' + venue; }
  function cleanRec(venue, make) {
    var k = cleanKey(venue);
    return _imgs[k] || (make ? _reg(k, 'assets/venues/clean/' + venue + '_wide.webp') : null);
  }
  function cleanReady(venue) { var r = cleanRec(venue, false); return !!(r && r.ok); }

  function kick(venue, cid, light) {
    if (!hasVenue(venue)) return;
    var keys = light ? ['wide', 'front'] : ORDER;
    if (cid && hasCar(cid) && hasPlate(venue, cid)) {
      // plate 模式：只加载重渲底图 + 全幅 dirty；另备 wide 旧底图 + 单车贴图给进场/离场横移那一下
      var rb0 = bgRec(venue, 'wide', true); if (rb0 && !rb0.started) _load(rb0);
      var rc0 = carRec(cid, 'wide', true); if (rc0 && !rc0.started) _load(rc0);
      var rd0 = dirtRec(cid, 'wide', true); if (rd0 && !rd0.started) _load(rd0);
      var rcl = cleanRec(venue, true); if (rcl && !rcl.started) _load(rcl);
      for (var i = 0; i < keys.length; i++) {
        var rp = plateRec(venue, cid, keys[i], true); if (rp) _load(rp);
        var rpd = plateDirtRec(venue, cid, keys[i], true); if (rpd) _load(rpd);
      }
      return;
    }
    for (var j = 0; j < keys.length; j++) {
      var r = bgRec(venue, keys[j], true); if (r) _load(r);
      if (cid && hasCar(cid)) {
        var rc = carRec(cid, keys[j], true); if (rc) _load(rc);
        var rd = dirtRec(cid, keys[j], true); if (rd) _load(rd);
      }
    }
  }
  function readyBg(venue, key) { var r = bgRec(venue, key, false); return !!(r && r.ok); }
  function readyCar(cid, key) { var r = carRec(cid, key, false); return !!(r && r.ok); }
  function readyDirt(cid, key) { var r = dirtRec(cid, key, false); return !!(r && r.ok); }
  function legacyWideReady(venue, cid) { return readyBg(venue, 'wide') && readyCar(cid, 'wide'); }
  function readyForWash(venue, cid) {
    if (!has(venue, cid)) return false;
    if (hasPlate(venue, cid)) {
      for (var i = 0; i < ORDER.length; i++) {
        if (!plateReady(venue, cid, ORDER[i]) || !plateDirtReady(venue, cid, ORDER[i])) return false;
      }
      return true;
    }
    for (var j = 0; j < ORDER.length; j++) {
      if (!readyBg(venue, ORDER[j]) || !readyCar(cid, ORDER[j]) || !readyDirt(cid, ORDER[j])) return false;
    }
    return true;
  }

  /* ---------- 世界坐标绘制（主程序世界 = 底图像素坐标，停车位锚点 = (ax, ay)） ---------- */
  function drawAmbient(ctx, venue) {
    var v = D.venues[venue]; if (!v) return;
    ctx.save();
    ctx.fillStyle = v.amb || '#2a241e';
    ctx.fillRect(-4000, -4000, 20000, 12000);
    ctx.restore();
  }
  function drawBg(ctx, venue, key, ax, ay) {
    if (!hasVenue(venue)) return false;
    var b = bgMeta(venue, key), r = bgRec(venue, key, false);
    if (!r || !r.ok) return false;
    ctx.drawImage(r.img, ax - b.ox, ay - b.oy, b.rw, b.rh);
    return true;
  }
  function drawClean(ctx, venue, cid, key, cx, cy) {
    if (!has(venue, cid)) return false;
    var r = carRec(cid, key, false);
    if (!r || !r.ok) return false;
    var f = kd(venue, cid, key);
    ctx.drawImage(r.img, cx + f.dx - f.bg.ox, cy + f.dy - f.bg.oy, f.car.rw * f.k, f.car.rh * f.k);
    return true;
  }
  function drawDirty(ctx, venue, cid, key, cx, cy, alpha) {
    if (!has(venue, cid)) return false;
    var r = dirtRec(cid, key, false);
    if (!r || !r.ok) return false;
    var f = kd(venue, cid, key);
    ctx.save();
    ctx.globalAlpha = (ctx.globalAlpha === undefined ? 1 : ctx.globalAlpha) * Math.max(0, Math.min(1, alpha === undefined ? 1 : alpha));
    ctx.drawImage(r.img, cx + f.dx - f.bg.ox, cy + f.dy - f.bg.oy, f.car.rw * f.k, f.car.rh * f.k);
    ctx.restore();
    return true;
  }
  // plate 模式：整幅「场地+干净车」底图（自带场地灯光、落地投影、地面反光），按 plateMeta 锚点对齐到停车位
  function drawPlate(ctx, venue, cid, key, ax, ay) {
    if (!has(venue, cid) || !hasPlate(venue, cid, key)) return false;
    var pm = plateMeta(venue, cid, key), r = plateRec(venue, cid, key, false);
    if (!r || !r.ok) return false;
    ctx.drawImage(r.img, ax - pm.ox, ay - pm.oy, pm.rw, pm.rh);
    return true;
  }
  // plate 模式的脏污层：与底图同机位同尺寸全幅叠合，alpha 控制整体脏污残留比例（wide 站位用）
  function drawPlateDirty(ctx, venue, cid, key, ax, ay, alpha) {
    if (!has(venue, cid) || !hasPlate(venue, cid, key)) return false;
    var pm = plateMeta(venue, cid, key), r = plateDirtRec(venue, cid, key, false);
    if (!r || !r.ok) return false;
    ctx.save();
    ctx.globalAlpha = (ctx.globalAlpha === undefined ? 1 : ctx.globalAlpha) * Math.max(0, Math.min(1, alpha === undefined ? 1 : alpha));
    ctx.drawImage(r.img, ax - pm.ox, ay - pm.oy, pm.rw, pm.rh);
    ctx.restore();
    return true;
  }
  /* ---------- 车门进出场（wide 站位）：带场地灯光的车精灵 + 同机位无车空场景 ---------- */
  // 车精灵 = plate 整幅底图按 dirty 层车身轮廓（外扩 2px 盖住描边）裁出，车身上的场地光照/反射原样保留；
  // 空场景 = Blender 同机位渲的无车 clean wide 底图，车开走后不残影、不拼接。
  var _turnCache = {}, _turnOrder = [];
  function turnReady(venue, cid) {
    if (!has(venue, cid) || !hasPlate(venue, cid, 'wide')) return false;
    return plateReady(venue, cid, 'wide') && plateDirtReady(venue, cid, 'wide') && cleanReady(venue);
  }
  function _turnMaskCanvas(venue, cid, W, H) {
    var dr = plateDirtRec(venue, cid, 'wide', false);
    if (!dr || !dr.ok) return null;
    var mc = document.createElement('canvas'); mc.width = W; mc.height = H;
    var mx = mc.getContext('2d');
    mx.globalCompositeOperation = 'lighter';
    var offs = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4]];
    for (var i = 0; i < offs.length; i++) mx.drawImage(dr.img, offs[i][0], offs[i][1], W, H);
    mx.globalCompositeOperation = 'source-over';
    return mc;
  }
  function buildTurn(venue, cid) {
    if (!turnReady(venue, cid)) return null;
    var key = venue + ':' + cid;
    if (_turnCache[key]) return _turnCache[key];
    var pm = plateMeta(venue, cid, 'wide');
    var pr = plateRec(venue, cid, 'wide', false), dr = plateDirtRec(venue, cid, 'wide', false), cr = cleanRec(venue, false);
    if (!pr || !pr.ok || !dr || !dr.ok || !cr || !cr.ok) return null;
    var W = pm.rw, H = pm.rh;
    var mask = _turnMaskCanvas(venue, cid, W, H);
    if (!mask) return null;
    // 车精灵（带场地光照，来自 plate；轮廓由 dirty 层的 alpha 决定）
    var sc = document.createElement('canvas'); sc.width = W; sc.height = H;
    var sx = sc.getContext('2d');
    sx.drawImage(pr.img, 0, 0, W, H);
    sx.globalCompositeOperation = 'destination-in';
    sx.drawImage(mask, 0, 0);
    // 空场景（同机位 clean 渲染）
    var bc = document.createElement('canvas'); bc.width = W; bc.height = H;
    var bx = bc.getContext('2d');
    bx.drawImage(cr.img, 0, 0, W, H);
    // 污渍精灵（脏车开进场时叠在车精灵上）
    var dc = document.createElement('canvas'); dc.width = W; dc.height = H;
    var dx = dc.getContext('2d');
    dx.drawImage(dr.img, 0, 0, W, H);
    dx.globalCompositeOperation = 'destination-in';
    dx.drawImage(mask, 0, 0);
    var rec = { bg: bc, sprite: sc, dirt: dc, pm: pm, w: W, h: H };
    _turnCache[key] = rec; _turnOrder.push(key);
    while (_turnOrder.length > 2) {
      var old = _turnOrder.shift();
      if (old !== key) delete _turnCache[old];
    }
    return rec;
  }
  function turnAssets(venue, cid) { return buildTurn(venue, cid); }
  // 场景整幅底图边缘做柔化（只在拉远露出外框时使用，和铺底柔焦自然过渡，不出现硬边矩形）
  var _softCache = {}, _softOrder = [];
  function _softCanvas(ck, img, w, h) {
    if (_softCache[ck]) return _softCache[ck];
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d');
    x.drawImage(img, 0, 0, w, h);
    var f = 46;
    x.globalCompositeOperation = 'destination-out';
    var g1 = x.createLinearGradient(0, 0, f, 0); g1.addColorStop(0, 'rgba(0,0,0,1)'); g1.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g1; x.fillRect(0, 0, f, h);
    var g2 = x.createLinearGradient(w, 0, w - f, 0); g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g2; x.fillRect(w - f, 0, f, h);
    var g3 = x.createLinearGradient(0, 0, 0, f); g3.addColorStop(0, 'rgba(0,0,0,1)'); g3.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g3; x.fillRect(0, 0, w, f);
    var g4 = x.createLinearGradient(0, h, 0, h - f); g4.addColorStop(0, 'rgba(0,0,0,1)'); g4.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g4; x.fillRect(0, h - f, w, f);
    x.globalCompositeOperation = 'source-over';
    _softCache[ck] = c; _softOrder.push(ck);
    while (_softOrder.length > 3) { var old = _softOrder.shift(); if (old !== ck) delete _softCache[old]; }
    return c;
  }
  function drawPlateSoft(ctx, venue, cid, key, ax, ay) {
    if (!has(venue, cid) || !hasPlate(venue, cid, key)) return false;
    var pm = plateMeta(venue, cid, key), r = plateRec(venue, cid, key, false);
    if (!r || !r.ok) return false;
    var c = _softCanvas('pt:' + venue + ':' + cid + ':' + key, r.img, pm.rw, pm.rh);
    ctx.drawImage(c, ax - pm.ox, ay - pm.oy, pm.rw, pm.rh);
    return true;
  }
  // 仅画同机位无车空场景（不等 plate/dirty 就绪；进场面包没到齐时先用它垫底，避免闪旧底图）
  function drawCleanBg(ctx, venue, cid, ax, ay, soft) {
    var r = cleanRec(venue, false);
    if (!r || !r.ok) return false;
    var pm = (cid && hasPlate(venue, cid, 'wide')) ? plateMeta(venue, cid, 'wide') : bgMeta(venue, 'wide');
    if (!pm) return false;
    if (soft) {
      var sc = _softCanvas('cl:' + venue, r.img, pm.rw, pm.rh);
      ctx.drawImage(sc, ax - pm.ox, ay - pm.oy, pm.rw, pm.rh);
    } else {
      ctx.drawImage(r.img, ax - pm.ox, ay - pm.oy, pm.rw, pm.rh);
    }
    return true;
  }
  function drawTurnBg(ctx, venue, cid, ax, ay, soft) {
    var t = buildTurn(venue, cid);
    if (!t) return false;
    var bg = soft ? _softCanvas('tb:' + venue + ':' + cid, t.bg, t.w, t.h) : t.bg;
    ctx.drawImage(bg, ax - t.pm.ox, ay - t.pm.oy, t.w, t.h);
    return true;
  }
  // 大车拉远时用同一张 plate 做柔焦铺底（缓存一次，避免逐帧模糊），填满画面外扩后露出的边缘
  var _coverCache = {}, _coverOrder = [];
  function _coverCanvas(venue, cid, key) {
    var ck = venue + ':' + cid + ':' + key;
    if (_coverCache[ck]) return _coverCache[ck];
    var pm = plateMeta(venue, cid, key), r = plateRec(venue, cid, key, false);
    if (!pm || !r || !r.ok) return null;
    var cc = document.createElement('canvas'); cc.width = 1200; cc.height = 900;
    var cx = cc.getContext('2d');
    cx.fillStyle = '#1b1612'; cx.fillRect(0, 0, 1200, 900);
    cx.save();
    if ('filter' in cx) cx.filter = 'blur(16px) brightness(0.92)';
    cx.drawImage(r.img, -120, -90, 1440, 1080);
    cx.restore();
    _coverCache[ck] = cc; _coverOrder.push(ck);
    while (_coverOrder.length > 2) { var old = _coverOrder.shift(); if (old !== ck) delete _coverCache[old]; }
    return cc;
  }
  function drawPlateCover(ctx, venue, cid, key, ax, ay, vx, vy, vw, vh) {
    var pm = plateMeta(venue, cid, key), r = plateRec(venue, cid, key, false);
    if (!pm || !r || !r.ok) return false;
    var cc = _coverCanvas(venue, cid, key);
    if (!cc) return false;
    var x = ax - pm.ox, y = ay - pm.oy, w = pm.rw, h = pm.rh;
    ctx.drawImage(cc, x - w * 0.13, y - h * 0.10, w * 1.26, h * 1.20);
    return true;
  }

  // 可擦除污渍层：把该站位 dirty 贴图按叠合公式画进 1200×900 底图同坐标系 canvas（mud.K=1, ax/ay = bg.ox/oy）
  function createMud(venue, cid, key, force) {
    if (!has(venue, cid)) return null;
    if (hasPlate(venue, cid, key)) {
      var pm = plateMeta(venue, cid, key), rp = plateDirtRec(venue, cid, key, false);
      if (!force && !(rp && rp.ok)) return null;
      var pc = document.createElement('canvas');
      pc.width = pm.rw; pc.height = pm.rh;
      var px = pc.getContext('2d');
      if (rp && rp.ok) px.drawImage(rp.img, 0, 0, pm.rw, pm.rh);
      return { canvas: pc, ctx: px, view: key, K: 1, ax: pm.ox, ay: pm.oy, w: pm.rw, h: pm.rh, ver: 0 };
    }
    var b = bgMeta(venue, key), f = kd(venue, cid, key), r = dirtRec(cid, key, false);
    if (!force && !(r && r.ok)) return null;
    var c = document.createElement('canvas');
    c.width = b.rw; c.height = b.rh;
    var x = c.getContext('2d');
    if (r && r.ok) x.drawImage(r.img, f.dx, f.dy, f.car.rw * f.k, f.car.rh * f.k);
    return { canvas: c, ctx: x, view: key, K: 1, ax: b.ox, ay: b.oy, w: b.rw, h: b.rh, ver: 0 };
  }

  W.VEN = {
    data: D, ORDER: ORDER, ver: VER,
    hasVenue: hasVenue, hasCar: hasCar, has: has, venueFor: venueFor, hasForCar: hasForCar,
    bgMeta: bgMeta, carMeta: carMeta, kd: kd,
    hasPlate: hasPlate, plateMeta: plateMeta, viewMeta: viewMeta,
    plateReady: plateReady, plateDirtReady: plateDirtReady, legacyWideReady: legacyWideReady,
    kick: kick, readyBg: readyBg, readyCar: readyCar, readyDirt: readyDirt, readyForWash: readyForWash,
    drawAmbient: drawAmbient, drawBg: drawBg, drawClean: drawClean, drawDirty: drawDirty, createMud: createMud,
    drawPlate: drawPlate, drawPlateDirty: drawPlateDirty, drawPlateSoft: drawPlateSoft, cleanReady: cleanReady, drawCleanBg: drawCleanBg,
    turnReady: turnReady, turnAssets: turnAssets, drawTurnBg: drawTurnBg, drawPlateCover: drawPlateCover
  };
})(window.WASH);