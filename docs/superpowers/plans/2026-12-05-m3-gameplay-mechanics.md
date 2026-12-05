# M3 玩法机制 · 设计与实施计划

日期：2026-12-05　状态：设计已定，待 M2b 合并后实施　前置：M2b

本文的接口以 M2b 合并后的代码为准（M2b 会改 `game.ts` 的时间模型、`effects.ts` 的更新签名，并新增 `wind.ts`）。

## 0. 范围与拆分

> M3e 的设计已完成；按 2026-12-05 的新优先级排到 P4，见 `docs/superpowers/plans/2026-12-05-handover-and-priorities.md` 第 5 节。

| 任务 | 内容 | 依赖 |
| --- | --- | --- |
| M3a 风 | 关卡数据、物理、预览、HUD 风标、旗帜、风粒子、设置项 | M2b |
| M3b 奖励与存档 | 存档档案、每洞星级、金币、连击、结算面板 | M3a |
| M3c 小动物 | 鸭、兔、松鼠、鸟、蝴蝶；惊扰反应、音效、金币 | M3b |
| M3d 能量槽与道具 | 能量、超级击球、重打、磁力进洞、瞄准镜、兑换与充能 | M3b |
| M3e 成就、每日挑战与球皮 | 24 枚徽章、每日挑战、9 款球皮 | M3b、M3d |

「蓄力补充」按**能量槽与道具充能**实现，榜单身份按**昵称免登录**实现——这两项是 2026-12-05 问卷超时后系统自动选中的默认值，不是用户的答复，用户随时可以改。

## 1. 现状（已核对）

- 关卡 schema `packages/core/src/level-schema.ts:23` 没有 `wind` 字段，无默认值；三个球场包各 1 洞。
- 飞行积分 `packages/core/src/physics.ts:236-243` 只有二次阻力 `airDrag = 0.0026`，没有风。
- `simulate()`（`physics.ts:456`）与 `step()` 共用 `integrate()`；校验器 `packages/levels/src/solver.ts` 也调用真实物理。**所以风必须进 `packages/core` 的 `CourseModel`，预览、校验器与将来的服务端重放才能同源。**
- 没有物理版本号；`VERSION = "1.0.0"` 是应用版本。
- `tests/parity.ts` 用第 1 洞与 `legacy/golf.html` 比停球点；legacy 没有风。**第 1 洞必须无风**，parity 才有意义。
- `packages/core/tests/physics.test.ts` 要求「预览与真实击球停球点完全相等」；`packages/levels/tests/check-levels.test.ts` 要求每洞 par+3 内可通关。
- 菜单画面的三个 1.0 黄金基线逐像素比对：**菜单里不能出现风粒子与小动物**。

## 2. M3a 风

### 2.1 数据

```ts
// level-schema.ts
export const WindDefSchema = z.object({
  dirDeg: z.number(),                 // 风吹向的方向：与航向角同约定（0 = -Z，90 = +X）
  speed: z.number().min(0).max(9),   // m/s
});
HoleDefSchema 增加 wind: WindDefSchema.optional()   // 缺省 = 无风
```

`CourseModel` 增加 `wind: Vec2`（世界坐标下的风速向量）。`createModel(def, index, overrides?)` 增加可选的 `overrides.wind`（每日挑战用）。

三个球场包的风：晨露湾 `{ dirDeg: 0, speed: 0 }`（教学洞，无风）；松风拐角 `{ dirDeg: 250, speed: 2.8 }`；镜湖长廊 `{ dirDeg: 160, speed: 4.6 }`。具体取值由实施时按校验器结果微调。

### 2.2 物理

飞行段改为按相对气流计算阻力，并乘一个可调倍数（`PHYSICS.windFactor`，初值 3）：

```ts
const wx = c.wind.x * P.windFactor * windScale;
const wz = c.wind.z * P.windFactor * windScale;
const rx = s.vx - wx, ry = s.vy, rz = s.vz - wz;
const speed = Math.hypot(rx, ry, rz);
const k = P.airDrag * speed * dt;
s.vx -= rx * k; s.vy -= P.gravity * dt + ry * k; s.vz -= rz * k;
```

