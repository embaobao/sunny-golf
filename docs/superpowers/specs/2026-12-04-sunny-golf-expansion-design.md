# 晴空高尔夫 3D · 扩展开发提案

日期：2026-12-04　状态：已确认，进入实施阶段（M1 优先）

## 0. 结论

你的 6 项需求实际跨越 5 个独立子系统：游戏客户端工程化、玩法与内容、榜单后端、摄像头手势、开源与部署。建议拆成 7 个里程碑依次推进，每个里程碑都能独立交付和验证。

执行优先级（2026-12-04 确认）：先把单机版做成可独立发布部署的单文件 HTML（M1 到 M4），产物零网络依赖，断网也能完整通关；联网服务做成可插拔模块（M5），没有后端时功能完整、体验一致，并支持快速分享；摄像头手势排在最后，只作为趣味彩蛋（M6）。

开发前的前置条件：Bun 已安装、GitHub 已登录、已确认允许引入端侧手势模型；剩下 Cloudflare / Neon / 域名账号需要在 M5 部署前确认。详见第 6 节。

## 1. 现状基线

| 项 | 现状 |
| --- | --- |
| 代码 | `golf.html`，4023 行 / 160 KB，单文件 |
| 引擎 | Three.js 0.160.0，运行时从 CDN 动态加载（npmmirror → jsdelivr → unpkg → cdnjs 回退） |
| 模块 | Config / Utils / GameState / CourseBuilder / SceneManager / BallPhysics / Effects / AimGuide / CameraController / InputController / UIManager / AudioManager / Game |
| 物理 | 固定步长 1/120 s；瞄准预览与真实击球共用同一积分器 |
| 内容 | 3 洞（par 3 / 4 / 5），每洞最多 10 杆，落水或出界罚 1 杆 |
| 已验证 | 三洞通关、总结算、重新开始、罚杆、10 杆上限、暂停、视角切换、音效开关、键盘、五种视口布局、控制台 0 报错 |
| 未验证 | 页面隐藏自动暂停、真实触屏硬件、真机（iOS Safari / Android Chrome） |
| 线上 | https://gnshkmhstgg8i.space.mcode.cn （`golf-deploy/index.html`，与源文件逐字节一致） |

本机环境：git 2.53、gh 2.69（账号 `embaobao`，令牌已失效）、Python 3.12；没有 Bun、Node、npm、wrangler。git 全局身份（user.name / user.email）未配置。

## 2. 需求拆解与里程碑

| 里程碑 | 内容 | 主要交付物 | 前置依赖 |
| --- | --- | --- | --- |
| M1 | 工程化与开源仓库 | 模块化源码、单文件构建、关卡 JSON 与校验器、README / LICENSE / CI | 构建方式、GitHub 登录 |
| M2 | 手感与动态反馈 | 振动、拉弓动画、命中停顿、镜头震动、拖尾与粒子 | M1 |
| M3 | 玩法机制 | 风向、小动物、能量槽与道具、星级 / 金币 / 成就 | M1 |
| M4 | 内容扩充与通关 | 18 洞 3 球场、巡回赛解锁、通关结算 | M1、M3 |
| M5 | 榜单与全栈后端 | Bun + Hono + Workers + Neon + Drizzle、榜单 API、前端榜单、每日挑战、回放校验 | M1、你的账号 |
| M6 | 摄像头手势 | 调研报告 + 可选原型 | 允许第三方模型 |
| M7 | 多人扩展 | 幽灵回放、好友房间、实时对战 | M5 |

建议顺序 M1 → M2 → M3 → M4 → M5，M6 作为调研加可选原型，M7 视情况推进。M2 到 M4 可以并行设计，但都依赖 M1 的模块化结构。

## 3. 架构方案

### 3.1 源码组织（三种方案）

**方案 A（推荐）：Bun 打包**

```
sunny-golf/
  package.json            # bun 脚本：dev / build / check / deploy / db:push
  wrangler.toml
  drizzle.config.ts
  src/                    # 前端源码（ES Modules）
    main.js
    config.js  utils.js  state.js
    course/               # 地形函数、树木、关卡 JSON
    physics/              # 纯数学，无 DOM / Three 依赖，前后端共用
    scene/ effects/ aim/ camera/ input/ ui/ audio/ game/
    styles.css  index.html
  server/                 # Hono 后端
    index.ts  routes/  db/  middleware/
  public/                 # 构建产物（Workers 静态资源）
    index.html            # 单文件发布产物，双击可玩
  tools/                  # 关卡校验、构建脚本
  docs/  .github/workflows/
```

