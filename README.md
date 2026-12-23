# 洗车模拟器 · Wash Simulator

手绘卡通风格的洗车增量小游戏网页原型（M1 第 1 章「开张大吉」），手机浏览器可直接玩。

## 在线试玩

GitHub Pages 开启后访问：`https://linwanwanwa.github.io/wash-simulator/`

> 如果还没开启：仓库 **Settings → Pages → Build and deployment → Source 选 `main` 分支 `/ (root)` → Save**，等一两分钟即可。
> 也可以用手机浏览器直接打开仓库里的 `index.html`（或下载仓库压缩包解压后本地打开）。

## 玩法

- 车进场后按 **前盖板 → 侧面 / 车顶 → 车尾** 四段依次清洗：按住屏幕拖动水枪擦掉泥渍。
- 每段洗净后镜头自动切到下一段的专属机位（贴图 0.22 秒交叉淡入）。
- 整车洗净度 ≥ 90% 可点「收工结算」，100% 完美结算。
- 赚到的金币在下方升级设备：高压水枪 / 海绵 / 吸水毛巾 / 招牌（每级价格 ×2）。
- 累计营业额达到 1000 通关第 1 章；右上角「换店」可切换 3 家洗车房。
- 5 款车型：三轮车、电瓶车、珊瑚红小轿车、薄荷绿小方盒、姜黄小跑车。

## 技术说明

- 纯静态：原生 JS + Canvas 2D + WebAudio 合成音，无框架、无网络请求、无外部依赖。
- 只用 Pointer Events（触摸 / 鼠标通用），支持 `viewport-fit=cover` 与刘海屏安全区。
- 车辆贴图为三渲二预渲染图。为了保持仓库轻量，贴图压缩为 360px / 32 色，以 data URI 内嵌在 `assets/embed/*.js`（每车一个文件，含主视图 + 四段机位共 5 张）；完整分辨率 PNG 版本保留在本地工程。
- 页面对贴图分辨率不敏感：`cars.js` 里每张贴图的锚点、`px` 会按实际尺寸自动换算。

## 目录

```
index.html          入口页（手机竖屏 750×1334 等比缩放）
src/
  config.js         数值配置（车型 / 升级 / 手感 / 章节目标）
  theme.js          配色与手绘风绘制工具
  sfx.js            WebAudio 合成音效
  cars.js           5 款车型贴图（q34 + front/side/top/back）与泥渍区域定义
  main.js           状态机 / 镜头 / 擦除与进度统计 / 结算 / UI
assets/embed/       5 个贴图包（sedanA/B/C、scooter、tricycle）
```

## 已知限制（M1 原型）

- 单章演示，无存档（刷新重开）。
- 数值与后续章节（自动化、技能树、连锁加盟等）仍在设计中，见本地工程 `docs/wash-design.md`。
