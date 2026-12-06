# 架构说明

## 模块

| 模块 | 文件 | 职责 |
| --- | --- | --- |
| Config | `apps/game/src/config.ts` | 客户端可调参数：输入、相机、渲染、配色 |
| Utils | `packages/core/src/utils.ts` | 数学工具、带种子的随机数，客户端直接具名导入 |
| GameState | `apps/game/src/state.ts` | 有限状态机 |
| 地区 | `apps/game/src/regions.ts` | 地区 = 球场包：从 `LEVEL_PACKS` 展开出六个地区（id、名字、洞数、主题色、巡回起始下标），地区选择屏与地区成绩都从这份清单来 |
| CourseBuilder | `packages/core/src/course-model.ts`、`apps/game/src/course/meshes.ts` | `course-model.ts` 纯数据模型（高度、地面类型、坡度、树）；`meshes.ts` 网格与材质，按主题取调色板与光照 |
| 主题 | `apps/game/src/course/themes/**` | 一套主题 = 配色、光照、雾、水体、树与点缀物的参数表。`getTheme(id)` 按主题取值；`meadow` 的每个值都引用 `Config` 里的同名常量（与 1.0 逐位一致），其余主题各自一份。主题只放数据，不放逻辑 |
| 植被 | `apps/game/src/course/vegetation.ts` | 程序化建模库：按主题给树建模，全部用 `InstancedMesh`。松树与圆冠树沿用 1.0 的几何参数与 HSL 偏移；另有仙人掌、岩石、樱花与枫树、覆雪松树、枯树（枯树是纯装饰、没有碰撞，只放在出界区） |
| 点缀物 | `apps/game/src/course/decor.ts`、`apps/game/src/course/placement.ts` | 草丛、花与灌木：位置由 `createRng(def.seed ^ 常量)` 派生；草丛与花落在长草与出界区，灌木没有碰撞、只放在出界区；菜单状态隐藏。`placement.ts` 是「沿球道取点」的纯计算，植被与点缀物共用 |
| 地标 | `packages/core/src/landmarks.ts`、`apps/game/src/course/landmarks.ts` | 类型按地区取（六个地区六种），位置由 `createRng(def.seed ^ 常量)` 推导并严格落在界外（`surfaceAt === "ob"`）；只做外观，风车叶片转动、灯塔灯室发光，静态部分合并成一个带顶点色的网格 |
| 环境粒子 | `apps/game/src/course/particles.ts` | 按主题分配：meadow 浮尘、desert 沙尘、sakura 花瓣与枫叶、snow 飘雪；每类一个 `InstancedMesh`，数量乘画质预算，菜单状态隐藏 |
| SceneManager | `apps/game/src/scene.ts` | 渲染器、场景、光照、天空、云、远山、实时阴影 |
| BallPhysics | `packages/core/src/physics.ts` | 固定步长积分、弹跳、滚动、落水、出界、进洞、预览模拟 |
| Effects | `apps/game/src/effects.ts` | 粒子与扩散光环 |
| feel-core | `apps/game/src/feel-core.ts` | 手感与反馈的纯函数：挥杆角度与时长、命中停顿、镜头后拉与视场角、震动创伤值、慢动作目标、振动时长 |
| Haptics | `apps/game/src/haptics.ts` | 振动反馈：能力探测、开关、按类别播放与间隔限制 |
| Settings | `apps/game/src/settings.ts` | 玩家设置的读写与启动应用：音效、振动、镜头震动、预览含风 |
| 档案与奖励 | `packages/core/src/progress.ts`、`apps/game/src/profile.ts` | 星级、金币、连击、能量与道具库存的规则在 core；`localStorage` 的读写与坏档清洗在 game |
| 小动物 | `apps/game/src/course/animals-layout.ts`、`apps/game/src/course/animals.ts` | 鸭、兔、松鼠、鸟、蝴蝶：布局由洞的种子派生，每个物种一个 `InstancedMesh`；不参与物理 |
| 道具与能量 | `apps/game/src/items.ts` | 超级击球、磁力进洞、瞄准镜的待发状态与重打快照；规则（能量怎么来、兑换价、库存上限）在 core |
| 关卡求解 | `packages/levels/src/solver.ts`、`packages/levels/src/cli/check-levels.ts` | 带回溯与搜索预算的自动求解，输出建议标准杆、难度与搜索节点数 |
| ClubModel | `apps/game/src/club.ts` | 程序化球杆：后拉、下挥、随挥、淡出 |
| Trail | `apps/game/src/trail.ts` | 飞行拖尾丝带 |
| SpeedLines | `apps/game/src/speed-lines.ts` | 速度线 |
| Confetti | `apps/game/src/confetti.ts` | 进洞彩带 |
| Wind | `apps/game/src/wind.ts`、`ui/components/wind-pill.ts` | 环境风粒子与风标（只在开局后显示）；风对球的作用在 `BallPhysics` 与 `CourseBuilder` 里 |
| AimGuide | `apps/game/src/aim.ts` | 方向指示线、弹道预览、落点标记 |
| CameraController | `apps/game/src/camera.ts` | 跟随、俯视、菜单环绕、进洞环绕 |
| InputController | `apps/game/src/input.ts` | 触摸、鼠标、键盘，多点触控保护 |
| UIManager | `apps/game/src/ui/**` | HUD、提示、面板、力度条；对外接口与 1.0 一致 |
| 界面组件 | `apps/game/src/ui/components/**` | HUD 与七个面板的原生组件（开始 / 暂停 / 玩法说明 / 单洞结算 / 总结算 / 地区选择 / 地区总结算），运行时创建 DOM |
| 组件库 | `packages/ui/src/**` | 工厂函数组件、设计令牌与状态容器，不依赖 core 与 levels |
| AudioManager | `apps/game/src/audio.ts` | Web Audio 合成音效 |
| Game | `apps/game/src/game.ts` | 主循环、流程调度、计分 |
| RenderPipeline | `apps/game/src/render-pipeline.ts` | 渲染管线：直出 / 调色 / 泛光，离屏缓冲与多重采样 |
| perf-core | `apps/game/src/perf-core.ts` | 画质档位链、自动降档、地址栏参数与起始档位的纯逻辑（可在 Bun 里单测） |
| Quality | `apps/game/src/quality.ts` | 画质档位的接线：设备能力、渲染管线、每帧帧时间、降档提示 |
| Perf | `apps/game/src/perf.ts` | 帧率浮层（`?fps=1`） |
| 关卡数据 | `packages/levels/src/*.json` | 六个球场包共十八洞，浏览器产物只带数据、不带校验器与求解器。`flattenPacks()` 把球场包展开成洞，并合并主题（洞自身 → 包 → meadow），运行时与关卡校验用同一份展开结果 |