- `bun build` 把 `three@0.160.0` 一起打进产物，游戏离线可玩，不再依赖 CDN。
- 保留「单文件发布」这一原始要求：构建脚本把 CSS 与 JS 内联进 `public/index.html`。
- 代价：需要你批准安装 Bun。

**方案 B：零依赖拼接**

- 保持现有 IIFE 写法，把 4000 行拆成 `src/*.js`，用 Python 3.12 脚本按顺序拼接内联成单文件。
- 优点：不装任何软件。缺点：没有打包与类型检查，Three.js 仍走 CDN，关卡校验器需要浏览器环境才能跑。

**方案 C：维持单文件**

- 不拆分，只在 `golf.html` 上增量修改。改动最快，但 4000 行会继续膨胀到 8000 行以上，难以维护，也谈不上开源水准。

### 3.2 关卡数据格式

把 `Config.HOLES` 迁到 `src/course/levels/*.json`，由加载器读取并做默认值填充：

```json
{
  "id": "morning-bay",
  "name": "晨露湾",
  "theme": "meadow",
  "holes": [{
    "name": "晨露湾 1", "par": 3,
    "tee": [0, 0],
    "green": { "x": 0, "z": -50, "r": 9.5, "slopeX": 0.018, "slopeZ": -0.014 },
    "hole": [1.6, -53],
    "path": [[0, 3], [0, -50]],
    "fairwayWidth": 13, "roughWidth": 21,
    "bunkers": [{ "x": 10.5, "z": -41, "r": 4.4 }],
    "waters": [{ "x": -12.5, "z": -27, "r": 8.5 }],
    "trees": [{ "x": 5, "z": -20, "s": 1, "type": "pine" }],
    "wind": { "min": 0, "max": 3 },
    "features": [{ "type": "windmill", "x": 0, "z": -30 }]
  }]
}
```

新增场景元素（`features`）：风车（旋转叶片挡球）、移动平台、跳板、加速带、传送管道、桥、岛果岭。

**关卡校验器**：用物理核心自动搜索每洞的可行通关方案（与本次测试用的规划脚本同理），保证每洞可完成，并输出估算标准杆与难度。校验器在 CI 中运行，社区提交的关卡必须通过校验。

### 3.3 物理核心前后端共用

把 `BallPhysics` 的积分器与 `CourseBuilder` 的高度 / 地面 / 坡度函数抽成纯 JS 模块，不依赖 DOM、Three.js 或 `window`，前后端共用同一份代码。服务端用它在提交成绩时重放验证。

要求：

- 树木位置必须由洞种子确定性生成（重放校验依赖它），需要核对现有随机数实现。
- 物理参数带版本号 `physicsVersion`；回放数据记录版本，版本不一致的成绩不参与同榜比较。
- 模拟过程不得使用 `Math.random`。

### 3.4 后端 API（Hono）

| 方法与路径 | 用途 |
| --- | --- |
| `GET /api/health` | 健康检查，返回版本 |
| `POST /api/players` | 创建或更新昵称，返回 playerId 与 HMAC 签名令牌（无状态） |
| `POST /api/scores` | 提交成绩与回放数据，服务端重放校验后入库 |
| `GET /api/leaderboard` | 榜单：`course`、`mode=total\|daily\|hole`、`limit` |
| `GET /api/daily` | 今日挑战的种子与关卡 |
| `GET /api/replay/:id` | 幽灵回放数据 |
| `POST /api/rooms` 等 | 好友房间（后续） |

统一 JSON 错误体、安全响应头（CSP、X-Content-Type-Options、Referrer-Policy）、基于 IP 的简单限流。

### 3.5 数据库（Drizzle + Neon）

```ts
players:     id uuid pk, nickname, createdAt
scores:      id, playerId, courseId, mode, strokes, diff, stars,
             physicsVersion, replayJson jsonb, verified bool, createdAt
dailyScores: id, date, playerId, strokes, replayJson, createdAt   // unique(date, playerId)
rooms / roomPlayers                                              // 后续
```

