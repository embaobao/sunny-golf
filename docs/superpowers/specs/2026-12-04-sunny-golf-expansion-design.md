# 晴空高尔夫 3D · 扩展开发提案

日期：2026-12-04　状态：已确认，进入实施阶段（M1 优先）

## 0. 结论

你的 6 项需求实际跨越 5 个独立子系统：游戏客户端工程化、玩法与内容、榜单后端、摄像头手势、开源与部署。建议拆成 7 个里程碑依次推进，每个里程碑都能独立交付和验证。

执行优先级（2026-12-04 确认）：先把单机版做成可独立发布部署的单文件 HTML（M1 到 M6），产物零网络依赖，断网也能完整通关；联网服务做成可插拔模块（M7），没有后端时功能完整、体验一致，并支持快速分享；摄像头手势排在最后，只作为趣味彩蛋（M8）。

工程形态（2026-12-04 确认）：采用 monorepo，按可商业的维护标准开发（见 3.1）。新增需求：天气系统（下雨、雪天等，见 3.10）与多地区高阶建模（见 3.11）。

技术选型（2026-12-04 接管后决定，见 3.12）：全仓 TypeScript 严格模式；构建用 Vite 8（产物仍是单文件 HTML）；Three.js 继续作为渲染引擎（原生 TypeScript，不套 React/Vue）；球体动力学保留自研确定性实现，Rapier（`@dimforge/rapier3d-compat`）负责场景刚体与碰撞检测；界面用原生 TypeScript 加 Tailwind CSS 4 设计令牌与自建组件库（`packages/ui`），不引入 React/Vue；后端用 Hono 加 Cloudflare D1 加 Drizzle；Biome 统一 lint 与格式；Changesets 管理版本。质量标准：丝滑流畅（60 fps、输入低延迟）、风格一致、表现力与交互反馈达到一线手游水准。

开发前的前置条件：Bun 已安装、GitHub 已登录、已确认允许引入端侧手势模型；剩下 Cloudflare 账号与自定义域名需要在 M7 部署前确认。详见第 6 节。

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
| 线上 | https://gnshkmhstgg8i.space.mcode.cn （当前为 M2a 构建；1.0 版本与 `golf.html` 逐字节一致） |

本机环境：git 2.53、gh 2.69（账号 `embaobao`，已登录，含 repo 与 workflow 权限）、Bun 1.4.5、Python 3.12；没有 Node、npm、wrangler。git 身份为 `embaobao <26065043+embaobao@users.noreply.github.com>`。

## 2. 需求拆解与里程碑

> 执行顺序以 `docs/superpowers/plans/2026-12-05-handover-and-priorities.md` 第 5 节为准（2026-12-05 用户指示：关卡扩充与场景开发优先，其次场景彩蛋与技巧提示）。

| 里程碑 | 内容 | 主要交付物 | 前置依赖 |
| --- | --- | --- | --- |
| M1 | 工程化、开源仓库与 monorepo | 模块化源码、monorepo 结构、单文件构建、关卡 JSON 与校验器、README / LICENSE / CI | 构建方式、GitHub 登录 |
| M1.5 | monorepo 重构与 TypeScript 迁移 | Bun workspaces、core / levels / game 拆分、全仓严格 TS、Biome、Changesets、CI | M1 |
| M1.6 | 构建迁到 Vite、UI 组件库与界面重建 | Vite 8 单文件构建、`packages/ui` 原生组件库、HUD 与面板重建、界面布局测试 | M1.5 |
| M2a | 性能、帧率监控与渲染管线 | 主循环零分配、帧率与帧时间监控、后期处理、画质档位与自动降档 | M1.6 |
| M2b | 手感与动态反馈 | 振动、拉弓动画、命中停顿、镜头震动、拖尾与粒子 | M1.6、M2a |
| M3 | 玩法机制 | 风向、小动物、能量槽与道具、星级 / 金币 / 成就 | M1 |
| M4 | 天气系统 | 晴、阴、雨、暴雨、雾、雪、沙尘；确定性选择与物理修正；天气视觉效果 | M1、M3 |
| M5 | 地区场景与高阶建模 | 程序化建模库、六个地区、画质档位 | M1 |
| M6 | 内容扩充与通关 | 18 洞、巡回赛解锁、通关结算 | M3、M4、M5 |
| M7 | 可插拔联网层与全栈后端 | Hono + Workers + D1 + Drizzle、榜单 API、前端榜单、每日挑战、回放校验、分享 | M1.5、你的账号 |
| M8 | 摄像头手势彩蛋 | 调研报告 + 可选模式 | 允许第三方模型 |
| M9 | 多人扩展 | 幽灵回放、好友房间、实时对战 | M7 |

