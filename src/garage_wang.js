/* 洗车模拟器 · 老王洗车房 3D 背景（双底板：近景 3200×1280 宽幅底图 + 高顶 3200×2218 大厅底图，各带独立吊灯层）
 * 用法：main.js 在 G.shop===0 且 WASH.GW.ready() 时调用
 *   WASH.GW.setView(x0, y0, w, h) —— 每帧传入当前镜头可见世界矩形；超出近景底板才切高顶版（大车自动拉远 / 特写时）
 *   WASH.GW.drawBack(ctx, time)   —— 在世界层、画车之前调用：底图 + 水洼反光 + 光锥尘埃
 *   WASH.GW.drawLamp(ctx, time)   —— 画车之后调用：吊灯层（绕顶部吊点微晃）+ 灯泡呼吸光晕
 * 底图按固定世界矩形绘制（与 CFG 全景相机对齐）：车底世界点 (CAR_X, FLOOR_Y) 恒落在底板 v=0.8
 * 两块底板世界宽同为 1875（x 不变），高顶版向上多出 550 世界px（更高吊顶 / 高窗 / 木桁架）
 */
window.WASH = window.WASH || {};
(function (W) {
  var CFG = W.CFG;
  // 近景世界矩形：宽 = 750 × 2.5 = 1875，高 750；顶部 = FLOOR_Y - CY_FULL（展开 16:9 时正好铺满屏幕）
  var PW = 750 * (3200 / 1280), PH = 750;
  var PX = CFG.CAR_X - PW / 2;
  var PY = CFG.FLOOR_Y - CFG.CY_FULL;
  var VER = 'm11r1';
  // 高顶版世界矩形（M13r7）：同宽 1875，高 1300，锚点仍在 (0.5, 0.8)
  var PH_T = 1300;
  var PY_T = CFG.FLOOR_Y - 0.8 * PH_T;
  var VER_T = 'm13r7';
  var base = '';
  (function () { var sc = document.currentScript; if (sc && sc.src) base = sc.src.replace(/src\/garage_wang\.js(\?.*)?$/, ''); })();

  /* ---------- 近景底板（旧板，开屏即用） ---------- */
  var meta = null, bg = null, lamp = null, bgOk = false, lampOk = false;
  var im = new Image(); im.decoding = 'async';
  im.onload = function () { bgOk = im.naturalWidth > 0; };
  im.src = base + 'assets/garage/wang/bg.webp?v=' + VER;
  bg = im;
  var lm = new Image(); lm.decoding = 'async';
  lm.onload = function () { lampOk = lm.naturalWidth > 0; };
  lm.src = base + 'assets/garage/wang/lamp.webp?v=' + VER;
  lamp = lm;
  var xhr = new XMLHttpRequest();
  xhr.open('GET', base + 'assets/garage/wang/meta.json?v=' + VER, true);
  xhr.onload = function () {
    if (xhr.status >= 200 && xhr.status < 300) {
      try { meta = JSON.parse(xhr.responseText); } catch (e) { meta = null; }
    }
  };
  try { xhr.send(); } catch (e) {}

  /* ---------- 高顶底板（按需/后台加载，不阻塞开屏） ---------- */
  var metaT = null, bgT = null, lampT = null, bgTOk = false, lampTOk = false, tallAsked = false;
  function loadTall() {
    if (tallAsked) return;
    tallAsked = true;
    var i = new Image(); i.decoding = 'async';
    i.onload = function () { bgTOk = i.naturalWidth > 0; };
    i.src = base + 'assets/garage/wang/bg_tall.webp?v=' + VER_T;
    bgT = i;
    var l = new Image(); l.decoding = 'async';
    l.onload = function () { lampTOk = l.naturalWidth > 0; };
    l.src = base + 'assets/garage/wang/lamp_tall.webp?v=' + VER_T;
    lampT = l;
    var x = new XMLHttpRequest();
    x.open('GET', base + 'assets/garage/wang/meta_tall.json?v=' + VER_T, true);
    x.onload = function () {
      if (x.status >= 200 && x.status < 300) {
        try { metaT = JSON.parse(x.responseText); } catch (e) { metaT = null; }
      }
    };
    try { x.send(); } catch (e) {}
  }
  setTimeout(loadTall, 1200);   // 开屏稳定后后台预取

  function ready() { return !!(meta && bgOk); }
  function allReady() { return !!(meta && bgOk && lampOk); }   // 开屏等待用：底图 + 吊灯 + meta 全齐
  function tallReady() { return !!(metaT && bgTOk); }

  /* ---------- 底板选择：镜头可见世界矩形是否超出近景底板 ---------- */
  var needTall = false, activeTall = false, tallMixT = -99, hasView = false;
  function setView(x0, y0, w, h) {
    hasView = true;
    needTall = (x0 < PX - 0.5 || x0 + w > PX + PW + 0.5 || y0 < PY - 0.5 || y0 + h > PY + PH + 0.5);
    if (needTall) loadTall();
  }
  function activePlate() {
    if (activeTall && metaT && bgTOk) return { x: PX, y: PY_T, w: PW, h: PH_T, meta: metaT, tall: true };
    return { x: PX, y: PY, w: PW, h: PH, meta: meta, tall: false };
  }
  function uvx(p, u) { return p.x + u * p.w; }
  function uvy(p, v) { return p.y + v * p.h; }

  // 确定性伪随机（尘埃粒子用）
  function seed(i, k) {
    var x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  /* ---------- 水洼反光：缓慢游移的柔光斑 ---------- */
  function drawPuddles(ctx, t, p) {
    var pd = p.meta && p.meta.puddles_uv;
    if (!pd) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < pd.length; i++) {
      var q = pd[i];
      var cx = uvx(p, q.u), cy = uvy(p, q.v), rx = q.ru * p.w, ry = q.rv * p.h;
      if (rx < 2 || ry < 1) continue;
      var dr = Math.sin(t * 0.55 + i * 2.1) * rx * 0.34;
      var a = 0.10 + 0.06 * Math.sin(t * 1.05 + i * 1.7);
      if (a <= 0.01) continue;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, Math.max(0.12, ry / rx));
      var g = ctx.createRadialGradient(dr, 0, 1, dr, 0, rx * 0.78);
      g.addColorStop(0, 'rgba(255,240,208,' + a.toFixed(3) + ')');
      g.addColorStop(0.55, 'rgba(255,232,190,' + (a * 0.45).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,232,190,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(dr, 0, rx * 0.78, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /* ---------- 光锥里的浮尘：极慢飘落 + 微闪 ---------- */
  function drawDust(ctx, t, p) {
    if (!p.meta || !p.meta.bulb_uv) return;
    var bx = uvx(p, p.meta.bulb_uv[0]), by = uvy(p, p.meta.bulb_uv[1]);
    var fy = uvy(p, p.meta.lamp_floor_uv[1]);
    var N = 26;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < N; i++) {
      var sp = 0.010 + 0.016 * seed(i, 1.3);
      var ph = (t * sp + seed(i, 4.7)) % 1;
      var half = 0.014 * p.w + ph * 0.060 * p.w;
      var x = bx + (seed(i, 2.9) * 2 - 1) * half + Math.sin(t * 0.33 + i * 1.7) * 7;
      var y = by + ph * (fy - by);
      var a = Math.pow(Math.sin(Math.PI * Math.min(1, ph * 1.05)), 0.8) * (0.16 + 0.14 * Math.sin(t * 1.2 + i * 2.3));
      if (a <= 0.02) continue;
      var r = 0.8 + seed(i, 7.1) * 1.1;
      ctx.fillStyle = 'rgba(255,240,205,' + a.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // 底图边缘 1px 向外拉伸（边缘钳制）：车进场/离场镜头跟着车横移时，底图外不会露黑边
  function drawPlate(ctx, img, x, y, w, h) {
    var nw = img.naturalWidth, nh = img.naturalHeight, ext = 1600;
    ctx.drawImage(img, 0, 0, 1, nh, x - ext, y, ext + 1, h);
    ctx.drawImage(img, nw - 1, 0, 1, nh, x + w - 1, y, ext + 1, h);
    ctx.drawImage(img, 0, 0, nw, 1, x, y - ext, w, ext + 1);
    ctx.drawImage(img, 0, nh - 1, nw, 1, x, y + h - 1, w, ext + 1);
    ctx.drawImage(img, x, y, w, h);
  }

  function drawBack(ctx, t) {
    // 高顶板就绪且当前视野超出近景底板 → 切高顶板（0.16s 淡入，避免镜头拉远途中硬跳）
    var wantTall = hasView && needTall && !!(metaT && bgTOk);
    if (wantTall !== activeTall) {
      if (wantTall) tallMixT = t;
      activeTall = wantTall;
    }
    if (activeTall) {
      var a = Math.min(1, Math.max(0, (t - tallMixT) / 0.16));
      if (a < 1) {
        drawPlate(ctx, bg, PX, PY, PW, PH);
        var pn = { x: PX, y: PY, w: PW, h: PH, meta: meta };
        drawPuddles(ctx, t, pn); drawDust(ctx, t, pn);
      }
      ctx.save();
      ctx.globalAlpha = a;
      drawPlate(ctx, bgT, PX, PY_T, PW, PH_T);
      ctx.restore();
      if (a >= 1) {
        var pt = { x: PX, y: PY_T, w: PW, h: PH_T, meta: metaT };
        drawPuddles(ctx, t, pt); drawDust(ctx, t, pt);
      }
      api.rect = { x: PX, y: PY_T, w: PW, h: PH_T };
    } else {
      drawPlate(ctx, bg, PX, PY, PW, PH);
      var p2 = { x: PX, y: PY, w: PW, h: PH, meta: meta };
      drawPuddles(ctx, t, p2);
      drawDust(ctx, t, p2);
      api.rect = { x: PX, y: PY, w: PW, h: PH };
    }
  }

  /* ---------- 吊灯层：绕顶部吊点做轻微摆动 + 灯泡呼吸光晕 ---------- */
  function drawLamp(ctx, t) {
    var p = activePlate();
    var m = p.meta;
    if (!m || !m.bulb_uv) return;
    var bx = uvx(p, m.bulb_uv[0]), by = uvy(p, m.bulb_uv[1]);
    // 摆动：两个低频正弦叠加，最大约 ±1.3°
    var ang = Math.sin(t * 0.85) * 0.0155 + Math.sin(t * 1.63 + 0.7) * 0.0055;
    var lOk = p.tall ? lampTOk : lampOk, lImg = p.tall ? lampT : lamp;
    if (lOk && m.lamp_rect) {
      var r = m.lamp_rect;
      var lx0 = uvx(p, r.x), ly0 = uvy(p, r.y), lw = r.w * p.w, lh = r.h * p.h;
      var pvx = uvx(p, m.lamp_top_uv[0]);
      // 摆动支点取底图顶边（吊杆从画幅上方/屋顶垂下来），整盏灯像真吊灯一样绕顶部轻晃
      var pvy = p.y;
      ctx.save();
      ctx.translate(pvx, pvy); ctx.rotate(ang); ctx.translate(-pvx, -pvy);
      ctx.drawImage(lImg, lx0, ly0, lw, lh);
      ctx.restore();
    }
    // 灯泡光晕（呼吸）
    var a = 0.26 + 0.06 * Math.sin(t * 2.1) + 0.03 * Math.sin(t * 5.3);
    var R = 0.060 * p.w;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var g = ctx.createRadialGradient(bx, by, 2, bx, by, R);
    g.addColorStop(0, 'rgba(255,226,168,' + a.toFixed(3) + ')');
    g.addColorStop(0.35, 'rgba(255,214,150,' + (a * 0.45).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,214,150,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(bx, by, R, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  var api = {
    ready: ready, allReady: allReady, tallReady: tallReady,
    setView: setView, needTall: loadTall,
    drawBack: drawBack, drawLamp: drawLamp,
    rect: { x: PX, y: PY, w: PW, h: PH },
    getMeta: function () { return activePlate().meta; }
  };
  W.GW = api;
})(window.WASH);