索引：`(courseId, mode, strokes)`、`(date, strokes)`。

### 3.6 防作弊与 Workers CPU 限制

- 物理是确定性的：固定步长、纯数学运算，同一输入必得同一结果，所以服务端可以重放。
- 成本估算：单杆最多约 10 秒模拟，即 1200 步；预计 1–3 ms 物理 CPU，18 洞约 60 杆合计 60–180 ms，超过 Cloudflare 免费版每请求 10 ms CPU 的上限。
- 对策：客户端按杆或按洞分片提交，服务端每次只重放一小段；或用 Cloudflare Queues 异步重放（免费版有额度限制，需核对当前政策）；或只做抽样校验并在榜单标注「已验证」。建议先做分片。

### 3.7 摄像头手势（调研已完成，体积为 2026-12-04 实测）

- 方案：MediaPipe Tasks Vision 的 `HandLandmarker`（Google 官方 Web 方案，Apache-2.0），WASM 加 WebGL delegate 端侧推理。备选 TensorFlow.js `hand-pose-detection`。
- 用法（与官方 Setup guide 一致，资源地址改为自托管）：

  ```js
  import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
  const vision = await FilesetResolver.forVisionTasks("/gesture/wasm");
  const handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: "/gesture/hand_landmarker.task", delegate: "GPU" },
    runningMode: "VIDEO"
  });
  ```

- 体积（本机 curl 实测）：

  | 文件 | 原始大小 | 实际传输 |
  | --- | --- | --- |
  | `hand_landmarker.task`（float16 v1） | 7,819,105 B ≈ 7.46 MiB | 7.46 MiB（服务端不压缩） |
  | `vision_wasm_internal.wasm` 0.10.14（2024-05） | 8.99 MiB | 2.75 MiB |
  | `vision_wasm_internal.wasm` 0.10.35（2026-04，0.10.x 最新） | 10.64 MiB | 3.15 MiB |
  | `vision_wasm_internal.wasm` 1.3.0（2026-12-03，最新） | 14.25 MiB | 4.08 MiB |
  | `vision_bundle.mjs`（JS 胶水） | 约 137 KiB | 小于 0.15 MiB |

  结论：用户第一次开启手势模式要额外下载约 10.8 MiB（0.10.35）到 11.7 MiB（1.3.0），之后走浏览器缓存。所以必须「默认关闭、显式开启、按需加载」，手势资源绝不进单文件发布产物。
- 版本：npm 上 `@mediapipe/tasks-vision` 最新是 1.3.0，发布于 2026-12-03，WASM 比 0.10.14 大 58%。官方示例用 `@latest`，我们必须锁版本。已定：锁定 0.10.35 起步（0.10.x 最新、体积适中），M6 实测后再决定是否升 1.3.0。
- 托管：模型在 `storage.googleapis.com`、WASM 在 `cdn.jsdelivr.net`，国内访问不稳定。M5 之后把 WASM 与模型放进 Workers 静态资源同域托管（锁版本加 `immutable` 缓存头），同时解决可达性和版本漂移。
- 性能：官方基准在 Pixel 6 上 HandLandmarker（Full, FP16）CPU 约 17 ms/帧。检测帧率与渲染解耦（建议检测 15 fps）；GPU delegate 不可用时回退 CPU；低端机发热时提示回到触控。
- 交互映射：拇指与食指捏合表示握住球杆；捏合后向后拉的距离决定力度；手的左右偏移决定方向；松开即击球。需要基准校准、低通滤波、丢帧保护，以及松手后的短确认以免误触。
- 隐私：视频帧只在浏览器内处理，不上传、不存储；只申请摄像头权限，不申请麦克风。
- 兼容性：需要支持 WebAssembly 的现代浏览器（Chrome、Edge、Safari、Firefox）；摄像头要求安全上下文（HTTPS，已满足）；iOS Safari 实机未验证，是 M6 最大未知项。
- 引入方式（已确认）：`@mediapipe/tasks-vision` 作为 npm 依赖锁定精确版本，JS 胶水由 Bun 打进独立的懒加载分包；WASM 在构建时从 `node_modules` 复制进产物，模型文件随仓库固化在 `vendor/gesture/hand_landmarker.task` 并记录校验和。运行时不访问 jsDelivr 或 Google Storage。
- 离线可用：首次开启后用 Cache API 缓存 WASM 与模型，之后断网也能用手势；资源缺失或加载失败时只给提示并回到触控，单机模式和主流程不受影响。
- 定位（已确认）：手势是趣味玩法和彩蛋，默认关闭；不改动球场、物理、计分和主流程，关闭时不申请摄像头、不占内存和帧率。
- 与原始约束冲突：最初的要求是「不依赖外部模型文件」。已确认允许引入：手势作为可选模式，不影响单文件发布产物和主要游戏场景。

