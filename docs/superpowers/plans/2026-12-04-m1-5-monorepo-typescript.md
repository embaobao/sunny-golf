# M1.5 monorepo 重构与 TypeScript 迁移

**Goal:** 把 M1 的单包仓库重构成 Bun workspaces monorepo（`apps/game`、`packages/core`、`packages/levels`），全部源码迁到严格模式 TypeScript，游戏行为保持逐位不变（与 `legacy/golf.html` 的对照测试继续通过），并建立统一的类型检查、lint、格式化、测试、CI 与版本管理。完成后仓库从第一天起就是 monorepo。

**Architecture:**

```
sunny-golf/
  package.json            # workspaces: apps/*, packages/*
  bun.lock  tsconfig.base.json  biome.json  .editorconfig  .gitattributes  .gitignore
  .changeset/             # Changesets 配置与变更条目
  apps/
    game/                 # @sunny-golf/game —— 客户端，构建产物是单文件 dist/index.html
      package.json  tsconfig.json
      src/                # main config state scene effects aim camera input ui audio game ball-physics
      src/course/         # meshes index（Three.js 网格）
      src/index.html  src/styles.css
      scripts/            # build.ts serve.ts
      tests/              # smoke.ts parity.ts
    api/                  # M7 再建，本次不创建
  packages/
    core/                 # @sunny-golf/core —— 纯逻辑，无 DOM / Three
      package.json  tsconfig.json
      src/                # index config types level-schema utils course-model physics
      tests/              # fixtures.ts physics.test.ts course-model.test.ts
    levels/               # @sunny-golf/levels —— 关卡数据与校验
      package.json  tsconfig.json
      src/                # index solver *.json cli/check-levels
      tests/              # levels.test.ts check-levels.test.ts
  tools/                  # 本次迁空（脚本已移到各包）
  docs/  legacy/  .github/
```

依赖方向：`apps/game` → `@sunny-golf/levels` → `@sunny-golf/core`。`core` 不依赖任何工作区包。

**Tech Stack:** Bun 1.4.5、TypeScript 7.0.2（`tsc` 在本机不可用时退到 5.9.3 并在报告里说明）、Biome 2.6.10、zod 4.6.7、three 0.160.0 + @types/three 0.160.0、Playwright 1.65.2、@types/bun 1.4.5、@changesets/cli 3.1.0。

**Bun 调用方式:** 本机 `bun` 不在 PATH 上。每条命令前执行：

```powershell
$env:Path = "C:\Users\zm\AppData\Local\Microsoft\WinGet\Packages\Oven-sh.Bun_Microsoft.Winget.Source_8wekyb3d8bbwe\bun-windows-x64;" + $env:Path
```

## 全局约束

1. 不改变游戏行为：物理、渲染、界面、交互、文案都保持不变。`bun run test:parity` 必须逐位通过，`bun run test:smoke` 必须输出 `smoke ok`。
2. 不修改 `legacy/golf.html`、`golf-deploy/`、`docs/superpowers/` 下的任何文件。
3. 不创建远端、不 push、不调用 `gh`、不部署。
4. 迁移一律用 `git mv` 保留历史；不删除任何被跟踪的文件。`public/` 是未跟踪的旧构建产物，不要动它。
5. 每个任务一个提交，提交信息用中文 Conventional Commits（与 M1 一致），提交时显式 `git add` 该任务涉及的文件，不要 `git add -A`。
6. 计划与实际不符时按实际修正，并在最终报告里列出偏差，不要停下来等确认。
7. 不使用 `Remove-Item`。本计划预计不需要删除任何文件。
8. 每个任务结束时仓库必须可构建、测试全绿（Task 1 起）。

---

### Task 0：工作区骨架与工具链

**Files**

- Modify: `package.json`（整体重写）
- Create: `tsconfig.base.json`、`biome.json`、`.editorconfig`、`.gitattributes`、`.changeset/config.json`、`.changeset/m1-5-monorepo.md`
- Modify: `.gitignore`

**Step 1：重写根 `package.json`**

```json
{
  "name": "sunny-golf",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "description": "晴空高尔夫 3D —— 移动端可玩的 3D 高尔夫游戏",
  "workspaces": ["apps/*", "packages/*"],
  "scripts": {
    "build": "bun run --filter '@sunny-golf/game' build",
    "dev": "bun run --filter '@sunny-golf/game' dev",
    "typecheck": "tsc -p packages/core && tsc -p packages/levels && tsc -p apps/game",
    "lint": "biome check .",
    "format": "biome check --write .",
    "check": "bun run typecheck && bun run lint",
    "check:levels": "bun run --filter '@sunny-golf/levels' check",
    "test": "bun test",
    "test:smoke": "bun run --filter '@sunny-golf/game' test:smoke",
    "test:parity": "bun run --filter '@sunny-golf/game' test:parity",
    "ci": "bun run check && bun run build && bun run check:levels && bun test && bun run test:smoke && bun run test:parity",
    "changeset": "changeset",
    "version": "changeset version"
  },
  "devDependencies": {
    "@biomejs/biome": "2.6.10",
    "@changesets/cli": "3.1.0",
    "@types/bun": "1.4.5",
    "playwright": "1.65.2",
    "typescript": "7.0.2"
  }
}
```

**Step 2：写 `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "moduleDetection": "force",
    "strict": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "resolveJsonModule": true,
    "allowJs": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["bun"],
    "baseUrl": ".",
    "paths": {
      "@sunny-golf/core": ["packages/core/src/index.ts"],
      "@sunny-golf/levels": ["packages/levels/src/index.ts"]
    }
  }
}
```

`allowJs` 在 Task 2 全部迁完后改成 `false`。

**Step 3：写 `biome.json`**

```json
{
  "$schema": "https://biomejs.dev/schemas/2.6.10/schema.json",
  "vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true },
  "files": {
    "includes": ["**", "!**/dist/**", "!**/node_modules/**", "!legacy/**", "!golf-deploy/**", "!public/**"]
  },
  "formatter": { "enabled": true, "indentStyle": "space", "indentWidth": 2, "lineWidth": 100, "lineEnding": "lf" },
  "javascript": {
    "formatter": { "quoteStyle": "double", "semicolons": "always", "trailingCommas": "all", "arrowParentheses": "always" }
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "style": { "useImportType": "error" },
      "suspicious": { "noExplicitAny": "error" }
    }
  },
  "assist": { "actions": { "source": { "organizeImports": "on" } } }
}
```

若 Biome 报配置 schema 不匹配，按 `bunx biome check .` 的提示修正键名并在报告里说明。

**Step 4：写 `.editorconfig`、`.gitattributes`，更新 `.gitignore`**

