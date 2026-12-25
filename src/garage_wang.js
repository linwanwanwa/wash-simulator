/* 洗车模拟器 · 老王洗车房 3D 背景（3200×1280 宽幅底图 + 独立吊灯层 + 前景微动效）
 * 用法：main.js 在 G.shop===0 且 WASH.GW.ready() 时调用
 *   WASH.GW.drawBack(ctx, time)  —— 在世界层、画车之前调用：底图 + 水洼反光 + 光锥尘埃
 *   WASH.GW.drawLamp(ctx, time)  —— 画车之后调用：吊灯层（绕顶部吊点微晃）+ 灯泡呼吸光晕
 * 底图按固定世界矩形绘制（与 CFG 全景相机对齐）：车底世界点 (CAR_X, FLOOR_Y) 恒落在底图 v=0.8
 */
window.WASH = window.WASH || {};
(function (W) {
  var CFG = W.CFG;
  // 世界矩形：宽 = 750 × 2.5 = 1875，高 750；顶部 = FLOOR_Y - CY_FULL（展开 16:9 时正好铺满屏幕）
  var PW = 750 * (3200 / 1280), PH = 750;
  var PX = CFG.CAR_X - PW / 2;
  var PY = CFG.FLOOR_Y - CFG.CY_FULL;
  var VER = 'm11r1';
  var base = '';
  (function () { var sc = document.currentScript; if (sc && sc.src) base = sc.src.replace(/src\/garage_wang\.js(\?.*)?$/, ''); })();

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

  function ready() { return !!(meta && bgOk); }
  function allReady() { return !!(meta && bgOk && lampOk); }   // 开屏等待用：底图 + 吊灯 + meta 全齐
  function uvx(u) { return PX + u * PW; }
  function uvy(v) { return PY + v * PH; }

  // 确定性伪随机（尘埃粒子用）
  function seed(i, k) {
    var x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  /* ---------- 水洼反光：缓慢游移的柔光斑 ---------- */
  function drawPuddles(ctx, t) {
    var pd = meta.puddles_uv;
    if (!pd) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < pd.length; i++) {
      var p = pd[i];
      var cx = uvx(p.u), cy = uvy(p.v), rx = p.ru * PW, ry = p.rv * PH;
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
  function drawDust(ctx, t) {
    var bx = uvx(meta.bulb_uv[0]), by = uvy(meta.bulb_uv[1]);
    var fy = uvy(meta.lamp_floor_uv[1]);
    var N = 26;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < N; i++) {
      var sp = 0.010 + 0.016 * seed(i, 1.3);
      var ph = (t * sp + seed(i, 4.7)) % 1;
      var half = 0.014 * PW + ph * 0.060 * PW;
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
  function drawPlate(ctx) {
    var nw = bg.naturalWidth, nh = bg.naturalHeight, ext = 1600;
    ctx.drawImage(bg, 0, 0, 1, nh, PX - ext, PY, ext + 1, PH);
    ctx.drawImage(bg, nw - 1, 0, 1, nh, PX + PW - 1, PY, ext + 1, PH);
    ctx.drawImage(bg, 0, 0, nw, 1, PX, PY - ext, PW, ext + 1);
    ctx.drawImage(bg, 0, nh - 1, nw, 1, PX, PY + PH - 1, PW, ext + 1);
    ctx.drawImage(bg, PX, PY, PW, PH);
  }

  function drawBack(ctx, t) {
    drawPlate(ctx);
    drawPuddles(ctx, t);
    drawDust(ctx, t);
  }

  /* ---------- 吊灯层：绕顶部吊点做轻微摆动 + 灯泡呼吸光晕 ---------- */
  function drawLamp(ctx, t) {
    var bx = uvx(meta.bulb_uv[0]), by = uvy(meta.bulb_uv[1]);
    // 摆动：两个低频正弦叠加，最大约 ±1.3°
    var ang = Math.sin(t * 0.85) * 0.0155 + Math.sin(t * 1.63 + 0.7) * 0.0055;
    if (lampOk && meta.lamp_rect) {
      var r = meta.lamp_rect;
      var lx0 = uvx(r.x), ly0 = uvy(r.y), lw = r.w * PW, lh = r.h * PH;
      var pvx = uvx(meta.lamp_top_uv[0]), pvy = PY;
      ctx.save();
      ctx.translate(pvx, pvy); ctx.rotate(ang); ctx.translate(-pvx, -pvy);
      ctx.drawImage(lamp, lx0, ly0, lw, lh);
      ctx.restore();
    }
    // 灯泡光晕（呼吸）
    var a = 0.26 + 0.06 * Math.sin(t * 2.1) + 0.03 * Math.sin(t * 5.3);
    var R = 0.060 * PW;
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

  W.GW = {
    ready: ready, allReady: allReady, drawBack: drawBack, drawLamp: drawLamp,
    rect: { x: PX, y: PY, w: PW, h: PH },
    getMeta: function () { return meta; }
  };
})(window.WASH);