### 3.8 部署与域名

- 前后端同域：`public/` 作为 Workers 静态资源，`/api/*` 挂 Hono，避免 CORS。
- `wrangler.toml`：`compatibility_flags = ["nodejs_compat"]`、`[assets] directory = "./public"`、`routes = [{ pattern = "golf.你的域名", custom_domain = true }]`。
- `DATABASE_URL` 用 `bunx wrangler secret put DATABASE_URL` 注入；`src/db/index.ts` 在每次请求内用 `c.env.DATABASE_URL` 创建 Neon 客户端，不在全局读 `process.env`。
- 阿里云域名：把 NS 指向 Cloudflare；保留原有 MX / SPF / DKIM 记录以免邮件中断；灰云表示仅 DNS、橙云表示走 CDN；国内访问速度可能受线路影响。
- 现有 MCode 托管的公开链接继续作为预览地址。
- 交付策略（已确认）：里程碑验收通过、且需求涉及可玩内容时，直接部署为成品，不停留在本地代码。单文件产物就是部署产物；每次发布前说明目标地址与覆盖范围。M5 之后的自建后端部署需要 Cloudflare / Neon / 域名账号。

### 3.9 可插拔联网层与快速分享

- 原则：游戏核心不依赖任何网络服务。单文件产物在断网、`file://`、任意静态托管下都能完整通关；联网功能只是可插拔的增强。
- 结构：`src/online/` 只定义一个接口（`isAvailable`、`submitScore`、`fetchLeaderboard`、`fetchDaily`、`fetchGhost`）。默认实现是 `OfflineAdapter`，只读写 localStorage 的个人最佳，不发任何请求；接入后端时换成 `HttpAdapter`，指向同域 `/api/*`。UI 按 `isAvailable()` 决定是否显示榜单、每日挑战、幽灵回放入口。
- 装配：入口处 `createOnline(config)`，配置来自构建时的环境变量或 URL 参数；没有配置就得到离线实现，不产生任何网络请求，也不影响启动速度。
- 快速分享（不依赖后端）：
  - 挑战链接：把球场、种子（风、旗位）、目标杆数写进 URL 参数，静态托管下也能复现同一局。
  - 成绩卡：结算时用 canvas 画一张成绩图，优先调系统分享（Web Share API），不支持时改为下载图片或复制链接。
  - 单文件本身可以直接发送，也可以放到任意静态托管。
- 接入后端后追加：榜单链接、每日挑战链接、幽灵回放分享。

## 4. 各里程碑详细设计

### M1 工程化与开源仓库

交付物：

- 模块化源码与构建脚本，产物仍是单文件 HTML。
- 关卡 JSON 与校验器。
- 开源就绪清单：README（中文，含英文摘要）、LICENSE、CONTRIBUTING、行为准则、Issue / PR 模板、Changelog、语义化版本。
- GitHub Actions：构建、关卡校验、无头浏览器冒烟测试、Release 附件（单文件 HTML）。
- 文档：架构说明、关卡制作指南、路线图。

验收：构建产物可直接打开运行；校验器对全部关卡通过；冒烟测试 0 报错；仓库推送成功。

风险：拆分 4000 行单文件容易引入回归，用现有自动化脚本（合成触摸 + 真实点击 + 键盘）做全量回归。

### M2 手感与动态反馈

