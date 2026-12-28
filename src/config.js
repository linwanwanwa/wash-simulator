/* 洗车模拟器 · M1 数值配置（与 docs/wash-design.md v1.1 第 1 章一致） */
window.WASH = window.WASH || {};

WASH.CFG = {
  // ===== M10 横版（1334×750）：左景 + 右侧可收起面板 =====
  W: 1334, H: 750,
  HUD_H: 92,            // 顶栏高度
  SCENE_CY: 421,        // 场景区垂直中心（= 相机锚点 Y）
  CY_FULL: 600,         // 全景：面板展开时车底中心在屏幕上的 y
  CY_FULL_C: 650,       // 全景：面板收起（放大）时车底中心略下移，给底部留呼吸感
  CY_CLOSE_E: 570,      // 特写：面板展开时车底中心 y
  CY_CLOSE_C: 592,      // 特写：面板收起时车底中心 y
  Z_FULL_E: 1.00,       // 全景 z：面板展开（对齐 3D 背景底图的 16:9 设计画幅）
  Z_FULL_C: 1.14,       // 全景 z：面板收起（绕车放大 1.14×，招牌仍完整留在顶栏下方）
  Z_CLOSE_E: 1.32,      // 特写 z：面板展开 / 收起（收起默认放大一档）
  Z_CLOSE_C: 1.85,
  Z_MIN: 1.0,           // 手动缩放倍率（相对当前默认）
  Z_MAX: 1.35,
  Z_FIT_MIN: 0.58,      // 大车自动拉远的最小 z（再小底图就装不下：高顶板 1300 高 / z≥0.58 正好覆盖全屏）
  PANEL_W: 414,         // 右侧面板展开宽度
  PANEL_COLLAPSED_W: 46,// 收起后只剩一条竖条
  FLOOR_Y: 838,         // 世界坐标：地面线
  CAR_X: 375,           // 世界坐标：车位中心

  chapter: { no: 1, title: '开张大吉', target: 560 },

  // 章节表（M2）：每章有累计营业额目标、本章出场车型池、本章解锁的升级
  // M13r5 数值重排：按「累计营业额 = 前面的章节 + 本章」算，整局约 84 辆车、25~30 分钟
  chapters: [
    {
      no: 1, title: '开张大吉', target: 560, tagline: '巷口老店，靠街坊捧场开张',
      vehicles: ['tricycle', 'scooter', 'sedanA', 'sedanB', 'sedanC'],
      upgrades: ['gun', 'sponge', 'towel', 'sign']
    },
    {
      no: 2, title: '街坊口碑', abs: 9300, target: 8740, tagline: '名气传开了，面包车、SUV、跑车都来了',
      vehicles: ['van', 'suv', 'sport'],
      upgrades: ['pot', 'wax', 'auto', 'renov']
    },
    {
      no: 3, title: '车队上门', abs: 100000, target: 90700, tagline: '公交公司和工地队长找上门，大车车队来了',
      vehicles: ['bus', 'truck', 'mixer'],
      upgrades: ['brush', 'conv', 'member', 'force']
    },
    {
      no: 4, title: '贵客临门', abs: 720000, target: 620000, tagline: '消防队来做公益清洗，房车贵客也找上门',
      vehicles: ['rv', 'firetruck'],
      upgrades: ['chain']
    },
    {
      no: 5, title: '上天下海', abs: 3900000, target: 3180000, tagline: '私人飞机和豪华游艇开进洗车房，隧道洗车机上线',
      vehicles: ['plane', 'yacht'],
      upgrades: ['tunnel']
    },
    {
      no: 6, title: '巨无霸', abs: 9800000, target: 5900000, tagline: '天降订单：洗一台移动城堡', boss: true,
      vehicles: ['rocket'],
      upgrades: []
    }
  ],

  // 第 6 章终局 BOSS「巨无霸」（蒸汽朋克移动城堡）：达标后出现订单，3 阶段 × 40 块（每阶段 4 段特写 × 10 块），只能手动擦
  bigBoss: { id: 'boss', phases: 3, perPhase: 40, goldChance: 0.10 },

  // 全部车型（B 基础小费，m 泥块数；chapter 为首次登场章节）
  vehicles: [
    { id: 'tricycle', name: '三轮车',       B: 12, m: 4, ch: 1 },
    { id: 'scooter',  name: '电瓶车',       B: 24, m: 5, ch: 1 },
    { id: 'sedanA',   name: '珊瑚红小轿车', B: 48, m: 6, ch: 1 },
    { id: 'sedanB',   name: '薄荷绿小方盒', B: 48, m: 6, ch: 1 },
    { id: 'sedanC',   name: '姜黄小跑车',   B: 48, m: 6, ch: 1 },
    { id: 'van',      name: '奶油面包车',   B: 80, m: 7, ch: 2 },
    { id: 'suv',      name: '森林越野SUV',  B: 160, m: 8, ch: 2 },
    { id: 'sport',    name: '烈焰跑车',     B: 320,  m: 8,  ch: 2 },
    { id: 'bus',      name: '城市公交车',   B: 400,  m: 10, ch: 3 },
    { id: 'truck',    name: '大卡车',       B: 800,  m: 10, ch: 3 },
    { id: 'mixer',    name: '混凝土搅拌车', B: 1600, m: 12, ch: 3 },
    { id: 'rv',       name: '房车',         B: 2000, m: 12, ch: 4 },
    { id: 'firetruck',name: '消防车',       B: 4000, m: 12, ch: 4 },
    { id: 'plane',    name: '私人飞机',     B: 6000, m: 12, ch: 5 },
    { id: 'yacht',    name: '豪华游艇',     B: 10000, m: 13, ch: 5 },
    { id: 'rocket',   name: '火箭',         B: 14000, m: 16, ch: 6 },
    { id: 'boss',     name: '巨无霸',       B: 240000, m: 120, ch: 6, xp: 30 }
  ],

  // 全部升级：成本 = base × 2^等级（第 3 章新增 3 项；传送带满级 23 级）
  upgrades: [
    { id: 'gun',    name: '水压增压', glyph: '压', color: '#2f9bff', base: 20,  effect: '手动擦除速度 +20%/级' },
    { id: 'sponge', name: '细活手艺', glyph: '艺', color: '#ffb020', base: 30,  effect: '单块收益 +15%/级' },
    { id: 'towel',  name: '吸水毛巾', glyph: '巾', color: '#2fbf71', base: 60,  effect: '结算收益 +15%/级' },
    { id: 'sign',   name: '招牌', glyph: '牌', color: '#b06bff', base: 100, effect: '全局小费 +8%/级' },
    { id: 'pot',    name: '泡沫喷壶', glyph: '泡', color: '#39a8d8', base: 400, effect: '自动软化 +0.4 块/秒' },
    { id: 'wax',    name: '车蜡', glyph: '蜡', color: '#e8a020', base: 800, effect: '完美奖励 +20%/级' },
    { id: 'auto',   name: '学徒',     glyph: '徒', color: '#6fae3d', base: 500, effect: '自动擦除 +0.5 块/秒' },
    { id: 'renov',  name: '装修',     glyph: '装', color: '#d9564a', base: 2500, effect: '全局小费 +12%/级' },
    { id: 'brush',  name: '自动滚刷', glyph: '刷', color: '#7a5cff', base: 9000, effect: '自动擦除 +2.5 块/秒' },
    { id: 'conv',   name: '传送带',   glyph: '带', color: '#2c8c7a', base: 14000, max: 23, effect: '来车间隔 −0.08 秒/级' },
    { id: 'member', name: '会员卡',   glyph: '卡', color: '#c9483f', base: 20000, effect: '全局小费 +15%/级' },
    { id: 'force',  name: '清洗力度', glyph: '力', color: '#d9480f', base: 6000, effect: '擦除力度 +15%/级 · 弱项补强' },
    { id: 'chain',  name: '连锁招牌', glyph: '链', color: '#8a5a2b', base: 60000, effect: '全局小费 +20%/级' },
    { id: 'tunnel', name: '隧道洗车机', glyph: '隧', color: '#4a6fa5', base: 220000, effect: '自动擦除 +6 块/秒/级' }
  ],

  // ===== M7：手持工具（可随时切换；小水枪为初始工具，其余金币解锁） =====
  // R：特写时屏幕上的刷子半径（像素，恒定）；power：基础擦除倍率；eff：对 4 种污渍的契合倍率
  tools: [
    { id: 'rag',      name: '抹布',     glyph: '布', color: '#8a6fd8', R: 28, power: 1.25, price: 1200,  eff: { dry: 0.8, wet: 0.9, sticky: 2.0, dust: 0.7 }, tip: '鸟粪/树胶克星' },
    { id: 'sponge',   name: '海绵',     glyph: '绵', color: '#ffb020', R: 34, power: 0.85, price: 150,   eff: { dry: 1.1, wet: 0.9, sticky: 1.8, dust: 0.7 }, tip: '起泡去粘，鸟粪树胶好用' },
    { id: 'smallGun', name: '小水枪',   glyph: '枪', color: '#2f9bff', R: 36, power: 1.00, price: 0,     eff: { dry: 1.0, wet: 0.9, sticky: 0.6, dust: 0.9 }, tip: '免费初始，打湿一切' },
    { id: 'bigGun',   name: '大水枪',   glyph: '大', color: '#39a8d8', R: 58, power: 0.62, price: 800,  eff: { dry: 1.6, wet: 0.8, sticky: 0.7, dust: 1.8 }, tip: '范围大，干泥灰尘一冲就掉' },
    { id: 'hpGun',    name: '高压水枪', glyph: '压', color: '#d9564a', R: 40, power: 1.45, price: 7000, eff: { dry: 1.3, wet: 1.7, sticky: 0.8, dust: 1.2 }, tip: '专冲湿泥油污，速度最快' }
  ],
  // 四段部位对应的污渍类型（与预渲染贴图 front/side/top/back 一一对应）
  stageDirt: ['dry', 'wet', 'sticky', 'dust'],
  dirtNames: { dry: '干泥', wet: '湿泥油污', sticky: '鸟粪树胶', dust: '灰尘膜' },

  // 老板等级：洗一辆车得「车型编号」点经验（三轮车 1 … 消防车 13），升到下一级需要 30 × 1.18^(L−1) 经验，每级 +1 技能点
  boss: { xpBase: 30, xpPow: 1.18 },
  // 技能树：三系 12 技能；tier = 每级消耗技能点（T1=1 / T2=2 / T3=3）
  skills: [
    { id: 'dexterity',  name: '巧手',       glyph: '巧', color: '#2f9bff', cat: '手艺', tier: 1, max: 5, effect: '手动擦除 +10%/级' },
    { id: 'precision',  name: '稳准狠',     glyph: '准', color: '#e8a020', cat: '手艺', tier: 1, max: 5, effect: '完美奖励 +15%/级' },
    { id: 'splash',     name: '擦除溅射',   glyph: '溅', color: '#39a8d8', cat: '手艺', tier: 2, max: 5, effect: '5%/级 概率连擦相邻 1 块' },
    { id: 'master',     name: '洗车大师',   glyph: '师', color: '#c9483f', cat: '手艺', tier: 3, max: 3, effect: '手动擦除 +20%/级' },
    { id: 'apprentice', name: '熟练学徒',   glyph: '徒', color: '#6fae3d', cat: '机械', tier: 1, max: 5, effect: '自动擦除 +10%/级' },
    { id: 'brushcare',  name: '滚刷保养',   glyph: '刷', color: '#7a5cff', cat: '机械', tier: 2, max: 5, effect: '自动擦除 +15%/级' },
    { id: 'convspeed',  name: '传送带提速', glyph: '带', color: '#2c8c7a', cat: '机械', tier: 2, max: 5, effect: '进出场时间 −10%/级' },
    { id: 'unmanned',   name: '无人洗车房', glyph: '无', color: '#4a6fa5', cat: '机械', tier: 3, max: 3, effect: '自动擦除 +25%/级' },
    { id: 'eloquence',  name: '好口才',     glyph: '口', color: '#d9564a', cat: '经营', tier: 1, max: 5, effect: '全局小费 +6%/级' },
    { id: 'regulars',   name: '熟客',       glyph: '熟', color: '#b06bff', cat: '经营', tier: 1, max: 5, effect: '车辆经验 +15%/级' },
    { id: 'thrift',     name: '精打细算',   glyph: '算', color: '#8a5a2b', cat: '经营', tier: 2, max: 5, effect: '升级成本 −4%/级' },
    { id: 'goldsign',   name: '金字招牌',   glyph: '金', color: '#f2a93b', cat: '经营', tier: 3, max: 3, effect: '全局小费 +10%/级' }
  ],
  // 车型熟练度（跨周目保留）：同一车型累计清洗数达标后，该车型小费加成
  mastery: [{ n: 10, m: 1.10 }, { n: 50, m: 1.25 }, { n: 100, m: 1.50 }],
  // 连锁加盟（转生）：第 4 章开放（chapter 下标 ≥ 3）；每次 +1 品牌星，全局小费永久 ×2^星
  rebirth: { unlockChapter: 3, starMult: 2 },

  // 手感参数
  BRUSH_R: 44,        // 水枪刷子"屏幕半径"（特写时屏幕大小恒定，换算到世界半径 = BRUSH_R / zoom）
  ERASE_RATE: 16,     // 擦除强度（每秒等效"完全擦除"次数，配合按压时间控制单块耗时）
  CAR_GAP: 0.55,      // 车辆间隔（秒）
  NEXT_GAP_T: 1.00,   // 点「下一辆」后：上一辆开出场景门 → 空场景等待 1 秒 → 下一辆从门开进来
  ENTER_T: 1.25,      // 进场时间（从场景门开到车位）
  LEAVE_T: 1.15,      // 离场时间（从车位开进场景门）
  SETTLE_HOLD: 1.05,  // 结算停留展示时间
  CAM_INTRO_T: 0.60,  // 镜头推近第一个部位
  CAM_NEXT_T: 0.62,   // 部位之间镜头过渡
  CAM_BACK_T: 0.50,   // 洗完拉回全景
  VIEW_FADE_T: 0.22,  // 机位贴图交叉淡入时长（秒）
  STAGE_DONE_HOLD: 0.45, // 部位洗净后的停顿

  // 泥渍统计：用 1/STAT_K 缩略图采样脏像素，进度 = 1 − 剩余脏像素 / 初始脏像素（贴图为 825×625，K=7 → 118×90 采样）
  STAT_K: 7,          // 缩略采样比例
  STAT_EVERY: 0.07,   // 每隔多少秒重新统计一次

  // 卷帘门场景切换动画时长（秒）
  SHUT_CLOSE: 0.70,
  SHUT_HOLD: 0.85,
  SHUT_OPEN: 0.75,

  // 多家洗车房（同一套布局，不同配色 / 招牌 / 海报；切换时用卷帘门动画过渡）
  // 每家一个专属加成：tip 老客小费（全局收益倍率）、wax 完美奖励、heavyW 面包车/SUV 出现权重
  stores: [
    {
      name: '老王洗车房', tag: '巷口老店',
      tip: 0.10, effect: '老客小费 +10%',
      signBg: '#d94a2b', signFg: '#fff3d6',
      wallTop: '#fbe9c8', wallBot: '#f1d1a0', stripe: '#f7ddb3',
      wainscot: '#c98a4b', wainscotTop: '#e0a868',
      floorA: '#cf8050', floorB: '#bd6e41', grid: '#7a4322',
      puddle: 'rgba(214,240,250,0.78)',
      poster: { bg: '#fff3d6', title: '洗车', price: '¥5', sub: '开业大吉' },
      shelf: ['#d94a2b', '#2a9d8f', '#f2a93b', '#3d7fb8']
    },
    {
      name: '阿珠洗车铺', tag: '街角新店',
      wax: 0.15, effect: '完美奖励 +15%',
      signBg: '#2a9d8f', signFg: '#f4fff9',
      wallTop: '#e3f5ea', wallBot: '#c8ead9', stripe: '#d5efe2',
      wainscot: '#3d9c8c', wainscotTop: '#5cbcab',
      floorA: '#94c9b8', floorB: '#82bfad', grid: '#2f6659',
      puddle: 'rgba(232,250,255,0.82)',
      poster: { bg: '#fff0f4', title: '打蜡', price: '¥8', sub: '亮到反光' },
      shelf: ['#e2578a', '#ffd25a', '#3d7fb8', '#d94a2b']
    },
    {
      name: '海风洗车行', tag: '码头分店',
      heavyW: 2.5, effect: '面包车/SUV/卡车更常来',
      signBg: '#2f6fa8', signFg: '#f2fbff',
      wallTop: '#d8eefb', wallBot: '#b9ddf1', stripe: '#c8e5f6',
      wainscot: '#3d7fb8', wainscotTop: '#5c9bd1',
      floorA: '#86b8d9', floorB: '#74a9cd', grid: '#2e5a7a',
      puddle: 'rgba(238,251,255,0.85)',
      poster: { bg: '#fff7d6', title: '精洗', price: '¥12', sub: '海风套餐' },
      shelf: ['#f2a93b', '#d94a2b', '#2a9d8f', '#3d7fb8']
    },
    {
      name: '云湾洗车港', tag: '海空旗舰店',
      tip: 0.25, effect: '全场小费 +25%',
      signBg: '#5848b6', signFg: '#fff8ea',
      wallTop: '#e9e8fc', wallBot: '#cfd1f5', stripe: '#dbdcfa',
      wainscot: '#5d6db8', wainscotTop: '#7d8bd1',
      floorA: '#b8c4ea', floorB: '#a7b5e0', grid: '#44548f',
      puddle: 'rgba(236,247,255,0.86)',
      poster: { bg: '#fff4d9', title: '海空精洗', price: '¥20', sub: '旗舰专享' },
      shelf: ['#5848b6', '#f2a04a', '#2a9d8f', '#d9564a']
    }
  ],
};