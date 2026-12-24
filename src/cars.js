/* 洗车模拟器 · 车型绘制（画风 1：粗描边手绘卡通，侧视朝左）+ 泥渍块 / 泥渍层 */
window.WASH = window.WASH || {};
(function (W) {
  var T = W.THEME, ink = T.ink, rand = T.rand;
  var paint = T.paint, rr = T.rr;

  function wheel(ctx, x, y, r) {
    // 轮胎
    T.disc(ctx, x, y, r, '#3b2e26', 6);
    // 轮毂
    T.disc(ctx, x, y, r * 0.6, '#f8ead0', 5);
    // 辐条
    ctx.save();
    ctx.lineWidth = 3.5; ctx.strokeStyle = ink; ctx.lineCap = 'round';
    for (var i = 0; i < 4; i++) {
      var a = i * Math.PI / 2 + 0.45;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.26, y + Math.sin(a) * r * 0.26);
      ctx.lineTo(x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.52);
      ctx.stroke();
    }
    ctx.restore();
    // 轴心
    T.disc(ctx, x, y, r * 0.2, T.red, 4);
  }

  function shadow(ctx, rx, ry) {
    ctx.fillStyle = 'rgba(53,35,26,0.24)';
    ctx.beginPath(); ctx.ellipse(0, -2, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  }

  function box(ctx, x, y, w, h, r, fill, lw) {
    T.box(ctx, x, y, w, h, r, fill, { lw: lw === undefined ? 6 : lw });
  }

  /* ================= 车型 ================= */
  var CARS = {};

  /* ================= 3D 预渲染贴图（前 3/4 主视图，透明底 PNG） =================
   * 世界坐标 = 图像像素 / px × SPRITE_S；锚点 (ax, ay)（图像像素）对齐到车底中心 (car.x, car.y)
   * 数值来自 wash/assets/cars3d/meta.json，与 tools/prerender3d/render.html 的输出一一对应
   */
  // 资源根路径：按 cars.js 自身位置推算（index.html 在 wash/、harness.html 在 wash/_shot/ 都能用）
  var _resBase = '';
  (function () { var sc = document.currentScript; if (sc && sc.src) _resBase = sc.src.replace(/src\/cars\.js(\?.*)?$/, ''); })();
  // 贴图地址：优先用 WASH.EMBED_IMG 里的内嵌 data URI（单文件 / 打包版），否则走 assets/cars3d/*.webp
  // （WebP 带 alpha，同样画质下体积约为 PNG 的 1/4~1/5，手机流量加载快得多）
  function _assetUrl(id, key) {
    var em = WASH.EMBED_IMG && WASH.EMBED_IMG[id + '_' + key];
    return em || (_resBase + 'assets/cars3d/' + id + '_' + key + '.webp');
  }
  // 懒加载登记：启动时只为每张图建空 Image 占位，不下载；等车真正要出场（或切到新章节/测试）时再 KICK 赋 src
  var _lazy = {};
  function _regLazy(id, im, url) {
    im.decoding = 'async';
    (_lazy[id] = _lazy[id] || []).push({ im: im, url: url });
    return im;
  }
  var CAR3D = {
    sedanA:   { img: _resBase + 'assets/cars3d/sedanA_q34.png',   iw: 1347, ih: 707, px: 2.5, ax: 673.3, ay: 602.4 },
    sedanB:   { img: _resBase + 'assets/cars3d/sedanB_q34.png',   iw: 1314, ih: 694, px: 2.5, ax: 656.6, ay: 588.4 },
    sedanC:   { img: _resBase + 'assets/cars3d/sedanC_q34.png',   iw: 1324, ih: 544, px: 2.5, ax: 661.9, ay: 440.1 },
    scooter:  { img: _resBase + 'assets/cars3d/scooter_q34.png',  iw: 966,  ih: 671, px: 2.5, ax: 482.9, ay: 585.7 },
    tricycle: { img: _resBase + 'assets/cars3d/tricycle_q34.png', iw: 1167, ih: 686, px: 2.5, ax: 583.2, ay: 588.6 },
    van:      { img: _resBase + 'assets/cars3d/van_q34.png',      iw: 1408, ih: 756, px: 2.5, ax: 703.8, ay: 646.4 },
    suv:      { img: _resBase + 'assets/cars3d/suv_q34.png',      iw: 1419, ih: 759, px: 2.5, ax: 709.5, ay: 649.3 },
    sport:    { img: _resBase + 'assets/cars3d/sport_q34.png',    iw: 1357, ih: 562, px: 2.5, ax: 678.4, ay: 454.9 },
    bus:      { img: _resBase + 'assets/cars3d/bus_q34.png',      iw: 1621, ih: 838, px: 2.5, ax: 810.4, ay: 717.4 },
    truck:    { img: _resBase + 'assets/cars3d/truck_q34.png',    iw: 1651, ih: 808, px: 2.5, ax: 825.4, ay: 684.9 },
    mixer:    { img: _resBase + 'assets/cars3d/mixer_q34.webp',    iw: 1700, ih: 822, px: 2.5, ax: 849.7, ay: 696.8 },
    rv:       { img: _resBase + 'assets/cars3d/rv_q34.webp',       iw: 1739, ih: 851, px: 2.5, ax: 869.3, ay: 722.8 },
    firetruck:{ img: _resBase + 'assets/cars3d/firetruck_q34.webp',iw: 1720, ih: 914, px: 2.5, ax: 859.9, ay: 785.3 }
  };
  W.CAR3D = CAR3D;
  W.SPRITE_S = 1.06;
  for (var _k in CAR3D) {
    if (!CAR3D.hasOwnProperty(_k)) continue;
    CAR3D[_k].img = _assetUrl(_k, 'q34');
    var _em = WASH.EMBED_META && WASH.EMBED_META[_k + '_q34'];
    if (_em) { CAR3D[_k].iw = _em.w; CAR3D[_k].ih = _em.h; CAR3D[_k].px = _em.px; CAR3D[_k].ax = _em.ax; CAR3D[_k].ay = _em.ay; }
    var _im = _regLazy(_k, new Image(), CAR3D[_k].img);
    CAR3D[_k].image = _im;
  }
  /* 四段洗车机位（front/side/top/back）：固定取景框 1650×1250 px=2.5，与 q34 同义：锚点 = 车底中心（原点）在图像中的像素坐标
     数值直接取自 meta.json 的 front/side/top/back（ax=825 恒为画面横向中心，drawCar 会再除以 px） */
  var STAGE_VIEW_DEF = {
    front: { key: 'front', iw: 1650, ih: 1250, px: 2.5, ax: 825, ay: 809.1 },
    side:  { key: 'side',  iw: 1650, ih: 1250, px: 2.5, ax: 825, ay: 811.5 },
    top:   { key: 'top',   iw: 1650, ih: 1250, px: 2.5, ax: 825, ay: 745.5 },
    back:  { key: 'back',  iw: 1650, ih: 1250, px: 2.5, ax: 825, ay: 809.7 }
  };
  W.STAGE_VIEW_KEYS = ['front', 'side', 'top', 'back'];
  for (var _k2 in CAR3D) {
    if (!CAR3D.hasOwnProperty(_k2)) continue;
    var _views = {};
    for (var _vk in STAGE_VIEW_DEF) {
      if (!STAGE_VIEW_DEF.hasOwnProperty(_vk)) continue;
      var _vf = STAGE_VIEW_DEF[_vk];
      var _vurl = _assetUrl(_k2, _vk);
      var _vi = _regLazy(_k2, new Image(), _vurl);
      var _vm = WASH.EMBED_META && WASH.EMBED_META[_k2 + '_' + _vk] || _vf;
      _views[_vk] = { key: _vk, img: _vurl, image: _vi, iw: _vm.w !== undefined ? _vm.w : _vm.iw, ih: _vm.h !== undefined ? _vm.h : _vm.ih, px: _vm.px, ax: _vm.ax, ay: _vm.ay };
    }
    CAR3D[_k2].views = _views;
  }
  // 开始下载某辆车的全部贴图（q34 + 四段机位）；重复调用无副作用
  WASH.KICK = function (id) {
    var arr = _lazy[id];
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) if (!arr[i].im.src) arr[i].im.src = arr[i].url;
  };
  WASH.KICK_ALL = function () { for (var id in _lazy) if (_lazy.hasOwnProperty(id)) WASH.KICK(id); };
  WASH.IS_READY = function (id) {
    var arr = _lazy[id] || [];
    for (var i = 0; i < arr.length; i++) if (!(arr[i].im.complete && arr[i].im.naturalWidth)) return false;
    return true;
  };

  /* ---------- 三轮车（快递三轮） ---------- */
  CARS.tricycle = {
    w: 300, h: 170,
    mudArea: { x0: -104, x1: 138, y0: -150, y1: -30, rMin: 26, rMax: 38 },
    draw: function (ctx) {
      shadow(ctx, 138, 13);
      // 车架横梁
      box(ctx, -104, -62, 244, 16, 8, '#4f8f96');
      // 后轮（两只，被货箱遮住一半）
      wheel(ctx, 52, -27, 27);
      wheel(ctx, 112, -27, 27);
      // 货箱
      box(ctx, 4, -166, 144, 106, 14, T.orange, 7);
      box(ctx, 18, -152, 116, 78, 10, '#fff3d6', 5);
      ctx.fillStyle = ink; ctx.font = 'bold 36px ' + T.font;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('快递', 76, -113);
      // 箱顶高光
      paint(ctx, function () { rr(ctx, 14, -160, 122, 10, 5); }, 'rgba(255,255,255,0.35)', 0);
      // 座椅 + 靠背
      box(ctx, -56, -108, 66, 18, 9, '#3f7f86', 5);
      box(ctx, -62, -130, 14, 28, 7, '#3f7f86', 5);
      // 前叉 + 车把
      T.line(ctx, -86, -110, -104, -26, 12, ink);
      T.line(ctx, -86, -110, -104, -26, 5, '#71838b');
      T.line(ctx, -86, -114, -60, -134, 12, ink);
      T.line(ctx, -70, -136, -112, -128, 12, ink);
      // 脚踏板
      box(ctx, -98, -50, 46, 12, 6, '#5d8f96', 5);
      // 前轮 + 挡泥板
      wheel(ctx, -104, -26, 26);
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = ink; ctx.lineWidth = 14;
      ctx.beginPath(); ctx.arc(-104, -26, 32, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      ctx.strokeStyle = T.orange; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(-104, -26, 32, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      ctx.restore();
      // 车灯
      ctx.fillStyle = 'rgba(255,224,102,0.30)';
      ctx.beginPath(); ctx.arc(-112, -100, 26, 0, Math.PI * 2); ctx.fill();
      T.disc(ctx, -112, -100, 10, '#ffe066', 5);
      ctx.textBaseline = 'alphabetic';
    }
  };

  /* ---------- 电瓶车 ---------- */
  CARS.scooter = {
    w: 250, h: 150,
    mudArea: { x0: -92, x1: 86, y0: -140, y1: -24, rMin: 25, rMax: 35 },
    draw: function (ctx) {
      shadow(ctx, 104, 10);
      // 尾箱
      box(ctx, 44, -156, 66, 56, 12, T.orange, 6);
      box(ctx, 56, -140, 42, 22, 6, '#fff3d6', 4);
      T.disc(ctx, 77, -129, 5, ink, 0);
      // 座垫
      box(ctx, -30, -116, 82, 18, 9, '#4a3a30', 5);
      // 后车身
      box(ctx, -22, -106, 88, 52, 18, '#35a89a', 6);
      T.line(ctx, -8, -86, 52, -86, 5, '#fff3d6', 1.5);
      // 踏板
      box(ctx, -48, -62, 106, 16, 8, '#2b7f76', 5);
      // 前挡板：先画粗墨线，再盖颜色
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = ink; ctx.lineWidth = 30;
      ctx.beginPath(); ctx.moveTo(-90, -114); ctx.quadraticCurveTo(-72, -84, -50, -58); ctx.stroke();
      ctx.strokeStyle = '#35a89a'; ctx.lineWidth = 18;
      ctx.beginPath(); ctx.moveTo(-90, -114); ctx.quadraticCurveTo(-72, -84, -50, -58); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.42)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-97, -112); ctx.quadraticCurveTo(-82, -88, -66, -68); ctx.stroke();
      ctx.restore();
      // 后轮
      wheel(ctx, 84, -22, 22);
      // 前轮 + 挡泥板
      wheel(ctx, -80, -22, 22);
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = ink; ctx.lineWidth = 13;
      ctx.beginPath(); ctx.arc(-80, -22, 28, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.strokeStyle = T.orange; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(-80, -22, 28, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.restore();
      // 车把
      T.line(ctx, -90, -116, -104, -136, 11, ink);
      T.line(ctx, -108, -137, -74, -141, 11, ink);
      // 车灯
      ctx.fillStyle = 'rgba(255,224,102,0.30)';
      ctx.beginPath(); ctx.arc(-98, -104, 24, 0, Math.PI * 2); ctx.fill();
      T.disc(ctx, -98, -104, 9, '#ffe066', 5);
      ctx.textBaseline = 'alphabetic';
    }
  };

  /* ---------- 小轿车 ---------- */
  CARS.sedan = {
    w: 430, h: 160,
    mudArea: { x0: -178, x1: 178, y0: -142, y1: -40, rMin: 29, rMax: 41 },
    draw: function (ctx) {
      shadow(ctx, 196, 15);

      // 车身
      var bodyPath = function () {
        ctx.beginPath();
        ctx.moveTo(-196, -30);
        ctx.lineTo(-203, -52);
        ctx.quadraticCurveTo(-205, -78, -176, -86);
        ctx.quadraticCurveTo(-146, -93, -108, -95);
        ctx.quadraticCurveTo(-98, -96, -86, -106);
        ctx.quadraticCurveTo(-72, -124, -56, -139);
        ctx.quadraticCurveTo(-49, -147, -36, -147);
        ctx.lineTo(44, -147);
        ctx.quadraticCurveTo(58, -147, 66, -138);
        ctx.quadraticCurveTo(86, -116, 104, -98);
        ctx.quadraticCurveTo(114, -90, 128, -88);
        ctx.quadraticCurveTo(170, -83, 190, -75);
        ctx.quadraticCurveTo(206, -68, 203, -48);
        ctx.lineTo(197, -30);
        ctx.quadraticCurveTo(196, -24, 188, -24);
        ctx.lineTo(-188, -24);
        ctx.quadraticCurveTo(-195, -24, -196, -30);
        ctx.closePath();
      };
      bodyPath();
      var grad = ctx.createLinearGradient(0, -150, 0, -22);
      grad.addColorStop(0, '#f0703f'); grad.addColorStop(1, '#d2472b');
      ctx.fillStyle = grad; ctx.fill();
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = 7; ctx.strokeStyle = ink; ctx.stroke(); ctx.restore();

      // 腰线高光
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,243,214,0.75)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-168, -78); ctx.quadraticCurveTo(-112, -88, -62, -132); ctx.stroke();
      ctx.restore();

      // 车门分缝 + 把手
      T.line(ctx, -4, -97, -4, -28, 4.5, ink, 1.5);
      box(ctx, 2, -86, 26, 9, 4.5, '#fff3d6', 3.5);

      // 车窗
      var winPath = function () {
        ctx.beginPath();
        ctx.moveTo(-56, -136);
        ctx.quadraticCurveTo(-51, -140, -42, -140);
        ctx.lineTo(34, -140);
        ctx.quadraticCurveTo(46, -140, 52, -131);
        ctx.lineTo(80, -104);
        ctx.quadraticCurveTo(84, -99, 77, -99);
        ctx.lineTo(-48, -99);
        ctx.quadraticCurveTo(-55, -99, -59, -105);
        ctx.closePath();
      };
      winPath(); ctx.fillStyle = '#d9eff3'; ctx.fill();
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = ink; ctx.stroke(); ctx.restore();
      // 玻璃反光
      ctx.save(); winPath(); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.beginPath(); ctx.moveTo(-34, -140); ctx.lineTo(-12, -140); ctx.lineTo(-34, -99); ctx.lineTo(-56, -99); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(6, -140); ctx.lineTo(16, -140); ctx.lineTo(-6, -99); ctx.lineTo(-16, -99); ctx.closePath(); ctx.fill();
      ctx.restore();
      // B 柱
      T.line(ctx, 16, -139, 16, -100, 5, ink, 0.5);

      // 轮拱
      T.disc(ctx, -122, -30, 40, '#3b2e26', 5);
      T.disc(ctx, 126, -30, 40, '#3b2e26', 5);
      wheel(ctx, -122, -30, 30);
      wheel(ctx, 126, -30, 30);

      // 保险杠
      box(ctx, -208, -52, 26, 18, 8, '#f4e6cc', 5);
      box(ctx, 184, -52, 26, 18, 8, '#f4e6cc', 5);
      // 车灯
      paint(ctx, function () { ctx.beginPath(); ctx.ellipse(-191, -70, 13, 9, 0, 0, Math.PI * 2); }, '#ffe066', 5);
      box(ctx, 186, -82, 14, 18, 5, '#ff5a5a', 5);
      // 车顶高光
      T.line(ctx, -36, -144, 40, -144, 4, 'rgba(255,243,214,0.75)', 0.5);
      ctx.textBaseline = 'alphabetic';
    }
  };

  /* ---------- 3D 预渲染车型（主视图用 CAR3D 贴图；w/h 仅用于泥渍画布尺寸，draw 为图片未加载时的兜底） ---------- */
  CARS.sedanA = { w: 580, h: 310, sprite: CAR3D.sedanA, draw: CARS.sedan.draw };
  CARS.sedanB = { w: 560, h: 330, sprite: CAR3D.sedanB, draw: CARS.sedan.draw };
  CARS.sedanC = { w: 560, h: 290, sprite: CAR3D.sedanC, draw: CARS.sedan.draw };
  CARS.scooter.sprite = CAR3D.scooter;  CARS.scooter.h = 290;  CARS.scooter.w = 400;
  CARS.tricycle.sprite = CAR3D.tricycle; CARS.tricycle.h = 310; CARS.tricycle.w = 470;
  CARS.van   = { w: 620, h: 350, sprite: CAR3D.van,   draw: CARS.sedan.draw };
  CARS.suv   = { w: 620, h: 350, sprite: CAR3D.suv,   draw: CARS.sedan.draw };
  CARS.sport = { w: 600, h: 280, sprite: CAR3D.sport, draw: CARS.sedan.draw };
  CARS.bus   = { w: 680, h: 360, sprite: CAR3D.bus,   draw: CARS.sedan.draw };
  CARS.truck = { w: 680, h: 350, sprite: CAR3D.truck, draw: CARS.sedan.draw };
  CARS.mixer = { w: 700, h: 350, sprite: CAR3D.mixer, draw: CARS.sedan.draw };
  CARS.rv       = { w: 700, h: 350, sprite: CAR3D.rv,        draw: CARS.sedan.draw };
  CARS.firetruck= { w: 700, h: 360, sprite: CAR3D.firetruck, draw: CARS.sedan.draw };

  /* ================= 分部位（固定顺序：前 → 侧 → 上 → 后） =================
   * fx / fy：镜头聚焦点（车身局部坐标）；zoom：特写倍数；count：该部位泥块数；area：泥块生成区域
   * 坐标与 3D 模型局部坐标一致（原点=车底中心，-y 向上，-x 车头朝左），范围按预渲染 q34 贴图重标
   */
  W.STAGES = {
    tricycle: [
      { id: 'front', name: '车头',     fx: -86, fy: -100, zoom: 1.70, count: 1, area: { x0: -112, x1: -58, y0: -138, y1: -60, rMin: 20, rMax: 26 } },
      { id: 'side',  name: '车身侧面', fx: -8,  fy: -68,  zoom: 1.65, count: 1, area: { x0: -48,  x1: 24,  y0: -94,  y1: -40, rMin: 20, rMax: 26 } },
      { id: 'top',   name: '货箱顶',   fx: 68,  fy: -150, zoom: 1.60, count: 1, area: { x0: 4,    x1: 134, y0: -164, y1: -136, rMin: 18, rMax: 22 } },
      { id: 'back',  name: '车尾',     fx: 112, fy: -76,  zoom: 1.70, count: 1, area: { x0: 84,   x1: 140, y0: -116, y1: -44, rMin: 20, rMax: 24 } }
    ],
    scooter: [
      { id: 'front', name: '车头',     fx: -74, fy: -100, zoom: 1.75, count: 1, area: { x0: -98, x1: -50, y0: -138, y1: -60, rMin: 19, rMax: 24 } },
      { id: 'side',  name: '车身侧面', fx: 38,  fy: -66,  zoom: 1.70, count: 1, area: { x0: 2,   x1: 76,  y0: -92,  y1: -42, rMin: 19, rMax: 24 } },
      { id: 'top',   name: '尾箱顶',   fx: 80,  fy: -140, zoom: 1.60, count: 1, area: { x0: 54,  x1: 106, y0: -155, y1: -126, rMin: 17, rMax: 21 } },
      { id: 'back',  name: '车尾',     fx: 88,  fy: -72,  zoom: 1.70, count: 2, area: { x0: 56,  x1: 106, y0: -116, y1: -42, rMin: 19, rMax: 23 } }
    ],
    sedanA: [
      { id: 'front', name: '前盖板',   fx: -120, fy: -78, zoom: 1.65, count: 2, area: { x0: -168, x1: -72, y0: -102, y1: -54, rMin: 24, rMax: 30 } },
      { id: 'side',  name: '侧面',     fx: 0,    fy: -72, zoom: 1.55, count: 2, area: { x0: -46,  x1: 46,  y0: -104, y1: -42, rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 32,   fy: -154, zoom: 1.55, count: 1, area: { x0: -12,  x1: 78,  y0: -164, y1: -140, rMin: 20, rMax: 24 } },
      { id: 'back',  name: '车尾',     fx: 134,  fy: -68, zoom: 1.65, count: 1, area: { x0: 92,   x1: 172, y0: -96,  y1: -42, rMin: 24, rMax: 30 } }
    ],
    sedanB: [
      { id: 'front', name: '前盖板',   fx: -128, fy: -72, zoom: 1.65, count: 2, area: { x0: -166, x1: -92, y0: -96,  y1: -48, rMin: 24, rMax: 30 } },
      { id: 'side',  name: '侧面',     fx: 0,    fy: -74, zoom: 1.55, count: 2, area: { x0: -56,  x1: 56,  y0: -106, y1: -42, rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 16,   fy: -160, zoom: 1.55, count: 1, area: { x0: -44,  x1: 70,  y0: -186, y1: -142, rMin: 20, rMax: 24 } },
      { id: 'back',  name: '车尾',     fx: 128,  fy: -70, zoom: 1.65, count: 1, area: { x0: 92,   x1: 166, y0: -100, y1: -44, rMin: 24, rMax: 30 } }
    ],
    sedanC: [
      { id: 'front', name: '前盖板',   fx: -124, fy: -74, zoom: 1.65, count: 2, area: { x0: -166, x1: -84, y0: -94,  y1: -50, rMin: 22, rMax: 28 } },
      { id: 'side',  name: '侧面',     fx: 4,    fy: -70, zoom: 1.55, count: 2, area: { x0: -46,  x1: 46,  y0: -102, y1: -40, rMin: 22, rMax: 28 } },
      { id: 'top',   name: '车顶',     fx: 34,   fy: -128, zoom: 1.55, count: 1, area: { x0: 4,    x1: 64,  y0: -136, y1: -116, rMin: 17, rMax: 21 } },
      { id: 'back',  name: '车尾',     fx: 138,  fy: -70, zoom: 1.65, count: 1, area: { x0: 98,   x1: 176, y0: -100, y1: -44, rMin: 22, rMax: 28 } }
    ],
    /* ---- 第 2 章车型（第 1 章升级：难度更高，泥块更多更大） ---- */
    van: [
      { id: 'front', name: '前盖板',   fx: -124, fy: -80, zoom: 1.65, count: 2, area: { x0: -168, x1: -72, y0: -104, y1: -56, rMin: 24, rMax: 30 } },
      { id: 'side',  name: '侧面',     fx: 0,    fy: -86, zoom: 1.55, count: 3, area: { x0: -50,  x1: 50,  y0: -128, y1: -44, rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 24,   fy: -176, zoom: 1.55, count: 2, area: { x0: -40,  x1: 88,  y0: -196, y1: -166, rMin: 18, rMax: 22 } },
      { id: 'back',  name: '车尾',     fx: 138,  fy: -70, zoom: 1.65, count: 2, area: { x0: 92,   x1: 170, y0: -102, y1: -44, rMin: 24, rMax: 30 } }
    ],
    suv: [
      { id: 'front', name: '前盖板',   fx: -128, fy: -76, zoom: 1.65, count: 2, area: { x0: -168, x1: -80, y0: -100, y1: -52, rMin: 24, rMax: 30 } },
      { id: 'side',  name: '侧面',     fx: 0,    fy: -88, zoom: 1.55, count: 3, area: { x0: -52,  x1: 52,  y0: -134, y1: -50, rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 34,   fy: -184, zoom: 1.55, count: 2, area: { x0: -16,  x1: 92,  y0: -204, y1: -170, rMin: 18, rMax: 22 } },
      { id: 'back',  name: '车尾',     fx: 140,  fy: -76, zoom: 1.65, count: 2, area: { x0: 96,   x1: 176, y0: -108, y1: -46, rMin: 24, rMax: 30 } }
    ],
    sport: [
      { id: 'front', name: '前盖板',   fx: -126, fy: -70, zoom: 1.65, count: 2, area: { x0: -168, x1: -84, y0: -90,  y1: -46, rMin: 22, rMax: 28 } },
      { id: 'side',  name: '侧面',     fx: 0,    fy: -68, zoom: 1.55, count: 2, area: { x0: -46,  x1: 46,  y0: -96,  y1: -38, rMin: 22, rMax: 28 } },
      { id: 'top',   name: '车顶',     fx: 28,   fy: -128, zoom: 1.55, count: 1, area: { x0: -2,   x1: 62,  y0: -140, y1: -116, rMin: 17, rMax: 21 } },
      { id: 'back',  name: '车尾',     fx: 142,  fy: -72, zoom: 1.65, count: 2, area: { x0: 100,  x1: 178, y0: -98,  y1: -44, rMin: 22, rMax: 28 } }
    ],
    /* ---- 第 3 章车型（大车：块数多、泥块大，单车收入高） ---- */
    bus: [
      { id: 'front', name: '前盖板',   fx: -286, fy: -66, zoom: 1.65, count: 2, area: { x0: -316, x1: -216, y0: -96,  y1: -38,  rMin: 24, rMax: 30 } },
      { id: 'side',  name: '侧面',     fx: -20,  fy: -52, zoom: 1.55, count: 3, area: { x0: -180, x1: 160,  y0: -114, y1: -22,  rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 40,   fy: -148, zoom: 1.55, count: 3, area: { x0: -60,  x1: 170,  y0: -170, y1: -128, rMin: 20, rMax: 25 } },
      { id: 'back',  name: '车尾',     fx: 286,  fy: -66, zoom: 1.65, count: 2, area: { x0: 236,  x1: 320,  y0: -100, y1: -34,  rMin: 24, rMax: 30 } }
    ],
    truck: [
      { id: 'front', name: '前盖板',   fx: -290, fy: -58, zoom: 1.65, count: 2, area: { x0: -320, x1: -232, y0: -92,  y1: -26,  rMin: 24, rMax: 30 } },
      { id: 'side',  name: '侧面',     fx: 50,   fy: -64, zoom: 1.55, count: 3, area: { x0: -140, x1: 236,  y0: -118, y1: -22,  rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 96,   fy: -134, zoom: 1.55, count: 2, area: { x0: 12,   x1: 228,  y0: -156, y1: -118, rMin: 20, rMax: 25 } },
      { id: 'back',  name: '车尾',     fx: 290,  fy: -72, zoom: 1.65, count: 3, area: { x0: 244,  x1: 326,  y0: -112, y1: -30,  rMin: 24, rMax: 30 } }
    ],
    mixer: [
      { id: 'front', name: '前盖板',   fx: -292, fy: -62, zoom: 1.65, count: 2, area: { x0: -324, x1: -234, y0: -98,  y1: -30,  rMin: 24, rMax: 30 } },
      { id: 'side',  name: '侧面',     fx: 30,   fy: -88, zoom: 1.55, count: 4, area: { x0: -70,  x1: 196,  y0: -140, y1: -36,  rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 70,   fy: -148, zoom: 1.55, count: 3, area: { x0: -40,  x1: 180,  y0: -166, y1: -126, rMin: 20, rMax: 25 } },
      { id: 'back',  name: '车尾',     fx: 298,  fy: -84, zoom: 1.65, count: 3, area: { x0: 244,  x1: 332,  y0: -124, y1: -40,  rMin: 24, rMax: 30 } }
    ],
    /* ---- 第 4 章车型（贵客：12 块大泥，单车 2000 / 4000） ---- */
    rv: [
      { id: 'front', name: '前盖板',   fx: -282, fy: -64, zoom: 1.65, count: 3, area: { x0: -318, x1: -212, y0: -102, y1: -30, rMin: 22, rMax: 28 } },
      { id: 'side',  name: '侧面',     fx: 0,    fy: -72, zoom: 1.55, count: 3, area: { x0: -200, x1: 200,  y0: -124, y1: -18, rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 20,   fy: -152, zoom: 1.55, count: 3, area: { x0: -130, x1: 170,  y0: -172, y1: -132, rMin: 20, rMax: 25 } },
      { id: 'back',  name: '车尾',     fx: 286,  fy: -70, zoom: 1.65, count: 3, area: { x0: 238,  x1: 330,  y0: -112, y1: -32, rMin: 24, rMax: 30 } }
    ],
    firetruck: [
      { id: 'front', name: '前盖板',   fx: -288, fy: -64, zoom: 1.65, count: 3, area: { x0: -322, x1: -222, y0: -108, y1: -30, rMin: 24, rMax: 30 } },
      { id: 'side',  name: '侧面',     fx: 20,   fy: -76, zoom: 1.55, count: 4, area: { x0: -190, x1: 230,  y0: -130, y1: -20, rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 40,   fy: -154, zoom: 1.55, count: 2, area: { x0: -100, x1: 190,  y0: -176, y1: -136, rMin: 20, rMax: 25 } },
      { id: 'back',  name: '车尾',     fx: 292,  fy: -74, zoom: 1.65, count: 3, area: { x0: 240,  x1: 334,  y0: -118, y1: -36, rMin: 24, rMax: 30 } }
    ]
  };

  /* ================= 泥渍 ================= */

  // 在指定区域内撒 count 个泥块（尽量互不重叠）；goldChance = 该部位出现「金泥块」的概率（擦掉 ×4 收益）
  W.makeBlocks = function (area, count, goldChance) {
    var blocks = [];
    var guard = 0;
    while (blocks.length < count && guard < 900) {
      guard++;
      var x = area.x0 + Math.random() * (area.x1 - area.x0);
      var y = area.y0 + Math.random() * (area.y1 - area.y0);
      var r = area.rMin + Math.random() * (area.rMax - area.rMin);
      var ok = true;
      for (var i = 0; i < blocks.length; i++) {
        var b = blocks[i];
        if (Math.hypot(b.x - x, b.y - y) < (b.r + r) * 0.82) { ok = false; break; }
      }
      if (ok || guard > 600) blocks.push({ x: x, y: y, r: r, hp: 1, max: 1, paid: false });
    }
    if (goldChance && blocks.length && Math.random() < goldChance) {
      blocks[Math.floor(Math.random() * blocks.length)].gold = true;
    }
    return blocks;
  };

  // 清空整层泥渍（部位洗净收尾用）
  W.clearMud = function (mud) {
    var m = mud.ctx || (mud.ctx = mud.canvas.getContext('2d'));
    m.clearRect(0, 0, mud.canvas.width, mud.canvas.height);
  };

  // 把泥块画到一张离屏 canvas 上（墨线轮廓 + 泥色 + 高光），返回 {canvas, ox, oy}
  W.makeMudLayer = function (veh, blocks) {
    var car = CARS[veh.id];
    var cw = car.w + 120, ch = car.h + 90;
    var ox = car.w / 2 + 60, oy = car.h + 40;
    var c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    var m = c.getContext('2d');
    var mudPal = ['#8c6239', '#a3744a', '#6f4a28', '#b98a5a', '#5f3f22'];
    var goldPal = ['#ffd54a', '#ffbf2e', '#ffe98a', '#f5a623', '#e08a1a'];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var pal = b.gold ? goldPal : mudPal;
      var cx = b.x + ox, cy = b.y + oy;
      // 预生成泥团们的位置
      var pts = [];
      for (var k = 0; k < 9; k++) {
        var ang = k / 9 * Math.PI * 2 + i * 0.7;
        var d = b.r * (0.26 + 0.34 * rand(i * 13 + k));
        pts.push({
          x: cx + Math.cos(ang) * d * 1.05,
          y: cy + Math.sin(ang) * d * 0.85,
          r: b.r * (0.34 + 0.26 * rand(i * 7 + k * 3 + 1)),
          c: pal[(k + i) % pal.length]
        });
      }
      // 1) 墨色轮廓（放大 5px）
      m.fillStyle = ink;
      for (var a = 0; a < pts.length; a++) {
        m.beginPath(); m.arc(pts[a].x, pts[a].y, pts[a].r + 5, 0, Math.PI * 2); m.fill();
      }
      m.beginPath(); m.arc(cx, cy, b.r * 0.5 + 5, 0, Math.PI * 2); m.fill();
      // 2) 泥色填充
      for (var q = 0; q < pts.length; q++) {
        m.fillStyle = pts[q].c;
        m.beginPath(); m.arc(pts[q].x, pts[q].y, pts[q].r, 0, Math.PI * 2); m.fill();
      }
      m.fillStyle = pal[1];
      m.beginPath(); m.arc(cx - b.r * 0.05, cy - b.r * 0.05, b.r * 0.5, 0, Math.PI * 2); m.fill();
      // 3) 高光
      m.fillStyle = b.gold ? 'rgba(255,255,230,0.85)' : 'rgba(255,238,205,0.55)';
      m.beginPath(); m.ellipse(cx - b.r * 0.3, cy - b.r * 0.32, b.r * 0.26, b.r * 0.15, -0.5, 0, Math.PI * 2); m.fill();
      // 3.5) 金泥块：加一圈闪光小星点
      if (b.gold) {
        m.fillStyle = '#fffbe0';
        for (var s2 = 0; s2 < 5; s2++) {
          var a3 = s2 / 5 * Math.PI * 2 + 0.4, d3 = b.r * 0.85;
          var sx = cx + Math.cos(a3) * d3, sy = cy + Math.sin(a3) * d3 * 0.85;
          m.beginPath();
          m.moveTo(sx, sy - 4.5); m.lineTo(sx + 1.4, sy - 1.4); m.lineTo(sx + 4.5, sy); m.lineTo(sx + 1.4, sy + 1.4);
          m.lineTo(sx, sy + 4.5); m.lineTo(sx - 1.4, sy + 1.4); m.lineTo(sx - 4.5, sy); m.lineTo(sx - 1.4, sy - 1.4);
          m.closePath(); m.fill();
        }
      }
      // 4) 溅出来的小泥点（墨边 + 泥色）
      for (var s = 0; s < 6; s++) {
        var a2 = rand(i * 17 + s * 5) * Math.PI * 2;
        var d2 = b.r * (0.85 + rand(i * 5 + s) * 0.4);
        m.fillStyle = ink;
        m.beginPath(); m.arc(cx + Math.cos(a2) * d2, cy + Math.sin(a2) * d2 * 0.85, 3.6, 0, Math.PI * 2); m.fill();
        m.fillStyle = pal[(s + i) % pal.length];
        m.beginPath(); m.arc(cx + Math.cos(a2) * d2, cy + Math.sin(a2) * d2 * 0.85, 2, 0, Math.PI * 2); m.fill();
      }
    }
    return { canvas: c, ox: ox, oy: oy };
  };

  // 以车身局部坐标 (lx, ly) 为中心擦掉一块泥
  W.eraseMud = function (mud, lx, ly, radius, strength) {
    var m = mud.ctx || (mud.ctx = mud.canvas.getContext('2d'));
    var x = lx + mud.ox, y = ly + mud.oy;
    var a = strength === undefined ? 1 : strength;
    m.save();
    m.globalCompositeOperation = 'destination-out';
    var g = m.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, 'rgba(0,0,0,' + a + ')');
    g.addColorStop(0.62, 'rgba(0,0,0,' + (a * 0.92) + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = g;
    m.beginPath(); m.arc(x, y, radius, 0, Math.PI * 2); m.fill();
    m.restore();
  };

  W.CARS = CARS;
})(window.WASH);