- 振动：击球短促、落地轻微、进洞节奏、落水与出界长振。`navigator.vibrate` 在 iOS Safari 不支持，自动降级为视觉与音效；设置里可关。
- 拉弓：屏幕弹弓指示器（锚点、拉伸线、刻度环）、球杆后拉动画、镜头随力度后拉并改变视场角。
- 击球瞬间：挥杆动画、冲击环、命中停顿约 60 ms、镜头震动。
- 动态：飞行拖尾与速度线、落地粒子按地面类型变化（草屑、沙尘、水花）、进洞慢动作与彩带、风粒子。

验收：Android 真机振动生效；iOS 降级正常；帧率保持 60 fps；截图与录屏对比。

### M3 玩法机制

- 风：每洞风向与风力（固定或按种子随机）；飞行阶段受风影响；HUD 风标；旗帜与风粒子方向；预览线是否含风可配置。
- 小动物：鸭子游动、兔子与松鼠跑过球道、小鸟停在树上、蝴蝶装饰。动物不挡球，但被球惊扰时有反应、音效和金币奖励。
- 能量槽：完美击球、小鸟球、停球进洞区可积攒能量；满槽后下一杆可发动「超级击球」（力度上限提升、无视风、完整预览）。
- 道具：重打、磁力进洞、瞄准镜；用金币兑换。
- 奖励：每洞 1–3 星、金币、连击、20 个以上成就徽章、每日挑战、球皮外观解锁。

验收：每项机制有自动化测试；风对落点的影响可量化；平衡性通过 18 洞统计。

### M4 内容扩充与通关

- 3 个球场 × 6 洞 = 18 洞：晨露湾（草地）、松风拐角（森林）、镜湖长廊（湖泊），新增沙漠峡谷、樱花庭院、雪峰（冰面低摩擦）。
- 通关机制：巡回赛按星级解锁下一球场；全部完成颁发奖杯与段位；支持选洞练习与每日挑战。
- 时长估算：18 洞 × 约 100 秒 ≈ 30 分钟（平均 4.5 杆 × 20 秒，加界面时间）。这是估算值，需要用实际对局核对。

验收：校验器确认每洞可通关；标准杆合理；实测总时长 25–35 分钟。

### M5 可插拔联网层与全栈后端

交付物：可插拔联网层（`OfflineAdapter` 与 `HttpAdapter`）、Hono 加 Neon 脚手架、榜单 API、前端榜单面板、每日挑战、回放校验、分享能力、部署文档。

验收：没有后端时单机版功能完整、零网络请求、体验与接入后一致（除联网入口外）；本地 `bun run dev` 与 `wrangler dev` 跑通；部署后健康检查与榜单读写正常；伪造成绩被拒绝；分享链接在静态托管下可复现同一局。

### M6 摄像头手势

交付物：调研报告（已完成，见 3.7）；手势彩蛋模式（可选开启，npm 依赖加本地固化资源，离线可用）。

实现要点：
- 资源本地化：`@mediapipe/tasks-vision` 锁定精确版本写进 `package.json`；WASM 构建时从 `node_modules` 复制，模型固化在 `vendor/gesture/` 并带校验和；产物同域托管，运行时零外部请求。
- 按需加载：手势资源不进单文件产物，也不进主包。开启时才动态 `import()` 拉 JS 胶水，再拉 WASM 与模型（首次约 10.8 MiB），用 Cache API 缓存；断网后仍可用。
- 不影响主游戏：手势是独立的输入模块，球场、物理、计分、UI 主流程都不改；关闭时不申请摄像头、不占内存和帧率；加载失败自动回到触控。
- 彩蛋定位：入口放在设置里的「趣味玩法」开关，另有隐藏入口（开始界面连续点击标题 5 次）作为彩蛋；手势只替换击球输入方式。
- 校准：首次开启时让用户把手放在取景框中央约 1 秒记录基准；力度用捏合点到基准的归一化距离，方向用水平偏移。
- 始终保留触控操作，可随时关闭；连续丢帧或帧率低于 15 fps 时提示切回触控。

验收：桌面摄像头与至少一台手机能完成一次完整击球；关闭时不影响默认体验；默认启动流程里没有任何手势资源请求；断网后已开启过手势的用户仍可用；iOS Safari 实机可用，或明确标注不支持。

### M7 多人扩展