编号调整（2026-12-04）：新增 M4 天气系统与 M5 地区场景与高阶建模；原 M4 内容扩充改为 M6，原 M5 联网改为 M7，原 M6 手势改为 M8，原 M7 多人改为 M9。M1 之后插入 M1.5（monorepo 与 TypeScript）与 M1.6（Vite 与界面组件库）。

建议顺序 M1 → M2a → M2b → M3 → M4 → M5 → M6，再做 M7 联网、M8 手势、M9 多人。

实施中拆分（2026-12-05）：M2 拆成 M2a（性能、帧率监控与渲染管线，已完成并部署）与 M2b（手感与动态反馈）。M2a 先做，是因为天气、粒子与高阶建模都要建立在渲染管线与零分配主循环之上。M4 与 M5 可以并行设计，都依赖 M1 的模块化结构。

## 3. 架构方案

### 3.1 源码组织：monorepo（Bun workspaces，已确认）

```
sunny-golf/
  package.json              # workspaces: ["apps/*", "packages/*"]；根脚本 dev / build / check / test / lint / release
  bun.lock  tsconfig.base.json  biome.json  .editorconfig
  apps/
    game/                   # 客户端：渲染、输入、UI、音频；Vite 构建出单文件 dist/index.html，可独立发布部署
      index.html            # 页面入口：画布、启动画面、模块脚本
      vite.config.ts
      src/                  # main、config、state、scene/、effects/、aim/、camera/、input/、ui/、audio/、game/
      src/styles.css        # Tailwind 入口（设计令牌在 @sunny-golf/ui）
    api/                    # Hono Worker + Drizzle + Neon（M7）
  packages/
    core/                   # 纯逻辑，无 DOM / Three：物理、球场模型、关卡 schema 与校验、天气定义与修正系数
    levels/                 # 关卡 JSON 包与校验 CLI
    ui/                     # 原生组件库与设计令牌（Tailwind CSS 4），不依赖 React/Vue
    online/                 # 可插拔联网层接口与适配器（M7）
    gesture/                # 手势彩蛋模块（M8）
  vendor/gesture/           # 固化的模型文件与校验和
  tools/                    # 校验、发布脚本（构建由 Vite 负责）
  legacy/                   # 1.0 单文件版本
  docs/  .github/
```

- 为什么 monorepo：客户端、共享内核、关卡、联网层、后端在一个仓库里统一版本与依赖。`packages/core` 的物理与球场模型同时被客户端、关卡校验器和服务端重放校验使用，避免两份实现走样。
- 单文件发布不变：`apps/game` 用 Vite 构建，`vite-plugin-singlefile` 把全部代码与 CSS 内联成 `dist/index.html`，零外部请求，双击可玩，可放到任意静态托管。
- 工程标准（可商业）：类型检查、lint 与格式化、单元测试、关卡校验、无头浏览器冒烟测试全部进 CI；Changesets 管理版本与 Changelog；第三方许可清单；SECURITY、CONTRIBUTING、行为准则、CODEOWNERS、Issue / PR 模板、Dependabot。
- 已否决的方案：零依赖拼接（没有打包与类型检查，Three.js 仍走 CDN，关卡校验器需要浏览器环境）与维持单文件（4000 行会继续膨胀，难以维护）。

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

把 `BallPhysics` 的积分器与 `CourseBuilder` 的高度 / 地面 / 坡度函数抽成纯 JS 模块，不依赖 DOM、Three.js 或 `window`，前后端共用同一份代码。服务端用它在提交成绩时重放验证（跨运行时逐位一致尚未验证，见 3.6）。

要求：

- 树木位置由洞种子确定性生成（重放校验依赖它）。已核对（2026-12-05）：`createRng(def.seed)` 是 mulberry32，只用整数运算与一次 2 的幂除法，跨引擎逐位一致；`BallPhysics` 与 `CourseBuilder` 都不调用 `Math.random`（1.0 里 `Math.random` 只出现在粒子与音效）。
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

### 3.5 数据库（Drizzle + Cloudflare D1）

- 默认用 Cloudflare D1（SQLite，与 Worker 同一个 Cloudflare 账号，不需要额外的数据库账号、连接串或密钥）。Drizzle 通过 `drizzle-orm/d1` 访问，schema 用 `sqliteTable` 定义，迁移由 `drizzle-kit` 生成 SQL、`wrangler d1 migrations apply` 应用。
- Neon Postgres 作为可选替代保留：schema 与查询都走 Drizzle，换驱动即可；只有需要复杂分析查询时才考虑。