`.editorconfig`：

```
root = true

[*]
charset = utf-8
end_of_line = lf
indent_style = space
indent_size = 2
insert_final_newline = true
trim_trailing_whitespace = true

[*.md]
trim_trailing_whitespace = false
```

`.gitattributes`：

```
* text=auto eol=lf
*.png binary
*.wasm binary
*.task binary
```

`.gitignore`（替换原内容）：

```
node_modules/
dist/
public/
golf-deploy/
*.log
*.tsbuildinfo
.DS_Store
```

**Step 5：Changesets**

`.changeset/config.json`：

```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.1.0/schema.json",
  "changelog": "@changesets/cli/changelog",
  "commit": false,
  "fixed": [["@sunny-golf/core", "@sunny-golf/levels", "@sunny-golf/game"]],
  "linked": [],
  "access": "restricted",
  "baseBranch": "main",
  "updateInternalDependencies": "patch",
  "ignore": []
}
```

`.changeset/m1-5-monorepo.md`：

```md
---
"@sunny-golf/core": minor
"@sunny-golf/levels": minor
"@sunny-golf/game": minor
---

把仓库重构成 Bun workspaces monorepo，源码迁移到 TypeScript 严格模式
```

**Step 6：安装并验证工具链**

```powershell
bun install
bunx tsc --version
bunx biome --version
```

预期：两条版本命令都输出版本号。若 `tsc` 不可用或启动即报错，把 `typescript` 改成 `5.9.3` 后重新 `bun install`，并在报告里说明。

**Step 7：提交**

```powershell
git add package.json bun.lock tsconfig.base.json biome.json .editorconfig .gitattributes .gitignore .changeset
git commit -m "chore: monorepo 工作区骨架与工具链"
```

---

### Task 1：结构迁移（目录就位、core 与 levels 用 TS 实现、客户端改用工作区包）

本任务结束时仓库必须可构建、全部测试通过。客户端模块此任务仍是 `.js`，Task 2 再迁 TS。

**Step 1：建目录并移动文件（保留历史）**

```powershell
New-Item -ItemType Directory -Force -Path packages/core/src, packages/core/tests, packages/levels/src/cli, packages/levels/tests, apps/game/src/course, apps/game/scripts, apps/game/tests | Out-Null

git mv src/utils.js               packages/core/src/utils.ts
git mv src/course/model.js        packages/core/src/course-model.ts
git mv src/physics/physics.js     packages/core/src/physics.ts
git mv src/config.js              packages/core/src/config.ts
git mv src/levels/morning-bay.json packages/levels/src/morning-bay.json
git mv src/levels/pine-bend.json   packages/levels/src/pine-bend.json
git mv src/levels/mirror-lake.json packages/levels/src/mirror-lake.json
git mv src/levels/index.js        packages/levels/src/index.ts
git mv tools/level-solver.mjs     packages/levels/src/solver.ts
git mv tools/check-levels.mjs     packages/levels/src/cli/check-levels.ts
git mv tools/build.mjs            apps/game/scripts/build.ts
git mv tools/serve.mjs            apps/game/scripts/serve.ts
git mv src/main.js                apps/game/src/main.js
git mv src/state.js               apps/game/src/state.js
git mv src/scene.js               apps/game/src/scene.js
git mv src/effects.js             apps/game/src/effects.js
git mv src/aim.js                 apps/game/src/aim.js
git mv src/camera.js              apps/game/src/camera.js
git mv src/input.js               apps/game/src/input.js
git mv src/ui.js                  apps/game/src/ui.js
git mv src/audio.js               apps/game/src/audio.js
git mv src/game.js                apps/game/src/game.js
git mv src/course/meshes.js       apps/game/src/course/meshes.js
git mv src/course/index.js        apps/game/src/course/index.js
git mv src/physics/index.js       apps/game/src/ball-physics.js
git mv src/index.html             apps/game/src/index.html
git mv src/styles.css             apps/game/src/styles.css
git mv tests/smoke.mjs            apps/game/tests/smoke.mjs
git mv tests/parity.mjs           apps/game/tests/parity.mjs
git mv tests/physics.test.js      packages/core/tests/physics.test.js
git mv tests/course-model.test.js packages/core/tests/course-model.test.js
git mv tests/levels.test.js       packages/levels/tests/levels.test.js
git mv tests/check-levels.test.js packages/levels/tests/check-levels.test.js
```

**Step 2：`packages/core` 包描述与 tsconfig**

`packages/core/package.json`：

```json
{
  "name": "@sunny-golf/core",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "dependencies": { "zod": "4.6.7" }
}
```

`packages/core/tsconfig.json`：

```json
{
  "extends": "../../tsconfig.base.json",
  "include": ["src", "tests"]
}
```

**Step 3：`packages/core/src/types.ts`（新文件，完整内容）**