幽灵回放（显示他人击球轨迹）、好友房间（房间码、异步轮流）、实时对战（Durable Objects + WebSocket，最后考虑）。

## 5. 开源就绪清单（M1 的一部分）

代码质量（模块边界、类型或 JSDoc、lint）、文档（README、架构、关卡制作、贡献、行为准则、路线图）、工程（CI、Release、语义化版本）、社区（关卡包格式、Issue / PR 模板、Discussions）、体验（i18n 中英、无障碍、画质档位）。

## 6. 已确认的决定与默认项

### 6.1 问卷确认（2026-12-04）

1. **范围**：第一轮做全部四项——工程化与开源仓库、手感与动态反馈、玩法机制、内容扩充。
2. **构建方式**：安装 Bun 并把 Three.js 打进产物。Bun 1.4.5 已安装并验证可用。
3. **GitHub**：用户先执行 `gh auth login`，之后创建公开仓库；仓库名 `sunny-golf`、许可证 MIT（未另行指定时按此执行）。
4. **榜单与多人**：异步榜单 + 每日挑战 + 幽灵回放。
5. **新增要求**：调研任天堂等同类游戏的剧情、彩蛋、勋章解锁机制，并融入设计（见第 9、10 节）。
6. **摄像头手势**：允许引入，作为可选的趣味玩法与彩蛋。用 npm 依赖锁定版本，WASM 与模型本地固化并缓存，保证离线可用；不改动单机模式和主要游戏场景。
7. **优先级与联网方式**：先做单机版的可独立发布部署单文件 HTML；联网服务做成可插拔模块，无后端时功能完整且零网络请求，并支持快速分享（挑战链接、成绩卡、系统分享）。
8. **部署交付**：需求满足且需要部署时，直接交付部署好的成品，不停留在本地代码；发布前告知目标地址与覆盖范围。

### 6.2 未回复，按推荐默认值执行

- 内容规模：18 洞 3 球场；关卡编辑器先不做，用 JSON 加校验器。
- 风向预览：预览线含风。
- 「蓄力补充」：按能量槽与道具充能实现；如需改为力度条回充或节奏蓄力，另行确认。
- 榜单身份：昵称免登录。
- 单文件发布：保留。
- Cloudflare / Neon / 阿里云域名：账号状态待确认，M5 部署前需要。

## 7. 风险与限制

| 风险 | 说明 |
| --- | --- |
| 拆分回归 | 4000 行单文件拆分容易出错，需要全量回归测试 |
| 工具链 | 本机没有 Bun 与 Node，安装需要批准；CI 上可用 |
| Workers CPU | 免费版每请求 10 ms，重放校验必须分片或异步 |
| 数据库 | Neon 免费版有存储与休眠限制，冷启动会增加首查延迟 |
| 手势模型 | 首次开启需下载约 10.8 MiB；低端机帧率与发热；iOS 兼容性未实测；模型入库使仓库增加约 7.5 MiB |
| 内容制作 | 18 洞需要设计与校验，工作量最大的一项 |
| 国内访问 | Cloudflare 线路在国内的速度不稳定，需要实测 |

## 8. 验收方式

每个里程碑都执行：关卡校验器、无头浏览器冒烟测试（加载、开局、击球、面板、暂停、结算）、截图检查、控制台 0 报错。

## 9. 同类游戏调研与可借鉴机制

调研日期：2026-12-04。

### 9.1 剧情与推进

- **Mario Golf: Super Rush 的 Golf Adventure**：玩家用 Mii，从基础经验起步，靠练习赛和锦标赛赚经验；剧情里有对手挑战和 Boss 战，可以收集金币，赢锦标赛解锁新球杆和服装；通关剧情后 Mii 才能在其他模式使用。来源：Super Mario Wiki（https://www.mariowiki.com/Mario_Golf:_Super_Rush）。
- **Mario Golf: Advance Tour**：主角 Neil 或 Ella 带搭档参加各级锦标赛，目标是超越 Mario；角色有 Drive、Trajectory、Impact、Control 四项属性，Star 角色更远但容错更窄；剧情里获得的 Custom Clubs 会改变属性。来源：Super Mario Wiki（https://www.mariowiki.com/Mario_Golf:_Advance_Tour）。
- **Golf Story**：8 个区域，每个区域有支线任务和小游戏，赚经验和钱用来提升技能、买装备。来源：Wikipedia（https://en.wikipedia.org/wiki/Golf_Story）。