```ts
players:     id text pk, nickname text, createdAt integer
scores:      id text pk, playerId text, courseId text, mode text, strokes integer, diff integer, stars integer,
             physicsVersion text, replayJson text, verified integer, createdAt integer
dailyScores: id text pk, date text, playerId text, strokes integer, replayJson text, createdAt integer   // unique(date, playerId)
rooms / roomPlayers                                                                                     // 后续
```

索引：`(courseId, mode, strokes)`、`(date, strokes)`。

### 3.6 防作弊与 Workers CPU 限制

- 同一 JS 引擎内可复现：固定步长、纯数学运算，`BallPhysics` 与 `CourseBuilder` 都不调用 `Math.random`，同一浏览器里预览与实际停球点逐位一致（`test:parity` 验证）。
- 跨运行时一致性未验证（2026-12-05 核对）：物理与地形用到 `Math.sin` / `Math.cos` / `Math.exp` / `Math.hypot`，ECMAScript 不保证这些函数在不同引擎里逐位一致，手机浏览器与 Cloudflare Workers 的重放结果可能分叉。**M5 之前必须实测**：同一输入在 Workers 与手机浏览器各跑一遍，比对停球点与杆数。若不一致，重放校验改为容差比较（按停球点距离与杆数判定）或放弃，榜单相应标注。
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
- 版本：npm 上 `@mediapipe/tasks-vision` 最新是 1.3.0，发布于 2026-12-03，WASM 比 0.10.14 大 58%。官方示例用 `@latest`，我们必须锁版本。已定：锁定 0.10.35 起步（0.10.x 最新、体积适中），M8 实测后再决定是否升 1.3.0。
- 托管：模型在 `storage.googleapis.com`、WASM 在 `cdn.jsdelivr.net`，国内访问不稳定。M7 之后把 WASM 与模型放进 Workers 静态资源同域托管（锁版本加 `immutable` 缓存头），同时解决可达性和版本漂移。
- 性能：官方基准在 Pixel 6 上 HandLandmarker（Full, FP16）CPU 约 17 ms/帧。检测帧率与渲染解耦（建议检测 15 fps）；GPU delegate 不可用时回退 CPU；低端机发热时提示回到触控。
- 交互映射：拇指与食指捏合表示握住球杆；捏合后向后拉的距离决定力度；手的左右偏移决定方向；松开即击球。需要基准校准、低通滤波、丢帧保护，以及松手后的短确认以免误触。
- 隐私：视频帧只在浏览器内处理，不上传、不存储；只申请摄像头权限，不申请麦克风。
- 兼容性：需要支持 WebAssembly 的现代浏览器（Chrome、Edge、Safari、Firefox）；摄像头要求安全上下文（HTTPS，已满足）；iOS Safari 实机未验证，是 M8 最大未知项。
- 引入方式（已确认）：`@mediapipe/tasks-vision` 作为 npm 依赖锁定精确版本，JS 胶水由 Bun 打进独立的懒加载分包；WASM 在构建时从 `node_modules` 复制进产物，模型文件随仓库固化在 `vendor/gesture/hand_landmarker.task` 并记录校验和。运行时不访问 jsDelivr 或 Google Storage。
- 离线可用：首次开启后用 Cache API 缓存 WASM 与模型，之后断网也能用手势；资源缺失或加载失败时只给提示并回到触控，单机模式和主流程不受影响。
- 定位（已确认）：手势是趣味玩法和彩蛋，默认关闭；不改动球场、物理、计分和主流程，关闭时不申请摄像头、不占内存和帧率。
- 与原始约束冲突：最初的要求是「不依赖外部模型文件」。已确认允许引入：手势作为可选模式，不影响单文件发布产物和主要游戏场景。

### 3.8 部署与域名

- 前后端同域：单文件产物 `apps/game/dist/` 作为 Workers 静态资源，`/api/*` 挂 Hono，避免 CORS。
- `wrangler.toml`：`compatibility_flags = ["nodejs_compat"]`、`main = "src/index.ts"`、`[assets] directory = "../game/dist"`、`routes = [{ pattern = "golf.你的域名", custom_domain = true }]`、`[[d1_databases]] binding = "DB"`。静态资源优先；`/api/*` 没有对应文件，自然落到 Worker。
- 本地全栈调试：一条命令起 Vite（前端热更新），另一条起 `wrangler dev`（Worker 与本地 D1），Vite 把 `/api` 代理到 Worker；不需要登录 Cloudflare。
- D1 不需要连接串或密钥：`wrangler d1 create` 建库，`wrangler d1 migrations apply` 应用迁移，绑定由 wrangler 注入。
- 自定义域名：在 Cloudflare 控制台添加站点，把阿里云域名的 NS 指向 Cloudflare；保留原有 MX / SPF / DKIM 记录以免邮件中断；灰云表示仅 DNS、橙云表示走 CDN；国内访问速度可能受线路影响。
- 现有 MCode 托管的公开链接继续作为单机版成品与预览地址。
- 交付策略（已确认）：里程碑验收通过、且需求涉及可玩内容时，直接部署为成品，不停留在本地代码。单文件产物就是部署产物；每次发布前说明目标地址与覆盖范围。M7 的自建后端部署需要 Cloudflare 账号与自定义域名。