```ts
import type { GreenDef, HoleDef } from "./level-schema";

/** 平面坐标：x 向右，z 向屏幕内（球洞沿 -Z 延伸），单位米 */
export interface Vec2 {
  x: number;
  z: number;
}

export type SurfaceType = "green" | "fairway" | "rough" | "sand";
export type SurfaceKey = SurfaceType | "water" | "ob";

export interface SurfaceParams {
  label: string;
  /** 基础滚动减速度 (m/s²) */
  rollingDecel: number;
  /** 与速度成正比的附加减速度 (1/s)，让高速球更快停下 */
  rollingDrag: number;
  /** 落地弹跳的恢复系数 */
  restitution: number;
  /** 落地瞬间保留的切向速度比例 */
  landingKeep: number;
  /** 在该地面击球的力度折扣 */
  powerFactor: number;
}

export interface Club {
  id: string;
  name: string;
  code: string;
  /** 满力度时的出球速度 (m/s) */
  maxSpeed: number;
  /** 起飞仰角（决定抛物线弧度） */
  loftDeg: number;
  /** 落地后保留的切向速度比例（越小越"咬"住地面） */
  rollKeep: number;
}

export type TreeType = "pine" | "round";

export interface Tree {
  x: number;
  z: number;
  s: number;
  type: TreeType;
  /** 树干半径（碰撞用） */
  trunkR: number;
  /** 树干高度 */
  trunkH: number;
  /** 树冠球心高度 */
  canopyY: number;
  /** 树冠球半径 */
  canopyR: number;
  /** 颜色 / 朝向的随机量 */
  tint: number;
}

export interface CourseBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** 球场数据模型：纯计算，不依赖 three.js 与 DOM，浏览器与 Bun 共用 */
export interface CourseModel {
  def: HoleDef;
  index: number;
  bounds: CourseBounds;
  waterLevel: number;
  trees: Tree[];
  green: GreenDef;
  tee: Vec2 & { y: number };
  hole: Vec2 & { y: number };
  heightAt(x: number, z: number): number;
  surfaceAt(x: number, z: number): SurfaceKey;
  /** 有限差分坡度。返回的对象是复用的，调用方需立即读取。 */
  gradientAt(x: number, z: number): Vec2;
  distToPath(x: number, z: number): number;
}

export type BallMode = "rest" | "air" | "roll" | "dead";
export type ShotResult = "" | "stopped" | "holed" | "water" | "ob";

export interface BallBody {
  x: number;
  y: number;
  z: number;
  /** 上一步位置（渲染插值用） */
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  mode: BallMode;
  /** 本次击球已模拟的时间 */
  time: number;
  /** 低速持续时间 */
  restTimer: number;
  /** 已弹跳次数 */
  bounces: number;
  /** 是否已经落地过 */
  landed: boolean;
  /** 本次经过洞口是否已"涮洞" */
  cupPass: boolean;
  inCanopy: boolean;
  /** 球杆的落地保留系数 */
  rollKeep: number;
  /** 结束原因 */
  result: ShotResult;
}

export type PhysicsEventType =
  | "tree"
  | "holed"
  | "lipOut"
  | "water"
  | "ob"
  | "land"
  | "bounce"
  | "stopped";

export interface PhysicsEvent {
  type: PhysicsEventType;
  x: number;
  y: number;
  z: number;
  surface: string;
  speed: number;
}

export interface EventSink {
  push(event: PhysicsEvent): void;
}

/** 瞄准预览的结果（复用的缓冲区，避免每帧分配） */
export interface Preview {
  count: number;
  points: Float32Array;
  /** 首次落地点在 points 中的索引（推杆为 -1） */
  landingIndex: number;
  /** 预测的最终位置 */
  x: number;
  y: number;
  z: number;
  result: ShotResult;
}

/** 渲染插值目标：只需要一个 set 方法，three.js 的 Vector3 天然满足 */
export interface Vec3Target {
  set(x: number, y: number, z: number): unknown;
}

export interface Physics {
  ball: BallBody;
  events: PhysicsEvent[];
  setCourse(course: CourseModel): void;
  place(x: number, z: number): void;
  resetToLastSafe(): void;
  hit(yaw: number, power: number, club: Club): void;
  step(dt: number): void;
  simulate(yaw: number, power: number, club: Club): Preview;
  getRenderPosition<T extends Vec3Target>(alpha: number, target: T): T;
  distanceToHole(): number;
}
```

**Step 4：`packages/core/src/level-schema.ts`（新文件，完整内容）**

```ts
import { z } from "zod";

/*
 * 关卡数据 schema：球场包、关卡、客户端、校验器与服务端共用。
 * 坐标系：发球台在原点附近，球洞沿 -Z 方向延伸，单位为米。
 */

const Vec2Schema = z.object({ x: z.number(), z: z.number() });

const CircleSchema = Vec2Schema.extend({ r: z.number().positive() });

const TreeDefSchema = Vec2Schema.extend({
  s: z.number().positive().optional(),
  type: z.enum(["pine", "round"]).optional(),
});

const GreenDefSchema = Vec2Schema.extend({
  r: z.number().positive(),
  slopeX: z.number(),
  slopeZ: z.number(),
});

export const HoleDefSchema = z.object({
  name: z.string().min(1),
  par: z.number().int().min(3).max(6),
  seed: z.number().int(),
  tee: Vec2Schema,
  green: GreenDefSchema,
  hole: Vec2Schema,
  /** 球道中线折线；距中线 ≤ fairwayWidth 为球道，≤ roughWidth 为长草，再远即出界 */
  path: z.array(Vec2Schema).min(2),
  fairwayWidth: z.number().positive(),
  roughWidth: z.number().positive(),
  /** 沙坑（圆形） */
  bunkers: z.array(CircleSchema),
  /** 水池（圆形） */
  waters: z.array(CircleSchema),
  /** 场内障碍树；场外森林带由 seed 自动生成 */
  trees: z.array(TreeDefSchema),
});

export const LevelPackSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  holes: z.array(HoleDefSchema).min(1),
});

export type Vec2 = z.infer<typeof Vec2Schema>;
export type CircleDef = z.infer<typeof CircleSchema>;
export type TreeDef = z.infer<typeof TreeDefSchema>;
export type GreenDef = z.infer<typeof GreenDefSchema>;
export type HoleDef = z.infer<typeof HoleDefSchema>;
export type LevelPack = z.infer<typeof LevelPackSchema>;
```

**Step 5：`packages/core/src/config.ts`（git mv 后整体重写，完整内容）**

