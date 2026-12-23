/* 洗车模拟器 · 画风 1：粗描边手绘卡通 —— 主题色与绘制辅助（零图片素材） */
window.WASH = window.WASH || {};
(function (W) {
  var T = W.THEME = {
    ink: '#35231a',      // 主墨线（深棕，不用纯黑，更暖）
    ink2: '#6b4a33',
    paper: '#fdf0d8',
    paper2: '#f6ddb7',
    card: '#fff8ea',
    red: '#d94a2b',
    orange: '#f39a2b',
    yellow: '#ffd25a',
    green: '#3aa66b',
    greenDark: '#1f7a4c',
    teal: '#2a9d8f',
    blue: '#3d7fb8',
    wood: '#c98a4b',
    woodDark: '#8a5528',
    shadow: 'rgba(53,35,26,0.26)',
    font: '"Microsoft YaHei","PingFang SC","Hiragino Sans GB",sans-serif'
  };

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

  // 手绘盒子：填充 + 粗墨线 + 轻微错位重描
  function box(ctx, x, y, w, h, r, fill, opt) {
    opt = opt || {};
    var lw = opt.lw === undefined ? 6 : opt.lw;
    var ink = opt.ink || T.ink;
    rr(ctx, x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (lw > 0) {
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = ink; ctx.lineWidth = lw;
      rr(ctx, x, y, w, h, r); ctx.stroke();
      if (opt.sketch !== false) {
        ctx.globalAlpha *= 0.32;
        ctx.lineWidth = Math.max(1.5, lw * 0.4);
        rr(ctx, x + 1.3, y + 1.1, w, h, r); ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 圆形：填充 + 粗描边
  function disc(ctx, x, y, r, fill, lw, ink) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (lw !== 0) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineWidth = lw || 6; ctx.strokeStyle = ink || T.ink;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 手绘线：略微带弧度
  function line(ctx, x1, y1, x2, y2, lw, color, bow) {
    var dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var b = bow === undefined ? Math.min(6, len * 0.02) : bow;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = lw || 6; ctx.strokeStyle = color || T.ink;
    ctx.beginPath(); ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2 + nx * b, (y1 + y2) / 2 + ny * b, x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  // 自定义路径：填充 + 描边
  function paint(ctx, pathFn, fill, lw, ink) {
    pathFn();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (lw !== 0) {
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = ink || T.ink;
      ctx.lineWidth = lw === undefined ? 6 : lw;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 纸面颗粒（整屏叠一层，低成本营造"纸绘"质感）
  var grain = null, pattern = null;
  function paper(ctx, w, h) {
    if (!grain) {
      grain = document.createElement('canvas');
      grain.width = 240; grain.height = 240;
      var g = grain.getContext('2d');
      for (var i = 0; i < 2400; i++) {
        var x = rand(i * 3.1) * 240, y = rand(i * 7.7 + 2) * 240;
        var r = 0.5 + rand(i * 1.3 + 9) * 1.2;
        g.fillStyle = rand(i * 5.1) < 0.55 ? 'rgba(53,35,26,0.06)' : 'rgba(255,255,255,0.10)';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      g.strokeStyle = 'rgba(53,35,26,0.05)'; g.lineWidth = 1;
      for (var k = 0; k < 24; k++) {
        var x0 = rand(k * 11.3) * 240, y0 = rand(k * 13.7 + 4) * 240;
        g.beginPath(); g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 + 12, y0 + (rand(k) - 0.5) * 10, x0 + 24, y0 + (rand(k + 5) - 0.5) * 8);
        g.stroke();
      }
    }
    if (!pattern) pattern = ctx.createPattern(grain, 'repeat');
    if (pattern) {
      ctx.save();
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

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
})(window.WASH);