### 3.9 可插拔联网层与快速分享

- 原则：游戏核心不依赖任何网络服务。单文件产物在断网、`file://`、任意静态托管下都能完整通关；联网功能只是可插拔的增强。
- 结构：`packages/online/` 只定义一个接口（`isAvailable`、`submitScore`、`fetchLeaderboard`、`fetchDaily`、`fetchGhost`）。默认实现是 `OfflineAdapter`，只读写 localStorage 的个人最佳，不发任何请求；接入后端时换成 `HttpAdapter`，指向同域 `/api/*`。UI 按 `isAvailable()` 决定是否显示榜单、每日挑战、幽灵回放入口。
- 装配：入口处 `createOnline(config)`，配置来自构建时的环境变量或 URL 参数；没有配置就得到离线实现，不产生任何网络请求，也不影响启动速度。
- 快速分享（不依赖后端）：
  - 挑战链接：把球场、种子（风、旗位）、目标杆数写进 URL 参数，静态托管下也能复现同一局。
  - 成绩卡：结算时用 canvas 画一张成绩图，优先调系统分享（Web Share API），不支持时改为下载图片或复制链接。
  - 单文件本身可以直接发送，也可以放到任意静态托管。
- 接入后端后追加：榜单链接、每日挑战链接、幽灵回放分享。

### 3.10 天气系统

- 类型：晴、多云、阴、小雨、暴雨（雷电）、雾、雪、沙尘（沙漠地区）。每种天气是一组参数：天空与光照、雾、粒子、云量、风力倍率、地面物理修正。
- 确定性：天气由（球场、洞、种子）决定，只依赖种子随机数，跨引擎一致，同一局所有人相同；带天气修正的物理重放受 3.6 的跨运行时限制。巡回赛按洞固定天气；每日挑战随机；练习模式可选。
- 物理影响（进 `packages/core`）：雨天球道滚动摩擦降低、落地回弹减弱；雪地滚动减速明显；冰面摩擦极低；沙尘只降低能见度；暴雨提高风力上限。
- 视觉（进 `apps/game`）：雨丝与雪花粒子（GPU 实例化，跟随相机）、地面涟漪与湿润高光、积雪逐步染白地形、云层与闪电、体积感雾、暴雨镜头水滴（可关）。
- 性能：粒子数量按画质档位缩放；切换天气只改环境参数，不重建场景。

### 3.11 地区场景与高阶建模

- 六个地区，各有一套地形、植被、岩石、水体、天空光照、地标与氛围：晨露湾（草地海滨）、松风拐角（针叶林）、镜湖长廊（湖泊）、沙漠峡谷（红岩与仙人掌）、樱花庭院（樱花与石灯笼）、雪峰（积雪与冰面）。
- 全部程序化生成，不引入外部模型与贴图文件：单文件体积可控、离线可玩、第三方许可干净（可商业）。
- 建模要点：
  - 地形：多倍频噪声叠加形状基元，按地表类型做顶点着色混合；法线平滑；果岭、球道、沙坑、长草与水岸过渡自然。
  - 植被：树干锥度与分枝、分层树冠并做噪声扰动；松、枫、樱、棕榈、仙人掌、枯树等多树种；InstancedMesh 批量渲染，实例间颜色与尺寸随机；顶点着色器做风摆。
  - 岩石与地标：噪声位移加平面着色的岩石；风车（叶片转动）、灯塔、石灯笼、桥、木屋、缆车等。
  - 水体：波动着色器、岸线泡沫、天空反射近似；雨天涟漪；雪峰地区冰面。
  - 天空与光照：渐变天穹加程序化云层、太阳与光晕；半球光加平行光阴影；色调映射与按地区调色。
  - 细节：草丛实例、落叶与花瓣飘落、远景层次。
- 画质档位：低 / 中 / 高，按设备性能自动选择并可在设置里改；阴影、粒子、草丛密度、像素比随档位缩放。默认档位不开实时阴影贴图（半球光加定向光加球脚假阴影），高画质档才开；重复的树木、岩石、草丛用 `InstancedMesh` 合批。