```ts
import type { Club, SurfaceKey, SurfaceParams, SurfaceType } from "./types";

/* =========================================================
 * 仿真可调参数
 *    调平衡性只需要改这个文件，不用动任何逻辑代码。
 *    客户端专用的参数（输入、相机、渲染、配色）在 apps/game/src/config.ts。
 * ========================================================= */

export const VERSION = "1.0.0";

/* ---------- 物理 ---------- */
export const PHYSICS = {
  /** 重力加速度 (m/s²) */
  gravity: 9.8,
  /** 物理固定步长 (s) */
  fixedTimeStep: 1 / 120,
  /** 单帧最大时间增量，防止卡顿后"瞬移" */
  maxFrameDelta: 0.1,
  /** 空气阻力系数（与速度平方成正比） */
  airDrag: 0.0026,
  /** 纯滚动时重力沿坡面分量的比例（实心球为 5/7） */
  slopeFactor: 5 / 7,
  /** 法向速度低于此值不再弹起，转为滚动 */
  bounceMinNormalSpeed: 1.2,
  /** 单次击球最多弹跳次数 */
  maxBounces: 5,
  /** 低于此速度开始计时停止 */
  stopSpeed: 0.14,
  /** 持续多久判定静止 */
  stopDelay: 0.22,
  /** 单次击球最长模拟时间（兜底，防止极端情况卡死） */
  maxShotTime: 16,
  /** 撞树干后的恢复系数 */
  treeRestitution: 0.3,
  /** 树冠内的速度衰减率 (1/s) */
  canopyDrag: 2.4,
  /** 树冠把球向外推的加速度 */
  canopyPush: 3.0,
  /** 球半径（刻意放大，方便小屏看清） */
  ballRadius: 0.25,
  /** 洞杯半径 */
  holeRadius: 0.62,
  /** 进洞允许的最大速度 */
  holeCaptureSpeed: 5.6,
  /** 洞口对慢球的"吸入"加速度 */
  holeRimPull: 7.0,
} as const;

/* ---------- 地面类型 ---------- */
export const SURFACES: Readonly<Record<SurfaceType, SurfaceParams>> = {
  green: { label: "果岭", rollingDecel: 1.0, rollingDrag: 0.22, restitution: 0.42, landingKeep: 0.6, powerFactor: 1.0 },
  fairway: { label: "球道", rollingDecel: 3.0, rollingDrag: 0.15, restitution: 0.38, landingKeep: 0.75, powerFactor: 1.0 },
  rough: { label: "长草", rollingDecel: 7.0, rollingDrag: 0.4, restitution: 0.22, landingKeep: 0.4, powerFactor: 0.92 },
  sand: { label: "沙坑", rollingDecel: 16.0, rollingDrag: 0.8, restitution: 0.06, landingKeep: 0.15, powerFactor: 0.8 },
};

/** 取地面参数。水面与界外没有专属参数，按球道处理（与 1.0 的 `SURFACES[key] || fairway` 行为一致）。 */
export function surfaceParams(key: SurfaceKey): SurfaceParams {
  return key in SURFACES ? SURFACES[key as SurfaceType] : SURFACES.fairway;
}

/* ---------- 球杆 ---------- */
export const CLUBS: readonly Club[] = [
  { id: "driver", name: "木杆", code: "1W", maxSpeed: 30, loftDeg: 30, rollKeep: 0.45 },
  { id: "iron", name: "铁杆", code: "7I", maxSpeed: 23, loftDeg: 50, rollKeep: 0.3 },
  { id: "putter", name: "推杆", code: "PT", maxSpeed: 9.5, loftDeg: 0, rollKeep: 1.0 },
];

/* ---------- 规则 ---------- */
export const RULES = {
  /** 落水 / 出界罚杆 */
  penaltyStrokes: 1,
  /** 单洞杆数上限（达到后直接结束本洞） */
  maxStrokesPerHole: 10,
} as const;

/* ---------- 地形生成 ---------- */
export const TERRAIN = {
  /** 地形网格边长 (m) */
  cellSize: 1.0,
  /** 可打区域外再多生成多远的地形 */
  margin: 46,
  /** 地形边缘下沉过渡带宽度 */
  edgeBlend: 16,
  /** 地形边缘 / 外围地面的高度 */
  edgeY: -2.4,
  teeFlatRadius: 2.4,
  teeBlend: 4,
  greenBlend: 2.5,
  sandDepth: 0.32,
  waterDepth: 1.5,
  waterLevel: -0.35,
  /** 水池周围压平范围 = 半径 × 该系数 */
  waterFlatten: 1.7,
  /** 基础起伏：[振幅, x 频率, z 频率, 相位] */
  undulation: [
    [0.7, 0.045, 0.038, 0.0],
    [0.26, 0.062, 0.085, 1.7],
  ],
} as const;

/* ---------- 场外森林带（出界区的树木） ---------- */
export const FOREST = {
  /** 距可打区域边界至少这么远 */
  inner: 3.5,
  /** 距可打区域边界至多这么远 */
  outer: 30,
  /** 平均间距 */
  spacing: 4.4,
} as const;

/* ---------- 瞄准预览 ---------- */
export const PREVIEW = {
  /** 每隔几个物理步采样一个轨迹点 */
  sampleEvery: 3,
  maxPoints: 720,
  /** 飞行弹道上的小球数量上限 */
  arcDots: 64,
  /** 落地后滚动路线上的小点数量上限 */
  rollDots: 56,
  /** 弹道点间距 (m) */
  arcSpacing: 1.5,
  /** 滚动点间距 (m) */
  rollSpacing: 0.75,
  /** 方向指示线上的小点数量 */
  dirDots: 26,
  dirSpacing: 0.95,
  /** 是否预览落地后的滚动路线 */
  showRollPath: true,
} as const;

/* ---------- 成绩名称 ---------- */
export const SCORE_TITLES: Readonly<Record<string, string>> = {
  "-3": "信天翁！",
  "-2": "老鹰球！",
  "-1": "小鸟球！",
  "0": "标准杆",
  "1": "柏忌",
  "2": "双柏忌",
  "3": "三柏忌",
};

export const SCORE_TAGS: Readonly<Record<string, string>> = {
  "-3": "信天翁",
  "-2": "老鹰",
  "-1": "小鸟",
  "0": "标准杆",
  "1": "柏忌",
  "2": "双柏忌",
  "3": "三柏忌",
};
```

**Step 6：`packages/core/src/utils.ts`（git mv 后整体重写，完整内容）**

原来是 `Utils` 命名空间对象，这里改成具名导出（客户端在 Task 2 改用具名导入）。

```ts
/* =========================================================
 * 数学与通用工具（纯函数，无 DOM / three.js 依赖）
 * ========================================================= */

export const DEG = Math.PI / 180;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 平滑阶跃：edge0 → 0，edge1 → 1 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 与帧率无关的指数平滑：lambda 越大，跟随越快 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/** 把角度规整到 (-π, π] */
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return current + wrapAngle(target - current) * (1 - Math.exp(-lambda * dt));
}

/** 点 (px,pz) 到线段 (ax,az)-(bx,bz) 的距离 */
export function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const len2 = abx * abx + abz * abz;
  let t = len2 > 0 ? ((px - ax) * abx + (pz - az) * abz) / len2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

/** 可复现的伪随机数（mulberry32）：同一个种子生成同一座球场 */
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 顶点明暗用的确定性哈希，返回 [0,1) */
export function hash2(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * 航向角约定：yaw = 0 时方向为 -Z，yaw 增大向右（+X）转。
 * 方向向量 = (sin yaw, 0, -cos yaw)
 */
export function yawTo(dx: number, dz: number): number {
  return Math.atan2(dx, -dz);
}

/** 相对标准杆的显示：E / +2 / -1 */
export function formatRelative(diff: number): string {
  if (diff === 0) return "E";
  return diff > 0 ? "+" + diff : String(diff);
}
```

**Step 7：`packages/core/src/course-model.ts`（git mv 后按下列规则改写）**

逻辑一行不改，只做这些改动：