## 主题系统与建模库

主题是「一套场景参数」：`apps/game/src/course/themes/` 下每个主题一份参数表（调色板、光照、雾、水体材质、树的造型、点缀物配色），`getTheme(id)` 按 id 取。

- **数据流**：关卡数据（球场包的 `theme` → 洞的 `theme`）→ `packages/levels` 的 `flattenPacks()` 合并出生效主题 → 球场模型带上主题 → `meshes.ts` 按主题建场，`scene.ts` 的 `setTheme()` 按主题换天空、雾、光照与远景。
- **模块边界**：`themes/` 只放参数，不碰 three.js；`vegetation.ts` 与 `decor.ts` 负责建模，位置一律由种子派生（模拟过程不用 `Math.random`）；`meshes.ts` 只负责把参数组装成场景。
- **不变量**：`meadow` 是 1.0 的样子——它的每个颜色都直接引用 `Config` 里的同名常量，树的几何参数、层高与 HSL 偏移与 1.0 逐位一致。菜单渲染的是第 1 洞，所以菜单画面必须与 1.0 逐像素一致；新增的场景元素（点缀物）在菜单状态隐藏。

## 界面层

界面分三层，`UIManager` 的对外接口与 1.0 完全一致，`game.ts` 只调用它，不关心界面怎么实现。

- **低频状态**（面板开关、球杆、提示、视角、音量、成绩面板数据）写进 `apps/game/src/ui/store.ts` 的 store（zustand vanilla + 按切片订阅的 `watch`）。组件用 `store.watch(选择器, 回调)` 订阅自己关心的切片，只改自己的 DOM 节点，没有虚拟 DOM，也没有重渲染。
- **高频数值**（距洞距离每帧更新、力度与蓄力橡皮筋每次拖动更新、本洞与总计杆数）走 `apps/game/src/ui/hot.ts` 的 hot 通道。组件注册接收器后直接写节点文本、样式或属性；值没变就不碰 DOM。
- **启动画面**保持静态 DOM（脚本加载前就要显示），由 `apps/game/src/ui/boot.ts` 直接操作，不进组件。
- **地区选择屏**是盖在菜单画面上的一层界面：菜单画的还是第 1 洞，相机、风粒子、小动物与点缀物都按菜单状态处理（`regionSelect` 与 `menu` 一样），所以菜单的渲染基线逐像素不变。卡片节点只建一次，数据变了只改文字；卡片区在矮屏上自己滚动，标题与页脚始终看得见。