- 只影响飞行；滚动段不受风影响。
- `windFactor` 是平衡性旋钮：按 0.0026 的阻力系数估算，不放大时 5 m/s 侧风对铁杆只偏约 1 m，风会形同虚设；放大 3 倍后铁杆偏 3–4 m、木杆偏 5–6 m。
- 无风（`wind = 0`）时与现有积分逐位相同，parity 不受影响。
- `PHYSICS_VERSION = "1.1.0"` 写进 `packages/core/src/config.ts` 并导出（服务端重放按版本区分）。
- 这一步**不改 `hit` / `simulate` 的签名**（M3d 才加 mods）。

### 2.3 表现

- **预览**：因为与真实击球同源，默认含风。暂停面板加开关「预览含风」（默认开，存在 `settings` 里）；关闭时预览用 `windScale = 0` 的临时副本计算，真实击球仍受风影响。
- **HUD 风标**：新组件 `ui/components/wind-pill.ts`，放在左上信息卡旁：箭头相对当前视角旋转（`windYaw − 相机朝向`），旁边显示风速文本（`ui/text.ts` 预生成 0.0–9.9 m/s 的文本表）。走高频通道 `wind`（一个复用的数据对象），只在风或相机朝向变化超过 0.5° 时发布。风力分档着色：< 1.5 静风、< 4 微风、< 6.5 强风、其余大风。
- **旗帜**：`meshes.ts` 的旗面每帧更新，改为朝下风方向偏转（`dampAngle` 平滑），摆幅与频率随风速增大；无风时保持轻微飘动。法线仍手写计算。
- **风粒子**：M2b 的 `wind.ts` 增加 `set(x, z)`；风速小于 0.3 m/s 时淡出。
- 菜单状态不显示风粒子。

### 2.4 测试

- `packages/core/tests/physics.test.ts`：同一杆在无风 / 5 m/s 侧风 / 顶风 / 顺风下的落点与停球点差值，**给出量化区间**（侧风横向偏移 3–8 m；顶风比无风少飞 ≥ 8 m；顺风多飞 ≥ 4 m）；有风时预览与真实击球仍完全相等；无风时结果与改动前逐位相同。
- `packages/levels`：三个包带 `wind` 字段，`bun run check:levels` 仍每洞 par+3 内可通关。
- `apps/game/tests/smoke.ts`：第 1 洞风标显示 `0.0 m/s`，切到第 2 洞显示对应风速；关闭「预览含风」后落点环位置与开启时不同。
- `test:render` 五个菜单用例继续通过。

## 3. M3b 奖励与存档

### 3.1 纯规则 `packages/core/src/progress.ts`

```ts
export function starsFor(strokes: number, par: number, holed: boolean): number;   // 3 / 2 / 1 / 0
export function holeReward(strokes: number, par: number, holed: boolean, streak: number): HoleReward;
export interface HoleReward { stars: number; base: number; starCoins: number; bonus: number; streakCoins: number; total: number; nextStreak: number; }
export function defaultProfile(): Profile;
export function sanitizeProfile(raw: unknown): Profile;          // 读档容错
export function applyHoleResult(p: Profile, r: HoleResult): HoleOutcome;  // 更新档案并返回本次增量
```

规则（写进 `packages/core/src/config.ts` 的 `REWARD`，测试固化）：

| 项 | 取值 |
| --- | --- |
| 星级 | 进洞且 ≤ par−1 → 3 星；= par → 2 星；= par+1 → 1 星；其余或未进洞 → 0 星 |
| 基础金币 | 进洞 10，未进洞 2 |
| 星级金币 | 每星 8 |
| 奖励金币 | 小鸟 15，老鹰 40，一杆进洞 100（取最高一档） |
| 连击 | 连续「≤ 标准杆」的洞数；每级 +5 金币，最多按 5 级计；柏忌或未进洞清零 |

### 3.2 存档 `apps/game/src/profile.ts`

键 `sunny-golf-3d.profile.v1`，读写包 `try/catch`（照 `settings.ts` 的写法），内容经 `sanitizeProfile` 清洗。

