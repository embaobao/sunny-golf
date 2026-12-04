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
| UIManager | `apps/game/src/ui.ts` | HUD、提示、面板、力度条 |
| AudioManager | `apps/game/src/audio.ts` | Web Audio 合成音效 |
| Game | `apps/game/src/game.ts` | 主循环、流程调度、计分 |
| 关卡数据 | `packages/levels/src/*.json` | 三个球场包，浏览器产物只带数据、不带校验器 |

## 依赖方向

`apps/game` → `@sunny-golf/levels` → `@sunny-golf/core`。

`packages/core` 不依赖任何工作区包，也**不得引用 DOM 或 three.js**：物理与地形因此可以在 Bun 里直接运行，关卡校验器与将来的服务端成绩校验共用同一份代码。反过来，`packages/levels` 只在 Node 侧引入 zod 做 schema 校验（`packages/levels/src/validate.ts`，通过 `@sunny-golf/core/level-schema` 子路径导出），浏览器产物不带 zod。

## 主循环

`requestAnimationFrame` 驱动，带 delta time 上限保护。物理用 1/120 秒固定步长加累加器，渲染按帧插值，两者解耦。

## 状态机

boot → menu → aiming → charging → ballFlying → ballRolling →（penalty）→ holed → holeSummary → nextHole → gameOver。非法迁移被拒绝，例如飞行中不能选杆。

## 构建

`apps/game/scripts/build.ts` 用 `Bun.build` 把 `apps/game/src/main.ts` 与 three 打成一个 IIFE，再把 CSS 与 JS 内联进 `apps/game/src/index.html` 模板，产出单文件 `apps/game/dist/index.html`。产物里不允许出现外部脚本或样式引用。

## 类型

三个包都是严格模式 TypeScript（`tsconfig.base.json`）：`strict`、`verbatimModuleSyntax`、`noUnusedLocals`、`noUnusedParameters`。类型标注只影响编译期，不改变运行时行为，浏览器产物大小与 1.0 保持一致。
