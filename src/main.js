/* 洗车模拟器 · M1 原型 v3（画风 1：粗描边手绘卡通）
 * 分部位顺序洗：前盖板 → 侧面 → 上面(车顶) → 后面(车尾)，每段镜头推近特写 + 过渡动画
 * 进度 = 脏污像素真实剩余比例（擦掉多少条就走多少）
 * 单块即时到账 · 整车达标 90% 可收工结算 · 100% 完美结算
 * 第 1 章 3 款车型 + 4 项升级 + 多家洗车房卷帘门切换演示
 */
(function () {
  var CFG = WASH.CFG, SFX = WASH.SFX, T = WASH.THEME;
  var W = CFG.W, H = CFG.H;
  var FONT = T.font;
  var CAM_AX = 460, CAM_AY = 421;   // 相机锚点（世界点映射到屏幕的这个位置；CAM_AX 每帧按场景宽重算）

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var view = { scale: 1, dpr: 1 };

  // 方案 A：3D 手持工具（Blender 渲染的透明底 WebP）
  //   TOOL_ICONS = UI 图标（工具坞 / 契合条 / 收起态小条）
  //   TOOL_BIG   = 场景内手持大图（保留 800 画布坐标，按握点锚定、按枪口算水柱起点）
  var TOOL_ICONS = {}, TOOL_BIG = {};
  (function () {
    var ids = ['rag', 'sponge', 'smallGun', 'bigGun', 'hpGun'];
    var base = WASH.RES_BASE || '';
    function loadTool(img, url) {
      if (/^https?:/i.test(base)) img.crossOrigin = 'anonymous';
      var bs = window.WASH_ASSET_BASES, tries = 0, timer = 0;
      img.onload = function () { clearTimeout(timer); tries = 0; };
      // 多源兜底：某个源加载失败就换下一个；所有源都失败就隔几秒从主源重来（手机弱网自愈；小程序端没有 WASH_ASSET_BASES，不启用）
      if (bs && bs.length) img.onerror = function () {
        clearTimeout(timer);
        tries++;
        if (tries >= bs.length) {
          timer = setTimeout(function () { tries = 0; img.removeAttribute('src'); img.src = url; }, 5000);
          return;
        }
        var alt = WASH.altAssetUrl(img.src);
        if (alt) img.src = alt;
      };
      img.src = url;
    }
    for (var i = 0; i < ids.length; i++) {
      var im = new Image(); loadTool(im, base + 'assets/tools_ui/' + ids[i] + '.webp?v=m13r7');
      TOOL_ICONS[ids[i]] = im;
      var ib = new Image(); loadTool(ib, base + 'assets/tools_ui/' + ids[i] + '_big.webp?v=m13r7');
      TOOL_BIG[ids[i]] = ib;
    }
  })();
  // 手持 3D 工具：span = 整张 800 画布在屏幕上的显示边长；grip/muzzle 为 800 画布坐标
  var TOOL3D = {
    rag:      { span: 168, gx: 400, gy: 430, mx: 400, my: 430, aim: 0 },
    sponge:   { span: 176, gx: 400, gy: 430, mx: 400, my: 430, aim: 0 },
    smallGun: { span: 204, gx: 272, gy: 505, mx: 650, my: 380, aim: 0.32 },
    bigGun:   { span: 224, gx: 295, gy: 500, mx: 645, my: 415, aim: 0.24 },
    hpGun:    { span: 256, gx: 198, gy: 410, mx: 722, my: 440, aim: -0.06 }
  };
  function drawToolIcon(id, cx, cy, maxW, maxH, alpha) {
    var im = TOOL_ICONS[id];
    if (!im || !im.complete || !im.naturalWidth) return false;
    var k = Math.min(maxW / im.naturalWidth, maxH / im.naturalHeight);
    var dw = im.naturalWidth * k, dh = im.naturalHeight * k;
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.shadowColor = 'rgba(45,28,12,0.28)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
    ctx.drawImage(im, cx - dw / 2, cy - dh / 2, dw, dh);
    ctx.restore();
    return true;
  }
  function drawLockIcon(cx, cy, color) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var w = 11, h = 8, y = cy - 2.5;
    T.rr(ctx, cx - w / 2, y, w, h, 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, y, 3.6, Math.PI, 0); ctx.stroke();
    ctx.restore();
  }

  function resize() {
    // 调试用：可在页面里提前设置 window.WASH_VIEW = { w, h } 固定视口
    var vw = (window.WASH_VIEW && window.WASH_VIEW.w) || window.innerWidth;
    var vh = (window.WASH_VIEW && window.WASH_VIEW.h) || window.innerHeight;
    // M10r4：手机宽屏（比 16:9 更宽）时保持逻辑高 750，逻辑宽随屏幕比例加宽 → 画布整屏铺满不留黑边
    //        20:9 手机 ≈ 1667，21:9 ≈ 1750，上限 2000；桌面 16:9 及更窄屏维持 1334
    W = Math.max(CFG.W, Math.min(2000, Math.round(H * vw / vh)));
    PX = W - 394;
    var s = Math.min(vw / W, vh / H);
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.style.width = Math.round(W * s) + 'px';
    canvas.style.height = Math.round(H * s) + 'px';
    canvas.width = Math.round(W * s * dpr);
    canvas.height = Math.round(H * s * dpr);
    view.scale = s; view.dpr = dpr;
  }
  window.addEventListener('resize', resize);
  resize();
  function applyTransform() {
    var k = view.scale * view.dpr;
    ctx.setTransform(k, 0, 0, k, 0, 0);
  }

  /* ==================== 状态 ==================== */
  var G = {
    time: 0,
    money: 0,
    cum: 0,
    L: { gun: 0, sponge: 0, towel: 0, sign: 0, pot: 0, wax: 0, auto: 0, renov: 0, brush: 0, conv: 0, member: 0, chain: 0, tunnel: 0, force: 0 },
    carsWashed: 0,
    chapter: 0,        // 当前章节下标（0 = 第 1 章）
    chapterBase: 0,    // 本章开始时的累计营业额
    chapterDone: false,
    bannerT: 0,
    openBannerT: 0,    // 新章节开场横幅
    uiDown: false,     // 指针是否按在界面（按钮按下的“搪瓷键程”反馈）
    tabAnim: 1,        // 页签切换动效 0→1
    toolPopT: 1,       // 换工具时当前槽位弹跳（秒；<0.6 生效）
    chipPopT: 1,       // 当前部位胶囊切换弹跳（秒）
    bannerInT: 1,      // 章节完成横幅入场（秒）
    rebirthT: 1,       // 连锁加盟确认弹窗入场（秒）
    bumps: {},         // 卡片升级成功弹跳计时
    page: 0,           // 升级面板页码
    autoT: 0,          // 自动擦除的水泡粒子节流
    resetArm: 0,       // 「重置」按钮二次确认截止时间
    saveErr: '',       // 存档异常信息（仅调试）
    panelOpen: 1,      // 底部升级面板展开度（1 展开 / 0 收起，用于折叠动画）
    panelTarget: 1,    // 展开目标
    state: 'gap',      // enter | wash | settled | leave | gap
    stateT: 0,
    car: null,
    nextVehId: null,   // 收工时提前挑好的下一辆车（点「下一辆」之前就把它的贴图下好）
    gapWait: 0,        // 车辆开走后空场景等待时长（点「下一辆」后固定 1 秒，其余沿用 carGap）
    pops: [],
    parts: [],
    pointer: { down: false, x: 460, y: 520 },   // 屏幕（虚拟 1334×750）坐标
    cards: {},         // 卡片抖动计时
    shop: 0,           // 当前洗车房（多家分店）
    // ===== M7：手持工具 =====
    tool: 'smallGun',                       // 当前使用工具 id
    toolsOwned: { smallGun: true },         // 已解锁工具
    // ===== 老板等级 / 技能树 / 熟练度 / 连锁加盟 =====
    lv: 1,             // 老板等级
    xp: 0,             // 当前级经验
    sp: 0,             // 可用技能点
    skills: { dexterity: 0, precision: 0, splash: 0, master: 0, apprentice: 0, brushcare: 0, convspeed: 0, unmanned: 0, eloquence: 0, regulars: 0, thrift: 0, goldsign: 0 },
    stars: 0,          // 品牌星（连锁加盟次数）
    vehCounts: {},     // 车型累计清洗数（熟练度，跨周目保留）
    rebirthModal: false,
    shutter: { active: false, phase: 'close', t: 0, to: 0, kind: 'store' },
    // 分部位 / 相机
    cam: { x: 375, y: 640, z: 1.16 },
    camStage: -1,      // -1 全景 / 0..3 特写
    camAnim: null,
    zoomUser: 1,       // 手动缩放倍率（相对当前默认 z，1..1.35）
    stage: 0,          // 当前部位索引 0..3
    stagePhase: 'work', // intro | work | stageDone | toNext | finale
    stageT: 0,
    statAcc: 0,
    // ===== M13r6：第 6 章终局订单「巨无霸」（3 阶段 BOSS） =====
    bossActive: false, // 正在洗巨无霸（不写入存档；刷新后回到订单邀请）
    bossDone: false,   // 巨无霸订单已完成（通关 → 自由模式；写入存档）
    ending: false,     // 通关结局卡展示中
    orbitLastId: null, // 老王店封闭房间：上一辆出场的车（空档期继续保持封闭房间底图）
    venLastVenue: null, // 方案 B：空档期继续展示的场地
    venLastCid: null
  };

  function store() { return CFG.stores[G.shop]; }

  /* ==================== 方案 B：场地 / 站位解析（WASH.VEN） ==================== */
  function venNow() {
    var V = WASH.VEN;
    if (!V) return null;
    var car = G.car;
    if (car) {
      var vid = V.venueFor(car.veh.id, G.shop);
      return V.has(vid, car.veh.id) ? { venue: vid, cid: car.veh.id } : null;
    }
    if (G.venLastVenue && V.hasVenue(G.venLastVenue)) return { venue: G.venLastVenue, cid: G.venLastCid || null };
    var v0 = V.venueFor('sedanA', G.shop);
    return V.hasVenue(v0) ? { venue: v0, cid: null } : null;
  }
  function venStationKey(stage) {
    return stage < 0 ? 'wide' : WASH.STAGE_VIEW_KEYS[Math.max(0, Math.min(3, stage))];
  }
  function kickCar(id, light) {
    var V = WASH.VEN;
    if (V && V.has(V.venueFor(id, G.shop), id)) {
      var vid = V.venueFor(id, G.shop);
      V.kick(vid, id, light === 'light');
      if (light === 'light') setTimeout(function () { if (V.has(V.venueFor(id, G.shop), id)) V.kick(V.venueFor(id, G.shop), id); }, 900);
      return;
    }
    if (WASH.KICK) { if (light === 'light' && WASH.KICK_LIGHT) WASH.KICK_LIGHT(id); else WASH.KICK(id); }
  }

  /* ==================== 本地存档（localStorage） ==================== */
  var SAVE_KEY = 'wash_sim_save_v1';
  function saveGame() {
    try {
      var d = {
        v: 1, money: G.money, cum: G.cum, L: G.L, carsWashed: G.carsWashed,
        chapter: G.chapter, chapterBase: G.chapterBase, chapterDone: G.chapterDone,
        shop: G.shop, lv: G.lv, xp: G.xp, sp: G.sp, skills: G.skills, stars: G.stars,
        tool: G.tool, toolsOwned: G.toolsOwned,
        vehCounts: G.vehCounts, bossDone: G.bossDone, t: Date.now()
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(d));
      return true;
    } catch (e) { G.saveErr = String(e); return false; }
  }
  function loadGame() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      var d = JSON.parse(raw);
      if (!d || d.v !== 1) return false;
      if (typeof d.money === 'number' && isFinite(d.money)) G.money = Math.max(0, d.money);
      if (typeof d.cum === 'number' && isFinite(d.cum)) G.cum = Math.max(0, d.cum);
      if (typeof d.carsWashed === 'number' && isFinite(d.carsWashed)) G.carsWashed = Math.max(0, Math.floor(d.carsWashed));
      if (typeof d.chapter === 'number') G.chapter = Math.max(0, Math.min(CFG.chapters.length - 1, Math.floor(d.chapter)));
      if (typeof d.chapterBase === 'number' && isFinite(d.chapterBase)) G.chapterBase = Math.max(0, d.chapterBase);
      G.chapterDone = !!d.chapterDone;
      G.bossDone = !!d.bossDone;
      // 第 6 章：已达标但巨无霸订单还没完成 → 恢复「订单邀请」横幅（中途退出/刷新后还能再接单）
      if (G.chapter === CFG.chapters.length - 1 && !G.bossDone && G.cum >= chapterTarget()) G.chapterDone = true;
      if (typeof d.shop === 'number') G.shop = Math.max(0, Math.min(CFG.stores.length - 1, Math.floor(d.shop)));
      if (d.L) for (var k in G.L) if (G.L.hasOwnProperty(k) && typeof d.L[k] === 'number' && isFinite(d.L[k])) G.L[k] = Math.max(0, Math.floor(d.L[k]));
      if (typeof d.lv === 'number' && isFinite(d.lv)) G.lv = Math.max(1, Math.floor(d.lv));
      if (typeof d.xp === 'number' && isFinite(d.xp)) G.xp = Math.max(0, d.xp);
      if (typeof d.sp === 'number' && isFinite(d.sp)) G.sp = Math.max(0, Math.floor(d.sp));
      if (typeof d.stars === 'number' && isFinite(d.stars)) G.stars = Math.max(0, Math.floor(d.stars));
      if (d.skills) for (var sk in G.skills) if (G.skills.hasOwnProperty(sk) && typeof d.skills[sk] === 'number' && isFinite(d.skills[sk])) G.skills[sk] = Math.max(0, Math.floor(d.skills[sk]));
      if (d.vehCounts && typeof d.vehCounts === 'object') for (var vk in d.vehCounts) if (d.vehCounts.hasOwnProperty(vk) && typeof d.vehCounts[vk] === 'number' && isFinite(d.vehCounts[vk])) G.vehCounts[vk] = Math.max(0, Math.floor(d.vehCounts[vk]));
      // 工具（兼容旧存档：没有工具字段则保持初始小水枪）
      G.toolsOwned = { smallGun: true };
      if (d.toolsOwned && typeof d.toolsOwned === 'object') {
        for (var ti = 0; ti < (CFG.tools || []).length; ti++) {
          var tid = CFG.tools[ti].id;
          if (d.toolsOwned[tid]) G.toolsOwned[tid] = true;
        }
      }
      G.tool = 'smallGun';
      if (typeof d.tool === 'string' && G.toolsOwned[d.tool]) {
        for (var tj = 0; tj < (CFG.tools || []).length; tj++) if (CFG.tools[tj].id === d.tool) G.tool = d.tool;
      }
      return true;
    } catch (e) { return false; }
  }
  function resetGame() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    G.money = 0; G.cum = 0; G.carsWashed = 0;
    for (var k in G.L) if (G.L.hasOwnProperty(k)) G.L[k] = 0;
    G.chapter = 0; G.chapterBase = 0; G.chapterDone = false; G.bannerT = 0; G.openBannerT = 0; G.page = 0; G.shop = 0;
    G.bossDone = false; G.bossActive = false; G.ending = false;
    G.lv = 1; G.xp = 0; G.sp = 0; G.stars = 0; G.vehCounts = {}; G.rebirthModal = false;
    G.tool = 'smallGun'; G.toolsOwned = { smallGun: true };
    for (var skr in G.skills) if (G.skills.hasOwnProperty(skr)) G.skills[skr] = 0;
    G.car = null; G.nextVehId = null; G.state = 'gap'; G.stateT = 0; G.gapWait = 0; G.stage = 0; G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0;
    G.camStage = -1; G.camAnim = null; G.cam = fullView(); G.parts.length = 0; G.pops.length = 0; G.resetArm = 0;
    G.panelOpen = 1; G.panelTarget = 1; G.zoomUser = 1;
    G.pointer.down = false; G.uiDown = false; SFX.spray(false);
    G.cards = {}; G.bumps = {};
    G.tabAnim = 1; G.toolPopT = 1; G.chipPopT = 1; G.bannerInT = 1; G.rebirthT = 1;
    G.orbitLastId = null;
    G.venLastVenue = null; G.venLastCid = null;
    if (WASH.VEN) { var rvv = WASH.VEN.venueFor('sedanA', 0); if (WASH.VEN.hasVenue(rvv)) { G.venLastVenue = rvv; WASH.VEN.kick(rvv, null, false); } }
  }

  /* ==================== 相机（世界 ↔ 屏幕） ==================== */
  // 横版 M10：相机不再存绝对坐标，而是由「阶段 + 面板开合度 + 手动缩放」每帧推导
  //   - 场景区 = 左边 scW() 宽（面板收起后变宽），中心 x 恒为 scW()/2（CAM_AX）
  //   - 车底中心固定落在屏幕 (CAM_AX, cy)，z 决定大小
  function panelW() { return CFG.PANEL_COLLAPSED_W + (CFG.PANEL_W - CFG.PANEL_COLLAPSED_W) * G.panelOpen; }
  function scW() { return W - panelW(); }
  function stageZ0(stage) {   // 基准 z（随面板开合在「收起放大一档 ↔ 展开」之间过渡）
    var p = G.panelOpen;
    if (stage < 0) return CFG.Z_FULL_C + (CFG.Z_FULL_E - CFG.Z_FULL_C) * p;
    return CFG.Z_CLOSE_C + (CFG.Z_CLOSE_E - CFG.Z_CLOSE_C) * p;
  }
  function stageCy(stage) {
    var p = G.panelOpen;
    if (stage < 0) return CFG.CY_FULL_C + (CFG.CY_FULL - CFG.CY_FULL_C) * p;
    return CFG.CY_CLOSE_C + (CFG.CY_CLOSE_E - CFG.CY_CLOSE_C) * p;
  }
  function zoomMax(stage) { return stage < 0 ? 1.15 : CFG.Z_MAX; }
  function zoomClamp(z, stage) { return Math.max(CFG.Z_MIN, Math.min(zoomMax(stage), z)); }
  // 当前车该段贴图的世界宽高（用于算「刚好装进场景」的 z 上限，避免大车顶出屏幕；真实比例：特写像素密度 px=5/k）
  function stageScale(id) { return (WASH.STAGE_SCALE && WASH.STAGE_SCALE[id]) || 1; }
  function viewBox(stage) {
    if (stage < 0 || !G.car) return null;
    var key = WASH.STAGE_VIEW_KEYS[stage];
    var m = WASH.STAGE_VIEW_META && WASH.STAGE_VIEW_META[G.car.veh.id];
    m = m && m[key];
    if (!m || !m.w || !m.h) return null;
    var px = 5 / stageScale(G.car.veh.id);
    return { w: m.w / px * WASH.SPRITE_S, h: m.h / px * WASH.SPRITE_S };
  }
  // 车底锚点距贴图顶部的世界距离（用于「车顶不顶到胶囊行」约束）
  function viewAnchorY(stage) {
    if (!G.car) return 0;
    if (stage < 0) {
      var q = WASH.CAR3D && WASH.CAR3D[G.car.veh.id];
      return q && q.ay ? q.ay / q.px * WASH.SPRITE_S : 0;
    }
    var key = WASH.STAGE_VIEW_KEYS[stage];
    var m = WASH.STAGE_VIEW_META && WASH.STAGE_VIEW_META[G.car.veh.id];
    m = m && m[key];
    var px = 5 / stageScale(G.car.veh.id);
    return m && m.ay ? m.ay / px * WASH.SPRITE_S : 0;
  }
  // 大车默认机位拉远一档（乘在整幅 1200×900 场景适配缩放上；边缘用同图柔焦铺底补齐）
  var VEN_ZOOM_OUT = { bus: 0.82, truck: 0.84, mixer: 0.82, rv: 0.84, firetruck: 0.82, plane: 0.80, yacht: 0.80, rocket: 0.84, boss: 0.82 };
  function camAt(stage) {
    // 方案 B：每个站位一张匹配底图（1200×900），把底图整幅装进左侧场景区（HUD 下方），车心随面板开合自动居中
    var vn = venNow();
    if (vn) {
      var vk = venStationKey(stage);
      var cidNow = (G.car && G.car.veh ? G.car.veh.id : vn.cid);
      var bm = WASH.VEN.viewMeta ? WASH.VEN.viewMeta(vn.venue, cidNow, vk) : WASH.VEN.bgMeta(vn.venue, vk);
      var vz = Math.min(scW() / bm.rw, (H - CFG.HUD_H) / bm.rh) * (1 + 0.03 * (1 - G.panelOpen));
      var back = (cidNow && VEN_ZOOM_OUT[cidNow]) || 1;
      vz *= back;
      vz *= zoomClamp(G.zoomUser || 1, stage);
      return { x: CFG.CAR_X + bm.rw / 2 - bm.ox, y: CFG.FLOOR_Y + bm.rh / 2 - bm.oy, z: vz };
    }
    var z = stageZ0(stage);
    var cy = stageCy(stage);
    var vb = viewBox(stage);
    if (vb) {
      var zFit = Math.min((cy - 158) / vb.h, (scW() - 40) / vb.w);
      if (zFit > 0 && z > zFit) z = zFit;
    } else if (stage < 0 && G.car) {
      // 全景：真实比例大车超出画幅时自动拉远（宽、高都装进 HUD 下沿与屏幕底边之间），并把车底摆在让它尽量居中偏下的位置
      var q = WASH.CAR3D && WASH.CAR3D[G.car.veh.id];
      if (q && q.px) {
        var qw = q.iw / q.px * WASH.SPRITE_S, qh = q.ay / q.px * WASH.SPRITE_S;
        var qb = Math.max(0, (q.ih - q.ay) / q.px * WASH.SPRITE_S);
        var zW = (scW() - 64) / qw, zH = (H - 30 - 164) / (qh + qb);
        var zF = Math.min(zW, zH);
        if (zF > 0 && z > zF) {
          z = zF;
          cy = Math.max(cy, 164 + qh * z);
          cy = Math.min(cy, H - 30 - qb * z);
        }
      }
    }
    if (z < CFG.Z_FIT_MIN) z = CFG.Z_FIT_MIN;
    var zBase = z;
    z *= zoomClamp(G.zoomUser || 1, stage);
    // 镜头别太压底：车顶（锚点上方 ayW）至少留在 y=158 以下；车太高时把车整体往下让一点
    var ayW = viewAnchorY(stage);
    if (ayW) cy = Math.max(cy, 158 + ayW * zBase);
    var car = G.car;
    var wx = car ? car.x : CFG.CAR_X, wy = car ? car.y : CFG.FLOOR_Y;
    // 老王洗车房 3D 底图是固定画幅：车进场/离场横移时把镜头夹在底图范围内（车从画面边/面板后滑入），不露底图外的空白
    if (stage < 0 && G.shop === 0 && WASH.GW && WASH.GW.ready()) {
      var half = (scW() / 2) / z, gr = WASH.GW.rect;
      var xmin = gr.x + half, xmax = gr.x + gr.w - half;
      if (xmax > xmin) wx = Math.max(xmin, Math.min(xmax, wx));
    }
    return { x: wx, y: wy - (cy - CAM_AY) / z, z: z };
  }
  function fullView() { return camAt(-1); }
  function toWorld(sx, sy) {
    var c = G.cam;
    return { x: (sx - CAM_AX) / c.z + c.x, y: (sy - CAM_AY) / c.z + c.y };
  }
  function toScreen(wx, wy) {
    var c = G.cam;
    return { x: (wx - c.x) * c.z + CAM_AX, y: (wy - c.y) * c.z + CAM_AY };
  }
  // 封閉房间镜头段（老王店 + 支持车型）：-1 全景 ↔ 0..3 特写 之间走真实机位过渡帧
  function orbitAnimCar() {
    var O = WASH.ORBIT;
    if (!O || G.shop !== 0 || !G.car || venNow()) return null;
    var id = G.car.veh.id;
    return (O.supported(id) && O.active(id)) ? id : null;
  }
  function orbitPairFor(from, to) {
    if (from === -1 && to === 0) return { key: 'wide_front', dirty: true };
    if (from >= 0 && from < 3 && to === from + 1) return { key: ['front_side', 'side_top', 'top_back'][from], dirty: false };
    if (from === 3 && to === -1) return { key: 'back_wide', dirty: false };
    return null;
  }
  // 切到某个阶段（-1 全景 / 0..3 特写），做缓动过渡；目标值每帧重算 → 面板开合/手动缩放即时生效
  function camTo(stage, dur) {
    if (typeof stage !== 'number') return;
    var fromStage = G.camStage;
    G.camAnim = { fromStage: fromStage, t: 0, dur: Math.max(0.01, dur) };
    G.camStage = stage;
    if (venNow()) G.camAnim.venFrom = venStationKey(fromStage);
    if (orbitAnimCar()) {
      var oi = orbitPairFor(fromStage, stage);
      if (oi && WASH.ORBIT.ANIM_DUR && WASH.ORBIT.ANIM_DUR[oi.key]) {
        G.camAnim.orbit = oi;
        G.camAnim.dur = WASH.ORBIT.ANIM_DUR[oi.key];
      }
    }
  }
  function updateCam(dt) {
    CAM_AX = scW() / 2;
    var a = G.camAnim;
    if (a) a.t += dt;
    var e = a ? easeInOut(Math.min(1, a.t / a.dur)) : 1;
    var to = camAt(G.camStage);
    if (!a) { G.cam.x = to.x; G.cam.y = to.y; G.cam.z = to.z; return; }
    var from = camAt(a.fromStage);
    G.cam.x = from.x + (to.x - from.x) * e;
    G.cam.y = from.y + (to.y - from.y) * e;
    G.cam.z = from.z + (to.z - from.z) * e;
    if (a.t >= a.dur) G.camAnim = null;
  }
  // 兼容旧调用（stageCam 也返回当前参数）
  function stageCam(i) { return camAt(i); }

  /* ==================== 章节 / 升级辅助 ==================== */
  function chapters() { return CFG.chapters; }
  function curChapter() { return CFG.chapters[Math.min(G.chapter, CFG.chapters.length - 1)]; }
  function chapterTarget() { var c = curChapter(); return c.abs ? c.abs : G.chapterBase + c.target; }
  function vehicleById(id) {
    for (var i = 0; i < CFG.vehicles.length; i++) if (CFG.vehicles[i].id === id) return CFG.vehicles[i];
    return CFG.vehicles[0];
  }
  function upgradeById(id) {
    for (var i = 0; i < CFG.upgrades.length; i++) if (CFG.upgrades[i].id === id) return CFG.upgrades[i];
    return null;
  }
  // ===== M7：工具 =====
  function toolById(id) {
    var arr = CFG.tools || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return arr[0];
  }
  function curTool() { return toolById(G.tool); }
  function toolUnlocked(id) { return !!(G.toolsOwned && G.toolsOwned[id]); }
  function stageDirtType(stageIdx) {
    var arr = CFG.stageDirt || ['dry', 'wet', 'sticky', 'dust'];
    return arr[Math.max(0, Math.min(arr.length - 1, stageIdx))];
  }
  function toolEff(tool, dirtType) {
    var e = tool && tool.eff && tool.eff[dirtType];
    return typeof e === 'number' ? e : 1;
  }
  // 面板页签：第 1 页 = 第 1 章升级；第 2 章起多出第 2 页；第 3 章起多出第 3 页
  function panelTabs() {
    var tabs = [{ label: '基础设备', ids: ['gun', 'sponge', 'towel', 'sign'] }];
    if (G.chapter >= 1) tabs.push({ label: '2章·进阶', ids: ['pot', 'wax', 'auto', 'renov'] });
    if (G.chapter >= 2) tabs.push({ label: '3章·车队', ids: ['brush', 'conv', 'member', 'force'] });
    if (G.chapter >= 3) tabs.push({ label: '4章·贵客', ids: ['chain'] });
    if (G.chapter >= 4) tabs.push({ label: '5章·海空', ids: ['tunnel'] });
    tabs.push({ label: '老板技能', skill: true, ids: [] });
    return tabs;
  }
  function curTab() { var t = panelTabs(); return t[Math.min(G.page, t.length - 1)]; }

  /* ==================== 公式（与设计文档一致） ==================== */
  // 店铺专属加成：老王 小费 +10% → 乘进全局倍率；阿珠 完美奖励 +15% → 乘进车蜡倍率；海风 面包车/SUV 权重 ×2.5
  function storeTip() { return store().tip || 0; }
  function storeWax() { return store().wax || 0; }
  function storeHeavyW() { return store().heavyW || 1; }
  // ===== 技能树辅助 =====
  function skillById(id) {
    var arr = CFG.skills || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  function skillLv(id) { return (G.skills && G.skills[id]) || 0; }
  function skillCost(s) { return s.tier; }          // 每级消耗技能点：T1=1 / T2=2 / T3=3
  function skillMaxed(s) { return skillLv(s.id) >= s.max; }
  function starMult() { return Math.pow((CFG.rebirth && CFG.rebirth.starMult) || 2, G.stars || 0); }
  function skillTipMult() { return (1 + 0.06 * skillLv('eloquence') + 0.10 * skillLv('goldsign')); }
  function masteryMult(vehId) {
    var n = (G.vehCounts && G.vehCounts[vehId]) || 0, arr = CFG.mastery || [], m = 1;
    for (var i = 0; i < arr.length; i++) if (n >= arr[i].n) m = arr[i].m;
    return m;
  }
  function gMult() { return (1 + 0.08 * G.L.sign) * (1 + 0.12 * G.L.renov) * (1 + 0.15 * G.L.member) * (1 + 0.20 * G.L.chain) * (1 + storeTip()) * skillTipMult() * starMult(); }
  function singleMult() { return 1 + 0.15 * G.L.sponge; }
  function settleMult() { return 1 + 0.15 * G.L.towel; }
  function manualSpeed() { return 1.0 * (1 + 0.20 * G.L.gun) * (1 + 0.10 * skillLv('dexterity') + 0.20 * skillLv('master')); }
  function waxMult() { return (1 + 0.20 * G.L.wax) * (1 + storeWax()) * (1 + 0.15 * skillLv('precision')); }
  // 清洗力度：手动擦除力度 +15%/级；不拿手的污渍（契合 <1）每级少扣 10% 差距（弱项补强）
  function forceMult() { return 1 + 0.15 * G.L.force; }
  function toolEffForce(tool, dirtType) {
    var e = toolEff(tool, dirtType);
    if (e < 1) e = 1 - (1 - e) * Math.max(0, 1 - 0.10 * G.L.force);
    return e;
  }
  function autoRate() { return (0.5 * G.L.auto + 0.4 * G.L.pot + 2.5 * G.L.brush + 6 * G.L.tunnel) * (1 + 0.10 * skillLv('apprentice') + 0.15 * skillLv('brushcare') + 0.25 * skillLv('unmanned')); }   // 自动擦除（块/秒），滚刷 +2.5/级，隧道洗车机 +6/级
  // 传送带：每级减少来车间隔 0.08 秒，最多 23 级，最低 0.20 秒
  function carGap() { return Math.max(0.20, CFG.CAR_GAP - 0.08 * Math.min(23, G.L.conv)); }
  function enterTime() { return CFG.ENTER_T * Math.max(0.3, 1 - 0.10 * skillLv('convspeed')); }
  function leaveTime() { return CFG.LEAVE_T * Math.max(0.3, 1 - 0.10 * skillLv('convspeed')); }
  function upgradeLevel(u) { return u.max ? Math.min(u.max, G.L[u.id]) : G.L[u.id]; }
  function upgradeCost(u) { return Math.round(u.base * Math.pow(2, upgradeLevel(u)) * Math.max(0.5, 1 - 0.04 * skillLv('thrift'))); }
  function upgradeMaxed(u) { return !!u.max && G.L[u.id] >= u.max; }
  // ===== 老板等级 =====
  function xpNeed(lv) { var b = CFG.boss || { xpBase: 30, xpPow: 1.18 }; return Math.round(b.xpBase * Math.pow(b.xpPow, Math.max(0, lv - 1))); }
  function vehNo(veh) {
    for (var i = 0; i < CFG.vehicles.length; i++) if (CFG.vehicles[i].id === veh.id) return i + 1;
    return 1;
  }
  function xpGainFor(veh) { return Math.max(1, Math.round((veh.xp || vehNo(veh)) * (1 + 0.15 * skillLv('regulars')))); }
  function addXp(n) {
    G.xp += n;
    var leveled = 0;
    while (G.xp >= xpNeed(G.lv)) { G.xp -= xpNeed(G.lv); G.lv++; G.sp++; leveled++; }
    if (leveled > 0) {
      SFX.buy();
      G.pops.push({ x: scW() / 2, y: 330, vy: -42, life: 1.6, max: 1.6, tag: true, text: '老板升到 Lv.' + G.lv + ' · 技能点 +' + leveled, size: 38, color: '#ffd25a' });
    }
    return leveled;
  }
  function fmtInt(n) { return Math.max(0, Math.floor(n)).toLocaleString('en-US'); }
  function fmtAmt(n) {
    if (n < 10) return (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');
    return Math.round(n).toLocaleString('en-US');
  }

  /* ==================== 污渍像素统计（进度唯一来源，连续污渍贴图 → 擦多少走多少） ==================== */
  function measureStage(st) {
    var c = st.mud.canvas, sc = st.stat;
    var sw = sc.w, sh = sc.h, sx = sc.sx, sy = sc.sy;
    sc.ctx.clearRect(0, 0, sw, sh);
    sc.ctx.drawImage(c, 0, 0, sw, sh);
    var data = sc.ctx.getImageData(0, 0, sw, sh).data;
    var nb = st.blocks.length;
    var counts = st.countLeft;
    for (var i = 0; i < nb; i++) counts[i] = 0;
    var total = 0;
    var bestMap = sc.best;
    if (bestMap) {
      // 预计算的最近泥块查表（泥块位置初始化后不再变化）：去掉每像素 × 泥块数的距离循环
      for (var py = 0; py < sh; py++) {
        var row = py * sw;
        for (var px = 0; px < sw; px++) {
          var idx = row + px;
          if (data[idx * 4 + 3] > 26) { counts[bestMap[idx]]++; total++; }
        }
      }
      return total;
    }
    var bx = [], by = [];
    for (i = 0; i < nb; i++) { bx.push(st.blocks[i].tx); by.push(st.blocks[i].ty); }
    for (var py2 = 0; py2 < sh; py2++) {
      var my = (py2 + 0.5) * sy;
      for (var px2 = 0; px2 < sw; px2++) {
        if (data[(py2 * sw + px2) * 4 + 3] > 26) {
          var mx = (px2 + 0.5) * sx;
          var best = 0, bd = 1e18;
          for (var j = 0; j < nb; j++) {
            var dx = mx - bx[j], dy = my - by[j];
            var d = dx * dx + dy * dy;
            if (d < bd) { bd = d; best = j; }
          }
          counts[best]++; total++;
        }
      }
    }
    return total;
  }

  // 计算每个泥块在污渍贴图上的坐标（用于 Voronoi 分块计数、金块位置、溅射擦除）
  function prepStageBlocks(st) {
    var mud = st.mud;
    for (var i = 0; i < st.blocks.length; i++) {
      var b = st.blocks[i];
      b.tx = b.x / mud.K + mud.ax;
      b.ty = b.y / mud.K + mud.ay;
    }
  }

  function initStageStats(st) {
    prepStageBlocks(st);
    var c = st.mud.canvas;
    var k = CFG.STAT_K;
    var sw = Math.max(8, Math.ceil(c.width / k)), sh = Math.max(8, Math.ceil(c.height / k));
    var sc = document.createElement('canvas');
    sc.width = sw; sc.height = sh;
    var stat = { w: sw, h: sh, ctx: sc.getContext('2d'), sx: c.width / sw, sy: c.height / sh };
    // 每个采样格归属最近的泥块（只算一次，后续 measureStage 直接查表）
    var nb = st.blocks.length, bestMap = null;
    if (nb > 0 && nb <= 255) {
      bestMap = new Uint8Array(sw * sh);
      for (var py = 0; py < sh; py++) {
        var my = (py + 0.5) * stat.sy;
        for (var px = 0; px < sw; px++) {
          var mx = (px + 0.5) * stat.sx;
          var best = 0, bd = 1e18;
          for (var j = 0; j < nb; j++) {
            var dx = mx - st.blocks[j].tx, dy = my - st.blocks[j].ty;
            var d = dx * dx + dy * dy;
            if (d < bd) { bd = d; best = j; }
          }
          bestMap[py * sw + px] = best;
        }
      }
    }
    stat.best = bestMap;
    st.stat = stat;
    st.countLeft = new Array(st.blocks.length);
    st.countInit = new Array(st.blocks.length);
    st.left = measureStage(st);
    st._statVer = st.mud.ver;
    st.dirty0 = st.left;
    for (var i = 0; i < st.blocks.length; i++) st.countInit[i] = st.countLeft[i];
    st.clean = 0;
    st.done = false; st.wiped = false;
  }

  function updateStats(car) {
    var totLeft = 0, totInit = 0;
    for (var si = 0; si < car.stages.length; si++) {
      var st = car.stages[si];
      if (!st.mud) continue;
      totInit += st.dirty0;
      if (st.wiped) continue;
      // 只重算污渍实际变化过的阶段（擦除会增加 mud.ver），其余沿用上次结果，避免每次统计都 4 段全量 getImageData
      if (st._statVer === st.mud.ver && st.left !== undefined) { totLeft += st.left; continue; }
      st._statVer = st.mud.ver;
      var left = measureStage(st);
      st.left = left;
      totLeft += left;
      st.clean = st.dirty0 > 0 ? Math.max(0, Math.min(1, 1 - left / st.dirty0)) : 1;
      // 单块到账：这块覆盖的脏像素基本擦净（≤ 3% 或剩 ≤2 个采样点）即算洗净
      for (var bi = 0; bi < st.blocks.length; bi++) {
        var b = st.blocks[bi];
        if (!b.paid && st.countInit[bi] > 2 && st.countLeft[bi] <= Math.max(2, st.countInit[bi] * 0.03)) {
          b.paid = true;
          onBlockCleared(car, st, b);
        }
      }
      // 部位收尾：剩余脏污 ≤ 0.8% 时自动算洗净（避免找 1 像素）
      if (st.dirty0 > 0 && left / st.dirty0 <= 0.008) {
        st.left = 0; st.clean = 1;
        for (var bj = 0; bj < st.blocks.length; bj++) {
          if (!st.blocks[bj].paid) { st.blocks[bj].paid = true; onBlockCleared(car, st, st.blocks[bj]); }
        }
      }
    }
    car.clean = totInit > 0 ? Math.max(0, Math.min(1, 1 - totLeft / totInit)) : 1;
  }

  // 加权随机：海风洗车行让面包车 / SUV / 大卡车（heavy）权重 ×2.5（storeHeavyW），其余车权重 1
  function pickWeighted(list) {
    var ws = [], wsum = 0;
    for (var w = 0; w < list.length; w++) {
      var id = list[w].id;
      var hv = id === 'van' || id === 'suv' || id === 'truck';
      var wt = hv ? storeHeavyW() : 1;
      ws.push(wt); wsum += wt;
    }
    var roll = Math.random() * wsum, acc = 0;
    for (var q = 0; q < list.length; q++) { acc += ws[q]; if (roll < acc) return list[q]; }
    return list[list.length - 1];
  }

  /* ==================== 车辆与清洗 ==================== */
  // 按当前章节车型池加权随机挑一辆（不做加载）
  function chooseNextVeh() {
    var ids = curChapter().vehicles, list = [];
    for (var n = 0; n < ids.length; n++) list.push(vehicleById(ids[n]));
    return pickWeighted(list);
  }

  function spawnCar() {
    var veh = null, isBossCar = false;
    if (G.bossActive && !G.bossDone) { veh = vehicleById('boss'); isBossCar = true; }
    else if (window.WASH_FORCE_VEH) {
      var ids = curChapter().vehicles, list = [];
      for (var n = 0; n < ids.length; n++) list.push(vehicleById(ids[n]));
      for (var f = 0; f < list.length; f++) if (list[f].id === window.WASH_FORCE_VEH) veh = list[f];
      if (!veh) veh = vehicleById(window.WASH_FORCE_VEH);   // 截图/自检用：允许强指定非本章车型
      isBossCar = !!(veh && veh.id === 'boss');
    }
    if (!veh && G.nextVehId) veh = vehicleById(G.nextVehId);   // 用收工时提前挑好并预载的那辆
    G.nextVehId = null;
    if (!veh) veh = chooseNextVeh();
    kickCar(veh.id);   // 按需下载：方案 B 只拉这辆车的底图 + 5 站位 clean/dirty；旧素材走 WASH.KICK
    G.venLastVenue = WASH.VEN ? WASH.VEN.venueFor(veh.id, G.shop) : null;
    G.venLastCid = veh.id;
    // ---- 第 6 章终局 BOSS「巨无霸」：不享受贵客加成、自动设备无效；每阶段泥层由 buildBossPhaseStages 生成 ----
    if (isBossCar) {
      var bb = CFG.bigBoss || { phases: 3 };
      G.car = {
        veh: veh, boss: true, phase: 0, phases: bb.phases || 3, stages: [],
        x: CFG.CAR_X + 660, y: CFG.FLOOR_Y,
        clean: 0, settled: false, perfect: false,
        gain: 0, bonus: 0, vip: false,
        dirtReady: false, dirtWait: 0, q34Dirt: null
      };
      buildBossPhaseStages(G.car);
      G.orbitLastId = veh.id;
      SFX.vip();
      G.pops.push({ x: scW() / 2, y: 300, vy: -38, life: 1.8, max: 1.8, tag: true, text: '★ 终局订单 · 巨无霸登场！', size: 42, color: '#ffbe2e' });
      G.state = 'enter'; G.stateT = 0;
      G.stage = 0; G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0;
      G.camStage = -1; G.camAnim = null; G.cam = fullView();
      return;
    }
    // 每 6 辆车来一位「贵客包场」（收益 ×3，金泥块概率也翻倍），用来给节奏加一点惊喜
    var isVip = (G.carsWashed + 1) % 6 === 0;
    var goldChance = isVip ? 0.28 : 0.12;   // 每个部位出现金泥块的概率（4 个部位 → 平均约 0.5 块 / 贵客约 1.1 块）
    var defs = WASH.STAGES[veh.id];
    var stages = [];
    for (var i = 0; i < defs.length; i++) {
      var def = defs[i];
      var blocks = scaleBlocks(WASH.makeBlocks(def.area, def.count, goldChance), veh.id);
      // 污渍改为预烘焙贴图（对应部位机位）：贴图下载完后由 ensureCarDirt 创建可擦除 canvas 并初始化统计
      var st = { def: def, name: def.name, blocks: blocks, mud: null, stat: null, left: 0, dirty0: 0, clean: 0, done: false, wiped: false, autoPos: 0, autoAcc: 0 };
      stages.push(st);
    }
    G.car = {
      veh: veh, stages: stages,
      x: CFG.CAR_X + 660, y: CFG.FLOOR_Y,
      clean: 0, settled: false, perfect: false,
      gain: 0, bonus: 0, vip: isVip,
      dirtReady: false, dirtWait: 0, q34Dirt: null
    };
    if (isVip) {
      SFX.vip();
      G.pops.push({ x: scW() / 2, y: 300, vy: -38, life: 1.5, max: 1.5, tag: true, text: '★ 贵客包场 · 收益 ×3', size: 42, color: '#ffbe2e' });
    }
    G.orbitLastId = veh.id;
    G.state = 'enter'; G.stateT = 0;
    G.stage = 0; G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0;
    G.camStage = -1; G.camAnim = null; G.cam = fullView();
  }

  // 真实比例：四段特写的泥块坐标/半径随车身一起乘 k（污渍 canvas 的换算系数 mud.K 也同乘 k，泥块始终贴在车身同一位置）
  function scaleBlocks(blocks, id) {
    var k = stageScale(id);
    if (k === 1) return blocks;
    for (var i = 0; i < blocks.length; i++) { blocks[i].x *= k; blocks[i].y *= k; blocks[i].r *= k; }
    return blocks;
  }
  // 巨无霸：生成某一阶段的 4 段泥块（每段 10 块 × 4 段 = 40 块）；进入下一阶段时重新调用即可刷新整台泥层
  function buildBossPhaseStages(car) {
    var defs = WASH.STAGES[car.veh.id];
    var goldChance = (CFG.bigBoss && CFG.bigBoss.goldChance) || 0.10;
    var stages = [];
    for (var i = 0; i < defs.length; i++) {
      var def = defs[i];
      var blocks = scaleBlocks(WASH.makeBlocks(def.area, def.count, goldChance), car.veh.id);
      stages.push({ def: def, name: def.name, blocks: blocks, mud: null, stat: null, left: 0, dirty0: 0, clean: 0, done: false, wiped: false, autoPos: 0, autoAcc: 0 });
    }
    car.stages = stages;
    car.dirtReady = false; car.dirtWait = 0;
  }

  // 污渍贴图就绪后：为四个部位创建可擦除 canvas、初始化统计；全部就绪标记 car.dirtReady
  function ensureCarDirt(car, force) {
    if (!car || car.dirtReady) return true;
    var id = car.veh.id, keys = WASH.STAGE_VIEW_KEYS;
    // 方案 B：污渍层直接由该站位 dirty 贴图对齐到底图坐标系（1200×900，K=1，ax/ay=bg.ox/oy）
    var vn = venNow(), V = WASH.VEN;
    if (vn && V && V.has(vn.venue, id)) {
      if (!force && !V.readyForWash(vn.venue, id)) return false;
      for (var vi = 0; vi < car.stages.length && vi < keys.length; vi++) {
        var vst = car.stages[vi];
        if (vst.mud) continue;
        vst.mud = V.createMud(vn.venue, id, keys[vi], !!force);
        if (!vst.mud) return false;
        if (!force && car.boss) { WASH.boostDirt(vst.mud, 2); if (car.phase > 0) WASH.flipDirt(vst.mud, car.phase); }
        // M16r2：plate 的 dirty 贴图是整车污渍，按阶段裁到本阶段区域（车头/侧面/顶部/车尾），避免四段重复洗同一块车身
        if (!force && WASH.maskPlateStageDirt) WASH.maskPlateStageDirt(vst.mud, vi);
        if (!force) WASH.spreadBlocksOnDirt(vst.mud, vst.blocks);
        WASH.paintGoldDirt(vst.mud, vst.blocks);
        initStageStats(vst);
      }
      car.dirtReady = true;
      updateStats(car);
      return true;
    }
    if (!WASH.IS_DIRT_READY(id) && !force) return false;
    // 等 4 张机位车身图也加载完，才能用车身轮廓给污渍做蒙版（兜底空白层不等）
    if (!force && WASH.IS_SIL_READY && !WASH.IS_SIL_READY(id)) return false;
    for (var i = 0; i < car.stages.length && i < keys.length; i++) {
      var st = car.stages[i];
      if (st.mud) continue;
      st.mud = force ? WASH.createBlankDirt(id, keys[i]) : WASH.createDirt(id, keys[i]);
      if (!st.mud) return false;
      // 巨无霸：泥层先加浓（深色木铜车身更醒目），第 2/3 阶段再把泥层镜像 / 翻转，像新糊上去的一层泥（区域蒙版 + 轮廓蒙版随后照常对齐）
      if (!force && car.boss) { WASH.boostDirt(st.mud, 2); if (car.phase > 0) WASH.flipDirt(st.mud, car.phase); }
      if (!force) { WASH.maskStageDirt(st.mud, i, id); WASH.spreadBlocksOnDirt(st.mud, st.blocks); }
      WASH.paintGoldDirt(st.mud, st.blocks);
      initStageStats(st);
    }
    if (!car.q34Dirt) {
      car.q34Dirt = force ? WASH.createBlankDirt(id, 'q34') : WASH.createDirt(id, 'q34');
      if (!force && car.boss && car.q34Dirt) WASH.boostDirt(car.q34Dirt, 2);
    }
    car.dirtReady = true;
    updateStats(car);
    return true;
  }

  // 特写刷子屏幕大小恒定：世界半径 = 工具屏幕半径 / zoom
  function brushWorldR() { return curTool().R / G.cam.z; }

  function cleanStep(dt) {
    var car = G.car;
    if (!car || car.settled || G.stagePhase !== 'work') return;
    var st = car.stages[G.stage];
    if (!st || !st.mud || st.wiped) return;

    // 手指在屏幕上的位置换算成车身世界坐标
    var w = toWorld(G.pointer.x, G.pointer.y);
    var lx = w.x - car.x, ly = w.y - car.y;
    var tool = curTool();
    var R = tool.R / G.cam.z;
    var eff = toolEffForce(tool, stageDirtType(G.stage));
    var a = Math.min(1, dt * CFG.ERASE_RATE * manualSpeed() * tool.power * eff * forceMult());
    WASH.eraseDirt(st.mud, lx, ly, R, a);

    // 水花 / 泡沫粒子（屏幕坐标，按工具变化颜色质感）
    var n = tool.id === 'rag' || tool.id === 'sponge' ? (Math.random() < 0.75 ? 1 : 2) : (Math.random() < 0.7 ? 2 : 3);
    var isDryTool = tool.id === 'rag' || tool.id === 'sponge';
    for (var p = 0; p < n; p++) {
      var ang = Math.random() * Math.PI * 2;
      var sp = isDryTool ? (24 + Math.random() * 70) : (60 + Math.random() * 190);
      var cols = tool.id === 'sponge' ? ['#ffffff', '#ffe9a8', '#fff3d6']
        : (tool.id === 'rag' ? ['#d9d0ff', '#ffffff', '#8c6239'] : ['#ffffff', '#aee4ff', '#7fd4ff']);
      G.parts.push({
        x: G.pointer.x, y: G.pointer.y,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - (isDryTool ? 80 : 140),
        life: 0.28 + Math.random() * 0.22, max: 0.5,
        r: (isDryTool ? 3 : 2.2) + Math.random() * (isDryTool ? 3.5 : 3.2), screen: true,
        c: cols[p % cols.length]
      });
    }
  }

  // 自动清洗（学徒 / 泡沫喷壶 / 自动滚刷）：在污渍贴图上按蛇形网格整面扫掠，rate 单位 = 块/秒
  // 全阶段共 SWEEP_N 个扫掠点，按 rate × SWEEP_N / 块数 的节奏推进 → 与旧版「每块 1/rate 秒」耗时一致
  var SWEEP_SP = 44, SWEEP_COLS = 19, SWEEP_ROWS = 14, SWEEP_N = SWEEP_COLS * SWEEP_ROWS;
  function sweepPoint(idx) {
    var row = Math.floor(idx / SWEEP_COLS), col = idx % SWEEP_COLS;
    if (row % 2 === 1) col = SWEEP_COLS - 1 - col;
    return { x: 22 + col * SWEEP_SP, y: 22 + row * SWEEP_SP };
  }
  function autoClean(dt) {
    var car = G.car;
    if (!car || car.settled || G.state !== 'wash' || G.stagePhase !== 'work') return;
    if (car.boss) return;   // 巨无霸：禁用全部自动设备，只能手动擦
    var rate = autoRate();
    if (rate <= 0) return;
    var st = car.stages[G.stage];
    if (!st || !st.mud || st.wiped) return;
    if (st.autoPos === undefined) { st.autoPos = 0; st.autoAcc = 0; }
    if (st.autoPos >= SWEEP_N) return;
    var perBlock = Math.max(1, st.blocks.length);
    st.autoAcc += dt * rate * SWEEP_N / perBlock;
    var guard = 0;
    while (st.autoAcc >= 1 && st.autoPos < SWEEP_N && guard < 48) {
      st.autoAcc -= 1; guard++;
      var gp = sweepPoint(st.autoPos++);
      // 污渍 canvas 不一定是 825×625（方案 B 为 1200×900 底图坐标系）：按比例映射扫掠点与半径
      var mwA = st.mud.canvas.width, mhA = st.mud.canvas.height;
      var gx = gp.x * mwA / 825, gy = gp.y * mhA / 625;
      WASH.eraseDirtTex(st.mud, gx, gy, 70 * Math.max(mwA / 825, mhA / 625), 1);
      // 自动喷淋水泡（节流生成）
      G.autoT += 0.02;
      if (G.autoT >= 0.08) {
        G.autoT = 0;
        var mud = st.mud;
        var lx = (gx - mud.ax) * mud.K, ly = (gy - mud.ay) * mud.K;
        var sp = toScreen(car.x + lx, car.y + ly);
        G.parts.push({
          x: sp.x + (Math.random() - 0.5) * 34, y: sp.y + (Math.random() - 0.5) * 26,
          vx: (Math.random() - 0.5) * 60, vy: -50 - Math.random() * 70,
          life: 0.45, max: 0.45, r: 4 + Math.random() * 5, screen: true,
          c: Math.random() < 0.5 ? '#ffffff' : '#9adcff'
        });
      }
    }
  }

  function onBlockCleared(car, st, b) {
    var mst = masteryMult(car.veh.id);
    var amount = car.veh.B * 0.5 / car.veh.m * singleMult() * gMult() * mst;
    if (b.gold) amount *= 4;                 // 金泥块：单块收益 ×4
    if (car.vip) amount *= 3;                // 贵客包场：整车收益 ×3
    G.money += amount; G.cum += amount;
    var bm0 = (st.mud && st.mud.orb && WASH.ORBIT) ? WASH.ORBIT.mapLocal(st.mud, b.x, b.y) : b;
    var sp = toScreen(car.x + bm0.x, car.y + bm0.y - 12);
    G.pops.push({
      x: Math.max(70, Math.min(scW() - 70, sp.x)), y: Math.max(CFG.HUD_H + 60, Math.min(H - 70, sp.y)),
      vy: -95, life: b.gold ? 1.15 : 0.95, max: b.gold ? 1.15 : 0.95,
      text: (b.gold ? '金泥 +¥' : '+¥') + fmtAmt(amount), size: b.gold ? 40 : 32, color: b.gold ? '#ffcf3f' : T.yellow
    });
    // 泥点飞溅（世界坐标）
    for (var i = 0; i < 12; i++) {
      var a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 220;
      G.parts.push({
        x: car.x + bm0.x, y: car.y + bm0.y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120,
        life: 0.35 + Math.random() * 0.3, max: 0.6,
        r: 3 + Math.random() * 4.5, ink: true,
        c: ['#8c6239', '#a3744a', '#6f4a28', '#b98a5a'][i % 4]
      });
    }
    if (b.gold) {
      for (var gi = 0; gi < 10; gi++) {
        var ga = Math.random() * Math.PI * 2, gs = 110 + Math.random() * 200;
        G.parts.push({
          x: car.x + b.x, y: car.y + b.y,
          vx: Math.cos(ga) * gs, vy: Math.sin(ga) * gs - 100,
          life: 0.55 + Math.random() * 0.25, max: 0.8,
          r: 6 + Math.random() * 4, star: true,
          c: gi % 2 ? '#ffe066' : '#fffbe0'
        });
      }
      SFX.gold();
    } else {
      SFX.coin();
    }
    // 技能「擦除溅射」：按概率连擦同部位相邻 1 块（金泥也会被顺带触发，不递归溅射）
    if (!b._bounced && skillLv('splash') > 0 && Math.random() < 0.05 * skillLv('splash')) {
      var cand = null, bestD = 1e18;
      for (var bi = 0; bi < st.blocks.length; bi++) {
        var ob = st.blocks[bi];
        if (ob.paid) continue;
        var dd = Math.hypot(ob.x - b.x, ob.y - b.y);
        if (dd < bestD) { bestD = dd; cand = ob; }
      }
      if (cand) {
        cand.paid = true; cand._bounced = true;
        if (st.mud && cand.tx !== undefined) WASH.eraseDirtTex(st.mud, cand.tx, cand.ty, cand.r / st.mud.K * 1.25 + 16, 1);
        onBlockCleared(car, st, cand);
      }
    }
    checkChapter();
    saveGame();
  }

  function stageDoneFx(car, st) {
    var cx = 0, cy = 0;
    for (var i = 0; i < st.blocks.length; i++) { cx += car.x + st.blocks[i].x; cy += car.y + st.blocks[i].y; }
    cx /= st.blocks.length; cy /= st.blocks.length;
    var sp = toScreen(cx, cy);
    G.pops.push({
      x: scW() / 2, y: 300, vy: -34, life: 1.2, max: 1.2, tag: true,
      text: '「' + st.def.name + '」洗净！', size: 44, color: '#ffd25a'
    });
    for (var k = 0; k < 8; k++) {
      var a = Math.PI * 2 * k / 8, v = 130 + Math.random() * 90;
      G.parts.push({
        x: sp.x, y: sp.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
        life: 0.55, max: 0.55, r: 9 + Math.random() * 5,
        star: true, screen: true, c: k % 2 ? '#ffd25a' : '#fff3d6'
      });
    }
    SFX.stage();
  }

  // 巨无霸：当前阶段 4 段全部洗完 → 刷新整台泥层进入下一阶段（不结算，阶段间连单块收益照常到账）
  function nextBossPhase(car) {
    car.phase++;
    car.clean = 0;
    buildBossPhaseStages(car);
    G.stage = 0; G.chipPopT = 0;
    G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0;
    G.pointer.down = false; SFX.spray(false);
    camTo(0, CFG.CAM_INTRO_T);
    SFX.chapter();
    G.pops.push({ x: scW() / 2, y: 300, vy: -34, life: 1.6, max: 1.6, tag: true, text: '巨无霸 · 第 ' + (car.phase + 1) + ' 阶段！', size: 44, color: '#ffd25a' });
  }

  function settle(perfect) {
    var car = G.car;
    if (!car || car.settled) return;
    var g = gMult(), B = car.veh.B;
    var vipM = car.vip ? 3 : 1;
    var mst = masteryMult(car.veh.id);        // 车型熟练度加成
    var remain = B * 0.5 * settleMult() * g * vipM * mst;
    var bonus = perfect ? B * 0.30 * waxMult() * g * vipM * mst : 0;
    var gain = remain + bonus;
    G.money += gain; G.cum += gain;
    car.settled = true; car.perfect = perfect;
    car.gain = gain; car.bonus = bonus;
    G.carsWashed++;
    // 车型熟练度计数（跨周目保留）
    G.vehCounts[car.veh.id] = (G.vehCounts[car.veh.id] || 0) + 1;
    // 老板经验（车型编号 × 熟客技能加成）
    var xg = xpGainFor(car.veh);
    car.xpGain = xg;
    addXp(xg);
    G.state = 'settled'; G.stateT = 0;
    G.pointer.down = false;
    SFX.spray(false);
    if (G.camStage !== -1 || G.camAnim) camTo(-1, 0.38);
    var sp = toScreen(car.x, car.y - 180);
    G.pops.push({
      x: sp.x, y: Math.max(360, sp.y), vy: -70, life: 1.2, max: 1.2,
      text: '+¥' + fmtAmt(gain), size: 46, color: T.yellow
    });
    SFX.settle(perfect);
    checkChapter();
    // 巨无霸收工 → 通关：解锁「洗车帝国」结局卡，点「继续自由经营」进入自由模式
    if (car.boss) {
      G.bossDone = true; G.bossActive = false; G.ending = true;
      G.chapterDone = false; G.bannerT = 0;
      setTimeout(function () { try { SFX.chapter(); } catch (e) {} }, 420);
    }
    // 等玩家点「下一辆」的空档：提前挑好下一辆并把它的整套贴图下完，点按钮时基本秒出
    G.nextVehId = chooseNextVeh().id;
    kickCar(G.nextVehId);
    // 提前把「带场地灯光的干净车精灵 + 空场景」拼好缓存，点「下一辆」时即刻可播
    if (WASH.VEN && WASH.VEN.turnAssets) { var tvenue = WASH.VEN.venueFor(car.veh.id, G.shop); if (WASH.VEN.has(tvenue, car.veh.id)) WASH.VEN.turnAssets(tvenue, car.veh.id); }
    saveGame();
  }

  function checkChapter() {
    // 第 6 章：达标横幅只触发一次——巨无霸订单进行中 / 已通关后不再重复弹
    if (G.chapter === CFG.chapters.length - 1 && (G.bossActive || G.bossDone)) return;
    if (!G.chapterDone && G.cum >= chapterTarget()) {
      G.chapterDone = true;
      G.bannerT = 0;
      G.bannerInT = 0;
      SFX.chapter();
    }
  }

  function nextChapterRect() { return { x: scW() / 2 - 150, y: H / 2 + 96, w: 300, h: 66 }; }
  // 通关结局卡：「继续自由经营 →」按钮
  function endingBtnRect() { return { x: scW() / 2 - 140, y: 500, w: 280, h: 64 }; }

  // 第 6 章：接过「巨无霸订单」→ 卷帘门落下 → 幕间牌「终局订单 · 巨无霸」→ 巨无霸进场
  function startBossOrder() {
    if (G.shutter.active || G.bossActive || G.bossDone) return;
    if (G.chapter !== CFG.chapters.length - 1 || !G.chapterDone) return;
    if (G.pointer.down) { G.pointer.down = false; SFX.spray(false); }
    G.shutter.active = true;
    G.shutter.phase = 'close';
    G.shutter.t = 0;
    G.shutter.kind = 'boss';
    G.shutter.to = 0;
    SFX.shutter();
  }

  function applyBossOrder() {
    G.bossActive = true;
    G.chapterDone = false;
    G.bannerT = 0;
    G.openBannerT = 0;
    G.car = null;
    G.nextVehId = null;
    G.orbitLastId = null;
    G.camStage = -1; G.camAnim = null; G.cam = fullView();
    G.parts.length = 0; G.pops.length = 0;
    G.state = 'gap'; G.stateT = 0; G.gapWait = 0;
    G.venLastVenue = WASH.VEN ? WASH.VEN.venueFor('boss', G.shop) : null;
    G.venLastCid = 'boss';
    if (G.venLastVenue && WASH.VEN) WASH.VEN.kick(G.venLastVenue, 'boss');
    kickCar('boss');   // 提前下载巨无霸的底图 + 10 张站位贴图
    saveGame();
  }

  // 前往下一章：卷帘门落下 → 幕间显示新章标题 → 卷帘门升起 → 新章开场横幅
  function startNextChapter() {
    if (G.shutter.active) return;
    if (!G.chapterDone || G.chapter >= CFG.chapters.length - 1) return;
    if (G.pointer.down) { G.pointer.down = false; SFX.spray(false); }
    G.shutter.active = true;
    G.shutter.phase = 'close';
    G.shutter.t = 0;
    G.shutter.kind = 'chapter';
    G.shutter.to = G.chapter + 1;
    SFX.shutter();
  }

  function applyNextChapter() {
    G.chapter = Math.min(CFG.chapters.length - 1, G.chapter + 1);
    G.chapterBase = G.cum;
    G.chapterDone = false;
    // 方案 B 章节 → 场地：第 1 章老王 → 第 4 章云湾依次对应 4 家小店（商店加成随店铺走；换店按钮仍可手动切）
    if (G.chapter >= 1) G.shop = Math.min(3, G.chapter);
    G.bannerT = 0;
    G.openBannerT = 3.2;
    G.page = 0;
    G.car = null;
    G.nextVehId = null;
    G.orbitLastId = null;
    G.camStage = -1; G.camAnim = null; G.cam = fullView();
    G.parts.length = 0; G.pops.length = 0;
    G.state = 'gap'; G.stateT = 0; G.gapWait = 0;
    idlePreloadChapter();
    saveGame();
  }
  // 空闲时预下载当前章节其余车型的「首屏三张」（q34 + front 机位 + front 污渍），
  // 不挡首屏，也不抢当前出场车的带宽；其余机位等该车真正出场时再下
  function idlePreloadChapter() {
    if (preloadTimer) clearTimeout(preloadTimer);
    preloadTimer = setTimeout(function () {
      preloadTimer = 0;
      var kl = WASH.KICK_LIGHT || WASH.KICK;
      var ids = curChapter().vehicles;
      for (var i = 0; i < ids.length; i++) {
        if (WASH.VEN) kickCar(ids[i], 'light');
        else if (kl) kl(ids[i]);
      }
    }, 1500);
  }
  var preloadTimer = 0;

  /* ==================== 多家洗车房：卷帘门切换 ==================== */
  function switchStore() {
    if (G.shutter.active) return;
    G.shutter.active = true;
    G.shutter.phase = 'close';
    G.shutter.t = 0;
    G.shutter.kind = 'store';
    G.shutter.to = (G.shop + 1) % CFG.stores.length;
    if (G.pointer.down) { G.pointer.down = false; SFX.spray(false); }
    SFX.shutter();
  }

  function easeInOut(p) { return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }

  /* ==================== 主循环 ==================== */
  function update(dt) {
    G.time += dt;
    if (G.bannerT > 0) G.bannerT -= dt;
    if (G.openBannerT > 0) G.openBannerT -= dt;

    if (G.shutter.active) {
      // 卷帘门切换中：暂停来车 / 擦洗 / 相机
      var sh = G.shutter;
      sh.t += dt;
      if (sh.phase === 'close' && sh.t >= CFG.SHUT_CLOSE) {
        sh.phase = 'hold'; sh.t = 0;
        if (sh.kind === 'chapter') applyNextChapter();
        else if (sh.kind === 'boss') applyBossOrder();
        else { G.shop = sh.to; G.orbitLastId = null; G.venLastVenue = null; G.venLastCid = null; if (WASH.VEN) { var svv = WASH.VEN.venueFor('sedanA', G.shop); if (WASH.VEN.hasVenue(svv)) { G.venLastVenue = svv; WASH.VEN.kick(svv, null, false); } } saveGame(); }
      } else if (sh.phase === 'hold' && sh.t >= CFG.SHUT_HOLD) {
        sh.phase = 'open'; sh.t = 0;
      } else if (sh.phase === 'open' && sh.t >= CFG.SHUT_OPEN) {
        sh.active = false;
      }
    } else {
      updateCam(dt);
      if (G.state === 'enter') {
        G.stateT += dt;
        var p = Math.min(1, G.stateT / enterTime());
        var e = 1 - Math.pow(1 - p, 3);
        G.car.x = CFG.CAR_X + 660 * (1 - e);
        if (p >= 1) {
          G.state = 'wash'; G.stateT = 0; G.car.x = CFG.CAR_X;
          G.stage = 0; G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0; G.chipPopT = 0;
          camTo(0, CFG.CAM_INTRO_T);
        }
      } else if (G.state === 'wash') {
        var car = G.car;
        // 污渍贴图未下载完时等待（约几十 KB/张）；超过 5 秒仍未就绪则用空白层兜底，避免卡流程
        // 开屏等待首车期间放宽到 20 秒：开屏动画会等首车贴图真正加载完再退场（见 index.html 的 __washBootHold）
        if (!car.dirtReady) {
          ensureCarDirt(car);
          if (!car.dirtReady) {
            car.dirtWait += dt;
            // plate 贴图会按镜像逐个兜底，慢网下别太早退回空白层（开屏期间最多等 45 秒由开屏兜底）
            var dirtLim = window.__washBootHold ? 60 : (car.boss ? 30 : 20);
            if (car.dirtWait > dirtLim) ensureCarDirt(car, true);
          }
        }
        if (G.stagePhase === 'intro' || G.stagePhase === 'toNext') {
          // 镜头推移中（+ 等污渍贴图就绪），到位后开始擦
          if (!G.camAnim && car.dirtReady) { G.stagePhase = 'work'; G.statAcc = 0; }
        } else if (G.stagePhase === 'work') {
          if (G.pointer.down) cleanStep(dt);
          if (autoRate() > 0) autoClean(dt);
          G.statAcc += dt;
          if (G.statAcc >= CFG.STAT_EVERY) { G.statAcc = 0; updateStats(car); }
          var st = car.stages[G.stage];
          if (st && st.mud && st.clean >= 0.999 && !st.done) {
            st.done = true; st.wiped = true; st.left = 0; st.clean = 1;
            WASH.clearDirt(st.mud);
            if (G.pointer.down) { G.pointer.down = false; SFX.spray(false); }
            G.stagePhase = 'stageDone'; G.stageT = 0;
            stageDoneFx(car, st);
            updateStats(car);
          }
        } else if (G.stagePhase === 'stageDone') {
          G.stageT += dt;
          if (G.stageT >= CFG.STAGE_DONE_HOLD) {
            if (G.stage < car.stages.length - 1) {
              G.stage++;
              G.chipPopT = 0;
              G.stagePhase = 'toNext';
              camTo(G.stage, CFG.CAM_NEXT_T);
            } else {
              G.stagePhase = 'finale'; G.stageT = 0;
              camTo(-1, CFG.CAM_BACK_T);
            }
          }
        } else if (G.stagePhase === 'finale') {
          G.stageT += dt;
          if (G.stageT >= CFG.CAM_BACK_T + 0.06 && !G.camAnim) {
            if (car.boss && car.phase < car.phases - 1) nextBossPhase(car);
            else settle(true);
          }
        }
      } else if (G.state === 'settled') {
        G.stateT += dt;
        // 收工后不再自动送车：停在这里等玩家点「下一辆」（见 drawBanners / onDown）
      } else if (G.state === 'leave') {
        G.stateT += dt;
        var q = Math.min(1, G.stateT / leaveTime());
        G.car.x = CFG.CAR_X + 720 * q * q;
        if (q >= 1) { G.car = null; G.state = 'gap'; G.stateT = 0; G.gapWait = CFG.NEXT_GAP_T || 1.0; }
      } else if (G.state === 'gap') {
        G.stateT += dt;
        var gwait = G.gapWait > 0 ? G.gapWait : carGap();
        if (G.stateT >= gwait) { G.gapWait = 0; spawnCar(); }
      }
    }

    // 粒子
    for (var i = G.parts.length - 1; i >= 0; i--) {
      var pt = G.parts[i];
      pt.life -= dt;
      if (pt.life <= 0) { G.parts.splice(i, 1); continue; }
      pt.vy += 520 * dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    }
    // 飘字
    for (var j = G.pops.length - 1; j >= 0; j--) {
      var pop = G.pops[j];
      pop.life -= dt;
      if (pop.life <= 0) { G.pops.splice(j, 1); continue; }
      pop.y += pop.vy * dt; pop.vy *= Math.max(0, 1 - 1.6 * dt);
    }
    // 卡片抖动 / 升级成功弹跳
    for (var k in G.cards) if (G.cards[k] > 0) G.cards[k] -= dt;
    for (var bk in G.bumps) if (G.bumps[bk] > 0) G.bumps[bk] -= dt;
    // 方案 A 动效计时
    if (G.tabAnim < 1) G.tabAnim = Math.min(1, G.tabAnim + dt / 0.22);
    if (G.toolPopT < 0.6) G.toolPopT = Math.min(0.6, G.toolPopT + dt);
    if (G.chipPopT < 0.45) G.chipPopT = Math.min(0.45, G.chipPopT + dt);
    if (G.bannerInT < 1) G.bannerInT = Math.min(1, G.bannerInT + dt);
    if (G.rebirthT < 1) G.rebirthT = Math.min(1, G.rebirthT + dt / 0.24);
    // 升级面板折叠/展开动画：缓出（先快后慢，约 0.25 秒）
    if (G.panelOpen !== G.panelTarget) {
      var pd = G.panelTarget - G.panelOpen;
      G.panelOpen += pd * Math.min(1, dt * 12);
      if (Math.abs(G.panelTarget - G.panelOpen) < 0.002) G.panelOpen = G.panelTarget;
    }
  }

  /* ==================== 布局辅助（横版 1334×750：左景 + 右侧可收起面板） ==================== */
  function pointIn(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  // 方案 A 通用动效辅助
  function easeOutCubic(p) { p = clamp(p, 0, 1); return 1 - Math.pow(1 - p, 3); }
  function easeOutBack(p) { p = clamp(p, 0, 1); var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); }
  function isPressed(r) { return G.uiDown && pointIn(G.pointer, r); }
  function bumpScale(key) {
    var t = G.bumps[key] || 0;
    if (t <= 0) return 1;
    var el = 0.3 - t;
    return 1 + 0.055 * Math.sin(el * 30) * (t / 0.3);
  }

  // ---- 右侧面板（展开宽 414：x 920..1334；收起宽 46：x 1288..1334）----
  function panelX() { return W - panelW(); }
  var PX = W - 394;       // 展开面板内容左边距（面板左缘 W-414 + 20；随自适应逻辑宽 W 变化）
  var PW = 374;           // 展开面板内容宽（面板右缘 W-20）
  var CARD_GAP = 12;
  function cardRect(i) {
    var cw = (PW - CARD_GAP) / 2, ch = 150;
    var col = i % 2, row = Math.floor(i / 2);
    return { x: PX + col * (cw + CARD_GAP), y: 182 + row * (ch + CARD_GAP), w: cw, h: ch };
  }
  // 页签行：一行铺满，最多 6 个（基础设备 / 2~5 章 / 技能）
  function tabRect(i, n) {
    var gap = 4, tw = (PW - gap * (n - 1)) / n;
    return { x: PX + i * (tw + gap), y: 138, w: tw, h: 34 };
  }
  // 技能卡片：3 列（手艺 / 机械 / 经营）× 4 行，与升级卡片区同高（182..494）
  function skillRect(i) {
    var gap = 6, cw = (PW - gap * 2) / 3, ch = (312 - gap * 3) / 4;
    var col = Math.floor(i / 4), row = i % 4;
    return { x: PX + col * (cw + gap), y: 182 + row * (ch + gap), w: cw, h: ch };
  }
  function respecRect() { return { x: PX, y: 506, w: PW, h: 36 }; }
  function rebirthRect() { return { x: PX + 96, y: 700, w: 116, h: 36 }; }
  function rebirthConfirmRect() { return { x: scW() / 2 + 17, y: 500, w: 250, h: 64 }; }
  function rebirthCancelRect() { return { x: scW() / 2 - 267, y: 500, w: 250, h: 64 }; }
  function settleButtonRect() { return { x: scW() / 2 - 150, y: 654, w: 300, h: 72 }; }
  // 收工后手动叫下一辆的按钮：平时在结算卡下方；通关横幅常驻时放到横幅下方
  function nextCarRect() {
    var lastBanner = G.chapterDone && G.bannerT <= 0 && !(G.chapter < CFG.chapters.length - 1);
    return { x: scW() / 2 - 124, y: lastBanner ? 636 : H / 2 + 118, w: 248, h: 60 };
  }
  function switchBtnRect() { return { x: W - 136, y: 16, w: 118, h: 60 }; }
  function resetBtnRect() { return { x: PX, y: 700, w: 84, h: 36 }; }
  function panelCollapseRect() { return { x: W - 130, y: 700, w: 114, h: 36 }; }
  // 收起后右侧竖条上的按钮：◂ 展开 + 两个页签小图标（设备 / 技能）
  function edgeToggleRect() { return { x: W - 46 + 4, y: 104, w: 38, h: 58 }; }
  function miniTabRect(i) { return { x: W - 46 + 4, y: 176 + i * 44, w: 38, h: 38 }; }
  // 收起后的缩放控件（右下角 − 100% ＋）
  function zoomCtlRect() { return { x: scW() - 14 - 164, y: 702, w: 164, h: 40 }; }
  function zoomMinusRect() { var r = zoomCtlRect(); return { x: r.x, y: r.y, w: 48, h: r.h }; }
  function zoomPlusRect() { var r = zoomCtlRect(); return { x: r.x + r.w - 48, y: r.y, w: 48, h: r.h }; }
  // 手持工具坞：面板底部 5 个横排
  function toolRect(i) {
    var w = (PW - 4 * 6) / 5, h = 66, gap = 6;
    return { x: PX + i * (w + gap), y: 570, w: w, h: h };
  }
  // 部位胶囊行（4 个部位 + 整车块）在场景区顶部居中
  var CHIP_W = 134, CHIP_H = 44, CHIP_GAP = 8, CAR_CHIP_W = 312;
  function chipsX0() { return (scW() - (CHIP_W * 4 + CHIP_GAP * 3 + CAR_CHIP_W + CHIP_GAP)) / 2; }
  function chipRect(i) {
    var x0 = chipsX0();
    if (i >= 4) return { x: x0 + 4 * (CHIP_W + CHIP_GAP), y: 104, w: CAR_CHIP_W, h: CHIP_H };
    return { x: x0 + i * (CHIP_W + CHIP_GAP), y: 104, w: CHIP_W, h: CHIP_H };
  }
  // 面板折叠/展开（0 收起 / 1 展开）
  function togglePanel() {
    G.panelTarget = G.panelTarget === 1 ? 0 : 1;
  }
  function lastTabIndex() { return panelTabs().length - 1; }

  /* ==================== 场景绘制（手绘卡通，世界坐标） ==================== */
  var WALL_BOT = 806;
  var FLOOR_TOP = 806;

  function drawBackdrop(p) {
    // 老王洗车房：3D 宽幅底图 + 前景微动效（吊灯层在 render 里画完车之后再叠）；其余分店 / 加载中走旧手绘
    if (G.shop === 0 && WASH.GW && WASH.GW.ready()) { WASH.GW.drawBack(ctx, G.time); return; }
    drawBackdropOld(p);
  }

  function drawBackdropOld(p) {
    // 兜底底色（镜头放大时露出的边缘区域也保持场景色）
    ctx.fillStyle = p.wallBot;
    ctx.fillRect(-700, CFG.HUD_H - 60, 2200, 900);
    ctx.fillStyle = p.floorA;
    ctx.fillRect(-700, FLOOR_TOP, 2200, 1000);

    ctx.fillStyle = p.wallTop;
    ctx.fillRect(-700, CFG.HUD_H - 60, 2200, FLOOR_TOP - CFG.HUD_H + 60);
    // 墙面渐变
    var wg = ctx.createLinearGradient(0, CFG.HUD_H, 0, FLOOR_TOP);
    wg.addColorStop(0, 'rgba(255,255,255,0.22)');
    wg.addColorStop(1, 'rgba(120,70,30,0.10)');
    ctx.fillStyle = wg; ctx.fillRect(-700, CFG.HUD_H - 60, 2200, FLOOR_TOP - CFG.HUD_H + 60);

    // 竖条纹墙纸
    ctx.fillStyle = p.stripe;
    for (var sx = -24; sx < W + 200; sx += 78) ctx.fillRect(sx, CFG.HUD_H - 60, 34, 714 - CFG.HUD_H + 60);

    // 吊灯暖光（光晕 + 光锥）
    ctx.save();
    var cone = ctx.createLinearGradient(0, 542, 0, FLOOR_TOP);
    cone.addColorStop(0, 'rgba(255,230,150,0.30)');
    cone.addColorStop(1, 'rgba(255,230,150,0.02)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(538, 544); ctx.lineTo(594, 544); ctx.lineTo(720, FLOOR_TOP); ctx.lineTo(420, FLOOR_TOP);
    ctx.closePath(); ctx.fill();
    var lg = ctx.createRadialGradient(566, 548, 4, 566, 548, 190);
    lg.addColorStop(0, 'rgba(255,232,150,0.75)');
    lg.addColorStop(0.4, 'rgba(255,226,130,0.28)');
    lg.addColorStop(1, 'rgba(255,226,130,0)');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.arc(566, 548, 190, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 墙裙（木护墙板）
    ctx.fillStyle = p.wainscot;
    ctx.fillRect(-700, 728, 2200, WALL_BOT - 728);
    ctx.save();
    ctx.strokeStyle = p.wainscotTop; ctx.lineWidth = 8; ctx.globalAlpha = 0.65;
    ctx.beginPath(); ctx.moveTo(-700, 742); ctx.lineTo(1500, 742); ctx.stroke();
    ctx.restore();
    for (var bx = -680 + 40; bx < W + 40; bx += 96) {
      T.line(ctx, bx, 730, bx, WALL_BOT - 4, 4.5, T.ink, 3);
    }
    T.box(ctx, -708, 714, 2216, 18, 8, p.wainscotTop, { lw: 5 });
    T.line(ctx, -708, WALL_BOT, W + 708, WALL_BOT, 7, T.ink, 3);

    // 地面（透视地砖：纵向线条向消失点收拢；向下多画几行供镜头放大时露出）
    var VPx = 375, VPy = 360, FB = 880;
    function px(xf, y) { return VPx + (xf - VPx) * (y - VPy) / (FB - VPy); }
    var rows = [FLOOR_TOP, 813, 823, 837, 856, 880, 915, 960, 1015, 1080];
    var cols = [];
    for (var cx0 = -530; cx0 <= 1300; cx0 += 113) cols.push(cx0);
    for (var r = 0; r < rows.length - 1; r++) {
      for (var k2 = 0; k2 < cols.length - 1; k2++) {
        var xa = cols[k2], xb = cols[k2 + 1];
        ctx.beginPath();
        ctx.moveTo(px(xa, rows[r]), rows[r]);
        ctx.lineTo(px(xb, rows[r]), rows[r]);
        ctx.lineTo(px(xb, rows[r + 1]), rows[r + 1]);
        ctx.lineTo(px(xa, rows[r + 1]), rows[r + 1]);
        ctx.closePath();
        ctx.fillStyle = (k2 + r) % 2 === 0 ? p.floorA : p.floorB;
        ctx.fill();
      }
    }
    ctx.save();
    ctx.strokeStyle = p.grid; ctx.globalAlpha = 0.55; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (var cc = 0; cc < cols.length; cc++) {
      ctx.beginPath(); ctx.moveTo(px(cols[cc], rows[0]), rows[0]); ctx.lineTo(px(cols[cc], rows[rows.length - 1]), rows[rows.length - 1]); ctx.stroke();
    }
    for (var rr2 = 0; rr2 < rows.length; rr2++) {
      ctx.beginPath(); ctx.moveTo(-700, rows[rr2]); ctx.lineTo(1500, rows[rr2]); ctx.stroke();
    }
    ctx.restore();

    // 水洼（反光）
    var pd = p.puddle;
    drawPuddle(218, 868, 88, 9, pd);
    drawPuddle(540, 866, 74, 8, pd);

    drawSignAndLamp(p);
    drawPoster(p);
    drawShelf(p);
    drawProps(p);
  }

  function drawPuddle(x, y, rx, ry, fill) {
    ctx.save();
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(53,35,26,0.55)'; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(x - rx * 0.25, y - 1, rx * 0.3, ry * 0.4, 0, Math.PI * 1.05, Math.PI * 1.75); ctx.stroke();
    ctx.restore();
  }

  function drawSignAndLamp(p) {
    // M10 横版 v2：镜头抬正后墙面可见顶部上移到世界 y≈476，墙饰再下移 14 以免被顶栏切掉
    T.line(ctx, 96, CFG.HUD_H, 118, 486, 5, T.ink, 3);
    T.line(ctx, 256, CFG.HUD_H, 236, 486, 5, T.ink, 3);
    ctx.save();
    ctx.translate(176, 522); ctx.rotate(-0.035); ctx.translate(-176, -522);
    T.box(ctx, 38, 484, 276, 88, 16, p.signBg, { lw: 7 });
    ctx.save();
    ctx.strokeStyle = p.signFg; ctx.globalAlpha = 0.75; ctx.lineWidth = 3;
    T.rr(ctx, 48, 490, 252, 64, 10); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = p.signFg; ctx.font = 'bold 42px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.name, 174, 523);
    T.disc(ctx, 54, 522, 5, p.signFg, 0);
    T.disc(ctx, 294, 522, 5, p.signFg, 0);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';

    T.line(ctx, 566, CFG.HUD_H, 566, 492, 6, T.ink, 4);
    T.paint(ctx, function () {
      ctx.beginPath();
      ctx.moveTo(520, 538); ctx.lineTo(542, 490); ctx.lineTo(590, 490); ctx.lineTo(612, 538);
      ctx.closePath();
    }, '#3f8a80', 6.5);
    T.disc(ctx, 566, 544, 13, '#ffe066', 4.5);
  }

  function drawPoster(p) {
    ctx.save();
    ctx.translate(674, 526); ctx.rotate(0.035); ctx.translate(-674, -526);
    T.box(ctx, 626, 478, 92, 96, 8, p.poster.bg, { lw: 5.5 });
    ctx.strokeStyle = 'rgba(53,35,26,0.4)'; ctx.lineWidth = 2;
    for (var yy = 486; yy < 566; yy += 11) {
      ctx.beginPath(); ctx.moveTo(634, yy); ctx.lineTo(712, yy); ctx.stroke();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink; ctx.font = 'bold 22px ' + FONT; ctx.fillText(p.poster.title, 672, 504);
    ctx.fillStyle = T.red; ctx.font = 'bold 30px ' + FONT; ctx.fillText(p.poster.price, 672, 531);
    ctx.fillStyle = T.ink2; ctx.font = 'bold 14px ' + FONT; ctx.fillText(p.poster.sub, 672, 558);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  function drawShelf(p) {
    // M10：横屏视野里搁板没有合适的位置，先隐藏（背景后续单独重做）
    return;
  }

  function drawProps(p) {
    // 左侧：靠墙立着的旧轮胎
    T.disc(ctx, 86, 760, 44, '#4a3d33', 6.5);
    T.disc(ctx, 86, 760, 24, '#f4e6cc', 5);
    T.disc(ctx, 86, 760, 8, T.ink, 0);
    ctx.save();
    ctx.strokeStyle = 'rgba(53,35,26,0.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (var i = 0; i < 10; i++) {
      var a = i * Math.PI / 5 + 0.2;
      ctx.beginPath();
      ctx.moveTo(86 + Math.cos(a) * 31, 760 + Math.sin(a) * 31);
      ctx.lineTo(86 + Math.cos(a) * 39, 760 + Math.sin(a) * 39);
      ctx.stroke();
    }
    ctx.restore();

    // 右侧：水桶（冒泡泡）
    T.paint(ctx, function () {
      ctx.beginPath();
      ctx.moveTo(596, 806); ctx.lineTo(604, 750); ctx.lineTo(650, 750); ctx.lineTo(658, 806);
      ctx.closePath();
    }, '#f4e6cc', 6);
    T.box(ctx, 601, 770, 52, 12, 4, T.red, { lw: 4 });
    ctx.save();
    ctx.strokeStyle = T.ink; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(627, 752, 24, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    ctx.restore();
    T.disc(ctx, 612, 742, 12, '#ffffff', 4.5);
    T.disc(ctx, 632, 734, 16, '#ffffff', 4.5);
    T.disc(ctx, 650, 742, 11, '#ffffff', 4.5);

    // 右侧：木箱
    T.box(ctx, 668, 752, 70, 54, 8, p.wainscot, { lw: 6 });
    T.line(ctx, 676, 762, 730, 796, 4, T.ink, 1.5);
    T.line(ctx, 730, 762, 676, 796, 4, T.ink, 1.5);
  }

  /* ==================== 车辆与泥渍（世界坐标） ==================== */
  // 剩余污渍白色高亮缓存（半分辨率 412×312）：纯 canvas 合成（不再 getImageData 逐像素回写），擦除后按 mud.ver 节流重建
  function ensureDirtHl(st) {
    var HL_S = 0.5;
    var hw0 = Math.max(2, Math.round(st.mud.canvas.width * HL_S)), hh0 = Math.max(2, Math.round(st.mud.canvas.height * HL_S));
    var hlC = st._hl;
    if (!hlC) {
      hlC = document.createElement('canvas');
      hlC.width = hw0; hlC.height = hh0;
      st._hl = hlC; st._hlVer = -1;
    }
    if (st._hlVer !== st.mud.ver && (!st._hlT || G.time - st._hlT > 0.08)) {
      st._hlT = G.time;
      var hx = hlC.getContext('2d');
      hx.globalCompositeOperation = 'source-over';
      hx.globalAlpha = 1;
      hx.clearRect(0, 0, hw0, hh0);
      // 叠画两次加实 alpha，再用 source-in 整体染白 → 半透明泥点也变成实白高亮
      hx.drawImage(st.mud.canvas, 0, 0, hw0, hh0);
      hx.drawImage(st.mud.canvas, 0, 0, hw0, hh0);
      hx.globalCompositeOperation = 'source-in';
      hx.fillStyle = '#ffffff';
      hx.fillRect(0, 0, hw0, hh0);
      // 外发光轮廓：用已染白的高亮层做 8 方向偏移（小画布，避免每次缩放 1200×900 原图 8 次）
      var rimC = st._hlRim;
      if (!rimC) {
        rimC = document.createElement('canvas');
        rimC.width = hw0; rimC.height = hh0;
        st._hlRim = rimC;
      }
      var rx = rimC.getContext('2d');
      rx.globalCompositeOperation = 'source-over';
      rx.globalAlpha = 1;
      rx.clearRect(0, 0, hw0, hh0);
      var HR = 4, HSTEP = 8;
      for (var hi2 = 0; hi2 < HSTEP; hi2++) {
        var ang = hi2 / HSTEP * Math.PI * 2;
        rx.drawImage(hlC, Math.round(Math.cos(ang) * HR), Math.round(Math.sin(ang) * HR));
      }
      rx.globalCompositeOperation = 'destination-out';
      rx.drawImage(hlC, 0, 0);
      rx.globalCompositeOperation = 'source-over';
      hx.globalCompositeOperation = 'source-over';
      hx.drawImage(rimC, 0, 0);
      st._hlVer = st.mud.ver;
    }
    return hlC;
  }
  function drawCarSprite(sp) {
    var s = WASH.SPRITE_S;
    ctx.drawImage(sp.image, -sp.ax / sp.px * s, -sp.ay / sp.px * s, sp.iw / sp.px * s, sp.ih / sp.px * s);
  }
  function drawCar() {
    var car = G.car;
    if (!car) return;
    var s = WASH.SPRITE_S;
    var base = WASH.CARS[car.veh.id] && WASH.CARS[car.veh.id].sprite;
    var wantKey = (G.state === 'wash' && G.stagePhase !== 'finale') ? WASH.STAGE_VIEW_KEYS[Math.min(G.stage, 3)] : 'q34';
    var showView = null, fadeP = 0;
    ctx.save();
    ctx.translate(car.x, car.y);
    // 洗车中（前盖/侧面/上面/后面四段）切到该段的专属机位贴图；进场/退场/收工/结算用前 3/4 主视图
    if (base && base.image && base.image.complete && base.image.naturalWidth) {
      var want = base, wv = base.views && base.views[wantKey];
      if (wv && wv.image && wv.image.complete && wv.image.naturalWidth) { want = wv; showView = wv; }
      // 机位切换：旧图垫底、新图 0.22s 交叉淡入（同车换部位 / 进店进洗车状态 / 收工回全景都走这条）
      if (G._lastCar !== car) { G._lastCar = car; G._lastSpr = want; G._viewFade = null; }
      if (want !== G._lastSpr) { G._viewFade = { from: G._lastSpr, t0: G.time, dur: CFG.VIEW_FADE_T || 0.22 }; G._lastSpr = want; }
      if (G._viewFade) {
        fadeP = (G.time - G._viewFade.t0) / G._viewFade.dur;
        if (fadeP >= 1) { G._viewFade = null; fadeP = 0; }
      }
      G._drawDbg = { view: want.key || 'q34', fade: +Math.max(0, Math.min(1, fadeP)).toFixed(2), cx: G.cam.x, cy: G.cam.y, z: G.cam.z };
      if (G._viewFade && fadeP > 0) {
        drawCarSprite(G._viewFade.from);
        ctx.globalAlpha = fadeP;
        drawCarSprite(want);
        ctx.globalAlpha = 1;
      } else {
        drawCarSprite(want);
      }
    } else {
      WASH.CARS[car.veh.id].draw(ctx, G.time);
    }
    // ---- 污渍层（预烘焙贴图） ----
    if (showView && wantKey !== 'q34') {
      // 部位特写：只画当前部位的污渍贴图（与该机位车身图同框对齐），已洗净的部位不再显示
      var st = car.stages[G.stage];
      if (st && st.mud && !st.wiped && (!G._viewFade || fadeP <= 0.45)) {
        // 污渍贴图按固定取景框（未裁剪的 3300×2500 坐标系）定位，与裁剪后的车身贴图共用同一个车底原点
        var vf = (WASH.STAGE_VIEW_DEF && WASH.STAGE_VIEW_DEF[wantKey]) || showView;
        var vpx = showView.px || vf.px;   // 真实比例：特写机位像素密度 px=5/k，车身与污渍共用同一坐标系
        var svx = -vf.ax / vpx * s, svy = -vf.ay / vpx * s, svw = vf.iw / vpx * s, svh = vf.ih / vpx * s;
        ctx.drawImage(st.mud.canvas, svx, svy, svw, svh);
        // 进度 ≥85%（当前部位，或最后一段时整车 ≥85%）→ 把剩余污渍显示为白色高亮，方便找漏掉的边角
        var hiZone = st.clean >= 0.85 || (G.stage === car.stages.length - 1 && car.clean >= 0.85);
        if (G.state === 'wash' && G.stagePhase === 'work' && hiZone && !st.done) {
          var hlC = ensureDirtHl(st);
          // 白色呼吸闪白：在 62%~100% 之间起伏，低点也保持看得清
          var hPulse = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(G.time * 7));
          ctx.save();
          ctx.globalAlpha = hPulse;
          ctx.drawImage(hlC, svx, svy, svw, svh);
          ctx.restore();
        }
      }
      // 金泥块：污渍上的金色闪星提示（擦掉后消失）
      if (st && G.state === 'wash' && !st.wiped) {
        for (var gi = 0; gi < st.blocks.length; gi++) {
          var gb = st.blocks[gi];
          if (gb.gold && !gb.paid) T.star(ctx, gb.x, gb.y - 2 * stageScale(car.veh.id), (7 + 1.8 * Math.sin(G.time * 7 + gi)) * stageScale(car.veh.id), '#ffe066');
        }
      }
    } else if (car.q34Dirt) {
      // 全景（进场 / 收工 / 结算 / 离场）：合成污渍贴图按整车剩余脏污比例整体淡出
      var rem = Math.max(0, Math.min(1, 1 - car.clean));
      if (rem > 0.004 && base) {
        ctx.save();
        ctx.globalAlpha = rem;
        ctx.drawImage(car.q34Dirt.canvas, -base.ax / base.px * s, -base.ay / base.px * s, base.iw / base.px * s, base.ih / base.px * s);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawParticles(space) {
    for (var i = 0; i < G.parts.length; i++) {
      var pt = G.parts[i];
      var isScreen = !!pt.screen;
      if (space === 'screen' ? !isScreen : isScreen) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / pt.max));
      if (pt.star) {
        T.star(ctx, pt.x, pt.y, pt.r, pt.c);
      } else if (pt.ink) {
        T.disc(ctx, pt.x, pt.y, pt.r, pt.c, 2.6, T.ink);
      } else {
        ctx.fillStyle = pt.c;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function popTagColor(c) {
    var s = String(c || '').toLowerCase();
    if (s.indexOf('9be7') >= 0) return '#2c7a4b';          // 成功（绿）
    if (s.indexOf('ffb0') >= 0) return '#c9483f';          // 不足（红）
    if (s.indexOf('ffd') >= 0 || s.indexOf('ffbe') >= 0 || s.indexOf('ffcf') >= 0) return '#9a5b0c';  // 金（深琥珀）
    return '#5a3f28';
  }
  function drawPops() {
    var A = T.A;
    for (var j = 0; j < G.pops.length; j++) {
      var po = G.pops[j];
      var age = po.max - po.life;
      ctx.save();
      if (po.tag) {
        // 方案 A：里程碑飘字做成弹入的搪瓷小票（米白牌 + 暖棕描边 + 回弹缩放）
        var pIn = Math.min(1, age / 0.18);
        var sc = 0.82 + 0.18 * easeOutBack(pIn);
        ctx.globalAlpha = Math.min(1, age / 0.1) * Math.max(0, Math.min(1, po.life / (po.max * 0.42)));
        ctx.translate(po.x, po.y);
        ctx.scale(sc, sc);
        ctx.font = 'bold ' + po.size + 'px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var tw = ctx.measureText(po.text).width;
        var pw = Math.min(scW() - 36, tw + po.size * 1.25), ph = po.size * 1.78, pr = ph / 2;
        T.aCard(ctx, -pw / 2, -ph / 2, pw, ph, pr, A.card, { ink: A.b2, lw: 2, shadow: 3, shadowColor: 'rgba(53,32,18,0.4)', inner: true });
        ctx.fillStyle = popTagColor(po.color);
        ctx.fillText(po.text, 0, 1, pw - po.size * 0.8);
      } else {
        ctx.globalAlpha = Math.max(0, Math.min(1, po.life / (po.max * 0.5)));
        var p2 = Math.min(1, age / 0.12), sc2 = 0.86 + 0.14 * easeOutBack(p2);
        ctx.translate(po.x, po.y); ctx.scale(sc2, sc2);
        ctx.font = 'bold ' + po.size + 'px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(5, po.size * 0.22); ctx.strokeStyle = '#4a2e1b';
        ctx.strokeText(po.text, 0, 0);
        ctx.fillStyle = po.color; ctx.fillText(po.text, 0, 0);
      }
      ctx.restore();
    }
    ctx.textBaseline = 'alphabetic';
  }

  /* ==================== 水枪（屏幕坐标，不随镜头缩放） ==================== */
  function spraying() {
    return G.pointer.down && G.state === 'wash' && G.stagePhase === 'work' && G.car && !G.car.settled;
  }

  function drawWaterAndGun() {
    var tool = curTool();
    var isDry = tool.id === 'rag' || tool.id === 'sponge';
    var shooting = spraying();
    var sp = TOOL3D[tool.id] || TOOL3D.smallGun;
    // 3D 手持工具：握点锚在右下，待机轻微浮沉；喷水时枪身后坐抖动，抹布/海绵擦拭时左右蹭动
    var gx = scW() / 2 + 140, gy = 660 + Math.sin(G.time * 2.1) * 4;
    var target = G.pointer.down ? { x: G.pointer.x, y: G.pointer.y } : { x: CAM_AX, y: 460 };
    var ang = Math.atan2(target.y - gy, target.x - gx);
    if (shooting && !isDry) {
      var recoil = 2.6 + 2.0 * Math.sin(G.time * 44);
      gx -= Math.cos(ang) * recoil; gy -= Math.sin(ang) * recoil;
    } else if (shooting && isDry) {
      gx += Math.sin(G.time * 22) * 7; gy += Math.cos(G.time * 22) * 2;
    }
    var tipLen, tipX, tipY;
    var im3 = TOOL_BIG[tool.id];
    var ok3 = !!(im3 && im3.complete && im3.naturalWidth);

    if (ok3) {
      if (!isDry) {
        // 水管（画在工具后面）
        ctx.save(); ctx.lineCap = 'round';
        ctx.strokeStyle = T.ink; ctx.lineWidth = 16;
        ctx.beginPath(); ctx.moveTo(gx + 4, gy + 6); ctx.quadraticCurveTo(gx + 48, gy + 62, gx + 84, gy + 18); ctx.stroke();
        ctx.strokeStyle = tool.id === 'hpGun' ? '#c9483f' : '#4f9a92'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(gx + 4, gy + 6); ctx.quadraticCurveTo(gx + 48, gy + 62, gx + 84, gy + 18); ctx.stroke();
        ctx.restore();
      }
      var s3 = sp.span / 800;
      var rot3 = isDry ? (shooting ? Math.sin(G.time * 22) * 0.10 : Math.sin(G.time * 1.8) * 0.035) : (ang + sp.aim);
      ctx.save();
      ctx.translate(gx, gy); ctx.rotate(rot3);
      ctx.shadowColor = 'rgba(28,16,6,0.42)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 7;
      ctx.drawImage(im3, -sp.gx * s3, -sp.gy * s3, 800 * s3, 800 * s3);
      ctx.restore();
      tipLen = Math.hypot(sp.mx - sp.gx, sp.my - sp.gy) * s3;
      tipX = gx + Math.cos(ang) * tipLen; tipY = gy + Math.sin(ang) * tipLen;
    } else {
      // 贴图未就绪时兜底：旧手绘工具（保证不空白）
      gx = scW() / 2 + 210; gy = 716;
      ang = Math.atan2(target.y - gy, target.x - gx);
      tipLen = tool.id === 'hpGun' ? 96 : (tool.id === 'bigGun' ? 62 : (isDry ? 40 : 68));
      tipX = gx + Math.cos(ang) * tipLen; tipY = gy + Math.sin(ang) * tipLen;
      if (!isDry) {
        ctx.save(); ctx.lineCap = 'round';
        ctx.strokeStyle = T.ink; ctx.lineWidth = 18;
        ctx.beginPath(); ctx.moveTo(gx + 8, gy + 16); ctx.quadraticCurveTo(gx + 54, gy + 70, gx + 78, gy + 12); ctx.stroke();
        ctx.strokeStyle = tool.id === 'hpGun' ? '#c9483f' : '#4f9a92'; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(gx + 8, gy + 16); ctx.quadraticCurveTo(gx + 54, gy + 70, gx + 78, gy + 12); ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(gx, gy); ctx.rotate(ang);
      if (tool.id === 'rag') {
        T.box(ctx, -22, -26, 62, 54, 12, '#8a6fd8', { lw: 6 });
        T.box(ctx, -10, -16, 44, 36, 9, '#b7a6f2', { lw: 4 });
        T.line(ctx, -6, -2, 26, -2, 3, '#6f55c4', 1);
        T.line(ctx, 8, -12, 8, 14, 3, '#6f55c4', 1);
      } else if (tool.id === 'sponge') {
        T.box(ctx, -18, -28, 58, 56, 14, '#ffcf4a', { lw: 6 });
        ctx.fillStyle = 'rgba(180,120,20,0.55)';
        ctx.beginPath(); ctx.arc(2, -10, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(22, 4, 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(10, 16, 3.4, 0, Math.PI * 2); ctx.fill();
        T.disc(ctx, 34, -20, 10, '#ffffff', 2.5, 'rgba(53,35,26,0.35)');
        T.disc(ctx, 28, -4, 6, '#fff3d6', 2, 'rgba(53,35,26,0.35)');
      } else if (tool.id === 'bigGun') {
        T.box(ctx, -22, -22, 72, 38, 12, '#39a8d8', { lw: 6.5 });
        T.box(ctx, 46, -20, 34, 32, 9, '#fff3d6', { lw: 5.5 });
        T.box(ctx, -16, 10, 28, 44, 11, '#2f6f8c', { lw: 6 });
        T.disc(ctx, 18, 0, 8, '#ffe066', 3.5);
      } else if (tool.id === 'hpGun') {
        T.box(ctx, -18, -17, 56, 30, 10, '#d9564a', { lw: 6.5 });
        T.box(ctx, 34, -9, 66, 14, 6, '#c9c2b8', { lw: 5.5 });
        T.box(ctx, -10, 8, 24, 42, 10, '#4a3a30', { lw: 6 });
        T.disc(ctx, 14, -2, 8, '#ffd25a', 3.5);
      } else {
        T.box(ctx, -14, -16, 60, 28, 10, T.orange, { lw: 6 });
        T.box(ctx, 38, -11, 28, 18, 7, '#fff3d6', { lw: 5 });
        T.box(ctx, -12, 8, 24, 40, 10, '#3f8a80', { lw: 6 });
      }
      ctx.restore();
    }

    if (!shooting) return;
    var px = G.pointer.x, py = G.pointer.y;
    var pulse = 1 + 0.10 * Math.sin(G.time * 30);

    if (isDry) {
      // 抹布 / 海绵： wiping 弧线 + 泡沫圈（不出水柱）
      var dx0 = px - gx, dy0 = py - gy, ang0 = Math.atan2(dy0, dx0);
      ctx.save();
      ctx.translate(px, py); ctx.rotate(ang0 + Math.PI * 0.5);
      ctx.strokeStyle = tool.id === 'sponge' ? 'rgba(255,240,190,0.92)' : 'rgba(220,210,255,0.9)';
      ctx.lineWidth = 5; ctx.lineCap = 'round';
      for (var w = 0; w < 3; w++) {
        var off = (w - 1) * (tool.R * 0.5) + Math.sin(G.time * 24 + w) * 5;
        ctx.beginPath();
        ctx.arc(off, 0, tool.R * 0.62, -0.85, 0.85);
        ctx.stroke();
      }
      ctx.restore();
      if (tool.id === 'sponge') {
        for (var b = 0; b < 4; b++) {
          var ba = G.time * 6 + b * 1.6;
          T.disc(ctx, px + Math.cos(ba) * tool.R * 0.55, py + Math.sin(ba * 1.3) * tool.R * 0.45, 5 + (b % 2) * 2.5, '#ffffff', 2.5, 'rgba(53,35,26,0.3)');
        }
      }
    } else {
      // 水柱（按工具区分粗细 / 强度）
      var wOut = tool.id === 'bigGun' ? 44 : (tool.id === 'hpGun' ? 14 : 26);
      var wIn = tool.id === 'bigGun' ? 26 : (tool.id === 'hpGun' ? 6 : 13);
      var dx = px - tipX, dy = py - tipY, len = Math.hypot(dx, dy) || 1;
      var nx = -dy / len, ny = dx / len;
      ctx.beginPath();
      ctx.moveTo(tipX + nx * 7, tipY + ny * 7);
      ctx.lineTo(px + nx * wOut, py + ny * wOut);
      ctx.lineTo(px - nx * wOut, py - ny * wOut);
      ctx.lineTo(tipX - nx * 7, tipY - ny * 7);
      ctx.closePath();
      ctx.fillStyle = tool.id === 'hpGun' ? 'rgba(200,240,255,0.55)' : 'rgba(255,255,255,0.42)';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(tipX + nx * 4, tipY + ny * 4);
      ctx.lineTo(px + nx * wIn, py + ny * wIn);
      ctx.lineTo(px - nx * wIn, py - ny * wIn);
      ctx.lineTo(tipX - nx * 4, tipY - ny * 4);
      ctx.closePath();
      ctx.fillStyle = tool.id === 'hpGun' ? 'rgba(170,235,255,0.97)' : 'rgba(150,220,250,0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = tool.id === 'hpGun' ? 4 : 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo((tipX + px) / 2 + nx * 7, (tipY + py) / 2 + ny * 7, px, py);
      ctx.stroke();
      if (tool.id === 'hpGun') {
        // 高压冲击：落点飞溅短线
        ctx.strokeStyle = 'rgba(235,250,255,0.9)'; ctx.lineWidth = 3;
        for (var hs = 0; hs < 5; hs++) {
          var ha = G.time * 22 + hs * 1.3, hd = tool.R * (0.5 + 0.35 * ((hs * 3) % 2));
          ctx.beginPath();
          ctx.moveTo(px + Math.cos(ha) * hd * 0.55, py + Math.sin(ha) * hd * 0.55);
          ctx.lineTo(px + Math.cos(ha) * hd, py + Math.sin(ha) * hd);
          ctx.stroke();
        }
      }
    }
    // 落点圈（屏幕半径 = 当前工具 R，特写时大小恒定）
    T.disc(ctx, px, py, tool.R * pulse, 'rgba(255,255,255,0.42)', 4.5, tool.id === 'hpGun' ? 'rgba(201,72,63,0.55)' : 'rgba(53,35,26,0.35)');
    T.disc(ctx, px, py, Math.max(4, tool.R * 0.34 * pulse), '#ffffff', 0);
  }

  /* ==================== 部位 UI（屏幕坐标，横版：顶部胶囊行） ==================== */
  function drawStageUI() {
    var car = G.car;
    if (!car || G.state !== 'wash') return;
    var n = car.stages.length;
    var st = car.stages[Math.min(G.stage, car.stages.length - 1)];
    var dType = stageDirtType(G.stage);

    // 顶部一行：4 个部位胶囊 + 整车块（方案 A 搪瓷牌）
    var A = T.A;
    ctx.textBaseline = 'middle';
    for (var i = 0; i < n; i++) {
      var r = chipRect(i);
      var s2 = car.stages[i];
      var cur = (i === G.stage);
      var done = s2.done || s2.clean >= 0.999;
      var cs = 1;
      if (cur && G.chipPopT < 0.45) { var tc = G.chipPopT; cs = 1 + 0.09 * Math.exp(-tc * 9) * Math.sin(tc * 26); }
      ctx.save();
      if (cs !== 1) { ctx.translate(r.x + r.w / 2, r.y + r.h / 2); ctx.scale(cs, cs); ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2)); }
      T.aCard(ctx, r.x, r.y, r.w, r.h, 11, cur ? '#fff8ea' : (done ? '#edf5ea' : '#f6ead2'),
        { ink: cur ? A.org : (done ? '#4f8c6f' : '#a98a64'), lw: cur ? 2.4 : 1.6, shadow: cur ? 2 : 1.5,
          shadowColor: cur ? A.orgEdge : 'rgba(74,46,26,0.32)', inner: cur });
      var dotx = r.x + 18, doty = r.y + r.h / 2;
      if (done) T.disc(ctx, dotx, doty, 7, '#3a9b78', 0);
      else if (cur) T.disc(ctx, dotx, doty, 7 + 1.2 * Math.sin(G.time * 6), A.org, 0);
      else T.disc(ctx, dotx, doty, 7, '#d9c7ab', 0);
      ctx.textAlign = 'left';
      ctx.fillStyle = cur ? A.ink : A.ink2;
      ctx.font = 'bold 17px ' + FONT;
      ctx.fillText((i + 1) + ' ' + s2.def.name, r.x + 30, doty + 1, r.w - 78);
      ctx.textAlign = 'right';
      ctx.fillStyle = done ? '#2f7f63' : (cur ? A.org : A.ink3);
      ctx.font = 'bold 17px ' + FONT;
      ctx.fillText(Math.round(Math.min(1, s2.clean) * 100) + '%', r.x + r.w - 10, doty + 1);
      ctx.restore();
    }
    // 整车清洁度（= 脏污像素真实剩余 → 擦多少走多少）
    var cr = chipRect(4);
    var pct = Math.max(0, Math.min(1, car.clean));
    T.aCard(ctx, cr.x, cr.y, cr.w, cr.h, 11, '#fffaf0', { ink: A.b2, lw: 2, shadow: 2, shadowColor: 'rgba(74,46,26,0.35)', inner: true });
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = A.ink; ctx.font = 'bold 16px ' + FONT;
    ctx.fillText('整车', cr.x + 14, cr.y + cr.h / 2 + 1);
    var bx = cr.x + 58, bw = cr.w - 58 - 68, bh = 14, by = cr.y + cr.h / 2 - 6;
    T.aBar(ctx, bx, by, bw, bh, pct, { c1: pct >= 0.9995 ? '#5cbf9f' : '#f6a052', c2: pct >= 0.9995 ? '#3a8f73' : '#de6a2e', lw: 1.2 });
    ctx.textAlign = 'right';
    ctx.fillStyle = pct >= 0.9 ? '#2f7f63' : A.ink;
    ctx.font = 'bold 18px ' + FONT;
    ctx.fillText(Math.round(pct * 100) + '%', cr.x + cr.w - 12, cr.y + cr.h / 2 + 1);

    // 巨无霸：阶段牌（第几阶段 + 只能手动擦）
    if (car.boss) {
      var bphs = car.phases || 3, bph = car.phase || 0;
      T.aCard(ctx, CAM_AX - 170, 156, 340, 30, 15, '#fff2e0', { ink: '#b8412a', lw: 2, shadow: 2, shadowColor: 'rgba(74,46,26,0.3)', inner: false });
      ctx.textAlign = 'center'; ctx.fillStyle = '#a2401f'; ctx.font = 'bold 17px ' + FONT;
      ctx.fillText('巨无霸 · 阶段 ' + (bph + 1) + '/' + bphs + ' · 自动设备无效', CAM_AX, 172);
    }
    // 进度 ≥85% 时的剩余污渍高亮提示（整车块正下方；巨无霸时让位给阶段牌）
    var hiHint = !st.done && (st.clean >= 0.85 || (G.stage === car.stages.length - 1 && car.clean >= 0.85));
    if (hiHint && G.stagePhase === 'work') {
      var hy = car.boss ? 190 : 156;
      T.aCard(ctx, CAM_AX - 92, hy, 184, 30, 15, '#fff8ea', { ink: A.b2, lw: 1.8, shadow: 2, shadowColor: 'rgba(74,46,26,0.3)', inner: false });
      ctx.textAlign = 'center'; ctx.fillStyle = '#c25a2a'; ctx.font = 'bold 17px ' + FONT;
      ctx.fillText('剩余污渍已高亮', CAM_AX, hy + 16);
    }

    // 污渍贴图还在下载时给个提示
    if (!car.dirtReady) {
      T.aCard(ctx, CAM_AX - 140, 300, 280, 48, 16, A.card, { ink: A.b2, lw: 2.2, shadow: 3, shadowColor: 'rgba(74,46,26,0.32)' });
      ctx.textAlign = 'center'; ctx.fillStyle = A.ink; ctx.font = 'bold 21px ' + FONT;
      ctx.fillText('污渍贴图加载中…', CAM_AX, 325);
      ctx.textBaseline = 'alphabetic';
      return;
    }

    // 引导箭头：当前部位还基本没擦时，提示擦这里
    if (G.stagePhase === 'work' && st.clean < 0.03) {
      var ax = 0, ay = 0;
      for (var b = 0; b < st.blocks.length; b++) {
        var gbP = st.mud && st.mud.orb && WASH.ORBIT ? WASH.ORBIT.mapLocal(st.mud, st.blocks[b].x, st.blocks[b].y) : st.blocks[b];
        ax += car.x + gbP.x; ay += car.y + gbP.y;
      }
      ax /= st.blocks.length; ay /= st.blocks.length;
      var sp = toScreen(ax, ay);
      var bob = Math.sin(G.time * 5) * 6;
      var ty = sp.y - 92 + bob;
      T.paint(ctx, function () {
        ctx.beginPath();
        ctx.moveTo(sp.x - 20, ty - 30); ctx.lineTo(sp.x + 20, ty - 30); ctx.lineTo(sp.x, ty);
        ctx.closePath();
      }, A.amber, 5.5, '#6b3a14');
    }
    ctx.textBaseline = 'alphabetic';

    // 收工结算按钮（仍在最后一段、整车 ≥90% 时出现）
    if (G.stagePhase === 'work' && !car.settled && car.clean >= 0.9 && car.clean < 0.9995) {
      drawSettleButton(car);
    }
  }

  function drawSettleButton(car) {
    var r = settleButtonRect(), A = T.A;
    var pulse = 1 + 0.03 * Math.sin(G.time * 6);
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(pulse, pulse); ctx.translate(-cx, -cy);
    T.aCard(ctx, cx - 176, r.y - 48, 352, 36, 18, A.card, { ink: A.b2, lw: 1.8, shadow: 2, shadowColor: 'rgba(74,46,26,0.3)', inner: false });
    ctx.font = 'bold 19px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = A.ink2;
    ctx.fillText('已达标！继续擦到 100% 可拿完美奖励', cx, r.y - 29);
    T.aBtn(ctx, r.x, r.y, r.w, r.h, 34, 'gold', { shadow: 4, lw: 2.6 });
    var payout = car.veh.B * 0.5 * settleMult() * gMult();
    ctx.fillStyle = '#3a1e0a'; ctx.font = 'bold 29px ' + FONT;
    ctx.fillText('收工结算  +¥' + fmtAmt(payout), cx, cy + 1);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  /* ==================== 卷帘门切换动画 ==================== */
  function drawShutter() {
    var sh = G.shutter;
    if (!sh.active) return;
    var top = CFG.HUD_H, bottom = H, total = bottom - top;
    var p;
    if (sh.phase === 'close') p = easeInOut(Math.min(1, sh.t / CFG.SHUT_CLOSE));
    else if (sh.phase === 'hold') p = 1;
    else p = 1 - easeInOut(Math.min(1, sh.t / CFG.SHUT_OPEN));
    var closedH = total * p;

    if (closedH > 2) {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, top, W, closedH); ctx.clip();
      ctx.fillStyle = '#a9bcc2'; ctx.fillRect(0, top, W, closedH);
      var slat = 46;
      for (var y = top; y < top + closedH + slat; y += slat) {
        ctx.fillStyle = '#c3d2d6'; ctx.fillRect(0, y + 4, W, slat * 0.5);
        ctx.fillStyle = '#93a7ae'; ctx.fillRect(0, y + 4 + slat * 0.5, W, slat * 0.32);
        T.line(ctx, -10, y, W + 10, y, 5, T.ink, 2);
        for (var rx = 36; rx < W; rx += 86) {
          T.disc(ctx, rx, y + slat * 0.52, 4.5, '#7e939a', 2.5, T.ink);
        }
      }
      if (closedH > 48) {
        var barY = top + closedH - 40;
        T.box(ctx, -14, barY, W + 28, 38, 10, T.red, { lw: 7 });
      }
      ctx.restore();
    }

    // 幕间卡片：换店显示目标店名；进入下一章显示新章节标题
    var alpha = 0;
    if (sh.phase === 'close') alpha = Math.max(0, Math.min(1, (p - 0.82) / 0.18));
    else if (sh.phase === 'hold') alpha = 1;
    else alpha = Math.max(0, 1 - sh.t / 0.22);
    if (alpha > 0.01) {
      // 方案 A 幕间牌：奶油搪瓷牌 + 木纹顶条 + 黄铜描边，回弹放大入场
      var A = T.A;
      ctx.save();
      ctx.globalAlpha = alpha;
      var cx = scW() / 2, cy = H / 2;
      var eIn = easeOutBack(alpha);
      ctx.translate(cx, cy);
      ctx.scale(0.86 + 0.14 * eIn, 0.86 + 0.14 * eIn);
      ctx.rotate(-0.016 + 0.016 * alpha);
      var bw = 460, bh = 196, bx = -bw / 2, by = -bh / 2;
      T.aCard(ctx, bx, by, bw, bh, 20, A.card, { ink: A.b2, lw: 3, shadow: 5, shadowColor: 'rgba(27,14,6,0.52)', inner: true });
      ctx.save(); T.rr(ctx, bx + 8, by + 8, bw - 16, 44, 12); ctx.clip();
      T.aWood(ctx, bx, by, bw, 62); ctx.restore();
      ctx.strokeStyle = A.brass; ctx.lineWidth = 2; T.rr(ctx, bx + 8, by + 8, bw - 16, 44, 12); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (sh.kind === 'chapter') {
        var nc = CFG.chapters[sh.to];
        ctx.fillStyle = '#ffefc8'; ctx.font = 'bold 23px ' + FONT;
        ctx.fillText('进 入 · 第 ' + nc.no + ' 章', 0, by + 31);
        ctx.fillStyle = A.ink; ctx.font = 'bold 50px ' + FONT;
        ctx.fillText(nc.title, 0, by + 96);
        ctx.fillStyle = A.org; ctx.font = 'bold 20px ' + FONT;
        ctx.fillText(nc.tagline || '', 0, by + 148);
      } else if (sh.kind === 'boss') {
        var bb = CFG.bigBoss || { phases: 3, perPhase: 40 };
        ctx.fillStyle = '#ffefc8'; ctx.font = 'bold 23px ' + FONT;
        ctx.fillText('终 局 订 单', 0, by + 31);
        ctx.fillStyle = A.ink; ctx.font = 'bold 50px ' + FONT;
        ctx.fillText('巨 无 霸', 0, by + 88);
        ctx.fillStyle = A.org; ctx.font = 'bold 19px ' + FONT;
        ctx.fillText('蒸汽朋克移动城堡 · ' + (bb.phases || 3) + ' 阶段 × ' + (bb.perPhase || 40) + ' 块', 0, by + 136);
        ctx.fillStyle = A.ink2; ctx.font = 'bold 16px ' + FONT;
        ctx.fillText('只能手动擦 · 自动设备无效', 0, by + 166);
      } else {
        var target = CFG.stores[sh.to];
        ctx.fillStyle = '#ffefc8'; ctx.font = 'bold 21px ' + FONT;
        ctx.fillText('即 将 前 往 · 第 ' + (sh.to + 1) + '/' + CFG.stores.length + ' 家', 0, by + 31);
        ctx.fillStyle = A.ink; ctx.font = 'bold 44px ' + FONT;
        ctx.fillText(target.name, 0, by + 88);
        ctx.fillStyle = A.ink2; ctx.font = 'bold 18px ' + FONT;
        ctx.fillText(target.tag, 0, by + 126);
        var effTxt = '专属加成：' + target.effect;
        ctx.font = 'bold 17px ' + FONT;
        var ew = Math.min(bw - 56, ctx.measureText(effTxt).width + 34);
        T.rr(ctx, -ew / 2, by + 142, ew, 30, 15); ctx.fillStyle = '#f6e7cb'; ctx.fill();
        ctx.save(); ctx.strokeStyle = '#c9a97e'; ctx.lineWidth = 1.5; T.rr(ctx, -ew / 2, by + 142, ew, 30, 15); ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#7a4f2c'; ctx.fillText(effTxt, 0, by + 158, ew - 16);
      }
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }
  }

  function drawSwitchBtn() {
    if (G.shutter.active) return;
    var r = switchBtnRect(), A = T.A, pr = isPressed(r), yo = pr ? 2 : 0;
    T.aCard(ctx, r.x, r.y + yo, r.w, r.h, 13, '#fff3dd', { ink: '#b8412a', lw: 2.4, shadow: pr ? 0.5 : 3, shadowColor: '#7e2a18', inner: true });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#b23a22'; ctx.font = 'bold 19px ' + FONT;
    ctx.fillText('换店 ' + (G.shop + 1) + '/' + CFG.stores.length, r.x + r.w / 2, r.y + 20 + yo, r.w - 12);
    ctx.fillStyle = '#c25a3e'; ctx.font = 'bold 13px ' + FONT;
    ctx.fillText(store().effect, r.x + r.w / 2, r.y + 43 + yo, r.w - 10);
    ctx.textBaseline = 'alphabetic';
  }

  /* ==================== HUD / 升级面板 / 横幅 ==================== */
  function drawHud() {
    // 顶栏（1334×92）：方案 A 深木纹 + 黄铜线 + 奶油搪瓷牌
    var A = T.A;
    T.aWood(ctx, 0, 0, W, CFG.HUD_H);
    ctx.fillStyle = A.brass; ctx.fillRect(0, CFG.HUD_H - 3, W, 3);
    ctx.fillStyle = 'rgba(60,35,15,0.55)'; ctx.fillRect(0, CFG.HUD_H, W, 1.5);
    var hg = ctx.createLinearGradient(0, CFG.HUD_H, 0, CFG.HUD_H + 16);
    hg.addColorStop(0, 'rgba(30,16,6,0.26)'); hg.addColorStop(1, 'rgba(30,16,6,0)');
    ctx.fillStyle = hg; ctx.fillRect(0, CFG.HUD_H, W, 16);

    // 金币（黄铜币 + 米白数字）
    T.disc(ctx, 44, 46, 21, '#e7ad4a', 2, '#7a4a1a');
    ctx.save(); ctx.beginPath(); ctx.arc(44, 46, 16.5, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,240,200,0.55)'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#5a3412'; ctx.font = 'bold 22px ' + FONT;
    ctx.fillText('¥', 44, 47);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8d0ae'; ctx.font = 'bold 12px ' + FONT;
    ctx.fillText('金币', 72, 21);
    var moneyStr = fmtInt(G.money);
    ctx.fillStyle = '#fff4dc'; ctx.font = 'bold ' + (moneyStr.length > 9 ? 23 : (moneyStr.length > 6 ? 27 : 31)) + 'px ' + FONT;
    ctx.fillText(moneyStr, 72, 48, 168);

    // 老板等级 / 经验条 / 技能点角标 / 品牌星
    var bx = 246, by = 12, bw = 266, bh = 68;
    T.aCard(ctx, bx, by, bw, bh, 11, A.cream, { ink: A.b1, lw: 2, shadow: 3, shadowColor: '#35200f', inner: true });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = A.ink; ctx.font = 'bold 18px ' + FONT;
    ctx.fillText('老板 Lv.' + G.lv, bx + 14, by + 22);
    if (G.stars > 0) {
      ctx.textAlign = 'right'; ctx.fillStyle = '#b8760c'; ctx.font = 'bold 16px ' + FONT;
      ctx.fillText('★×' + G.stars, bx + bw - 14, by + 22);
    }
    T.aBar(ctx, bx + 14, by + 39, bw - 28, 13, G.xp / xpNeed(G.lv));
    if (G.sp > 0) {
      T.disc(ctx, bx + bw - 2, by + 1, 14, A.org, 1.6, A.orgEdge);
      ctx.fillStyle = '#fff8ea'; ctx.font = 'bold 15px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(G.sp), bx + bw - 2, by + 2);
    }

    // 章节进度卡
    var ch = curChapter(), target = chapterTarget();
    var pct = Math.max(0, Math.min(1, G.cum / target));
    var chLabel = '第 ' + ch.no + ' 章 · ' + ch.title + (G.chapterDone ? '（已完成）' : '');
    var chRight = '¥' + fmtInt(G.cum) + ' / ¥' + fmtInt(target);
    if (G.bossActive && G.car && G.car.boss) {
      // 巨无霸订单进行中：进度条 = 3 个阶段的总进度
      var bph = G.car.phase || 0, btot = G.car.phases || 3;
      pct = Math.max(0, Math.min(1, (bph + Math.max(0, Math.min(1, G.car.clean))) / btot));
      chLabel = '巨无霸订单 · 阶段 ' + (bph + 1) + '/' + btot;
      chRight = '只能手动擦';
    } else if (G.chapter === CFG.chapters.length - 1 && G.chapterDone && !G.bossDone) {
      chLabel = '天降订单 · 巨无霸';
    }
    var cx0 = 534, cw = Math.max(372, W - 954);
    T.aCard(ctx, cx0 - 14, 12, cw + 28, 68, 11, A.cream, { ink: A.b1, lw: 2, shadow: 3, shadowColor: '#35200f', inner: true });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = A.ink; ctx.font = 'bold 18px ' + FONT;
    ctx.fillText(chLabel, cx0, 27, cw - 118);
    ctx.textAlign = 'right'; ctx.fillStyle = A.ink3; ctx.font = 'bold ' + (target >= 10000000 ? 12.5 : 13.5) + 'px ' + FONT;
    ctx.fillText(chRight, cx0 + cw, 27);
    T.aBar(ctx, cx0, 46, cw, 16, pct, { c1: G.chapterDone ? '#5cbf9f' : '#f6a052', c2: G.chapterDone ? '#3a8f73' : '#de6a2e', lw: 1.4 });

    // 累计营业额（木底米白字）
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e8d0ae'; ctx.font = 'bold 12px ' + FONT;
    ctx.fillText('累计营业额', W - 158, 24);
    ctx.fillStyle = '#ffe9bd'; ctx.font = 'bold 24px ' + FONT;
    ctx.fillText('¥ ' + fmtInt(G.cum), W - 158, 50, 210);
    ctx.textBaseline = 'alphabetic';
  }

  function drawCard(u, x, y, w, h, cost, can, pressed) {
    var A = T.A;
    T.aCard(ctx, x, y, w, h, 13, A.card, { ink: A.b2, lw: 2, shadow: 3, shadowColor: 'rgba(74,46,26,0.35)', inner: true });
    if (can) {
      ctx.save(); ctx.strokeStyle = A.org; ctx.globalAlpha = 0.6; ctx.lineWidth = 2.4;
      T.rr(ctx, x + 4, y + 4, w - 8, h - 8, 10); ctx.stroke(); ctx.restore();
    }
    var bx = x + 34, by = y + 36;
    T.disc(ctx, bx, by, 22, u.color, 2.2, 'rgba(70,42,22,0.65)');
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.ellipse(bx - 6, by - 9, 10, 6, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff9ec'; ctx.font = 'bold 24px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(u.glyph, bx, by + 1);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left'; ctx.fillStyle = A.ink; ctx.font = 'bold 19px ' + FONT;
    ctx.fillText(u.name, x + 62, y + 41, w - 108);
    ctx.textAlign = 'right'; ctx.fillStyle = A.ink3; ctx.font = 'bold 14px ' + FONT;
    ctx.fillText('Lv.' + G.L[u.id], x + w - 12, y + 40);
    ctx.textAlign = 'left'; ctx.fillStyle = A.ink2; ctx.font = '14.5px ' + FONT;
    ctx.fillText(u.effect, x + 14, y + 82, w - 28);

    var maxed = upgradeMaxed(u);
    var bw = w - 24, bh = 40, bx0 = x + 12, by0 = y + 99 + (pressed ? 1.8 : 0);
    var tx = T.aBtn(ctx, bx0, by0, bw, bh, 10, maxed ? 'gold' : (can ? 'primary' : 'disabled'), { shadow: pressed ? 0.4 : 2 });
    ctx.font = 'bold 17px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = tx;
    ctx.fillText(maxed ? '已满级' : '升级  ¥' + cost.toLocaleString('en-US'), bx0 + bw / 2, by0 + bh / 2 + 1, bw - 12);
    ctx.textBaseline = 'alphabetic';
  }

  // 技能面板：12 个技能按 3 系 × 4 行排布，点卡片消耗技能点升级（T1=1 / T2=2 / T3=3 点/级）
  function drawSkillGrid() {
    var A = T.A, list = CFG.skills || [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i], r = skillRect(i), lv = skillLv(s.id), maxed = lv >= s.max;
      var sh = G.cards[s.id] || 0, ox = sh > 0 ? Math.sin(sh * 90) * 5 : 0;
      var x = r.x + ox, y = r.y, w = r.w, h = r.h;
      var can = !maxed && G.sp >= skillCost(s);
      var sc = bumpScale(s.id) * (isPressed(r) ? 0.955 : 1);
      if (sc !== 1) {
        var scx = x + w / 2, scy = y + h / 2;
        ctx.save(); ctx.translate(scx, scy); ctx.scale(sc, sc); ctx.translate(-scx, -scy);
      }
      if (isPressed(r)) { ctx.save(); ctx.shadowColor = 'rgba(53,32,18,0.32)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 4; }
      T.aCard(ctx, x, y, w, h, 10, A.card, { ink: can ? A.org : '#a98a64', lw: can ? 1.8 : 1.3, shadow: 0, inner: false });
      if (isPressed(r)) ctx.restore();
      // 图标
      T.disc(ctx, x + 21, y + 21, 13, s.color, 1.6, 'rgba(70,42,22,0.55)');
      ctx.fillStyle = '#fff9ec'; ctx.font = 'bold 14px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.glyph, x + 21, y + 22);
      // 名称 + 等级
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = A.ink; ctx.font = 'bold 15px ' + FONT;
      ctx.fillText(s.name, x + 39, y + 26, w - 78);
      ctx.textAlign = 'right'; ctx.fillStyle = maxed ? '#b8860b' : A.ink3; ctx.font = 'bold 13px ' + FONT;
      ctx.fillText(lv + '/' + s.max, x + w - 8, y + 25);
      // 效果
      ctx.textAlign = 'left'; ctx.fillStyle = A.ink2; ctx.font = '11px ' + FONT;
      ctx.fillText(s.effect, x + 9, y + 46, w - 18);
      // 消耗 / 状态
      ctx.textAlign = 'right'; ctx.font = 'bold 12px ' + FONT;
      ctx.fillStyle = maxed ? '#b8860b' : (can ? '#2f7f63' : A.ink3);
      ctx.fillText(maxed ? '已满级' : (skillCost(s) + '点'), x + w - 9, y + h - 8);
      if (sc !== 1) ctx.restore();
    }
  }

  // M7.3：洗点重分配 —— 返还全部已花费技能点（各技能清零）
  function respecSpent() {
    var list = CFG.skills || [], n = 0;
    for (var i = 0; i < list.length; i++) n += (G.skills[list[i].id] || 0) * skillCost(list[i]);
    return n;
  }
  function tryRespec() {
    var spent = respecSpent();
    if (spent <= 0) {
      G.pops.push({ x: scW() / 2, y: 400, vy: -55, life: 0.85, max: 0.85, tag: true, text: '还没有加过技能点', size: 26, color: '#ffd25a' });
      SFX.deny(); return;
    }
    var list = CFG.skills || [];
    for (var i = 0; i < list.length; i++) G.skills[list[i].id] = 0;
    G.sp += spent;
    G.cards = {};
    saveGame(); SFX.buy();
    G.pops.push({ x: scW() / 2, y: 400, vy: -55, life: 1.0, max: 1.0, tag: true, text: '已洗点 · 返还 ' + spent + ' 点技能点', size: 27, color: '#9be7b4' });
  }
  function drawRespecBtn() {
    var spent = respecSpent(), r = respecRect(), pr = isPressed(r), yo = pr ? 2 : 0;
    var tx = T.aBtn(ctx, r.x, r.y + yo, r.w, r.h, 9, spent > 0 ? 'primary' : 'disabled', { shadow: pr ? 0.4 : 2 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = tx; ctx.font = 'bold 15px ' + FONT;
    ctx.fillText(spent > 0 ? ('洗点重分配  ·  返还 ' + spent + ' 点') : '洗点重分配（暂无可返还技能点）', r.x + r.w / 2, r.y + r.h / 2 + 1 + yo, r.w - 14);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
  }

  // 连锁加盟按钮（进入第 4 章后出现在面板底栏）
  function drawRebirthBtn() {
    if (G.shutter.active) return;
    if (G.chapter < ((CFG.rebirth && CFG.rebirth.unlockChapter) || 3)) return;
    var r = rebirthRect(), pr = isPressed(r), yo = pr ? 2 : 0;
    var tx = T.aBtn(ctx, r.x, r.y + yo, r.w, r.h, 9, 'gold', { shadow: pr ? 0.4 : 2 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = tx; ctx.font = 'bold 15px ' + FONT;
    ctx.fillText('连锁加盟 ☆', r.x + r.w / 2, r.y + r.h / 2 + 1 + yo, r.w - 8);
    ctx.textBaseline = 'alphabetic';
  }

  // M7：工具切换栏（面板底部横排，方案 A 搪瓷工具牌 + 3D 渲染工具图标）
  function drawToolDock() {
    if (G.shutter.active) return;
    var A = T.A, list = CFG.tools || [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i], r = toolRect(i);
      var owned = toolUnlocked(t.id), on = G.tool === t.id;
      var sh = G.cards['tool_' + t.id] || 0, ox = sh > 0 ? Math.sin(sh * 90) * 4 : 0;
      var x = r.x + ox, y = r.y, w = r.w, h = r.h;
      var sc = (on ? 1.03 : 1) * bumpScale('tool_' + t.id) * (isPressed(r) ? 0.955 : 1);
      if (on && G.toolPopT < 0.6) { var tp = G.toolPopT; sc += 0.11 * Math.exp(-tp * 7.5) * Math.sin(tp * 30); }
      ctx.save();
      if (sc !== 1) { ctx.translate(x + w / 2, y + h / 2); ctx.scale(sc, sc); ctx.translate(-(x + w / 2), -(y + h / 2)); }
      T.aCard(ctx, x, y, w, h, 10, on ? '#fff8e8' : (owned ? '#f6e7cd' : A.sand),
        { ink: on ? A.teal : A.b4, lw: on ? 2 : 1.5, shadow: on ? 1.5 : 0, shadowColor: A.tealEdge, inner: on, innerColor: 'rgba(255,253,246,0.75)' });
      // 3D 工具图标（未解锁压暗）
      var icx = x + w / 2, icy = y + 19;
      var okIcon = drawToolIcon(t.id, icx, icy, 56, 30, owned ? 1 : 0.62);
      if (!okIcon) {
        T.disc(ctx, icx, icy, 12, owned ? t.color : '#b3a189', 1.4, 'rgba(70,42,22,0.45)');
        ctx.fillStyle = '#fff8ea'; ctx.font = 'bold 13px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(t.glyph, icx, icy + 1);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = on ? '#1f6f68' : A.ink; ctx.font = 'bold 11.5px ' + FONT;
      ctx.fillText(t.name, x + w / 2, y + 44, w - 4);
      if (on) {
        ctx.fillStyle = A.teal; ctx.font = 'bold 10px ' + FONT;
        ctx.fillText('使用中', x + w / 2, y + 57);
        ctx.beginPath(); ctx.arc(x + w - 9, y + 9, 3.5, 0, Math.PI * 2); ctx.fillStyle = A.teal; ctx.fill();
        ctx.strokeStyle = '#fff8e8'; ctx.lineWidth = 1.5; ctx.stroke();
      } else if (owned) {
        ctx.fillStyle = '#2f7f63'; ctx.font = 'bold 10px ' + FONT;
        ctx.fillText('已拥有', x + w / 2, y + 57);
      } else {
        ctx.fillStyle = A.mute; ctx.font = 'bold 10px ' + FONT;
        var pt = t.price >= 10000 ? ('¥' + (t.price / 10000) + '万') : ('¥' + t.price);
        ctx.fillText(pt, x + w / 2, y + 57, w - 4);
      }
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }
  }

  function tapTool(t) {
    if (toolUnlocked(t.id)) {
      if (G.tool === t.id) return;
      G.tool = t.id;
      G.toolPopT = 0;
      SFX.coin();
      saveGame();
      G.pops.push({ x: scW() / 2, y: 300, vy: -40, life: 0.9, max: 0.9, tag: true, text: '换上 ' + t.name + ' · ' + t.tip, size: 26, color: '#fff3d6' });
      return;
    }
    if (G.money >= t.price) {
      G.money -= t.price;
      G.toolsOwned[t.id] = true;
      G.tool = t.id;
      G.toolPopT = 0;
      G.bumps['tool_' + t.id] = 0.3;
      SFX.buy();
      saveGame();
      G.pops.push({ x: scW() / 2, y: 300, vy: -40, life: 1.1, max: 1.1, tag: true, text: '解锁 ' + t.name + '！' + t.tip, size: 28, color: '#ffd25a' });
    } else {
      G.cards['tool_' + t.id] = 0.28;
      SFX.deny();
      G.pops.push({ x: scW() / 2, y: 300, vy: -40, life: 0.9, max: 0.9, tag: true, text: '金币不足，解锁 ' + t.name + ' 需 ¥' + fmtInt(t.price), size: 24, color: '#ffb0a0' });
    }
  }

  // 连锁加盟确认弹窗
  function drawRebirthModal() {
    if (!G.rebirthModal) return;
    var A = T.A;
    var mp = easeOutBack(Math.min(1, G.rebirthT));
    ctx.fillStyle = 'rgba(30,20,14,' + (0.62 * Math.min(1, G.rebirthT * 2.2)).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
    // 整个弹窗（含按钮）一起回弹放大入场
    ctx.save();
    ctx.translate(scW() / 2, H / 2); ctx.scale(0.84 + 0.16 * mp, 0.84 + 0.16 * mp); ctx.translate(-scW() / 2, -H / 2);
    ctx.save();
    ctx.translate(scW() / 2, H / 2);
    T.aCard(ctx, -296, -232, 600, 464, 20, A.card, { ink: A.b2, lw: 3, shadow: 4, shadowColor: 'rgba(40,22,10,0.45)', inner: true });
    T.star(ctx, -258, -206, 15, A.gold);
    T.star(ctx, 258, -206, 15, A.gold);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = A.org; ctx.font = 'bold 38px ' + FONT;
    ctx.fillText('连锁加盟', 0, -190);
    ctx.fillStyle = A.ink; ctx.font = 'bold 24px ' + FONT;
    ctx.fillText('当前累计营业额 ¥' + fmtInt(G.cum), 0, -132);
    ctx.fillStyle = A.ink2; ctx.font = 'bold 21px ' + FONT;
    ctx.fillText('重置：金币、设备升级、章节进度', 0, -82);
    ctx.fillText('保留：老板等级、技能、车型熟练度', 0, -46);
    ctx.fillStyle = A.org; ctx.font = 'bold 28px ' + FONT;
    ctx.fillText('获得 1 颗品牌星 → 全局小费 ×' + Math.pow((CFG.rebirth && CFG.rebirth.starMult) || 2, G.stars + 1), 0, 18);
    ctx.fillStyle = A.ink2; ctx.font = 'bold 20px ' + FONT;
    ctx.fillText('当前品牌星 ' + G.stars + ' 颗（全局小费 ×' + starMult() + '）', 0, 62);
    ctx.restore();
    var c = rebirthCancelRect(), k = rebirthConfirmRect();
    var prc = isPressed(c), prk = isPressed(k);
    var txc = T.aBtn(ctx, c.x, c.y + (prc ? 2 : 0), c.w, c.h, 18, 'plain', { shadow: prc ? 0.5 : 3 });
    var txk = T.aBtn(ctx, k.x, k.y + (prk ? 2 : 0), k.w, k.h, 18, 'danger', { shadow: prk ? 0.5 : 3 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = txc; ctx.font = 'bold 26px ' + FONT;
    ctx.fillText('再想想', c.x + c.w / 2, c.y + c.h / 2 + 1 + (prc ? 2 : 0));
    ctx.fillStyle = txk; ctx.font = 'bold 26px ' + FONT;
    ctx.fillText('确认加盟', k.x + k.w / 2, k.y + k.h / 2 + 1 + (prk ? 2 : 0));
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

function drawPanel() {
    if (G.panelOpen < 0.15) { drawCollapsedBar(); return; }
    var A = T.A;
    var px = panelX();
    ctx.save();
    ctx.beginPath(); ctx.rect(px, CFG.HUD_H, W - px, H - CFG.HUD_H); ctx.clip();
    T.aPanelBg(ctx, px, CFG.HUD_H, W - px, H - CFG.HUD_H);
    var sg = ctx.createLinearGradient(px, 0, px + 16, 0);
    sg.addColorStop(0, 'rgba(40,22,8,0.18)'); sg.addColorStop(1, 'rgba(40,22,8,0)');
    ctx.fillStyle = sg; ctx.fillRect(px + 3, CFG.HUD_H, 16, H - CFG.HUD_H);
    ctx.fillStyle = A.b1; ctx.fillRect(px, CFG.HUD_H, 3, H - CFG.HUD_H);
    ctx.fillStyle = 'rgba(60,35,15,0.10)'; ctx.fillRect(px + 3, CFG.HUD_H, W - px, 4);
    // 面板滑入/滑出时内容淡入淡出（背景与木边保持实心，避免裁切生硬）
    var openA = clamp((G.panelOpen - 0.15) / 0.55, 0, 1);
    ctx.globalAlpha = openA;

    var tabs = panelTabs(), cur = Math.min(G.page, tabs.length - 1);
    var tab = tabs[cur];

    // 标题行 + 右侧提示 pill
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = A.ink;
    ctx.font = 'bold 23px ' + FONT;
    ctx.fillText(tab.skill ? ('老板 Lv.' + G.lv) : '设备升级', PX, 114);
    var hint = tab.skill ? ('可用技能点 ' + G.sp) : '价格每级 ×2';
    ctx.font = 'bold 12px ' + FONT;
    var hw = ctx.measureText(hint).width + 22, hy = 102;
    T.rr(ctx, PX + PW - hw, hy, hw, 24, 12);
    ctx.fillStyle = '#efdfc2'; ctx.fill();
    ctx.save(); ctx.strokeStyle = '#c9a97e'; ctx.lineWidth = 1.5; T.rr(ctx, PX + PW - hw, hy, hw, 24, 12); ctx.stroke(); ctx.restore();
    ctx.textAlign = 'center'; ctx.fillStyle = '#7a5637'; ctx.font = 'bold 12px ' + FONT;
    ctx.fillText(hint, PX + PW - hw / 2, hy + 13);

    // 页签行（搪瓷页签：激活橙底白字 / 未激活米底棕字；按下下沉 2px）
    for (var ti = 0; ti < tabs.length; ti++) {
      var tr = tabRect(ti, tabs.length), on = ti === cur, pr = isPressed(tr), ty = tr.y + (pr ? 2 : 0);
      T.aBtn(ctx, tr.x, ty, tr.w, tr.h, 9, on ? 'primary' : 'plain', { shadow: pr ? 0.4 : 2 });
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = on ? '#fff7e8' : '#6b4a30';
      if (tabs[ti].skill) {
        var lab = '技能', pts = G.sp + '点';
        ctx.font = 'bold 14px ' + FONT;
        var w1 = ctx.measureText(lab).width;
        ctx.font = 'bold 11px ' + FONT;
        var w2 = ctx.measureText(pts).width + 12;
        var sx0 = tr.x + tr.w / 2 - (w1 + 5 + w2) / 2;
        ctx.textAlign = 'left'; ctx.font = 'bold 14px ' + FONT; ctx.fillStyle = on ? '#fff7e8' : '#6b4a30';
        ctx.fillText(lab, sx0, ty + tr.h / 2 + 1);
        var pbx = sx0 + w1 + 5, pcy = ty + tr.h / 2;
        T.rr(ctx, pbx, pcy - 9, w2, 18, 9);
        ctx.fillStyle = on ? 'rgba(255,245,230,0.28)' : '#ecd7b4'; ctx.fill();
        ctx.fillStyle = on ? '#fff3dc' : '#7a5637'; ctx.font = 'bold 11px ' + FONT; ctx.textAlign = 'center';
        ctx.fillText(pts, pbx + w2 / 2, pcy + 1);
      } else {
        ctx.font = 'bold ' + (tabs.length >= 6 ? 12.5 : 14) + 'px ' + FONT;
        ctx.fillText(tabs[ti].label, tr.x + tr.w / 2, ty + tr.h / 2 + 1, tr.w - 4);
      }
    }

    // 卡片页 / 技能页（切页签：内容上滑 8px + 淡入）
    var tabP = easeOutCubic(G.tabAnim);
    ctx.save();
    ctx.globalAlpha = openA * tabP;
    ctx.translate(0, (1 - tabP) * 8);
    if (tab.skill) {
      drawSkillGrid();
      drawRespecBtn();
    } else {
      for (var i = 0; i < tab.ids.length; i++) {
        var u = upgradeById(tab.ids[i]);
        if (!u) continue;
        var r = cardRect(i);
        var cost = upgradeCost(u);
        var can = G.money >= cost && !upgradeMaxed(u);
        var sh = G.cards[u.id] || 0;
        var ox = sh > 0 ? Math.sin(sh * 90) * 6 : 0;
        var pr = isPressed(r);
        var bsc = bumpScale(u.id) * (pr ? 0.97 : 1);
        if (bsc !== 1) {
          var bcx = r.x + r.w / 2, bcy = r.y + r.h / 2;
          ctx.save(); ctx.translate(bcx, bcy); ctx.scale(bsc, bsc); ctx.translate(-bcx, -bcy);
        }
        drawCard(u, r.x + ox, r.y, r.w, r.h, cost, can, pr);
        if (bsc !== 1) ctx.restore();
      }
      // 下一章解锁提示条（虚线牛皮纸条 + 小锁）
      var nxc = CFG.chapters[G.chapter + 1];
      var tipTxt = '已解锁全部设备';
      if (nxc) {
        var names = [];
        for (var ui = 0; ui < nxc.upgrades.length; ui++) {
          var uu = upgradeById(nxc.upgrades[ui]);
          if (uu) names.push(uu.name);
        }
        tipTxt = '第 ' + nxc.no + ' 章解锁：' + names.join(' · ');
      }
      T.rr(ctx, PX, 506, PW, 36, 9);
      ctx.fillStyle = '#f1e0c3'; ctx.fill();
      ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = '#b08d63'; ctx.lineWidth = 1.5;
      T.rr(ctx, PX, 506, PW, 36, 9); ctx.stroke(); ctx.restore();
      drawLockIcon(PX + 17, 525, '#8a6a4e');
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7a5b40'; ctx.font = 'bold 13px ' + FONT;
      ctx.fillText(tipTxt, PX + 31, 525, PW - 42);
    }
    ctx.restore();

    // 手持工具坞（面板底部横排，3D 工具图标）
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = A.ink; ctx.font = 'bold 15px ' + FONT;
    ctx.fillText('手持工具', PX, 558);
    ctx.textAlign = 'right'; ctx.fillStyle = A.ink3; ctx.font = '12px ' + FONT;
    ctx.fillText('点一下切换 / 金币解锁', PX + PW, 558);
    drawToolDock();

    // 当前工具 × 当前污渍 契合条（带 3D 工具图标）
    var ct = curTool(), dt = stageDirtType(G.stage), ce = toolEff(ct, dt);
    var dn = (CFG.dirtNames && CFG.dirtNames[dt]) || '';
    T.aCard(ctx, PX, 648, PW, 36, 9, A.card, { ink: 'rgba(123,86,56,0.85)', lw: 1.5, shadow: 2, shadowColor: 'rgba(90,58,32,0.32)', inner: false });
    var fOk = drawToolIcon(ct.id, PX + 22, 666, 32, 24, 1);
    if (!fOk) {
      T.disc(ctx, PX + 22, 666, 11, ct.color, 1.2, 'rgba(70,42,22,0.5)');
      ctx.fillStyle = '#fff8ea'; ctx.font = 'bold 12px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(ct.glyph, PX + 22, 667);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = ce >= 1.5 ? '#2f8f4e' : (ce < 0.8 ? '#c9483f' : A.ink);
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillText(ct.name + ' · ' + dn + ' ×' + ce.toFixed(1), PX + 40 + (PW - 48) / 2, 667, PW - 56);

    // 底栏：重置存档 / 连锁加盟 / 收起（按压下沉）
    var rb = resetBtnRect(), armed = G.resetArm > G.time;
    if (armed) {
      var rpr = isPressed(rb), ryo = rpr ? 2 : 0;
      var etx = T.aBtn(ctx, rb.x, rb.y + ryo, rb.w, rb.h, 9, 'danger', { shadow: rpr ? 0.4 : 2 });
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = etx; ctx.font = 'bold 13.5px ' + FONT;
      ctx.fillText('确认重置?', rb.x + rb.w / 2, rb.y + rb.h / 2 + 1 + ryo, rb.w - 6);
    } else {
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = A.mute; ctx.font = '12.5px ' + FONT;
      ctx.fillText('重置存档', rb.x + 2, rb.y + rb.h / 2 + 1);
      var rw = ctx.measureText('重置存档').width;
      ctx.fillStyle = 'rgba(150,121,90,0.7)'; ctx.fillRect(rb.x + 2, rb.y + rb.h / 2 + 9, rw, 1.2);
    }
    drawRebirthBtn();
    var cb = panelCollapseRect(), cpr = isPressed(cb), cyo = cpr ? 2 : 0;
    var colTx = T.aBtn(ctx, cb.x, cb.y + cyo, cb.w, cb.h, 10, 'wood', { shadow: cpr ? 0.4 : 2.5 });
    ctx.fillStyle = colTx; ctx.font = 'bold 15px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('收起 ›', cb.x + cb.w / 2, cb.y + cb.h / 2 + 1 + cyo);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  // 收起态：右侧 46px 木纹竖条（‹ 展开 + 设/技 小牌），左下契合小条（3D 工具图标），右下缩放控件
  function drawCollapsedBar() {
    var A = T.A, bx = W - 46;
    var g = ctx.createLinearGradient(0, CFG.HUD_H, 0, H);
    g.addColorStop(0, '#6f4a2e'); g.addColorStop(1, '#59371e');
    ctx.fillStyle = g; ctx.fillRect(bx, CFG.HUD_H, 46, H - CFG.HUD_H);
    ctx.save();
    for (var gi = 0; gi < 6; gi++) { ctx.fillStyle = gi % 2 ? 'rgba(0,0,0,0.07)' : 'rgba(255,215,160,0.045)'; ctx.fillRect(bx + 6 + gi * 7, CFG.HUD_H, 2, H - CFG.HUD_H); }
    ctx.restore();
    var sg = ctx.createLinearGradient(bx, 0, bx + 14, 0);
    sg.addColorStop(0, 'rgba(20,10,4,0.35)'); sg.addColorStop(1, 'rgba(20,10,4,0)');
    ctx.fillStyle = sg; ctx.fillRect(bx, CFG.HUD_H, 14, H - CFG.HUD_H);
    ctx.fillStyle = A.b1; ctx.fillRect(bx, CFG.HUD_H, 2.5, H - CFG.HUD_H);

    var t = edgeToggleRect(), tpr = isPressed(t), tyo = tpr ? 2 : 0;
    if (tpr) { T.rr(ctx, t.x + 1, t.y, t.w - 2, t.h, 8); ctx.fillStyle = 'rgba(255,235,200,0.22)'; ctx.fill(); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff1d8';
    ctx.font = 'bold 15px ' + FONT; ctx.fillText('‹', t.x + t.w / 2, t.y + 15 + tyo);
    ctx.font = 'bold 13px ' + FONT;
    ctx.fillText('展', t.x + t.w / 2, t.y + 32 + tyo);
    ctx.fillText('开', t.x + t.w / 2, t.y + 47 + tyo);
    ctx.fillStyle = 'rgba(255,220,170,0.25)'; ctx.fillRect(t.x + 2, t.y + t.h + 4, t.w - 4, 1.5);

    var tabs = panelTabs();
    var mi = [{ i: 0, g: '设' }, { i: tabs.length - 1, g: '技' }];
    for (var k = 0; k < mi.length; k++) {
      var r = miniTabRect(k), mpr = isPressed(r), myo = mpr ? 2 : 0;
      T.aCard(ctx, r.x, r.y + myo, r.w, r.h, 8, '#fff3dd', { ink: '#b8412a', lw: 1.5, shadow: mpr ? 0.4 : 2, shadowColor: '#7e2a18', inner: false });
      ctx.fillStyle = '#8a3520'; ctx.font = 'bold 16px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(mi[k].g, r.x + r.w / 2, r.y + r.h / 2 + 1 + myo);
      if (k === 1 && G.sp > 0) T.disc(ctx, r.x + r.w - 4, r.y + 4 + myo, 6, A.org, 0);
    }

    // 收起态左下：契合小条（3D 工具图标 + 文字）
    var ct = curTool(), dt = stageDirtType(G.stage), ce = toolEff(ct, dt);
    var dn = (CFG.dirtNames && CFG.dirtNames[dt]) || '';
    var txt = ct.name + ' · ' + dn + ' ×' + ce.toFixed(1);
    ctx.font = 'bold 13px ' + FONT;
    var tw = Math.min(262, ctx.measureText(txt).width), bw = 58 + tw + 12;
    T.aCard(ctx, 14, 700, bw, 40, 20, A.cream, { ink: A.b1, lw: 2, shadow: 2, shadowColor: '#35200f', inner: false });
    var okI = drawToolIcon(ct.id, 36, 719, 34, 26, 1);
    if (!okI) T.disc(ctx, 36, 719, 12, ct.color, 1.2, 'rgba(70,42,22,0.5)');
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = ce >= 1.5 ? '#2f8f4e' : (ce < 0.8 ? '#c9483f' : A.ink);
    ctx.font = 'bold 13px ' + FONT;
    ctx.fillText(txt, 58, 721, 262);

    drawZoomCtl();
    ctx.textBaseline = 'alphabetic';
  }

  // 右下角手动缩放控件（− 100% ＋）
  function drawZoomCtl() {
    var r = zoomCtlRect(), A = T.A;
    T.aCard(ctx, r.x, r.y, r.w, r.h, 20, A.cream, { ink: A.b1, lw: 2, shadow: 2, shadowColor: '#35200f', inner: false });
    var mr = zoomMinusRect(), pr = zoomPlusRect();
    var mpr = isPressed(mr), ppr = isPressed(pr);
    if (mpr) { T.disc(ctx, mr.x + mr.w / 2, mr.y + mr.h / 2, mr.h / 2 - 3, 'rgba(90,58,32,0.16)', 0); }
    if (ppr) { T.disc(ctx, pr.x + pr.w / 2, pr.y + pr.h / 2, pr.h / 2 - 3, 'rgba(90,58,32,0.16)', 0); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = A.ink;
    ctx.font = 'bold 22px ' + FONT;
    ctx.fillText('−', mr.x + mr.w / 2, r.y + r.h / 2 + 1 + (mpr ? 1.5 : 0));
    ctx.fillText('＋', pr.x + pr.w / 2, r.y + r.h / 2 + (ppr ? 1.5 : 0));
    ctx.font = 'bold 15px ' + FONT; ctx.fillStyle = A.ink2;
    ctx.fillText(Math.round(zoomClamp(G.zoomUser, G.camStage) * 100) + '%', r.x + r.w / 2, r.y + r.h / 2 + 1);
  }

  function drawBanners() {
    if (G.shutter.active) return;

    // 结算 / 完美 卡片（巨无霸收工时改为下方的「通关结局卡」）
    if (G.state === 'settled' && G.car && !G.ending) {
      var car = G.car;
      var p = Math.min(1, G.stateT / 0.18);
      var ease = easeOutBack(p);
      ctx.save();
      ctx.globalAlpha = Math.min(1, G.stateT / 0.1);
      ctx.translate(scW() / 2, H / 2 - 36);
      var sc = 0.82 + 0.18 * ease;
      ctx.scale(sc, sc);
      ctx.rotate(-0.02 * p);
      T.aCard(ctx, -190, -114, 380, 240, 24, T.A.card, { ink: T.A.b2, lw: 3.5, shadow: 4, shadowColor: 'rgba(53,32,18,0.42)', inner: true });
      if (car.perfect) {
        T.star(ctx, -160, -92, 15, T.A.gold);
        T.star(ctx, 160, -92, 15, T.A.gold);
        T.star(ctx, 0, -120, 11, T.A.gold);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 40px ' + FONT;
      ctx.fillStyle = car.perfect ? T.A.org : T.A.ink;
      ctx.fillText(car.perfect ? '完美洗车！' : '收工结算', 0, -72);
      ctx.font = 'bold 58px ' + FONT; ctx.fillStyle = T.A.org;
      ctx.fillText('+¥' + fmtAmt(car.gain), 0, -8);
      ctx.font = 'bold 21px ' + FONT; ctx.fillStyle = T.A.ink2;
      var subTxt = car.perfect ? '含完美奖励 +¥' + fmtAmt(car.bonus) : '清洁度 ' + Math.round(car.clean * 100) + '% · 擦到 100% 可拿完美奖励';
      if (car.vip) subTxt = '★ 贵客 ×3 · ' + subTxt;
      ctx.fillText(subTxt, 0, 52);
      ctx.font = 'bold 19px ' + FONT; ctx.fillStyle = '#b06bff';
      var mstS = masteryMult(car.veh.id);
      ctx.fillText('老板经验 +' + (car.xpGain || 0) + (mstS > 1 ? ' · 熟练度 ×' + mstS : ''), 0, 94);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }

    // 通关结局卡（巨无霸收工）：通关统计 + 进入自由模式（按钮命中区见 endingBtnRect）
    if (G.state === 'settled' && G.car && G.car.boss && G.ending) {
      var ecar = G.car;
      var ep = Math.min(1, G.stateT / 0.28), eEase = easeOutBack(ep);
      ctx.save();
      ctx.globalAlpha = Math.min(1, G.stateT / 0.15);
      ctx.translate(scW() / 2, H / 2 - 6);
      var es = 0.84 + 0.16 * eEase;
      ctx.scale(es, es);
      T.aCard(ctx, -310, -200, 620, 400, 26, T.A.card, { ink: T.A.b2, lw: 3.8, shadow: 5, shadowColor: 'rgba(53,32,18,0.45)', inner: true });
      ctx.save(); T.rr(ctx, -302, -192, 604, 78, 18); ctx.clip(); T.aWood(ctx, -310, -200, 620, 100); ctx.restore();
      T.star(ctx, -262, -150, 15, T.A.gold);
      T.star(ctx, 262, -150, 15, T.A.gold);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 42px ' + FONT;
      ctx.fillText('★ 恭 喜 通 关 ★', 0, -150);
      ctx.fillStyle = T.A.org; ctx.font = 'bold 54px ' + FONT;
      ctx.fillText('+¥' + fmtAmt(ecar.gain), 0, -68);
      ctx.fillStyle = T.A.ink; ctx.font = 'bold 25px ' + FONT;
      ctx.fillText(ecar.perfect ? '巨无霸「移动城堡」完美洗净！' : '巨无霸「移动城堡」洗净收工！', 0, -16);
      ctx.fillStyle = T.A.ink2; ctx.font = 'bold 20px ' + FONT;
      ctx.fillText('老王洗车房 → 升级为「洗车帝国」，解锁自由模式', 0, 22);
      var estats = [['累计营业额', '¥' + fmtInt(G.cum)], ['洗车总数', G.carsWashed + ' 辆'], ['老板等级', 'Lv.' + G.lv + (G.stars > 0 ? ' · ★×' + G.stars : '')]];
      for (var esi = 0; esi < estats.length; esi++) {
        var esx = -216 + esi * 148, esy = 46, esw = 136, esh = 58;
        T.aCard(ctx, esx, esy, esw, esh, 12, '#fff8ea', { ink: T.A.b1, lw: 1.8, shadow: 2, shadowColor: 'rgba(74,46,26,0.28)', inner: false });
        ctx.fillStyle = T.A.ink3; ctx.font = 'bold 14px ' + FONT;
        ctx.fillText(estats[esi][0], esx + esw / 2, esy + 18);
        ctx.fillStyle = T.A.ink; ctx.font = 'bold 19px ' + FONT;
        ctx.fillText(estats[esi][1], esx + esw / 2, esy + 40, esw - 10);
      }
      var ebr = endingBtnRect();
      var ebx = ebr.x - scW() / 2, eby = ebr.y - (H / 2 - 6), ebcy = eby + ebr.h / 2;
      var epulse = 1 + 0.03 * Math.sin(G.time * 6);
      var ebpr = isPressed(ebr), ebyo = ebpr ? 2.5 : 0;
      ctx.save();
      ctx.translate(0, ebcy); ctx.scale(epulse, epulse); ctx.translate(0, -ebcy);
      T.aBtn(ctx, ebx, eby + ebyo, ebr.w, ebr.h, 18, 'gold', { lw: 2.4, shadow: ebpr ? 0.6 : 3 });
      ctx.fillStyle = '#3a1e0a'; ctx.font = 'bold 27px ' + FONT;
      ctx.fillText('继续自由经营  →', 0, ebcy + 1 + ebyo);
      ctx.restore();
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }

    // 贵客包场提示牌（本车收益 ×3）
    if (G.car && G.car.vip && !G.car.settled && (G.state === 'wash' || G.state === 'enter' || G.state === 'leave') && !G.chapterDone) {
      var pulseV = 1 + 0.02 * Math.sin(G.time * 5);
      var vx = scW() - 320, vy0 = 648;
      ctx.save();
      ctx.translate(vx + 150, vy0 + 23); ctx.scale(pulseV, pulseV); ctx.translate(-(vx + 150), -(vy0 + 23));
      T.aBtn(ctx, vx, vy0, 300, 46, 15, 'gold', { lw: 2.2 });
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3a1e0a'; ctx.font = 'bold 21px ' + FONT;
      ctx.fillText('★ 贵客包场 · 收益 ×3', vx + 150, vy0 + 24);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }

    // 新手提示（第一辆车、还没开始擦）
    if (!G.chapterDone && G.carsWashed === 0 && G.state === 'wash' && G.car && !G.car.boss && G.car.clean < 0.02 && G.stagePhase === 'work') {
      T.aCard(ctx, scW() / 2 - 190, 154, 380, 44, 16, T.A.card, { ink: T.A.b2, lw: 2, shadow: 2, shadowColor: 'rgba(74,46,26,0.32)', inner: false });
      ctx.fillStyle = T.A.ink; ctx.font = 'bold 20px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('按住拖动，把镜头里的泥冲干净', scW() / 2, 177);
      ctx.textBaseline = 'alphabetic';
    }

    // 章节完成横幅（常驻，带「前往下一章」按钮；最后一章则显示全部通关）
    if (G.chapterDone && G.bannerT <= 0) {
      var ch = curChapter();
      var hasNext = G.chapter < CFG.chapters.length - 1;
      var t = G.time;
      var bp = clamp(G.bannerInT / 0.3, 0, 1), bE = easeOutBack(bp);
      ctx.save();
      ctx.globalAlpha = Math.min(1, bp * 2.2);
      ctx.translate(scW() / 2, H / 2);
      ctx.scale(0.84 + 0.16 * bE, 0.84 + 0.16 * bE);
      T.aCard(ctx, -270, -92, 540, 330, 20, T.A.card, { ink: T.A.b2, lw: 3, shadow: 4, shadowColor: 'rgba(53,32,18,0.42)', inner: true });
      T.star(ctx, -232, -62, 16, T.A.gold);
      T.star(ctx, 232, -62, 16, T.A.gold);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var isBossCh = !!ch.boss && !hasNext && !G.bossDone;
      ctx.fillStyle = T.A.org; ctx.font = 'bold 38px ' + FONT;
      ctx.fillText(isBossCh ? '天降订单 · 巨无霸' : ('第 ' + ch.no + ' 章 · ' + ch.title + ' 完成！'), 0, -46);
      ctx.fillStyle = T.A.ink; ctx.font = 'bold 25px ' + FONT;
      ctx.fillText(isBossCh ? ('累计营业额突破 ¥' + fmtInt(chapterTarget()) + '，大订单上门！') : ('累计营业额突破 ¥' + fmtInt(chapterTarget())), 0, 4);
      if (hasNext) {
        var nc = CFG.chapters[G.chapter + 1];
        ctx.fillStyle = T.A.ink2; ctx.font = 'bold 21px ' + FONT;
        ctx.fillText('下一章：第 ' + nc.no + ' 章 · ' + nc.title + '（解锁新车型 + 新设备）', 0, 48);
        // 前往下一章按钮（脉冲 + 按压下沉）
        var bcr = nextChapterRect();
        var bx = bcr.x - scW() / 2, by = bcr.y - H / 2, bcy = by + bcr.h / 2;   // 换算到横幅局部坐标
        var pulse = 1 + 0.03 * Math.sin(t * 6);
        var bcpr = isPressed(bcr), byo = bcpr ? 2.5 : 0;
        ctx.save();
        ctx.translate(0, bcy); ctx.scale(pulse, pulse); ctx.translate(0, -bcy);
        T.aBtn(ctx, bx, by + byo, bcr.w, bcr.h, 18, 'gold', { lw: 2.4, shadow: bcpr ? 0.6 : 3 });
        ctx.fillStyle = '#3a1e0a'; ctx.font = 'bold 27px ' + FONT;
        ctx.fillText('前往第 ' + nc.no + ' 章  →', 0, bcy + 1 + byo);
        ctx.restore();
      } else if (isBossCh) {
        ctx.fillStyle = T.A.ink2; ctx.font = 'bold 21px ' + FONT;
        ctx.fillText('一台 ' + ((CFG.bigBoss && CFG.bigBoss.phases) || 3) + ' 阶段的「移动城堡」开到了门口，钱多活也重', 0, 44, 500);
        ctx.fillStyle = T.A.ink2; ctx.font = 'bold 19px ' + FONT;
        ctx.fillText('每阶段 ' + ((CFG.bigBoss && CFG.bigBoss.perPhase) || 40) + ' 块泥 · 只能手动擦 · 自动设备无效', 0, 74);
        // 接下巨无霸订单按钮（脉冲 + 按压下沉）
        var bcr2 = nextChapterRect();
        var bx2 = bcr2.x - scW() / 2, by2 = bcr2.y - H / 2, bcy2 = by2 + bcr2.h / 2;
        var pulse2 = 1 + 0.03 * Math.sin(t * 6);
        var bcpr2 = isPressed(bcr2), byo2 = bcpr2 ? 2.5 : 0;
        ctx.save();
        ctx.translate(0, bcy2); ctx.scale(pulse2, pulse2); ctx.translate(0, -bcy2);
        T.aBtn(ctx, bx2, by2 + byo2, bcr2.w, bcr2.h, 18, 'gold', { lw: 2.4, shadow: bcpr2 ? 0.6 : 3 });
        ctx.fillStyle = '#3a1e0a'; ctx.font = 'bold 27px ' + FONT;
        ctx.fillText('接下巨无霸订单  →', 0, bcy2 + 1 + byo2);
        ctx.restore();
      } else {
        ctx.fillStyle = T.A.ink2; ctx.font = 'bold 22px ' + FONT;
        ctx.fillText('全部章节已通关！自由经营中，继续刷钱吧', 0, 56);
      }
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }

    // 收工后手动「下一辆」按钮（章节完成横幅显示时由横幅的「前往第 N 章」按钮接管；通关结局卡与巨无霸接单横幅时也不显示）
    if (G.state === 'settled' && G.car && !G.ending && !(G.chapterDone && G.bannerT <= 0 && (G.chapter < CFG.chapters.length - 1 || (curChapter().boss && !G.bossDone)))) {
      var nr = nextCarRect();
      var np = 1 + 0.03 * Math.sin(G.time * 6);
      var npr = isPressed(nr), nyo = npr ? 2.5 : 0;
      ctx.save();
      ctx.translate(nr.x + nr.w / 2, nr.y + nr.h / 2); ctx.scale(np, np); ctx.translate(-(nr.x + nr.w / 2), -(nr.y + nr.h / 2));
      T.aBtn(ctx, nr.x, nr.y + nyo, nr.w, nr.h, 20, 'gold', { lw: 2.4, shadow: npr ? 0.6 : 3 });
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3a1e0a'; ctx.font = 'bold 27px ' + FONT;
      ctx.fillText('下一辆  →', nr.x + nr.w / 2, nr.y + nr.h / 2 + 1 + nyo);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }

    // 新章节开场横幅（木牌 + 从上方滑落回弹）
    if (G.openBannerT > 0) {
      var ch2 = curChapter();
      var t2 = 3.2 - G.openBannerT;
      var sp = clamp(t2 / 0.34, 0, 1), se = easeOutBack(sp);
      ctx.save();
      ctx.globalAlpha = Math.min(1, t2 / 0.18) * Math.min(1, G.openBannerT / 0.4);
      ctx.translate(scW() / 2, H / 2 - (1 - se) * 190);
      ctx.rotate(-0.012 + (1 - sp) * 0.05);
      ctx.save();
      T.rr(ctx, -245, -88, 490, 176, 20); ctx.clip();
      T.aWood(ctx, -245, -88, 490, 176);
      // 木牌中央略压暗，突出字
      var vg = ctx.createLinearGradient(0, -88, 0, 88);
      vg.addColorStop(0, 'rgba(30,14,4,0.10)'); vg.addColorStop(0.5, 'rgba(30,14,4,0.30)'); vg.addColorStop(1, 'rgba(20,8,2,0.42)');
      ctx.fillStyle = vg; ctx.fillRect(-245, -88, 490, 176);
      ctx.restore();
      T.rr(ctx, -245, -88, 490, 176, 20); ctx.strokeStyle = T.A.woodEdge; ctx.lineWidth = 4; ctx.stroke();
      T.rr(ctx, -237, -80, 474, 160, 15); ctx.strokeStyle = 'rgba(255,214,140,0.55)'; ctx.lineWidth = 2; ctx.stroke();
      // 黄铜铆钉
      T.disc(ctx, -222, -66, 5, T.A.brass, 1.2, T.A.woodEdge);
      T.disc(ctx, 222, -66, 5, T.A.brass, 1.2, T.A.woodEdge);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3a1e0a'; ctx.font = 'bold 30px ' + FONT;
      ctx.fillText('第 ' + ch2.no + ' 章', 1, -44);
      ctx.fillStyle = '#ffd98a'; ctx.fillText('第 ' + ch2.no + ' 章', 0, -45);
      ctx.fillStyle = '#3a1e0a'; ctx.font = 'bold 52px ' + FONT;
      ctx.fillText(ch2.title, 1.5, 8);
      ctx.fillStyle = '#fff3d6'; ctx.fillText(ch2.title, 0, 6);
      ctx.fillStyle = 'rgba(255,243,214,0.92)'; ctx.font = 'bold 21px ' + FONT;
      ctx.fillText(ch2.tagline || '', 0, 57);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }
  }

  /* ==================== 封闭房间镜头帧（老王店 · 绕车四段） ==================== */
  function orbitView() {
    var O = WASH.ORBIT;
    if (!O || G.shop !== 0) return null;
    var car = G.car;
    if (!car) {
      var lid = G.orbitLastId;
      if (lid && O.supported(lid) && O.active(lid)) return { id: lid, kind: 'empty' };
      return null;
    }
    var id = car.veh.id;
    if (!O.supported(id) || !O.active(id)) return null;
    if (G.state === 'enter') return { id: id, kind: 'full', dirty: true };
    if (G.state === 'settled' || G.state === 'leave') return { id: id, kind: 'full', dirty: false };
    if (G.state !== 'wash') return null;
    var a = G.camAnim;
    if (a && a.orbit) return { id: id, kind: 'anim', anim: a.orbit, t: a.t / a.dur };
    if (G.camStage < 0) return { id: id, kind: 'full', dirty: false };
    return { id: id, kind: 'station', name: O.STAGE_NAMES[Math.max(0, Math.min(3, G.stage))] };
  }
  function drawOrbit(ov) {
    var O = WASH.ORBIT, car = G.car;
    if (ov.kind === 'empty') { O.drawWideBg(ctx, ov.id, CFG.CAR_X, CFG.FLOOR_Y); return; }
    if (ov.kind === 'full') {
      if (car && O.drawFull(ctx, ov.id, ov.dirty, car.x, car.y, CFG.CAR_X, CFG.FLOOR_Y)) return;
      if (!car) { O.drawWideBg(ctx, ov.id, CFG.CAR_X, CFG.FLOOR_Y); return; }
    }
    if (ov.kind === 'anim' && car) {
      if (O.drawAnim(ctx, ov.id, ov.anim, ov.t, car.x, car.y)) return;
      if (ov.anim.key === 'back_wide' || ov.anim.key === 'wide_front') {
        if (O.drawFull(ctx, ov.id, ov.anim.dirty, car.x, car.y, CFG.CAR_X, CFG.FLOOR_Y)) return;
      }
      ov = { id: ov.id, kind: 'station', name: O.STAGE_NAMES[Math.max(0, Math.min(3, G.stage))] };
    }
    if (ov.kind === 'station' && car) {
      O.drawStationBg(ctx, ov.id, ov.name, car.x, car.y);
      var stO = car.stages && car.stages[G.stage];
      if (O.drawStation(ctx, ov.id, ov.name, car.x, car.y, stO, G.time)) {
        if (stO && stO.mud && !stO.wiped) {
          var hiO = stO.clean >= 0.85 || (G.stage === car.stages.length - 1 && car.clean >= 0.85);
          if (G.state === 'wash' && G.stagePhase === 'work' && hiO && !stO.done) {
            ensureDirtHl(stO);
            var hPulseO = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(G.time * 7));
            ctx.save();
            ctx.globalAlpha = hPulseO;
            O.drawStationHi(ctx, ov.id, ov.name, car.x, car.y, stO);
            ctx.restore();
          }
          if (G.state === 'wash') {
            for (var gbi = 0; gbi < stO.blocks.length; gbi++) {
              var gbO = stO.blocks[gbi];
              if (gbO.gold && !gbO.paid) {
                var mpO = O.mapLocal(stO.mud, gbO.x, gbO.y);
                T.star(ctx, car.x + mpO.x, car.y + mpO.y - 2 * stageScale(car.veh.id), (7 + 1.8 * Math.sin(G.time * 7 + gbi)) * stageScale(car.veh.id), '#ffe066');
              }
            }
          }
        }
        return;
      }
      O.drawStationShadow(ctx, ov.id, ov.name, car.x, car.y);
      drawCar();
      return;
    }
    // 兜底：素材不完整时走旧背景
    drawBackdrop(store());
    drawCar();
    if (G.shop === 0 && WASH.GW && WASH.GW.ready()) WASH.GW.drawLamp(ctx, G.time);
  }

  /* ==================== 方案 B：场地站位渲染（底图 + clean 车 + dirty 污渍层同机位叠合） ==================== */
  // 世界坐标 = 底图像素坐标：底图锚点 (ox, oy) 对齐停车位 (CFG.CAR_X, CFG.FLOOR_Y)，车贴图按 k=bg.ppm/car.ppm 缩放
  // 可擦除污渍层 + 85% 羽化高亮 + 金泥闪星（plate / m14 叠合共用，差异只在 meta 坐标系）
  function drawMudLayer(key, alpha, isCur, cid, meta) {
    var car = G.car;
    if (!isCur || !car || !car.stages || !meta) return;
    var ax = CFG.CAR_X, ay = CFG.FLOOR_Y;
    var st = car.stages[G.stage];
    if (st && st.mud && !st.wiped) {
      var mx = ax - meta.ox, my = ay - meta.oy, mw = st.mud.canvas.width, mh = st.mud.canvas.height;
      ctx.drawImage(st.mud.canvas, mx, my, mw, mh);
      var hiZone = st.clean >= 0.85 || (G.stage === car.stages.length - 1 && car.clean >= 0.85);
      if (G.state === 'wash' && G.stagePhase === 'work' && hiZone && !st.done) {
        var hlC = ensureDirtHl(st);
        var hPulse = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(G.time * 7));
        ctx.save();
        ctx.globalAlpha = alpha * hPulse;
        ctx.drawImage(hlC, mx, my, mw, mh);
        ctx.restore();
      }
      // 金泥块闪星
      if (G.state === 'wash') {
        var bsc = stageScale(cid);
        for (var gi = 0; gi < st.blocks.length; gi++) {
          var gb = st.blocks[gi];
          if (gb.gold && !gb.paid) T.star(ctx, car.x + gb.x, car.y + gb.y - 2 * bsc, (7 + 1.8 * Math.sin(G.time * 7 + gi)) * bsc, '#ffe066');
        }
      }
    }
  }
  function legacyWideMatch(V, venue, cid) {
    // 只有旧 wide 底图与重渲 plate 机位一致（非巨无霸）时，进场/离场才用旧「车横移」表现，避免尺寸/机位跳变
    var pm = V.plateMeta && V.plateMeta(venue, cid, 'wide'), bm = V.bgMeta(venue, 'wide');
    return !!(pm && bm && bm.rw === pm.rw && bm.rh === pm.rh && Math.abs(bm.ox - pm.ox) < 0.6 && Math.abs(bm.oy - pm.oy) < 0.6 && Math.abs(bm.ppm - pm.ppm) < 0.25);
  }
  /* ==================== 车门进出场：车开进/开出场景里的门，空场景等 1 秒 ==================== */
  // 坐标均为 1200×900 场景像素（锚点 ox/oy 取 wide plate meta）；p1=门口，p2=门内
  var TURN_PATH = {
    small_wang:    { p1: [915, 438], p2: [915, 330], s1: 0.42, s2: 0.20, shadowW: 150, clip: [[736, 205], [1092, 195], [1102, 452], [732, 430]] },
    small_azhu:    { p1: [915, 438], p2: [915, 330], s1: 0.42, s2: 0.20, shadowW: 150, clip: [[736, 205], [1092, 195], [1102, 452], [732, 430]] },
    small_haifeng: { p1: [915, 438], p2: [915, 330], s1: 0.42, s2: 0.20, shadowW: 150, clip: [[736, 205], [1092, 195], [1102, 452], [732, 430]] },
    small_yunwan:  { p1: [915, 438], p2: [915, 330], s1: 0.42, s2: 0.20, shadowW: 150, clip: [[736, 205], [1092, 195], [1102, 452], [732, 430]] },
    bigbay:        { p1: [760, 436], p2: [760, 322], s1: 0.30, s2: 0.14, shadowW: 165, clip: [[652, 202], [864, 198], [868, 446], [650, 432]] },
    hangar:        { p1: [338, 428], p2: [272, 398], s1: 0.46, s2: 0.22, shadowW: 200, rot: -0.03, clip: [[112, 98], [532, 168], [530, 392], [140, 392]] },
    dock:          { p1: [930, 425], p2: [1140, 335], s1: 0.38, s2: 0.10, shadowW: 0, clip: null },
    plaza:         { p1: [365, 598], p2: [282, 498], s1: 0.54, s2: 0.36, shadowW: 210, clip: [[195, 382], [358, 378], [354, 588], [190, 590]] }
  };
  function venueCoverIfNeeded(vn, key, cid) {
    var V = WASH.VEN;
    if (!V || !V.drawPlateCover || !cid) return false;
    var bm = V.viewMeta ? V.viewMeta(vn.venue, cid, key) : null;
    if (!bm) return false;
    var fit = Math.min(scW() / bm.rw, (H - CFG.HUD_H) / bm.rh) * (1 + 0.03 * (1 - G.panelOpen));
    if (G.cam.z >= fit * 0.985) return false;
    var vw = scW() / G.cam.z, vh = H / G.cam.z;
    V.drawPlateCover(ctx, vn.venue, cid, key, CFG.CAR_X, CFG.FLOOR_Y, G.cam.x - vw / 2, G.cam.y - vh / 2, vw, vh);
    return true;
  }
  function drawTurnVehicle(vn, cid, ax, ay, alpha) {
    var V = WASH.VEN, t = V.turnAssets && V.turnAssets(vn.venue, cid);
    if (!t) return;
    var cfg = TURN_PATH[vn.venue]; if (!cfg) return;
    var car = G.car;
    var dur = G.state === 'leave' ? leaveTime() : enterTime();
    var p = Math.max(0, Math.min(1, G.stateT / dur));
    var e = easeInOut(p);
    var u = G.state === 'leave' ? e : 1 - e;   // 0 = 停在车位；1 = 已进到门里
    var ox = t.pm.ox, oy = t.pm.oy;
    var K = 0.58, x, y, s;
    if (u <= K) {
      var q = u / K;
      x = ox + (cfg.p1[0] - ox) * q; y = oy + (cfg.p1[1] - oy) * q; s = 1 + (cfg.s1 - 1) * q;
    } else {
      var q2 = (u - K) / (1 - K);
      x = cfg.p1[0] + (cfg.p2[0] - cfg.p1[0]) * q2; y = cfg.p1[1] + (cfg.p2[1] - cfg.p1[1]) * q2; s = cfg.s1 + (cfg.s2 - cfg.s1) * q2;
    }
    var rot = (cfg.rot || 0) * Math.min(1, u / K);
    var fade = u > 0.9 ? Math.max(0, 1 - (u - 0.9) / 0.1) : 1;
    var offX = ax - ox, offY = ay - oy;
    var wx = offX + x, wy = offY + y;
    ctx.save();
    if (u > 0.56 && cfg.clip && cfg.clip.length) {
      ctx.beginPath();
      for (var i = 0; i < cfg.clip.length; i++) {
        var pt = cfg.clip[i], px = offX + pt[0], py = offY + pt[1];
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.clip();
    }
    if (cfg.shadowW && fade > 0.02) {
      var sw = cfg.shadowW * s;
      ctx.save();
      ctx.globalAlpha = alpha * fade * 0.34;
      ctx.translate(wx, wy + 3 * s);
      ctx.scale(1, 0.26);
      var gr = ctx.createRadialGradient(0, 0, sw * 0.12, 0, 0, sw);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, sw, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    function blit(spr, aMul) {
      if (!spr) return;
      ctx.save();
      ctx.globalAlpha = alpha * fade * aMul;
      ctx.translate(wx, wy);
      ctx.scale(s, s);
      if (rot) ctx.rotate(rot);
      ctx.drawImage(spr, -ox, -oy, t.w, t.h);
      ctx.restore();
    }
    blit(t.sprite, 1);
    if (car && (car.clean || 0) < 0.996) blit(t.dirt, Math.max(0, 1 - (car.clean || 0)));
    ctx.restore();
  }
  function drawVenueStation(vn, key, alpha, isCur) {
    var V = WASH.VEN, car = G.car, ax = CFG.CAR_X, ay = CFG.FLOOR_Y;
    var cid = (car && car.veh.id) || vn.cid;
    ctx.save();
    ctx.globalAlpha = alpha;
    V.drawAmbient(ctx, vn.venue);
    var canTurn = !!(V.turnReady && V.turnReady(vn.venue, cid));
    // 新进出场：车从场景门开走 → 空场景 1 秒 → 下一辆从同一扇门开进来（含巨无霸城门）
    if (car && cid && key === 'wide' && (G.state === 'enter' || G.state === 'leave') && TURN_PATH[vn.venue] && canTurn) {
      var covT = venueCoverIfNeeded(vn, key, cid);
      V.drawTurnBg(ctx, vn.venue, cid, ax, ay, covT);
      drawTurnVehicle(vn, cid, ax, ay, alpha);
      ctx.restore();
      return;
    }
    // 空档期：展示同机位「场地+灯光」无车空场景（不再闪回旧空底图）
    if (!car && key === 'wide' && V.drawCleanBg && V.cleanReady && V.cleanReady(vn.venue)) {
      var covG = cid ? venueCoverIfNeeded(vn, key, cid) : false;
      var drewClean = V.drawCleanBg(ctx, vn.venue, cid || null, ax, ay, covG);
      if (drewClean) { ctx.restore(); return; }
    }
    // 下一辆已经从「门内」开始进场但车精灵还没拼好：先用同机位无车空场景垫底，避免整辆 plate 突然闪现
    if (car && cid && key === 'wide' && G.state === 'enter' && TURN_PATH[vn.venue] && !canTurn) {
      var covE = venueCoverIfNeeded(vn, key, cid);
      if (!(V.drawCleanBg && V.drawCleanBg(ctx, vn.venue, cid, ax, ay, covE))) V.drawBg(ctx, vn.venue, key, ax, ay);
      ctx.restore();
      return;
    }
    // 进场 / 离场横移兜底：仅在无车门路径配置的旧场地使用
    var useSlide = !!(car && cid && !car.boss && key === 'wide' && (G.state === 'enter' || G.state === 'leave') && !TURN_PATH[vn.venue] &&
      V.legacyWideReady && V.legacyWideReady(vn.venue, cid) && legacyWideMatch(V, vn.venue, cid));
    // plate 模式（一体化重渲组）：场地灯里带车渲好的整幅底图 + 同机位 dirty 层
    if (!useSlide && car && cid && V.hasPlate && V.hasPlate(vn.venue, cid, key) && V.plateReady(vn.venue, cid, key)) {
      var covP = venueCoverIfNeeded(vn, key, cid);
      if (covP && V.drawPlateSoft) V.drawPlateSoft(ctx, vn.venue, cid, key, ax, ay);
      else V.drawPlate(ctx, vn.venue, cid, key, ax, ay);
      if (key === 'wide') {
        var prem = Math.max(0, Math.min(1, 1 - (car.clean || 0)));
        if (prem > 0.004) V.drawPlateDirty(ctx, vn.venue, cid, key, ax, ay, prem);
      } else {
        drawMudLayer(key, alpha, isCur, cid, V.viewMeta(vn.venue, cid, key));
      }
      ctx.restore();
      return;
    }
    V.drawBg(ctx, vn.venue, key, ax, ay);
    if (car && cid && V.hasCar(cid)) {
      var cx = car.x, cy = car.y;
      V.drawClean(ctx, vn.venue, cid, key, cx, cy);
      if (key === 'wide') {
        // 全景：整车剩余脏污比例 → dirty 贴图整体淡出（进场满脏 / 收工全净）
        var rem = Math.max(0, Math.min(1, 1 - (car.clean || 0)));
        if (rem > 0.004) V.drawDirty(ctx, vn.venue, cid, key, cx, cy, rem);
      } else {
        drawMudLayer(key, alpha, isCur, cid, V.bgMeta(vn.venue, key));
      }
    }
    ctx.restore();
  }

  /* ==================== 渲染 ==================== */
  function render() {
    applyTransform();
    CAM_AX = scW() / 2;   // 面板开合 → 场景中心每帧重算
    ctx.clearRect(0, 0, W, H);
    var p = store();

    // ---- 世界层（受镜头缩放 / 平移影响） ----
    ctx.save();
    ctx.translate(CAM_AX, CAM_AY);
    ctx.scale(G.cam.z, G.cam.z);
    ctx.translate(-G.cam.x, -G.cam.y);
    var vnR = venNow();
    if (vnR) {
      // 方案 B：8 场地 × 5 站位（wide/front/side/top/back），换站位时旧站位与新车位交叉淡入
      var vkR = venStationKey(G.camStage), vaR = G.camAnim;
      if (vaR && vaR.venFrom && vaR.venFrom !== vkR) {
        var veR = easeInOut(Math.min(1, vaR.t / vaR.dur));
        drawVenueStation(vnR, vaR.venFrom, 1, false);
        drawVenueStation(vnR, vkR, veR, true);
      } else {
        drawVenueStation(vnR, vkR, 1, true);
      }
    } else {
      if (G.shop === 0 && WASH.GW && WASH.GW.ready()) {
        // 把当前可见世界矩形告诉老王洗车房背景：视野超出近景底板时自动切高顶版（大车拉远 / 特写）
        var gwz = G.cam.z;
        if (WASH.GW.setView) WASH.GW.setView(G.cam.x - CAM_AX / gwz, G.cam.y - CAM_AY / gwz, W / gwz, H / gwz);
      }
      var ov = orbitView();
      if (ov) {
        drawOrbit(ov);
      } else {
        drawBackdrop(p);
        drawCar();
        if (G.shop === 0 && WASH.GW && WASH.GW.ready()) WASH.GW.drawLamp(ctx, G.time);
      }
    }
    drawParticles('world');
    ctx.restore();

    // ---- 屏幕层（UI / 水枪 / 飘字，不随镜头动） ----
    drawWaterAndGun();
    drawParticles('screen');
    drawPops();
    drawStageUI();
    drawShutter();
    drawHud();
    drawSwitchBtn();
    drawPanel();
    drawBanners();
    drawRebirthModal();
    T.grain(ctx, W, H);
  }

  /* ==================== 输入 ==================== */
  function toVirtual(e) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width * W,
      y: (e.clientY - r.top) / r.height * H
    };
  }

  function canSpray() {
    return G.state === 'wash' && G.car && !G.car.settled &&
      (G.stagePhase === 'work' || G.stagePhase === 'intro');
  }

  // 多指捏合 / 滚轮 / 控件 手动缩放
  var PTRS = {}, pinch0 = null;
  function setZoom(z) { G.zoomUser = zoomClamp(z, G.camStage); }
  function stepZoom(dir) {
    setZoom(zoomClamp(G.zoomUser, G.camStage) + dir * 0.08);
    SFX.coin();
  }

  function onDown(e) {
    e.preventDefault();
    SFX.ensure();
    var vp = toVirtual(e);
    PTRS[e.pointerId === undefined ? 'm' : e.pointerId] = { x: vp.x, y: vp.y };
    var ids = Object.keys(PTRS);
    if (ids.length === 2) {
      // 双指：进入捏合缩放（取消擦洗）
      var pa = PTRS[ids[0]], pb = PTRS[ids[1]];
      pinch0 = { d: Math.hypot(pa.x - pb.x, pa.y - pb.y) || 1, z: G.zoomUser };
      if (G.pointer.down) { G.pointer.down = false; SFX.spray(false); }
      return;
    }
    if (ids.length > 2) return;
    if (G.shutter.active) return;
    var p = vp;
    G.pointer.x = clamp(p.x, 0, W);
    G.pointer.y = clamp(p.y, 0, H);
    G.uiDown = true;

    // 连锁加盟确认弹窗优先拦截所有点击
    if (G.rebirthModal) {
      if (pointIn(p, rebirthConfirmRect())) doRebirth();
      else if (pointIn(p, rebirthCancelRect())) { G.rebirthModal = false; SFX.coin(); }
      return;
    }

    // 章节完成横幅：点「前往第 N 章」
    if (G.chapterDone && G.bannerT <= 0 && G.chapter < CFG.chapters.length - 1) {
      if (pointIn(p, nextChapterRect())) { startNextChapter(); return; }
    }
    // 第 6 章：巨无霸订单邀请横幅 → 点「接下巨无霸订单」
    if (G.chapter === CFG.chapters.length - 1 && G.chapterDone && G.bannerT <= 0 && !G.bossDone && !G.bossActive) {
      if (pointIn(p, nextChapterRect())) { startBossOrder(); return; }
    }
    // 通关结局卡：只响应「继续自由经营 →」，进入自由模式
    if (G.state === 'settled' && G.car && G.ending) {
      if (pointIn(p, endingBtnRect())) { G.ending = false; G.state = 'leave'; G.stateT = 0; SFX.coin(); }
      return;
    }

    // 收工后：点「下一辆」才送走当前车，叫下一辆
    if (G.state === 'settled' && G.car && !(G.chapterDone && G.bannerT <= 0 && (G.chapter < CFG.chapters.length - 1 || (curChapter().boss && !G.bossDone)))) {
      if (pointIn(p, nextCarRect())) { G.state = 'leave'; G.stateT = 0; SFX.coin(); return; }
    }

    // 换店按钮（顶栏右）
    if (pointIn(p, switchBtnRect())) { switchStore(); return; }

    if (G.panelTarget === 0) {
      // ---- 面板收起态：右侧竖条 + 缩放控件 ----
      if (pointIn(p, edgeToggleRect())) { G.panelTarget = 1; SFX.coin(); return; }
      var tabsC = panelTabs();
      if (pointIn(p, miniTabRect(0))) { G.page = 0; G.tabAnim = 0; G.panelTarget = 1; SFX.coin(); return; }
      if (pointIn(p, miniTabRect(1))) { G.page = tabsC.length - 1; G.tabAnim = 0; G.panelTarget = 1; SFX.coin(); return; }
      if (pointIn(p, zoomMinusRect())) { stepZoom(-1); return; }
      if (pointIn(p, zoomPlusRect())) { stepZoom(1); return; }
      if (p.x >= W - 46) return;
    } else if (p.x >= W - CFG.PANEL_W) {
      // ---- 面板展开态：整块右侧面板 ----
      if (G.panelOpen < 0.85) return;
      if (pointIn(p, panelCollapseRect())) { togglePanel(); SFX.coin(); return; }
      if (pointIn(p, resetBtnRect())) {
        if (G.resetArm > G.time) { resetGame(); }
        else { G.resetArm = G.time + 2.5; }
        return;
      }
      if (G.chapter >= ((CFG.rebirth && CFG.rebirth.unlockChapter) || 3) && pointIn(p, rebirthRect())) {
        G.rebirthModal = true; G.rebirthT = 0; SFX.coin(); return;
      }
      // 工具坞（面板底部横排）
      var toolList = CFG.tools || [];
      for (var tl = 0; tl < toolList.length; tl++) {
        if (pointIn(p, toolRect(tl))) { tapTool(toolList[tl]); return; }
      }
      var tabs = panelTabs();
      for (var ti = 0; ti < tabs.length; ti++) {
        if (pointIn(p, tabRect(ti, tabs.length))) {
          if (G.page !== ti) G.tabAnim = 0;
          G.page = ti; SFX.coin(); return;
        }
      }
      var tab = curTab();
      if (tab.skill) {
        if (pointIn(p, respecRect())) { tryRespec(); return; }
        var slist = CFG.skills || [];
        for (var si = 0; si < slist.length; si++) {
          if (pointIn(p, skillRect(si))) { tryBuySkill(slist[si]); return; }
        }
        return;
      }
      for (var i = 0; i < tab.ids.length; i++) {
        var tu = upgradeById(tab.ids[i]);
        if (tu && pointIn(p, cardRect(i))) { tryBuy(tu); return; }
      }
      return;
    }

    // 收工结算按钮（最后一段 >=90% 时出现）
    if (G.state === 'wash' && G.stagePhase === 'work' && G.car && !G.car.settled && G.car.clean >= 0.9 && G.car.clean < 0.9995) {
      if (pointIn(p, settleButtonRect())) { settle(false); return; }
    }
    // 开始冲洗（镜头推移期间按住也会在到位后自动开擦）
    if (canSpray()) {
      G.pointer.down = true;
      SFX.spray(true);
    }
  }
  function onMove(e) {
    var p = toVirtual(e);
    var k = e.pointerId === undefined ? 'm' : e.pointerId;
    if (PTRS[k]) PTRS[k] = { x: p.x, y: p.y };
    if (pinch0) {
      var ids = Object.keys(PTRS);
      if (ids.length >= 2) {
        var pa = PTRS[ids[0]], pb = PTRS[ids[1]];
        var d = Math.hypot(pa.x - pb.x, pa.y - pb.y) || 1;
        setZoom(pinch0.z * d / pinch0.d);
        return;
      }
    }
    G.pointer.x = clamp(p.x, 0, W);
    G.pointer.y = clamp(p.y, 0, H);
  }
  function onUp(e) {
    G.uiDown = false;
    if (e && e.type === 'blur') { PTRS = {}; pinch0 = null; }
    else if (e && e.pointerId !== undefined) delete PTRS[e.pointerId];
    if (Object.keys(PTRS).length < 2) pinch0 = null;
    if (G.pointer.down) { G.pointer.down = false; SFX.spray(false); }
  }
  canvas.addEventListener('wheel', function (e) {
    if (G.shutter.active || G.rebirthModal) return;
    e.preventDefault();
    setZoom(zoomClamp(G.zoomUser, G.camStage) + (e.deltaY < 0 ? 0.06 : -0.06));
  }, { passive: false });

  function tryBuy(u) {
    if (upgradeMaxed(u)) {
      G.cards[u.id] = 0.28; SFX.deny();
      G.pops.push({ x: scW() / 2, y: 400, vy: -55, life: 0.85, max: 0.85, tag: true, text: u.name + ' 已满级', size: 27, color: '#ffd25a' });
      return;
    }
    var c = upgradeCost(u);
    if (G.money >= c) {
      G.money -= c; G.L[u.id]++;
      G.bumps[u.id] = 0.3;
      saveGame();
      SFX.buy();
      G.pops.push({
        x: scW() / 2, y: 400, vy: -55, life: 0.85, max: 0.85, tag: true,
        text: u.name + ' 升到 Lv.' + G.L[u.id], size: 27, color: '#9be7b4'
      });
    } else {
      G.cards[u.id] = 0.28;
      SFX.deny();
    }
  }

  function tryBuySkill(s) {
    if (skillMaxed(s)) {
      G.cards[s.id] = 0.28; SFX.deny();
      G.pops.push({ x: scW() / 2, y: 400, vy: -55, life: 0.85, max: 0.85, tag: true, text: s.name + ' 已满级', size: 27, color: '#ffd25a' });
      return;
    }
    var c = skillCost(s);
    if (G.sp >= c) {
      G.sp -= c; G.skills[s.id]++;
      G.bumps[s.id] = 0.3;
      saveGame();
      SFX.buy();
      G.pops.push({ x: scW() / 2, y: 400, vy: -55, life: 0.85, max: 0.85, tag: true, text: s.name + ' 升到 Lv.' + G.skills[s.id], size: 27, color: '#9be7b4' });
    } else {
      G.cards[s.id] = 0.28; SFX.deny();
      G.pops.push({ x: scW() / 2, y: 400, vy: -55, life: 0.85, max: 0.85, tag: true, text: '技能点不足（需要 ' + c + ' 点）', size: 26, color: '#ffb0a0' });
    }
  }

  // 连锁加盟（转生）：清空金币 / 设备 / 章节进度；保留老板等级、技能、熟练度、品牌星；品牌星 +1 → 全局小费 ×2^星
  function doRebirth() {
    G.rebirthModal = false;
    G.stars++;
    G.money = 0; G.cum = 0; G.carsWashed = 0;
    for (var k in G.L) if (G.L.hasOwnProperty(k)) G.L[k] = 0;
    G.chapter = 0; G.chapterBase = 0; G.chapterDone = false; G.bannerT = 0; G.openBannerT = 0; G.page = 0;
    G.bossDone = false; G.bossActive = false; G.ending = false;
    G.tool = 'smallGun'; G.toolsOwned = { smallGun: true };
    G.car = null; G.nextVehId = null; G.state = 'gap'; G.stateT = 0; G.gapWait = 0; G.stage = 0; G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0;
    G.camStage = -1; G.camAnim = null; G.cam = fullView(); G.parts.length = 0; G.pops.length = 0; G.resetArm = 0;
    G.cards = {}; G.bumps = {}; G.tabAnim = 1; G.toolPopT = 1; G.chipPopT = 1; G.bannerInT = 1; G.rebirthT = 1;
    G.pointer.down = false; G.uiDown = false; SFX.spray(false);
    G.pops.push({ x: scW() / 2, y: 330, vy: -32, life: 2.0, max: 2.0, tag: true, text: '连锁加盟成功！品牌星 +1 · 全局小费 ×' + starMult(), size: 34, color: '#ffd25a' });
    SFX.chapter();
    idlePreloadChapter();
    saveGame();
  }

  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', onUp);
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* ==================== 启动 ==================== */
  G.state = 'gap'; G.stateT = 0.12;
  var _restored = loadGame();   // 读取本地存档（无存档则从头开始）
  idlePreloadChapter();
  window.addEventListener('pagehide', function () { saveGame(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) saveGame(); });

  // 调试钩子（无头截图 / 数值自检用，不影响正常游玩）
  WASH._dbg = {
    G: G, update: update, render: render, settle: settle, tryBuy: tryBuy,
    switchStore: switchStore, switchBtnRect: switchBtnRect, settleButtonRect: settleButtonRect, nextCarRect: nextCarRect,
    toWorld: toWorld, toScreen: toScreen, updateStats: updateStats,
    startNextChapter: startNextChapter, checkChapter: checkChapter, nextChapterRect: nextChapterRect,
    startBossOrder: startBossOrder, applyBossOrder: applyBossOrder, nextBossPhase: nextBossPhase, buildBossPhaseStages: buildBossPhaseStages,
    endingBtnRect: endingBtnRect,
    panelTabs: panelTabs, curTab: curTab, tabRect: tabRect, cardRect: cardRect,
    panelX: panelX, panelW: panelW, scW: scW, togglePanel: togglePanel,
    edgeToggleRect: edgeToggleRect, miniTabRect: miniTabRect, panelCollapseRect: panelCollapseRect,
    zoomCtlRect: zoomCtlRect, zoomMinusRect: zoomMinusRect, zoomPlusRect: zoomPlusRect,
    camAt: camAt, setZoom: setZoom, chipRect: chipRect,
    autoRate: autoRate, waxMult: waxMult, gMult: gMult, upgradeCost: upgradeCost, curChapter: curChapter,
    singleMult: singleMult, settleMult: settleMult,
    carGap: carGap, upgradeMaxed: upgradeMaxed, applyNextChapter: applyNextChapter,
    storeTip: storeTip, storeWax: storeWax, storeHeavyW: storeHeavyW, spawnCar: spawnCar, pickWeighted: pickWeighted,
    saveGame: saveGame, loadGame: loadGame, resetGame: resetGame, resetBtnRect: resetBtnRect, SAVE_KEY: SAVE_KEY, restored: function () { return _restored; },
    xpNeed: xpNeed, addXp: addXp, skillLv: skillLv, skillCost: skillCost, starMult: starMult, masteryMult: masteryMult,
    manualSpeed: manualSpeed, enterTime: enterTime, leaveTime: leaveTime, upgradeCostRaw: upgradeCost,
    tryBuySkill: tryBuySkill, doRebirth: doRebirth, skillRect: skillRect, rebirthRect: rebirthRect,
    rebirthConfirmRect: rebirthConfirmRect, rebirthCancelRect: rebirthCancelRect, vehNo: vehNo,
    curTool: curTool, toolById: toolById, toolRect: toolRect, tapTool: tapTool, toolEff: toolEff,
    stageDirtType: stageDirtType, ensureCarDirt: ensureCarDirt, toolUnlocked: toolUnlocked,
    respecSpent: respecSpent, tryRespec: tryRespec, respecRect: respecRect
  };

  var last = 0;
  function frame(ts) {
    if (!last) last = ts;
    var dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    if (!window.WASH_PAUSE) {
      update(dt);
      render();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
