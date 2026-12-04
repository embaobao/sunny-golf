# 架构说明

## 模块

| 模块 | 文件 | 职责 |
| --- | --- | --- |
| Config | `apps/game/src/config.ts` | 客户端可调参数：输入、相机、渲染、配色 |
| Utils | `packages/core/src/utils.ts` | 数学工具、带种子的随机数，客户端直接具名导入 |
| GameState | `apps/game/src/state.ts` | 有限状态机 |
| CourseBuilder | `packages/core/src/course-model.ts`、`apps/game/src/course/meshes.ts` | `course-model.ts` 纯数据模型（高度、地面类型、坡度、树）；`meshes.ts` 网格与材质 |
| SceneManager | `apps/game/src/scene.ts` | 渲染器、场景、光照、天空、云、远山 |
| BallPhysics | `packages/core/src/physics.ts` | 固定步长积分、弹跳、滚动、落水、出界、进洞、预览模拟 |
| Effects | `apps/game/src/effects.ts` | 粒子与扩散光环 |
| AimGuide | `apps/game/src/aim.ts` | 方向指示线、弹道预览、落点标记 |
| CameraController | `apps/game/src/camera.ts` | 跟随、俯视、菜单环绕、进洞环绕 |
| InputController | `apps/game/src/input.ts` | 触摸、鼠标、键盘，多点触控保护 |
| UIManager | `apps/game/src/ui/**` | HUD、提示、面板、力度条；对外接口与 1.0 一致 |
| 界面组件 | `apps/game/src/ui/components/**` | HUD 与五个面板的原生组件，运行时创建 DOM |
| 组件库 | `packages/ui/src/**` | 工厂函数组件、设计令牌与状态容器，不依赖 core 与 levels |
| AudioManager | `apps/game/src/audio.ts` | Web Audio 合成音效 |
| Game | `apps/game/src/game.ts` | 主循环、流程调度、计分 |
| RenderPipeline | `apps/game/src/render-pipeline.ts` | 渲染管线：直出 / 调色 / 泛光，离屏缓冲与多重采样 |
| perf-core | `apps/game/src/perf-core.ts` | 画质档位链、自动降档、地址栏参数与起始档位的纯逻辑（可在 Bun 里单测） |
| Quality | `apps/game/src/quality.ts` | 画质档位的接线：设备能力、渲染管线、每帧帧时间、降档提示 |
| Perf | `apps/game/src/perf.ts` | 帧率浮层（`?fps=1`） |
| 关卡数据 | `packages/levels/src/*.json` | 三个球场包，浏览器产物只带数据、不带校验器 |

## 界面层

界面分三层，`UIManager` 的对外接口与 1.0 完全一致，`game.ts` 只调用它，不关心界面怎么实现。

- **低频状态**（面板开关、球杆、提示、视角、音量、成绩面板数据）写进 `apps/game/src/ui/store.ts` 的 store（zustand vanilla + 按切片订阅的 `watch`）。组件用 `store.watch(选择器, 回调)` 订阅自己关心的切片，只改自己的 DOM 节点，没有虚拟 DOM，也没有重渲染。
- **高频数值**（距洞距离每帧更新、力度与蓄力橡皮筋每次拖动更新、本洞与总计杆数）走 `apps/game/src/ui/hot.ts` 的 hot 通道。组件注册接收器后直接写节点文本、样式或属性；值没变就不碰 DOM。
- **启动画面**保持静态 DOM（脚本加载前就要显示），由 `apps/game/src/ui/boot.ts` 直接操作，不进组件。

样式全部来自 Tailwind 工具类与 `packages/ui/src/styles.css` 里的设计令牌：颜色、圆角、阴影、文字阴影、动效与字体都在那里定义，组件里不写零散的十六进制颜色。

`packages/ui` 提供工厂函数组件（`createButton`、`createPanel`、`createScreen`、`createProgress` 等）与设计令牌，不引入 React / Vue / Radix 与图标库；`@sunny-golf/ui` 不依赖 `@sunny-golf/core` 与 `@sunny-golf/levels`。

## 依赖方向

`apps/game` → `@sunny-golf/ui`（组件库）。

`apps/game` → `@sunny-golf/levels` → `@sunny-golf/core`。

`packages/core` 不依赖任何工作区包，也**不得引用 DOM 或 three.js**：物理与地形因此可以在 Bun 里直接运行，关卡校验器与将来的服务端成绩校验共用同一份代码。反过来，`packages/levels` 只在 Node 侧引入 zod 做 schema 校验（`packages/levels/src/validate.ts`，通过 `@sunny-golf/core/level-schema` 子路径导出），浏览器产物不带 zod。

## 主循环

`requestAnimationFrame` 驱动，带 delta time 上限保护。物理用 1/120 秒固定步长加累加器，渲染按帧插值，两者解耦。

## 状态机

boot → menu → aiming → charging → ballFlying → ballRolling →（penalty）→ holed → holeSummary → nextHole → gameOver。非法迁移被拒绝，例如飞行中不能选杆。

## 构建

`apps/game/vite.config.ts` 用 Vite 8 把 `apps/game/src/main.ts` 与 three 打成一个包，再由 `vite-plugin-singlefile` 把 JS 与 CSS 内联进 `apps/game/index.html` 模板，产出单文件 `apps/game/dist/index.html`。产物里不允许出现外部脚本或样式引用。Tailwind CSS 4 通过 `@tailwindcss/vite` 插件接入，入口是 `apps/game/src/styles.css`。

## 类型

四个包都是严格模式 TypeScript（`tsconfig.base.json`）：`strict`、`verbatimModuleSyntax`、`noUnusedLocals`、`noUnusedParameters`。类型标注只影响编译期，不改变运行时行为，浏览器产物大小与 1.0 保持一致。

## 渲染管线与画质档位

`RenderPipeline` 包住 `WebGLRenderer`：直出（off）直接渲染到画布，与 1.0 完全一致；调色（grade）把场景画进带多重采样抗锯齿的离屏缓冲，再做饱和度与暗角；泛光（bloom）在调色前加一层泛光，不支持半浮点渲染目标的设备自动回退到调色。离屏缓冲与各个通道在第一次用到后期处理时才创建。一帧可能包含多个通道，绘制统计由管线手动清零。

画质档位是一条链：泛光 → 调色 → 直出 → 直出 ×0.75 → 直出 ×0.5。起始档位由 `perf-core.ts` 的 `initialLevel()` 按设备能力选（内存 ≤ 2 GB 或核心 ≤ 2 → 直出，移动端 → 调色，桌面端内存或核心 ≥ 8 → 泛光）。`createAutoQuality()` 每帧收一个帧时间：连续 90 帧慢于 22 ms 降一档；降档后观察 240 帧，平均帧时间没降到原来的 92% 以下就退回上一档并锁定（瓶颈不在画质）；超过 250 ms 的帧（切后台）不计入。`Quality` 负责接线：读地址栏参数、初始化管线、每帧把帧时间交给降档器、降档时提示玩家。指定 `?post=` 或 `?scale=` 时关闭自动降档。

判定逻辑与渲染、DOM 完全隔离，所以 `apps/game/tests/perf-core.test.ts` 能在 Bun 里直接测。`?fps=1` 打开帧率浮层，显示帧率、帧时间、后期档位、像素比与绘制调用。