### 3.12 技术选型与理由（2026-12-04，含参考架构的借鉴）

- **语言**：TypeScript 严格模式，源码、测试、脚本统一 `.ts`；共享 `tsconfig.base.json`；类型检查进 CI。理由：monorepo 多包协作下，类型是最便宜的可维护性。
- **包管理与运行时**：Bun（安装依赖、跑脚本、跑测试）。**构建**：Vite 8 加 `vite-plugin-singlefile` 加 `@tailwindcss/vite`。理由：Vite 是前端标准工具链，开发时有热更新（后面渲染与建模要反复调画面），插件生态覆盖 Tailwind 与 Cloudflare；产物仍内联成单个 `dist/index.html`，零外部请求。本机没有 Node，Vite 在 Bun 下运行（已实测 Vite 8.4.1 可构建）。
- **渲染引擎**：Three.js（MIT），原生 TypeScript 直接操作场景，不套 React/Vue（虚拟 DOM 与 60 fps 主循环无关，只会增加体积与不确定性）。不换 Babylon 等全功能引擎：现有实现已验证，Three.js 生态足以覆盖后期处理、阴影、实例化、着色器定制。版本在 M2 渲染升级时从 0.160.0 升到当前稳定版，并用截图基线把关。
- **物理**：球体动力学（飞行空气动力、弹跳、滚动、停球、进洞）保留自研的固定步长确定性实现（1/120 s 加累加器，与渲染帧率解耦），理由是手感已调校、预览线与实际停球点逐位一致、服务端重放成本低（Workers 免费版每请求 10 ms CPU；前提是跨运行时一致，见 3.6）。场景刚体与碰撞检测引入 Rapier（`@dimforge/rapier3d-compat`，Apache-2.0，WASM 内嵌为 base64，打包与边缘运行都不用配 `.wasm` 路径）：道具可被撞飞、风车叶片可击球、球与树干岩石围栏桥的碰撞用形状扫掠防穿透。球不是 Rapier 刚体，而是每步用形状查询取接触点后在自研积分器里做响应，并把动量交换施加给道具。
- **Rapier 体积**：compat 包内嵌 WASM，`rapier.mjs` 约 4.3 MB（原始），打进单文件后产物约 5 MB（压缩传输约 1.6 MB）。用 `RAPIER.init()` 延迟初始化，只有含刚体道具的球洞才实例化，不影响启动。
- **界面**：原生 TypeScript 加 Tailwind CSS 4 设计令牌，自建组件库放在 `packages/ui`（工厂函数返回 DOM 节点；状态用 zustand 的 vanilla store，组件订阅自己关心的切片并直接改自己的节点）。不引入 React/Vue/Radix：界面是浮动在画布上的 HUD 与面板，高频数值（力度条、距离、蓄力橡皮筋）直接写 DOM 节点，不经过任何重渲染；这样单文件体积最小、主循环零框架开销。图标用内联 SVG 路径，不引入图标库。
- **后端**：Hono（路由挂在 `/api/*`，与静态资源同域）加 Cloudflare D1 加 Drizzle；本地用 `wrangler dev` 调试。
- **工程**：Bun（包管理、脚本、测试）；Biome 2（lint 加格式化，一套规则管全仓）；Changesets（版本与 Changelog）；zod（关卡与接口 schema）；Playwright（冒烟、界面布局与端到端）。
- **性能生死线**（借鉴参考架构，全仓强制）：
  1. 像素比锁死：`renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`，低端机降到 1.5；后续按帧时间自动降档。
  2. 固定步长物理：1/120 s 加累加器，渲染插值，60 Hz 与 120 Hz 手机手感一致。
  3. 主循环零分配：`requestAnimationFrame` 回调与物理步进里不 `new` 任何向量、四元数、矩阵、数组或闭包；临时对象全部预分配并复用。
  4. 重复物体合批：树木、岩石、草丛、金币、粒子用 `InstancedMesh` 或点精灵，每帧只改实例矩阵。
  5. 低开销光影：默认半球光加定向光加球脚假阴影，不开实时阴影贴图；高画质档才开阴影。
  6. 防误触与全屏：`touch-action: none`、`user-select: none`、`overflow: hidden`；用 `100dvh` 与安全区内边距适配地址栏变化与刘海屏。
- **一致性**：kebab-case 文件名、具名导出、Conventional Commits（中文提交信息，与 M1 保持一致）、统一的设计令牌与组件库，禁止各包自造样式。
- **未引入**：React、Vue、Radix 等 UI 框架；NippleJS（虚拟摇杆适合角色移动，高尔夫是拖拽蓄力，不适用）；外部模型、贴图、字体与音频文件，全部程序化生成，保证单文件、离线可玩与第三方许可干净。

