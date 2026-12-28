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

  function kick(venue, cid, light) {
    if (!hasVenue(venue)) return;
    var keys = light ? ['wide', 'front'] : ORDER;
    if (cid && hasCar(cid) && hasPlate(venue, cid)) {
      // plate 模式：只加载重渲底图 + 全幅 dirty；另备 wide 旧底图 + 单车贴图给进场/离场横移那一下
      var rb0 = bgRec(venue, 'wide', true); if (rb0 && !rb0.started) _load(rb0);
      var rc0 = carRec(cid, 'wide', true); if (rc0 && !rc0.started) _load(rc0);
      var rd0 = dirtRec(cid, 'wide', true); if (rd0 && !rd0.started) _load(rd0);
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
    drawPlate: drawPlate, drawPlateDirty: drawPlateDirty
  };
})(window.WASH);