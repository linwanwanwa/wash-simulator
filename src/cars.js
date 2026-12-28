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
  W.RES_BASE = _resBase;   // 给 main.js 的工具图标等其它资源拼地址用
  var ASSET_VER = 'm13';   // 贴图缓存版本（贴图有改动才递增；脚本 / 页面改动只改 index.html 的 VER 与 sw.js 的 APP_VER）
  // 贴图地址：优先用 WASH.EMBED_IMG 里的内嵌 data URI（单文件 / 打包版），否则走 assets/cars3d/*.webp
  // （WebP 带 alpha，同样画质下体积约为 PNG 的 1/4~1/5，手机流量加载快得多）
  function _assetUrl(id, key) {
    var em = WASH.EMBED_IMG && WASH.EMBED_IMG[id + '_' + key];
    // 全局贴图版本号：每次发版递增，强制浏览器拿新贴图（避免旧缓存里的旧模型）
    var ver = '?v=' + ASSET_VER;
    return em || (_resBase + 'assets/cars3d/' + id + '_' + key + '.webp' + ver);
  }
  // 多源兜底：贴图加载失败时按 WASH_ASSET_BASES 的顺序换下一个源重试（index.html 注入；小程序端没有这个列表，不启用）
  function _altAssetUrl(url) {
    var bs = (typeof window !== 'undefined' && window.WASH_ASSET_BASES) || null;
    if (!bs || !bs.length) return '';
    for (var i = 0; i < bs.length; i++) {
      if (url.indexOf(bs[i]) === 0) return bs[(i + 1) % bs.length] + url.slice(bs[i].length);
    }
    return '';
  }
  W.altAssetUrl = _altAssetUrl;
  // 懒加载登记：启动时只为每张图建空 Image 占位，不下载；等车真正要出场（或切到新章节/测试）时再 KICK 赋 src
  var _lazy = {};
  function _regLazy(id, im, url) {
    im.decoding = 'async';
    // CDN 多源加载的贴图是跨域的：必须带 CORS 取图，否则画到离屏 canvas 后 getImageData（污渍像素统计）会被判 tainted
    if (/^https?:/i.test(url)) im.crossOrigin = 'anonymous';
    if (typeof window !== 'undefined' && window.WASH_ASSET_BASES) {
      var bs = window.WASH_ASSET_BASES, tries = 0, cur = url, timer = 0, round = 0;
      im.onload = function () { clearTimeout(timer); tries = 0; round = 0; };
      im.onerror = function () {
        clearTimeout(timer);
        tries++;
        if (tries < bs.length) {
          var alt = _altAssetUrl(cur);
          if (alt) { cur = alt; im.src = alt; }
          return;
        }
        // 所有源都失败：隔一会儿从主源再来一轮（手机弱网 / 切网 / 缓存抖动后能自动补出 3D 贴图，不会永久停在手绘回退）
        round++;
        var wait = Math.min(15000, 3000 * round);
        (function retry() {
          timer = setTimeout(function () {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') { retry(); return; }
            tries = 0; cur = url;
            im.removeAttribute('src');
            im.src = url;
          }, wait);
        })();
      };
    }
    (_lazy[id] = _lazy[id] || []).push({ im: im, url: url });
    return im;
  }
  var CAR3D = {
    sedanA:   { img: _resBase + 'assets/cars3d/sedanA_q34.png',   iw: 872, ih: 473, px: 1.9891, ax: 427.0, ay: 359.0 },
    sedanB:   { img: _resBase + 'assets/cars3d/sedanB_q34.png',   iw: 1064, ih: 693, px: 2.0136, ax: 521.0, ay: 555.0 },
    sedanC:   { img: _resBase + 'assets/cars3d/sedanC_q34.png',   iw: 1112, ih: 458, px: 2.0007, ax: 548.0, ay: 314.0 },
    scooter:  { img: _resBase + 'assets/cars3d/scooter_q34.png',  iw: 474, ih: 365, px: 1.8441, ax: 242.0, ay: 304.0 },
    tricycle: { img: _resBase + 'assets/cars3d/tricycle_q34.png', iw: 628, ih: 462, px: 1.895, ax: 305.0, ay: 378.0 },
    van:      { img: _resBase + 'assets/cars3d/van_q34.png',      iw: 1408, ih: 756, px: 2.5097, ax: 703.8, ay: 646.4 },
    suv:      { img: _resBase + 'assets/cars3d/suv_q34.png',      iw: 1419, ih: 759, px: 2.4169, ax: 709.5, ay: 649.3 },
    sport:    { img: _resBase + 'assets/cars3d/sport_q34.png',    iw: 1357, ih: 562, px: 2.3113, ax: 678.4, ay: 454.9 },
    bus:      { img: _resBase + 'assets/cars3d/bus_q34.png',      iw: 1621, ih: 838, px: 1.4447, ax: 810.4, ay: 717.4 },
    truck:    { img: _resBase + 'assets/cars3d/truck_q34.png',    iw: 1651, ih: 808, px: 1.7575, ax: 825.4, ay: 684.9 },
    mixer:    { img: _resBase + 'assets/cars3d/mixer_q34.webp',    iw: 1700, ih: 822, px: 1.6287, ax: 849.7, ay: 696.8 },
    rv:       { img: _resBase + 'assets/cars3d/rv_q34.webp',       iw: 1739, ih: 851, px: 2.0505, ax: 869.3, ay: 722.8 },
    firetruck:{ img: _resBase + 'assets/cars3d/firetruck_q34.webp',iw: 1720, ih: 914, px: 1.6077, ax: 859.9, ay: 785.3 },
    plane:    { img: _resBase + 'assets/cars3d/plane_q34.webp',    iw: 1796, ih: 971, px: 1.449, ax: 896.5, ay: 812.6 },
    yacht:    { img: _resBase + 'assets/cars3d/yacht_q34.webp',    iw: 1623, ih: 1030, px: 1.5549, ax: 783.7, ay: 909.2 },
    /* ---- 第 6 章：常规车「火箭」+ 终局 BOSS「巨无霸」（3D 预渲染，Blender 蒸汽朋克移动城堡） ---- */
    rocket:   { img: _resBase + 'assets/cars3d/rocket_q34.webp',  iw: 1085, ih: 867,  px: 1.9339, ax: 532.0, ay: 725.0 },
    boss:     { img: _resBase + 'assets/cars3d/boss_q34.webp',    iw: 939,  ih: 970,  px: 1.6357, ax: 465.0, ay: 849.0 }
  };
  W.CAR3D = CAR3D;
  W.SPRITE_S = 1.06;
  // 真实比例（M13r7）：1m=138.3 世界px 标定；STAGE_SCALE = 真实车长/旧贴图视觉车长，四段特写车身与污渍同乘该系数
  W.STAGE_SCALE = { sedanA: 0.8605, sedanB: 1.0002, sedanC: 1.091, scooter: 0.8256, tricycle: 0.8364, van: 0.9961, suv: 1.0344, sport: 1.0817, bus: 1.7305, truck: 1.4225, mixer: 1.535, rv: 1.2192, firetruck: 1.555, plane: 1.7253, yacht: 1.6078, rocket: 0.9669, boss: 1.1188 };
  for (var _k in CAR3D) {
    if (!CAR3D.hasOwnProperty(_k)) continue;
    CAR3D[_k].img = _assetUrl(_k, 'q34');
    var _em = WASH.EMBED_META && WASH.EMBED_META[_k + '_q34'];
    if (_em) { CAR3D[_k].iw = _em.w; CAR3D[_k].ih = _em.h; CAR3D[_k].px = _em.px; CAR3D[_k].ax = _em.ax; CAR3D[_k].ay = _em.ay; }
    var _im = _regLazy(_k, new Image(), CAR3D[_k].img);
    CAR3D[_k].image = _im;
  }
  /* 四段洗车机位（front/side/top/back）：固定取景框 **3300×2500 px=5（2× 高清重渲染）**，与 q34 同义：锚点 = 车底中心（原点）在图像中的像素坐标
     数值直接取自 meta.json 的 front/side/top/back 两倍版（ax=1650 恒为画面横向中心，drawCar 会再除以 px）
     污渍贴图仍是半分辨率（825×625），不受影响，见下方 dirt 元数据 */
  var STAGE_VIEW_DEF = {
    front: { key: 'front', iw: 3300, ih: 2500, px: 5, ax: 1650, ay: 1618.1 },
    side:  { key: 'side',  iw: 3300, ih: 2500, px: 5, ax: 1650, ay: 1622.9 },
    top:   { key: 'top',   iw: 3300, ih: 2500, px: 5, ax: 1650, ay: 1491.0 },
    back:  { key: 'back',  iw: 3300, ih: 2500, px: 5, ax: 1650, ay: 1619.3 }
  };
  W.STAGE_VIEW_DEF = STAGE_VIEW_DEF;   // 固定取景框（完整 3300×2500 坐标系），污渍层绘制时按它定位
  // 每车四段机位裁剪掉透明留白后的实际贴图元数据（2× 预渲染 → 裁到车身 bbox → WebP）
  var STAGE_VIEW_META = {"sedanA":{"front":{"w":1650,"h":1286,"ax":825.0,"ay":1136.1},"side":{"w":2100,"h":1098,"ax":1050.0,"ay":922.9},"top":{"w":1900,"h":1413,"ax":950.0,"ay":1187.0},"back":{"w":1850,"h":1074,"ax":925.0,"ay":912.3}},"sedanB":{"front":{"w":1843,"h":1139,"ax":889,"ay":1007.1},"side":{"w":2014,"h":1065,"ax":896,"ay":1000.9},"top":{"w":2009,"h":1239,"ax":922,"ay":855.0},"back":{"w":1891,"h":1134,"ax":988,"ay":996.3}},"sedanC":{"front":{"w":1952,"h":923,"ax":979,"ay":772.1},"side":{"w":2098,"h":809,"ax":955,"ay":739.9},"top":{"w":2120,"h":1238,"ax":1009,"ay":801.0},"back":{"w":2000,"h":873,"ax":1007,"ay":733.3}},"scooter":{"front":{"w":1226,"h":1075,"ax":525,"ay":996.1},"side":{"w":1406,"h":1099,"ax":580,"ay":1049.9},"top":{"w":1377,"h":944,"ax":575,"ay":720.0},"back":{"w":1265,"h":1188,"ax":729,"ay":1084.3}},"tricycle":{"front":{"w":1440,"h":1057,"ax":589,"ay":967.1},"side":{"w":1656,"h":1091,"ax":660,"ay":1029.9},"top":{"w":1619,"h":1138,"ax":650,"ay":848.0},"back":{"w":1484,"h":1195,"ax":880,"ay":1071.3}},"van":{"front":{"w":1967,"h":1278,"ax":931,"ay":1138.1},"side":{"w":2117,"h":1182,"ax":901,"ay":1113.9},"top":{"w":2139,"h":1379,"ax":957,"ay":961.0},"back":{"w":2018,"h":1250,"ax":1073,"ay":1102.3}},"suv":{"front":{"w":2032,"h":1309,"ax":987,"ay":1168.1},"side":{"w":2204,"h":1199,"ax":976,"ay":1130.9},"top":{"w":2221,"h":1382,"ax":1027,"ay":948.0},"back":{"w":2088,"h":1271,"ax":1083,"ay":1122.3}},"sport":{"front":{"w":1975,"h":995,"ax":979,"ay":844.1},"side":{"w":2122,"h":830,"ax":955,"ay":760.9},"top":{"w":2144,"h":1327,"ax":1009,"ay":890.0},"back":{"w":2025,"h":876,"ax":1032,"ay":733.3}},"bus":{"front":{"w":2346,"h":1416,"ax":1145,"ay":1259.1},"side":{"w":2494,"h":1317,"ax":1086,"ay":1240.9},"top":{"w":2517,"h":1648,"ax":1146,"ay":1174.0},"back":{"w":2393,"h":1386,"ax":1244,"ay":1217.3}},"truck":{"front":{"w":2326,"h":1407,"ax":1099,"ay":1255.1},"side":{"w":2521,"h":1274,"ax":1091,"ay":1196.9},"top":{"w":2538,"h":1680,"ax":1143,"ay":1220.0},"back":{"w":2378,"h":1396,"ax":1266,"ay":1224.3}},"mixer":{"front":{"w":2288,"h":1363,"ax":1026,"ay":1217.1},"side":{"w":2480,"h":1233,"ax":1001,"ay":1154.9},"top":{"w":2497,"h":1554,"ax":1055,"ay":1104.0},"back":{"w":2341,"h":1390,"ax":1308,"ay":1213.3}},"rv":{"front":{"w":2483,"h":1432,"ax":1200,"ay":1271.1},"side":{"w":2639,"h":1309,"ax":1136,"ay":1229.9},"top":{"w":2660,"h":1715,"ax":1194,"ay":1219.0},"back":{"w":2530,"h":1425,"ax":1329,"ay":1246.3}},"firetruck":{"front":{"w":2470,"h":1478,"ax":1206,"ay":1315.1},"side":{"w":2635,"h":1427,"ax":1156,"ay":1347.9},"top":{"w":2656,"h":1660,"ax":1213,"ay":1170.0},"back":{"w":2515,"h":1523,"ax":1309,"ay":1346.3}},"plane":{"front":{"w":2635,"h":1626,"ax":1261,"ay":1487.1},"side":{"w":2907,"h":1475,"ax":1451,"ay":1360.9},"top":{"w":2890,"h":2032,"ax":1402,"ay":1368.0},"back":{"w":2705,"h":1427,"ax":1410,"ay":1234.3}},"yacht":{"front":{"w":2763,"h":1707,"ax":1352,"ay":1618.1},"side":{"w":2858,"h":1677,"ax":1357,"ay":1597.9},"top":{"w":2951,"h":1647,"ax":1419,"ay":1228.0},"back":{"w":2827,"h":1693,"ax":1449,"ay":1528.3}},"rocket":{"front":{"w":1734,"h":1834,"ax":975.0,"ay":1547.1},"side":{"w":1835,"h":1307,"ax":957.0,"ay":1233.9},"top":{"w":1721,"h":1490,"ax":869.0,"ay":1031.0},"back":{"w":1631,"h":1379,"ax":770.0,"ay":1144.3}},"boss":{"front":{"w":1111,"h":1697,"ax":597.0,"ay":1497.1},"side":{"w":1341,"h":1235,"ax":650.0,"ay":1191.9},"top":{"w":1185,"h":1171,"ax":590.0,"ay":852.0},"back":{"w":1065,"h":1283,"ax":492.0,"ay":1131.3}}};
  W.STAGE_VIEW_META = STAGE_VIEW_META;
  W.STAGE_VIEW_KEYS = ['front', 'side', 'top', 'back'];
  for (var _k2 in CAR3D) {
    if (!CAR3D.hasOwnProperty(_k2)) continue;
    var _views = {};
    for (var _vk in STAGE_VIEW_DEF) {
      if (!STAGE_VIEW_DEF.hasOwnProperty(_vk)) continue;
      var _vf = STAGE_VIEW_DEF[_vk];
      var _vurl = _assetUrl(_k2, _vk);
      var _vi = _regLazy(_k2, new Image(), _vurl);
      var _vm = (STAGE_VIEW_META[_k2] && STAGE_VIEW_META[_k2][_vk]) || (WASH.EMBED_META && WASH.EMBED_META[_k2 + '_' + _vk]) || _vf;
      _views[_vk] = { key: _vk, img: _vurl, image: _vi, iw: _vm.w !== undefined ? _vm.w : _vm.iw, ih: _vm.h !== undefined ? _vm.h : _vm.ih, px: 5 / ((W.STAGE_SCALE && W.STAGE_SCALE[_k2]) || 1), ax: _vm.ax, ay: _vm.ay };
    }
    CAR3D[_k2].views = _views;
  }
  // ===== M7：预烘焙污渍贴图（每车 5 张：q34 + 四段机位 *对应* 各自视角；半分辨率，WebP 约 25~40KB/张） =====
  // 纹理坐标换算：局部坐标 lx = (tx − ax/2) × DIRT_K，DIRT_K = 2 × SPRITE_S / px
  var DIRT_K = 2 * W.SPRITE_S / 2.5;
  W.DIRT_K = DIRT_K;
  var DIRT_VIEWS = ['q34', 'front', 'side', 'top', 'back'];
  for (var _kd in CAR3D) {
    if (!CAR3D.hasOwnProperty(_kd)) continue;
    var _c3 = CAR3D[_kd], _dm = {};
    for (var _dv = 0; _dv < DIRT_VIEWS.length; _dv++) {
      var _vk3 = DIRT_VIEWS[_dv], _dw, _dh, _dax, _day;
      if (_vk3 === 'q34') {
        _dw = Math.max(2, Math.round(_c3.iw / 2)); _dh = Math.max(2, Math.round(_c3.ih / 2));
        _dax = _c3.ax; _day = _c3.ay;
      } else {
        // 污渍贴图维持半分辨率 825×625：锚点按「污渍宽 / 机位宽」比例从当前机位元数据换算（新机位 3300 → /4；旧机位 1650 → /2）
        // 仍按固定取景框坐标换算（污渍贴图未重烘焙）：ax=1650→412.5，ay=全幅锚点/4
        _dw = 825; _dh = 625;
        _dax = 412.5; _day = STAGE_VIEW_DEF[_vk3].ay * (825 / 3300);
      }
      var _durl = _assetUrl(_kd, _vk3 + '_dirt');
      var _dim = _regLazy(_kd, new Image(), _durl);
      _dm[_vk3] = { key: _vk3, img: _durl, image: _dim, w: _dw, h: _dh, ax: _dax, ay: _day };
    }
    _c3.dirt = _dm;
  }
  W.DIRT_VIEWS = DIRT_VIEWS;
  W.IS_DIRT_READY = function (id) {
    var dm = CAR3D[id] && CAR3D[id].dirt;
    if (!dm) return false;
    for (var i = 0; i < DIRT_VIEWS.length; i++) {
      var im = dm[DIRT_VIEWS[i]].image;
      if (!(im.complete && im.naturalWidth)) return false;
    }
    return true;
  };
  // 用已加载的污渍贴图创建一张可擦除的离屏 canvas（未加载完返回 null）
  W.createDirt = function (id, viewKey) {
    var dm = CAR3D[id] && CAR3D[id].dirt;
    if (!dm) return null;
    var rec = dm[viewKey];
    if (!rec || !(rec.image.complete && rec.image.naturalWidth)) return null;
    var c = document.createElement('canvas');
    c.width = rec.w; c.height = rec.h;
    var x = c.getContext('2d');
    x.drawImage(rec.image, 0, 0, rec.w, rec.h);
    return { canvas: c, ctx: x, view: viewKey, ax: rec.ax, ay: rec.ay, K: DIRT_K * (viewKey === 'q34' ? 1 : ((W.STAGE_SCALE && W.STAGE_SCALE[id]) || 1)), w: rec.w, h: rec.h, ver: 0 };
  };
  // 贴图加载失败太久时的兜底：空白污渍 canvas（阶段直接算干净，不至于卡死流程）
  W.createBlankDirt = function (id, viewKey) {
    var dm = CAR3D[id] && CAR3D[id].dirt;
    var rec = dm && dm[viewKey];
    var c = document.createElement('canvas');
    c.width = rec ? rec.w : 825; c.height = rec ? rec.h : 625;
    return { canvas: c, ctx: c.getContext('2d'), view: viewKey, ax: rec ? rec.ax : 412.5, ay: rec ? rec.ay : 404.55, K: DIRT_K * (viewKey === 'q34' ? 1 : ((W.STAGE_SCALE && W.STAGE_SCALE[id]) || 1)), w: c.width, h: c.height, ver: 0 };
  };
  // 直接按纹理像素擦除（自动清洗扫掠用）
  W.eraseDirtTex = function (mud, tx, ty, rTex, strength) {
    var m = mud.ctx || (mud.ctx = mud.canvas.getContext('2d'));
    var a = strength === undefined ? 1 : strength;
    m.save();
    m.globalCompositeOperation = 'destination-out';
    var g = m.createRadialGradient(tx, ty, 0, tx, ty, rTex);
    g.addColorStop(0, 'rgba(0,0,0,' + a + ')');
    g.addColorStop(0.70, 'rgba(0,0,0,' + (a * 0.97) + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = g;
    m.beginPath(); m.arc(tx, ty, rTex, 0, Math.PI * 2); m.fill();
    m.restore();
    mud.ver = (mud.ver || 0) + 1;
  };
  // 按车身局部坐标 (lx, ly) 擦除（radiusLocal 为车身局部单位半径）
  W.eraseDirt = function (mud, lx, ly, radiusLocal, strength) {
    if (mud.orb) {
      var f = mud.orb;
      W.eraseDirtTex(mud, f.ox + (lx - f.lx0) / f.sx, f.oy + (ly - f.ly0) / f.sy, radiusLocal / ((f.sx + f.sy) / 2), strength);
      return;
    }
    W.eraseDirtTex(mud, lx / mud.K + mud.ax, ly / mud.K + mud.ay, radiusLocal / mud.K, strength);
  };
  // 把整张污渍贴图裁到该部位机位里对应的作业区域（按车身在画面中的实际包围盒取比例，四段各自适配）
  // stageIdx: 0 前盖（画面中左·下）/ 1 侧面（中部）/ 2 车顶（上部）/ 3 车尾（右·下）
  // M7.3：区域放大 + 轮廓蒙版 —— 每段脏「车身的一片」（贴着车身轮廓），段内边界不规则柔边，不再是一个悬空椭圆团
  var DIRT_REGION_BY_CAR = {
    sedanA: [
      [0.00, 0.48, 0.28, 0.96],
      [0.05, 0.92, 0.32, 1.00],
      [0.06, 0.92, 0.00, 0.60],
      [0.43, 1.00, 0.20, 1.00]
    ]
  };
  var DIRT_REGION = [
    [0.00, 0.57, 0.20, 1.00],   // 前盖板：车头/前盖/前轮一带（到车身约 57% 处）
    [0.05, 0.92, 0.32, 1.00],   // 侧面：车身中下段一整条
    [0.06, 0.92, 0.00, 0.60],   // 上面：车顶/尾箱顶
    [0.43, 1.00, 0.20, 1.00]    // 车尾：后半截（车尾 43%~100%）
  ];
  // 求某部位在污渍贴图上的作业矩形 {x0,y0,x1,y1}（贴图坐标）
  W.dirtRegionRect = function (mud, stageIdx, carId) {
    var src = mud.canvas, W0 = src.width, H0 = src.height;
    var tw = 110, th = 84, tc = document.createElement('canvas');
    tc.width = tw; tc.height = th;
    var tx0 = tc.getContext('2d');
    tx0.drawImage(src, 0, 0, tw, th);
    var td = tx0.getImageData(0, 0, tw, th).data;
    var bx0 = tw, bx1 = 0, by0 = th, by1 = 0;
    for (var y = 0; y < th; y++) for (var x = 0; x < tw; x++) {
      if (td[(y * tw + x) * 4 + 3] > 24) {
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      }
    }
    if (bx1 <= bx0 || by1 <= by0) return null;
    var sx = W0 / tw, sy = H0 / th;
    var cx0 = bx0 * sx, cx1 = (bx1 + 1) * sx, cy0 = by0 * sy, cy1 = (by1 + 1) * sy;
    var bw = cx1 - cx0, bh = cy1 - cy0;
    var sIdx = Math.max(0, Math.min(3, stageIdx));
    var fr = (carId && DIRT_REGION_BY_CAR[carId] && DIRT_REGION_BY_CAR[carId][sIdx]) || DIRT_REGION[sIdx];
    return {
      x0: Math.max(0, cx0 + fr[0] * bw), x1: Math.min(W0, cx0 + fr[1] * bw),
      y0: Math.max(0, cy0 + fr[2] * bh), y1: Math.min(H0, cy0 + fr[3] * bh)
    };
  };
  // ===== 车身轮廓蒙版（M7.3）：把四段机位贴图的 alpha 轮廓映射到 825×625 的污渍贴图坐标系，用来把污渍裁到车身轮廓内 =====
  var _silCache = {};
  function _silKey(id, viewKey) { return id + '_' + viewKey; }
  // 需要该车的 4 张机位图都已加载完（ensureCarDirt 会先等它，再建污渍层）
  W.IS_SIL_READY = function (id) {
    var c3 = CAR3D[id];
    if (!c3 || !c3.views) return false;
    for (var i = 0; i < W.STAGE_VIEW_KEYS.length; i++) {
      var v = c3.views[W.STAGE_VIEW_KEYS[i]];
      if (!v || !(v.image && v.image.complete && v.image.naturalWidth)) return false;
    }
    return true;
  };
  function _getSilhouette(id, viewKey) {
    var key = _silKey(id, viewKey);
    if (_silCache[key]) return _silCache[key];
    var c3 = CAR3D[id], v = c3 && c3.views && c3.views[viewKey];
    if (!v || !(v.image && v.image.complete && v.image.naturalWidth)) return null;
    // 只保留当前这辆车的轮廓缓存，避免 13 车 × 4 张 × 2MB 累积占内存
    for (var k in _silCache) if (_silCache.hasOwnProperty(k) && k.indexOf(id + '_') !== 0) delete _silCache[k];
    var full = STAGE_VIEW_DEF[viewKey];
    var offX = full.ax - v.ax, offY = full.ay - v.ay;             // 裁剪后的图相对完整取景框左上角的偏移（3300×2500 像素）
    var cv = document.createElement('canvas');
    cv.width = 825; cv.height = 625;
    var cx = cv.getContext('2d');
    cx.drawImage(v.image, offX / 4, offY / 4, v.iw / 4, v.ih / 4);   // 3300→825 即 1/4
    var idat = cx.getImageData(0, 0, 825, 625), d = idat.data;
    for (var i = 0, n = d.length; i < n; i += 4) {
      var a = d[i + 3];
      // 车身本体 alpha≈255；投影/柔光是低 alpha，阈值 60~150 做软过渡，保留描边抗锯齿
      var m = a >= 150 ? 255 : (a <= 60 ? 0 : Math.round((a - 60) / 90 * 255));
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = m;
    }
    cx.putImageData(idat, 0, 0);
    _silCache[key] = cv;
    return cv;
  }
  W.maskStageDirt = function (mud, stageIdx, carId) {
    var rect = W.dirtRegionRect(mud, stageIdx, carId);
    if (!rect) return;
    var W0 = mud.canvas.width, H0 = mud.canvas.height;
    var x0 = rect.x0, x1 = rect.x1, y0 = rect.y0, y1 = rect.y1;
    if (x1 - x0 < 8 || y1 - y0 < 8) return;
    var t = document.createElement('canvas');
    t.width = W0; t.height = H0;
    var tx = t.getContext('2d');
    // 用几团椭圆叠出不规则柔边蒙版（比矩形更像自然污渍边缘）
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rw = (x1 - x0) / 2, rh = (y1 - y0) / 2;
    tx.save();
    tx.fillStyle = '#fff';
    tx.shadowColor = '#fff'; tx.shadowBlur = 10;
    function ell(ex, ey, erx, ery, rot) {
      tx.beginPath(); tx.ellipse(ex, ey, erx, ery, rot, 0, Math.PI * 2); tx.fill();
    }
    var rw0 = x1 - x0, rh0 = y1 - y0;
    // 主体铺满整个作业区，再由外圈几团大小不一的泥团把段内边界打成不规则的「脏了一片」边缘
    ell(x0 + 0.50 * rw0, y0 + 0.50 * rh0, 0.54 * rw0, 0.54 * rh0, 0);
    var seed = stageIdx * 13 + 5;
    for (var bi = 0; bi < 7; bi++) {
      var ang = (bi / 7) * Math.PI * 2 + seed * 0.7;
      var fx = 0.5 + Math.cos(ang) * (0.40 + 0.08 * Math.sin(seed + bi * 3.1));
      var fy = 0.5 + Math.sin(ang) * (0.40 + 0.08 * Math.cos(seed + bi * 2.3));
      ell(x0 + fx * rw0, y0 + fy * rh0, rw0 * (0.16 + 0.07 * Math.abs(Math.sin(seed + bi * 1.9))), rh0 * (0.16 + 0.07 * Math.abs(Math.cos(seed + bi * 1.3))), ang * 0.5);
    }
    tx.restore();
    var m = mud.ctx;
    m.save();
    m.globalCompositeOperation = 'destination-in';
    m.drawImage(t, 0, 0);
    m.restore();
    // 再用车身轮廓裁一次：污渍只留在车身上，边缘沿着车身轮廓走（而不是悬空的椭圆团）
    if (carId) {
      var sil = _getSilhouette(carId, mud.view);
      if (sil) {
        m.save();
        m.globalCompositeOperation = 'destination-in';
        m.drawImage(sil, 0, 0);
        m.restore();
        mud.silDone = true;
      }
    }
    mud.ver = (mud.ver || 0) + 1;
  };
  // M16r2：plate 模式的 4 张站位 dirty 贴图每张都渲了「整车污渍」，如果直接用，
  // 每个阶段都要把整车重新洗一遍（车头洗完侧面又有、车顶洗完车尾又有）。
  // 这里按阶段把 dirty 层裁到本阶段负责的车身区域：车头左前 / 车身侧面中段 / 车顶上部 / 车尾右后，
  // 四段拼合覆盖整车且尽量不重叠，避免同一部位在四个机位重复洗。
  var PLATE_STAGE_REGION = [
    [0.00, 0.36, 0.14, 1.00],   // 0 车头 / 机头 / 船头 / 火箭头：画面左前下半
    [0.28, 0.72, 0.30, 1.00],   // 1 车身侧面：画面中段中下部
    [0.20, 0.80, 0.00, 0.46],   // 2 车顶 / 货箱顶 / 机翼顶面 / 甲板顶面：画面上半
    [0.64, 1.00, 0.14, 1.00]    // 3 车尾 / 尾翼 / 船尾 / 驾驶舱尾：画面右后
  ];
  W.maskPlateStageDirt = function (mud, stageIdx) {
    if (!mud || !mud.canvas) return;
    var src = mud.canvas, W0 = src.width, H0 = src.height;
    var tw = 110, th = 84, tc = document.createElement('canvas');
    tc.width = tw; tc.height = th;
    var tx0 = tc.getContext('2d');
    tx0.drawImage(src, 0, 0, tw, th);
    var td = tx0.getImageData(0, 0, tw, th).data;
    var bx0 = tw, bx1 = -1, by0 = th, by1 = -1;
    for (var y = 0; y < th; y++) for (var x = 0; x < tw; x++) {
      if (td[(y * tw + x) * 4 + 3] > 24) {
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      }
    }
    if (bx1 < bx0 || by1 < by0) return;
    var sx = W0 / tw, sy = H0 / th;
    var cx0 = bx0 * sx, cx1 = (bx1 + 1) * sx, cy0 = by0 * sy, cy1 = (by1 + 1) * sy;
    var fr = PLATE_STAGE_REGION[Math.max(0, Math.min(3, stageIdx | 0))];
    var x0 = cx0 + fr[0] * (cx1 - cx0), x1 = cx0 + fr[1] * (cx1 - cx0);
    var y0 = cy0 + fr[2] * (cy1 - cy0), y1 = cy0 + fr[3] * (cy1 - cy0);
    if (x1 - x0 < 8 || y1 - y0 < 8) return;
    // 圆角矩形 + 柔边蒙版（shadowBlur 羽化），destination-in 只保留本阶段区域内的污渍
    var t = document.createElement('canvas'); t.width = W0; t.height = H0;
    var tx = t.getContext('2d');
    var inset = 10, rad = Math.max(8, Math.min(x1 - x0, y1 - y0) * 0.14);
    var rx0 = x0 + inset, ry0 = y0 + inset, rx1 = x1 - inset, ry1 = y1 - inset;
    tx.save();
    tx.fillStyle = '#fff';
    tx.shadowColor = '#fff'; tx.shadowBlur = 18;
    tx.beginPath();
    tx.moveTo(rx0 + rad, ry0); tx.lineTo(rx1 - rad, ry0); tx.quadraticCurveTo(rx1, ry0, rx1, ry0 + rad);
    tx.lineTo(rx1, ry1 - rad); tx.quadraticCurveTo(rx1, ry1, rx1 - rad, ry1);
    tx.lineTo(rx0 + rad, ry1); tx.quadraticCurveTo(rx0, ry1, rx0, ry1 - rad);
    tx.lineTo(rx0, ry0 + rad); tx.quadraticCurveTo(rx0, ry0, rx0 + rad, ry0);
    tx.closePath();
    tx.fill();
    tx.fill();   // 叠画一次让内部保持实白，边缘只留柔化
    tx.restore();
    var m = mud.ctx || (mud.ctx = src.getContext('2d'));
    m.save();
    m.globalCompositeOperation = 'destination-in';
    m.drawImage(t, 0, 0);
    m.restore();
    mud.ver = (mud.ver || 0) + 1;
  };
  // 把泥块重新均匀分布到实际裁好的污渍区域内（让分块计数 / 金块闪光位置与真实脏污对齐）
  W.spreadBlocksOnDirt = function (mud, blocks) {
    if (!blocks || !blocks.length) return;
    var src = mud.canvas, W0 = src.width, H0 = src.height;
    var tw = 110, th = 84, tc = document.createElement('canvas');
    tc.width = tw; tc.height = th;
    var tx0 = tc.getContext('2d');
    tx0.drawImage(src, 0, 0, tw, th);
    var td = tx0.getImageData(0, 0, tw, th).data;
    var bx0 = tw, bx1 = 0, by0 = th, by1 = 0;
    for (var y = 0; y < th; y++) for (var x = 0; x < tw; x++) {
      if (td[(y * tw + x) * 4 + 3] > 24) {
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      }
    }
    if (bx1 <= bx0 || by1 <= by0) return;
    var sx = W0 / tw, sy = H0 / th;
    var x0 = bx0 * sx, x1 = (bx1 + 1) * sx, y0 = by0 * sy, y1 = (by1 + 1) * sy;
    var n = blocks.length;
    var aspect = (x1 - x0) / Math.max(1, (y1 - y0));
    var cols = Math.max(1, Math.round(Math.sqrt(n * aspect)));
    var rows = Math.ceil(n / cols);
    for (var i = 0; i < n; i++) {
      var c = i % cols, r = Math.floor(i / cols);
      var fx = cols > 1 ? (c + 0.5) / cols : 0.5;
      var fy = rows > 1 ? (r + 0.5) / rows : 0.5;
      // 同格内做小幅确定性抖动，避免排成死板队列
      fx += ((i * 37) % 11 - 5) * 0.012;
      fy += ((i * 53) % 11 - 5) * 0.014;
      fx = Math.max(0.08, Math.min(0.92, fx)); fy = Math.max(0.08, Math.min(0.92, fy));
      var tx = x0 + fx * (x1 - x0), ty = y0 + fy * (y1 - y0);
      blocks[i].x = (tx - mud.ax) * mud.K;
      blocks[i].y = (ty - mud.ay) * mud.K;
    }
  };
  // 清空整张污渍层
  W.clearDirt = function (mud) {
    var m = mud.ctx || (mud.ctx = mud.canvas.getContext('2d'));
    m.clearRect(0, 0, mud.canvas.width, mud.canvas.height);
    mud.ver = (mud.ver || 0) + 1;
  };
  // 第 6 章 BOSS：把预烘焙污渍层加浓（叠画自身数遍 → 半透明泥点变厚实），让深色木铜车身上的泥更醒目
  W.boostDirt = function (mud, passes) {
    var c = mud.canvas, m = mud.ctx || (mud.ctx = c.getContext('2d'));
    var t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    t.getContext('2d').drawImage(c, 0, 0);
    for (var i = 0; i < (passes || 1); i++) { m.save(); m.globalAlpha = 0.62; m.drawImage(t, 0, 0); m.restore(); }
    mud.ver = (mud.ver || 0) + 1;
  };
  // 第 6 章 BOSS 换阶段：把污渍贴图镜像 / 翻转，让每阶段看起来是新糊上去的一层泥（镜像不改变外接框，区域蒙版 / 轮廓蒙版照常对齐）
  W.flipDirt = function (mud, phase) {
    var c = mud.canvas, m = mud.ctx || (mud.ctx = c.getContext('2d'));
    var t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    t.getContext('2d').drawImage(c, 0, 0);
    m.save();
    m.globalCompositeOperation = 'copy';
    m.translate(c.width, 0); m.scale(-1, 1);
    if (phase >= 2) { m.translate(0, c.height); m.scale(1, -1); }
    m.drawImage(t, 0, 0);
    m.restore();
    mud.ver = (mud.ver || 0) + 1;
  };
  // 金泥块标记：在污渍贴图上叠一层金色油膜闪点（保持 ×4 收益的视觉提示）
  W.paintGoldDirt = function (mud, blocks) {
    var m = mud.ctx || (mud.ctx = mud.canvas.getContext('2d'));
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b.gold) continue;
      var tx = b.x / mud.K + mud.ax, ty = b.y / mud.K + mud.ay;
      var rr = Math.max(16, b.r / mud.K * 0.85);
      m.save();
      m.globalCompositeOperation = 'source-atop';
      var g = m.createRadialGradient(tx, ty, 0, tx, ty, rr);
      g.addColorStop(0, 'rgba(255,225,110,0.95)');
      g.addColorStop(0.45, 'rgba(255,190,50,0.82)');
      g.addColorStop(0.8, 'rgba(230,140,20,0.42)');
      g.addColorStop(1, 'rgba(230,140,20,0)');
      m.fillStyle = g;
      m.beginPath(); m.arc(tx, ty, rr, 0, Math.PI * 2); m.fill();
      // 金点小星
      m.fillStyle = 'rgba(255,252,224,0.95)';
      for (var s = 0; s < 6; s++) {
        var a = s / 6 * Math.PI * 2 + 0.3, d = rr * (0.25 + 0.55 * ((s * 37) % 10) / 10);
        var sx = tx + Math.cos(a) * d, sy = ty + Math.sin(a) * d * 0.8;
        m.beginPath();
        m.moveTo(sx, sy - 5); m.lineTo(sx + 1.6, sy - 1.6); m.lineTo(sx + 5, sy); m.lineTo(sx + 1.6, sy + 1.6);
        m.lineTo(sx, sy + 5); m.lineTo(sx - 1.6, sy + 1.6); m.lineTo(sx - 5, sy); m.lineTo(sx - 1.6, sy - 1.6);
        m.closePath(); m.fill();
      }
      m.restore();
    }
  };

  // 首屏优先的贴图：q34 全景 + front 机位 + front 污渍（进场和第一段只用这三张）
  var _EARLY_RE = /_q34\.|_front\.|_front_dirt\./;
  function _kickEarly(id) {
    var arr = _lazy[id], rest = [];
    if (!arr) return rest;
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (it.im.src) continue;
      if (_EARLY_RE.test(it.url)) it.im.src = it.url;
      else rest.push(it);
    }
    return rest;
  }
  // 只下首屏三张（空闲预载用，不抢当前车的带宽）
  WASH.KICK_LIGHT = function (id) { _kickEarly(id); };
  // 开始下载某辆车的全部贴图（q34 + 四段机位 + 5 张污渍），分两批：首屏三张先下，其余约 0.6 秒后再下
  WASH.KICK = function (id) {
    if (W.ORBIT && W.ORBIT.KICK) W.ORBIT.KICK(id);   // 老王店封闭房间镜头帧（只在支持的车型里生效）
    var rest = _kickEarly(id);
    if (!rest.length) return;
    setTimeout(function () {
      for (var j = 0; j < rest.length; j++) if (!rest[j].im.src) rest[j].im.src = rest[j].url;
    }, 600);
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
  CARS.plane   = { w: 720, h: 380, sprite: CAR3D.plane,    draw: CARS.sedan.draw };
  CARS.yacht   = { w: 720, h: 400, sprite: CAR3D.yacht,    draw: CARS.sedan.draw };
  CARS.rocket  = { w: 600, h: 380, sprite: CAR3D.rocket,   draw: CARS.sedan.draw };
  CARS.boss    = { w: 560, h: 420, sprite: CAR3D.boss,     draw: CARS.sedan.draw };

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
      { id: 'front', name: '前盖板',   fx: -55,  fy: -92, zoom: 1.30, count: 2, area: { x0: -168, x1: -72, y0: -102, y1: -54, rMin: 24, rMax: 30 } },
      { id: 'side',  name: '侧面',     fx: 0,    fy: -82, zoom: 1.45, count: 2, area: { x0: -46,  x1: 46,  y0: -104, y1: -42, rMin: 24, rMax: 30 } },
      { id: 'top',   name: '车顶',     fx: 20,   fy: -120, zoom: 1.45, count: 1, area: { x0: -12,  x1: 78,  y0: -164, y1: -140, rMin: 20, rMax: 24 } },
      { id: 'back',  name: '车尾',     fx: 55,   fy: -86, zoom: 1.80, count: 1, area: { x0: 92,   x1: 172, y0: -96,  y1: -42, rMin: 24, rMax: 30 } }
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
    ],
    /* ---- 第 5 章车型「上天下海」：私人飞机 / 豪华游艇 ---- */
    plane: [
      { id: 'front', name: '机头',     fx: -152, fy: -92, zoom: 1.65, count: 3, area: { x0: -240, x1: -100, y0: -150, y1: -70,  rMin: 24, rMax: 30 } },
      { id: 'side',  name: '机身侧面', fx: 0,    fy: -86, zoom: 1.55, count: 3, area: { x0: -100, x1: 100,  y0: -160, y1: -50,  rMin: 24, rMax: 30 } },
      { id: 'top',   name: '机翼顶面', fx: 30,   fy: -152, zoom: 1.55, count: 3, area: { x0: -70,  x1: 130,  y0: -210, y1: -130, rMin: 20, rMax: 25 } },
      { id: 'back',  name: '尾翼',     fx: 160,  fy: -84, zoom: 1.65, count: 3, area: { x0: 90,   x1: 230,  y0: -140, y1: -60,  rMin: 24, rMax: 30 } }
    ],
    yacht: [
      { id: 'front', name: '船头',     fx: -140, fy: -80, zoom: 1.65, count: 3, area: { x0: -240, x1: -90,  y0: -140, y1: -50,  rMin: 24, rMax: 30 } },
      { id: 'side',  name: '船身侧面', fx: 0,    fy: -80, zoom: 1.55, count: 4, area: { x0: -180, x1: 200,  y0: -150, y1: -30,  rMin: 24, rMax: 30 } },
      { id: 'top',   name: '甲板顶面', fx: 30,   fy: -155, zoom: 1.55, count: 3, area: { x0: -100, x1: 160,  y0: -220, y1: -135, rMin: 20, rMax: 25 } },
      { id: 'back',  name: '船尾',     fx: 180,  fy: -75, zoom: 1.65, count: 3, area: { x0: 90,   x1: 260,  y0: -140, y1: -30,  rMin: 24, rMax: 30 } }
    ],
    /* ---- 第 6 章「巨无霸」：火箭（常规车 16 块）+ 巨无霸（BOSS：每阶段 4 段 × 10 块 = 40 块，共 3 阶段） ---- */
    rocket: [
      { id: 'front', name: '火箭头',   fx: -60, fy: -110, zoom: 1.55, count: 4, area: { x0: -180, x1: 20,  y0: -190, y1: -30, rMin: 22, rMax: 28 } },
      { id: 'side',  name: '箭身侧面', fx: 0,   fy: -140, zoom: 1.55, count: 4, area: { x0: -180, x1: 160, y0: -230, y1: -40, rMin: 22, rMax: 28 } },
      { id: 'top',   name: '箭体顶面', fx: 0,   fy: -130, zoom: 1.55, count: 4, area: { x0: -160, x1: 160, y0: -210, y1: -40, rMin: 22, rMax: 28 } },
      { id: 'back',  name: '尾焰喷口', fx: 60,  fy: -120, zoom: 1.55, count: 4, area: { x0: -70,  x1: 160, y0: -200, y1: -40, rMin: 22, rMax: 28 } }
    ],
    boss: [
      { id: 'front', name: '车头前脸', fx: -30, fy: -150, zoom: 1.55, count: 10, area: { x0: -126, x1: 108, y0: -290, y1: -10, rMin: 22, rMax: 28 } },
      { id: 'side',  name: '船身侧面', fx: 0,   fy: -130, zoom: 1.55, count: 10, area: { x0: -140, x1: 130, y0: -250, y1: 0,   rMin: 22, rMax: 28 } },
      { id: 'top',   name: '城堡塔顶', fx: 0,   fy: -110, zoom: 1.55, count: 10, area: { x0: -125, x1: 122, y0: -218, y1: 60,  rMin: 22, rMax: 28 } },
      { id: 'back',  name: '驾驶舱尾', fx: 10,  fy: -130, zoom: 1.55, count: 10, area: { x0: -100, x1: 130, y0: -240, y1: 30,  rMin: 22, rMax: 28 } }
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