## 4. 各里程碑详细设计

### M1 工程化与开源仓库

交付物：

- monorepo 结构（`apps/game`、`packages/core`、`packages/levels`）与构建脚本，产物仍是单文件 HTML。首次推送前完成 monorepo 重构，仓库从第一天起就是 monorepo。
- 关卡 JSON 与校验器。
- 开源就绪清单：README（中文，含英文摘要）、LICENSE、CONTRIBUTING、行为准则、Issue / PR 模板、Changelog、语义化版本。
- GitHub Actions：构建、关卡校验、无头浏览器冒烟测试、Release 附件（单文件 HTML）。
- 文档：架构说明、关卡制作指南、路线图。

验收：构建产物可直接打开运行；校验器对全部关卡通过；冒烟测试 0 报错；类型检查与 lint 通过；部署到现有公开链接；仓库推送成功。

风险：拆分 4000 行单文件容易引入回归，用现有自动化脚本（合成触摸 + 真实点击 + 键盘）做全量回归。

### M1.5 monorepo 重构与 TypeScript 迁移

交付物：Bun workspaces（`apps/game`、`packages/core`、`packages/levels`）、全仓严格 TypeScript、Biome、Changesets、CI 与行为对照测试。

验收：`bun run ci` 全绿；与 `legacy/golf.html` 的停球点逐位一致；产物大小不变。

### M1.6 构建迁到 Vite、UI 组件库与界面重建

交付物：Vite 8 单文件构建（`apps/game/vite.config.ts`）、`packages/ui` 原生组件库与设计令牌、HUD 与五个面板的组件化重建、界面布局自动化测试。

验收：产物仍是零外部请求的单文件；`UIManager` 接口不变（游戏流程不改）；四种视口下布局检查通过；冒烟与对照测试通过。

### M2b 手感与动态反馈

- 振动：击球短促、落地轻微、进洞节奏、落水与出界长振。`navigator.vibrate` 在 iOS Safari 不支持，自动降级为视觉与音效；设置里可关。
- 拉弓：屏幕弹弓指示器（锚点、拉伸线、刻度环）、球杆后拉动画、镜头随力度后拉并改变视场角。
- 击球瞬间：挥杆动画、冲击环、命中停顿约 60 ms、镜头震动。
- 动态：飞行拖尾与速度线、落地粒子按地面类型变化（草屑、沙尘、水花）、进洞慢动作与彩带、风粒子。
- 性能：主循环零分配与帧率监控已在 M2a 完成；M2b 新增的反馈代码同样受零分配与热路径检查约束。

验收：帧率保持 60 fps；截图与录屏对比；振动在自动化环境里只能验证开关、降级路径与调用时机，Android 真机是否振动需要用户在真机上确认。

### M3 玩法机制

- 风：每洞风向与风力（固定或按种子随机）；飞行阶段受风影响；HUD 风标；旗帜与风粒子方向；预览线是否含风可配置。
- 小动物：鸭子游动、兔子与松鼠跑过球道、小鸟停在树上、蝴蝶装饰。动物不挡球，但被球惊扰时有反应、音效和金币奖励。
- 能量槽：完美击球、小鸟球、停球进洞区可积攒能量；满槽后下一杆可发动「超级击球」（力度上限提升、无视风、完整预览）。
- 道具：重打、磁力进洞、瞄准镜；用金币兑换。
- 奖励：每洞 1–3 星、金币、连击、20 个以上成就徽章、每日挑战、球皮外观解锁。

验收：每项机制有自动化测试；风对落点的影响可量化；平衡性通过 18 洞统计。

### M4 天气系统

交付物：天气定义与确定性选择（`packages/core`）、物理修正、天气视觉效果、练习模式里的天气选项。

验收：每种天气的物理修正与确定性有自动化测试；雨天与雪天对停球距离的影响可量化；各天气截图检查；移动端帧率不低于 55 fps。

### M5 地区场景与高阶建模

交付物：程序化建模库（地形、植被、岩石、水体、天空、地标）、六个地区、画质档位。重复物体用 `InstancedMesh` 合批；默认档位不开实时阴影贴图。

验收：六个地区各自截图检查；每个地区至少一洞可玩；移动端默认档位 60 fps；构建产物仍是零外部请求的单文件。

### M6 内容扩充与通关