样式全部来自 Tailwind 工具类与 `packages/ui/src/styles.css` 里的设计令牌：颜色、圆角、阴影、文字阴影、动效与字体都在那里定义，组件里不写零散的十六进制颜色。

`packages/ui` 提供工厂函数组件（`createButton`、`createPanel`、`createScreen`、`createProgress` 等）与设计令牌，不引入 React / Vue / Radix 与图标库；`@sunny-golf/ui` 不依赖 `@sunny-golf/core` 与 `@sunny-golf/levels`。

## 依赖方向

`apps/game` → `@sunny-golf/ui`（组件库）。

`apps/game` → `@sunny-golf/levels` → `@sunny-golf/core`。

`packages/core` 不依赖任何工作区包，也**不得引用 DOM 或 three.js**：物理与地形因此可以在 Bun 里直接运行，关卡校验器与将来的服务端成绩校验共用同一份代码。反过来，`packages/levels` 只在 Node 侧引入 zod 做 schema 校验（`packages/levels/src/validate.ts`，通过 `@sunny-golf/core/level-schema` 子路径导出），浏览器产物不带 zod。

## 主循环

`requestAnimationFrame` 驱动，带 delta time 上限保护。物理用 1/120 秒固定步长加累加器，渲染按帧插值，两者解耦。

每帧分真实时间与游戏时间两条线（见 ADR 0004）：命中停顿与慢动作只缩放游戏时间，镜头、球杆动画与冲击环走真实时间。

## 状态机

boot → menu → regionSelect → aiming → charging → ballFlying → ballRolling →（penalty）→ holed → holeSummary → nextHole →（一个地区打完）gameOver → regionSelect | aiming。非法迁移被拒绝，例如飞行中不能选杆；暂停面板的「重新开始」走 aiming → nextHole → aiming（重打当前地区），不用 force 跳状态。

## 构建

`apps/game/vite.config.ts` 用 Vite 8 把 `apps/game/src/main.ts` 与 three 打成一个包，再由 `vite-plugin-singlefile` 把 JS 与 CSS 内联进 `apps/game/index.html` 模板，产出单文件 `apps/game/dist/index.html`。产物里不允许出现外部脚本或样式引用。Tailwind CSS 4 通过 `@tailwindcss/vite` 插件接入，入口是 `apps/game/src/styles.css`。

## 类型

四个包都是严格模式 TypeScript（`tsconfig.base.json`）：`strict`、`verbatimModuleSyntax`、`noUnusedLocals`、`noUnusedParameters`。类型标注只影响编译期，不改变运行时行为，浏览器产物大小与 1.0 保持一致。

## 渲染管线与画质档位

`RenderPipeline` 包住 `WebGLRenderer`：直出（off）直接渲染到画布，与 1.0 完全一致；调色（grade）把场景画进带多重采样抗锯齿的离屏缓冲，再做饱和度与暗角；泛光（bloom）在调色前加一层泛光，不支持半浮点渲染目标的设备自动回退到调色。离屏缓冲与各个通道在第一次用到后期处理时才创建。一帧可能包含多个通道，绘制统计由管线手动清零。

画质档位是一条链：泛光 → 调色 → 直出 → 直出 ×0.75 → 直出 ×0.5。起始档位由 `perf-core.ts` 的 `initialLevel()` 按设备能力选（内存 ≤ 2 GB 或核心 ≤ 2 → 直出，移动端 → 调色，桌面端内存或核心 ≥ 8 → 泛光）。`createAutoQuality()` 每帧收一个帧时间：连续 90 帧慢于 22 ms 降一档；降档后观察 240 帧，平均帧时间没降到原来的 92% 以下就退回上一档并锁定（瓶颈不在画质）；超过 250 ms 的帧（切后台）不计入。`Quality` 负责接线：读地址栏参数、初始化管线、每帧把帧时间交给降档器、降档时提示玩家。指定 `?post=` 或 `?scale=` 时关闭自动降档。

