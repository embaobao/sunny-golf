# M1 工程化与开源仓库 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 4023 行的 `golf.html` 拆成 `src/` 下的 ES 模块，用 Bun 打包成仍可直接双击打开的单文件 `public/index.html`，把关卡迁到 JSON 并加上自动通关校验，建立开源仓库骨架并推送到 GitHub。

**Architecture:** 源码按现有 13 个模块拆成 ES 模块（去掉外层 IIFE），Three.js 改为 npm 依赖并打进产物。`CourseBuilder` 拆成纯数据模型 `course/model.js` 与网格构建 `course/meshes.js`；`BallPhysics` 改写成工厂函数 `createPhysics()`，使物理与地形可以脱离浏览器运行（关卡校验器与后续服务端成绩校验共用）。构建脚本把 CSS 与打包后的 JS 内联进 HTML 模板，产出单文件。

**Tech Stack:** Bun 1.4.5、three@0.160.0、Playwright（冒烟测试）、GitHub Actions。

## 拆分依据（golf.html 行号，已核对）

| 行号 | 内容 |
| --- | --- |
| 1–19 | 文档头，末行是 `<style>` |
| 20–321 | CSS |
| 323–479 | `<body>` 标记 |
| 480–482 | `<script>` 与外层 IIFE 开头 |
| 483–545 | Three.js CDN 加载器（拆分后删除） |
| 546–615 | Utils |
| 616–870 | Config（含 HOLES） |
| 871–957 | GameState |
| 958–1601 | CourseBuilder（`createModel` 在 1067–1225 行，是纯计算） |
| 1602–1815 | SceneManager |
| 1816–2183 | BallPhysics |
| 2184–2355 | Effects |
| 2356–2586 | AimGuide |
| 2587–2731 | CameraController |
| 2732–2902 | InputController |
| 2903–3149 | UIManager |
| 3150–3279 | AudioManager |
| 3280–3988 | Game |
| 3989–4019 | 启动（boot 与 window.SunnyGolf） |
| 4020–4023 | 结尾标签 |

## 执行约束

- 仓库根目录就是当前工作区。`golf-deploy/`（旧版发布快照）写进 `.gitignore`，不提交。
- 拆分期间 `golf.html` 保持原位，作为行为对照基准；全部验证通过后再移到 `legacy/golf.html`。
- 本机 bun 位于 `C:/Users/zm/AppData/Local/WinGet/Packages/Oven-sh.Bun_Microsoft.Winget.Source_8wekyb3d8bbwe/bun-windows-x64/bun.exe`。新开的终端已能直接用 `bun`；如果当前 shell 的 PATH 没刷新，先执行 `$env:Path = "C:/Users/zm/.bun/bin;" + $env:Path`。
- 提交需要 git 身份。`gh auth status` 已登录时，用 `gh api user` 取登录名和 id 设置仓库级身份；未登录则停下来请用户执行 `gh auth login`。
- 每个任务结束提交一次，提交信息用中文并带类型前缀。

---

### Task 0: 仓库骨架与依赖

**Files:**
- Create: `.gitignore`
- Create: `LICENSE`
- Create: `package.json`
- Create: `README.md`
- Create: `tools/serve.mjs`

- [x] **Step 1: 初始化 git 仓库并设置身份**

```powershell
git init -b main
gh auth status
$login = gh api user --jq .login
$id = gh api user --jq .id
git config user.name $login
git config user.email "$id+$login@users.noreply.github.com"
```

预期：`gh auth status` 显示已登录；`git config user.name` 输出登录名。若 `gh auth status` 报令牌失效，停止并请用户先登录。

- [x] **Step 2: 写 `.gitignore`**

```
node_modules/
public/
golf-deploy/
*.log
.DS_Store
```

- [x] **Step 3: 写 `LICENSE`（MIT）**

```
MIT License

Copyright (c) 2026 Sunny Golf contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

- [x] **Step 4: 写 `package.json`**

```json
{
  "name": "sunny-golf",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "description": "晴空高尔夫 3D —— 移动端可玩的 3D 高尔夫游戏",
  "scripts": {
    "build": "bun run tools/build.mjs",
    "dev": "bun run tools/serve.mjs",
    "check:levels": "bun run tools/check-levels.mjs",
    "test": "bun test",
    "test:smoke": "bun run tests/smoke.mjs",
    "test:parity": "bun run tests/parity.mjs",
    "ci": "bun run build && bun run check:levels && bun test && bun run test:smoke"
  },
  "dependencies": {
    "three": "0.160.0"
  },
  "devDependencies": {
    "playwright": "^1.49.0"
  }
}
```

- [x] **Step 5: 写 `tools/serve.mjs`**

```js
import { join, normalize } from "node:path";

const root = normalize(join(import.meta.dir, "..", "public"));
const port = Number(process.env.PORT || 5173);

Bun.serve({
  port,
  async fetch(req) {
    let path = decodeURIComponent(new URL(req.url).pathname);
    if (path === "/") path = "/index.html";
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) return new Response("Forbidden", { status: 403 });
    const blob = Bun.file(file);
    if (!(await blob.exists())) return new Response("Not Found", { status: 404 });
    return new Response(blob);
  }
});

console.log("http://localhost:" + port + "/");
```

- [x] **Step 6: 写 `README.md` 骨架（Task 10 会补全）**

```markdown
# 晴空高尔夫 3D

移动端可玩的 3D 高尔夫游戏。Three.js 驱动，所有模型、材质、贴图与音效均由代码生成。