- 6 个地区 × 3 洞 = 18 洞，地区与天气组合出不同打法。
- 通关机制：巡回赛按星级解锁下一地区；全部完成颁发奖杯与段位；支持选洞练习与每日挑战。
- 时长估算：18 洞 × 约 100 秒 ≈ 30 分钟（平均 4.5 杆 × 20 秒，加界面时间）。这是估算值，需要用实际对局核对。

验收：校验器确认每洞可通关；标准杆合理；实测总时长 25–35 分钟。

### M7 可插拔联网层与全栈后端

交付物：可插拔联网层（`OfflineAdapter` 与 `HttpAdapter`）、Hono 加 D1 脚手架、榜单 API、前端榜单面板、每日挑战、回放校验、分享能力、部署文档。

验收：没有后端时单机版功能完整、零网络请求、体验与接入后一致（除联网入口外）；本地 `bun run dev` 与 `wrangler dev` 跑通；部署后健康检查与榜单读写正常；伪造成绩被拒绝；分享链接在静态托管下可复现同一局。

### M8 摄像头手势

交付物：调研报告（已完成，见 3.7）；手势彩蛋模式（可选开启，npm 依赖加本地固化资源，离线可用）。

实现要点：
- 资源本地化：`@mediapipe/tasks-vision` 锁定精确版本写进 `package.json`；WASM 构建时从 `node_modules` 复制，模型固化在 `vendor/gesture/` 并带校验和；产物同域托管，运行时零外部请求。
- 按需加载：手势资源不进单文件产物，也不进主包。开启时才动态 `import()` 拉 JS 胶水，再拉 WASM 与模型（首次约 10.8 MiB），用 Cache API 缓存；断网后仍可用。
- 不影响主游戏：手势是独立的输入模块，球场、物理、计分、UI 主流程都不改；关闭时不申请摄像头、不占内存和帧率；加载失败自动回到触控。
- 彩蛋定位：入口放在设置里的「趣味玩法」开关，另有隐藏入口（开始界面连续点击标题 5 次）作为彩蛋；手势只替换击球输入方式。
- 校准：首次开启时让用户把手放在取景框中央约 1 秒记录基准；力度用捏合点到基准的归一化距离，方向用水平偏移。
- 始终保留触控操作，可随时关闭；连续丢帧或帧率低于 15 fps 时提示切回触控。

验收：桌面摄像头与至少一台手机能完成一次完整击球；关闭时不影响默认体验；默认启动流程里没有任何手势资源请求；断网后已开启过手势的用户仍可用；iOS Safari 实机可用，或明确标注不支持。

### M9 多人扩展

幽灵回放（显示他人击球轨迹）、好友房间（房间码、异步轮流）、实时对战（Durable Objects + WebSocket，最后考虑）。

## 5. 开源就绪清单（M1 的一部分）

代码质量（类型检查、lint 与格式化、模块边界、单元测试）、文档（README、架构说明与 ADR、关卡制作、贡献、行为准则、路线图、隐私说明）、工程（CI、Release、Changesets 语义化版本、Dependabot）、社区（关卡包格式、Issue / PR 模板、CODEOWNERS、Discussions）、合规（第三方许可清单、无外部美术资源）、体验（i18n 中英、无障碍、画质档位）。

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
9. **工程形态**：采用 monorepo（Bun workspaces），按可商业的维护标准开发：共享内核、类型检查、lint、测试、CI、版本管理、第三方许可清单与安全政策。首次推送前完成 monorepo 重构，仓库从第一天起就是 monorepo。
10. **天气系统**：增加下雨、雪天等天气（晴、多云、阴、小雨、暴雨、雾、雪、沙尘），按确定性规则选择，同时影响物理与画面。
11. **地区场景与高阶建模**：多个地区场景（六个地区），建模力度升级；全部程序化生成，不引入外部模型与贴图。
12. **接管与自主执行**：由我全面接管后续开发，一次做完全部需求，不再逐项确认；可以引入组件库、游戏引擎与更好的物理引擎；monorepo 组织遵循统一习惯，风格保持一致；质量标准是丝滑流畅、表现力与交互反馈达到一线水准；每个可玩版本验收后直接部署为成品。
13. **参考架构（2026-12-04 第二封消息）**：用户提供了「移动端 3D Web 小游戏全栈项目」的参考方案，要求借鉴其中适用的部分优化本项目的架构与技术栈。采纳：Vite 构建、Three.js 原生不套框架、Rapier compat、六条性能生死线、原生 HTML/CSS 界面、Hono 加 D1 加 Workers 同域部署与 `wrangler.toml`、本地全栈调试流程。不采纳：NippleJS 虚拟摇杆（适合角色移动，高尔夫是拖拽蓄力）、React/Vue/Radix 界面框架（与「原生轻量」冲突，改为自建原生组件库）、一律关闭阴影（改为默认关闭、高画质档可开）。