判定逻辑与渲染、DOM 完全隔离，所以 `apps/game/tests/perf-core.test.ts` 能在 Bun 里直接测。`?fps=1` 打开帧率浮层，显示帧率、帧时间、后期档位、像素比与绘制调用。

档位链每级还带一个特效预算 `fx`（1.0 / 1.0 / 0.8 / 0.6 / 0.4），降档时粒子、速度线、风粒子与彩带的数量按预算缩减；点缀物（草丛、花、灌木）的密度另有一个 `decor` 预算。

### 画质档位设置（自动 / 高 / 中 / 低）

暂停面板里可以选画质，存进 `sunny-golf-3d.settings.v1`（逐字段校验，旧档没有这个字段就用默认值「自动」）：

| 档位 | 后期 | 分辨率 | 特效预算 | 点缀密度 | 实时阴影 |
| --- | --- | --- | --- | --- | --- |
| 自动 | 沿用上面的降档链 | — | — | — | 关 |
| 高 | 泛光 | 100% | 1.0 | 1.0 | 开（只在对局中） |
| 中 | 调色 | 100% | 1.0 | 1.0 | 关 |
| 低 | 直出 | 75% | 0.6 | 0.5 | 关 |

地址栏的 `?post=` `?scale=` `?auto=` `?fps=` 仍然优先于设置里的档位；`Quality.setTier(tier)` 是公开 API，切换时立即生效且**不写设置**（截图脚本用它切档位，不落盘、不污染存档）。

### 实时阴影

实时阴影只影响树与地标（球仍用假阴影），且只在对局中开启。阴影贴图在初始化时就开着（`renderer.shadowMap.enabled = true`），开关靠 `sun.shadow.intensity` 在 0 与 1 之间切换：`shadow.intensity` 每帧上传成 uniform，着色器的 `getShadow()` 返回 `mix(1.0, shadow, shadowIntensity)`，强度为 0 时结果精确是 1.0。**这样开关不会重编译着色器**——真去改 `shadowMap.enabled` 会让所有材质换 define，切换那一帧会卡一下。

关的时候另外把 `renderer.shadowMap.autoUpdate` 关掉，阴影贴图那一趟就不渲染了。开着的时候阴影相机跟着注视点走（正交范围 ±58 米，1024×1024），树与地标的 `castShadow` 打开、地形的 `receiveShadow` 打开；假树影（`buildTreeShadows` 的柔和圆片）在实时阴影开启时隐藏，两者重叠会发黑。

## 手感与动态反馈

每帧的时间分两条线（见 ADR 0004）：真实时间给镜头、球杆动画与冲击环，游戏时间给物理、定时器、球、粒子与其余特效。命中停顿期间游戏时间为 0，世界冻结但继续渲染；慢动作只缩放游戏时间，物理步长不变，所以停球点与帧率无关。

| 环节 | 模块 | 做法 |
| --- | --- | --- |
| 拉弓 | `ui/components/aim-overlay.ts`、`club.ts`、`camera.ts` | 屏幕上的刻度环与功率弧每次拖动只写两个属性；球杆后拉角跟随力度（带阻尼），镜头后拉并拉宽视场角 |
| 击球瞬间 | `game.ts`、`effects.ts`、`camera.ts` | 松手后先下挥（至少渲染 2 帧），接触时给球初速度、命中停顿、冲击环、镜头震动、振动与音效；停顿结束的那一帧球杆进入随挥 |
| 振动 | `haptics.ts` | 蓄力每跨一档、击球、落地、撞树、落水、出界、进洞各有时长；设备不支持时自动降级 |
| 动态 | `trail.ts`、`speed-lines.ts`、`effects.ts`、`confetti.ts`、`wind.ts`、`course/particles.ts` | 飞行拖尾丝带、速度线、按地表变化的落地粒子（草屑 / 沙尘 / 水）、进洞彩带与慢动作、环境风粒子、按主题的环境粒子（花瓣 / 枫叶 / 雪 / 沙尘 / 浮尘） |
| 设置 | `settings.ts`、`ui/components/pause-screen.ts` | 音效 / 振动 / 镜头震动 / 预览含风四个开关与画质档位（自动 / 高 / 中 / 低），持久化到 `localStorage` |

手感数值集中在 `feel-core.ts` 的纯函数里（`Config.FEEL` 提供参数），特效数量乘画质档位的 `fx` 预算。菜单状态下不显示球杆、拖尾、速度线、彩带、风粒子、地标与环境粒子，实时阴影也不开——菜单画面必须与 1.0 逐像素一致。