可借鉴：轻剧情（球童对话、对手、每站一个 Boss 洞）、区域化推进、角色成长。

### 9.2 勋章与解锁

- **Best Badge（Mario Golf 系列）**：打比赛按成绩获得 Best Badge，徽章数量直接解锁隐藏内容。Toadstool Tour 里 Boo 需要 50 枚，Shadow Mario 需要每洞一枚。来源：IGN 攻略（https://www.ign.com/wikis/gcn-cheats/Mario_Golf:_Toadstool_Tour_Cheats）。
- **Kirby’s Dream Course**：通关按表现发金、银、铜牌，奖牌用来解锁额外内容，例如球场的 alternate 版本。来源：Wikipedia（https://en.wikipedia.org/wiki/Kirby%27s_Dream_Course）。
- **动森 Nook Miles**：每类活动有 1 到 5 级递增成就，每级有称号和更高奖励（例如 Host the Most 1/2/3 分别是 300、500、1000），另有 Golden Milestone 这类终极成就。来源：Polygon（https://www.polygon.com/animal-crossing-new-horizons-switch-acnh-guide/22770578/nook-mileage-rewards-titles-list-tasks-miles-chart-table）。
- **Mario Golf: World Tour 挑战模式**：按杆数给分（一杆进洞 10、老鹰 5、小鸟 3、标准杆 2、柏忌 1、双柏忌及更差 0），收集 Star Coin 与 Moon Coin 解锁更强的 AI 对手。来源：Super Mario Wiki（https://www.mariowiki.com/Mario_Golf:_World_Tour）。

可借鉴：每洞星级加徽章墙；成就分铜、银、金三级；徽章解锁隐藏球场、球皮和道具；挑战模式用星级币解锁难度。

### 9.3 彩蛋与收集

- **Walkabout Mini Golf**：每个 18 洞球场藏 18 个 lost balls，全游戏 200 多个可收集球；按线索完成的 FOXHUNT 解锁特殊推杆；另有小游戏和彩蛋。来源：官网（https://www.walkaboutminigolf.com/）与官方新闻稿（https://www.gamespress.com/Walkabout-Mini-Golf-Rolls-into-Next-Five-Years-Announcing）。
- **Mario Golf: Toadstool Tour**：球打进花丛会飞出 Pikmin；密码锦标赛用代码解锁隐藏赛事；存档再读档可以刷新旗位和天气。来源：IGN 攻略（同上）。
- **Mario Golf: World Tour**：多人对战时能看到其他玩家的 ghost shots。来源：Super Mario Wiki（同上）。

可借鉴：每洞一个隐藏收集物；与环境互动触发的彩蛋（小动物、花丛）；幽灵回放（已在 M5 范围内）。

### 9.4 榜单与竞技

- **Super Rush 的 Ranked Match**：固定规则的排位赛，按月记录排名和积分，球场每 30 分钟轮换；Target Golf 按落靶得分，三次未中结束。来源：Super Mario Wiki（同上）。

可借鉴：每日挑战（固定种子）、月度排位、落点挑战。

### 9.5 其他细节

- Advance Tour 的练习模式可以调风速和旗位，可借鉴为练习模式选项。
- World Tour 的 AI 对手按收集进度解锁更高难度，可借鉴为对手难度档位。

## 10. 调研结论对应的设计增补（M3、M4）

- **剧情**：巡回赛三站，每站一位对手加一场 Boss 洞（强风、移动障碍等特殊规则），配球童短对话；通关解锁下一站。
- **勋章**：每洞 1 到 3 星；徽章墙 20 枚以上，分铜、银、金三级；徽章解锁隐藏球场、球皮和道具。
- **收集**：每洞一个隐藏收集物，集齐解锁特殊球皮。
- **彩蛋**：花丛、鸟群、鸭子等小动物互动；特定日期或连续操作触发的隐藏效果；一杆进洞的特殊演出。
- **竞技**：每日挑战、月度排位、落点挑战。
- **练习**：可调风速与旗位的练习模式。