```ts
export interface Profile {
  version: 1;
  coins: number;
  energy: number;                 // 0..5
  items: { mulligan: number; magnet: number; scope: number };
  holes: Record<string, { best: number; stars: number }>;   // 键 `${courseId}:${holeIndex}`
  stats: { holes: number; rounds: number; birdies: number; eagles: number; aces: number; penalties: number; waters: number; streakBest: number; streak: number; animals: number; supers: number; itemsUsed: number; windyHoles: number; longDrive: number; longPutts: number; dailyDays: number; cleanRounds: number; comebacks: number; skins: number };
  badges: Record<string, number>; // 成就 id → 已达到的最高等级 0..3
  skins: { unlocked: string[]; active: string };
  daily: { date: string; strokes: number | null };
}
```

### 3.3 界面

- HUD 顶部显示金币数（走 store 切片）。
- 单洞面板 `hole-screen.ts`：三颗星（`icons.ts` 已有 `star`）逐颗弹出、金币明细（基础 / 星级 / 奖励 / 连击）、「新纪录」标记。
- 总结算 `summary-screen.ts`：本轮星级合计、本轮获得金币、当前连击。
- 开始界面显示累计星数与金币。

### 3.4 测试

`packages/core/tests/progress.test.ts`（星级边界、金币明细、连击增减、读档容错）；`smoke.ts`（单洞面板出现星级与金币，刷新后金币保留）。

## 4. M3c 小动物

- 物种：鸭（水面上绕圈游动）、兔（沿球道横向跳跃穿行）、松鼠（树旁窜动）、鸟（停在树上）、蝴蝶（环境点缀）。
- **位置由 `def.seed` 派生**（纯函数 `apps/game/src/course/animals-layout.ts`，可单测），每次生成同一座球场都一样；数量按洞里水池与树的数量决定。
- 每个物种一个合并几何体（顶点着色）的 `InstancedMesh`，挂在 `course.group` 上随洞销毁；共享资源放模块级缓存。实例矩阵每帧更新，无分配。
- 惊扰：球速 > 3 m/s 且距离某只动物小于阈值（鸟 6 m、兔 4 m、鸭 3 m、松鼠 4 m）时触发：鸟飞走、兔冲刺、鸭扑水、松鼠上树；播放对应音效（`audio.ts` 的 `SOUNDS` 新增 `duck / rabbit / squirrel / bird`）；每只动物每洞首次被惊扰 +3 金币（`REWARD.animal`），HUD 金币跳动并提示。
- 动物不参与物理：球不被挡，不改 `packages/core`。
- 菜单状态不显示。
- 实施时的两处取舍（主会话复核后接受）：
  - 兔子的横向活动带在球道中线外 5 m 以上（`Config.ANIMALS.rabbitClearance`），不越过中线：正对球道的一杆不会随时间偶然惊扰兔子，冒烟测试里的金币断言保持确定；偏离中线的球（风、斜线）照样会惊扰它。
  - 地面动物（兔、松鼠）脚下有贴地的柔和圆影（一个 `InstancedMesh`，顶点 alpha，不占贴图）；鸭在水上、鸟在树冠上不投影。

测试：布局函数的确定性单测；`smoke.ts` 用 `_debug` 让球经过动物附近，断言金币增加且球路不变；菜单基线不变。

## 5. M3d 能量槽与道具

### 5.1 物理 mods（`packages/core`）

```ts
export interface ShotMods { powerScale: number; windScale: number; magnet: number }   // 1 / 1 / 0 为默认
Physics.hit(yaw, power, club, mods?: ShotMods): void;
Physics.simulate(yaw, power, club, mods?: ShotMods): Preview;
```

- `hit` 与 `simulate` 用同一组参数，预览与真实击球仍然完全相等。
- `powerScale`：出球速度 × 该系数（超级击球 1.25）。
- `windScale`：风的权重（超级击球 0；预览不含风时 0）。
- `magnet`：非 0 时，球在果岭上距洞 ≤ 2.2 m 且速度低于进洞上限时，受到指向洞心的加速度（`MAGNET.accel = 9`），滚动与飞行都生效。
- 客户端用一个模块级可复用的 `mods` 对象传参，不分配。

### 5.2 能量槽

5 格。获得：上果岭（球从果岭外击出并停在果岭上）+1；停球距洞 ≤ 1.5 m +1；小鸟 +2；老鹰 +3；一杆进洞直接充满。封顶 5。

### 5.3 超级击球

能量满 5 格时 HUD 的「超级击球」按钮点亮，点击后进入待发状态（再点取消）；下一杆 `mods = { powerScale: 1.25, windScale: 0 }`，击球瞬间能量清零。待发状态下力度条与刻度环仍显示 0–100%，实际距离由预览体现。

