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
  var CAM_AX = 375, CAM_AY = 520;   // 相机锚点（世界点映射到屏幕的这个位置）

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var view = { scale: 1, dpr: 1 };

  function resize() {
    // 调试用：可在页面里提前设置 window.WASH_VIEW = { w, h } 固定视口
    var vw = (window.WASH_VIEW && window.WASH_VIEW.w) || window.innerWidth;
    var vh = (window.WASH_VIEW && window.WASH_VIEW.h) || window.innerHeight;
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
    L: { gun: 0, sponge: 0, towel: 0, sign: 0, pot: 0, wax: 0, auto: 0, renov: 0, brush: 0, conv: 0, member: 0, chain: 0 },
    carsWashed: 0,
    chapter: 0,        // 当前章节下标（0 = 第 1 章）
    chapterBase: 0,    // 本章开始时的累计营业额
    chapterDone: false,
    bannerT: 0,
    openBannerT: 0,    // 新章节开场横幅
    page: 0,           // 升级面板页码
    autoT: 0,          // 自动擦除的水泡粒子节流
    resetArm: 0,       // 「重置」按钮二次确认截止时间
    saveErr: '',       // 存档异常信息（仅调试）
    panelOpen: 1,      // 底部升级面板展开度（1 展开 / 0 收起，用于折叠动画）
    panelTarget: 1,    // 展开目标
    state: 'gap',      // enter | wash | settled | leave | gap
    stateT: 0,
    car: null,
    pops: [],
    parts: [],
    pointer: { down: false, x: 375, y: 700 },   // 屏幕（虚拟 750×1334）坐标
    cards: {},         // 卡片抖动计时
    shop: 0,           // 当前洗车房（多家分店）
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
    cam: { x: 375, y: 520, z: 1 },
    camAnim: null,
    stage: 0,          // 当前部位索引 0..3
    stagePhase: 'work', // intro | work | stageDone | toNext | finale
    stageT: 0,
    statAcc: 0,
  };

  function store() { return CFG.stores[G.shop]; }

  /* ==================== 本地存档（localStorage） ==================== */
  var SAVE_KEY = 'wash_sim_save_v1';
  function saveGame() {
    try {
      var d = {
        v: 1, money: G.money, cum: G.cum, L: G.L, carsWashed: G.carsWashed,
        chapter: G.chapter, chapterBase: G.chapterBase, chapterDone: G.chapterDone,
        shop: G.shop, lv: G.lv, xp: G.xp, sp: G.sp, skills: G.skills, stars: G.stars,
        vehCounts: G.vehCounts, t: Date.now()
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
      if (typeof d.shop === 'number') G.shop = Math.max(0, Math.min(CFG.stores.length - 1, Math.floor(d.shop)));
      if (d.L) for (var k in G.L) if (G.L.hasOwnProperty(k) && typeof d.L[k] === 'number' && isFinite(d.L[k])) G.L[k] = Math.max(0, Math.floor(d.L[k]));
      if (typeof d.lv === 'number' && isFinite(d.lv)) G.lv = Math.max(1, Math.floor(d.lv));
      if (typeof d.xp === 'number' && isFinite(d.xp)) G.xp = Math.max(0, d.xp);
      if (typeof d.sp === 'number' && isFinite(d.sp)) G.sp = Math.max(0, Math.floor(d.sp));
      if (typeof d.stars === 'number' && isFinite(d.stars)) G.stars = Math.max(0, Math.floor(d.stars));
      if (d.skills) for (var sk in G.skills) if (G.skills.hasOwnProperty(sk) && typeof d.skills[sk] === 'number' && isFinite(d.skills[sk])) G.skills[sk] = Math.max(0, Math.floor(d.skills[sk]));
      if (d.vehCounts && typeof d.vehCounts === 'object') for (var vk in d.vehCounts) if (d.vehCounts.hasOwnProperty(vk) && typeof d.vehCounts[vk] === 'number' && isFinite(d.vehCounts[vk])) G.vehCounts[vk] = Math.max(0, Math.floor(d.vehCounts[vk]));
      return true;
    } catch (e) { return false; }
  }
  function resetGame() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    G.money = 0; G.cum = 0; G.carsWashed = 0;
    for (var k in G.L) if (G.L.hasOwnProperty(k)) G.L[k] = 0;
    G.chapter = 0; G.chapterBase = 0; G.chapterDone = false; G.bannerT = 0; G.openBannerT = 0; G.page = 0; G.shop = 0;
    G.lv = 1; G.xp = 0; G.sp = 0; G.stars = 0; G.vehCounts = {}; G.rebirthModal = false;
    for (var skr in G.skills) if (G.skills.hasOwnProperty(skr)) G.skills[skr] = 0;
    G.car = null; G.state = 'gap'; G.stateT = 0; G.stage = 0; G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0;
    G.cam = fullView(); G.camAnim = null; G.parts.length = 0; G.pops.length = 0; G.resetArm = 0;
    G.panelOpen = 1; G.panelTarget = 1;
    G.pointer.down = false; SFX.spray(false);
    G.cards = {};
  }

  /* ==================== 相机（世界 ↔ 屏幕） ==================== */
  function fullView() { return { x: 375, y: 520, z: 1 }; }
  function toWorld(sx, sy) {
    var c = G.cam;
    return { x: (sx - CAM_AX) / c.z + c.x, y: (sy - CAM_AY) / c.z + c.y };
  }
  function toScreen(wx, wy) {
    var c = G.cam;
    return { x: (wx - c.x) * c.z + CAM_AX, y: (wy - c.y) * c.z + CAM_AY };
  }
  function camTo(target, dur) {
    G.camAnim = {
      from: { x: G.cam.x, y: G.cam.y, z: G.cam.z },
      to: { x: target.x, y: target.y, z: target.z },
      t: 0, dur: Math.max(0.01, dur)
    };
  }
  function updateCam(dt) {
    var a = G.camAnim;
    if (!a) return;
    a.t += dt;
    var p = Math.min(1, a.t / a.dur);
    var e = easeInOut(p);
    G.cam.x = a.from.x + (a.to.x - a.from.x) * e;
    G.cam.y = a.from.y + (a.to.y - a.from.y) * e;
    G.cam.z = a.from.z + (a.to.z - a.from.z) * e;
    if (p >= 1) G.camAnim = null;
  }
  // 四段机位（配合 pre-render 的 front/side/top/back 固定取景框贴图：画面中心即车体中心，镜头只做轻微偏移与推近）
  // 视觉中心下移：镜头往车上方看（cam.y 更小），让车落在屏幕中部偏下，避开顶部部位条/整条 HUD，底部也不再大片留空
  var STAGE_CAM = [
    { fx: -30, fy: -146, zoom: 1.54 },   // ① 前盖板：略偏车头
    { fx: 0,   fy: -146, zoom: 1.48 },   // ② 侧面：正中
    { fx: 0,   fy: -154, zoom: 1.36 },   // ③ 上面：略缩小，避开顶部进度条
    { fx: -10, fy: -146, zoom: 1.46 }    // ④ 后面：略偏车尾
  ];
  function stageCam(i) {
    var car = G.car, sc = STAGE_CAM[Math.max(0, Math.min(STAGE_CAM.length - 1, i))];
    return { x: car.x + sc.fx, y: car.y + sc.fy - 18, z: sc.zoom };
  }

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
  // 面板页签：第 1 页 = 第 1 章升级；第 2 章起多出第 2 页；第 3 章起多出第 3 页
  function panelTabs() {
    var tabs = [{ label: '基础设备', ids: ['gun', 'sponge', 'towel', 'sign'] }];
    if (G.chapter >= 1) tabs.push({ label: '第2章 · 进阶', ids: ['pot', 'wax', 'auto', 'renov'] });
    if (G.chapter >= 2) tabs.push({ label: '第3章 · 车队', ids: ['brush', 'conv', 'member'] });
    if (G.chapter >= 3) tabs.push({ label: '第4章 · 贵客', ids: ['chain'] });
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
  function autoRate() { return (0.5 * G.L.auto + 0.4 * G.L.pot + 2.5 * G.L.brush) * (1 + 0.10 * skillLv('apprentice') + 0.15 * skillLv('brushcare') + 0.25 * skillLv('unmanned')); }   // 自动擦除（块/秒），滚刷 +2.5/级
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
  function xpGainFor(veh) { return Math.max(1, Math.round(vehNo(veh) * (1 + 0.15 * skillLv('regulars')))); }
  function addXp(n) {
    G.xp += n;
    var leveled = 0;
    while (G.xp >= xpNeed(G.lv)) { G.xp -= xpNeed(G.lv); G.lv++; G.sp++; leveled++; }
    if (leveled > 0) {
      SFX.buy();
      G.pops.push({ x: 375, y: 520, vy: -42, life: 1.6, max: 1.6, text: '老板升到 Lv.' + G.lv + ' · 技能点 +' + leveled, size: 38, color: '#ffd25a' });
    }
    return leveled;
  }
  function fmtInt(n) { return Math.max(0, Math.floor(n)).toLocaleString('en-US'); }
  function fmtAmt(n) {
    if (n < 10) return (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');
    return Math.round(n).toLocaleString('en-US');
  }

  /* ==================== 脏污像素统计（进度唯一来源） ==================== */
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
    var ox = st.mud.ox, oy = st.mud.oy;
    var bx = [], by = [];
    for (i = 0; i < nb; i++) { bx.push(st.blocks[i].x + ox); by.push(st.blocks[i].y + oy); }
    for (var py = 0; py < sh; py++) {
      var my = (py + 0.5) * sy;
      for (var px = 0; px < sw; px++) {
        if (data[(py * sw + px) * 4 + 3] > 26) {
          var mx = (px + 0.5) * sx;
          var best = 0, bd = 1e18;
          for (var j = 0; j < nb; j++) {
            var dx = mx - bx[j], dy = (my - by[j]) * 1.18; // 泥团纵向略扁
            var d = dx * dx + dy * dy;
            if (d < bd) { bd = d; best = j; }
          }
          counts[best]++; total++;
        }
      }
    }
    return total;
  }

  function initStageStats(st) {
    var c = st.mud.canvas;
    var k = CFG.STAT_K;
    var sw = Math.max(8, Math.ceil(c.width / k)), sh = Math.max(8, Math.ceil(c.height / k));
    var sc = document.createElement('canvas');
    sc.width = sw; sc.height = sh;
    st.stat = { w: sw, h: sh, ctx: sc.getContext('2d'), sx: c.width / sw, sy: c.height / sh };
    st.countLeft = new Array(st.blocks.length);
    st.countInit = new Array(st.blocks.length);
    st.left = measureStage(st);
    st.dirty0 = st.left;
    for (var i = 0; i < st.blocks.length; i++) st.countInit[i] = st.countLeft[i];
    st.clean = 0;
    st.done = false; st.wiped = false;
  }

  function updateStats(car) {
    var totLeft = 0, totInit = 0;
    for (var si = 0; si < car.stages.length; si++) {
      var st = car.stages[si];
      totInit += st.dirty0;
      if (st.wiped) continue;
      var left = measureStage(st);
      st.left = left;
      totLeft += left;
      st.clean = st.dirty0 > 0 ? Math.max(0, Math.min(1, 1 - left / st.dirty0)) : 1;
      // 单块到账：这块覆盖的脏像素基本擦净（≤ 3% 或剩 ≤2 个采样点）即算洗净
      for (var bi = 0; bi < st.blocks.length; bi++) {
        var b = st.blocks[bi];
        if (!b.paid && st.countLeft[bi] <= Math.max(2, st.countInit[bi] * 0.03)) {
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
  function spawnCar() {
    var ids = curChapter().vehicles, list = [];
    for (var n = 0; n < ids.length; n++) list.push(vehicleById(ids[n]));
    var veh = null;
    if (window.WASH_FORCE_VEH) {
      for (var f = 0; f < list.length; f++) if (list[f].id === window.WASH_FORCE_VEH) veh = list[f];
      if (!veh) veh = vehicleById(window.WASH_FORCE_VEH);   // 截图/自检用：允许强指定非本章车型
    }
    if (!veh) veh = pickWeighted(list);
    if (WASH.KICK) WASH.KICK(veh.id);   // 按需下载：只加载即将出场这辆车的贴图（q34 + 四段机位，WebP 约 200KB）
    // 每 6 辆车来一位「贵客包场」（收益 ×3，金泥块概率也翻倍），用来给节奏加一点惊喜
    var isVip = (G.carsWashed + 1) % 6 === 0;
    var goldChance = isVip ? 0.28 : 0.12;   // 每个部位出现金泥块的概率（4 个部位 → 平均约 0.5 块 / 贵客约 1.1 块）
    var defs = WASH.STAGES[veh.id];
    var stages = [];
    for (var i = 0; i < defs.length; i++) {
      var def = defs[i];
      var blocks = WASH.makeBlocks(def.area, def.count, goldChance);
      var mud = WASH.makeMudLayer(veh, blocks);
      var st = { def: def, name: def.name, blocks: blocks, mud: mud };
      initStageStats(st);
      stages.push(st);
    }
    G.car = {
      veh: veh, stages: stages,
      x: CFG.CAR_X + 660, y: CFG.FLOOR_Y,
      clean: 0, settled: false, perfect: false,
      gain: 0, bonus: 0, vip: isVip
    };
    if (isVip) {
      SFX.vip();
      G.pops.push({ x: 375, y: 450, vy: -38, life: 1.5, max: 1.5, text: '★ 贵客包场 · 收益 ×3', size: 42, color: '#ffbe2e' });
    }
    G.state = 'enter'; G.stateT = 0;
    G.stage = 0; G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0;
    G.cam = fullView(); G.camAnim = null;
  }

  // 特写刷子屏幕大小恒定：世界半径 = BRUSH_R / zoom
  function brushWorldR() { return CFG.BRUSH_R / G.cam.z; }

  function cleanStep(dt) {
    var car = G.car;
    if (!car || car.settled || G.stagePhase !== 'work') return;
    var st = car.stages[G.stage];
    if (!st || st.wiped) return;

    // 手指在屏幕上的位置换算成车身世界坐标
    var w = toWorld(G.pointer.x, G.pointer.y);
    var lx = w.x - car.x, ly = w.y - car.y;
    var R = brushWorldR();
    var a = Math.min(1, dt * CFG.ERASE_RATE * manualSpeed());
    WASH.eraseMud(st.mud, lx, ly, R, a);

    // 水花粒子（屏幕坐标）
    var n = Math.random() < 0.7 ? 2 : 3;
    for (var p = 0; p < n; p++) {
      var ang = Math.random() * Math.PI * 2;
      var sp = 60 + Math.random() * 190;
      G.parts.push({
        x: G.pointer.x, y: G.pointer.y,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 140,
        life: 0.28 + Math.random() * 0.22, max: 0.5,
        r: 2.2 + Math.random() * 3.5, screen: true,
        c: Math.random() < 0.5 ? '#ffffff' : '#aee4ff'
      });
    }
  }

  // 自动清洗（学徒 / 泡沫喷壶）：当前部位逐块自动软化擦除，rate 单位 = 块/秒
  function autoClean(dt) {
    var car = G.car;
    if (!car || car.settled || G.state !== 'wash' || G.stagePhase !== 'work') return;
    var rate = autoRate();
    if (rate <= 0) return;
    var st = car.stages[G.stage];
    if (!st || st.wiped) return;
    // 找到当前最"脏"（剩余未擦泥块）的一块，对它持续喷射
    var target = null, best = 0;
    for (var i = 0; i < st.blocks.length; i++) {
      var b = st.blocks[i];
      if (b.paid) continue;
      var left = st.countLeft ? st.countLeft[i] : 0;
      if (left > best) { best = left; target = b; }
    }
    if (!target) {
      for (var j = 0; j < st.blocks.length; j++) if (!st.blocks[j].paid) { target = st.blocks[j]; break; }
    }
    if (!target) return;
    // 每块约 1/rate 秒擦净：强度随等级等比放大
    var a = Math.min(1, dt * CFG.ERASE_RATE * 0.5 * (rate / 0.5) * 0.55);
    // 擦除半径必须盖住整块泥团（团块 + 墨边 + 外圈飞溅泥点，最远约 1.25r+4），否则边角像素永远擦不掉
    WASH.eraseMud(st.mud, target.x, target.y, target.r * 1.7 + 18, a);
    // 自动喷淋水泡（节流生成）
    G.autoT += dt;
    if (G.autoT >= 0.09) {
      G.autoT = 0;
      var sp = toScreen(car.x + target.x, car.y + target.y);
      G.parts.push({
        x: sp.x + (Math.random() - 0.5) * 40, y: sp.y + (Math.random() - 0.5) * 30,
        vx: (Math.random() - 0.5) * 60, vy: -50 - Math.random() * 70,
        life: 0.45, max: 0.45, r: 4 + Math.random() * 5, screen: true,
        c: Math.random() < 0.5 ? '#ffffff' : '#9adcff'
      });
    }
  }

  function onBlockCleared(car, st, b) {
    var mst = masteryMult(car.veh.id);
    var amount = car.veh.B * 0.5 / car.veh.m * singleMult() * gMult() * mst;
    if (b.gold) amount *= 4;                 // 金泥块：单块收益 ×4
    if (car.vip) amount *= 3;                // 贵客包场：整车收益 ×3
    G.money += amount; G.cum += amount;
    var sp = toScreen(car.x + b.x, car.y + b.y - 12);
    G.pops.push({
      x: Math.max(70, Math.min(W - 70, sp.x)), y: Math.max(CFG.HUD_H + 80, Math.min(CFG.PANEL_Y - 40, sp.y)),
      vy: -95, life: b.gold ? 1.15 : 0.95, max: b.gold ? 1.15 : 0.95,
      text: (b.gold ? '金泥 +¥' : '+¥') + fmtAmt(amount), size: b.gold ? 40 : 32, color: b.gold ? '#ffcf3f' : T.yellow
    });
    // 泥点飞溅（世界坐标）
    for (var i = 0; i < 12; i++) {
      var a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 220;
      G.parts.push({
        x: car.x + b.x, y: car.y + b.y,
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
        WASH.eraseMud(st.mud, cand.x, cand.y, cand.r * 1.7 + 18, 1);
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
      x: 375, y: 470, vy: -34, life: 1.2, max: 1.2,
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
    if (G.cam.z !== 1 || G.cam.x !== 375 || G.cam.y !== 520) camTo(fullView(), 0.38);
    var sp = toScreen(car.x, car.y - 180);
    G.pops.push({
      x: sp.x, y: Math.max(360, sp.y), vy: -70, life: 1.2, max: 1.2,
      text: '+¥' + fmtAmt(gain), size: 46, color: T.yellow
    });
    SFX.settle(perfect);
    checkChapter();
    saveGame();
  }

  function checkChapter() {
    if (!G.chapterDone && G.cum >= chapterTarget()) {
      G.chapterDone = true;
      G.bannerT = 0;
      SFX.chapter();
    }
  }

  function nextChapterRect() { return { x: 375 - 150, y: 600, w: 300, h: 70 }; }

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
    G.bannerT = 0;
    G.openBannerT = 3.2;
    G.page = 0;
    G.car = null;
    G.cam = fullView(); G.camAnim = null;
    G.parts.length = 0; G.pops.length = 0;
    G.state = 'gap'; G.stateT = 0;
    idlePreloadChapter();
    saveGame();
  }
  // 空闲时预下载当前章节其余车型（不挡首屏，也不抢当前出场车的带宽）
  function idlePreloadChapter() {
    if (preloadTimer) clearTimeout(preloadTimer);
    preloadTimer = setTimeout(function () {
      preloadTimer = 0;
      if (!WASH.KICK) return;
      var ids = curChapter().vehicles;
      for (var i = 0; i < ids.length; i++) WASH.KICK(ids[i]);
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
        else { G.shop = sh.to; saveGame(); }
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
          G.stage = 0; G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0;
          camTo(stageCam(0), CFG.CAM_INTRO_T);
        }
      } else if (G.state === 'wash') {
        var car = G.car;
        if (G.stagePhase === 'intro' || G.stagePhase === 'toNext') {
          // 镜头推移中，到位后开始擦
          if (!G.camAnim) { G.stagePhase = 'work'; G.statAcc = 0; }
        } else if (G.stagePhase === 'work') {
          if (G.pointer.down) cleanStep(dt);
          if (autoRate() > 0) autoClean(dt);
          G.statAcc += dt;
          if (G.statAcc >= CFG.STAT_EVERY) { G.statAcc = 0; updateStats(car); }
          var st = car.stages[G.stage];
          if (st && st.clean >= 0.999 && !st.done) {
            st.done = true; st.wiped = true; st.left = 0; st.clean = 1;
            WASH.clearMud(st.mud);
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
              G.stagePhase = 'toNext';
              camTo(stageCam(G.stage), CFG.CAM_NEXT_T);
            } else {
              G.stagePhase = 'finale'; G.stageT = 0;
              camTo(fullView(), CFG.CAM_BACK_T);
            }
          }
        } else if (G.stagePhase === 'finale') {
          G.stageT += dt;
          if (G.stageT >= CFG.CAM_BACK_T + 0.06 && !G.camAnim) settle(true);
        }
      } else if (G.state === 'settled') {
        G.stateT += dt;
        if (G.stateT >= CFG.SETTLE_HOLD) { G.state = 'leave'; G.stateT = 0; }
      } else if (G.state === 'leave') {
        G.stateT += dt;
        var q = Math.min(1, G.stateT / leaveTime());
        G.car.x = CFG.CAR_X + 720 * q * q;
        if (q >= 1) { G.car = null; G.state = 'gap'; G.stateT = 0; }
      } else if (G.state === 'gap') {
        G.stateT += dt;
        if (G.stateT >= carGap()) spawnCar();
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
    // 卡片抖动
    for (var k in G.cards) if (G.cards[k] > 0) G.cards[k] -= dt;
    // 升级面板折叠/展开动画（约 0.14 秒）
    if (G.panelOpen !== G.panelTarget) {
      var pd = G.panelTarget - G.panelOpen, ps = 7.5 * dt;
      G.panelOpen += Math.max(-ps, Math.min(ps, pd));
      if (Math.abs(G.panelTarget - G.panelOpen) < 0.001) G.panelOpen = G.panelTarget;
    }
  }

  /* ==================== 布局辅助 ==================== */
  function pointIn(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }

  var CARD_GAP = 14;
  function cardRect(i) {
    var px = 24, py = 940, cw = (W - px * 2 - CARD_GAP) / 2, chh = 172;
    var col = i % 2, row = Math.floor(i / 2);
    return { x: px + col * (cw + CARD_GAP), y: py + row * (chh + CARD_GAP), w: cw, h: chh };
  }
  // 页签：<=3 个时宽 148；4 个 120；5 个（含老板技能页）112
  function tabRect(i, n) {
    var tw = n >= 5 ? 112 : (n > 3 ? 120 : 148), th = 42, gap = n >= 5 ? 5 : (n > 3 ? 6 : 8);
    var total = n * tw + (n - 1) * gap;
    var x0 = W - 24 - total;
    return { x: x0 + i * (tw + gap), y: 896, w: tw, h: th };
  }
  // 技能卡片：3 列（手艺 / 机械 / 经营）× 4 行，共 12 个
  function skillRect(i) {
    var px = 24, py = 944, gap = 8, cw = (W - px * 2 - gap * 2) / 3, chh = 88;
    var col = Math.floor(i / 4), row = i % 4;
    return { x: px + col * (cw + gap), y: py + row * (chh + gap), w: cw, h: chh };
  }
  function rebirthRect() { return { x: 528, y: 196, w: 200, h: 60 }; }
  function rebirthConfirmRect() { return { x: 398, y: 672, w: 272, h: 72 }; }
  function rebirthCancelRect() { return { x: 80, y: 672, w: 272, h: 72 }; }
  function settleButtonRect() { return { x: 375 - 150, y: 748, w: 300, h: 78 }; }
  function switchBtnRect() { return { x: 336, y: 196, w: 178, h: 60 }; }
  function resetBtnRect() { return { x: 372, y: 112, w: 112, h: 30 }; }
  // ===== 底部升级面板折叠 =====
  var PANEL_COLLAPSED_H = 64;                 // 收起后只剩一条底栏
  function panelTop() {
    var p = G.panelOpen; p = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    return (H - PANEL_COLLAPSED_H) - (H - PANEL_COLLAPSED_H - CFG.PANEL_Y) * p;
  }
  function panelToggleRect() {
    if (G.panelTarget === 0) return { x: W - 24 - 118, y: panelTop() + 11, w: 118, h: 42 };
    var tabs = panelTabs(), wide = tabs.length > 3;
    var tw = wide ? 80 : 98;
    var x = tabs.length > 1 ? tabRect(0, tabs.length).x - tw - (wide ? 8 : 12) : W - 24 - tw;
    return { x: x, y: panelTop() + 16, w: tw, h: 42 };
  }
  function togglePanel() {
    G.panelTarget = G.panelTarget === 1 ? 0 : 1;
  }

  /* ==================== 场景绘制（手绘卡通，世界坐标） ==================== */
  var WALL_BOT = 806;
  var FLOOR_TOP = 806;

  function drawBackdrop(p) {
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
    var cone = ctx.createLinearGradient(0, 280, 0, FLOOR_TOP);
    cone.addColorStop(0, 'rgba(255,230,150,0.30)');
    cone.addColorStop(1, 'rgba(255,230,150,0.02)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(538, 282); ctx.lineTo(594, 282); ctx.lineTo(720, FLOOR_TOP); ctx.lineTo(420, FLOOR_TOP);
    ctx.closePath(); ctx.fill();
    var lg = ctx.createRadialGradient(566, 286, 4, 566, 286, 190);
    lg.addColorStop(0, 'rgba(255,232,150,0.75)');
    lg.addColorStop(0.4, 'rgba(255,226,130,0.28)');
    lg.addColorStop(1, 'rgba(255,226,130,0)');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.arc(566, 286, 190, 0, Math.PI * 2); ctx.fill();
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
    T.line(ctx, 96, CFG.HUD_H, 118, 204, 5, T.ink, 3);
    T.line(ctx, 256, CFG.HUD_H, 236, 204, 5, T.ink, 3);
    ctx.save();
    ctx.translate(176, 240); ctx.rotate(-0.035); ctx.translate(-176, -240);
    T.box(ctx, 38, 202, 276, 88, 16, 'rgba(53,35,26,0.22)', { lw: 0 });
    T.box(ctx, 36, 196, 276, 88, 16, p.signBg, { lw: 7 });
    ctx.save();
    ctx.strokeStyle = p.signFg; ctx.globalAlpha = 0.75; ctx.lineWidth = 3.5;
    T.rr(ctx, 48, 208, 252, 64, 10); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = p.signFg; ctx.font = 'bold 42px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.name, 174, 241);
    T.disc(ctx, 54, 240, 5, p.signFg, 0);
    T.disc(ctx, 294, 240, 5, p.signFg, 0);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';

    T.line(ctx, 566, CFG.HUD_H, 566, 230, 6, T.ink, 4);
    T.paint(ctx, function () {
      ctx.beginPath();
      ctx.moveTo(520, 276); ctx.lineTo(542, 228); ctx.lineTo(590, 228); ctx.lineTo(612, 276);
      ctx.closePath();
    }, '#3f8a80', 6.5);
    T.disc(ctx, 566, 282, 13, '#ffe066', 4.5);
  }

  function drawPoster(p) {
    ctx.save();
    ctx.translate(674, 282); ctx.rotate(0.035); ctx.translate(-674, -282);
    T.box(ctx, 626, 224, 92, 112, 8, p.poster.bg, { lw: 5.5 });
    ctx.strokeStyle = 'rgba(53,35,26,0.4)'; ctx.lineWidth = 2.5;
    for (var yy = 232; yy < 330; yy += 12) {
      ctx.beginPath(); ctx.moveTo(634, yy); ctx.lineTo(712, yy); ctx.stroke();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink; ctx.font = 'bold 26px ' + FONT; ctx.fillText(p.poster.title, 672, 256);
    ctx.fillStyle = T.red; ctx.font = 'bold 34px ' + FONT; ctx.fillText(p.poster.price, 672, 292);
    ctx.fillStyle = T.ink2; ctx.font = 'bold 16px ' + FONT; ctx.fillText(p.poster.sub, 672, 322);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  function drawShelf(p) {
    var sy = 452;
    T.line(ctx, 44, sy, 44, sy + 34, 7, T.ink);
    T.line(ctx, 146, sy, 146, sy + 34, 7, T.ink);
    T.box(ctx, 26, sy, 138, 14, 6, T.wood, { lw: 5.5 });
    var hs = [62, 50, 68, 56], xs = [48, 82, 116, 148], ws = [24, 22, 24, 20];
    for (var i = 0; i < 4; i++) {
      var bx = xs[i], h = hs[i], w = ws[i], col = p.shelf[i];
      T.box(ctx, bx - w / 2, sy - h, w, h, 7, col, { lw: 4.5 });
      T.box(ctx, bx - 5, sy - h - 12, 10, 14, 3, col, { lw: 4 });
      T.box(ctx, bx - 7, sy - h - 20, 14, 9, 3, T.ink, { lw: 0 });
      T.box(ctx, bx - w / 2 + 4, sy - h * 0.66, w - 8, h * 0.4, 3, '#fff3d6', { lw: 2.5 });
    }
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
  function drawCarSprite(sp) {
    var s = WASH.SPRITE_S;
    ctx.drawImage(sp.image, -sp.ax / sp.px * s, -sp.ay / sp.px * s, sp.iw / sp.px * s, sp.ih / sp.px * s);
  }
  function drawCar() {
    var car = G.car;
    if (!car) return;
    ctx.save();
    ctx.translate(car.x, car.y);
    var cd = WASH.CARS[car.veh.id], base = cd && cd.sprite;
    // 洗车中（前盖/侧面/上面/后面四段）切到该段的专属机位贴图；进场/退场/收工/结算用前 3/4 主视图
    if (base && base.image && base.image.complete && base.image.naturalWidth) {
      var wantKey = (G.state === 'wash' && G.stagePhase !== 'finale') ? WASH.STAGE_VIEW_KEYS[Math.min(G.stage, 3)] : 'q34';
      var want = base, wv = base.views && base.views[wantKey];
      if (wv && wv.image && wv.image.complete && wv.image.naturalWidth) want = wv;
      // 机位切换：旧图垫底、新图 0.22s 交叉淡入（同车换部位 / 进店进洗车状态 / 收工回全景都走这条）
      if (G._lastCar !== car) { G._lastCar = car; G._lastSpr = want; G._viewFade = null; }
      if (want !== G._lastSpr) { G._viewFade = { from: G._lastSpr, t0: G.time, dur: CFG.VIEW_FADE_T || 0.22 }; G._lastSpr = want; }
      var fadeP = 0;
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
      cd.draw(ctx, G.time);
    }
    ctx.restore();
    // 各部位泥渍层：当前部位全亮，其余部位压暗（不可擦）；已洗净的部位不再画
    for (var i = 0; i < car.stages.length; i++) {
      var st = car.stages[i];
      if (st.wiped) continue;
      ctx.save();
      var active = (G.state === 'wash' && i === G.stage && !st.done);
      ctx.globalAlpha = active ? 1 : 0.38;
      ctx.drawImage(st.mud.canvas, car.x - st.mud.ox, car.y - st.mud.oy);
      ctx.restore();
    }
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

  function drawPops() {
    for (var j = 0; j < G.pops.length; j++) {
      var po = G.pops[j];
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, po.life / (po.max * 0.5)));
      ctx.font = 'bold ' + po.size + 'px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 7; ctx.strokeStyle = T.ink;
      ctx.strokeText(po.text, po.x, po.y);
      ctx.fillStyle = po.color; ctx.fillText(po.text, po.x, po.y);
      ctx.restore();
    }
    ctx.textBaseline = 'alphabetic';
  }

  /* ==================== 水枪（屏幕坐标，不随镜头缩放） ==================== */
  function spraying() {
    return G.pointer.down && G.state === 'wash' && G.stagePhase === 'work' && G.car && !G.car.settled;
  }

  function drawWaterAndGun() {
    var gx = 694, gy = 788;
    var target = G.pointer.down ? { x: G.pointer.x, y: G.pointer.y } : { x: 375, y: 700 };
    var ang = Math.atan2(target.y - gy, target.x - gx);

    // 水管
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = T.ink; ctx.lineWidth = 18;
    ctx.beginPath(); ctx.moveTo(gx + 8, gy + 16); ctx.quadraticCurveTo(748, 842, 772, 800); ctx.stroke();
    ctx.strokeStyle = '#4f9a92'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(gx + 8, gy + 16); ctx.quadraticCurveTo(748, 842, 772, 800); ctx.stroke();
    ctx.restore();

    // 枪身
    ctx.save();
    ctx.translate(gx, gy); ctx.rotate(ang);
    T.box(ctx, -14, -16, 60, 28, 10, T.orange, { lw: 6 });
    T.box(ctx, 38, -11, 28, 18, 7, '#fff3d6', { lw: 5 });
    T.box(ctx, -12, 8, 24, 40, 10, '#3f8a80', { lw: 6 });
    ctx.restore();

    // 水柱
    if (spraying()) {
      var tipX = gx + Math.cos(ang) * 68, tipY = gy + Math.sin(ang) * 68;
      var px = G.pointer.x, py = G.pointer.y;
      var dx = px - tipX, dy = py - tipY, len = Math.hypot(dx, dy) || 1;
      var nx = -dy / len, ny = dx / len;
      ctx.beginPath();
      ctx.moveTo(tipX + nx * 8, tipY + ny * 8);
      ctx.lineTo(px + nx * 30, py + ny * 30);
      ctx.lineTo(px - nx * 30, py - ny * 30);
      ctx.lineTo(tipX - nx * 8, tipY - ny * 8);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.42)'; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(tipX + nx * 4, tipY + ny * 4);
      ctx.lineTo(px + nx * 16, py + ny * 16);
      ctx.lineTo(px - nx * 16, py - ny * 16);
      ctx.lineTo(tipX - nx * 4, tipY - ny * 4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(150,220,250,0.85)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo((tipX + px) / 2 + nx * 7, (tipY + py) / 2 + ny * 7, px, py);
      ctx.stroke();
      // 落点水圈（屏幕半径 = BRUSH_R，特写时大小不变）
      var pulse = 1 + 0.10 * Math.sin(G.time * 30);
      T.disc(ctx, px, py, CFG.BRUSH_R * pulse, 'rgba(255,255,255,0.55)', 4.5, 'rgba(53,35,26,0.35)');
      T.disc(ctx, px, py, CFG.BRUSH_R * 0.36 * pulse, '#ffffff', 0);
    }
  }

  /* ==================== 部位 UI（屏幕坐标） ==================== */
  function drawStageUI() {
    var car = G.car;
    if (!car || G.state !== 'wash') return;

    // 部位标签
    var st = car.stages[Math.min(G.stage, car.stages.length - 1)];
    var pill = { x: 190, y: 284, w: 370, h: 62 };
    T.box(ctx, pill.x + 4, pill.y + 5, pill.w, pill.h, 20, 'rgba(53,35,26,0.20)', { lw: 0 });
    T.box(ctx, pill.x, pill.y, pill.w, pill.h, 20, T.card, { lw: 5 });
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillStyle = T.ink; ctx.font = 'bold 30px ' + FONT;
    ctx.fillText((G.stage + 1) + ' / ' + car.stages.length + '  ' + st.def.name, pill.x + 26, pill.y + pill.h / 2 + 1);
    ctx.textAlign = 'right'; ctx.fillStyle = T.orange; ctx.font = 'bold 30px ' + FONT;
    ctx.fillText(Math.round(Math.min(1, st.clean) * 100) + '%', pill.x + pill.w - 26, pill.y + pill.h / 2 + 1);

    // 4 个阶段圆点
    var n = car.stages.length;
    for (var i = 0; i < n; i++) {
      var dx = 375 + (i - (n - 1) / 2) * 34, dy = 366;
      var s2 = car.stages[i];
      if (s2.done) T.disc(ctx, dx, dy, 10, T.green, 4);
      else if (i === G.stage) {
        var pr = 11 + 1.5 * Math.sin(G.time * 6);
        T.disc(ctx, dx, dy, pr, T.orange, 4);
      } else T.disc(ctx, dx, dy, 10, '#ecd3aa', 4);
    }

    // 整车清洁度（= 脏污像素真实剩余 → 擦多少走多少）
    var topY = 388;
    T.box(ctx, 375 - 88, topY, 176, 32, 16, T.card, { lw: 4.5 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink; ctx.font = 'bold 21px ' + FONT;
    ctx.fillText('整车 ' + Math.round(Math.max(0, Math.min(1, car.clean)) * 100) + '%', 375, topY + 17);
    var pct = Math.max(0, Math.min(1, car.clean));
    T.box(ctx, 375 - 125, topY + 38, 250, 16, 8, '#ecd3aa', { lw: 4 });
    if (pct > 0.02) {
      ctx.save();
      T.rr(ctx, 375 - 121, topY + 42, Math.max(10, 242 * pct), 8, 4);
      ctx.fillStyle = pct >= 0.9995 ? T.green : T.orange;
      ctx.fill();
      ctx.restore();
    }

    // 引导箭头：当前部位还基本没擦时，提示擦这里
    if (G.stagePhase === 'work' && st.clean < 0.03) {
      var ax = 0, ay = 0;
      for (var b = 0; b < st.blocks.length; b++) { ax += car.x + st.blocks[b].x; ay += car.y + st.blocks[b].y; }
      ax /= st.blocks.length; ay /= st.blocks.length;
      var sp = toScreen(ax, ay);
      var bob = Math.sin(G.time * 5) * 6;
      var ty = sp.y - 92 + bob;
      T.paint(ctx, function () {
        ctx.beginPath();
        ctx.moveTo(sp.x - 20, ty - 30); ctx.lineTo(sp.x + 20, ty - 30); ctx.lineTo(sp.x, ty);
        ctx.closePath();
      }, T.yellow, 5.5);
    }

    // 收工结算按钮（仍在最后一段、整车 ≥90% 时出现）
    if (G.stagePhase === 'work' && !car.settled && car.clean >= 0.9 && car.clean < 0.9995) {
      drawSettleButton(car);
    }
  }

  function drawSettleButton(car) {
    var r = settleButtonRect();
    var pulse = 1 + 0.03 * Math.sin(G.time * 6);
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(pulse, pulse); ctx.translate(-cx, -cy);
    T.box(ctx, cx - 176, r.y - 48, 352, 36, 18, T.card, { lw: 4.5 });
    ctx.font = 'bold 20px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink2;
    ctx.fillText('已达标！继续擦到 100% 可拿完美奖励', cx, r.y - 29);
    T.box(ctx, r.x + 5, r.y + 6, r.w, r.h, 38, 'rgba(53,35,26,0.25)', { lw: 0 });
    T.box(ctx, r.x, r.y, r.w, r.h, 38, T.yellow, { lw: 6 });
    var payout = car.veh.B * 0.5 * settleMult() * gMult();
    ctx.fillStyle = T.ink; ctx.font = 'bold 30px ' + FONT;
    ctx.fillText('收工结算  +¥' + fmtAmt(payout), cx, cy + 1);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  /* ==================== 卷帘门切换动画 ==================== */
  function drawShutter() {
    var sh = G.shutter;
    if (!sh.active) return;
    var top = CFG.HUD_H, bottom = CFG.PANEL_Y, total = bottom - top;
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
      ctx.save();
      ctx.globalAlpha = alpha;
      var bx = 375 - 220, by = 468;
      T.box(ctx, bx + 6, by + 7, 440, 160, 24, 'rgba(53,35,26,0.28)', { lw: 0 });
      if (sh.kind === 'chapter') {
        var nc = CFG.chapters[sh.to];
        T.box(ctx, bx, by, 440, 160, 24, '#3a2a20', { lw: 7 });
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffd25a'; ctx.font = 'bold 30px ' + FONT;
        ctx.fillText('进入 第 ' + nc.no + ' 章', 375, by + 40);
        ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 58px ' + FONT;
        ctx.fillText(nc.title, 375, by + 96);
        ctx.fillStyle = 'rgba(255,243,214,0.82)'; ctx.font = 'bold 21px ' + FONT;
        ctx.fillText(nc.tagline, 375, by + 142);
      } else {
        var target = CFG.stores[sh.to];
        T.box(ctx, bx, by, 440, 160, 24, target.signBg, { lw: 7 });
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = target.signFg; ctx.font = 'bold 38px ' + FONT;
        ctx.fillText('即将前往 · 第 ' + (sh.to + 1) + '/' + CFG.stores.length + ' 家', 375, by + 34);
        ctx.font = 'bold 52px ' + FONT;
        ctx.fillText(target.name, 375, by + 86);
        ctx.font = 'bold 19px ' + FONT;
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        ctx.fillText(target.tag, 375, by + 122);
        ctx.font = 'bold 21px ' + FONT;
        ctx.fillStyle = '#fff3d6';
        ctx.fillText('专属加成：' + target.effect, 375, by + 147);
      }
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }
  }

  function drawSwitchBtn() {
    if (G.shutter.active) return;
    var r = switchBtnRect();
    T.box(ctx, r.x + 4, r.y + 5, r.w, r.h, 16, 'rgba(53,35,26,0.20)', { lw: 0 });
    T.box(ctx, r.x, r.y, r.w, r.h, 16, T.card, { lw: 5 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink; ctx.font = 'bold 23px ' + FONT;
    ctx.fillText('换店 ' + (G.shop + 1) + '/' + CFG.stores.length, r.x + r.w / 2, r.y + 21);
    ctx.fillStyle = T.red; ctx.font = 'bold 17px ' + FONT;
    ctx.fillText(store().effect, r.x + r.w / 2, r.y + 45);
    ctx.textBaseline = 'alphabetic';
  }

  /* ==================== HUD / 升级面板 / 横幅 ==================== */
  function drawHud() {
    ctx.fillStyle = T.paper; ctx.fillRect(0, 0, W, CFG.HUD_H);
    ctx.fillStyle = 'rgba(53,35,26,0.10)'; ctx.fillRect(0, CFG.HUD_H + 6, W, 9);
    T.line(ctx, -8, CFG.HUD_H, W + 8, CFG.HUD_H, 7, T.ink, 2);

    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = T.ink2; ctx.font = 'bold 22px ' + FONT;
    ctx.fillText('金币', 30, 46);
    T.disc(ctx, 48, 84, 19, T.yellow, 5);
    ctx.fillStyle = T.ink; ctx.font = 'bold 22px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('¥', 48, 85);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    var moneyStr = fmtInt(G.money);
    ctx.fillStyle = T.red; ctx.font = 'bold ' + (moneyStr.length > 9 ? 30 : (moneyStr.length > 6 ? 38 : 48)) + 'px ' + FONT;
    ctx.fillText(moneyStr, 78, 101);

    // 老板等级 / 经验条 / 技能点角标 / 品牌星（居中，避开左右两列数字）
    var bx = 252, by = 22, bw = 286, bh = 76;
    T.box(ctx, bx, by, bw, bh, 18, T.card, { lw: 4.5 });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = T.ink; ctx.font = 'bold 21px ' + FONT;
    ctx.fillText('老板 Lv.' + G.lv, bx + 16, by + 25);
    if (G.stars > 0) {
      ctx.textAlign = 'right'; ctx.fillStyle = '#c9820c'; ctx.font = 'bold 18px ' + FONT;
      ctx.fillText('★×' + G.stars, bx + bw - 14, by + 25);
    }
    T.box(ctx, bx + 16, by + 44, bw - 32, 14, 7, '#ecd3aa', { lw: 3 });
    var xpPct = Math.max(0, Math.min(1, G.xp / xpNeed(G.lv)));
    if (xpPct > 0.01) {
      ctx.save(); T.rr(ctx, bx + 19, by + 47, Math.max(8, (bw - 38) * xpPct), 8, 4);
      ctx.fillStyle = T.orange; ctx.fill(); ctx.restore();
    }
    if (G.sp > 0) {
      T.disc(ctx, bx + bw - 2, by + 3, 16, T.red, 4);
      ctx.fillStyle = '#fff8ea'; ctx.font = 'bold 17px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(G.sp), bx + bw - 2, by + 4);
    }
    ctx.textBaseline = 'alphabetic';

    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = T.ink2; ctx.font = 'bold 22px ' + FONT;
    ctx.fillText('累计营业额', W - 30, 46);
    ctx.fillStyle = T.ink; ctx.font = 'bold 34px ' + FONT;
    ctx.fillText('¥ ' + fmtInt(G.cum), W - 30, 94);

    var ch = curChapter(), target = chapterTarget();
    var pct = Math.max(0, Math.min(1, G.cum / target));
    ctx.textAlign = 'left'; ctx.fillStyle = T.ink; ctx.font = 'bold 22px ' + FONT;
    ctx.fillText('第 ' + ch.no + ' 章 · ' + ch.title + (G.chapterDone ? '（已完成）' : ''), 30, 133);
    ctx.textAlign = 'right'; ctx.fillStyle = T.ink2; ctx.font = 'bold ' + (target >= 10000000 ? 17 : 20) + 'px ' + FONT;
    ctx.fillText('¥' + fmtInt(G.cum) + ' / ¥' + fmtInt(target), W - 30, 133);
    T.box(ctx, 30, 142, W - 60, 18, 9, '#ecd3aa', { lw: 4 });
    if (pct > 0.01) {
      ctx.save();
      T.rr(ctx, 34, 146, Math.max(14, (W - 68) * pct), 10, 5);
      ctx.fillStyle = G.chapterDone ? T.green : T.orange;
      ctx.fill();
      ctx.restore();
    }

    // 重置存档（连续点两次确认）
    var rb = resetBtnRect();
    var armed = G.resetArm > G.time;
    T.box(ctx, rb.x, rb.y, rb.w, rb.h, 15, armed ? T.red : '#ecd3aa', { lw: 3.5 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = armed ? '#fff8ea' : T.ink2; ctx.font = 'bold 18px ' + FONT;
    ctx.fillText(armed ? '确认重置?' : '重置存档', rb.x + rb.w / 2, rb.y + rb.h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }

  function drawCard(u, x, y, w, h, cost, can) {
    T.box(ctx, x + 5, y + 6, w, h, 22, 'rgba(53,35,26,0.20)', { lw: 0 });
    T.box(ctx, x, y, w, h, 22, T.card, { lw: 5 });
    if (can) {
      ctx.save(); ctx.strokeStyle = T.orange; ctx.globalAlpha = 0.85; ctx.lineWidth = 3;
      T.rr(ctx, x + 7, y + 7, w - 14, h - 14, 16); ctx.stroke(); ctx.restore();
    }
    var bx = x + 52, by = y + 54;
    T.disc(ctx, bx, by, 31, u.color, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.ellipse(bx - 9, by - 12, 14, 8, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 32px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(u.glyph, bx, by + 2);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left'; ctx.fillStyle = T.ink; ctx.font = 'bold 30px ' + FONT;
    ctx.fillText(u.name, x + 98, y + 48);
    ctx.textAlign = 'right'; ctx.fillStyle = T.ink2; ctx.font = 'bold 22px ' + FONT;
    ctx.fillText('Lv.' + G.L[u.id], x + w - 20, y + 46);
    ctx.textAlign = 'left'; ctx.fillStyle = T.ink2; ctx.font = '20px ' + FONT;
    ctx.fillText(u.effect, x + 22, y + 100);

    var maxed = upgradeMaxed(u);
    var bw = w - 40, bh = 46, bx0 = x + 20, by0 = y + 114;
    T.box(ctx, bx0, by0, bw, bh, 14, maxed ? '#f2c14b' : (can ? T.green : '#ead2ad'), { lw: 5 });
    ctx.font = 'bold 24px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = maxed ? T.ink : (can ? '#fff8ea' : T.ink2);
    ctx.fillText(maxed ? '已满级' : '升级  ¥' + cost.toLocaleString('en-US'), bx0 + bw / 2, by0 + bh / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }

  // 技能面板：12 个技能按 3 系 × 4 行排布，点卡片消耗技能点升级（T1=1 / T2=2 / T3=3 点/级）
  function drawSkillGrid() {
    var list = CFG.skills || [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i], r = skillRect(i), lv = skillLv(s.id), maxed = lv >= s.max;
      var sh = G.cards[s.id] || 0, ox = sh > 0 ? Math.sin(sh * 90) * 5 : 0;
      var x = r.x + ox, y = r.y, w = r.w, h = r.h;
      var can = !maxed && G.sp >= skillCost(s);
      T.box(ctx, x + 3, y + 4, w, h, 16, 'rgba(53,35,26,0.16)', { lw: 0 });
      T.box(ctx, x, y, w, h, 16, T.card, { lw: 4 });
      if (can) {
        ctx.save(); ctx.strokeStyle = T.orange; ctx.globalAlpha = 0.85; ctx.lineWidth = 3;
        T.rr(ctx, x + 5, y + 5, w - 10, h - 10, 12); ctx.stroke(); ctx.restore();
      }
      // 图标
      T.disc(ctx, x + 28, y + 30, 18, s.color, 3.5);
      ctx.fillStyle = '#fff8ea'; ctx.font = 'bold 19px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.glyph, x + 28, y + 31);
      // 名称 + 等级
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = T.ink; ctx.font = 'bold 20px ' + FONT;
      ctx.fillText(s.name, x + 52, y + 37);
      ctx.textAlign = 'right'; ctx.fillStyle = maxed ? '#b8860b' : T.ink2; ctx.font = 'bold 16px ' + FONT;
      ctx.fillText(lv + '/' + s.max, x + w - 12, y + 35);
      // 效果
      ctx.textAlign = 'left'; ctx.fillStyle = T.ink2; ctx.font = '12.5px ' + FONT;
      ctx.fillText(s.effect, x + 12, y + 62);
      // 消耗 / 状态
      ctx.textAlign = 'right'; ctx.font = 'bold 15px ' + FONT;
      ctx.fillStyle = maxed ? '#b8860b' : (can ? T.green : T.ink2);
      ctx.fillText(maxed ? '已满级' : (skillCost(s) + '点'), x + w - 12, y + 82);
    }
  }

  // 连锁加盟按钮（进入第 4 章后出现在右上换店按钮旁）
  function drawRebirthBtn() {
    if (G.shutter.active) return;
    if (G.chapter < ((CFG.rebirth && CFG.rebirth.unlockChapter) || 3)) return;
    var r = rebirthRect();
    T.box(ctx, r.x + 3, r.y + 4, r.w, r.h, 18, 'rgba(53,35,26,0.20)', { lw: 0 });
    T.box(ctx, r.x, r.y, r.w, r.h, 18, '#ffd25a', { lw: 4.5 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#5a3a12'; ctx.font = 'bold 21px ' + FONT;
    ctx.fillText('连锁加盟 ☆', r.x + r.w / 2, r.y + 21);
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillText(G.stars > 0 ? ('品牌星 ×' + G.stars + ' · 收益 ×' + starMult()) : '第 4 章已开放', r.x + r.w / 2, r.y + 44);
    ctx.textBaseline = 'alphabetic';
  }

  // 连锁加盟确认弹窗
  function drawRebirthModal() {
    if (!G.rebirthModal) return;
    ctx.fillStyle = 'rgba(30,20,14,0.62)';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(375, 520);
    T.box(ctx, -296, -232, 600, 472, 26, 'rgba(20,12,8,0.35)', { lw: 0 });
    T.box(ctx, -300, -240, 600, 472, 26, T.card, { lw: 6 });
    T.star(ctx, -258, -206, 15, T.yellow);
    T.star(ctx, 258, -206, 15, T.yellow);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = T.red; ctx.font = 'bold 38px ' + FONT;
    ctx.fillText('连锁加盟', 0, -190);
    ctx.fillStyle = T.ink; ctx.font = 'bold 24px ' + FONT;
    ctx.fillText('当前累计营业额 ¥' + fmtInt(G.cum), 0, -132);
    ctx.fillStyle = T.ink2; ctx.font = 'bold 21px ' + FONT;
    ctx.fillText('重置：金币、设备升级、章节进度', 0, -82);
    ctx.fillText('保留：老板等级、技能、车型熟练度', 0, -46);
    ctx.fillStyle = T.red; ctx.font = 'bold 28px ' + FONT;
    ctx.fillText('获得 1 颗品牌星 → 全局小费 ×' + Math.pow((CFG.rebirth && CFG.rebirth.starMult) || 2, G.stars + 1), 0, 18);
    ctx.fillStyle = T.ink2; ctx.font = 'bold 20px ' + FONT;
    ctx.fillText('当前品牌星 ' + G.stars + ' 颗（全局小费 ×' + starMult() + '）', 0, 62);
    ctx.restore();
    var c = rebirthCancelRect(), k = rebirthConfirmRect();
    T.box(ctx, c.x + 3, c.y + 4, c.w, c.h, 20, 'rgba(53,35,26,0.20)', { lw: 0 });
    T.box(ctx, c.x, c.y, c.w, c.h, 20, '#ecd3aa', { lw: 5 });
    T.box(ctx, k.x + 3, k.y + 4, k.w, k.h, 20, 'rgba(53,35,26,0.20)', { lw: 0 });
    T.box(ctx, k.x, k.y, k.w, k.h, 20, T.red, { lw: 5 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink; ctx.font = 'bold 26px ' + FONT;
    ctx.fillText('再想想', c.x + c.w / 2, c.y + c.h / 2 + 1);
    ctx.fillStyle = '#fff8ea'; ctx.font = 'bold 26px ' + FONT;
    ctx.fillText('确认加盟', k.x + k.w / 2, k.y + k.h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }

  function drawPanel() {
    var top = panelTop();
    ctx.save();
    ctx.beginPath(); ctx.rect(0, top, W, H - top); ctx.clip();
    ctx.translate(0, top - CFG.PANEL_Y);
    ctx.fillStyle = T.paper2; ctx.fillRect(0, CFG.PANEL_Y, W, H - CFG.PANEL_Y);
    T.line(ctx, -8, CFG.PANEL_Y, W + 8, CFG.PANEL_Y, 6, T.ink, 2);

    var _tabsNow = panelTabs();
    var _curTab0 = _tabsNow[Math.min(G.page, _tabsNow.length - 1)];
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = T.ink; ctx.font = 'bold ' + (_tabsNow.length >= 5 ? 22 : (_tabsNow.length > 3 ? 24 : 28)) + 'px ' + FONT;
    ctx.fillText(_curTab0 && _curTab0.skill ? ('老板 Lv.' + G.lv) : '设备升级', 28, 928);

    // 页签 / 卡片只在展开态绘制（收起时被底栏裁掉，不画避免残留）
    if (G.panelOpen > 0.35) {
      var tabs = _tabsNow, cur = Math.min(G.page, tabs.length - 1);
      if (tabs.length > 1) {
        for (var ti = 0; ti < tabs.length; ti++) {
          var tr = tabRect(ti, tabs.length);
          var on = ti === cur;
          T.box(ctx, tr.x, tr.y, tr.w, tr.h, 14, on ? T.orange : '#ecd3aa', { lw: 4.5 });
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = on ? '#fff8ea' : T.ink2;
          ctx.font = 'bold ' + (tabs.length >= 5 ? 15 : (tabs.length > 3 ? 16 : 20)) + 'px ' + FONT;
          var lab = tabs[ti].label;
          if (tabs[ti].skill) lab = '技能 ' + G.sp + '点';
          ctx.fillText(lab, tr.x + tr.w / 2, tr.y + tr.h / 2 + 1);
        }
        ctx.textBaseline = 'alphabetic';
      } else {
        ctx.textAlign = 'right'; ctx.fillStyle = T.ink2; ctx.font = '18px ' + FONT;
        ctx.fillText('价格每级 ×2', W - 24 - 106, 924);
      }

      var tab = tabs[cur];
      if (tab.skill) {
        drawSkillGrid();
      } else {
        for (var i = 0; i < tab.ids.length; i++) {
          var u = upgradeById(tab.ids[i]);
          if (!u) continue;
          var r = cardRect(i);
          var cost = upgradeCost(u);
          var can = G.money >= cost && !upgradeMaxed(u);
          var sh = G.cards[u.id] || 0;
          var ox = sh > 0 ? Math.sin(sh * 90) * 6 : 0;
          drawCard(u, r.x + ox, r.y, r.w, r.h, cost, can);
        }
      }
    }
    ctx.restore();

    // 折叠 / 展开按钮（屏幕坐标，不随面板内容裁切）
    if (!G.shutter.active) {
      var br = panelToggleRect();
      var collapsed = G.panelTarget === 0;
      T.box(ctx, br.x + 3, br.y + 4, br.w, br.h, 15, 'rgba(53,35,26,0.18)', { lw: 0 });
      T.box(ctx, br.x, br.y, br.w, br.h, 15, collapsed ? T.yellow : '#ecd3aa', { lw: 4.5 });
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = T.ink; ctx.font = 'bold 20px ' + FONT;
      ctx.fillText(collapsed ? '展开  ▲' : '收起  ▼', br.x + br.w / 2, br.y + br.h / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }
  }

  function drawBanners() {
    if (G.shutter.active) return;

    // 结算 / 完美 卡片
    if (G.state === 'settled' && G.car) {
      var car = G.car;
      var p = Math.min(1, G.stateT / 0.18);
      var ease = 1 - Math.pow(1 - p, 3);
      ctx.save();
      ctx.globalAlpha = ease;
      ctx.translate(375, 340);
      var sc = 0.82 + 0.18 * ease;
      ctx.scale(sc, sc);
      ctx.rotate(-0.02);
      T.box(ctx, -186, -108, 380, 240, 26, 'rgba(53,35,26,0.25)', { lw: 0 });
      T.box(ctx, -190, -114, 380, 240, 26, T.card, { lw: 6 });
      if (car.perfect) {
        T.star(ctx, -160, -92, 15, T.yellow);
        T.star(ctx, 160, -92, 15, T.yellow);
        T.star(ctx, 0, -120, 11, T.yellow);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 40px ' + FONT;
      ctx.fillStyle = car.perfect ? T.red : T.ink;
      ctx.fillText(car.perfect ? '完美洗车！' : '收工结算', 0, -72);
      ctx.font = 'bold 58px ' + FONT; ctx.fillStyle = T.red;
      ctx.fillText('+¥' + fmtAmt(car.gain), 0, -8);
      ctx.font = 'bold 21px ' + FONT; ctx.fillStyle = T.ink2;
      var subTxt = car.perfect ? '含完美奖励 +¥' + fmtAmt(car.bonus) : '清洁度 ' + Math.round(car.clean * 100) + '% · 擦到 100% 可拿完美奖励';
      if (car.vip) subTxt = '★ 贵客 ×3 · ' + subTxt;
      ctx.fillText(subTxt, 0, 52);
      ctx.font = 'bold 19px ' + FONT; ctx.fillStyle = '#b06bff';
      var mstS = masteryMult(car.veh.id);
      ctx.fillText('老板经验 +' + (car.xpGain || 0) + (mstS > 1 ? ' · 熟练度 ×' + mstS : ''), 0, 94);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }

    // 贵客包场提示牌（本车收益 ×3）
    if (G.car && G.car.vip && !G.car.settled && (G.state === 'wash' || G.state === 'enter' || G.state === 'leave') && !G.chapterDone) {
      var pulseV = 1 + 0.02 * Math.sin(G.time * 5);
      ctx.save();
      ctx.translate(22 + 150, 196 + 25); ctx.scale(pulseV, pulseV); ctx.translate(-(22 + 150), -(196 + 25));
      T.box(ctx, 24, 202, 300, 50, 22, 'rgba(53,35,26,0.22)', { lw: 0 });
      T.box(ctx, 22, 196, 300, 50, 22, '#ffd25a', { lw: 5 });
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#5a3a12'; ctx.font = 'bold 24px ' + FONT;
      ctx.fillText('★ 贵客包场 · 收益 ×3', 172, 222);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }

    // 新手提示（第一辆车、还没开始擦）
    if (!G.chapterDone && G.carsWashed === 0 && G.state === 'wash' && G.car && G.car.clean < 0.02 && G.stagePhase === 'work') {
      T.box(ctx, 200, 814, 350, 52, 26, 'rgba(53,35,26,0.22)', { lw: 0 });
      T.box(ctx, 200, 810, 350, 52, 26, T.card, { lw: 5 });
      ctx.fillStyle = T.ink; ctx.font = 'bold 23px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('按住拖动，把镜头里的泥冲干净', 375, 837);
      ctx.textBaseline = 'alphabetic';
    }

    // 章节完成横幅（常驻，带「前往下一章」按钮；最后一章则显示全部通关）
    if (G.chapterDone && G.bannerT <= 0) {
      var ch = curChapter();
      var hasNext = G.chapter < CFG.chapters.length - 1;
      var t = G.time;
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.translate(375, 450);
      T.box(ctx, -265, -86, 540, 330, 26, 'rgba(53,35,26,0.28)', { lw: 0 });
      T.box(ctx, -270, -92, 540, 330, 26, T.card, { lw: 6 });
      T.star(ctx, -232, -62, 16, T.yellow);
      T.star(ctx, 232, -62, 16, T.yellow);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = T.red; ctx.font = 'bold 38px ' + FONT;
      ctx.fillText('第 ' + ch.no + ' 章 · ' + ch.title + ' 完成！', 0, -46);
      ctx.fillStyle = T.ink; ctx.font = 'bold 25px ' + FONT;
      ctx.fillText('累计营业额突破 ¥' + fmtInt(chapterTarget()), 0, 4);
      if (hasNext) {
        var nc = CFG.chapters[G.chapter + 1];
        ctx.fillStyle = T.ink2; ctx.font = 'bold 21px ' + FONT;
        ctx.fillText('下一章：第 ' + nc.no + ' 章 · ' + nc.title + '（解锁新车型 + 新设备）', 0, 48);
        // 前往下一章按钮
        var bcr = nextChapterRect();
        var bx = bcr.x - 375, by = bcr.y - 450, bcy = by + bcr.h / 2;   // 换算到横幅局部坐标
        var pulse = 1 + 0.03 * Math.sin(t * 6);
        ctx.save();
        ctx.translate(0, bcy); ctx.scale(pulse, pulse); ctx.translate(0, -bcy);
        T.box(ctx, bx + 5, by + 6, bcr.w, bcr.h, 36, 'rgba(53,35,26,0.25)', { lw: 0 });
        T.box(ctx, bx, by, bcr.w, bcr.h, 36, T.yellow, { lw: 6 });
        ctx.fillStyle = T.ink; ctx.font = 'bold 30px ' + FONT;
        ctx.fillText('前往第 ' + nc.no + ' 章  →', 0, bcy + 1);
        ctx.restore();
      } else {
        ctx.fillStyle = T.ink2; ctx.font = 'bold 22px ' + FONT;
        ctx.fillText('全部章节已通关！自由经营中，继续刷钱吧', 0, 56);
      }
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }

    // 新章节开场横幅
    if (G.openBannerT > 0) {
      var ch2 = curChapter();
      var t2 = 3.2 - G.openBannerT;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t2 / 0.25) * Math.min(1, G.openBannerT / 0.4);
      ctx.translate(375, 480); ctx.rotate(-0.012);
      T.box(ctx, -240, -82, 490, 176, 26, 'rgba(53,35,26,0.28)', { lw: 0 });
      T.box(ctx, -245, -88, 490, 176, 26, '#3a2a20', { lw: 6 });
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd25a'; ctx.font = 'bold 30px ' + FONT;
      ctx.fillText('第 ' + ch2.no + ' 章', 0, -46);
      ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 52px ' + FONT;
      ctx.fillText(ch2.title, 0, 6);
      ctx.fillStyle = 'rgba(255,243,214,0.85)'; ctx.font = 'bold 21px ' + FONT;
      ctx.fillText(ch2.tagline || '', 0, 56);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }
  }

  /* ==================== 渲染 ==================== */
  function render() {
    applyTransform();
    ctx.clearRect(0, 0, W, H);
    var p = store();

    // ---- 世界层（受镜头缩放 / 平移影响） ----
    ctx.save();
    ctx.translate(CAM_AX, CAM_AY);
    ctx.scale(G.cam.z, G.cam.z);
    ctx.translate(-G.cam.x, -G.cam.y);
    drawBackdrop(p);
    drawCar();
    drawParticles('world');
    ctx.restore();

    // ---- 屏幕层（UI / 水枪 / 飘字，不随镜头动） ----
    drawWaterAndGun();
    drawParticles('screen');
    drawPops();
    drawStageUI();
    drawSwitchBtn();
    drawRebirthBtn();
    drawShutter();
    drawHud();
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

  function onDown(e) {
    e.preventDefault();
    SFX.ensure();
    if (G.shutter.active) return;
    var p = toVirtual(e);
    G.pointer.x = Math.max(0, Math.min(W, p.x));
    G.pointer.y = Math.max(0, Math.min(H, p.y));

    // 连锁加盟确认弹窗优先拦截所有点击
    if (G.rebirthModal) {
      if (pointIn(p, rebirthConfirmRect())) doRebirth();
      else if (pointIn(p, rebirthCancelRect())) { G.rebirthModal = false; SFX.coin(); }
      return;
    }

    // 重置存档（连续点两次确认）
    if (pointIn(p, resetBtnRect())) {
      if (G.resetArm > G.time) { resetGame(); }
      else { G.resetArm = G.time + 2.5; }
      return;
    }

    // 章节完成横幅：点「前往第 N 章」
    if (G.chapterDone && G.bannerT <= 0 && G.chapter < CFG.chapters.length - 1) {
      if (pointIn(p, nextChapterRect())) { startNextChapter(); return; }
    }

    // 换店按钮
    if (pointIn(p, switchBtnRect())) { switchStore(); return; }
    // 连锁加盟按钮（第 4 章开放）
    if (G.chapter >= ((CFG.rebirth && CFG.rebirth.unlockChapter) || 3) && pointIn(p, rebirthRect())) {
      G.rebirthModal = true; SFX.coin(); return;
    }

    // 折叠/展开按钮（面板折叠时点整条底栏也能展开）
    var pTop = panelTop();
    if (pointIn(p, panelToggleRect())) { togglePanel(); SFX.coin(); return; }
    if (G.panelTarget === 0) {
      if (p.y >= pTop - 4) { G.panelTarget = 1; SFX.coin(); return; }
    }
    // 底部面板：页签 + 升级卡片（折叠/动画中不响应）
    if (p.y >= pTop) {
      if (G.panelOpen < 0.85) return;
      var tabs = panelTabs();
      if (tabs.length > 1) {
        for (var ti = 0; ti < tabs.length; ti++) {
          if (pointIn(p, tabRect(ti, tabs.length))) { G.page = ti; SFX.coin(); return; }
        }
      }
      var tab = curTab();
      if (tab.skill) {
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
    // 收工结算按钮（最后一段 ≥90% 时出现）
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
    G.pointer.x = Math.max(0, Math.min(W, p.x));
    G.pointer.y = Math.max(0, Math.min(H, p.y));
  }
  function onUp() {
    if (G.pointer.down) { G.pointer.down = false; SFX.spray(false); }
  }

  function tryBuy(u) {
    if (upgradeMaxed(u)) {
      G.cards[u.id] = 0.28; SFX.deny();
      G.pops.push({ x: 375, y: 905, vy: -55, life: 0.85, max: 0.85, text: u.name + ' 已满级', size: 27, color: '#ffd25a' });
      return;
    }
    var c = upgradeCost(u);
    if (G.money >= c) {
      G.money -= c; G.L[u.id]++;
      saveGame();
      SFX.buy();
      G.pops.push({
        x: 375, y: 905, vy: -55, life: 0.85, max: 0.85,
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
      G.pops.push({ x: 375, y: 905, vy: -55, life: 0.85, max: 0.85, text: s.name + ' 已满级', size: 27, color: '#ffd25a' });
      return;
    }
    var c = skillCost(s);
    if (G.sp >= c) {
      G.sp -= c; G.skills[s.id]++;
      saveGame();
      SFX.buy();
      G.pops.push({ x: 375, y: 905, vy: -55, life: 0.85, max: 0.85, text: s.name + ' 升到 Lv.' + G.skills[s.id], size: 27, color: '#9be7b4' });
    } else {
      G.cards[s.id] = 0.28; SFX.deny();
      G.pops.push({ x: 375, y: 905, vy: -55, life: 0.85, max: 0.85, text: '技能点不足（需要 ' + c + ' 点）', size: 26, color: '#ffb0a0' });
    }
  }

  // 连锁加盟（转生）：清空金币 / 设备 / 章节进度；保留老板等级、技能、熟练度、品牌星；品牌星 +1 → 全局小费 ×2^星
  function doRebirth() {
    G.rebirthModal = false;
    G.stars++;
    G.money = 0; G.cum = 0; G.carsWashed = 0;
    for (var k in G.L) if (G.L.hasOwnProperty(k)) G.L[k] = 0;
    G.chapter = 0; G.chapterBase = 0; G.chapterDone = false; G.bannerT = 0; G.openBannerT = 0; G.page = 0;
    G.car = null; G.state = 'gap'; G.stateT = 0; G.stage = 0; G.stagePhase = 'intro'; G.stageT = 0; G.statAcc = 0;
    G.cam = fullView(); G.camAnim = null; G.parts.length = 0; G.pops.length = 0; G.resetArm = 0;
    G.cards = {};
    G.pointer.down = false; SFX.spray(false);
    G.pops.push({ x: 375, y: 500, vy: -32, life: 2.0, max: 2.0, text: '连锁加盟成功！品牌星 +1 · 全局小费 ×' + starMult(), size: 34, color: '#ffd25a' });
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
    switchStore: switchStore, switchBtnRect: switchBtnRect, settleButtonRect: settleButtonRect,
    toWorld: toWorld, toScreen: toScreen, updateStats: updateStats,
    startNextChapter: startNextChapter, checkChapter: checkChapter, nextChapterRect: nextChapterRect,
    panelTabs: panelTabs, curTab: curTab, tabRect: tabRect, cardRect: cardRect,
    panelTop: panelTop, panelToggleRect: panelToggleRect, togglePanel: togglePanel,
    autoRate: autoRate, waxMult: waxMult, gMult: gMult, upgradeCost: upgradeCost, curChapter: curChapter,
    singleMult: singleMult, settleMult: settleMult,
    carGap: carGap, upgradeMaxed: upgradeMaxed, applyNextChapter: applyNextChapter,
    storeTip: storeTip, storeWax: storeWax, storeHeavyW: storeHeavyW, spawnCar: spawnCar, pickWeighted: pickWeighted,
    saveGame: saveGame, loadGame: loadGame, resetGame: resetGame, resetBtnRect: resetBtnRect, SAVE_KEY: SAVE_KEY, restored: function () { return _restored; },
    xpNeed: xpNeed, addXp: addXp, skillLv: skillLv, skillCost: skillCost, starMult: starMult, masteryMult: masteryMult,
    manualSpeed: manualSpeed, enterTime: enterTime, leaveTime: leaveTime, upgradeCostRaw: upgradeCost,
    tryBuySkill: tryBuySkill, doRebirth: doRebirth, skillRect: skillRect, rebirthRect: rebirthRect,
    rebirthConfirmRect: rebirthConfirmRect, rebirthCancelRect: rebirthCancelRect, vehNo: vehNo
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