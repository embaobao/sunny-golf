# M2b 手感与动态反馈 · 设计与实施计划

日期：2026-12-05　状态：已确认，进入实施　前置：M2a（已部署）

## 0. 范围

| 能力 | 内容 |
| --- | --- |
| 振动 | 击球、落地、撞树、落水、出界、进洞、蓄力刻度；`navigator.vibrate` 不可用时自动降级；设置里可关 |
| 拉弓 | 屏幕弹弓指示器（锚点、拉伸线、刻度环）、程序化球杆后拉动画、镜头随力度后拉并改变视场角 |
| 击球瞬间 | 挥杆动画、冲击环、命中停顿约 60 ms、镜头震动 |
| 动态 | 飞行拖尾、速度线、按地面类型变化的落地粒子、进洞慢动作与彩带、风粒子 |
| 设置 | 暂停面板里的「音效 / 振动 / 镜头震动」开关，持久化到 localStorage |
| 画质 | 特效预算随画质档位缩放 |

不在本里程碑：风对球的影响（M3）、天气粒子（M4）、球杆属性（M3）。风粒子现在只是环境氛围，用固定风向，M3 再接到真实风矢量。

## 1. 现状与接入点

已核对的现状（行号以 `9ad4313` 为准）：

- 主循环 `game.ts:482-545`：`frame(now)` → `update(dt)` → 渲染。`update` 里 `time += dt`、`runTimers(dt)`、固定步长物理、渲染插值、`updateBallView`、`updateAim`、`CameraController.update`、`AimGuide.update`、`Effects.update`、`course.update`、`SceneManager.update`。**所有系统共用同一份 `dt`，没有时间缩放，也没有停顿**。
- 击球：`aimEnd()` → `hit()`（`game.ts:816-834`）立即给球初速度并切到飞行 / 滚动。
- 物理事件：`handlePhysicsEvents()`（`game.ts:838-871`），8 种事件 `tree / holed / lipOut / water / ob / land / bounce / stopped`，字段 `type,x,y,z,surface,speed`。
- 落地：`onGroundHit()`（`game.ts:879-890`）已有按地表分色的 `burstGround()`；落水 `onPenalty("water")`；进洞 `onHoled()` 排了 `after(2.2, finishHoled)`。
- 镜头：`camera.ts:94-170` `computeTargets()` 分状态算目标位姿，`update()` 做指数平滑；**没有视场角接口，没有震动**。视场角只在 `scene.ts` 的 `resize()` 里按横竖屏设定。
- 特效：`effects.ts` 一个 `THREE.Points`（480 粒子，`Math.random`）+ 6 个光环；**没有拖尾、速度线、彩带、风粒子**。
- 界面：没有设置界面，静音是 HUD 图标按钮；`ui/hot.ts` 是高频通道（直接写 DOM）；`ui/store.ts` 是低频状态；`packages/ui` 已有 `createSwitch`（`role="switch"`）但未被游戏使用。
- 没有球杆模型。

## 2. 时间模型（贯穿全部任务）

`update(dt)` 里区分两种时间：

```ts
const realDt = dt;                               // 真实帧时间
if (hitStop > 0) hitStop = Math.max(0, hitStop - realDt);
const simDt = hitStop > 0 ? 0 : realDt * timeScale;   // 游戏时间
```

| 用真实时间 `realDt` | 用游戏时间 `simDt` |
| --- | --- |
| 镜头（平滑、后拉、震动） | 物理累加器、`time`、`runTimers` |
| 球杆动画 | 球的表现（滚动、阴影、进洞动画） |
| 冲击环的扩散 | 粒子、拖尾、速度线、彩带、风粒子 |
| 慢动作的计时与平滑 | 旗面、云、瞄准预览动画 |

规则：

- **命中停顿**：`hitStop > 0` 时 `simDt = 0`，世界冻结但继续渲染；镜头震动与冲击环照常运动。
- **慢动作**：`timeScale` 在 1 与 `FEEL.slowmoScale` 之间平滑；只缩放 `simDt`，物理步长仍是 1/120 s，所以**结果与帧率、缩放无关**（`test:parity` 必须继续通过）。
- `timers`（`after()`）走游戏时间，暂停与停顿期间不流逝。
- `frame()` 里 `frozen || paused` 时直接返回的行为不变。