### 5.4 道具

| 道具 | 效果 | 兑换价 | 库存上限 |
| --- | --- | --- | --- |
| 重打 | 撤销上一杆：球回到上一杆位置，杆数减 1；若上一杆罚杆，罚杆一并撤销。进洞后不可用 | 60 | 3 |
| 磁力进洞 | 下一杆 `mods.magnet = 1` | 80 | 3 |
| 瞄准镜 | 在刻度环上标出「到洞建议力度」并显示该力度下的落点预览。激活时与球杆切换时各算一次，视角转动超过 3° 时每 0.2 秒最多重算一次（一维搜索，约 10 次 `simulate`） | 40 | 3 |

- HUD：道具栏三个按钮（带库存角标）、能量格、超级击球按钮。必须通过 `test:ui` 的四种视口检查（≥ 44 px、不重叠、面板不滚动）。
- 兑换：暂停面板的「道具」区用金币兑换；库存满时按钮禁用。
- **充能**（「蓄力补充」的默认实现）：消耗 2 格能量为任一道具 +1 库存。

### 5.5 测试

`packages/core/tests/physics.test.ts`（超级击球比普通击球远、且不受风影响；磁力把 2 m 内的慢球吸进洞；三者同时开启时预览仍等于真实结果）；能量与道具的记账单测；`smoke.ts`（能量不足时超级击球按钮禁用、兑换后金币减少且库存增加）。

### 5.6 实施记录与复核取舍

worker 交付三个提交（core 规则、运行时与界面、测试）；主会话独立复核后改了下面几处：

- **瞄准镜搜索**：原实现是 9 点网格（粗扫 5 + 细扫 4），实测建议力度离最优差 0.5–2.3 m。改为「粗扫 5 点 → 找『没到洞 / 到了洞』的括号 → 割线（上界已进洞时二分）3 步 → 必要时边界试探与进洞区间取中」，最多 10 次 `simulate`。建议的那一杆一定被模拟验证过：能进洞就进洞（取进洞区间的中点），否则离洞最近且不罚杆。
- **分帧评估**：一次搜索每帧只评估一个力度。原来「每 0.2 秒一次跑 9–10 次 `simulate`」在手机上会卡帧，现在单帧最多多一次 `simulate`。
- **过期重算**：切球杆、球位变化（新的一杆或重打）、切换超级击球或磁力进洞时，旧建议作废并重新搜索。
- **建议计入风**：「预览含风」关掉时只影响瞄准弧线；瞄准镜的建议始终按真实击球（含风）计算。
- **击球后收起**：球在动或本洞结束时，刻度环标记与落点环都不显示。
- **磁力**：实测 0.8–2.2 m、各力度与偏线 8° 的推杆全部进洞，`MAGNET.accel` 保持 9 不变；待发时再点一次不重复消耗。
- **禁用按钮**：道具栏与超级击球按钮禁用时保留指针事件，避免触摸漏到画布变成一次误触蓄力。
- **重打**：按计划只回退球位、杆数与罚杆，不回退这一杆攒到的能量。

## 6. M3e 成就、每日挑战与球皮

### 6.1 成就（`packages/core/src/progress.ts`）

24 枚徽章，每枚铜 / 银 / 金三级（阈值在定义表里，测试固化）：

初试啼声（完成 1 洞）、渐入佳境（10 洞）、巡回赛常客（50 洞）、小鸟（1 / 5 / 20）、老鹰（1 / 3 / 10）、一杆进洞（1 / 3）、连续标准杆（3 / 6 / 12 洞）、低于标准杆（单轮 ≤ −3 / −6 / −10）、单轮不超标准杆（1 / 5 / 20 轮）、追星族（30 / 90 / 180 星）、满星（全部已开放球洞满星）、小有积蓄（500 / 2000 / 5000 金币）、超级击球（1 / 10 / 50 次）、道具大师（5 / 25 / 100 次）、动物之友（5 / 25 / 100 次）、驭风者（风力 ≥ 6 m/s 的洞进洞 1 / 5 / 20 次）、每日挑战（1 / 7 / 30 天）、远距（单杆飞行 ≥ 60 / 75 / 90 m）、推杆大师（10 m 外直接进洞 1 / 5 次）、零罚杆（单轮 1 / 5 / 20 轮）、收藏家（3 / 6 / 9 款球皮）、落水狗（落水 1 / 10 次）、逆转（罚杆后下一洞仍 ≤ 标准杆 1 / 5 次）、巡回赛冠军（通关 1 / 2 / 3 站；M6 才有数据，先占位）。