```bash
bun install
bun run build      # 产出 public/index.html（单文件，可直接双击打开）
bun run dev        # 本地预览 http://localhost:5173/
```
```

- [x] **Step 7: 安装依赖与测试浏览器**

```powershell
bun install
bunx playwright install chromium
```

预期：`bun install` 输出 `+ three@0.160.0` 与 `+ playwright@1.x.x`；`playwright install` 下载 Chromium 并以 `chromium ... downloaded` 结束。仓库根目录出现 `bun.lock`。

- [x] **Step 8: 提交**

```powershell
git add -A
git commit -m "chore: 初始化仓库骨架与依赖"
```

### Task 1: 构建脚本与页面模板

**Files:**
- Create: `tools/build.mjs`
- Create: `src/index.html`
- Create: `src/styles.css`
- Create: `src/main.js`

- [x] **Step 1: 抽取样式**

把 `golf.html` 第 20–321 行（`<style>` 内的全部 CSS，不含 `<style>` 与 `</style>` 标签）原样写入 `src/styles.css`。

- [x] **Step 2: 写页面模板 `src/index.html`**

内容 = `golf.html` 第 1–18 行（文档头到注释结束） + 下面这段占位结构 + `golf.html` 第 324–479 行（从 `<canvas id="scene" ...>` 到 `</div>` 结束，即 `<script>` 之前的所有标记） + 结尾标签：

```html
<style>
/*__INLINE_CSS__*/
</style>
</head>
<body>
<!-- 第 324–479 行的标记原样放在这里 -->
<script>
/*__INLINE_JS__*/
</script>
</body>
</html>
```

- [x] **Step 3: 写入口骨架 `src/main.js`**

```js
// 入口：按依赖顺序装配各模块（拆分期间逐步补全）
console.info("sunny-golf boot");
```

- [x] **Step 4: 写构建脚本 `tools/build.mjs`**

```js
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const outDir = join(root, "public");

const result = await Bun.build({
  entrypoints: [join(root, "src", "main.js")],
  target: "browser",
  format: "iife",
  minify: true
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

const js = await result.outputs[0].text();
const css = await readFile(join(root, "src", "styles.css"), "utf8");
const template = await readFile(join(root, "src", "index.html"), "utf8");

// 内联脚本里不能出现会提前结束 script 标签的字符串
const safeJs = js.replaceAll("</script", "<\\/script");
// 用函数做替换值，避免打包结果里的 $ 被当成替换模式
const html = template
  .replace("/*__INLINE_CSS__*/", () => css)
  .replace("/*__INLINE_JS__*/", () => safeJs);

if (/<script[^>]+src=|<link[^>]+href=/i.test(html)) {
  console.error("产物包含外部资源引用，违反单文件约束");
  process.exit(1);
}

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, "index.html"), html);
console.log("public/index.html  " + (Buffer.byteLength(html) / 1024).toFixed(1) + " KB");
```

如果 `format: "iife"` 在当前 Bun 版本不可用，改成 `format: "esm"` 并把模板里的 `<script>` 改成 `<script type="module">`（内联模块脚本在 file:// 下同样可用）。

- [x] **Step 5: 构建并确认产物**

```powershell
bun run build
```

预期：输出 `public/index.html  x.x KB`；用浏览器打开 `public/index.html`，能看到开始界面与 HUD 的静态标记，控制台只有一条 `sunny-golf boot`。此时游戏还没接上，这是预期状态。

- [x] **Step 6: 提交**

```powershell
git add -A
git commit -m "feat: 构建脚本与页面模板"
```

### Task 2: 冒烟测试（先红）

**Files:**
- Create: `tests/smoke.mjs`

- [x] **Step 1: 写冒烟测试**

```js
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const file = pathToFileURL(join(import.meta.dir, "..", "public", "index.html")).href;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 768 }, hasTouch: true });
const problems = [];
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") problems.push(m.type() + ": " + m.text());
});
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));

await page.goto(file);
await page.waitForFunction(() => {
  const G = window.SunnyGolf;
  return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
}, null, { timeout: 30000 });

await page.getByRole("button", { name: "开始挥杆" }).click();
await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, { timeout: 15000 });

// 用合成触摸事件完成一次下拉蓄力并击球
const shot = await page.evaluate(async () => {
  const G = window.SunnyGolf;
  const canvas = document.getElementById("scene");
  const mk = (x, y) => new Touch({ identifier: 1, target: canvas, clientX: x, clientY: y });
  const fire = (type, pts) => canvas.dispatchEvent(new TouchEvent(type, {
    cancelable: true, bubbles: true,
    touches: pts.map((p) => mk(p[0], p[1])),
    targetTouches: pts.map((p) => mk(p[0], p[1])),
    changedTouches: pts.map((p) => mk(p[0], p[1]))
  }));
  const sx = innerWidth / 2, sy = innerHeight * 0.5;
  const L = G.InputController.maxPullPx() * 0.7;
  fire("touchstart", [[sx, sy]]);
  fire("touchmove", [[sx, sy + L]]);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const power = G.Game.getSnapshot().power;
  fire("touchend", [[sx, sy + L]]);
  return { power, state: G.Game.getSnapshot().state };
});
if (!(shot.power > 0.6 && shot.state !== "aiming")) {
  throw new Error("击球未生效: " + JSON.stringify(shot));
}

await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, { timeout: 60000 });
const snap = await page.evaluate(() => window.SunnyGolf.Game.getSnapshot());
if (snap.strokes !== 1) throw new Error("杆数应为 1，实际 " + snap.strokes);