### 6.2 两个设计问题的处理

两项会改变玩法或后端设计的问题在 2026-12-05 再次询问，60 秒内没有收到答复，系统按推荐默认值自动选中。这不是用户的答复，用户随时可以改：

- 「蓄力补充」：原始需求里只有这四个字。默认按「能量槽与道具充能」实现（完美击球、小鸟球、停球进洞区积攒能量，满槽后下一杆可发动超级击球，道具用金币兑换并充能）；其他候选是力度条回充、节奏蓄力。
- 榜单身份：默认按「昵称免登录」实现（首次提交时填昵称，服务端发签名令牌，不收集邮箱）；其他候选是账号登录、绑定第三方身份、完全匿名。

以下各项不影响玩法与后端结构，按推荐默认值执行：

- 内容规模：18 洞，6 个地区 × 3 洞；关卡编辑器先不做，用 JSON 加校验器。
- 风向预览：预览线含风。
- 单文件发布：保留。
- Cloudflare 账号与自定义域名（阿里云）：账号状态待确认，M7 部署前需要。

## 7. 风险与限制

| 风险 | 说明 |
| --- | --- |
| 拆分回归 | 4000 行单文件拆分容易出错，需要全量回归测试 |
| 工具链 | 本机没有 Bun 与 Node，安装需要批准；CI 上可用 |
| Workers CPU | 免费版每请求 10 ms，重放校验必须分片或异步 |
| 跨运行时一致性 | 物理与地形用 `Math.sin` / `Math.cos` / `Math.exp` / `Math.hypot`，规范不保证跨引擎逐位一致；M5 前必须实测，否则重放校验改容差比较或放弃 |
| 数据库 | D1 免费额度与读写次数限制需按 Cloudflare 当前政策核对；SQLite 不适合复杂分析查询 |
| 手势模型 | 首次开启需下载约 10.8 MiB；低端机帧率与发热；iOS 兼容性未实测；模型入库使仓库增加约 7.5 MiB |
| 内容制作 | 6 个地区 × 3 洞需要设计与校验，工作量最大的一项 |
| 天气与粒子 | 雨雪粒子与雾在低端机掉帧；需要画质档位与粒子上限 |
| 高阶建模 | 程序化建模代码量大，体积与性能要控制；画面效果需要多轮截图迭代 |
| monorepo | 重构涉及路径与脚本迁移，需要 CI 与行为对照测试兜底 |
| TypeScript 转换 | 约 3500 行从 JS 转严格 TS，类型补全工作量大；用行为对照与冒烟测试兜底 |
| 原生 UI | 界面组件化后 DOM 结构变化，交互与布局回归需要端到端测试覆盖 |
| Vite 单文件 | 单文件内联依赖插件行为；每次构建都要核对零外部请求与内联脚本转义 |
| Rapier 体积 | 单文件产物增加约 4.3 MB（压缩后约 1.6 MB）；延迟初始化避免影响启动 |
| 渲染升级 | Three.js 跨版本升级与后期处理可能改变画面与性能，用截图基线与帧率基线把关 |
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

可借鉴：每洞一个隐藏收集物；与环境互动触发的彩蛋（小动物、花丛）；幽灵回放（已在 M7 范围内）。

### 9.4 榜单与竞技

- **Super Rush 的 Ranked Match**：固定规则的排位赛，按月记录排名和积分，球场每 30 分钟轮换；Target Golf 按落靶得分，三次未中结束。来源：Super Mario Wiki（同上）。

可借鉴：每日挑战（固定种子）、月度排位、落点挑战。

### 9.5 其他细节

- Advance Tour 的练习模式可以调风速和旗位，可借鉴为练习模式选项。
- World Tour 的 AI 对手按收集进度解锁更高难度，可借鉴为对手难度档位。

## 10. 调研结论对应的设计增补（M3、M6）

- **剧情**：巡回赛三站，每站一位对手加一场 Boss 洞（强风、移动障碍等特殊规则），配球童短对话；通关解锁下一站。
- **勋章**：每洞 1 到 3 星；徽章墙 20 枚以上，分铜、银、金三级；徽章解锁隐藏球场、球皮和道具。
- **收集**：每洞一个隐藏收集物，集齐解锁特殊球皮。
- **彩蛋**：花丛、鸟群、鸭子等小动物互动；特定日期或连续操作触发的隐藏效果；一杆进洞的特殊演出。
- **竞技**：每日挑战、月度排位、落点挑战。
- **练习**：可调风速与旗位的练习模式。