## 3. 纯函数层 `apps/game/src/feel-core.ts`

不依赖 DOM 与 Three，供单元测试与运行时共用（与 M2a 的 `perf-core.ts` 同样的分层）：

```ts
export function backswingAngle(power: number, putter: boolean): number;        // 后拉角（弧度）
export function followThroughAngle(power: number, putter: boolean): number;   // 随挥角（弧度）
export function swingDownDuration(power: number, putter: boolean): number;     // 下挥时长（秒）
export function hitStopDuration(power: number, putter: boolean): number;       // 命中停顿（秒）
export function easeInSwing(k: number): number;   // 下挥：k∈[0,1] → 0..1，加速
export function easeOutSwing(k: number): number;  // 随挥：减速
export function pullBack(power: number): number;  // 0..1 → 镜头距离倍率 1..1+pullBackDistance
export function pullHeight(power: number): number;
export function pullFov(baseFov: number, power: number): number;               // 视场角（度）
export function traumaForHit(power: number): number;                           // 0..1
export function slowmoTarget(dist: number, speed: number, onGreen: boolean, budget: number): number;
export function hapticDuration(kind: HapticKind, strength: number): number;     // 0 表示不振动
export function vibrateSupported(nav: { vibrate?: unknown } | undefined): boolean;
```

参考取值（写进 `config.ts` 的 `FEEL`，实现可微调，但要在测试里固化）：

| 项 | 取值 |
| --- | --- |
| 后拉角（高抛 / 推杆） | `lerp(20°, 125°, power^0.8)` / `lerp(6°, 28°, power)` |
| 下挥时长 | `lerp(0.020, 0.036, power)` 秒，推杆 0.020 秒；至少渲染 2 帧 |
| 命中停顿 | `lerp(0.030, 0.065, power)` 秒，推杆 0.030 秒 |
| 随挥 | 0.32 秒，角度为后拉角的 0.6 倍（推杆 0.35 倍） |
| 镜头后拉 | 距离 ×`(1 + 0.20·power)`，高度 ×`(1 + 0.10·power)` |
| 视场角 | `base + 8°·power`，平滑系数 10 |
| 震动 | 击球 `0.3 + 0.45·power`；落地 `0.12 + 0.25·strength`（速度 > 8 才触发）；撞树 0.3；落水 / 出界 0.35；进洞 0.12；衰减 1.8 / 秒 |
| 慢动作 | 0.35 倍；果岭上距洞 < 1.5 m 且速度 0.05–5 m/s 时触发；每杆最多 2.4 秒真实时间；平滑系数 12 |
| 振动时长 | 刻度 6 ms；击球 10–26 ms；推杆 9 ms；落地 6–14 ms（strength < 0.25 不振）；撞树 14 ms；落水 110 ms；出界 150 ms；进洞 `[28, 60, 28, 60, 70]` |

## 4. 振动 `apps/game/src/haptics.ts`

```ts
export type HapticKind = "tick" | "hit" | "putt" | "land" | "tree" | "water" | "ob" | "holed";
export type VibrateFn = (pattern: number | readonly number[]) => boolean;

export const Haptics = {
  /** 注入振动实现（测试用）；不注入时用 navigator.vibrate */
  setVibrate(fn: VibrateFn | null): void;
  readonly supported: boolean;      // 能力探测，惰性求值
  setEnabled(on: boolean): void;
  readonly enabled: boolean;
  play(kind: HapticKind, strength?: number): void;
};
```

- 能力探测：`typeof navigator !== "undefined" && typeof navigator.vibrate === "function"`。iOS Safari 没有 `vibrate`，自动降级为画面与音效（震动、冲击环、音效仍在），不报错。
- `play` 内部：`!enabled || !supported` 直接返回；`holed` 用静态数组，其余用 `hapticDuration()`；同一类别的最小间隔 30 ms，避免连续弹跳叠加；调用包 `try/catch`。
- **零分配**：不创建数组、闭包或对象字面量。
- 调用点：`aimMove` 力度每跨过 25 / 50 / 75 / 100% 一档（只在上行时）；接触瞬间；`onGroundHit`（速度 > 4）；撞树；落水；出界；进洞。