`evaluateBadges(profile)` 返回新达成的等级；达成时弹出提示并写入 `profile.badges`。

徽章墙：新界面「成就」，从开始界面与暂停面板进入；网格 + 铜 / 银 / 金筛选（`createTabs`）。这个界面允许纵向滚动（内容多于屏幕），`tests/ui-layout.ts` 对它单独放行滚动检查。

### 6.2 每日挑战

`apps/game/src/daily.ts`：本地日期（`YYYYMMDD`）作为种子，选一洞并由种子派生风向与风速（经 `createModel` 的 `overrides.wind`）。每天一次；金币 ×2；计入「每日挑战」徽章。没有后端时完全本地可玩，M7 接入后再加榜单。

### 6.3 球皮

9 款程序化球皮（经典白、晨曦金、樱花粉、薄荷绿、夜空蓝、珊瑚橙、曜石黑、极光、星斑），用 Canvas 生成的贴图与材质参数区分，不引入外部资源。解锁条件：累计星数或徽章数。界面「球皮」：九宫格 + 锁态 + 当前选中；选择后立即换球材质并写入档案。

### 6.4 测试

徽章阈值与达成的单测；每日挑战种子确定性（同一天同一洞同一风）；`smoke.ts`（徽章墙可打开、切换球皮后球的材质变化、每日挑战入口存在）。

## 7. 任务拆分与文件归属

| 任务 | 新文件 | 主要修改 |
| --- | --- | --- |
| M3a | `ui/components/wind-pill.ts` | `packages/core`（schema、config、types、course-model、physics）、三个关卡 JSON、`course/meshes.ts`（旗）、`wind.ts`、`settings.ts`、`ui/*`、测试 |
| M3b | `packages/core/src/progress.ts`、`apps/game/src/profile.ts` | `packages/core/src/config.ts`、`game.ts`、`ui/store.ts`、`ui/types.ts`、`ui/index.ts`、`hole-screen.ts`、`summary-screen.ts`、`start-screen.ts`、`hud.ts`、测试 |
| M3c | `course/animals-layout.ts`、`course/animals.ts` | `course/meshes.ts`（挂载）、`audio.ts`、`game.ts`、`ui`、测试 |
| M3d | `apps/game/src/items.ts`（记账） | `packages/core`（types、physics、config）、`game.ts`、`ui/*`、`audio.ts`、测试 |
| M3e | `apps/game/src/daily.ts`、`apps/game/src/skins.ts`、`ui/components/badges-screen.ts`、`ui/components/skins-screen.ts` | `packages/core/src/progress.ts`、`profile.ts`、`game.ts`、`scene.ts`（球材质）、`ui/*`、`tests/ui-layout.ts`、测试 |

每个任务结束：`bun run ci` 退出码 0，提交（中文 Conventional Commits），不推送、不部署；主会话独立复核后部署。

## 8. 红线

- 模拟过程不得用 `Math.random`；风、动物位置、每日挑战都由种子或数据派生。
- 第 1 洞无风，`tests/parity.ts` 与 `legacy/golf.html` 的对照保持不变。
- 菜单画面与 1.0 逐像素一致：风粒子、动物、风标在菜单状态都不出现。
- 主循环、物理步进、每次拖动的回调零分配。
- `packages/core` 不依赖 DOM 与 three；zod 不进浏览器包（沿用现有的类型转发）。
- 既有测试的断言（smoke 的「第 1 洞」「70%」等、ui-layout 的规则）不得放宽；徽章墙的滚动例外要在测试里显式写明。
- 文件一律 LF；Biome 2.6.10；不引入外部美术或音频资源。
- 产物预算：M3a–M3e 预计合计 +40 KB，上限从 780,000 上调到 820,000 字节（`CONTRIBUTING.md` 同步）；不引入新的运行时依赖，超过先查是不是把不该进浏览器包的东西打进去了。