- 导入改成 `import { FOREST, TERRAIN } from "./config";`、`import { createRng, distToSegment, lerp, smoothstep } from "./utils";` 和 `import type { CourseBounds, CourseModel, HoleDef, SurfaceKey, Tree, TreeType, Vec2 } from "./types";`。
- 原来 `const T = Config.TERRAIN;` 改成 `const T = TERRAIN;`。
- 函数签名：`export function createModel(def: HoleDef, index: number): CourseModel`。
- 局部变量补类型：`const bunkers = def.bunkers;`（schema 保证存在，不需要 `|| []`，但保留原写法也可）、`const trees: Tree[] = [];`、`const bounds: CourseBounds = {...}`、`const grad: Vec2 = { x: 0, z: 0 };`。
- `function addTree(x: number, z: number, s: number, type: TreeType): void`。
- `surfaceAt(x: number, z: number): SurfaceKey`，返回值是字符串字面量，直接返回即可。
- `undulation(x: number, z: number): number`、`heightAt(x: number, z: number): number`、`distToPath(x: number, z: number): number`、`gradientAt(x: number, z: number): Vec2`。
- 注释保持原文。

**Step 8：`packages/core/src/physics.ts`（git mv 后按下列规则改写）**

逻辑一行不改，只做这些改动：

- 导入改成 `import { CLUBS, PHYSICS, PREVIEW, surfaceParams } from "./config";`（`CLUBS` 仅在需要时导入）、`import { DEG, clamp } from "./utils";` 和 `import type { BallBody, Club, CourseModel, EventSink, Physics, PhysicsEvent, PhysicsEventType, Preview, ShotResult, SurfaceKey, Vec3Target } from "./types";`。
- `const P = PHYSICS; const R = P.ballRadius;`
- 球场引用：`let course: CourseModel | null = null;` 加一个取值函数，公开方法与 `integrate` 开头调用它：

  ```ts
  function requireCourse(): CourseModel {
    if (!course) throw new Error("物理实例尚未设置球场");
    return course;
  }
  ```

  `setCourse(c: CourseModel): void { course = c; }`。在 `place`、`resetToLastSafe`、`hit`、`step`、`simulate`、`distanceToHole`、`integrate` 里把 `course` 换成 `requireCourse()`（每个函数开头取一次局部常量）。
- `function createBody(): BallBody`，`mode: "rest"`、`result: ""` 用字面量。
- `const NO_EVENTS: EventSink = { push() {} };`
- `const preview: Preview = {...}`。
- `function emit(out: EventSink, type: PhysicsEventType, s: BallBody, surface = "", speed = 0): void`。
- `function launchInto(s: BallBody, yaw: number, power: number, club: Club, surfaceKey: SurfaceKey): void`，其中取地面参数改成 `const surface = surfaceParams(surfaceKey);`。
- `function collideTrees(s: BallBody, dt: number, out: EventSink): void`、`function tryHole(s: BallBody, out: EventSink, fromAir: boolean): void`、`function integrate(s: BallBody, dt: number, out: EventSink): void`。
- 对外函数签名：`place(x: number, z: number): void`、`resetToLastSafe(): void`、`hit(yaw: number, power: number, club: Club): void`、`step(dt: number): void`、`getRenderPosition<T extends Vec3Target>(alpha: number, target: T): T`、`simulate(yaw: number, power: number, club: Club): Preview`、`distanceToHole(): number`。
- 返回对象标注：`const api: Physics = { ball, events, setCourse, place, resetToLastSafe, hit, step, simulate, getRenderPosition, distanceToHole }; return api;`。
- 注释保持原文。

**Step 9：`packages/core/src/index.ts`（新文件，完整内容）**

```ts
export * from "./config";
export * from "./course-model";
export * from "./level-schema";
export * from "./physics";
export * from "./types";
export * from "./utils";
```

**Step 10：`packages/levels`**

`packages/levels/package.json`：

```json
{
  "name": "@sunny-golf/levels",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": { "check": "bun run src/cli/check-levels.ts" },
  "dependencies": { "@sunny-golf/core": "workspace:*" }
}
```

`packages/levels/tsconfig.json`：

```json
{
  "extends": "../../tsconfig.base.json",
  "include": ["src", "tests"]
}
```

`packages/levels/src/index.ts`（git mv 后整体重写，完整内容）：

```ts
import { LevelPackSchema, type HoleDef, type LevelPack } from "@sunny-golf/core";
import { z } from "zod";
import morningBay from "./morning-bay.json";
import pineBend from "./pine-bend.json";
import mirrorLake from "./mirror-lake.json";

/** 球场包，按巡回赛顺序。加载时用 schema 校验，字段缺失或类型不对会直接抛错。 */
export const LEVEL_PACKS: readonly LevelPack[] = z.array(LevelPackSchema).parse([
  morningBay,
  pineBend,
  mirrorLake,
]);

/** 全部球洞，按顺序展开 */
export const HOLES: readonly HoleDef[] = LEVEL_PACKS.flatMap((pack) => pack.holes);
```

`packages/levels/src/solver.ts`（git mv 后改写）：逻辑不改。导入改成 `import { CLUBS, PHYSICS, createModel, createPhysics, type Club, type CourseModel, type HoleDef, type Physics } from "@sunny-golf/core";`；`Config.PHYSICS` → `PHYSICS`，`Config.CLUBS[n]` → `CLUBS[n]`；补类型：

```ts
const DT = PHYSICS.fixedTimeStep;
const MAX_STROKES = 12;

interface Plan {
  yaw: number;
  power: number;
  club: Club;
}

export interface ShotRecord {
  club: string;
  power: number;
  result: string;
}

export interface SolveResult {
  ok: boolean;
  strokes?: number;
  shots: ShotRecord[];
  reason?: string;
}

function findPutt(physics: Physics, base: number): Plan | null
function findApproach(physics: Physics, course: CourseModel, base: number): (Plan & { score: number }) | null
export function solveHole(def: HoleDef, index: number): SolveResult
```

`packages/levels/src/cli/check-levels.ts`（git mv 后改写）：逻辑不改。导入改成 `import { HOLES, LEVEL_PACKS } from "../index";` 与 `import { solveHole } from "../solver";`，`HOLES.forEach((def, index) => ...)` 保持。

**Step 11：客户端包描述、脚本与兼容层**

`apps/game/package.json`：

```json
{
  "name": "@sunny-golf/game",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "bun run scripts/build.ts",
    "dev": "bun run scripts/serve.ts",
    "test:smoke": "bun run tests/smoke.mjs",
    "test:parity": "bun run tests/parity.mjs"
  },
  "dependencies": {
    "@sunny-golf/core": "workspace:*",
    "@sunny-golf/levels": "workspace:*",
    "three": "0.160.0"
  },
  "devDependencies": { "@types/three": "0.160.0" }
}
```

`apps/game/tsconfig.json`：

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "lib": ["ES2022", "DOM", "DOM.Iterable"] },
  "include": ["src", "scripts", "tests"]
}
```

`apps/game/src/config.js`（新文件，完整内容；Task 2 迁成 `.ts`）：

```js
import {
  CLUBS,
  FOREST,
  PHYSICS,
  PREVIEW,
  RULES,
  SCORE_TAGS,
  SCORE_TITLES,
  SURFACES,
  TERRAIN,
  VERSION,
} from "@sunny-golf/core";

