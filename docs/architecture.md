# 架构说明

## 模块

| 模块 | 文件 | 职责 |
| --- | --- | --- |
| Config | `src/config.js` | 全部可调参数：物理、地面、球杆、输入、相机、规则 |
| Utils | `src/utils.js` | 数学工具、带种子的随机数 |
| GameState | `src/state.js` | 有限状态机 |
| CourseBuilder | `src/course/` | `model.js` 纯数据模型（高度、地面类型、坡度、树）；`meshes.js` 网格与材质 |
| SceneManager | `src/scene.js` | 渲染器、场景、光照、天空、云、远山 |
| BallPhysics | `src/physics/` | 固定步长积分、弹跳、滚动、落水、出界、进洞、预览模拟 |
| Effects | `src/effects.js` | 粒子与扩散光环 |
| AimGuide | `src/aim.js` | 方向指示线、弹道预览、落点标记 |
| CameraController | `src/camera.js` | 跟随、俯视、菜单环绕、进洞环绕 |
| InputController | `src/input.js` | 触摸、鼠标、键盘，多点触控保护 |
| UIManager | `src/ui.js` | HUD、提示、面板、力度条 |
| AudioManager | `src/audio.js` | Web Audio 合成音效 |
| Game | `src/game.js` | 主循环、流程调度、计分 |

## 依赖方向

`Config` 与 `Utils` 在最底层；`GameState` 只依赖它们；其余模块依赖这三者；`Game` 依赖全部模块。物理与地形不依赖 DOM 和 three.js，因此可以在 Bun 里直接运行，关卡校验器与将来的服务端成绩校验共用同一份代码。

## 主循环

`requestAnimationFrame` 驱动，带 delta time 上限保护。物理用 1/120 秒固定步长加累加器，渲染按帧插值，两者解耦。

## 状态机

boot → menu → aiming → charging → ballFlying → ballRolling →（penalty）→ holed → holeSummary → nextHole → gameOver。非法迁移被拒绝，例如飞行中不能选杆。

## 构建

`tools/build.mjs` 用 `Bun.build` 把 `src/main.js` 与 three 打成一个 IIFE，再把 CSS 与 JS 内联进 `src/index.html` 模板，产出单文件 `public/index.html`。产物里不允许出现外部脚本或样式引用。