## 5. 设置 `apps/game/src/settings.ts`

- 键 `sunny-golf-3d.settings.v1`，JSON：`{ muted, vibration, shake }`，默认全开（`muted: false`）。读写包 `try/catch`（隐私模式）。
- 启动时加载并应用到 `AudioManager`、`Haptics`、`CameraController`、`UIManager`；每次切换立即保存。
- 界面状态 `ui/store.ts` 增加 `vibration`、`shake`、`vibrationSupported`；`UIHandlers` 增加 `onToggleVibration`、`onToggleShake`；`UIManager` 增加 `setVibration(on)`、`setShake(on)`。
- 暂停面板加入设置区：三行开关（音效 / 振动 / 镜头震动），用 `packages/ui` 的 `createSwitch`。设备不支持振动时，振动行禁用并标注「此设备不支持」。
- **布局红线**：844×390 横屏下暂停面板不能出现滚动条（`test:ui` 会检查）；必要时横屏改为两列。
- HUD 右上角的静音图标按钮保留。
- `prefers-reduced-motion: reduce` 时镜头震动幅度降到 30%，不需要开关。

## 6. 拉弓：屏幕弹弓指示器

`ui/components/aim-overlay.ts` 在现有锚点、拉伸线、拖动圆之外增加**刻度环**：

- 以锚点为圆心的刻度组：24 根短刻度（每 15°），25 / 50 / 75 / 100% 四档加长加亮。
- 刻度环外的一圈功率弧：`stroke-dasharray` 固定，`stroke-dashoffset` 随力度变化，颜色沿用现有热度色（`--color-sun` → `--color-heat-3` → `--color-flag`）。
- 每次拖动只多写 2 个属性（刻度组的 `transform`、弧的 `stroke-dashoffset`）；刻度本身是静态节点，不逐帧生成。
- `hot.bind("aim")` 回调保持零分配（不出现 `new`、箭头函数、对象 / 数组字面量、模板字符串、展开）。

## 7. 球杆 `apps/game/src/club.ts`

程序化模型，常驻场景（不属于任何球洞）：

- 局部坐标：杆头在原点，杆身沿 `+Y`（0.02–1.05 m），握把 0.78–1.05 m；杆面法线为 `+X`。
- 三种杆头（driver / iron / putter）共用一个组，按球杆切换可见性。
- 姿态每帧由 `feel-core` 的角度与下列几何算出，直接写 `group.matrix`（`matrixAutoUpdate = false`）：
  - 接触点 `H0 = 球心 − 方向·(球半径 + 杆头半厚 + 0.01)`；
  - 握点 `P = H0 + 上·0.98 − 方向·0.22 + 右·0.12`，挥杆期间固定；
  - 转轴 `a = normalize((H0 − P) × 后拉方向)`，后拉方向取 `−方向·0.8 + 上·0.2 + 右·0.3`，保证正角度向后上方运动；
  - 杆头 `H = P + rotate(H0 − P, a, θ)`；杆身方向 `s = normalize(P − H)`；杆面法线 `f = normalize(方向 − s·(方向·s))`；`matrix.makeBasis(f, s, f × s)` 后 `setPosition(H)`。
- 阶段：`0 待机 / 1 后拉（跟随力度，带阻尼）/ 2 下挥（`easeInSwing`，到 0 角度即接触）/ 3 随挥（`easeOutSwing`，真实时间）/ 4 淡出`。
- 只在蓄力与挥杆时可见：蓄力开始 0.12 秒淡入，随挥结束后 0.2 秒淡出；材质 `transparent` + `opacity`。
- 俯视视角下同样可见。

## 8. 击球瞬间

`aimEnd()` 不再直接 `hit()`，而是进入下挥阶段（状态仍是 `CHARGING`，`aim.active = false`，力度与方向锁定）：

1. 松手：隐藏橡皮筋，播放 `swing` 音效，球杆开始下挥。
2. 下挥时长到（且至少 2 帧）：调用 `hit()`：给球初速度、切状态、`hitStop = hitStopDuration()`、冲击环、镜头震动、振动、播放击球 / 推杆音效。力度 > 0.9 时加一次很淡的白闪（`rgba(255,255,255,0.16)`）。
3. 停顿期间：世界冻结，球杆停在接触姿态，冲击环扩散、镜头震动照常。
4. 停顿结束：球飞出，球杆随挥后淡出。