/* =========================================================
 * 客户端可调参数
 *    物理、地面、球杆、地形、森林、预览、规则、成绩名称来自 @sunny-golf/core，
 *    这里只放输入、相机、渲染与配色。
 * ========================================================= */

export const Config = {
  VERSION,
  PHYSICS,
  SURFACES,
  CLUBS,
  TERRAIN,
  FOREST,
  PREVIEW,
  SCORE_TITLES,
  SCORE_TAGS,

  RULES: {
    ...RULES,
    bestStorageKey: "sunny-golf-3d.best.v1",
  },

  /* ---------- 触控与鼠标输入 ---------- */
  INPUT: {
    shotZoneRatio: 0.56, // 屏幕底部这一比例的区域为"击球区"
    maxPullRatio: 0.36, // 满力度所需拖动长度 = 视口高度 × 该比例
    maxPullMinPx: 140,
    maxPullMaxPx: 320,
    minPullRatio: 0.08, // 拖动长度低于满力度的该比例视为取消
    lookSensitivity: 0.0042, // 转动视角：弧度 / 像素
    pitchSensitivity: 0.003, // 俯仰：弧度 / 像素
    keyboardTurnSpeed: 1.3, // 键盘转向：弧度 / 秒
  },

  /* ---------- 相机 ---------- */
  CAMERA: {
    fovLandscape: 55,
    fovPortrait: 70,
    near: 1,
    far: 2200,
    followDistance: 8.2, // 瞄准时相机到球的距离
    followPitchDefault: 0.3, // 瞄准时俯仰（弧度）
    followPitchMin: 0.08,
    followPitchMax: 1.05,
    lookAhead: 6, // 瞄准时注视点在球前方多远
    flyDistance: 13, // 飞行跟随距离
    flyHeight: 4.2, // 飞行时相机离地基础高度
    flyAltitudeRatio: 0.7, // 相机随球升高的高度比例
    rollDistance: 9.5,
    rollHeight: 3.6,
    holeOrbitDistance: 8.5,
    holeOrbitHeight: 4.6,
    menuOrbitDistance: 30,
    menuOrbitHeight: 12,
    topMinHeight: 42, // 俯视视角的相机高度范围
    topMaxHeight: 330,
    topMargin: 1.35, // 俯视时让球和洞同时入画的余量
    positionLambda: 5, // 位置平滑系数
    lookLambda: 7, // 注视点平滑系数
    yawLambda: 3.5, // 朝向平滑系数
  },

  /* ---------- 渲染 ---------- */
  RENDER: {
    maxPixelRatio: 2, // 限制高分屏像素比，保证手机帧率
    fogNear: 190,
    fogFar: 1250,
    sunDirection: [0.55, 0.78, 0.3], // 指向太阳的方向
  },

  /* ---------- 配色 ---------- */
  COLORS: {
    skyTop: 0x3f9df5,
    skyHorizon: 0xcdeaff,
    fog: 0xcdeaff,
    fairway: 0x63c44b,
    fairwayStripe: 0x58b944,
    green: 0x8fe262,
    greenStripe: 0x80d657,
    rough: 0x3f9c40,
    semiRough: 0x4aab42,
    ob: 0x2d7c3a,
    sand: 0xf3dfa2,
    waterDeep: 0x2a86a8,
    water: 0x35abe8,
    tee: 0x7ad85a,
    ball: 0xffffff,
    flag: 0xff4b4b,
    pine: 0x2f8f52,
    roundTree: 0x55b64c,
    trunk: 0x8a5a3c,
    hill: 0x7fbfa5,
    cloud: 0xffffff,
  },
};
```

`apps/game/src/utils.js`（新文件，临时兼容层，完整内容；Task 2 结束时删除）：

```js
import {
  DEG,
  clamp,
  createRng,
  damp,
  dampAngle,
  distToSegment,
  formatRelative,
  hash2,
  lerp,
  smoothstep,
  wrapAngle,
  yawTo,
} from "@sunny-golf/core";

/** 兼容层：客户端暂时仍按 Utils.xxx 调用，Task 2 改成具名导入后删除本文件。 */
export const Utils = {
  DEG,
  clamp,
  createRng,
  damp,
  dampAngle,
  distToSegment,
  formatRelative,
  hash2,
  lerp,
  smoothstep,
  wrapAngle,
  yawTo,
};
```

`apps/game/src/ball-physics.js`（git mv 后整体重写，完整内容）：

```js
import { createPhysics } from "@sunny-golf/core";

