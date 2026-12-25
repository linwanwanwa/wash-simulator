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

  /* ===== 方案 A「暖木搪瓷 · 老店新牌」配色与绘制助手 ===== */
  T.A = {
    woodTop: '#80532f', woodMid: '#6b4427', woodBot: '#59371e', woodEdge: '#4a2e1b', brass: '#d9a441',
    cream: '#fff6e2', cream2: '#f8eed9', cream3: '#f3e5cb', card: '#fffaf0', soft: '#f1e0c3', sand: '#f0e0c5',
    ink: '#3a2417', ink2: '#6f5440', ink3: '#8a6a4e', mute: '#96795a',
    b1: '#4a2e1b', b2: '#6b4a30', b3: '#7b5638', b4: '#a17c56',
    org: '#d24f2d', orgHi: '#ee7846', orgLo: '#c9431f', orgEdge: '#7a2c16',
    amber: '#f2a544', amberLo: '#de7c2c', amberEdge: '#8a4a18',
    teal: '#2e8b84', tealHi: '#47b3a6', tealEdge: '#1f635e',
    gold: '#f2c14b', goldEdge: '#8a5a18'
  };

  function aShadow(ctx, x, y, w, h, r, dy, color) {
    ctx.save(); rr(ctx, x, y + (dy === undefined ? 3 : dy), w, h, r);
    ctx.fillStyle = color || 'rgba(53,32,18,0.42)'; ctx.fill(); ctx.restore();
  }

  // 搪瓷牌：底部硬影 + 圆角渐变面 + 深棕描边 + 内侧高光
  function aCard(ctx, x, y, w, h, r, fill, o) {
    o = o || {};
    var dy = o.shadow === undefined ? 3 : o.shadow;
    if (dy > 0) aShadow(ctx, x, y, w, h, r, dy, o.shadowColor);
    rr(ctx, x, y, w, h, r);
    if (fill) {
      if (isHex(fill)) {
        var g = ctx.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, lift(fill, 0.05)); g.addColorStop(0.55, fill); g.addColorStop(1, lift(fill, -0.04));
        ctx.fillStyle = g;
      } else ctx.fillStyle = fill;
      ctx.fill();
    }
    var lw = o.lw === undefined ? 2 : o.lw;
    if (lw > 0) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = o.ink || T.A.b2; ctx.lineWidth = lw;
      rr(ctx, x, y, w, h, r); ctx.stroke(); ctx.restore();
    }
    if (o.inner !== false) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = o.innerColor || 'rgba(255,253,246,0.82)'; ctx.lineWidth = 1.5;
      rr(ctx, x + 2.6, y + 2.6, w - 5.2, h - 5.2, Math.max(2, r - 2)); ctx.stroke(); ctx.restore();
    }
  }

  var A_BTN = {
    primary: { t: '#f4a746', b: '#de7c2c', ink: '#8a4a18', sh: '#8a4a18', tx: '#3a1e0a', hi: 'rgba(255,240,210,0.58)' },
    disabled: { t: '#efd9b4', b: '#e2c69a', ink: '#a17c56', sh: 'rgba(120,90,60,0.38)', tx: '#7a5b40', hi: null },
    gold: { t: '#f9c95c', b: '#e4a233', ink: '#8a5a18', sh: '#7a4c12', tx: '#3a1e0a', hi: 'rgba(255,244,205,0.62)' },
    danger: { t: '#ea6a48', b: '#c9431f', ink: '#7a2c16', sh: '#7a2c16', tx: '#fff7e8', hi: 'rgba(255,225,200,0.4)' },
    teal: { t: '#4bb9ab', b: '#2e8b84', ink: '#1f635e', sh: '#1f635e', tx: '#fffaf0', hi: 'rgba(225,250,245,0.35)' },
    plain: { t: '#f4e6ca', b: '#ead8b8', ink: '#7b5638', sh: 'rgba(90,58,32,0.42)', tx: '#6b4a30', hi: 'rgba(255,250,238,0.7)' },
    wood: { t: '#7f5533', b: '#5e3b1f', ink: '#44291a', sh: '#2f1c10', tx: '#fff1d8', hi: 'rgba(255,220,170,0.22)' }
  };
  // 搪瓷按钮底：返回建议文字色
  function aBtn(ctx, x, y, w, h, r, kind, o) {
    o = o || {};
    var s = A_BTN[kind] || A_BTN.plain;
    var dy = o.shadow === undefined ? 2 : o.shadow;
    if (dy > 0) aShadow(ctx, x, y, w, h, r, dy, s.sh);
    rr(ctx, x, y, w, h, r);
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, s.t); g.addColorStop(1, s.b); ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = s.ink; ctx.lineWidth = o.lw === undefined ? 2 : o.lw;
    rr(ctx, x, y, w, h, r); ctx.stroke();
    if (s.hi) {
      ctx.strokeStyle = s.hi; ctx.lineWidth = 1.5;
      rr(ctx, x + 2.6, y + 2.6, w - 5.2, h - 5.2, Math.max(2, r - 2)); ctx.stroke();
    }
    ctx.restore();
    return s.tx;
  }

  // 进度条：搪瓷砂槽 + 橙色渐变填充
  function aBar(ctx, x, y, w, h, pct, o) {
    o = o || {};
    var rad = h / 2;
    rr(ctx, x, y, w, h, rad);
    ctx.fillStyle = o.track || '#e3cfae'; ctx.fill();
    ctx.save(); ctx.strokeStyle = o.ink || '#7a5637'; ctx.lineWidth = o.lw || 1.5; ctx.lineJoin = 'round';
    rr(ctx, x, y, w, h, rad); ctx.stroke(); ctx.restore();
    pct = Math.max(0, Math.min(1, pct));
    if (pct > 0.005) {
      var fw = Math.max(h, w * pct);
      ctx.save(); rr(ctx, x, y, fw, h, rad); ctx.clip();
      var g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, o.c1 || '#f6a052'); g.addColorStop(1, o.c2 || '#de6a2e'); ctx.fillStyle = g; ctx.fillRect(x, y, fw, h);
      var g2 = ctx.createLinearGradient(0, y, 0, y + h * 0.55);
      g2.addColorStop(0, 'rgba(255,246,225,0.45)'); g2.addColorStop(1, 'rgba(255,246,225,0)');
      ctx.fillStyle = g2; ctx.fillRect(x, y + 1, fw, h * 0.45);
      ctx.restore();
    }
  }

  // 顶部木纹带
  function aWood(ctx, x, y, w, h) {
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, T.A.woodTop); g.addColorStop(0.55, T.A.woodMid); g.addColorStop(1, T.A.woodBot);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.save();
    for (var i = 0; i * 12 < w; i++) {
      var gx = x + (i * 12 + rand(i * 3.7 + 1) * 8);
      ctx.fillStyle = (i % 3 === 0) ? 'rgba(0,0,0,0.07)' : 'rgba(255,215,160,0.045)';
      ctx.fillRect(gx, y, 2 + (i % 2), h);
    }
    ctx.fillStyle = 'rgba(255,225,180,0.20)'; ctx.fillRect(x, y, w, 1.5);
    ctx.restore();
  }

  // 面板奶油底 + 淡淡的横向纸纹
  function aPanelBg(ctx, x, y, w, h) {
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#f8eed9'); g.addColorStop(1, '#f3e5cb');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.save();
    for (var yy = y; yy < y + h; yy += 9) { ctx.fillStyle = 'rgba(120,80,40,0.025)'; ctx.fillRect(x, yy, w, 1); }
    ctx.restore();
  }

  T.aCard = aCard; T.aBtn = aBtn; T.aBar = aBar; T.aWood = aWood; T.aPanelBg = aPanelBg;
  T.aShadow = aShadow; T.aBtnColors = A_BTN;

  T.rand = rand; T.rr = rr; T.box = box; T.disc = disc;
  T.line = line; T.paint = paint; T.grain = paper; T.star = star;
  T.lift = lift; T.isHex = isHex;
})(window.WASH);