冲击环：接触点地面一圈白光（`1.2 + 2.2·power` 倍，0.35–0.6 秒），力度 > 0.55 再加一圈金色。光环池从 6 扩到 10。

镜头（`camera.ts`）：

- `CameraContext` 增加 `power`（蓄力时为力度，否则 0）。瞄准分支的距离与高度乘 `pullBack` / `pullHeight`。
- 新增视场角接口：基础视场角由 `SceneManager.resize()` 之后读入（`setBaseFov`），每帧 `fov = damp(fov, pullFov(base, power), 10, realDt)`，变化超过 0.01° 才写 `camera.fov` 并 `updateProjectionMatrix()`。`resetMotion()` 把视场角复位到基础值。
- 震动：`addTrauma(v)`；`update()` 末尾用 `trauma²` 乘两个正弦叠加的伪噪声，沿相机自身的右 / 上方向偏移（最大 0.22 m）并加一点滚转（最大 0.02 rad）；`trauma` 每秒衰减 1.8。**只改 `camera.position` / `rotation`，不污染平滑状态**。`setShakeEnabled(on)`。
- 特效的粒子尺寸依赖视场角（`Effects.resize`），所以 `Effects.update` 改为每帧按当前 `camera.fov` 与画布像素高度重算 `uScale`。

## 9. 动态效果

### 9.1 飞行拖尾 `apps/game/src/trail.ts`

- 环形缓冲 36 个采样点（`Float32Array`），只在球处于空中时采样：距上一个采样 > 0.3 m 或间隔 > 0.05 秒才记一个点。
- 丝带网格：每点 2 个顶点，法线方向 `normalize(切线 × 指向相机)`，宽度从尾端 0 渐变到头部 0.2 m；片元按到中线的距离做柔边，按采样年龄（寿命 0.5 秒）淡出。
- 头部顶点直接取球的当前位置，落地后停在最后一个空中采样点并自然淡出。
- `frustumCulled = false`，`depthWrite = false`，不可见时不更新。

### 9.2 速度线 `apps/game/src/speed-lines.ts`

- 18 条细长四边形，长轴沿速度方向，宽度方向朝相机。
- 球速 10–22 m/s 之间线性淡入；在球前方 8–14 m、半径 0.8–2.6 m 的圆柱内生成，被球越过后退到 6 m 以外再重生。
- 长度随速度变化（2–5 m），整体透明度不超过 0.35。

### 9.3 落地粒子按地表变化（`effects.ts` + `game.ts`）

粒子着色器增加「柔度」属性：草屑是清晰的小颗粒（柔度 0），沙尘是大而柔的团（柔度 1）。

| 地表 | 表现 |
| --- | --- |
| 果岭 / 球道 | 草屑：0.10–0.14 m 小颗粒，数量与速度成正比，低重力，寿命短 |
| 长草 | 更深色的草屑与少量土粒 |
| 沙坑 | 沙尘团 + 沙粒：柔度 1，低重力、高阻力、寿命 0.9–1.3 秒 |
| 水 | 水柱 + 水珠 + 三圈交错涟漪（现有两圈的基础上加一圈） |

同时把「每帧无条件上传 4 个属性缓冲」改成没有存活粒子时不上传。

### 9.4 进洞慢动作与彩带

- 慢动作：按第 3 节的参数在球接近洞杯时触发，`holed` 事件一到立即恢复到 1。
- 彩带 `apps/game/src/confetti.ts`：140 片 `InstancedMesh` 小四边形（`instanceColor`），从洞杯向上喷出（5–9 m/s，水平散布 2.5 m），重力 6、阻力 1.4，带翻转；寿命 2.2–3.2 秒；全部消失后停止更新矩阵。原有 `burstHole` 的彩色光点保留。
- 彩带、粒子、拖尾的随机数改用可设种子的 `createRng`（`Effects.reseed(n)`），测试可复现。

### 9.5 风粒子 `apps/game/src/wind.ts`