/** 游戏使用的单例 */
export const BallPhysics = createPhysics();
```

`apps/game/scripts/build.ts`（git mv 后改写）：把 `root` 改成 `join(import.meta.dir, "..")`，`outDir` 改成 `join(root, "dist")`，入口 `join(root, "src", "main.js")`（Task 2 结束时改成 `main.ts`），CSS 与模板仍从 `src/` 读，输出 `dist/index.html`，日志改成 `dist/index.html  x.x KB`。其余（`</script` 转义、函数式 replace、外部引用检查）保持不变。

`apps/game/scripts/serve.ts`（git mv 后改写）：把 `root` 改成 `normalize(join(import.meta.dir, "..", "dist"))`，其余不变。

**Step 12：改客户端导入（文件仍是 `.js`）**

逐个文件按下表改导入行，其余内容不动：

| 文件 | 改动 |
| --- | --- |
| `apps/game/src/main.js` | `./physics/index.js` → `./ball-physics.js`；其余相对导入不变 |
| `apps/game/src/scene.js` | `./utils.js` → `./utils.js`（兼容层，路径不变） |
| `apps/game/src/camera.js`、`input.js`、`ui.js`、`audio.js`、`effects.js`、`aim.js`、`game.js`、`state.js` | 相对导入路径不变 |
| `apps/game/src/course/meshes.js` | `import { createModel } from "./model.js";` → `import { createModel } from "@sunny-golf/core";` |
| `apps/game/src/course/index.js` | 不变 |
| `apps/game/src/game.js` | 把 `Config.HOLES` 的引用改成从 `@sunny-golf/levels` 导入的 `HOLES`（`import { HOLES } from "@sunny-golf/levels";`） |

用内容检索确认没有残留的 `Config.HOLES`、`from "./model.js"`、`from "../course/model.js"`、`from "./physics/physics.js"`、`from "../config.js"`（客户端里）。

**Step 13：改测试的导入与路径（文件仍是 `.js` / `.mjs`）**

- `packages/core/tests/physics.test.js`：`import { Config, createModel, createPhysics } from "@sunny-golf/core";`、`import { HOLES } from "@sunny-golf/levels";`。`Config.PHYSICS` / `Config.CLUBS` 等改成对应具名常量。
- `packages/core/tests/course-model.test.js`：`import { createModel } from "@sunny-golf/core";`、`import { HOLES } from "@sunny-golf/levels";`。
- `packages/levels/tests/levels.test.js`：`import { HOLES, LEVEL_PACKS } from "../src/index";`、`import { Config } from "@sunny-golf/core";`（`Config.CLUBS` 等仍可用；把「`Config.HOLES` 与关卡数据是同一份」这条用例改成 `expect(HOLES).toHaveLength(3)`）。
- `packages/levels/tests/check-levels.test.js`：`import { HOLES } from "../src/index";`、`import { solveHole } from "../src/solver";`。
- `apps/game/tests/smoke.mjs`：`join(import.meta.dir, "..", "public", "index.html")` → `join(import.meta.dir, "..", "dist", "index.html")`。
- `apps/game/tests/parity.mjs`：`const root = join(import.meta.dir, "..", "..", "..");`，`next` 改成 `pathToFileURL(join(root, "apps", "game", "dist", "index.html")).href`。

**Step 14：格式化并验证**

```powershell
bun install
bunx biome check --write .
bunx tsc -p packages/core
bunx tsc -p packages/levels
bunx tsc -p apps/game
bun run build
bun run check:levels
bun test
bun run test:smoke
bun run test:parity
```

预期：类型检查零错误；`dist/index.html  556.8 KB`（允许 ±2 KB，差异来自打包顺序）；3 洞校验通过；12 个用例通过；`smoke ok`；`parity ok`（两版停球点逐位相同）。

`bunx biome check --write .` 会把全仓源码格式化成 Biome 风格（双引号、分号、2 空格）。若某条 lint 规则与现有写法冲突且改动有行为风险，可在 `biome.json` 里关闭该规则并在报告里说明。

**Step 15：提交**

```powershell
git add -A packages apps .gitignore
git commit -m "refactor: 重构为 monorepo，抽出 core 与 levels 两个工作区包"
```

（此提交包含目录迁移与新文件，`git add -A` 限定在 `packages`、`apps` 两个目录内。）

---

### Task 2：客户端模块迁移到 TypeScript

按下面四组依次做，每组一个提交，每组结束时 `tsc`、`build`、`test:smoke`、`test:parity` 必须全绿。

**分组**

1. 基础：`config.js`→`config.ts`、`state.js`→`state.ts`、`ball-physics.js`→`ball-physics.ts`、`course/meshes.js`→`course/meshes.ts`、`course/index.js`→`course/index.ts`。提交信息：`refactor: 客户端基础模块迁移到 TypeScript`
2. 渲染：`scene.ts`、`effects.ts`、`aim.ts`、`camera.ts`。提交信息：`refactor: 渲染与相机模块迁移到 TypeScript`
3. 交互与界面：`input.ts`、`ui.ts`、`audio.ts`。提交信息：`refactor: 输入、界面与音频模块迁移到 TypeScript`
4. 流程与入口：`game.ts`、`main.ts`，删除 `utils.js` 兼容层，把 `scripts/build.ts` 的入口改成 `src/main.ts`，把 `tsconfig.base.json` 的 `allowJs` 改成 `false`。提交信息：`refactor: 游戏流程与入口迁移到 TypeScript`

每个文件用 `git mv X.js X.ts` 后改写。

**转换规则（每个文件都适用）**

1. 保持模块的对外形状：仍是 `export const X = (() => { ... })()` 单例，方法名、参数、返回值语义不变。补显式类型，不借机重构逻辑。
2. 导入：
   - 核心常量与函数从 `@sunny-golf/core` 具名导入；类型用 `import type`（`verbatimModuleSyntax` 要求）。
   - `Utils.xxx(...)` 改成具名函数调用 `xxx(...)`，并在文件顶部补齐导入。全部改完后删除 `apps/game/src/utils.ts`（第 4 组）。
   - `Config` 继续从 `./config` 导入；`HOLES` 从 `@sunny-golf/levels` 导入。
   - three.js 保持 `import * as THREE from "three";`。
3. DOM 取元素：`document.getElementById` 可能为 `null`。在 `ui.ts` 里加一个辅助函数并在其他模块复用：

   ```ts
   export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
     const el = document.getElementById(id);
     if (!el) throw new Error("缺少页面元素 #" + id);
     return el as T;
   }
   ```

4. 事件回调按 DOM 类型标注参数（`PointerEvent` / `TouchEvent` / `KeyboardEvent` / `Event` / `WheelEvent`）。
5. `GameState.isAny()` 用了 `arguments`，改成剩余参数：

   ```ts
   export type GameStateName = (typeof S)[keyof typeof S];
   function isAny(...states: GameStateName[]): boolean {
     for (const state of states) if (current === state) return true;
     return false;
   }
   ```

   `TRANSITIONS` 标注为 `Record<GameStateName, GameStateName[]>`；`go(next: GameStateName, payload?: Record<string, unknown>): boolean`；`onChange(fn: (next: GameStateName, prev: GameStateName, payload: Record<string, unknown>) => void): void`。
6. 不允许 `any`（Biome `noExplicitAny`）。用 `unknown` 加收窄，或给出具体类型。
7. `window.SunnyGolf` 在 `main.ts` 里声明：

   ```ts
   declare global {
     interface Window {
       SunnyGolf: typeof import("./game") & Record<string, unknown>;
     }
   }
   ```

   实际写法以能通过类型检查为准，形状必须与 1.0 一致（`Game`、`InputController`、`Game._debug.course`、`Game.getSnapshot()` 等，冒烟与对照测试依赖它们）。
8. `game.ts` 的 `getSnapshot()` 定义并导出 `GameSnapshot` 接口，返回对象字段与 1.0 完全一致。
9. 注释与界面文案保持原文，不翻译、不改写。
10. 每组改完运行：

    ```powershell
    bunx tsc -p packages/core; bunx tsc -p packages/levels; bunx tsc -p apps/game
    bunx biome check --write apps/game/src
    bun run build
    bun run test:smoke
    bun run test:parity
    ```

    全部通过后提交。

---

### Task 3：测试、文档、CI 与变更条目

**Step 1：测试迁到 TypeScript**

- `packages/core/tests/fixtures.ts`（新文件，完整内容）：

  ```ts
  import type { HoleDef } from "../src/index";

  /** 测试用的最小球洞：直球道，30 米外的圆形果岭，洞在果岭中央。 */
  export const FLAT_HOLE: HoleDef = {
    name: "测试洞",
    par: 3,
    seed: 7,
    tee: { x: 0, z: 0 },
    green: { x: 0, z: -30, r: 9, slopeX: 0, slopeZ: 0 },
    hole: { x: 0, z: -30 },
    path: [
      { x: 0, z: 3 },
      { x: 0, z: -30 },
    ],
    fairwayWidth: 13,
    roughWidth: 21,
    bunkers: [],
    waters: [],
    trees: [],
  };
  ```

- `packages/core/tests/physics.test.ts`（`git mv` 后改写）：改用 `FLAT_HOLE`（不再依赖 `@sunny-golf/levels`），保留原来的三条断言：
  1. 推杆在果岭上滚动后停下：把球放在果岭上（`physics.place(0, -25)`），朝洞推一杆（`physics.hit(yawTo(0, -5), 0.3, CLUBS[2])`，方向用 `Math.atan2(hole.x - ball.x, -(hole.z - ball.z))`），步进到 `mode === "rest"`，断言 `ball.result === "stopped"`。
  2. 两个实例互不影响：两个 `createPhysics()` 各自 `setCourse(createModel(FLAT_HOLE, 0))`，给第一个击球并步进，断言第二个的 `ball.mode === "rest"` 且位置不变。
  3. 预览与真实击球的停球点完全一致：`const pv = physics.simulate(yaw, power, club)`，再 `physics.hit(yaw, power, club)` 并步进到静止，断言 `ball.x === pv.x && ball.y === pv.y && ball.z === pv.z`（与原测试相同的严格程度）。
- `packages/core/tests/course-model.test.ts`：改用 `FLAT_HOLE`，保留两条断言：
  1. 发球台在球道上（`surfaceAt(0, 0) === "fairway"`）、洞在果岭内（`surfaceAt(0, -30) === "green"`）、界外判定正确（`surfaceAt(40, 0) === "ob"`）。
  2. 同一洞两次生成的树完全一致（`expect(a.trees).toEqual(b.trees)`）。
- `packages/levels/tests/levels.test.ts`：保留「球场包数量与顺序」「三洞的标准杆依次为 3 / 4 / 5」「第 1 洞关键数值与 1.0 版本一致」；把「`Config.HOLES` 与关卡数据是同一份」换成「三个球场包都通过 schema 校验」（`expect(() => z.array(LevelPackSchema).parse(LEVEL_PACKS)).not.toThrow()`）。
- `packages/levels/tests/check-levels.test.ts`：逻辑不变，导入改成 `../src/index` 与 `../src/solver`。
- `apps/game/tests/smoke.ts`、`apps/game/tests/parity.ts`（`git mv` 后改写）：逻辑不变，加类型。`page.evaluate` 里访问 `window.SunnyGolf` 时，在文件顶部声明：

  ```ts
  declare global {
    interface Window {
      SunnyGolf: {
        Game: {
          _debug: { course: unknown };
          getSnapshot(): { state: string; strokes: number; power: number };
        };
        InputController: { maxPullPx(): number };
      };
    }
  }
  ```

  `parity.ts` 里读取的快照字段按实际结构补全。`package.json` 的 `test:smoke` / `test:parity` 改成 `.ts`。

**Step 2：文档**

- `README.md`：快速开始与脚本表按新的根脚本更新（产物路径 `apps/game/dist/index.html`）；目录表改成 monorepo 结构（`apps/game`、`packages/core`、`packages/levels`、`legacy/`、`docs/`）；补充「开发工具」小节：`bun run check`（类型检查 + lint）、`bun run format`、`bun run ci`。
- `docs/architecture.md`：模块表改成新路径（`apps/game/src/*.ts`、`packages/core/src/*.ts`、`packages/levels/src/*`）；补充包依赖方向（`game → levels → core`）、`core` 不得引用 DOM / three.js 的约束、构建流程（`apps/game/scripts/build.ts` 产出单文件）。
- `docs/level-guide.md`：关卡路径改成 `packages/levels/src/*.json`；说明加载时用 `LevelPackSchema` 校验；校验命令 `bun run check:levels`。
- `CONTRIBUTING.md`：把 `src/levels/*.json` 改成 `packages/levels/src/*.json`；把「保持模块边界」那条改成 `packages/core` 不得引用 DOM 或 three.js；补充提交前必须跑 `bun run check` 与 `bun run ci`；补充 Changesets（功能改动用 `bunx changeset` 记录变更条目）。
- 新增 `docs/adr/0001-monorepo-and-typescript.md`（架构决策记录，中文，300 字以内）：背景、决定（monorepo + TypeScript 严格模式 + Biome + Changesets）、理由、后果。

**Step 3：CI**

`.github/workflows/ci.yml` 整体替换为：

```yaml
name: CI

on:
  push:
    branches: [main]
    tags: ["v*"]
  pull_request:

jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.4.5
      - run: bun install --frozen-lockfile
      - run: bunx playwright install --with-deps chromium
      - run: bun run ci
      - uses: actions/upload-artifact@v4
        with:
          name: sunny-golf-html
          path: apps/game/dist/index.html
```

**Step 4：验证并提交**

```powershell
bunx biome check --write .
bun run ci
git add -A packages apps docs README.md CONTRIBUTING.md .github
git commit -m "test: 测试与文档迁移到 TypeScript，CI 改用工作区脚本"
```

预期：`bun run ci` 退出码 0（类型检查、lint、构建、关卡校验、单元测试、冒烟、对照全部通过）。

---

### Task 4：收尾核对

**Step 1：全量验证**

```powershell
bun run ci
git status --short
git log --oneline -8
```

预期：`ci` 退出码 0；`git status --short` 为空；`git log` 顶部是 Task 3 的提交。

**Step 2：产物核对**

```powershell
$f = Get-Item apps/game/dist/index.html
"bytes=" + $f.Length
$h = Get-Content $f.FullName -Raw -Encoding UTF8
"script_src=" + ([regex]::Matches($h, '<script[^>]+src=')).Count
"link_href=" + ([regex]::Matches($h, '<link[^>]+href=')).Count
```

预期：`script_src=0`、`link_href=0`。

**Step 3：报告**

最终报告必须包含：

1. 每个任务的提交号与一句话说明。
2. `bun run ci` 的完整输出。
3. 与本计划的全部偏差（文件位置、依赖版本、Biome / TypeScript 配置调整、为了通过检查做的非行为性改动）。
4. 未完成或需要主会话决定的事项。

不要 push，不要创建远端，不要部署。
