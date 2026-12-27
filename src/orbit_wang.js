/* 洗车模拟器 · 老王洗车房「封闭 3D 房间 + 镜头绕车」镜头帧（orbits）
 * 资产：assets/orbit/wang/<车id>/meta.json + webp 帧（由 _design/orbit_integration 管线生成）
 * 停稳时沿用现有阶段贴图 + 污渍层（main.js drawCar），这里只负责：
 *   1) 封闭房间底图（停稳 / 全景 / 过渡段）
 *   2) 全景进场/收工/离场的整幅镜头帧（干净 / 带泥）
 *   3) 阶段间「人绕车走」的 65 帧序列（干净帧 + 开场带泥帧）
 */
window.WASH = window.WASH || {};
(function (W) {
  var AV = 'm13r9';
  var _resBase = '';
  (function () { var sc = document.currentScript; if (sc && sc.src) _resBase = sc.src.replace(/src\/orbit_wang\.js(\?.*)?$/, ''); })();

  // 支持的车型（老王店 1–5 章全部 15 辆车；BOSS 继续走旧背景）
  var SUP = { tricycle: 1, scooter: 1, sedanA: 1, sedanB: 1, sedanC: 1,
              van: 1, suv: 1, sport: 1, bus: 1, truck: 1, mixer: 1, rv: 1, firetruck: 1, plane: 1, yacht: 1 };
  var ORDER = ['wide', 'front', 'side', 'top', 'back'];
  var STAGE_NAMES = ['front', 'side', 'top', 'back'];
  var ST_SH = { wide: 0.34, front: 0.42, side: 0.30, top: 0.95, back: 0.40 };
  var ANIM_DUR = { wide_front: 0.78, front_side: 0.70, side_top: 0.78, top_back: 0.74, back_wide: 0.86 };

  var REC = {};     // id -> { state: idle|loading|ok|fail, meta }
  var IMG = {};     // dir + '/' + f -> Image
  var _off = null, _offx = null;

  function bases() {
    var arr = [];
    function add(b) { if (b && arr.indexOf(b) < 0) arr.push(b); }
    add(_resBase);
    var bs = (typeof window !== 'undefined' && window.WASH_ASSET_BASES) || null;
    if (bs) for (var i = 0; i < bs.length; i++) add(bs[i]);
    if (!arr.length) arr.push('');
    return arr;
  }
  function urlCands(rel) {
    var bs = bases(), out = [];
    for (var i = 0; i < bs.length; i++) out.push(bs[i] + rel + (rel.indexOf('?') >= 0 ? '' : '?v=' + AV));
    return out;
  }
  function loadJSON(id, cb) {
    var cands = urlCands('assets/orbit/wang/' + id + '/meta.json');
    var i = 0;
    function next() {
      if (i >= cands.length) { cb(null); return; }
      var url = cands[i++];
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) {
          try { cb(JSON.parse(x.responseText)); return; } catch (e) {}
        }
        next();
      };
      x.onerror = next;
      try { x.send(); } catch (e) { next(); }
    }
    next();
  }
  function loadImg(dir, f, done) {
    var key = dir + '/' + f;
    if (IMG[key]) { done(); return; }
    var cands = urlCands('assets/orbit/wang/' + dir + '/' + f);
    var im = new Image();
    im.decoding = 'async';
    var i = 0, ok = false;
    function next() {
      if (i >= cands.length) { done(); return; }
      im.src = cands[i++];
    }
    im.onload = function () { if (ok) return; ok = true; IMG[key] = im; done(); };
    im.onerror = function () { if (ok) return; next(); };
    next();
  }
  function img(dir, f) { var im = IMG[dir + '/' + f]; return (im && im.complete && im.naturalWidth) ? im : null; }
  function meta(id) { var r = REC[id]; return (r && r.state === 'ok') ? r.meta : null; }

  function collect(m) {
    var list = [], seen = {};
    var bgDir = m.bgRef || m.car;
    function add(dir, f) { if (!f) return; var k = dir + '|' + f; if (seen[k]) return; seen[k] = 1; list.push({ dir: dir, f: f }); }
    function scan(set, isBg) {
      if (!set) return;
      for (var nm in set.stations) if (set.stations.hasOwnProperty(nm)) {
        var st = set.stations[nm];
        if (st.bg) add(bgDir, st.bg.f);
        if (st.car) add(m.car, st.car.f);
      }
      for (var sk in set.segs) if (set.segs.hasOwnProperty(sk)) {
        var arr = set.segs[sk];
        for (var i = 0; i < arr.length; i++) {
          if (arr[i].bg) add(bgDir, arr[i].bg.f);
          if (arr[i].car) add(m.car, arr[i].car.f);
        }
      }
    }
    scan(m.clean); scan(m.dirty);
    return list;
  }

  function KICK(id) {
    if (!SUP[id]) return;
    var r = REC[id];
    if (r && (r.state === 'loading' || r.state === 'ok' || r.state === 'fail')) return;
    r = REC[id] = { state: 'loading', meta: null };
    loadJSON(id, function (m) {
      if (!m || !m.clean || !m.clean.stations || !m.wppm) { r.state = 'fail'; return; }
      var files = collect(m);
      var left = files.length, failed = 0;
      if (!left) { r.meta = m; r.state = 'ok'; return; }
      function one() {
        left--;
        if (left > 0) return;
        if (failed >= files.length) { r.state = 'fail'; return; }
        r.meta = m; r.state = 'ok';
      }
      for (var i = 0; i < files.length; i++) {
        (function (it) {
          loadImg(it.dir, it.f, function () {
            if (!IMG[it.dir + '/' + it.f]) failed++;
            one();
          });
        })(files[i]);
      }
    });
  }

  function ready(id) {
    if (!SUP[id]) return true;
    var r = REC[id];
    if (!r) { KICK(id); return false; }
    return r.state === 'ok' || r.state === 'fail';
  }
  function active(id) { var r = REC[id]; return !!(r && r.state === 'ok' && r.meta); }

  /* ---------------- 绘制（调用方已把 ctx 设成世界坐标变换） ---------------- */
  function drawShadow(ctx, id, shK, wppm, ax, ay) {
    var m = meta(id); if (!m) return;
    var klen = (m.length || 3.36) / 3.36;
    var D = wppm * klen;
    var rx = 1.82 * D, ry = rx * (0.15 + 0.40 * shK);
    ctx.save();
    ctx.translate(ax, ay + 0.05 * wppm);
    ctx.scale(1, ry / rx);
    var g = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
    g.addColorStop(0, 'rgba(34,16,6,' + (0.40 - 0.05 * shK).toFixed(3) + ')');
    g.addColorStop(0.62, 'rgba(34,16,6,' + (0.24 - 0.03 * shK).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(34,16,6,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawEntryImg(ctx, dir, e, wppm, ax, ay) {
    if (!e) return;
    var im = img(dir, e.f); if (!im) return;
    var k = wppm / e.ppm;
    ctx.drawImage(im, ax - e.ox * k, ay - e.oy * k, e.rw * k, e.rh * k);
  }
  function drawPair(ctx, m, entry, wppm, shK, ax, ay) {
    if (!entry) return;
    drawEntryImg(ctx, m.bgRef || m.car, entry.bg, wppm, ax, ay);
    drawShadow(ctx, m.car, shK, wppm, ax, ay);
    drawEntryImg(ctx, m.car, entry.car, wppm, ax, ay);
  }
  // ---- 停稳特写：与镜头绕车同一机位渲染的 clean/dirty 站帧 ----
  // 老特写贴图 + 污渍层仍负责擦除逻辑；显示上把污渍 canvas 按车身包围盒映射到 orbit 站帧，
  // 只露出「dirty 3D 站帧」里蒙版还剩下的部分（擦掉蒙版 = 露出干净站帧），彻底消除停稳/过渡跳位。
  var _bbCache = {};
  function frameBBox(dir, f) {
    var key = dir + '/' + f;
    if (_bbCache[key]) return _bbCache[key];
    var im = img(dir, f);
    if (!im) return null;
    var w = im.naturalWidth, h = im.naturalHeight;
    var cw = 300, ch = Math.max(2, Math.round(h * cw / w));
    var c = document.createElement('canvas'); c.width = cw; c.height = ch;
    var x = c.getContext('2d'); x.drawImage(im, 0, 0, cw, ch);
    var d;
    try { d = x.getImageData(0, 0, cw, ch).data; } catch (e) { return null; }
    var x0 = cw, y0 = ch, x1 = -1, y1 = -1;
    for (var yy = 0; yy < ch; yy++) for (var xx = 0; xx < cw; xx++) {
      if (d[(yy * cw + xx) * 4 + 3] > 10) {
        if (xx < x0) x0 = xx; if (xx > x1) x1 = xx;
        if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
      }
    }
    if (x1 < x0) { _bbCache[key] = null; return null; }
    var sx = w / cw, sy = h / ch;
    var bb = [x0 * sx, y0 * sy, (x1 + 1) * sx, (y1 + 1) * sy];
    _bbCache[key] = bb;
    return bb;
  }
  function stationEntry(id, name) {
    var m = meta(id); if (!m || !m.clean.stations || !m.clean.stations[name]) return null;
    return m.clean.stations[name].car;
  }
  function stationFit(id, name, mud) {
    var m = meta(id); if (!m) return null;
    var e = stationEntry(id, name); if (!e) return null;
    var wppm = m.wppm[name]; if (!wppm) return null;
    var sm = WASH.STAGE_VIEW_META && WASH.STAGE_VIEW_META[id] && WASH.STAGE_VIEW_META[id][name];
    var vf = WASH.STAGE_VIEW_DEF && WASH.STAGE_VIEW_DEF[name];
    var bb = frameBBox(m.car, e.f);
    if (!sm || !vf || !bb) return null;
    var Kold = WASH.DIRT_K * ((WASH.STAGE_SCALE && WASH.STAGE_SCALE[id]) || 1);
    var k = wppm / e.ppm;
    var oldMx0 = (vf.ax - sm.ax) / 4, oldMy0 = (vf.ay - sm.ay) / 4;
    var oldW = sm.w / 4, oldH = sm.h / 4;
    var orbL = (bb[0] - e.ox) * k, orbT = (bb[1] - e.oy) * k;
    var orbR = (bb[2] - e.ox) * k, orbB = (bb[3] - e.oy) * k;
    var f = {
      e: e, k: k, wppm: wppm,
      ox: oldMx0, oy: oldMy0, lx0: orbL, ly0: orbT,
      sx: (orbR - orbL) / oldW, sy: (orbB - orbT) / oldH,   // local px / mud px
      Kold: Kold, oldAx: vf.ax / 4, oldAy: vf.ay / 4
    };
    if (mud) mud.orb = f;
    return f;
  }
  function mapLocal(mud, lx, ly) {
    var f = mud && mud.orb; if (!f) return { x: lx, y: ly };
    return { x: f.lx0 + (lx / f.Kold + f.oldAx - f.ox) * f.sx, y: f.ly0 + (ly / f.Kold + f.oldAy - f.oy) * f.sy };
  }
  function drawStationShadow(ctx, id, name, ax, ay) {
    var m = meta(id); if (!m || !m.wppm || m.wppm[name] === undefined) return;
    drawShadow(ctx, id, ST_SH[name], m.wppm[name], ax, ay);
  }
  // 停稳特写：接触阴影 + 干净站帧 + （未擦完时）被污渍蒙版裁剪的 3D 带泥站帧
  function drawStation(ctx, id, name, ax, ay, st, time) {
    var m = meta(id); if (!m) return false;
    var stt = m.clean.stations && m.clean.stations[name]; if (!stt) return false;
    var e = stt.car;
    var wppm = m.wppm[name];
    drawShadow(ctx, id, ST_SH[name], wppm, ax, ay);
    if (!drawEntryImg(ctx, m.car, e, wppm, ax, ay)) return false;
    if (!st || !st.mud || st.wiped) { st && (st._orbFadeKey = null); return true; }
    var fit = stationFit(id, name, st.mud); if (!fit) return true;
    var ds = m.dirty && m.dirty.stations && m.dirty.stations[name];
    var dim = ds && ds.car ? img(m.car, ds.car.f) : null;
    if (!dim) return true;
    var de = ds.car;
    var dk = wppm / de.ppm;
    // 刚切入本部位：0.2s 从整幅脏站帧淡入到「蒙版化脏层」，避免过渡末帧与停稳特写之间泥块跳变
    var fp = 1;
    if (typeof time === 'number') {
      var fk = id + ':' + name;
      if (st._orbFadeKey !== fk) { st._orbFadeKey = fk; st._orbFadeT0 = time; }
      fp = Math.max(0, Math.min(1, (time - st._orbFadeT0) / 0.2));
    }
    if (fp < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - fp;
      drawEntryImg(ctx, m.car, de, wppm, ax, ay);
      ctx.restore();
    }
    if (fp <= 0) return true;
    // mud canvas → dirty 站帧像素矩形
    var dx = de.ox + (fit.lx0 - fit.ox * fit.sx) / dk;
    var dy = de.oy + (fit.ly0 - fit.oy * fit.sy) / dk;
    var dw = 825 * fit.sx / dk, dh = 625 * fit.sy / dk;
    var tmp = st._orbTmp;
    if (!tmp) { tmp = document.createElement('canvas'); tmp.width = de.rw; tmp.height = de.rh; st._orbTmp = tmp; st._orbTmpVer = -1; }
    if (st._orbTmpVer !== st.mud.ver) {
      var tx = tmp.getContext('2d');
      tx.globalCompositeOperation = 'source-over';
      tx.globalAlpha = 1;
      tx.clearRect(0, 0, de.rw, de.rh);
      tx.drawImage(dim, 0, 0, de.rw, de.rh);
      tx.globalCompositeOperation = 'destination-in';
      tx.drawImage(st.mud.canvas, dx, dy, dw, dh);
      tx.globalCompositeOperation = 'source-over';
      st._orbTmpVer = st.mud.ver;
    }
    if (fp < 1) ctx.save();
    if (fp < 1) ctx.globalAlpha = fp;
    ctx.drawImage(tmp, ax - de.ox * dk, ay - de.oy * dk, de.rw * dk, de.rh * dk);
    if (fp < 1) ctx.restore();
    return true;
  }
  // 白高亮（st._hl 是 825×625 蒙版坐标）映射到 orbit 站帧同一矩形
  function drawStationHi(ctx, id, name, ax, ay, st) {
    var fit = stationFit(id, name, st.mud); if (!fit || !st._hl) return;
    var e = fit.e, k = fit.k;
    var dx = e.ox + (fit.lx0 - fit.ox * fit.sx) / k;
    var dy = e.oy + (fit.ly0 - fit.oy * fit.sy) / k;
    var dw = 825 * fit.sx / k, dh = 625 * fit.sy / k;
    ctx.drawImage(st._hl, ax - e.ox * k + dx * k, ay - e.oy * k + dy * k, dw * k, dh * k);
  }
  function drawStationBg(ctx, id, name, ax, ay) {
    var m = meta(id); if (!m) return false;
    var st = m.clean.stations && m.clean.stations[name]; if (!st) return false;
    drawEntryImg(ctx, m.bgRef || m.car, st.bg, m.wppm[name], ax, ay);
    return true;
  }
  // 全景：封闭房间底图（空房，停车位锚点）
  function drawWideBg(ctx, id, parkX, parkY) {
    var m = meta(id); if (!m) return false;
    var st = m.clean.stations && m.clean.stations.wide; if (!st) return false;
    drawEntryImg(ctx, m.bgRef || m.car, st.bg, m.wppm.wide, parkX, parkY);
    return true;
  }
  // 全景：车整幅镜头帧（进场 dirty=true 带泥帧；停稳/离场 clean 干净帧）
  function drawFull(ctx, id, dirty, carX, carY, parkX, parkY) {
    var m = meta(id); if (!m) return false;
    if (!drawWideBg(ctx, id, parkX, parkY)) return false;
    var st = null;
    if (dirty && m.dirty && m.dirty.stations && m.dirty.stations.wide) st = m.dirty.stations.wide;
    if (!st) st = m.clean.stations && m.clean.stations.wide;
    if (!st) return false;
    var w = m.wppm.wide;
    drawShadow(ctx, id, ST_SH.wide, w, carX, carY);
    drawEntryImg(ctx, m.car, st.car, w, carX, carY);
    return true;
  }
  function easeInOut(p) { return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function buildSeq(m, key, dirty) {
    var p = key.split('_'), f = p[0], t = p[1];
    var set = (dirty && m.dirty) ? m.dirty : m.clean;
    var fromSt = set.stations && set.stations[f];
    var toSt = set.stations && set.stations[t];
    var arr = set.segs && set.segs[key];
    // 带泥帧只有 wide_front（wide 站 + 12 帧 + front 站）；front 站缺失时用干净帧兜底
    if (!fromSt) fromSt = m.clean.stations[f];
    if (!toSt) toSt = m.clean.stations[t];
    if (!arr) arr = m.clean.segs && m.clean.segs[key];
    if (!fromSt || !toSt || !arr || !arr.length) return null;
    return [fromSt].concat(arr, [toSt]);
  }
  // 阶段间「镜头绕车走」过渡段：t 0..1（线性时间），内部做缓动 + 帧间短叠化
  function drawAnim(ctx, id, anim, t, ax, ay) {
    var m = meta(id); if (!m || !anim) return false;
    var key = anim.key, p = key.split('_'), from = p[0], to = p[1];
    var seq = buildSeq(m, key, !!anim.dirty);
    if (!seq) return false;
    var e = easeInOut(Math.max(0, Math.min(1, t)));
    var D = lerp(m.wppm[from], m.wppm[to], e);
    var shK = lerp(ST_SH[from], ST_SH[to], e);
    var pos = e * (seq.length - 1);
    var fi = Math.round(pos), fa = pos - fi;
    if (fi > 0 && fi < seq.length - 1 && Math.abs(fa) < 0.24 && Math.abs(fa) > 0.005) {
      var mix = (fa + 0.24) / 0.48;
      var cw = ctx.canvas.width, ch = ctx.canvas.height;
      if (!_off) { _off = document.createElement('canvas'); _offx = _off.getContext('2d'); }
      if (_off.width !== cw || _off.height !== ch) { _off.width = cw; _off.height = ch; }
      var mat = ctx.getTransform();
      _offx.setTransform(1, 0, 0, 1, 0, 0);
      _offx.clearRect(0, 0, cw, ch);
      _offx.setTransform(mat.a, mat.b, mat.c, mat.d, mat.e, mat.f);
      drawPair(_offx, m, seq[fi - 1], D, shK, ax, ay);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(_off, 0, 0); ctx.restore();
      _offx.setTransform(1, 0, 0, 1, 0, 0);
      _offx.clearRect(0, 0, cw, ch);
      _offx.setTransform(mat.a, mat.b, mat.c, mat.d, mat.e, mat.f);
      drawPair(_offx, m, seq[fi], D, shK, ax, ay);
      var mm = mix * mix * (3 - 2 * mix);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = mm; ctx.drawImage(_off, 0, 0); ctx.restore();
    } else {
      if (fi < 0) fi = 0; if (fi > seq.length - 1) fi = seq.length - 1;
      drawPair(ctx, m, seq[fi], D, shK, ax, ay);
    }
    return true;
  }

  WASH.ORBIT = {
    AV: AV,
    SUP: SUP,
    ORDER: ORDER,
    STAGE_NAMES: STAGE_NAMES,
    ST_SH: ST_SH,
    ANIM_DUR: ANIM_DUR,
    supported: function (id) { return !!SUP[id]; },
    active: active,
    ready: ready,
    KICK: KICK,
    meta: meta,
    drawStationBg: drawStationBg,
    drawStationShadow: drawStationShadow,
    drawStation: drawStation,
    drawStationHi: drawStationHi,
    stationFit: stationFit,
    mapLocal: mapLocal,
    drawWideBg: drawWideBg,
    drawFull: drawFull,
    drawAnim: drawAnim
  };
})(window.WASH);