- 60 个柔和光点，在以镜头注视点为中心 40×12×40 m 的盒子里随风向漂移并循环，靠近盒子边缘淡出。
- 风向与风速固定（`FEEL.windAngle`、`FEEL.windSpeed`，带轻微阵风起伏），M3 接到真实风矢量。
- **只在开局后的对局状态显示，菜单状态不显示**（菜单画面是 1.0 的黄金基线，必须逐像素不变）。

## 10. 画质档位与特效预算

`perf-core.ts` 的画质档位链每级增加 `fx` 预算：`bloom 1.0 → grade 1.0 → off 0.8 → off×0.75 0.6 → off×0.5 0.4`。`Quality` 暴露 `fx`，降档时调用 `Effects.setBudget(fx)`；粒子数量、速度线条数、风粒子数、彩带片数都乘预算（至少 1）。同步更新 `perf-core.test.ts`。

## 11. 测试与验收

| 层级 | 内容 |
| --- | --- |
| 单元 | `tests/feel-core.test.ts`（纯函数取值与边界）、`tests/haptics.test.ts`（注入假 `vibrate`：能力探测、开关、各类别时长、间隔限制、不支持时不调用）、`tests/perf-core.test.ts`（档位含 `fx`） |
| 冒烟 | `tests/smoke.ts` 扩展：下挥后进入飞行 / 滚动；停顿期间球不动、停顿结束后球移动；暂停面板有 3 个开关并能切换；设置在刷新后保持 |
| 反馈 | 新增 `tests/feedback.ts`（`bun run test:feedback`）：用 `_debug` 冻结推进，断言力度 70% 时指示器 / 球杆 / 视场角到位、接触帧球不动、飞行中拖尾与速度线激活、沙坑落地有粒子、进洞有彩带且慢动作被触发；并把各阶段截图写到 `scratch/out/feedback/` 供人工查看 |
| 回归 | `test:parity`（停球点 ≤ 0.01 m）、`test:render`（菜单五个用例逐像素不变）、`test:ui`（四种视口）、`test:hot`（新代码零分配） |

全部通过后 `bun run ci` 退出码 0，再由主会话独立复核并部署。

## 12. 任务拆分与文件归属

| 任务 | 内容 | 新文件 | 修改 |
| --- | --- | --- | --- |
| A 振动与设置 | 第 4、5 节 | `haptics.ts`、`settings.ts`、`tests/haptics.test.ts` | `game.ts`、`ui/store.ts`、`ui/types.ts`、`ui/index.ts`、`ui/components/pause-screen.ts`、`tests/smoke.ts`、`package.json`（如有需要） |
| B 拉弓与击球瞬间 | 第 2、3、6、7、8 节 | `feel-core.ts`、`club.ts`、`tests/feel-core.test.ts` | `game.ts`、`camera.ts`、`effects.ts`、`config.ts`、`ui/components/aim-overlay.ts`、`tests/smoke.ts` |
| C 动态效果 | 第 9、10 节 | `trail.ts`、`speed-lines.ts`、`confetti.ts`、`wind.ts`、`tests/feedback.ts` | `effects.ts`、`game.ts`、`perf-core.ts`、`quality.ts`、`tests/perf-core.test.ts`、`package.json` |

每个任务结束时 `bun run ci` 必须退出码 0 并提交（中文 Conventional Commits）。任务 C 之后补文档：`docs/architecture.md` 的「手感与动态反馈」一节、ADR 0004（时间模型与反馈层）、README 的设置说明、`.changeset/m2b-feel-and-feedback.md`。

## 13. 红线

- `legacy/golf.html` 与 `apps/game/tests/baselines/*.png` 不得修改。
- 菜单画面必须与 1.0 逐像素一致：不加常驻物体、不改默认镜头与光照。
- 不改 `BallPhysics` 的入参与步长，不新增物理事件类型。
- 主循环、物理步进、每帧 / 每次拖动的回调里零分配；确需分配的地方用 `// alloc-ok:` 注明理由。
- 不引入外部模型、贴图、字体或音频；不引入新的运行时依赖。
- 文件一律 LF；Biome 2.6.10，`noExplicitAny` 是 error；不要对整仓跑 `biome check --write .`（会改写 Markdown）。
- 实施代理只提交，不推送、不部署。