await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("smoke ok");
```

- [x] **Step 2: 运行，确认失败**

```powershell
bun run test:smoke
```

预期：失败，`page.waitForFunction: Timeout 30000ms exceeded`（此时 `window.SunnyGolf` 还不存在）。这就是红灯。

- [x] **Step 3: 提交**

```powershell
git add -A
git commit -m "test: 加入冒烟测试（当前为红灯）"
```

### Task 3: Utils、Config 与关卡 JSON

**Files:**
- Create: `src/utils.js`
- Create: `src/config.js`
- Create: `src/levels/morning-bay.json`
- Create: `src/levels/pine-bend.json`
- Create: `src/levels/mirror-lake.json`
- Create: `src/levels/index.js`
- Create: `tests/levels.test.js`
- Modify: `src/main.js`

- [x] **Step 1: 搬 `Utils`**

把 `golf.html` 第 546–615 行原样写入 `src/utils.js`，把 `const Utils = {` 改成 `export const Utils = {`。用内容检索在这段代码里查 `Config`：有引用就在文件顶部加 `import { Config } from "./config.js";`，没有就不加。

- [x] **Step 2: 搬 `Config` 并把 `HOLES` 迁到 JSON**

把 `golf.html` 第 616–870 行写入 `src/config.js`，把 `const Config = {` 改成 `export const Config = {`。把其中的 `HOLES: [ ... ]` 整个数组剪切出来，按三洞拆成三个文件，字段名与对象结构完全不变：

```json
{
  "id": "morning-bay",
  "name": "晨露湾",
  "holes": [
    { /* 原第 1 洞对象，原样 */ }
  ]
}
```

三个文件的 `id` 与 `name` 依次是 `morning-bay` / 晨露湾、`pine-bend` / 松风拐角、`mirror-lake` / 镜湖长廊。然后在 `src/config.js` 顶部加 `import { HOLES } from "./levels/index.js";`，并把 `HOLES: [ ... ]` 换成 `HOLES: HOLES,`。

- [x] **Step 3: 写 `src/levels/index.js`**

```js
import morningBay from "./morning-bay.json";
import pineBend from "./pine-bend.json";
import mirrorLake from "./mirror-lake.json";

/** 球场包，按巡回赛顺序 */
export const LEVEL_PACKS = [morningBay, pineBend, mirrorLake];

/** 全部球洞，按顺序展开 */
export const HOLES = LEVEL_PACKS.flatMap((pack) => pack.holes);
```

- [x] **Step 4: 写关卡单元测试 `tests/levels.test.js`**

```js
import { test, expect } from "bun:test";
import { HOLES, LEVEL_PACKS } from "../src/levels/index.js";
import { Config } from "../src/config.js";

test("球场包数量与顺序", () => {
  expect(LEVEL_PACKS.map((p) => p.id)).toEqual(["morning-bay", "pine-bend", "mirror-lake"]);
});

test("三洞的标准杆依次为 3 / 4 / 5", () => {
  expect(HOLES.map((h) => h.par)).toEqual([3, 4, 5]);
});

test("Config.HOLES 与关卡数据是同一份", () => {
  expect(Config.HOLES).toBe(HOLES);
});

test("第 1 洞关键数值与 1.0 版本一致", () => {
  const h = HOLES[0];
  expect(h.tee.x).toBe(0);
  expect(h.tee.z).toBe(0);
  expect(h.green.x).toBe(0);
  expect(h.green.z).toBe(-50);
  expect(h.green.r).toBe(9.5);
  expect(h.hole.x).toBe(1.6);
  expect(h.hole.z).toBe(-53);
  expect(h.fairwayWidth).toBe(13);
  expect(h.roughWidth).toBe(21);
});
```

- [x] **Step 5: 临时接上入口并运行测试**

`src/main.js` 暂时改成：

```js
import { Config } from "./config.js";
import { Utils } from "./utils.js";

window.SunnyGolf = { Config, Utils };
```

```powershell
bun test
bun run build
```

预期：`bun test` 4 个用例全部通过；构建成功。`bun run test:smoke` 仍然失败（游戏未接上），符合预期。

- [x] **Step 6: 提交**

```powershell
git add -A
git commit -m "refactor: 拆出 Utils 与 Config，关卡迁到 JSON"
```

### Task 4: GameState 与 CourseBuilder（模型与网格分离）

**Files:**
- Create: `src/state.js`
- Create: `src/course/model.js`
- Create: `src/course/meshes.js`
- Create: `src/course/index.js`
- Create: `tests/course-model.test.js`
- Modify: `src/main.js`

- [x] **Step 1: 搬 `GameState`**

把 `golf.html` 第 871–957 行写入 `src/state.js`，把 `const GameState = (() => {` 改成 `export const GameState = (() => {`。按引用情况加 `import { Config } from "./config.js";` 与 `import { Utils } from "./utils.js";`。

- [x] **Step 2: 写纯数据模型 `src/course/model.js`**

把 `golf.html` 第 1067–1225 行的 `createModel` 函数搬进来，文件顶部加：

```js
import { Config } from "../config.js";
import { Utils } from "../utils.js";

const T = Config.TERRAIN;

/** 球场数据模型：纯计算，不依赖 three.js 与 DOM，浏览器与 Bun 共用 */
export function createModel(def, index) {
```

函数体原样保留（它用到 `T`、`Config`、`Utils`；已核对 958–1066 行只有贴图与材质函数，没有被模型引用的辅助函数），只把结尾的 `return { ... }` 去掉五个视图占位字段，改成：

```js
  return {
    def: def, index: index, bounds: bounds, waterLevel: waterLevel, trees: trees, green: green,
    tee: { x: def.tee.x, z: def.tee.z, y: teeH },
    hole: hole,
    heightAt: heightAt, surfaceAt: surfaceAt, gradientAt: gradientAt, distToPath: distToPath
  };
}
```

- [x] **Step 3: 写网格构建 `src/course/meshes.js`**

把 `golf.html` 第 958–1066 行（`ensureShared`、`createShadowMaterial`）和第 1227–1597 行（`buildTerrain` 到 `build`）搬进来，文件顶部加：

```js
import * as THREE from "three";
import { Config } from "../config.js";
import { Utils } from "../utils.js";
import { createModel } from "./model.js";
```

把 `function createShadowMaterial()` 改成 `export function createShadowMaterial()`，把 `function build(def, index)` 改成 `export function build(def, index)`，函数体保持不变（`createModel` 现在来自 import）。

- [x] **Step 4: 写 `src/course/index.js`**

```js
import { build, createShadowMaterial } from "./meshes.js";

/** 对外接口保持不变：Game 里仍然调用 CourseBuilder.build(def, index) */
export const CourseBuilder = { build, createShadowMaterial };
```

- [x] **Step 5: 写模型测试 `tests/course-model.test.js`**

```js
import { test, expect } from "bun:test";
import { createModel } from "../src/course/model.js";
import { HOLES } from "../src/levels/index.js";

test("第 1 洞：发球台在球道上，洞在果岭内，界外判定正确", () => {
  const m = createModel(HOLES[0], 0);
  expect(m.surfaceAt(m.tee.x, m.tee.z)).toBe("fairway");
  expect(m.surfaceAt(m.hole.x, m.hole.z)).toBe("green");
  expect(m.surfaceAt(999, 999)).toBe("ob");
  expect(m.heightAt(m.tee.x, m.tee.z)).toBeCloseTo(m.tee.y, 6);
});

test("同一洞两次生成的树完全一致（确定性）", () => {
  const a = createModel(HOLES[1], 1);
  const b = createModel(HOLES[1], 1);
  expect(a.trees.length).toBe(b.trees.length);
  expect(a.trees.map((t) => [t.x, t.z, t.s])).toEqual(b.trees.map((t) => [t.x, t.z, t.s]));
});
```

如果第二个用例失败，说明树的位置不是确定性的（`def.seed` 缺失或随机数回退到 `Math.random`）。修法：给三洞的 JSON 补上固定 `seed`，并确认 `Utils.createRng` 只用种子。服务端成绩校验依赖这一点。

- [x] **Step 6: 运行测试并接上入口**

`src/main.js` 增加 `import { GameState } from "./state.js";` 与 `import { CourseBuilder } from "./course/index.js";`，并挂到 `window.SunnyGolf`。

```powershell
bun test
bun run build
```

预期：`bun test` 6 个用例全部通过；构建成功。

- [x] **Step 7: 提交**

```powershell
git add -A
git commit -m "refactor: 拆出 GameState，CourseBuilder 分离模型与网格"
```

### Task 5: SceneManager、Effects、AimGuide

**Files:**
- Create: `src/scene.js`
- Create: `src/effects.js`
- Create: `src/aim.js`
- Modify: `src/main.js`

- [x] **Step 1: 搬三个模块**

分别把 `golf.html` 第 1602–1815、2184–2355、2356–2586 行写入 `src/scene.js`、`src/effects.js`、`src/aim.js`，把各自的 `const X = (() => {` 改成 `export const X = (() => {`。

每个文件按引用情况加 import（用内容检索确认，不要凭印象）：

- 用到 `THREE` 的加 `import * as THREE from "three";`
- 用到 `Config` / `Utils` / `GameState` / `Effects` 的加对应的 `import { ... } from "./xxx.js";`（`scene.js` 在 `resize` 里调用了 `Effects.resize`，需要 import Effects）

- [x] **Step 2: 接上入口并构建**

`src/main.js` 导入这三个模块并挂到 `window.SunnyGolf`。

```powershell
bun run build
```

预期：构建成功，无未解析的标识符错误。

- [x] **Step 3: 提交**

```powershell
git add -A
git commit -m "refactor: 拆出 SceneManager、Effects、AimGuide"
```

### Task 6: BallPhysics 工厂化

**Files:**
- Create: `src/physics/physics.js`
- Create: `src/physics/index.js`
- Create: `tests/physics.test.js`
- Modify: `src/main.js`

- [x] **Step 1: 改成工厂函数**

把 `golf.html` 第 1816–2183 行写入 `src/physics/physics.js`。把开头的

```js
const BallPhysics = (() => {
```

改成

```js
/** 创建一个独立的物理实例：球、预览、事件队列都属于这个实例 */
export function createPhysics() {
```

并把文件结尾的 `})();` 改成 `}`。文件顶部加：

```js
import { Config } from "../config.js";
import { Utils } from "../utils.js";
```

函数体其余部分不动。

- [x] **Step 2: 写 `src/physics/index.js`**

```js
import { createPhysics } from "./physics.js";

/** 游戏使用的单例 */
export const BallPhysics = createPhysics();
export { createPhysics };
```

- [x] **Step 3: 写物理测试 `tests/physics.test.js`**

```js
import { test, expect } from "bun:test";
import { createPhysics } from "../src/physics/physics.js";
import { createModel } from "../src/course/model.js";
import { Config } from "../src/config.js";
import { HOLES } from "../src/levels/index.js";

const putter = Config.CLUBS[2];
const driver = Config.CLUBS[0];

test("推杆在果岭上滚动后停下", () => {
  const course = createModel(HOLES[0], 0);
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.green.x, course.green.z + 3);
  const r = p.simulate(0, 0.5, putter);
  expect(["stopped", "holed"]).toContain(r.result);
  expect(course.surfaceAt(r.x, r.z)).toBe("green");
});

test("两个实例互不影响", () => {
  const course = createModel(HOLES[0], 0);
  const a = createPhysics();
  const b = createPhysics();
  a.setCourse(course);
  b.setCourse(course);
  a.place(0, 0);
  b.place(course.green.x, course.green.z);
  a.hit(0, 1, driver);
  expect(a.ball.mode).toBe("air");
  expect(b.ball.mode).toBe("rest");
});

test("预览与真实击球的停球点完全一致", () => {
  const course = createModel(HOLES[0], 0);
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));
  const pv = p.simulate(yaw, 0.8, driver);
  const expected = { x: pv.x, z: pv.z };
  p.hit(yaw, 0.8, driver);
  const dt = Config.PHYSICS.fixedTimeStep;
  for (let i = 0; i < 100000 && (p.ball.mode === "air" || p.ball.mode === "roll"); i++) p.step(dt);
  expect(p.ball.x).toBeCloseTo(expected.x, 6);
  expect(p.ball.z).toBeCloseTo(expected.z, 6);
});
```

- [x] **Step 4: 运行测试并接上入口**

`src/main.js` 导入 `BallPhysics` 并挂到 `window.SunnyGolf`。

```powershell
bun test
bun run build
```

预期：`bun test` 9 个用例全部通过；构建成功。

- [x] **Step 5: 提交**

```powershell
git add -A
git commit -m "refactor: BallPhysics 改为工厂函数，物理可在 Bun 中独立运行"
```

### Task 7: Camera、Input、UI、Audio

**Files:**
- Create: `src/camera.js`
- Create: `src/input.js`
- Create: `src/ui.js`
- Create: `src/audio.js`
- Modify: `src/main.js`

- [x] **Step 1: 搬四个模块**

分别把 `golf.html` 第 2587–2731、2732–2902、2903–3149、3150–3279 行写入 `src/camera.js`、`src/input.js`、`src/ui.js`、`src/audio.js`，把各自的 `const X = (() => {` 改成 `export const X = (() => {`，并按引用情况加 import（`Config`、`Utils`、`GameState`、`THREE`）。`camera.js` 在模块顶层有 `const S = GameState.S;`，所以必须 import GameState。

- [x] **Step 2: 接上入口并构建**

```powershell
bun run build
```

预期：构建成功。

- [x] **Step 3: 提交**

```powershell
git add -A
git commit -m "refactor: 拆出 Camera、Input、UI、Audio"
```

### Task 8: Game 与入口装配，冒烟转绿

**Files:**
- Create: `src/game.js`
- Create: `tests/parity.mjs`
- Modify: `src/main.js`（整体替换）

- [x] **Step 1: 搬 `Game`**

把 `golf.html` 第 3280–3988 行写入 `src/game.js`，把 `const Game = (() => {` 改成 `export const Game = (() => {`。文件顶部加：

```js
import * as THREE from "three";
import { Config } from "./config.js";
import { Utils } from "./utils.js";
import { GameState } from "./state.js";
import { CourseBuilder } from "./course/index.js";
import { SceneManager } from "./scene.js";
import { BallPhysics } from "./physics/index.js";
import { Effects } from "./effects.js";
import { AimGuide } from "./aim.js";
import { CameraController } from "./camera.js";
import { InputController } from "./input.js";
import { UIManager } from "./ui.js";
import { AudioManager } from "./audio.js";
```

如果 `game.js` 里没有用到 `THREE`，删掉第一行 import（构建器会报未使用但不会失败，保持干净）。`loadHole` 里的 `CourseBuilder.build(Config.HOLES[index], index)` 保持不变。

- [x] **Step 2: 写入口 `src/main.js`（整体替换）**

```js
import { Config } from "./config.js";
import { Utils } from "./utils.js";
import { GameState } from "./state.js";
import { CourseBuilder } from "./course/index.js";
import { SceneManager } from "./scene.js";
import { BallPhysics } from "./physics/index.js";
import { Effects } from "./effects.js";
import { AimGuide } from "./aim.js";
import { CameraController } from "./camera.js";
import { InputController } from "./input.js";
import { UIManager } from "./ui.js";
import { AudioManager } from "./audio.js";
import { Game } from "./game.js";

/** 暴露模块引用，方便在控制台里调参、调试与自动化测试 */
window.SunnyGolf = {
  Config, Utils, GameState, Game,
  CourseBuilder, SceneManager, BallPhysics,
  CameraController, InputController, UIManager, AudioManager, Effects, AimGuide
};

async function boot() {
  UIManager.init();
  try {
    UIManager.setBootStatus("正在生成球场…");
    // 先让浏览器把提示画出来，再做同步的初始化
    await new Promise((resolve) => requestAnimationFrame(() => window.setTimeout(resolve, 0)));
    Game.init();
    UIManager.bootDone();
  } catch (err) {
    console.error(err);
    UIManager.bootError(err && err.message ? err.message : String(err));
  }
}

boot();
```

- [x] **Step 3: 构建并跑冒烟测试（转绿）**

```powershell
bun run build
bun run test:smoke
```

预期：构建输出 `public/index.html  xxx.x KB`（约 600–800 KB，因为包含 three）；冒烟测试输出 `smoke ok`。

- [x] **Step 4: 写行为对照测试 `tests/parity.mjs`**

```js
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const legacy = pathToFileURL(join(root, process.env.LEGACY_HTML || "golf.html")).href;
const next = pathToFileURL(join(root, "public", "index.html")).href;

const browser = await chromium.launch();
const results = [];
for (const [name, url] of [["legacy", legacy], ["new", next]]) {
  const page = await browser.newPage({ viewport: { width: 640, height: 768 }, hasTouch: true });
  await page.goto(url);
  await page.waitForFunction(() => {
    const G = window.SunnyGolf;
    return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
  }, null, { timeout: 30000 });
  await page.getByRole("button", { name: "开始挥杆" }).click();
  await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, { timeout: 15000 });
  await page.evaluate(async () => {
    const G = window.SunnyGolf;
    const canvas = document.getElementById("scene");
    const mk = (x, y) => new Touch({ identifier: 1, target: canvas, clientX: x, clientY: y });
    const fire = (type, pts) => canvas.dispatchEvent(new TouchEvent(type, {
      cancelable: true, bubbles: true,
      touches: pts.map((p) => mk(p[0], p[1])),
      targetTouches: pts.map((p) => mk(p[0], p[1])),
      changedTouches: pts.map((p) => mk(p[0], p[1]))
    }));
    const sx = innerWidth / 2, sy = innerHeight * 0.5;
    const L = G.InputController.maxPullPx() * 0.7;
    fire("touchstart", [[sx, sy]]);
    fire("touchmove", [[sx, sy + L]]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    fire("touchend", [[sx, sy + L]]);
  });
  await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, { timeout: 60000 });
  const snap = await page.evaluate(() => window.SunnyGolf.Game.getSnapshot());
  results.push({ name, ball: snap.ball, strokes: snap.strokes });
  await page.close();
}
await browser.close();

const dx = Math.abs(results[0].ball.x - results[1].ball.x);
const dz = Math.abs(results[0].ball.z - results[1].ball.z);
console.log(JSON.stringify(results));
if (dx > 0.01 || dz > 0.01) {
  console.error("停球点不一致: dx=" + dx + " dz=" + dz);
  process.exit(1);
}
console.log("parity ok");
```

- [x] **Step 5: 运行对照测试**

```powershell
bun run test:parity
```

预期：输出两版的停球坐标并以 `parity ok` 结束（两版差异应小于 1 厘米）。旧版需要联网从 CDN 加载 Three.js，所以这个测试只在本地跑，不进 CI。

- [x] **Step 6: 提交**

```powershell
git add -A
git commit -m "feat: 装配入口，拆出 Game，冒烟与行为对照测试通过"
```

### Task 9: 关卡校验器

**Files:**
- Create: `tools/level-solver.mjs`
- Create: `tools/check-levels.mjs`
- Create: `tests/check-levels.test.js`

- [x] **Step 1: 写求解器 `tools/level-solver.mjs`**

```js
import { Config } from "../src/config.js";
import { createModel } from "../src/course/model.js";
import { createPhysics } from "../src/physics/physics.js";

const DT = Config.PHYSICS.fixedTimeStep;
const MAX_STROKES = 12;

/** 在果岭上找一记能进洞的推杆 */
function findPutt(physics, base) {
  const putter = Config.CLUBS[2];
  for (let d = -0.12; d <= 0.1201; d += 0.01) {
    for (let p = 0.05; p <= 1.0001; p += 0.025) {
      const r = physics.simulate(base + d, p, putter);
      if (r.result === "holed") return { yaw: base + d, power: p, club: putter };
    }
  }
  return null;
}

/** 在球道上找一记离洞最近、且不会落水或出界的木杆或铁杆 */
function findApproach(physics, course, base) {
  const b = physics.ball;
  const dist = Math.hypot(course.hole.x - b.x, course.hole.z - b.z);
  const club = dist > 60 ? Config.CLUBS[0] : Config.CLUBS[1];
  let best = null;
  for (let d = -0.3; d <= 0.3001; d += 0.02) {
    for (let p = 0.3; p <= 1.0001; p += 0.025) {
      const r = physics.simulate(base + d, p, club);
      if (r.result !== "stopped") continue;
      const surf = course.surfaceAt(r.x, r.z);
      if (surf !== "green" && surf !== "fairway" && surf !== "rough") continue;
      const toHole = Math.hypot(course.hole.x - r.x, course.hole.z - r.z);
      const score = toHole - (surf === "green" ? 60 : 0);
      if (!best || score < best.score) best = { yaw: base + d, power: p, club, score };
    }
  }
  return best;
}

/** 贪心求解一洞：返回 { ok, strokes, shots, reason } */
export function solveHole(def, index) {
  const course = createModel(def, index);
  const physics = createPhysics();
  physics.setCourse(course);
  physics.place(course.tee.x, course.tee.z);
  const shots = [];
  for (let stroke = 1; stroke <= MAX_STROKES; stroke++) {
    const b = physics.ball;
    const base = Math.atan2(course.hole.x - b.x, -(course.hole.z - b.z));
    const plan = course.surfaceAt(b.x, b.z) === "green"
      ? findPutt(physics, base)
      : findApproach(physics, course, base);
    if (!plan) return { ok: false, reason: "第 " + stroke + " 杆找不到可行方案", shots };
    physics.hit(plan.yaw, plan.power, plan.club);
    for (let i = 0; i < 200000 && (physics.ball.mode === "air" || physics.ball.mode === "roll"); i++) physics.step(DT);
    const result = physics.ball.result;
    shots.push({ club: plan.club.id, power: Math.round(plan.power * 1000) / 1000, result });
    if (result === "holed") return { ok: true, strokes: stroke, shots };
    if (result === "water" || result === "ob") {
      physics.resetToLastSafe();
      stroke++;
    }
  }
  return { ok: false, reason: "超过 " + MAX_STROKES + " 杆仍未进洞", shots };
}
```

- [x] **Step 2: 写命令行入口 `tools/check-levels.mjs`**

```js
import { HOLES, LEVEL_PACKS } from "../src/levels/index.js";
import { solveHole } from "./level-solver.mjs";

let failed = 0;
HOLES.forEach((def, index) => {
  const pack = LEVEL_PACKS.find((p) => p.holes.includes(def));
  const label = (pack ? pack.name : "?") + " · " + def.name;
  const res = solveHole(def, index);
  if (res.ok) {
    console.log("通过  " + label + "  标准杆 " + def.par + "  可 " + res.strokes + " 杆通关");
  } else {
    failed++;
    console.error("失败  " + label + "  " + res.reason);
  }
});

if (failed) {
  console.error(failed + " 洞未通过校验");
  process.exit(1);
}
console.log("全部 " + HOLES.length + " 洞通过校验");
```

- [x] **Step 3: 写测试 `tests/check-levels.test.js`**

```js
import { test, expect } from "bun:test";
import { HOLES } from "../src/levels/index.js";
import { solveHole } from "../tools/level-solver.mjs";

for (const [index, def] of HOLES.entries()) {
  test(def.name + " 可在标准杆 +3 以内通关", () => {
    const res = solveHole(def, index);
    expect(res.ok).toBe(true);
    expect(res.strokes).toBeLessThanOrEqual(def.par + 3);
  });
}
```

- [x] **Step 4: 运行校验器与测试**

```powershell
bun run check:levels
bun test
```

预期：校验器对三洞各输出一行「通过」，最后一行 `全部 3 洞通过校验`；贪心求解器的杆数大约是 2 / 2 / 4（不保证最优）。`bun test` 12 个用例全部通过。

- [x] **Step 5: 提交**

```powershell
git add -A
git commit -m "feat: 关卡校验器，自动确认每洞可通关"
```

### Task 10: 文档

**Files:**
- Modify: `README.md`
- Create: `CONTRIBUTING.md`
- Create: `docs/architecture.md`
- Create: `docs/level-guide.md`
- Create: `.github/ISSUE_TEMPLATE/bug_report.md`
- Create: `.github/ISSUE_TEMPLATE/feature_request.md`
- Create: `.github/pull_request_template.md`

- [x] **Step 1: 写 `README.md`（整体替换）**

```markdown
# 晴空高尔夫 3D

移动端可玩的 3D 高尔夫游戏，风格参考任天堂的马力欧高尔夫。Three.js 驱动，所有模型、材质、贴图与音效均由代码生成，不依赖任何外部素材文件。

## 玩法

- 触控击球：上半屏拖动转视角，下半屏按住向后拉蓄力，松手击球；方向是拖动方向的反方向，长度决定力度。
- 三种球杆：木杆（远距）、铁杆（高抛）、推杆（贴地）。
- 完整物理：抛物线飞行、落地弹跳、草地摩擦滚动、沙坑减速、落水与出界罚杆。
- 三洞巡回赛（标准杆 3 / 4 / 5），每洞最多 10 杆；进洞后显示成绩名（小鸟球、老鹰球、柏忌等）。
- 桌面端：鼠标操作相同；键盘 1 / 2 / 3 选杆、方向键转视角、v 切换俯视、m 静音、p 暂停。

## 快速开始

```bash
bun install
bun run build      # 产出 public/index.html（单文件，可直接双击打开）
bun run dev        # 本地预览 http://localhost:5173/
```

## 脚本

| 命令 | 作用 |
| --- | --- |
| `bun run build` | 打包并内联成单文件 `public/index.html` |
| `bun run dev` | 静态服务预览构建产物 |
| `bun run check:levels` | 用物理核心自动求解，确认每一洞可通关 |
| `bun test` | 单元测试 |
| `bun run test:smoke` | 无头浏览器冒烟测试（先执行 `bunx playwright install chromium`） |
| `bun run test:parity` | 新旧版本行为对照（只在本地跑，旧版需要联网） |
| `bun run ci` | 构建、关卡校验、单元测试、冒烟测试依次执行 |

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/` | 游戏源码，按模块拆分 |
| `src/levels/` | 关卡数据（JSON） |
| `tools/` | 构建、本地服务、关卡校验 |
| `tests/` | 单元测试与浏览器测试 |
| `legacy/golf.html` | 1.0 单文件版本（Three.js 走 CDN），保留作对照 |
| `docs/` | 架构说明、关卡制作指南、设计提案与实施计划 |

## 文档

- [架构说明](docs/architecture.md)
- [关卡制作指南](docs/level-guide.md)
- [贡献指南](CONTRIBUTING.md)

## 许可证

[MIT](LICENSE)
```

- [x] **Step 2: 写 `CONTRIBUTING.md`**

```markdown
# 贡献指南

## 环境

需要 Bun 1.4 或更高版本。

```bash
bun install
bunx playwright install chromium
```

## 提交前检查

```bash
bun run ci
```

四项全部通过后再提交：构建、关卡校验、单元测试、冒烟测试。

## 提交规范

提交信息用中文，带类型前缀：feat、fix、refactor、docs、test、chore。

## 新增或修改关卡

只改 `src/levels/*.json`，然后运行 `bun run check:levels`。校验器会用物理核心自动求解每一洞，不能通关的关卡不会被接受。字段说明见 [关卡制作指南](docs/level-guide.md)。

## 代码风格

- 保持模块边界：物理与地形（`src/physics/`、`src/course/model.js`）不得引用 DOM 或 three.js。
- 所有可调参数放 `Config`，不要在逻辑里写魔法数字。
- 关键逻辑写中文注释，说明为什么这样做。
```

- [x] **Step 3: 写 `docs/architecture.md`**

```markdown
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
```

- [x] **Step 4: 写 `docs/level-guide.md`**

```markdown
# 关卡制作指南

关卡放在 `src/levels/*.json`，一个文件是一个球场，包含若干洞。字段名与结构必须与现有文件一致。

## 文件结构

```json
{
  "id": "morning-bay",
  "name": "晨露湾",
  "holes": [
    {
      "name": "晨露湾 1",
      "par": 3,
      "seed": 1,
      "tee": { "x": 0, "z": 0 },
      "green": { "x": 0, "z": -50, "r": 9.5, "slopeX": 0.018, "slopeZ": -0.014 },
      "hole": { "x": 1.6, "z": -53 },
      "path": [{ "x": 0, "z": 3 }, { "x": 0, "z": -50 }],
      "fairwayWidth": 13,
      "roughWidth": 21,
      "bunkers": [{ "x": 10.5, "z": -41, "r": 4.4 }],
      "waters": [{ "x": -12.5, "z": -27, "r": 8.5 }],
      "trees": [{ "x": 5, "z": -20, "s": 1, "type": "pine" }]
    }
  ]
}
```

## 字段说明

| 字段 | 含义 |
| --- | --- |
| `seed` | 场外森林的随机种子，同一洞每次生成结果相同 |
| `tee` | 发球台位置 |
| `green` | 果岭圆心、半径与两个方向的坡度 |
| `hole` | 洞杯位置，必须落在果岭内 |
| `path` | 球道中线折线；到中线的距离决定球道、长草与出界 |
| `fairwayWidth` / `roughWidth` | 球道与可打区域的半宽 |
| `bunkers` / `waters` | 沙坑与水池的圆心与半径 |
| `trees` | 场内树的位置、大小与类型（`pine` 或 `round`） |

## 坐标约定

球从发球台出发，朝 `-z` 方向是球道前进方向；瞄准角为 0 时朝 `-z`。

## 校验

```bash
bun run check:levels
```

校验器用物理核心自动求解每一洞：先在球道上找能停住的木杆或铁杆方案，再在果岭上找进洞的推杆方案。找不到可行解的关卡会报错。标准杆建议按求解器给出的杆数上浮 1 杆设定。
```

- [x] **Step 5: 写 Issue 与 PR 模板**

`.github/ISSUE_TEMPLATE/bug_report.md`：

```markdown
---
name: 缺陷反馈
about: 报告一个可复现的问题
title: ""
labels: bug
---

## 现象

## 复现步骤

1.
2.
3.

## 期望结果

## 环境

- 设备与系统：
- 浏览器与版本：
- 是否从 `public/index.html` 直接打开：

## 控制台报错

把控制台里的报错文字贴在这里。
```

`.github/ISSUE_TEMPLATE/feature_request.md`：

```markdown
---
name: 功能建议
about: 提出新玩法或改进想法
title: ""
labels: enhancement
---

## 想解决什么问题

## 建议的做法

## 涉及的范围

- [ ] 玩法
- [ ] 关卡
- [ ] 界面
- [ ] 榜单与联机
- [ ] 其他
```

`.github/pull_request_template.md`：

```markdown
## 改了什么

## 为什么改

## 检查

- [ ] `bun run ci` 全部通过
- [ ] 新增或修改了关卡，`bun run check:levels` 通过
- [ ] 界面改动附了截图或录屏
```

- [x] **Step 6: 提交**

```powershell
git add -A
git commit -m "docs: README、贡献指南、架构说明、关卡制作指南与模板"
```

### Task 11: GitHub Actions

**Files:**
- Create: `.github/workflows/ci.yml`

- [x] **Step 1: 写工作流**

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
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.4.5
      - run: bun install --frozen-lockfile
      - run: bun run build
      - run: bun run check:levels
      - run: bun test
      - run: bunx playwright install --with-deps chromium
      - run: bun run test:smoke
      - uses: actions/upload-artifact@v4
        with:
          name: sunny-golf-html
          path: public/index.html
```

- [x] **Step 2: 本地确认工作流语法**

```powershell
bunx prettier --check .github/workflows/ci.yml
```

如果本机没有 prettier，跳过这一步；推送后 Actions 页面会显示工作流是否被识别。

- [x] **Step 3: 提交**

```powershell
git add -A
git commit -m "ci: 构建、关卡校验、单元测试与冒烟测试"
```

### Task 12: 清理、推送与发布

**Files:**
- Move: `golf.html` → `legacy/golf.html`
- Modify: `tests/parity.mjs`（默认路径改成 `legacy/golf.html`）

- [x] **Step 1: 全量本地检查**

```powershell
bun run ci
bun run test:parity
```

预期：四项 CI 步骤全部通过；对照测试输出 `parity ok`。

- [x] **Step 2: 归档旧版单文件**

```powershell
New-Item -ItemType Directory -Path legacy -Force | Out-Null
git mv golf.html legacy/golf.html
```

然后把 `tests/parity.mjs` 里的 `process.env.LEGACY_HTML || "golf.html"` 改成 `process.env.LEGACY_HTML || "legacy/golf.html"`，重跑 `bun run test:parity` 确认仍然通过。

- [x] **Step 3: 提交**

```powershell
git add -A
git commit -m "chore: 1.0 单文件版本归档到 legacy/"
```

- [ ] **Step 4: 推送前确认**

创建公开仓库是对外可见且不易撤销的操作。执行前必须向用户确认仓库名（`sunny-golf`）、可见性（公开）与许可证（MIT），并确认 `gh auth status` 已登录。

- [ ] **Step 5: 创建公开仓库并推送**

```powershell
gh auth status
gh repo create sunny-golf --public --source=. --remote=origin --push --description "晴空高尔夫 3D —— 移动端可玩的 3D 高尔夫游戏（Three.js，单文件发布）"
git push -u origin main
```

预期：`gh repo create` 输出仓库地址；`git push` 显示 `main -> main`。

- [ ] **Step 6: 验证远端与 CI**

```powershell
gh repo view --json name,visibility,url,defaultBranchRef
gh run list --limit 3
```

预期：可见性为 `PUBLIC`，默认分支为 `main`；最近一次 CI 运行状态为 `completed` 且结论为 `success`。若 CI 失败，用 `gh run view --log-failed` 查看并修复后重新推送。

## 完成标准

- `bun run ci` 全部通过。
- `public/index.html` 是单文件，双击可玩，控制台 0 报错。
- `bun run check:levels` 确认三洞可通关。
- 仓库已推送到 GitHub，Actions 首次运行为绿色。
