/* 洗车模拟器 · M10 写实 UI 皮肤（与写实 2D 车统一：细边 + 渐变面 + 柔投影，无粗描边无纸纹） */
window.WASH = window.WASH || {};
(function (W) {
  var T = W.THEME = {
    ink: '#2b1a12',
    ink2: '#6f5a48',
    ink3: '#9a8773',
    paper: '#f7efe0',     // 奶油底
    paper2: '#efe3cc',
    card: '#fff8ea',
    red: '#d8452f', redD: '#a5301c', redEdge: '#6e1f12',
    orange: '#e8873a', orangeD: '#c96a22',
    yellow: '#e6a53a',
    green: '#4fae8c', greenDark: '#2f7f63',
    teal: '#2f8f84',
    blue: '#3f86c4',
    violet: '#8a6fd0',
    wood: '#b9865a', woodDark: '#7d5636',
    shadow: 'rgba(20,12,8,0.22)',
    font: '"Microsoft YaHei","PingFang SC","Hiragino Sans GB",sans-serif'
  };
  T.lwScale = 0.34;   // 旧粗描边整体细化为这个比例（≈6→2px）

  function rand(seed) {
    var s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  // 圆角矩形路径
  function rr(ctx, x, y, w, h, r) {
    if (r === undefined) r = 10;
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function isHex(c) { return typeof c === 'string' && c.charAt(0) === '#' && (c.length === 7 || c.length === 4); }
  // 提亮(k>0)/压暗(k<0) 一个十六进制颜色
  function lift(hex, k) {
    var h = hex;
    if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    var r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
    if (k > 0) { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
    else { r *= (1 + k); g *= (1 + k); b *= (1 + k); }
    return 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')';
  }

  // 盒子：柔影 + 上亮下暗渐变面 + 1~2px 细边（旧调用的粗墨线自动按 lwScale 变细）
  function box(ctx, x, y, w, h, r, fill, opt) {
    opt = opt || {};
    var lw = (opt.lw === undefined ? 6 : opt.lw) * T.lwScale;
    // 旧版"错位硬阴影块"（rgba 填充且 lw:0）在写实风格下不再画，交给自带柔影
    if (opt.lw === 0 && typeof fill === 'string' && fill.indexOf('rgba') === 0) return;
    if (fill && lw > 0) {
      ctx.fillStyle = 'rgba(20,12,8,0.15)';
      rr(ctx, x + 1.5, y + 3, w, h, r); ctx.fill();
    }
    rr(ctx, x, y, w, h, r);
    if (fill) {
      if (isHex(fill)) {
        var g = ctx.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, lift(fill, 0.12)); g.addColorStop(0.55, fill); g.addColorStop(1, lift(fill, -0.10));
        ctx.fillStyle = g;
      } else ctx.fillStyle = fill;
      ctx.fill();
    }
    if (lw > 0) {
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = opt.ink || 'rgba(43,26,18,0.52)';
      ctx.lineWidth = Math.max(1, lw);
      rr(ctx, x, y, w, h, r); ctx.stroke();
      ctx.restore();
    }
  }

  // 圆形：径向渐变 + 细边
  function disc(ctx, x, y, r, fill, lw, ink) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) {
      if (isHex(fill)) {
        var rg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
        rg.addColorStop(0, lift(fill, 0.20)); rg.addColorStop(1, lift(fill, -0.12));
        ctx.fillStyle = rg;
      } else ctx.fillStyle = fill;
      ctx.fill();
    }
    if (lw !== 0) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1, (lw || 6) * T.lwScale); ctx.strokeStyle = ink || 'rgba(43,26,18,0.5)';
      ctx.stroke();
      ctx.restore();
    }
  }

  // 线：略弧，粗细按 lwScale 细化
  function line(ctx, x1, y1, x2, y2, lw, color, bow) {
    var dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var b = bow === undefined ? Math.min(6, len * 0.02) : bow;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, (lw || 6) * T.lwScale); ctx.strokeStyle = color || T.ink;
    ctx.beginPath(); ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2 + nx * b, (y1 + y2) / 2 + ny * b, x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  // 自定义路径：填充 + 细边
  function paint(ctx, pathFn, fill, lw, ink) {
    pathFn();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (lw !== 0) {
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = ink || T.ink;
      ctx.lineWidth = Math.max(1, (lw === undefined ? 6 : lw) * T.lwScale);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 纸纹：写实皮肤不再叠颗粒（保留空实现，调用处不用改）
  function paper(ctx, w, h) { /* noop */ }

  // 四角星闪光
  function star(ctx, x, y, r, color) {
    ctx.save();
    ctx.fillStyle = color || T.yellow;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4 - Math.PI / 2;
      var rr2 = i % 2 === 0 ? r : r * 0.36;
      var sx = x + Math.cos(a) * rr2, sy = y + Math.sin(a) * rr2;
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  T.rand = rand; T.rr = rr; T.box = box; T.disc = disc;
  T.line = line; T.paint = paint; T.grain = paper; T.star = star;
  T.lift = lift; T.isHex = isHex;
})(window.WASH);
