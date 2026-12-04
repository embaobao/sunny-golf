# M2a 性能、帧率监控与渲染管线（实施计划）

- 日期：2026-12-04
- 里程碑：M2a（M2 拆成 M2a 性能与渲染、M2b 手感与动态反馈两份计划，本文件只做 M2a）
- 前置：M1.6 已完成并通过验收（HEAD = d21d196；工作区里只有 `docs/superpowers/` 下主会话的提案与计划文件未提交）
- 产出：5 个提交，每个任务一个；不推送、不部署（是否部署由主会话决定）

## 目标

1. 像素比锁定、远景合批、后期处理分档与自动降档，把「六条性能生死线」落到代码与检查里。
2. 主循环与物理步进零临时对象分配，并用检查器把关，而不是靠约定。
3. Three.js 从 0.160.0 升到 0.187.0。
4. 画面保持 1.0 的观感：与 `legacy/golf.html` 的黄金画面逐像素比对。
5. 提供帧率浮层，方便在真机上看帧率、帧时间、后期档位与绘制调用。

## 不做

- 手感与动态反馈（振动、刻度、挥杆动画、命中停顿、镜头反馈、拖尾）：M2b。
- 实时阴影、反射等高开销效果；画质设置界面（当前只有地址栏参数与自动降档）。
- 物理引擎替换：球体动力学仍是自研的 1/120 秒固定步长实现，Rapier 留给 M5 的场景刚体。

## 已实测的结论

本计划里的每一份代码都在隔离副本里跑通过，下面的数字来自实测，不是估计。

| 项目 | 结果 |
| --- | --- |
| 新构建（three 0.187 + 合批 + 管线关闭）对 1.0 黄金画面，640×768，SwiftShader | menu-120：最大通道差 10，超标像素 1 / 491,520；menu-600：3 / 0；menu-1800：8 / 0 |
| 绘制调用（menu-120 / 600 / 1800） | 1.0：34 / 24 / 28；新构建 off：22 / 17 / 17；grade：24；bloom：37 |
| 产物大小 | M1.6：625,533 字节；Task 2 完成：约 721,400 字节；Task 3 完成：约 724,510 字节（gzip 约 192 KB） |
| 帧时间（软件渲染，仅供参考） | off 约 23 ms，grade 约 82 ms，bloom 约 113 ms |
| 热路径分配检查 | 菜单、瞄准、蓄力、飞行四个窗口命中 0 处 |
| 旗面法线手工实现对 `computeVertexNormals()` | 4,000 个时间采样、27 个顶点，逐位相同 |
| 自动降档（软件渲染实测） | grade 约 10 fps，约 9 秒后降到 off（约 46 fps），提示「画质已自动调整 · 直出」 |
| 画质档位纯逻辑单元测试 | 12 个用例全部通过 |
| 帧率浮层 | `?fps=1` 下左上角显示「10 fps · 97.2 ms · grade · ×1.00 · 24 calls」 |

## 约束

- 1.0 观感：off 档必须与 1.0 黄金画面在容差内一致（单通道差 > 8 的像素不超过 0.1%，最大差不超过 64）。
- 物理逐位不变：`bun run test:parity` 必须继续通过。
- 不新增运行时依赖，只升级 three 与 @types/three。
- 全仓 TypeScript 严格模式；Biome 零错误（`noExplicitAny` 是 error：测试里用 `window.SunnyGolf` 的全局类型，不要写 `any`）。
- 文件一律 LF 换行。「整文件写入」的文件已经是 Biome 格式化的结果：SHA-256 一致就不要再格式化；如果 `bun run lint` 报格式问题，说明写入有偏差，回到 SHA-256 核对，不要用 `bun x biome format --write` 去修。
- `legacy/golf.html` 不得修改。
- `bun run test:parity` 与 Task 0 的黄金基线都要联网加载 1.0 的 CDN 版 three；网络不可用时不要跳过或改脚本，在报告里说明。
- 不要改 `docs/superpowers/**`（提案与计划归主会话）。
- 不要用本计划里的文件覆盖 `apps/game/tests/smoke.ts`、`apps/game/tests/ui-layout.ts`、`apps/game/tests/parity.ts`：HEAD 上的这三个测试比早期原型新，已验证能与本计划的改动一起通过。若它们确需调整，先在报告里说明原因。
- 提交信息用中文，带类型前缀；不推送、不建分支。

## 任务总览

| 任务 | 内容 | 关键验收 |
| --- | --- | --- |
| 0 | 1.0 黄金渲染基线 | `render-golden.ts -- --check` 逐字节一致 |
| 1 | Three.js 升级到 0.187.0 | 类型检查、lint、构建、关卡校验、单测、冒烟、界面布局、对照 |
| 2 | 渲染管线、远景合批与主循环零分配 | 上述全部 + 渲染基线（对 1.0 黄金）+ 热路径检查 |
| 3 | 画质档位与帧率监控 | 上述全部 + 12 个单元测试 + 渲染基线五个用例 |
| 4 | 文档、ADR、changeset 与收尾 | `bun run ci` 零退出码 |

## 执行约定

- 本机 Bun 不在 PATH 上，每个命令前先执行：

  ```powershell
  $env:Path = "C:\Users\zm\AppData\Local\Microsoft\WinGet\Packages\Oven-sh.Bun_Microsoft.Winget.Source_8wekyb3d8bbwe\bun-windows-x64;" + $env:Path
  ```

- 标「整文件写入」的文件：按计划给出的内容原样写入，再用下面这条命令核对 SHA-256，必须与计划给出的值一致：

  ```powershell
  ((Get-FileHash <路径> -Algorithm SHA256).Hash).ToLower()
  ```

  不一致时先查原因（最常见的是换行符成了 CRLF），不要直接提交，也不要顺手改内容。
- 代码块里的内容就是文件的全部字节（含结尾的一个换行符）：写入时不要增删空行、不要改缩进、不要补分号。
- 标「精确替换」的补丁：按原文替换，不要改写周围代码。
- 每个任务末尾的验收命令全部通过后再提交；任何偏差（多改、少改、命令输出与预期不同）都写进最终报告。
- `bun test` 在仓库根目录运行，会扫描工作区里所有 `*.test.ts`。

## Task 0：1.0 黄金渲染基线

目标：把 1.0（`legacy/golf.html`）的菜单画面固化成三张 PNG，并提供可重复生成的脚本。后续所有渲染改动都以这三张图为参照。

### 整文件写入

**`apps/game/tests/render-golden.ts`**（新增，SHA-256：`bc136fb792df6022e7b7641f0abcce1253afdffb4364f48f12811f5c3c604bf5`）

```ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

/**
 * 从 1.0 单文件版本 legacy/golf.html 生成黄金渲染基线 tests/baselines/menu-*.png。
 *
 * 1.0 没有调试钩子，这里用 init script 接管 requestAnimationFrame 与 performance.now，
 * 让主循环完全由脚本按固定步长推进：页面加载后一帧都不跑，直接从初始状态推进 N 帧再截图。
 * render-baseline.ts 用同一组帧数校验新构建，画面应当与 1.0 一致。
 *
 *   bun run tests/render-golden.ts             重新生成并覆盖基线
 *   bun run tests/render-golden.ts -- --check  生成到内存，与现有基线逐字节比较（不一致则失败）
 */

const STEPS = [120, 600, 1800];
const VIEWPORT = { width: 640, height: 768 };
const check = process.argv.includes("--check");
const root = join(import.meta.dir, "..", "..", "..");
const legacyUrl = pathToFileURL(join(root, "legacy", "golf.html")).href;
const baseDir = join(import.meta.dir, "baselines");

interface Stepper {
  __step: (frames: number, dt: number) => void;
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEWPORT, hasTouch: true });
await context.addInitScript(() => {
  let now = 1000;
  let queue: FrameRequestCallback[] = [];
  let seq = 0;
  performance.now = () => now;
  window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    queue.push(cb);
    return ++seq;
  };
  (window as unknown as Stepper).__step = (frames: number, dt: number): void => {
    for (let i = 0; i < frames; i++) {
      now += dt * 1000;
      const batch = queue;
      queue = [];
      for (const cb of batch) cb(now);
    }
  };
});

let failed = false;
if (!check) mkdirSync(baseDir, { recursive: true });

for (const steps of STEPS) {
  const page = await context.newPage();
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  await page.goto(legacyUrl);

  // 启动流程里有一处 requestAnimationFrame + setTimeout：每次只推进一帧，直到进入菜单状态
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) {
    ready = await page.evaluate(() => {
      const G = window.SunnyGolf;
      return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
    });
    if (ready) break;
    await page.evaluate(() => (window as unknown as Stepper).__step(1, 1 / 60));
    await page.waitForTimeout(30);
  }
  if (!ready) {
    console.error("1.0 页面没有进入菜单状态");
    process.exit(1);
  }

  const shot = await page.evaluate((steps: number) => {
    const G = window.SunnyGolf;
    (window as unknown as Stepper).__step(steps, 1 / 60);
    const canvas = G.SceneManager.renderer.domElement;
    return {
      png: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
      calls: G.SceneManager.renderer.info.render.calls,
    };
  }, steps);

  const name = "menu-" + steps;
  const file = join(baseDir, name + ".png");
  const bytes = Buffer.from(shot.png.slice(shot.png.indexOf(",") + 1), "base64");
  if (check) {
    const same = existsSync(file) && readFileSync(file).equals(bytes);
    console.log((same ? "ok   " : "FAIL ") + name + " " + bytes.length + " bytes");
    if (!same) failed = true;
  } else {
    writeFileSync(file, bytes);
    console.log(
      "golden " +
        name +
        " " +
        shot.width +
        "x" +
        shot.height +
        " calls=" +
        shot.calls +
        " " +
        bytes.length +
        " bytes",
    );
  }
  if (problems.length) {
    failed = true;
    console.error(name + " 页面报错：\n" + problems.join("\n"));
  }
  await page.close();
}

await browser.close();
if (failed) process.exit(1);
console.log(check ? "render golden ok" : "render golden updated");
```

说明：1.0 没有调试钩子。脚本用 init script 接管 `requestAnimationFrame` 与 `performance.now`，让主循环完全按固定步长推进——页面加载后一帧都不跑，直接从初始状态推进 N 帧再截图。这是不改动 1.0 就能拿到确定性画面的唯一办法。

### 步骤

1. 写入文件并核对 SHA-256。
2. 生成基线：`bun run apps/game/tests/render-golden.ts`

   预期输出：

   ```text
   golden menu-120 640x768 calls=34 489730 bytes
   golden menu-600 640x768 calls=24 482268 bytes
   golden menu-1800 640x768 calls=28 444413 bytes
   render golden updated
   ```

3. 确定性校验：`bun run apps/game/tests/render-golden.ts -- --check`

   预期三行 `ok` 加一行 `render golden ok`。

4. 看图：用读图工具打开 `apps/game/tests/baselines/menu-120.png`，确认是开始界面的 3D 场景（天空、云、远山、球场），不是空白或黑屏。
5. `bun run typecheck` 与 `bun run lint` 零退出码。
6. 提交：`test: 固化 1.0 的黄金渲染基线`。提交里要有 `apps/game/tests/render-golden.ts` 与三张基线图 `apps/game/tests/baselines/menu-120.png`、`menu-600.png`、`menu-1800.png`。

## Task 1：Three.js 升级到 0.187.0

目标：把 three 与 @types/three 升到 0.187.0。源码零改动即可通过全部检查（已在隔离副本验证）。

### 精确替换

`apps/game/package.json`：

- `    "three": "0.160.0"` → `    "three": "0.187.0"`
- `    "@types/three": "0.160.0"` → `    "@types/three": "0.187.0"`

### 步骤

1. 改这两处，然后 `bun install`（会更新 `bun.lock`）。
2. 依次运行并确认全部零退出码：`bun run typecheck`、`bun run lint`、`bun run build`、`bun run check:levels`、`bun test`、`bun run test:smoke`、`bun run test:ui`、`bun run test:parity`。
3. 预期：产物从 625,533 字节涨到约 696,000 字节（以实际为准）。
4. 提交：`build: Three.js 升级到 0.187.0`

## Task 2：渲染管线、远景合批与主循环零分配

目标：把性能生死线落进代码——像素比锁在 `min(devicePixelRatio, 2)`、云朵与远山各自合成一个 `InstancedMesh`、主循环与物理步进不再产生临时对象、渲染管线（直出 / 调色 / 泛光）就位但固定用直出。画面必须与 Task 0 的 1.0 黄金基线在容差内一致，物理必须逐位不变。

为什么合成一个任务：渲染层的改动与主循环的零分配改动互相影响（合批后每帧要重算实例矩阵，零分配要求这些矩阵预分配），只有合并后的状态做过完整验证。画质档位与自动降档放到 Task 3。

本任务不改 `apps/game/src/main.ts`（Task 3 才改）。

### 整文件写入

每个文件按内容原样写入，然后立刻核对 SHA-256。新增文件与被覆盖的文件都要核对。

**`apps/game/src/render-pipeline.ts`**（新增，SHA-256：`7258a0d6a404d269784c91e776b79574184010a51e796e700d7e3c093c1e4d5c`）

```ts
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

/* =========================================================
 * 渲染管线：直接渲染 / 调色 / 泛光
 *   off    直接渲染到画布（与 1.0 完全一致）
 *   grade  场景 → 离屏缓冲 → 调色（饱和度 + 暗角）→ 输出
 *   bloom  在 grade 之前加一层泛光，让白云、球和高光更通透
 *   离屏缓冲带多重采样抗锯齿，边缘质量与直接渲染一致；
 *   不支持半浮点渲染目标的设备上 bloom 自动回退到 grade。
 * ========================================================= */

export type PostMode = "off" | "grade" | "bloom";

/** 调色着色器：在线性空间里做饱和度与暗角，颜色空间转换交给 OutputPass */
const GradeShader = {
  name: "SunnyGolfGrade",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSaturation: { value: 1.08 },
    uVignette: { value: 0.22 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      float luma = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 color = mix(vec3(luma), texel.rgb, uSaturation);
      vec2 d = vUv - 0.5;
      float edge = smoothstep(0.38, 0.92, length(d) * 1.3);
      color *= 1.0 - uVignette * edge;
      gl_FragColor = vec4(color, texel.a);
    }
  `,
};

export class RenderPipeline {
  private mode: PostMode = "off";
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private width = 1;
  private height = 1;
  /** 能否渲染到半浮点纹理：泛光与高质量离屏缓冲的前提 */
  private readonly halfFloat: boolean;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    const ext = renderer.extensions;
    this.halfFloat = ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float");
    // 一帧可能包含多个渲染通道，绘制统计由 render() 手动清零
    renderer.info.autoReset = false;
  }

  get postMode(): PostMode {
    return this.mode;
  }

  /** 切换后期模式；bloom 在不支持半浮点渲染目标的设备上回退到 grade */
  setMode(mode: PostMode): void {
    this.mode = mode === "bloom" && !this.halfFloat ? "grade" : mode;
    if (this.bloom) this.bloom.enabled = this.mode === "bloom";
  }

  /** 画布尺寸或像素比变化时调用（CSS 像素尺寸 × 像素比） */
  setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, Math.floor(width * pixelRatio));
    this.height = Math.max(1, Math.floor(height * pixelRatio));
    if (this.composer) {
      this.composer.setPixelRatio(1);
      this.composer.setSize(this.width, this.height);
    }
  }

  render(): void {
    this.renderer.info.reset();
    if (this.mode === "off") {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.ensureComposer().render();
  }

  /** 离屏缓冲与各个通道只在第一次用到后期处理时创建 */
  private ensureComposer(): EffectComposer {
    if (this.composer) return this.composer;
    const target = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: this.halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: Math.min(4, this.renderer.capabilities.maxSamples),
    });
    const composer = new EffectComposer(this.renderer, target);
    composer.setPixelRatio(1);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.halfFloat) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.3, 0.6, 0.9);
      this.bloom.enabled = this.mode === "bloom";
      composer.addPass(this.bloom);
    }
    composer.addPass(new ShaderPass(GradeShader));
    composer.addPass(new OutputPass());
    this.composer = composer;
    return composer;
  }
}
```

渲染管线：`off` 直接渲染到画布（与 1.0 一致）；`grade` 把场景画进带多重采样抗锯齿的离屏缓冲，再做饱和度与暗角；`bloom` 在调色前加泛光，不支持半浮点渲染目标的设备自动回退到 `grade`。离屏缓冲与各个通道第一次用到后期处理时才创建。`render()` 每帧先清零绘制统计，一帧多个通道时 `renderer.info.render.calls` 仍然准确。

**`apps/game/src/scene.ts`**（覆盖，SHA-256：`5cfa01c32ba7b5413b8e3ca4952267eec107fd1643f0cd304f09d62a02f9acea`）

```ts
import { createRng } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "./config";
import { CourseBuilder, type GameCourse } from "./course/index";
import { Effects } from "./effects";
import { type PostMode, RenderPipeline } from "./render-pipeline";

/* =========================================================
 * 5. SceneManager —— 场景 / 渲染器 / 相机 / 天空与远景
 *    只负责"画"，不含任何玩法逻辑。
 *    云朵与远山各自合成一个 InstancedMesh：远景的绘制调用从几十次降到两次。
 * ========================================================= */

/** 云朵的漂移参数 */
interface CloudData {
  angle: number;
  /** 初始角度：渲染基线复位用 */
  angle0: number;
  radius: number;
  height: number;
  speed: number;
}

/** 远山的位置与尺寸 */
interface HillData {
  angle: number;
  radius: number;
  sx: number;
  sy: number;
  sz: number;
}

const CLOUD_COUNT = 11;
const HILL_COUNT = 18;

export const SceneManager = (() => {
  let renderer!: THREE.WebGLRenderer;
  let scene!: THREE.Scene;
  let camera!: THREE.PerspectiveCamera;
  let pipeline!: RenderPipeline;
  let sky!: THREE.Mesh;
  let cloudMesh!: THREE.InstancedMesh;
  let hillMesh!: THREE.InstancedMesh;
  let ballMesh!: THREE.Mesh;
  let ballShadow!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  let course: GameCourse | null = null;
  let sunDir!: THREE.Vector3;
  let center!: THREE.Vector3; // 延迟到 init() 中创建
  let pixelRatioScale = 1;
  let cloudMatrix!: THREE.Matrix4;
  let worldMatrix!: THREE.Matrix4;
  let dummy!: THREE.Object3D;
  const clouds: CloudData[] = [];
  const cloudScale: number[] = [];
  const cloudStart: number[] = []; // 每朵云第一个团块在实例数组里的下标
  const puffLocal: THREE.Matrix4[] = []; // 团块相对云心的本地矩阵
  const hills: HillData[] = [];

  function init(canvas: HTMLCanvasElement): void {
    sunDir = new THREE.Vector3();
    center = new THREE.Vector3();
    cloudMatrix = new THREE.Matrix4();
    worldMatrix = new THREE.Matrix4();
    dummy = new THREE.Object3D();
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      throw new Error("无法创建 WebGL 画面：当前浏览器或设备可能不支持 WebGL。");
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(Config.COLORS.fog, Config.RENDER.fogNear, Config.RENDER.fogFar);

    camera = new THREE.PerspectiveCamera(
      Config.CAMERA.fovPortrait,
      1,
      Config.CAMERA.near,
      Config.CAMERA.far,
    );

    sunDir.fromArray(Config.RENDER.sunDirection).normalize();

    // 半球光提供柔和的环境光（天空偏蓝、地面反光偏绿），平行光充当太阳
    const hemi = new THREE.HemisphereLight(0xeaf7ff, 0x8fc873, 1.9);
    const sun = new THREE.DirectionalLight(0xfff2d2, 1.6);
    sun.position.copy(sunDir).multiplyScalar(100);
    scene.add(hemi, sun);

    buildSky();
    buildGround();
    buildClouds();
    buildHills();
    buildBall();
    pipeline = new RenderPipeline(renderer, scene, camera);
    resize();
  }

  /** 渐变天空球：顶点朝上的方向颜色更深，地平线与雾同色 */
  function buildSky(): void {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
    const top = "#" + new THREE.Color(Config.COLORS.skyTop).getHexString();
    const horizon = "#" + new THREE.Color(Config.COLORS.skyHorizon).getHexString();
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, top);
    g.addColorStop(0.36, top);
    g.addColorStop(0.5, horizon);
    g.addColorStop(1, horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const geo = new THREE.SphereGeometry(2000, 24, 16);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    sky = new THREE.Mesh(geo, mat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    scene.add(sky);
  }

  /** 地形之外的大地面：配合雾效，让远处自然融入地平线 */
  function buildGround(): void {
    const geo = new THREE.CircleGeometry(2600, 48);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({ color: Config.COLORS.ob });
    const ground = new THREE.Mesh(geo, mat);
    ground.position.y = Config.TERRAIN.edgeY;
    scene.add(ground);
  }

  /** 云朵：几个压扁的球体组成一朵，绕场地中心缓慢漂移。全部团块合成一个 InstancedMesh */
  function buildClouds(): void {
    const geo = new THREE.SphereGeometry(1, 10, 8);
    const mat = new THREE.MeshLambertMaterial({
      color: Config.COLORS.cloud,
      emissive: 0xcfe4f7,
      emissiveIntensity: 0.45,
      fog: false,
    });
    const rng = createRng(99);
    const puff = new THREE.Object3D();
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const puffs = 4 + Math.floor(rng() * 3);
      cloudStart.push(puffLocal.length);
      for (let k = 0; k < puffs; k++) {
        const s = 6 + rng() * 6;
        puff.position.set(
          (k - (puffs - 1) / 2) * 9 + (rng() - 0.5) * 4,
          (rng() - 0.5) * 3,
          (rng() - 0.5) * 7,
        );
        puff.scale.set(s * 1.25, s * 0.72, s);
        puff.updateMatrix();
        puffLocal.push(puff.matrix.clone());
      }
      cloudScale.push(0.8 + rng() * 1.1);
      const angle = rng() * Math.PI * 2;
      clouds.push({
        angle: angle,
        angle0: angle,
        radius: 220 + rng() * 520,
        height: 85 + rng() * 70,
        speed: 1.4 + rng() * 1.6,
      });
    }
    cloudMesh = new THREE.InstancedMesh(geo, mat, puffLocal.length);
    cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cloudMesh.frustumCulled = false; // 远景环绕全场，整批绘制比逐个剔除更省
    scene.add(cloudMesh);
  }

  /** 远山：围在场地外围的一圈压扁球体，被雾染成淡蓝绿色。全部合成一个 InstancedMesh */
  function buildHills(): void {
    const geo = new THREE.SphereGeometry(1, 14, 8);
    const mat = new THREE.MeshLambertMaterial({ color: Config.COLORS.hill });
    const rng = createRng(5);
    for (let i = 0; i < HILL_COUNT; i++) {
      hills.push({
        angle: (i / HILL_COUNT) * Math.PI * 2 + rng() * 0.2,
        radius: 820 + rng() * 260,
        sx: 150 + rng() * 130,
        sy: 38 + rng() * 55,
        sz: 150 + rng() * 130,
      });
    }
    hillMesh = new THREE.InstancedMesh(geo, mat, HILL_COUNT);
    hillMesh.frustumCulled = false;
    scene.add(hillMesh);
  }

  /** 高尔夫球：带凹点纹理（滚动时能看出旋转）和一块贴地阴影 */
  function buildBall(): void {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = "rgba(110,135,150,0.22)";
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.beginPath();
        ctx.arc(x * 16 + (y % 2 ? 12 : 4), y * 16 + 8, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = "#ff5a4a";
    ctx.beginPath();
    ctx.arc(64, 64, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3f8cff";
    ctx.beginPath();
    ctx.arc(192, 64, 11, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const geo = new THREE.SphereGeometry(Config.PHYSICS.ballRadius, 28, 20);
    const mat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      map: tex,
      shininess: 70,
      specular: 0x555555,
    });
    ballMesh = new THREE.Mesh(geo, mat);
    scene.add(ballMesh);

    const shadowGeo = new THREE.CircleGeometry(1, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    ballShadow = new THREE.Mesh(shadowGeo, CourseBuilder.createShadowMaterial());
    ballShadow.renderOrder = 3;
    scene.add(ballShadow);
  }

  /** 云朵绕场地中心漂移；每帧重算全部团块的世界矩阵（几十个矩阵，开销可忽略） */
  function updateClouds(dt: number): void {
    let n = 0;
    for (let i = 0; i < clouds.length; i++) {
      const u = clouds[i];
      u.angle += (u.speed * dt) / u.radius;
      const scale = cloudScale[i];
      cloudMatrix.makeScale(scale, scale, scale);
      cloudMatrix.setPosition(
        center.x + Math.cos(u.angle) * u.radius,
        u.height,
        center.z + Math.sin(u.angle) * u.radius,
      );
      const end = i + 1 < clouds.length ? cloudStart[i + 1] : puffLocal.length;
      for (let k = cloudStart[i]; k < end; k++) {
        worldMatrix.multiplyMatrices(cloudMatrix, puffLocal[k]);
        cloudMesh.setMatrixAt(n++, worldMatrix);
      }
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
  }

  /** 把远景摆到当前球场周围（云的角度不变） */
  function layoutScenery(): void {
    updateClouds(0);
    for (let i = 0; i < hills.length; i++) {
      const h = hills[i];
      dummy.position.set(
        center.x + Math.cos(h.angle) * h.radius,
        Config.TERRAIN.edgeY - 6,
        center.z + Math.sin(h.angle) * h.radius,
      );
      dummy.scale.set(h.sx, h.sy, h.sz);
      dummy.updateMatrix();
      hillMesh.setMatrixAt(i, dummy.matrix);
    }
    hillMesh.instanceMatrix.needsUpdate = true;
  }

  /** 切换球洞：移除旧球场，挂上新球场，并把远景移到新球场周围 */
  function setCourse(next: GameCourse | null): void {
    if (course) scene.remove(course.group);
    course = next;
    if (!course) return;
    scene.add(course.group);
    center.set(
      (course.bounds.minX + course.bounds.maxX) / 2,
      0,
      (course.bounds.minZ + course.bounds.maxZ) / 2,
    );
    layoutScenery();
  }

  function resize(): void {
    const w = Math.max(1, window.innerWidth),
      h = Math.max(1, window.innerHeight);
    const pixelRatio =
      Math.min(window.devicePixelRatio || 1, Config.RENDER.maxPixelRatio) * pixelRatioScale;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    pipeline.setSize(w, h, pixelRatio);
    camera.aspect = w / h;
    camera.fov = w >= h ? Config.CAMERA.fovLandscape : Config.CAMERA.fovPortrait;
    camera.updateProjectionMatrix();
    Effects.resize(renderer.domElement.height, camera.fov);
  }

  /** 设置后期模式与像素比系数（自动降档用），立即生效 */
  function setQuality(post: PostMode, scale: number): void {
    pipeline.setMode(post);
    pixelRatioScale = scale;
    resize();
  }

  /** 把随时间累积的量复位（渲染基线用） */
  function resetMotion(): void {
    for (let i = 0; i < clouds.length; i++) clouds[i].angle = clouds[i].angle0;
    updateClouds(0);
  }

  function update(dt: number): void {
    updateClouds(dt);
    sky.position.copy(camera.position);
  }

  function render(): void {
    pipeline.render();
  }

  /** 渲染一帧并返回本帧的绘制调用数（调试 / 测试用） */
  function countDrawCalls(): number {
    pipeline.render();
    return renderer.info.render.calls;
  }

  return {
    init: init,
    resize: resize,
    update: update,
    render: render,
    setCourse: setCourse,
    setQuality: setQuality,
    resetMotion: resetMotion,
    countDrawCalls: countDrawCalls,
    get scene(): THREE.Scene {
      return scene;
    },
    get camera(): THREE.PerspectiveCamera {
      return camera;
    },
    get renderer(): THREE.WebGLRenderer {
      return renderer;
    },
    get ballMesh(): THREE.Mesh {
      return ballMesh;
    },
    get ballShadow(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
      return ballShadow;
    },
    get sunDir(): THREE.Vector3 {
      return sunDir;
    },
    get postMode(): PostMode {
      return pipeline.postMode;
    },
    setBallVisible(visible: boolean): void {
      ballMesh.visible = visible;
      ballShadow.visible = visible;
    },
  };
})();
```

云朵的团块与远山各自合成一个 `InstancedMesh`，远景的绘制调用从几十次降到两次。团块相对云心的本地矩阵在初始化时算好，每帧只做矩阵相乘写进实例缓冲。像素比锁在 `min(devicePixelRatio, Config.RENDER.maxPixelRatio) × pixelRatioScale`。新增 `setQuality(post, scale)`、`resetMotion()`、`countDrawCalls()` 与 `postMode`。

**`apps/game/src/camera.ts`**（覆盖，SHA-256：`8387b8be0f3768daf07d51ac1a6e502a48df90a3bf5689f885a84f4f414b957d`）

```ts
import { type CourseModel, clamp, DEG, dampAngle, wrapAngle, yawTo } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "./config";
import { GameState, type GameStateName } from "./state";

/* =========================================================
 * 9. CameraController —— 相机逻辑
 *    相机始终围绕"目标位姿"做指数平滑，因此任何切换（瞄准 → 飞行 → 停球 → 俯视）
 *    都是连续运动，不会跳变。
 *    · 跟随视角：瞄准时在球后方；球飞行时尾随；停球后自动回到球后方并朝向球洞
 *    · 俯视视角：从正上方俯视，并自动调整高度让球和球洞同时入画
 * ========================================================= */

/** 相机每帧需要的世界状态 */
export interface CameraContext {
  state: GameStateName;
  ball: THREE.Vector3;
  hole: THREE.Vector3;
  course: CourseModel;
  groundY: number;
  vx: number;
  vz: number;
}

export const CameraController = (() => {
  const C = Config.CAMERA;
  const S = GameState.S;
  let camera!: THREE.PerspectiveCamera;
  let mode: "follow" | "top" = "follow"; // 'follow' | 'top'
  let baseYaw = 0; // 视角朝向（地面投影），也是瞄准的基准方向
  let pitch = C.followPitchDefault; // 跟随视角的俯仰
  let yaw = 0; // 平滑后的实际朝向
  let orbit = 0; // 菜单 / 进洞时的环绕角
  let ready = false; // false 时下一帧直接就位（不插值）
  let topHeight = 0;
  let pos!: THREE.Vector3;
  let look!: THREE.Vector3;
  let tPos!: THREE.Vector3;
  let tLook!: THREE.Vector3;
  let up!: THREE.Vector3;
  let tUp!: THREE.Vector3;
  let focus!: THREE.Vector3; // 延迟到 init() 中创建

  function init(cam: THREE.PerspectiveCamera): void {
    camera = cam;
    pos = new THREE.Vector3();
    look = new THREE.Vector3();
    tPos = new THREE.Vector3();
    tLook = new THREE.Vector3();
    up = new THREE.Vector3(0, 1, 0);
    tUp = new THREE.Vector3(0, 1, 0);
    focus = new THREE.Vector3();
  }

  /** 转动视角：dx / dy 为屏幕像素位移（向右拖 → 视角右转；向下拖 → 视角抬高） */
  function rotate(dx: number, dy: number): void {
    baseYaw = wrapAngle(baseYaw + dx * Config.INPUT.lookSensitivity);
    if (mode === "follow") {
      pitch = clamp(pitch + dy * Config.INPUT.pitchSensitivity, C.followPitchMin, C.followPitchMax);
    }
  }

  function rotateByAngle(angle: number): void {
    baseYaw = wrapAngle(baseYaw + angle);
  }

  /** 把视角朝向对准某个方向；instant = true 时立即就位（切洞时用） */
  function alignTo(targetYaw: number, instant?: boolean): void {
    baseYaw = wrapAngle(targetYaw);
    if (instant) {
      yaw = baseYaw;
      ready = false;
    }
  }

  function setMode(next: "follow" | "top"): void {
    mode = next;
  }
  function toggleMode(): "follow" | "top" {
    mode = mode === "follow" ? "top" : "follow";
    return mode;
  }
  function snap(): void {
    ready = false;
  }

  /** 把随时间累积的量复位（渲染基线用） */
  function resetMotion(): void {
    orbit = 0;
    ready = false;
  }

  /** 根据当前状态计算相机的目标位姿 */
  function computeTargets(dt: number, ctx: CameraContext): void {
    const st = ctx.state;
    const b = ctx.ball;
    let yawTarget = baseYaw;
    let dist = 0,
      height = 0,
      lookAhead = 0;
    tUp.set(0, 1, 0);
    focus.copy(b);

    if (st === S.MENU) {
      /* 开始界面：绕发球台缓慢环绕，展示球场 */
      orbit += dt * 0.1;
      yawTarget = orbit;
      focus.y += 2;
      dist = C.menuOrbitDistance;
      height = C.menuOrbitHeight;
    } else if (st === S.HOLED || st === S.HOLE_SUMMARY || st === S.GAME_OVER) {
      /* 进洞后：绕球洞环绕 */
      orbit += dt * 0.35;
      yawTarget = orbit;
      focus.set(ctx.hole.x, ctx.hole.y + 0.6, ctx.hole.z);
      dist = C.holeOrbitDistance;
      height = C.holeOrbitHeight;
    } else if (st === S.BALL_FLYING || st === S.BALL_ROLLING || st === S.PENALTY) {
      /* 球在运动：尾随。相机高度随球的飞行高度按比例抬升，保留"球飞起来"的感觉 */
      const flying = st === S.BALL_FLYING;
      dist = flying ? C.flyDistance : C.rollDistance;
      height = (flying ? C.flyHeight : C.rollHeight) + (b.y - ctx.groundY) * C.flyAltitudeRatio;
      lookAhead = 4;
      if (st !== S.PENALTY && Math.hypot(ctx.vx, ctx.vz) > 2.5) {
        yawTarget = yawTo(ctx.vx, ctx.vz);
      }
    } else {
      /* 瞄准 / 蓄力 / 切洞：相机位于球后方，朝向即瞄准方向 */
      dist = C.followDistance * Math.cos(pitch);
      height = C.followDistance * Math.sin(pitch) + 0.6;
      lookAhead = C.lookAhead;
    }

    if (mode === "top" && st !== S.MENU) {
      /* 俯视：取球与洞的中点作为画面中心，并算出让两者同时入画所需的高度 */
      const hx = ctx.hole.x - b.x,
        hz = ctx.hole.z - b.z;
      yaw = ready ? dampAngle(yaw, baseYaw, C.yawLambda, dt) : baseYaw;
      const fx = Math.sin(yaw),
        fz = -Math.cos(yaw); // 屏幕"上"方向
      const rx = Math.cos(yaw),
        rz = Math.sin(yaw); // 屏幕"右"方向
      const along = Math.abs(hx * fx + hz * fz);
      const across = Math.abs(hx * rx + hz * rz);
      const tanV = Math.tan((camera.fov * DEG) / 2);
      const tanH = tanV * camera.aspect;
      const need = Math.max(along / tanV, across / tanH) * C.topMargin + 14;
      topHeight = clamp(need, C.topMinHeight, C.topMaxHeight);
      focus.set(
        b.x + hx * 0.5,
        ctx.course.heightAt(b.x + hx * 0.5, b.z + hz * 0.5),
        b.z + hz * 0.5,
      );
      tPos.set(focus.x, focus.y + topHeight, focus.z);
      tLook.copy(focus);
      tUp.set(fx, 0, fz);
      return;
    }
    topHeight = 0;

    yaw = ready ? dampAngle(yaw, yawTarget, C.yawLambda, dt) : yawTarget;
    const sx = Math.sin(yaw),
      sz = -Math.cos(yaw);
    tPos.set(focus.x - sx * dist, focus.y + height, focus.z - sz * dist);
    tLook.set(focus.x + sx * lookAhead, focus.y + 0.7, focus.z + sz * lookAhead);

    // 不要钻进地里
    const floor = ctx.course.heightAt(tPos.x, tPos.z) + 1.2;
    if (tPos.y < floor) tPos.y = floor;
  }

  function update(dt: number, ctx: CameraContext): void {
    computeTargets(dt, ctx);
    if (!ready) {
      pos.copy(tPos);
      look.copy(tLook);
      up.copy(tUp);
      ready = true;
    } else {
      pos.lerp(tPos, 1 - Math.exp(-C.positionLambda * dt));
      look.lerp(tLook, 1 - Math.exp(-C.lookLambda * dt));
      up.lerp(tUp, 1 - Math.exp(-6 * dt)).normalize();
    }
    camera.position.copy(pos);
    camera.up.copy(up);
    camera.lookAt(look);
  }

  return {
    init: init,
    update: update,
    rotate: rotate,
    rotateByAngle: rotateByAngle,
    alignTo: alignTo,
    setMode: setMode,
    toggleMode: toggleMode,
    snap: snap,
    resetMotion: resetMotion,
    get mode(): "follow" | "top" {
      return mode;
    },
    get baseYaw(): number {
      return baseYaw;
    },
    get topHeight(): number {
      return topHeight;
    },
    get heightAboveFocus(): number {
      return Math.max(1, pos.y - look.y);
    },
  };
})();
```

只加 `resetMotion()`：把环绕角度与就绪标志复位，渲染基线复位时用。

**`apps/game/src/aim.ts`**（覆盖，SHA-256：`e58c3569d973e9ab6aeb29981174708ac76c64635f46106b4f20b46c35d532bb`）

```ts
import { type Club, type CourseModel, clamp, type Preview } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "./config";

/* =========================================================
 * 8. AimGuide —— 瞄准辅助
 *    · 方向指示线：从球出发、贴地排列的小圆点（朝目标方向流动）
 *    · 弹道预览：沿预测轨迹等距排列的小球
 *    · 落点标记：首次落地处的圆环（落水 / 出界会变色）+ 预测停球点的小环
 * ========================================================= */

export const AimGuide = (() => {
  const PV = Config.PREVIEW;
  const R = Config.PHYSICS.ballRadius;
  let course!: CourseModel;
  let dirMesh!: THREE.InstancedMesh;
  let arcMesh!: THREE.InstancedMesh;
  let rollMesh!: THREE.InstancedMesh;
  let landingRing!: THREE.Mesh;
  let landingDot!: THREE.Mesh;
  let restRing!: THREE.Mesh;
  let ballMarker!: THREE.Mesh;
  let holeMarker!: THREE.Mesh;
  let landingRingMat!: THREE.MeshBasicMaterial;
  let landingDotMat!: THREE.MeshBasicMaterial;
  let dummy!: THREE.Object3D;
  let origin!: THREE.Vector3; // 延迟到 init() 中创建
  let yaw = 0;
  let dirPhase = 0;
  let pv: Preview | null = null; // 当前预览数据（BallPhysics.preview）
  let isPutter = false;
  let topMarkersOn = false;
  let topBall!: THREE.Vector3;
  let topHole!: THREE.Vector3; // 延迟到 init() 中创建
  let topScale = 1;

  const DECAL = {
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  };

  function init(scene: THREE.Scene): void {
    dummy = new THREE.Object3D();
    origin = new THREE.Vector3();
    topBall = new THREE.Vector3();
    topHole = new THREE.Vector3();
    const flat = new THREE.CircleGeometry(1, 14);
    flat.rotateX(-Math.PI / 2);

    dirMesh = new THREE.InstancedMesh(
      flat,
      new THREE.MeshBasicMaterial(Object.assign({ color: 0xffffff, opacity: 0.92 }, DECAL)),
      PV.dirDots,
    );
    rollMesh = new THREE.InstancedMesh(
      flat,
      new THREE.MeshBasicMaterial(Object.assign({ color: 0xffffff, opacity: 0.62 }, DECAL)),
      PV.rollDots,
    );
    arcMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }),
      PV.arcDots,
    );

    const ringGeo = new THREE.RingGeometry(0.8, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    landingRingMat = new THREE.MeshBasicMaterial(
      Object.assign({ color: 0xffe45c, opacity: 0.98, side: THREE.DoubleSide }, DECAL),
    );
    landingRing = new THREE.Mesh(ringGeo, landingRingMat);

    const dotGeo = new THREE.CircleGeometry(0.24, 20);
    dotGeo.rotateX(-Math.PI / 2);
    landingDotMat = new THREE.MeshBasicMaterial(
      Object.assign({ color: 0xffe45c, opacity: 0.95 }, DECAL),
    );
    landingDot = new THREE.Mesh(dotGeo, landingDotMat);

    const restGeo = new THREE.RingGeometry(0.36, 0.52, 32);
    restGeo.rotateX(-Math.PI / 2);
    restRing = new THREE.Mesh(
      restGeo,
      new THREE.MeshBasicMaterial(
        Object.assign({ color: 0xffffff, opacity: 0.9, side: THREE.DoubleSide }, DECAL),
      ),
    );

    // 俯视视角下球 / 洞的标记：关闭深度测试，保证在高处也能看见
    const markerGeo = new THREE.RingGeometry(0.76, 1, 40);
    markerGeo.rotateX(-Math.PI / 2);
    ballMarker = new THREE.Mesh(
      markerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    holeMarker = new THREE.Mesh(
      markerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff4b4b,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );

    [dirMesh, arcMesh, rollMesh, landingRing, landingDot, restRing, ballMarker, holeMarker].forEach(
      (mesh) => {
        mesh.frustumCulled = false;
        mesh.visible = false;
        mesh.renderOrder = 4;
        scene.add(mesh);
      },
    );
    ballMarker.renderOrder = 7;
    holeMarker.renderOrder = 7;
  }

  function setCourse(c: CourseModel): void {
    course = c;
  }

  /** 只显示方向指示线（瞄准阶段、尚未蓄力） */
  function showDirection(ballPos: THREE.Vector3, dirYaw: number): void {
    origin.copy(ballPos);
    yaw = dirYaw;
    pv = null;
    dirMesh.visible = true;
  }

  /** 显示方向线 + 弹道预览 + 落点（蓄力阶段） */
  function showPreview(
    ballPos: THREE.Vector3,
    dirYaw: number,
    previewData: Preview,
    club: Club,
  ): void {
    origin.copy(ballPos);
    yaw = dirYaw;
    pv = previewData;
    isPutter = club.loftDeg <= 0;
    dirMesh.visible = true;
  }

  function hide(): void {
    pv = null;
    dirMesh.visible = arcMesh.visible = rollMesh.visible = false;
    landingRing.visible = landingDot.visible = restRing.visible = false;
  }

  /** 俯视视角下高亮球和洞 */
  function setTopMarkers(
    visible: boolean,
    ballPos: THREE.Vector3,
    holePos: THREE.Vector3,
    cameraHeight: number,
  ): void {
    topMarkersOn = visible;
    ballMarker.visible = holeMarker.visible = visible;
    if (!visible) return;
    topBall.copy(ballPos);
    topHole.copy(holePos);
    topScale = clamp(cameraHeight * 0.012, 0.55, 4.2);
    ballMarker.position.set(ballPos.x, ballPos.y + 0.1, ballPos.z);
    holeMarker.position.set(holePos.x, holePos.y + 0.1, holePos.z);
    ballMarker.scale.setScalar(topScale);
    holeMarker.scale.setScalar(topScale);
  }

  /** 方向指示线：贴地小圆点，流动动画；遇到水或出界就停下 */
  function drawDirection(scale: number): void {
    const sx = Math.sin(yaw),
      sz = -Math.cos(yaw);
    let n = 0;
    for (let i = 0; i < PV.dirDots; i++) {
      const d = 0.9 + i * PV.dirSpacing + dirPhase;
      const x = origin.x + sx * d,
        z = origin.z + sz * d;
      const surf = course.surfaceAt(x, z);
      if (surf === "ob" || surf === "water") break;
      const fade = 1 - (i / PV.dirDots) * 0.6;
      dummy.position.set(x, course.heightAt(x, z) + 0.07, z);
      dummy.scale.setScalar((0.14 * fade + 0.03) * scale);
      dummy.updateMatrix();
      dirMesh.setMatrixAt(n++, dummy.matrix);
    }
    dirMesh.count = n;
    dirMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * 沿轨迹按弧长等距放置小点。
   * pts: 轨迹点 (x,y,z)；[start, end): 使用的线段范围；lift: 离地高度
   */
  function fillDots(
    mesh: THREE.InstancedMesh,
    pts: Float32Array,
    start: number,
    end: number,
    spacing: number,
    radius: number,
    lift: number,
    shrink: number,
    scale: number,
  ): void {
    const max = mesh.instanceMatrix.count;
    let n = 0;
    let acc = spacing * 0.6;
    for (let i = start; i < end && n < max; i++) {
      const ax = pts[i * 3],
        ay = pts[i * 3 + 1],
        az = pts[i * 3 + 2];
      const bx = pts[i * 3 + 3],
        by = pts[i * 3 + 4],
        bz = pts[i * 3 + 5];
      const seg = Math.hypot(bx - ax, by - ay, bz - az);
      if (seg <= 1e-6) continue;
      let t = acc;
      while (t <= seg && n < max) {
        const k = t / seg;
        dummy.position.set(ax + (bx - ax) * k, ay + (by - ay) * k + lift, az + (bz - az) * k);
        dummy.scale.setScalar(radius * (1 - shrink * (n / max)) * scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(n++, dummy.matrix);
        t += spacing;
      }
      acc = t - seg;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = n > 0;
  }

  function drawPreview(time: number, scale: number): void {
    const preview = pv;
    if (!preview) return;
    const pts = preview.points;
    const last = preview.count - 1;
    const land = preview.landingIndex;
    const flightEnd = land >= 0 ? land : last;

    // 飞行弹道（推杆没有飞行段）
    if (isPutter || land <= 0) {
      arcMesh.visible = false;
    } else {
      fillDots(arcMesh, pts, 0, flightEnd, PV.arcSpacing, 0.15, 0, 0.45, scale);
    }

    // 落地后的滚动路线
    if (PV.showRollPath && land >= 0 && land < last) {
      fillDots(rollMesh, pts, land, last, PV.rollSpacing, 0.11, -R + 0.07, 0.3, scale);
    } else if (isPutter) {
      fillDots(rollMesh, pts, 0, last, PV.rollSpacing, 0.12, -R + 0.07, 0.3, scale);
    } else {
      rollMesh.visible = false;
    }

    // 落点圆环：落水变蓝、出界变红
    let ringX = Number.NaN,
      ringY = 0,
      ringZ = 0;
    let tone = 0xffe45c;
    if (land >= 0) {
      ringX = pts[land * 3];
      ringY = pts[land * 3 + 1] - R + 0.09;
      ringZ = pts[land * 3 + 2];
      const surf = course.surfaceAt(ringX, ringZ);
      if (surf === "water") tone = 0x4fc3ff;
      else if (surf === "ob") tone = 0xff5a4a;
    } else if (preview.result === "water" || preview.result === "ob") {
      ringX = preview.x;
      ringY = preview.y - R + 0.09;
      ringZ = preview.z;
      tone = preview.result === "water" ? 0x4fc3ff : 0xff5a4a;
    }
    if (ringX === ringX) {
      const pulse = 1 + Math.sin(time * 6) * 0.1;
      landingRing.visible = landingDot.visible = true;
      landingRing.position.set(ringX, ringY, ringZ);
      landingRing.scale.setScalar((isPutter ? 0.62 : 0.95) * pulse * scale);
      landingRingMat.color.set(tone);
      landingDot.position.set(ringX, ringY, ringZ);
      landingDot.scale.setScalar(scale);
      landingDotMat.color.set(tone);
    } else {
      landingRing.visible = landingDot.visible = false;
    }

    // 预测停球点
    if (preview.result === "stopped") {
      restRing.visible = true;
      restRing.position.set(preview.x, preview.y - R + 0.08, preview.z);
      restRing.scale.setScalar(scale);
    } else {
      restRing.visible = false;
    }
  }

  /** 把随时间累积的量复位（渲染基线用） */
  function resetMotion(): void {
    dirPhase = 0;
  }

  /** 每帧调用：推进动画并重画（点很少，开销可忽略） */
  function update(dt: number, time: number, viewScale: number): void {
    dirPhase = (dirPhase + dt * 2.2) % PV.dirSpacing;
    if (dirMesh.visible) drawDirection(viewScale);
    if (pv) drawPreview(time, viewScale);
    if (topMarkersOn) {
      const s = topScale * (1 + Math.sin(time * 5) * 0.08);
      ballMarker.scale.setScalar(s);
      holeMarker.scale.setScalar(s);
    }
  }

  return {
    init: init,
    setCourse: setCourse,
    showDirection: showDirection,
    showPreview: showPreview,
    hide: hide,
    setTopMarkers: setTopMarkers,
    resetMotion: resetMotion,
    update: update,
  };
})();
```

只加 `resetMotion()`：把方向指示线的相位复位。

**`apps/game/src/effects.ts`**（覆盖，SHA-256：`18d1fc1d5a08e3f77113a54d3bada556aea6aebe076e815672a626b3a6ac96e4`）

```ts
import { DEG } from "@sunny-golf/core";
import * as THREE from "three";

/* =========================================================
 * 7. Effects —— 粒子与扩散光环（击球 / 落地 / 沙坑 / 落水 / 进洞）
 * ========================================================= */

/** 一次粒子发射的参数 */
export interface BurstOptions {
  x: number;
  y: number;
  z: number;
  count?: number;
  colors?: readonly number[];
  color?: number;
  speed?: number;
  up?: number;
  spread?: number;
  size?: number;
  life?: number;
  gravity?: number;
  drag?: number;
  radius?: number;
  vx?: number;
  vz?: number;
}

/** 光环对象池中的一环 */
interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  dur: number;
  max: number;
}

export const Effects = (() => {
  const MAX = 480;
  let points: THREE.Points | null = null;
  let geometry!: THREE.BufferGeometry;
  let material!: THREE.ShaderMaterial;
  let pos!: Float32Array;
  let col!: Float32Array;
  let size!: Float32Array;
  let alpha!: Float32Array;
  let vel!: Float32Array;
  let life!: Float32Array;
  let maxLife!: Float32Array;
  let grav!: Float32Array;
  let drag!: Float32Array;
  let baseSize!: Float32Array;
  let cursor = 0;
  let color!: THREE.Color; // 延迟到 init() 中创建
  const rings: Ring[] = [];

  function init(scene: THREE.Scene): void {
    color = new THREE.Color();
    pos = new Float32Array(MAX * 3);
    col = new Float32Array(MAX * 3);
    size = new Float32Array(MAX);
    alpha = new Float32Array(MAX);
    vel = new Float32Array(MAX * 3);
    life = new Float32Array(MAX);
    maxLife = new Float32Array(MAX);
    grav = new Float32Array(MAX);
    drag = new Float32Array(MAX);
    baseSize = new Float32Array(MAX);

    geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geometry.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));

    material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: [
        "attribute vec3 aColor;",
        "attribute float aSize;",
        "attribute float aAlpha;",
        "uniform float uScale;",
        "varying vec3 vColor;",
        "varying float vAlpha;",
        "void main() {",
        "  vColor = aColor;",
        "  vAlpha = aAlpha;",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_PointSize = aSize * uScale / max(0.1, -mv.z);", // aSize 以世界单位计
        "  gl_Position = projectionMatrix * mv;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor;",
        "varying float vAlpha;",
        "void main() {",
        "  float d = length(gl_PointCoord - 0.5);",
        "  if (d > 0.5) discard;",
        "  gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.3, d));",
        "  #include <colorspace_fragment>",
        "}",
      ].join("\n"),
      transparent: true,
      depthWrite: false,
    });

    points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 6;
    scene.add(points);

    // 光环对象池
    const ringGeo = new THREE.RingGeometry(0.82, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      scene.add(mesh);
      rings.push({ mesh: mesh, mat: mat, t: 0, dur: 1, max: 3 });
    }
  }

  /** 让粒子的大小以"世界单位"解释：uScale = 画布像素高度 / (2·tan(fov/2)) */
  function resize(pixelHeight: number, fovDeg: number): void {
    if (!material) return;
    material.uniforms.uScale.value = pixelHeight / (2 * Math.tan((fovDeg * DEG) / 2));
  }

  /**
   * 发射一批粒子。
   * o: { x, y, z, count, colors[], speed, up, spread, size, life, gravity, drag, radius }
   */
  function burst(o: BurstOptions): void {
    if (!points) return;
    const count = o.count || 12;
    const colors = o.colors;
    const speed = o.speed || 3;
    const up = o.up || 0;
    const spread = o.spread == null ? 1 : o.spread;
    const radius = o.radius || 0;
    for (let i = 0; i < count; i++) {
      const idx = cursor;
      cursor = (cursor + 1) % MAX;
      const i3 = idx * 3;
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.45 + Math.random() * 0.75);
      pos[i3] = o.x + (Math.random() - 0.5) * radius;
      pos[i3 + 1] = o.y + (Math.random() - 0.5) * radius * 0.4;
      pos[i3 + 2] = o.z + (Math.random() - 0.5) * radius;
      vel[i3] = Math.cos(ang) * spread * sp + (o.vx || 0);
      vel[i3 + 1] = up * (0.5 + Math.random() * 0.8) + Math.random() * sp * 0.35;
      vel[i3 + 2] = Math.sin(ang) * spread * sp + (o.vz || 0);
      if (colors && colors.length) color.set(colors[(Math.random() * colors.length) | 0]);
      else color.set(o.color || 0xffffff);
      col[i3] = color.r;
      col[i3 + 1] = color.g;
      col[i3 + 2] = color.b;
      baseSize[idx] = (o.size || 0.3) * (0.6 + Math.random() * 0.8);
      maxLife[idx] = life[idx] = (o.life || 0.8) * (0.6 + Math.random() * 0.7);
      grav[idx] = o.gravity == null ? 9 : o.gravity;
      drag[idx] = o.drag || 0.6;
      alpha[idx] = 1;
      size[idx] = baseSize[idx];
    }
  }

  /** 在地面上放一个向外扩散的光环 */
  function ring(
    x: number,
    y: number,
    z: number,
    hex: number,
    maxScale?: number,
    duration?: number,
  ): void {
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (r.t > 0) continue;
      r.t = r.dur = duration || 0.7;
      r.max = maxScale || 3;
      r.mat.color.set(hex);
      r.mesh.position.set(x, y, z);
      r.mesh.scale.setScalar(0.2);
      r.mesh.visible = true;
      return;
    }
  }

  /** 立即清空全部粒子与光环（渲染基线复位用） */
  function clear(): void {
    for (let i = 0; i < MAX; i++) {
      life[i] = 0;
      alpha[i] = 0;
      size[i] = 0;
    }
    for (let i = 0; i < rings.length; i++) {
      rings[i].t = 0;
      rings[i].mesh.visible = false;
    }
  }

  function update(dt: number): void {
    if (!points) return;
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) {
        alpha[i] = 0;
        size[i] = 0;
        continue;
      }
      const i3 = i * 3;
      vel[i3 + 1] -= grav[i] * dt;
      const f = Math.max(0, 1 - drag[i] * dt);
      vel[i3] *= f;
      vel[i3 + 1] *= f;
      vel[i3 + 2] *= f;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
      const k = life[i] / maxLife[i];
      alpha[i] = Math.min(1, k * 2.2);
      size[i] = baseSize[i] * (0.5 + 0.5 * k);
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aColor.needsUpdate = true;
    geometry.attributes.aSize.needsUpdate = true;
    geometry.attributes.aAlpha.needsUpdate = true;

    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (r.t <= 0) continue;
      r.t -= dt;
      if (r.t <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const k = 1 - r.t / r.dur;
      const eased = 1 - (1 - k) * (1 - k) * (1 - k);
      r.mesh.scale.setScalar(0.2 + (r.max - 0.2) * eased);
      r.mat.opacity = (1 - k) * 0.9;
    }
  }

  return { init: init, resize: resize, burst: burst, ring: ring, clear: clear, update: update };
})();
```

`burst()` 不再为缺省颜色数组分配（`colors` 改成可选的只读数组，缺省时直接用 `o.color`）；新增 `clear()` 立即清空粒子与光环。

**`apps/game/src/state.ts`**（覆盖，SHA-256：`fbb583bdfa2754cd42cf4a6bd6675a5aed0e9eeebc8d17f2d542f5e7a6ecaf18`）

```ts
/* =========================================================
 * 3. GameState —— 有限状态机
 *    所有流程切换都必须经过 go()，非法迁移会被拒绝并告警，
 *    避免"球还在飞 UI 已经切洞"之类的状态错乱。
 *
 *    主流程：
 *    menu → aiming → charging → ballFlying ⇄ ballRolling
 *          → holed → holeSummary → nextHole → aiming … → gameOver
 *          （落水 / 出界会进入 penalty，再回到 aiming）
 * ========================================================= */

/** 全部状态名 */
const S = {
  BOOT: "boot",
  MENU: "menu",
  AIMING: "aiming",
  CHARGING: "charging",
  BALL_FLYING: "ballFlying",
  BALL_ROLLING: "ballRolling",
  PENALTY: "penalty",
  HOLED: "holed",
  HOLE_SUMMARY: "holeSummary",
  NEXT_HOLE: "nextHole",
  GAME_OVER: "gameOver",
} as const;

/** 状态名的联合类型 */
export type GameStateName = (typeof S)[keyof typeof S];

/** 状态变化回调：(next, prev, payload) => void */
export type GameStateListener = (
  next: GameStateName,
  prev: GameStateName,
  payload: Record<string, unknown>,
) => void;

/** 没有附带数据时传给监听器的空对象（只读，模块级复用，避免每次迁移分配） */
const NO_PAYLOAD: Record<string, unknown> = Object.freeze({});
/** force() 传给监听器的数据 */
const FORCED_PAYLOAD: Record<string, unknown> = Object.freeze({ forced: true });

export const GameState = (() => {
  /** 允许的状态迁移表 */
  const TRANSITIONS: Record<GameStateName, GameStateName[]> = {
    boot: ["menu"],
    menu: ["aiming"],
    aiming: ["charging"],
    charging: ["aiming", "ballFlying", "ballRolling"],
    ballFlying: ["ballRolling", "holed", "penalty", "aiming", "holeSummary"],
    ballRolling: ["ballFlying", "holed", "penalty", "aiming", "holeSummary"],
    penalty: ["aiming", "holeSummary"],
    holed: ["holeSummary"],
    holeSummary: ["nextHole"],
    nextHole: ["aiming", "gameOver"],
    gameOver: ["aiming"],
  };

  let current: GameStateName = S.BOOT;
  const listeners: GameStateListener[] = [];

  function can(next: GameStateName): boolean {
    return (TRANSITIONS[current] || []).indexOf(next) !== -1;
  }

  /** 迁移到下一状态；非法迁移返回 false */
  function go(next: GameStateName, payload?: Record<string, unknown>): boolean {
    if (next === current) return false;
    if (!can(next)) {
      console.warn("[GameState] 非法状态迁移：" + current + " → " + next);
      return false;
    }
    const prev = current;
    current = next;
    for (let i = 0; i < listeners.length; i++) {
      listeners[i](next, prev, payload || NO_PAYLOAD);
    }
    return true;
  }

  /** 强制切换（仅用于"重新开始"这类需要跳出当前流程的操作） */
  function force(next: GameStateName): void {
    const prev = current;
    current = next;
    for (let i = 0; i < listeners.length; i++) {
      listeners[i](next, prev, FORCED_PAYLOAD);
    }
  }

  return {
    S: S,
    TRANSITIONS: TRANSITIONS,
    get current(): GameStateName {
      return current;
    },
    is(state: GameStateName): boolean {
      return current === state;
    },
    /** 当前状态是否在 states 里。传模块级常量数组，避免每次调用分配 */
    isAny(states: readonly GameStateName[]): boolean {
      for (let i = 0; i < states.length; i++) if (current === states[i]) return true;
      return false;
    },
    can: can,
    go: go,
    force: force,
    /** 注册状态变化回调：(next, prev, payload) => void */
    onChange(fn: GameStateListener): void {
      listeners.push(fn);
    },
  };
})();
```

状态迁移传给监听器的空对象与 `{ forced: true }` 改成模块级冻结常量；`isAny()` 改成接收数组（调用方传模块级常量），不再用剩余参数。

**`apps/game/src/input.ts`**（覆盖，SHA-256：`2f15534cee2c09bea148ce70f32ff6a1e6e91b55d7c220102573aed0ca324723`）

```ts
import { clamp } from "@sunny-golf/core";
import { Config } from "./config";

/* =========================================================
 * 10. InputController —— 触控 / 鼠标 / 键盘
 *     · 屏幕下半区按下 → "击球手势"（向后拉蓄力，松手击球）
 *     · 屏幕上半区按下 → "转视角手势"
 *     · 多点触控：已有手势时再按下第二根手指 → 取消当前蓄力并忽略这些手指，
 *       避免两根手指交替触发导致输入状态错乱
 *     · 鼠标与触摸走同一套逻辑（右键 / Shift+拖动 强制转视角）
 * ========================================================= */

/** 进行中的手势 */
interface Gesture {
  type: "aim" | "look";
  /** 触摸用 identifier，鼠标用 "mouse" */
  id: number | string;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
}

/** Game 提供给输入层的回调 */
export interface InputHandlers {
  canAim(): boolean;
  canLook(): boolean;
  onAimStart(x: number, y: number): void;
  onAimMove(x: number, y: number): void;
  onAimEnd(): void;
  onAimCancel(reason: string): void;
  onLook(dx: number, dy: number): void;
  onKey(action: string, arg?: string): void;
}

export const InputController = (() => {
  let canvas!: HTMLCanvasElement;
  let handlers!: InputHandlers;
  // 进行中的手势：复用同一个对象，用 gestureActive 区分"有没有"
  const gesture: Gesture = { type: "aim", id: 0, startX: 0, startY: 0, lastX: 0, lastY: 0 };
  let gestureActive = false;
  let originX = 0; // 画布左上角在视口中的位置与画布高度：初始化 / 尺寸变化时刷新
  let originY = 0;
  let canvasHeight = 1;
  const ignoredTouches = new Set<number | string>(); // 已取消手势的手指，抬起前不再响应
  const keys = { left: false, right: false };

  function init(canvasEl: HTMLCanvasElement, h: InputHandlers): void {
    canvas = canvasEl;
    handlers = h;
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd, { passive: false });
    canvas.addEventListener("touchcancel", onTouchEnd, { passive: false });
    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("blur", cancelAll);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    measure();

    // 禁止浏览器默认手势：双指缩放、长按菜单、双击缩放
    const prevent = (e: Event): void => {
      e.preventDefault();
    };
    document.addEventListener("gesturestart", prevent, { passive: false });
    document.addEventListener("gesturechange", prevent, { passive: false });
    document.addEventListener("contextmenu", prevent);
    document.addEventListener("dblclick", prevent);
  }

  /** 读取画布的位置与高度并缓存：拖动时不再每次查询布局 */
  function measure(): void {
    const rect = canvas.getBoundingClientRect();
    originX = rect.left;
    originY = rect.top;
    canvasHeight = Math.max(1, canvas.clientHeight || rect.height);
  }

  function inShotZone(y: number): boolean {
    return y >= canvasHeight * (1 - Config.INPUT.shotZoneRatio);
  }

  /** 满力度所需的拖动长度（像素），随屏幕高度自适应 */
  function maxPullPx(): number {
    return clamp(
      canvasHeight * Config.INPUT.maxPullRatio,
      Config.INPUT.maxPullMinPx,
      Config.INPUT.maxPullMaxPx,
    );
  }

  function beginGesture(
    id: number | string,
    clientX: number,
    clientY: number,
    forceLook: boolean,
  ): void {
    measure(); // 每次手势开始时取一次基准，拖动过程中沿用
    const x = clientX - originX,
      y = clientY - originY;
    const wantAim = !forceLook && inShotZone(y);
    if (wantAim && handlers.canAim()) {
      gesture.type = "aim";
      gesture.id = id;
      gesture.startX = gesture.lastX = x;
      gesture.startY = gesture.lastY = y;
      gestureActive = true;
      handlers.onAimStart(x, y);
    } else if (!wantAim && handlers.canLook()) {
      gesture.type = "look";
      gesture.id = id;
      gesture.startX = gesture.lastX = x;
      gesture.startY = gesture.lastY = y;
      gestureActive = true;
    } else {
      ignoredTouches.add(id); // 当前状态不接受这个手势
    }
  }

  function moveGesture(clientX: number, clientY: number): void {
    if (!gestureActive) return;
    const g = gesture;
    const x = clientX - originX,
      y = clientY - originY;
    if (g.type === "aim") {
      handlers.onAimMove(x, y);
    } else {
      handlers.onLook(x - g.lastX, y - g.lastY);
    }
    g.lastX = x;
    g.lastY = y;
  }

  function endGesture(cancelled: boolean): void {
    if (!gestureActive) return;
    const g = gesture;
    gestureActive = false;
    if (g.type === "aim") {
      if (cancelled) handlers.onAimCancel("cancelled");
      else handlers.onAimEnd();
    }
  }

  /* ---------- 触摸 ---------- */
  function onTouchStart(e: TouchEvent): void {
    e.preventDefault(); // 阻止滚动 / 缩放等浏览器行为
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (gestureActive) {
        // 第二根手指按下：安全取消当前手势
        if (gesture.type === "aim") handlers.onAimCancel("second-touch");
        ignoredTouches.add(gesture.id);
        ignoredTouches.add(t.identifier);
        gestureActive = false;
        continue;
      }
      if (ignoredTouches.has(t.identifier)) continue;
      beginGesture(t.identifier, t.clientX, t.clientY, false);
    }
  }

  function onTouchMove(e: TouchEvent): void {
    e.preventDefault();
    if (!gestureActive || gesture.id === "mouse") return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === gesture.id) moveGesture(t.clientX, t.clientY);
    }
  }

  function onTouchEnd(e: TouchEvent): void {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const id = e.changedTouches[i].identifier;
      ignoredTouches.delete(id);
      if (gestureActive && gesture.id === id) endGesture(e.type === "touchcancel");
    }
  }

  /* ---------- 鼠标 ---------- */
  function onMouseDown(e: MouseEvent): void {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    if (gestureActive && gesture.id === "mouse") endGesture(true); // 上一次松开事件丢失时的兜底
    if (gestureActive) return;
    beginGesture("mouse", e.clientX, e.clientY, e.button === 2 || e.shiftKey);
  }

  function onMouseMove(e: MouseEvent): void {
    if (gestureActive && gesture.id === "mouse") moveGesture(e.clientX, e.clientY);
  }

  function onMouseUp(_e: MouseEvent): void {
    if (gestureActive && gesture.id === "mouse") endGesture(false);
  }

  /* ---------- 键盘（桌面测试辅助） ---------- */
  function onKeyDown(e: KeyboardEvent): void {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case "ArrowLeft":
      case "a":
      case "A":
        keys.left = true;
        break;
      case "ArrowRight":
      case "d":
      case "D":
        keys.right = true;
        break;
      case "1":
        handlers.onKey("club", "driver");
        break;
      case "2":
        handlers.onKey("club", "iron");
        break;
      case "3":
        handlers.onKey("club", "putter");
        break;
      case "v":
      case "V":
        handlers.onKey("view");
        break;
      case "m":
      case "M":
        handlers.onKey("sound");
        break;
      case "Escape":
      case "p":
      case "P":
        handlers.onKey("pause");
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
  }

  /** 取消所有进行中的手势（失焦 / 页面隐藏 / 窗口尺寸变化时调用） */
  function cancelAll(): void {
    keys.left = keys.right = false;
    if (!gestureActive) return;
    if (gesture.id !== "mouse") ignoredTouches.add(gesture.id);
    endGesture(true);
  }

  return {
    init: init,
    cancelAll: cancelAll,
    maxPullPx: maxPullPx,
    /** 键盘转向：-1 左 / 0 / +1 右 */
    getTurnAxis(): number {
      return (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    },
    get isBusy(): boolean {
      return gestureActive;
    },
  };
})();
```

进行中的手势复用同一个对象（用 `gestureActive` 区分有没有）；画布位置与高度在初始化、`resize`、`orientationchange` 时缓存，拖动过程中不再每次 `getBoundingClientRect()`。

**`apps/game/src/game.ts`**（覆盖，SHA-256：`346dd9980bd6e6ab0f5084751575c56d18836e666974c73e86ef1c6c4a9f533b`）

```ts
import {
  type BallMode,
  type Club,
  clamp,
  DEG,
  lerp,
  type PhysicsEvent,
  type SurfaceKey,
  yawTo,
} from "@sunny-golf/core";
import { HOLES } from "@sunny-golf/levels";
import * as THREE from "three";
import { AimGuide } from "./aim";
import { AudioManager } from "./audio";
import { BallPhysics } from "./ball-physics";
import { type CameraContext, CameraController } from "./camera";
import { Config } from "./config";
import { CourseBuilder, type GameCourse } from "./course/index";
import { type BurstOptions, Effects } from "./effects";
import { InputController } from "./input";
import { SceneManager } from "./scene";
import { GameState, type GameStateName } from "./state";
import { type AimOverlayData, byId, UIManager } from "./ui";

/* =========================================================
 * 13. Game —— 主循环与流程调度
 *     把状态机、物理、相机、输入、UI、音效串起来：
 *       · 每帧：累加器驱动的固定步长物理 → 插值 → 相机 / 特效 / HUD
 *       · 所有流程切换都通过 GameState.go()，状态变化时同步 UI
 * ========================================================= */

/** 已完成球洞的成绩 */
interface ScoreRecord {
  name: string;
  par: number;
  strokes: number;
  holed: boolean;
}

/** 蓄力手势的状态 */
interface AimState {
  active: boolean;
  baseYaw: number;
  yaw: number;
  power: number;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
}

/** 进洞动画的状态 */
interface HoleAnim {
  t: number;
  fromX: number;
  fromY: number;
  fromZ: number;
}

/** 延时动作 */
interface Timer {
  t: number;
  fn: () => void;
}

/** 供调试 / 自动化测试读取的状态快照 */
export interface GameSnapshot {
  state: GameStateName;
  hole: number;
  par: number;
  strokes: number;
  total: number;
  club: string;
  power: number;
  distance: number;
  ball: { x: number; y: number; z: number; mode: BallMode };
  view: "follow" | "top";
  paused: boolean;
}

export const Game = (() => {
  const S = GameState.S;
  const P = Config.PHYSICS;

  // 状态集合：模块级常量数组，isAny() 不再为每次调用分配参数数组
  const MOVING: readonly GameStateName[] = [S.BALL_FLYING, S.BALL_ROLLING];
  const PLAYING: readonly GameStateName[] = [
    S.AIMING,
    S.CHARGING,
    S.BALL_FLYING,
    S.BALL_ROLLING,
    S.PENALTY,
    S.HOLED,
  ];
  const CLUB_SELECTABLE: readonly GameStateName[] = [S.AIMING, S.CHARGING];

  let course!: GameCourse;
  let courseReady = false;
  let holeIndex = 0;
  let strokes = 0; // 本洞已用杆数（含罚杆）
  let scores: (ScoreRecord | undefined)[] = []; // 已完成球洞
  let clubId = "driver";
  let time = 0;
  let accumulator = 0; // 物理时间累加器
  let paused = false;
  let lastFrameTime = 0;
  let ballHidden = false;
  const holeAnim: HoleAnim = { t: 0, fromX: 0, fromY: 0, fromZ: 0 }; // 进洞动画
  let holeAnimating = false;
  let bestTotal: number | null = null; // 个人最佳总杆数
  let previewDirty = false;
  let frozen = false; // 调试用：冻结主循环，由 advance() 手动推进
  let hudTick = 0;
  const timers: Timer[] = []; // 延时动作：随暂停冻结，随切洞 / 重开清空
  const timerPool: Timer[] = []; // 用完的定时器对象放回这里复用
  const NOOP = (): void => {};
  let timerGeneration = 0;

  const aim: AimState = {
    active: false,
    baseYaw: 0,
    yaw: 0,
    power: 0,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
  };
  let ballPos!: THREE.Vector3;
  let holePos!: THREE.Vector3;
  let rollAxis!: THREE.Vector3; // 延迟到 init() 中创建
  let cameraCtx!: CameraContext;

  /* ---------- 小工具 ---------- */
  function getClub(): Club {
    for (let i = 0; i < Config.CLUBS.length; i++)
      if (Config.CLUBS[i].id === clubId) return Config.CLUBS[i];
    return Config.CLUBS[0];
  }

  function completedTotal(): number {
    let total = 0;
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      if (s) total += s.strokes;
    }
    return total;
  }

  function totalStrokes(): number {
    return completedTotal() + (scores[holeIndex] ? 0 : strokes);
  }

  /** 球下方的地面高度（落水区域取水面） */
  function groundHeightAt(x: number, z: number): number {
    const h = course.heightAt(x, z);
    return course.surfaceAt(x, z) === "water" ? Math.max(h, course.waterLevel) : h;
  }

  /** 延时执行；与游戏时间同步，暂停时不会流逝。定时器对象来自对象池 */
  function after(seconds: number, fn: () => void): void {
    const timer = timerPool.pop() ?? { t: 0, fn: NOOP };
    timer.t = seconds;
    timer.fn = fn;
    timers.push(timer);
  }

  function runTimers(dt: number): void {
    for (let i = 0; i < timers.length; ) {
      const timer = timers[i];
      timer.t -= dt;
      if (timer.t > 0) {
        i++;
        continue;
      }
      timers.splice(i, 1);
      const fn = timer.fn;
      timer.fn = NOOP;
      timerPool.push(timer);
      const generation = timerGeneration;
      fn();
      if (generation !== timerGeneration) return; // 回调里重置了流程，剩余定时器作废
    }
  }

  function clearTimers(): void {
    for (let i = 0; i < timers.length; i++) {
      timers[i].fn = NOOP;
      timerPool.push(timers[i]);
    }
    timers.length = 0;
    timerGeneration++;
  }

  function isPlaying(): boolean {
    return GameState.isAny(PLAYING);
  }

  function scoreTitle(n: number, par: number, holed: boolean): string {
    if (!holed) return "杆数用尽";
    if (n === 1) return "一杆进洞！";
    const diff = n - par;
    if (diff <= -3) return Config.SCORE_TITLES["-3"];
    if (diff >= 4) return "+" + diff + " 杆";
    return Config.SCORE_TITLES[String(diff)];
  }

  function scoreTag(n: number, par: number, holed: boolean): string {
    if (!holed) return "未进洞";
    if (n === 1) return "一杆进洞";
    const diff = n - par;
    if (diff <= -3) return Config.SCORE_TAGS["-3"];
    if (diff >= 4) return "+" + diff;
    return Config.SCORE_TAGS[String(diff)];
  }

  /* ---------- 粒子：复用同一个参数对象，避免每次发射都分配 ---------- */
  const COLORS = {
    hit: [0xffffff, 0xdff3ff],
    tree: [0x3f9c40, 0x6cc24a, 0x2f8f52],
    sand: [0xf3dfa2, 0xe6c98a, 0xfff0c4],
    green: [0x8fe262, 0x6fcf55],
    rough: [0x3f9c40, 0x2d7c3a],
    fairway: [0x63c44b, 0x4aab42],
    water: [0xffffff, 0xbfe9ff, 0x6fc8ff],
    ob: [0xff5a4a, 0xffffff],
    hole: [0xff4b4b, 0xffd23f, 0x4fc3ff, 0x8fe262, 0xffffff, 0xff8a3d],
  } as const;

  const burstOpts: BurstOptions = {
    x: 0,
    y: 0,
    z: 0,
    count: 0,
    colors: COLORS.hit,
    speed: 0,
    up: 0,
    spread: 1,
    size: 0,
    life: 0,
    gravity: 9,
    drag: 0.6,
    radius: 0,
  };

  function burstHit(x: number, y: number, z: number, power: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 8 + Math.round(power * 10);
    o.colors = COLORS.hit;
    o.speed = 1.6 + power * 2.4;
    o.up = 1.2;
    o.spread = 1;
    o.size = 0.14;
    o.life = 0.45;
    o.gravity = 5;
    o.drag = 0.6;
    o.radius = 0;
    Effects.burst(o);
  }

  function burstTree(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 10;
    o.colors = COLORS.tree;
    o.speed = 2.6;
    o.up = 1.5;
    o.spread = 1;
    o.size = 0.22;
    o.life = 0.8;
    o.gravity = 6;
    o.drag = 0.6;
    o.radius = 0;
    Effects.burst(o);
  }

  function burstGround(
    x: number,
    y: number,
    z: number,
    surface: SurfaceKey,
    strength: number,
  ): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    if (surface === "sand") {
      o.count = 14 + Math.round(strength * 16);
      o.colors = COLORS.sand;
      o.speed = 2.2 + strength * 2.5;
      o.up = 3 + strength * 3;
      o.spread = 0.9;
      o.size = 0.2;
      o.life = 0.75;
      o.gravity = 12;
      o.drag = 0.6;
      o.radius = 0;
    } else {
      o.count = 6 + Math.round(strength * 10);
      o.colors =
        surface === "green" ? COLORS.green : surface === "rough" ? COLORS.rough : COLORS.fairway;
      o.speed = 1.6 + strength * 2.5;
      o.up = 2 + strength * 2.5;
      o.spread = 0.8;
      o.size = 0.16;
      o.life = 0.6;
      o.gravity = 11;
      o.drag = 0.6;
      o.radius = 0;
    }
    Effects.burst(o);
  }

  function burstWater(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 46;
    o.colors = COLORS.water;
    o.speed = 3.4;
    o.up = 7.5;
    o.spread = 0.75;
    o.size = 0.26;
    o.life = 1.0;
    o.gravity = 13;
    o.drag = 0.6;
    o.radius = 0.5;
    Effects.burst(o);
  }

  function burstOb(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 18;
    o.colors = COLORS.ob;
    o.speed = 3;
    o.up = 3;
    o.spread = 1;
    o.size = 0.22;
    o.life = 0.7;
    o.gravity = 9;
    o.drag = 0.6;
    o.radius = 0;
    Effects.burst(o);
  }

  function burstHole(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 70;
    o.colors = COLORS.hole;
    o.speed = 4.5;
    o.up = 8;
    o.spread = 0.9;
    o.size = 0.26;
    o.life = 1.5;
    o.gravity = 9;
    o.drag = 0.9;
    o.radius = 0.6;
    Effects.burst(o);
  }

  function loadBest(): void {
    try {
      const raw = window.localStorage.getItem(Config.RULES.bestStorageKey);
      const n = parseInt(raw ?? "", 10);
      if (n > 0) bestTotal = n;
    } catch {
      /* 隐私模式等场景下 localStorage 不可用，忽略 */
    }
  }

  function saveBest(total: number): void {
    try {
      window.localStorage.setItem(Config.RULES.bestStorageKey, String(total));
    } catch {
      /* 忽略 */
    }
  }

  /* =========================================================
   * 初始化
   * ========================================================= */
  function init(): void {
    ballPos = new THREE.Vector3();
    holePos = new THREE.Vector3();
    rollAxis = new THREE.Vector3();

    const canvas = byId<HTMLCanvasElement>("scene");
    SceneManager.init(canvas);
    Effects.init(SceneManager.scene);
    Effects.resize(SceneManager.renderer.domElement.height, SceneManager.camera.fov);
    AimGuide.init(SceneManager.scene);
    CameraController.init(SceneManager.camera);

    UIManager.bind({
      onStart: startGame,
      onNext: nextHole,
      onRestart: restart,
      onResume: () => {
        setPaused(false);
      },
      onPause: () => {
        setPaused(true);
      },
      onHelp: () => {
        UIManager.setScreen("help", true);
      },
      onHelpClose: () => {
        UIManager.setScreen("help", false);
      },
      onClub: selectClub,
      onToggleView: toggleView,
      onToggleSound: toggleSound,
    });

    InputController.init(canvas, {
      canAim: () => !paused && GameState.is(S.AIMING),
      canLook: () => !paused && GameState.is(S.AIMING),
      onAimStart: aimStart,
      onAimMove: aimMove,
      onAimEnd: aimEnd,
      onAimCancel: aimCancel,
      onLook: (dx, dy) => {
        CameraController.rotate(dx, dy);
      },
      onKey: onKey,
    });

    GameState.onChange(onStateChange);
    loadBest();
    const firstCourse = loadHole(0);
    cameraCtx = {
      state: GameState.current,
      ball: ballPos,
      hole: holePos,
      course: firstCourse,
      groundY: 0,
      vx: 0,
      vz: 0,
    };
    GameState.go(S.MENU);
    UIManager.setScreen("start", true);

    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) setPaused(true); // 切到后台自动暂停
    });

    lastFrameTime = performance.now();
    requestAnimationFrame(frame);
  }

  function onResize(): void {
    InputController.cancelAll(); // 坐标基准变了，先结束进行中的手势
    SceneManager.resize();
  }

  function onStateChange(next: GameStateName): void {
    UIManager.setClubEnabled(next === S.AIMING || next === S.CHARGING);
    if (next !== S.CHARGING) UIManager.setAimOverlay(null);
  }

  /* =========================================================
   * 主循环：requestAnimationFrame + delta time
   * ========================================================= */
  function frame(now: number): void {
    requestAnimationFrame(frame);
    // 限制单帧时间增量：卡顿或切回前台时不会让物理"瞬移"
    const dt = Math.min(Math.max((now - lastFrameTime) / 1000, 0), P.maxFrameDelta);
    lastFrameTime = now;
    if (frozen || paused) return;
    update(dt);
    SceneManager.render();
  }

  function update(dt: number): void {
    time += dt;
    runTimers(dt);

    // 键盘转向（仅瞄准阶段）
    const turn = InputController.getTurnAxis();
    if (turn !== 0 && GameState.is(S.AIMING)) {
      CameraController.rotateByAngle(turn * Config.INPUT.keyboardTurnSpeed * dt);
    }

    // 物理：固定步长 + 累加器，与渲染帧率解耦
    if (GameState.isAny(MOVING)) {
      accumulator += dt;
      let steps = 0;
      while (accumulator >= P.fixedTimeStep && steps < 12) {
        BallPhysics.step(P.fixedTimeStep);
        accumulator -= P.fixedTimeStep;
        steps++;
        handlePhysicsEvents();
        if (!GameState.isAny(MOVING)) {
          accumulator = 0;
          break;
        }
        syncBallState();
      }
      if (steps >= 12) accumulator = 0;
    }

    // 渲染插值：当前帧落在上一步与这一步之间
    const alpha = clamp(accumulator / P.fixedTimeStep, 0, 1);
    BallPhysics.getRenderPosition(alpha, ballPos);

    updateBallView(dt);
    updateAim();

    cameraCtx.state = GameState.current;
    cameraCtx.groundY = groundHeightAt(ballPos.x, ballPos.z);
    cameraCtx.vx = BallPhysics.ball.vx;
    cameraCtx.vz = BallPhysics.ball.vz;
    CameraController.update(dt, cameraCtx);

    const topView = CameraController.mode === "top" && GameState.current !== S.MENU;
    AimGuide.setTopMarkers(topView, ballPos, holePos, CameraController.topHeight);
    AimGuide.update(dt, time, clamp(CameraController.heightAboveFocus / 45, 1, 5));

    Effects.update(dt);
    course.update(dt, time);
    SceneManager.update(dt);
    if (hudTick++ % 4 === 0) UIManager.setDistance(BallPhysics.distanceToHole());
  }

  /* ---------- 球的表现：位置、滚动旋转、贴地阴影 ---------- */
  function updateBallView(dt: number): void {
    const mesh = SceneManager.ballMesh;
    const shadow = SceneManager.ballShadow;
    const R = P.ballRadius;

    if (holeAnimating) {
      // 进洞：滑向洞心并下沉
      holeAnim.t += dt;
      const k = Math.min(1, holeAnim.t / 0.55);
      const eased = k * k * (3 - 2 * k);
      ballPos.set(
        lerp(holeAnim.fromX, course.hole.x, eased),
        lerp(holeAnim.fromY, course.hole.y - R * 1.7, eased),
        lerp(holeAnim.fromZ, course.hole.z, eased),
      );
      mesh.scale.setScalar(1 - 0.3 * eased);
      if (k >= 1) {
        holeAnimating = false;
        ballHidden = true;
      }
    }

    if (ballHidden) {
      SceneManager.setBallVisible(false);
      return;
    }
    SceneManager.setBallVisible(true);
    mesh.position.copy(ballPos);

    // 滚动旋转：角速度 = 速度 / 半径，转轴 = 运动方向 × 竖直方向
    const vx = BallPhysics.ball.vx,
      vz = BallPhysics.ball.vz;
    const speed = Math.hypot(vx, vz);
    if (speed > 0.05) {
      rollAxis.set(vz, 0, -vx).normalize();
      mesh.rotateOnWorldAxis(rollAxis, (speed * dt) / R);
    }

    // 阴影：球越高，影子越大越淡
    const ground = groundHeightAt(ballPos.x, ballPos.z);
    const altitude = Math.max(0, ballPos.y - R - ground);
    shadow.position.set(ballPos.x, ground + 0.05, ballPos.z);
    shadow.scale.setScalar(R * (1.35 + altitude * 0.07));
    shadow.material.opacity = clamp(0.5 - altitude * 0.014, 0.12, 0.5);
  }

  /* ---------- 瞄准预览 ---------- */
  function updateAim(): void {
    const st = GameState.current;
    if (st === S.AIMING) {
      AimGuide.showDirection(ballPos, CameraController.baseYaw);
      return;
    }
    if (st !== S.CHARGING || !aim.active || !previewDirty) return;
    previewDirty = false;
    const club = getClub();
    const preview = BallPhysics.simulate(aim.yaw, aim.power, club);
    AimGuide.showPreview(ballPos, aim.yaw, preview, club);
  }

  /* =========================================================
   * 流程：开局 / 切洞 / 每一杆
   * ========================================================= */

  /** 生成并切换到第 index 个球洞，球放到发球台 */
  function loadHole(index: number): GameCourse {
    holeIndex = index;
    strokes = 0;
    clearTimers();
    accumulator = 0;
    holeAnimating = false;
    ballHidden = false;

    if (courseReady) course.dispose();
    course = CourseBuilder.build(HOLES[index], index);
    courseReady = true;
    if (cameraCtx) cameraCtx.course = course;
    SceneManager.setCourse(course);
    BallPhysics.setCourse(course);
    AimGuide.setCourse(course);
    BallPhysics.place(course.tee.x, course.tee.z);
    SceneManager.ballMesh.scale.setScalar(1);

    holePos.set(course.hole.x, course.hole.y, course.hole.z);
    CameraController.alignTo(
      yawTo(course.hole.x - course.tee.x, course.hole.z - course.tee.z),
      true,
    );
    CameraController.snap();

    UIManager.setHoleInfo(index + 1, course.def.par);
    UIManager.setStrokes(0, totalStrokes());
    UIManager.setPower(0);
    return course;
  }

  function startGame(): void {
    AudioManager.unlock();
    scores = [];
    UIManager.setScreen("start", false);
    UIManager.setHudVisible(true);
    loadHole(0);
    beginTurn();
    UIManager.toast("第 1 洞", course.def.name + " · 标准杆 " + course.def.par, "info", 2400);
  }

  function restart(): void {
    InputController.cancelAll();
    paused = false;
    UIManager.setScreen("summary", false);
    UIManager.setScreen("pause", false);
    UIManager.setScreen("help", false);
    UIManager.setScreen("hole", false);
    UIManager.setScreen("start", false);
    UIManager.hideToast();
    UIManager.setHudVisible(true);
    scores = [];
    GameState.force(S.NEXT_HOLE); // 跳出当前流程
    loadHole(0); // loadHole 内部会清空定时器
    beginTurn();
    UIManager.toast("第 1 洞", course.def.name + " · 标准杆 " + course.def.par, "info", 2400);
  }

  /** 根据距离和地面推荐球杆 */
  function suggestClub(distance: number, surface: SurfaceKey): string {
    if (surface === "green") return "putter";
    const iron = Config.CLUBS[1];
    const carry =
      ((iron.maxSpeed * iron.maxSpeed * Math.sin(2 * iron.loftDeg * DEG)) / P.gravity) * 0.92;
    return distance <= carry ? "iron" : "driver";
  }

  /** 球停稳后进入下一杆：相机回到球后方并朝向球洞 */
  function beginTurn(): void {
    const b = BallPhysics.ball;
    const distance = BallPhysics.distanceToHole();
    const surface = course.surfaceAt(b.x, b.z);

    clubId = suggestClub(distance, surface);
    UIManager.setClub(clubId);
    UIManager.setPower(0);
    UIManager.setHint("上半屏拖动转视角 · 下半屏按住下拉蓄力", true);

    aim.active = false;
    aim.power = 0;
    AimGuide.hide();
    SceneManager.ballMesh.scale.setScalar(1);
    ballHidden = false;

    // 球离洞很近时收起旗杆，避免挡住视线
    course.setFlagVisible(!(surface === "green" && distance < 4.5));
    CameraController.alignTo(yawTo(course.hole.x - b.x, course.hole.z - b.z), false);
    GameState.go(S.AIMING);
  }

  function selectClub(id: string): void {
    if (paused || !GameState.isAny(CLUB_SELECTABLE) || id === clubId) return;
    clubId = id;
    UIManager.setClub(clubId);
    AudioManager.play("ui");
    previewDirty = true;
  }

  function toggleView(): void {
    UIManager.setViewMode(CameraController.toggleMode());
    AudioManager.play("ui");
  }

  function toggleSound(): void {
    AudioManager.unlock();
    AudioManager.setMuted(!AudioManager.muted);
    UIManager.setMuted(AudioManager.muted);
    AudioManager.play("ui");
  }

  function onKey(action: string, arg?: string): void {
    if (action === "pause") {
      if (paused) setPaused(false);
      else setPaused(true);
      return;
    }
    if (paused) return;
    if (action === "sound") toggleSound();
    else if (action === "view") toggleView();
    else if (action === "club" && arg) selectClub(arg);
  }

  function setPaused(flag: boolean): void {
    if (paused === flag) return;
    if (flag && !isPlaying()) return; // 菜单 / 结算界面不暂停
    paused = flag;
    InputController.cancelAll();
    UIManager.setScreen("pause", flag);
    UIManager.setScreen("help", false);
    if (!flag) lastFrameTime = performance.now();
  }

  /* ---------- 击球手势 ---------- */

  /** 蓄力橡皮筋：复用同一个数据对象，每次拖动只改字段 */
  const aimOverlay: AimOverlayData = { sx: 0, sy: 0, cx: 0, cy: 0, power: 0 };

  function publishAimOverlay(): void {
    aimOverlay.sx = aim.sx;
    aimOverlay.sy = aim.sy;
    aimOverlay.cx = aim.cx;
    aimOverlay.cy = aim.cy;
    aimOverlay.power = aim.power;
    UIManager.setAimOverlay(aimOverlay);
  }

  function aimStart(x: number, y: number): void {
    aim.active = true;
    aim.sx = aim.cx = x;
    aim.sy = aim.cy = y;
    aim.baseYaw = CameraController.baseYaw; // 蓄力期间相机不转，基准方向固定
    aim.yaw = aim.baseYaw;
    aim.power = 0;
    previewDirty = true;
    AudioManager.unlock();
    GameState.go(S.CHARGING);
    UIManager.setHint("", false);
    publishAimOverlay();
  }

  function aimMove(x: number, y: number): void {
    if (!aim.active) return;
    aim.cx = x;
    aim.cy = y;
    const dx = x - aim.sx,
      dy = y - aim.sy;
    const length = Math.hypot(dx, dy);
    aim.power = clamp(length / InputController.maxPullPx(), 0, 1);
    // 击球方向 = 拖动方向的反方向（弹弓手感）；拖动太短时不做方向修正
    aim.yaw = aim.baseYaw + (length > 8 ? Math.atan2(-dx, dy) : 0);
    previewDirty = true;
    UIManager.setPower(aim.power);
    publishAimOverlay();
  }

  function aimEnd(): void {
    if (!aim.active) return;
    aim.active = false;
    UIManager.setAimOverlay(null);
    if (aim.power < Config.INPUT.minPullRatio) {
      // 拉得太短：视为取消
      AimGuide.hide();
      UIManager.setPower(0);
      UIManager.setHint("拉得太短，已取消 · 按住下拉蓄力", true);
      GameState.go(S.AIMING);
      return;
    }
    hit();
  }

  function aimCancel(): void {
    if (!aim.active) return;
    aim.active = false;
    aim.power = 0; // 与 HUD 保持一致，避免残留上一杆的力度
    UIManager.setAimOverlay(null);
    UIManager.setPower(0);
    AimGuide.hide();
    if (GameState.is(S.CHARGING)) {
      GameState.go(S.AIMING);
      UIManager.setHint("已取消 · 按住下拉蓄力", true);
    }
  }

  /** 挥杆：计杆、给球初速度、进入飞行 / 滚动状态 */
  function hit(): void {
    const club = getClub();
    strokes++;
    UIManager.setStrokes(strokes, totalStrokes());
    UIManager.setHint("", false);

    BallPhysics.hit(aim.yaw, aim.power, club);
    accumulator = 0;
    AimGuide.hide();

    const lofted = club.loftDeg > 0;
    AudioManager.play("swing", aim.power);
    AudioManager.play(lofted ? "hit" : "putt", aim.power);
    const b = BallPhysics.ball;
    burstHit(b.x, b.y, b.z, aim.power);

    GameState.go(lofted ? S.BALL_FLYING : S.BALL_ROLLING);
  }

  /* =========================================================
   * 物理事件 → 反馈与流程
   * ========================================================= */
  function handlePhysicsEvents(): void {
    const events = BallPhysics.events;
    const count = BallPhysics.eventCount;
    for (let i = 0; i < count; i++) {
      const e = events[i];
      switch (e.type) {
        case "land":
        case "bounce":
          onGroundHit(e);
          break;
        case "tree":
          AudioManager.play("tree");
          burstTree(e.x, e.y, e.z);
          break;
        case "lipOut":
          UIManager.toast("涮洞而出", "力气大了一点", "info", 1400);
          break;
        case "water":
          onPenalty("water");
          break;
        case "ob":
          onPenalty("ob");
          break;
        case "holed":
          onHoled();
          break;
        case "stopped":
          onBallStopped();
          break;
      }
    }
    BallPhysics.clearEvents();
  }

  /** 让游戏状态与球的物理状态保持一致（飞行 ⇄ 滚动） */
  function syncBallState(): void {
    const mode = BallPhysics.ball.mode;
    if (GameState.is(S.BALL_FLYING) && mode === "roll") GameState.go(S.BALL_ROLLING);
    else if (GameState.is(S.BALL_ROLLING) && mode === "air") GameState.go(S.BALL_FLYING);
  }

  function onGroundHit(e: PhysicsEvent): void {
    const R = P.ballRadius;
    const y = e.y - R;
    const strength = clamp(e.speed / 18, 0.15, 1);
    if (e.surface === "sand") AudioManager.play("sand", strength);
    else if (e.speed > 2) AudioManager.play("bounce", e.speed);
    burstGround(e.x, y, e.z, e.surface as SurfaceKey, strength);
    if (e.type === "land" && e.speed > 6) {
      Effects.ring(e.x, y + 0.08, e.z, 0xffffff, 1.6 + strength * 1.6, 0.45);
    }
  }

  /** 落水 / 出界：罚杆并回到上一杆的位置 */
  function onPenalty(kind: "water" | "ob"): void {
    GameState.go(S.PENALTY);
    strokes += Config.RULES.penaltyStrokes;
    UIManager.setStrokes(strokes, totalStrokes());

    const water = kind === "water";
    const b = BallPhysics.ball;
    UIManager.toast(
      water ? "落水！" : "出界！",
      "罚 " + Config.RULES.penaltyStrokes + " 杆 · 回到原位",
      "bad",
      2000,
    );
    UIManager.flash(water ? "rgba(90,190,255,0.55)" : "rgba(255,95,75,0.5)");

    if (water) {
      AudioManager.play("water");
      const y = course.waterLevel + 0.1;
      burstWater(b.x, y, b.z);
      Effects.ring(b.x, y - 0.04, b.z, 0xffffff, 4.2, 0.9);
      Effects.ring(b.x, y - 0.04, b.z, 0xbfe9ff, 2.6, 0.6);
      ballHidden = true;
    } else {
      AudioManager.play("ob");
      burstOb(b.x, b.y, b.z);
    }

    after(1.9, resumeAfterPenalty);
  }

  /** 罚杆动画结束后：球回到上一杆的位置并继续（杆数用尽则结束本洞） */
  function resumeAfterPenalty(): void {
    BallPhysics.resetToLastSafe();
    ballHidden = false;
    if (strokes >= Config.RULES.maxStrokesPerHole) finishHole(false);
    else beginTurn();
  }

  function onHoled(): void {
    GameState.go(S.HOLED);
    const h = course.hole;
    UIManager.toast(
      scoreTitle(strokes, course.def.par, true),
      "第 " + (holeIndex + 1) + " 洞 · " + strokes + " 杆",
      "good",
      2400,
    );
    UIManager.flash("rgba(255,255,255,0.5)");
    AudioManager.play("hole");
    Effects.ring(h.x, h.y + 0.08, h.z, 0xffe45c, 5, 0.9);
    Effects.ring(h.x, h.y + 0.08, h.z, 0xffffff, 3, 0.6);
    burstHole(h.x, h.y + 0.3, h.z);
    holeAnim.t = 0;
    holeAnim.fromX = ballPos.x;
    holeAnim.fromY = ballPos.y;
    holeAnim.fromZ = ballPos.z;
    holeAnimating = true;
    after(2.2, finishHoled);
  }

  function finishHoled(): void {
    finishHole(true);
  }

  function onBallStopped(): void {
    if (strokes >= Config.RULES.maxStrokesPerHole) {
      UIManager.toast("杆数用尽", "本洞按 " + strokes + " 杆计", "info", 2000);
      finishHole(false);
    } else {
      beginTurn();
    }
  }

  /** 本洞结束（进洞或达到杆数上限）：记录成绩并弹出单洞面板 */
  function finishHole(holed: boolean): void {
    const def = course.def;
    scores[holeIndex] = { name: def.name, par: def.par, strokes: strokes, holed: holed };
    UIManager.setStrokes(strokes, totalStrokes());
    UIManager.setHint("", false);
    aim.power = 0; // 本洞结束，力度条归零，避免残留上一杆的力度
    UIManager.setPower(0);
    GameState.go(S.HOLE_SUMMARY);
    UIManager.showHolePanel({
      index: holeIndex + 1,
      name: def.name,
      par: def.par,
      strokes: strokes,
      title: scoreTitle(strokes, def.par, holed),
      total: totalStrokes(),
      isLast: holeIndex === HOLES.length - 1,
    });
  }

  /** 进入下一洞；最后一洞则进入总结算 */
  function nextHole(): void {
    if (!GameState.is(S.HOLE_SUMMARY)) return;
    GameState.go(S.NEXT_HOLE);
    UIManager.setScreen("hole", false);
    if (holeIndex >= HOLES.length - 1) {
      gameOver();
      return;
    }
    UIManager.fade(true);
    after(0.3, enterNextHole);
  }

  /** 转场结束后：切到下一洞并开始新的一杆 */
  function enterNextHole(): void {
    loadHole(holeIndex + 1);
    beginTurn();
    UIManager.fade(false);
    UIManager.toast(
      "第 " + (holeIndex + 1) + " 洞",
      course.def.name + " · 标准杆 " + course.def.par,
      "info",
      2400,
    );
  }

  function gameOver(): void {
    GameState.go(S.GAME_OVER);
    const rows: { name: string; par: number; strokes: number; diff: number; tag: string }[] = [];
    let total = 0,
      parTotal = 0;
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      if (!s) continue;
      total += s.strokes;
      parTotal += s.par;
      rows.push({
        name: s.name,
        par: s.par,
        strokes: s.strokes,
        diff: s.strokes - s.par,
        tag: scoreTag(s.strokes, s.par, s.holed),
      });
    }
    const diff = total - parTotal;
    let bestText: string;
    if (bestTotal === null || total < bestTotal) {
      bestTotal = total;
      saveBest(total);
      bestText = "刷新个人最佳！";
    } else {
      bestText = "个人最佳：" + bestTotal + " 杆";
    }
    UIManager.showSummary({
      rows: rows,
      total: total,
      parTotal: parTotal,
      diff: diff,
      bestText: bestText,
    });
    AudioManager.play("fanfare");
  }

  /* ---------- 渲染基线 / 性能测试用的调试钩子 ---------- */

  /** 冻结 / 恢复主循环 */
  function freeze(flag: boolean): void {
    frozen = flag;
  }

  /** 把所有随时间累积的量复位到初始值 */
  function reset(): void {
    time = 0;
    accumulator = 0;
    hudTick = 0;
    clearTimers();
    SceneManager.resetMotion();
    AimGuide.resetMotion();
    CameraController.resetMotion();
    Effects.clear();
  }

  /** 以固定步长推进若干帧（不渲染） */
  function advance(steps: number, dt: number): void {
    for (let i = 0; i < steps; i++) update(dt);
  }

  /** 立即渲染一帧 */
  function renderNow(): void {
    SceneManager.render();
  }

  /** 供调试 / 自动化测试读取的状态快照 */
  function getSnapshot(): GameSnapshot {
    const b = BallPhysics.ball;
    return {
      state: GameState.current,
      hole: holeIndex + 1,
      par: course.def.par,
      strokes: strokes,
      total: totalStrokes(),
      club: clubId,
      power: aim.power,
      distance: BallPhysics.distanceToHole(),
      ball: { x: b.x, y: b.y, z: b.z, mode: b.mode },
      view: CameraController.mode,
      paused: paused,
    };
  }

  return {
    init: init,
    getSnapshot: getSnapshot,
    // 以下为内部函数，仅供调试 / 自动化测试使用
    _debug: {
      aim: aim,
      aimStart: aimStart,
      aimMove: aimMove,
      aimEnd: aimEnd,
      hit: hit,
      loadHole: loadHole,
      beginTurn: beginTurn,
      selectClub: selectClub,
      setPaused: setPaused,
      freeze: freeze,
      reset: reset,
      advance: advance,
      renderNow: renderNow,
      get course(): GameCourse {
        return course;
      },
    },
  };
})();
```

主循环、流程调度与计分。这个版本不含画质档位与帧率浮层的接线（Task 3 会整文件覆盖它），其余改动都在这里：主循环零临时对象、物理事件按 `eventCount` 消费、渲染走管线、`_debug` 钩子（`freeze` / `reset` / `advance` / `renderNow` / `aimStart` / `aimMove` / `aimEnd` / `selectClub`）。

**`apps/game/src/ui/text.ts`**（新增，SHA-256：`851b362da81de9eacc16797d98d4fd847b4e79c5f231273c0da2258345089182`）

```ts
/* =========================================================
 * 界面高频数值的文本表
 *     距离每帧更新、杆数偶尔变化，两者都走高频通道。
 *     预先把 0..999 的整数与「N m」拼好，运行时直接取表，
 *     不再为每次刷新拼接字符串（主循环零分配的一部分）。
 * ========================================================= */

const RANGE = 1000;
const INT_TEXT: string[] = [];
const DIST_TEXT: string[] = [];
for (let i = 0; i < RANGE; i++) {
  INT_TEXT.push(String(i));
  DIST_TEXT.push(i + " m");
}

/** 整数文本 */
export function intText(n: number): string {
  return n >= 0 && n < RANGE ? INT_TEXT[n] : String(n);
}

/** 距离文本；负数表示未知 */
export function distText(n: number): string {
  return n < 0 ? "—" : n < RANGE ? DIST_TEXT[n] : n + " m";
}
```

界面高频数值的文本表：0..999 的整数与 `N m` 预先拼好，HUD 刷新时直接取表，不再每次拼字符串。

**`apps/game/src/ui/components/hole-card.ts`**（覆盖，SHA-256：`680eebc815aba67ea6c6489bcc39ef4274a884c8d177796a1b8602d9eb67ee89`）

```ts
import { h } from "@sunny-golf/ui";
import type { Hot } from "../hot";
import type { UIStore } from "../store";
import { distText, intText } from "../text";

/** 数字变化时的小动画：重新加类名并强制回流，让动画从头播放 */
function bump(node: HTMLElement): void {
  node.classList.remove("animate-bump");
  void node.offsetWidth;
  node.classList.add("animate-bump");
}

function createStat(
  label: string,
  channel: "strokes" | "total" | "distance",
  hot: Hot,
): HTMLElement {
  const value = h(
    "b",
    {
      class: "text-[19px] leading-[1.15] font-extrabold tabular-nums short-landscape:text-[16px]",
      dataset: { stat: channel },
    },
    channel === "distance" ? "—" : "0",
  );
  let shown: number | null = null;
  hot.bind(channel, (next) => {
    const n = channel === "distance" ? Math.round(next) : next;
    if (shown === n) return;
    const first = shown === null;
    shown = n;
    if (channel === "distance") {
      value.textContent = distText(n);
      return;
    }
    value.textContent = intText(n);
    if (!first) bump(value);
  });
  return h(
    "div",
    null,
    h("small", { class: "block text-[10.5px] font-bold text-ink-soft" }, label),
    value,
  );
}

/** 左上角信息卡：洞号、标准杆、本洞 / 总计 / 距洞 */
export function createHoleCard(store: UIStore, hot: Hot): HTMLElement {
  const hole = h("span");
  const par = h("b", { class: "text-[14px] text-ink" });
  const el = h(
    "div",
    {
      class:
        "glass min-w-[150px] rounded-lg px-[14px] pt-2.5 pb-[9px] short-landscape:px-3 short-landscape:pt-[7px] short-landscape:pb-1.5",
      dataset: { slot: "hole-card" },
    },
    h(
      "div",
      {
        class:
          "flex items-baseline gap-2 text-[17px] font-extrabold tracking-[.02em] whitespace-nowrap",
      },
      hole,
      h("span", { class: "text-[12px] font-bold text-ink-soft" }, "标准杆 ", par),
    ),
    h(
      "div",
      { class: "mt-[5px] flex gap-[14px]" },
      createStat("本洞", "strokes", hot),
      createStat("总计", "total", hot),
      createStat("距洞", "distance", hot),
    ),
  );
  store.watch(
    (s) => s.hole,
    (info) => {
      hole.textContent = `第 ${info.index} 洞`;
      par.textContent = String(info.par);
    },
  );
  return el;
}
```

距离与杆数改用 `distText()` / `intText()`。相对 HEAD 只有三处改动（新增一行 import 与两行替换）。

**`packages/core/src/physics.ts`**（覆盖，SHA-256：`dca05766c40caae3c022712ef692965ad6c2ae78617137c52bd4f18478010102`）

```ts
import { PHYSICS, PREVIEW, SURFACES, surfaceParams } from "./config";
import type {
  BallBody,
  BallMode,
  Club,
  CourseModel,
  EventSink,
  Physics,
  PhysicsEvent,
  PhysicsEventType,
  Preview,
  SurfaceKey,
  SurfaceParams,
  Vec3Target,
} from "./types";
import { clamp, DEG } from "./utils";

/** 创建一个独立的物理实例：球、预览、事件队列都属于这个实例 */
export function createPhysics(): Physics {
  const P = PHYSICS;
  const R = P.ballRadius;
  let course: CourseModel | null = null;

  function requireCourse(): CourseModel {
    if (!course) throw new Error("物理实例尚未设置球场"); // alloc-ok: 仅在未设置球场的异常路径上分配
    return course;
  }

  /** 读取球的当前模式。单独取一次，避免被循环条件的类型收窄影响后续比较。 */
  function modeOf(s: BallBody): BallMode {
    return s.mode;
  }

  /** 球状态。mode: 'rest' 静止 | 'air' 飞行 | 'roll' 滚动 | 'dead' 已终止（进洞 / 落水 / 出界） */
  function createBody(): BallBody {
    return {
      x: 0,
      y: 0,
      z: 0, // 当前位置
      px: 0,
      py: 0,
      pz: 0, // 上一步位置（渲染插值用）
      vx: 0,
      vy: 0,
      vz: 0, // 速度
      mode: "rest",
      time: 0, // 本次击球已模拟的时间
      restTimer: 0, // 低速持续时间
      bounces: 0, // 已弹跳次数
      landed: false, // 是否已经落地过
      cupPass: false, // 本次经过洞口是否已"涮洞"
      inCanopy: false,
      rollKeep: 1, // 球杆的落地保留系数
      result: "", // 结束原因：stopped / holed / water / ob
    };
  }

  const ball = createBody();
  const ghost = createBody();
  const lastSafe = { x: 0, y: 0, z: 0 }; // 上一杆的位置（罚杆后回到这里）
  // 事件对象池：events 里前 eventCount 项是尚未消费的事件；对象只增不删，稳态下零分配
  const events: PhysicsEvent[] = [];
  for (let i = 0; i < 16; i++) {
    events.push({ type: "stopped", x: 0, y: 0, z: 0, surface: "", speed: 0 });
  }
  let eventCount = 0;
  const sink: EventSink = {
    push(event: PhysicsEvent): void {
      events[eventCount++] = event;
    },
  };

  /** 瞄准预览的结果（复用的缓冲区，避免每帧分配） */
  const preview: Preview = {
    count: 0,
    points: new Float32Array(PREVIEW.maxPoints * 3),
    landingIndex: -1, // 首次落地点在 points 中的索引（推杆为 -1）
    x: 0,
    y: 0,
    z: 0, // 预测的最终位置
    result: "",
  };

  function setCourse(c: CourseModel): void {
    course = c;
  }

  function emit(
    out: EventSink | null,
    type: PhysicsEventType,
    s: BallBody,
    surface = "",
    speed = 0,
  ): void {
    if (!out) return; // 预览路径不需要事件
    let e = events[eventCount];
    if (!e) {
      e = { type: type, x: 0, y: 0, z: 0, surface: "", speed: 0 };
      events.push(e);
    }
    e.type = type;
    e.x = s.x;
    e.y = s.y;
    e.z = s.z;
    e.surface = surface || "";
    e.speed = speed || 0;
    out.push(e);
  }

  /** 按球杆、方向、力度给球赋初速度 */
  function launchInto(
    s: BallBody,
    yaw: number,
    power: number,
    club: Club,
    surfaceKey: SurfaceKey,
  ): void {
    const surface = surfaceParams(surfaceKey);
    const speed = club.maxSpeed * clamp(power, 0, 1) * surface.powerFactor;
    const loft = club.loftDeg * DEG;
    const horiz = Math.cos(loft) * speed;
    s.vx = Math.sin(yaw) * horiz;
    s.vz = -Math.cos(yaw) * horiz;
    s.vy = Math.sin(loft) * speed;
    s.mode = club.loftDeg > 0 ? "air" : "roll";
    s.time = 0;
    s.restTimer = 0;
    s.bounces = 0;
    s.cupPass = false;
    s.inCanopy = false;
    s.landed = s.mode === "roll";
    s.rollKeep = club.rollKeep;
    s.result = "";
  }

  /**
   * 积分时取地面参数：水面与界外没有专属参数，与 1.0 一致按长草处理。
   * （击球时走 config 的 surfaceParams，未知地面按球道处理。）
   */
  function surfaceFor(key: SurfaceKey): SurfaceParams {
    if (key === "green") return SURFACES.green;
    if (key === "fairway") return SURFACES.fairway;
    if (key === "sand") return SURFACES.sand;
    return SURFACES.rough;
  }

  /** 树木碰撞：树干是竖直圆柱（反弹），树冠是球体（减速并向外推） */
  function collideTrees(s: BallBody, dt: number, out: EventSink | null): void {
    const trees = requireCourse().trees;
    if (!trees || !trees.length) return;
    let inAny = false;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const dx = s.x - t.x;
      const dz = s.z - t.z;
      const d2 = dx * dx + dz * dz;
      const reach = Math.max(t.canopyR, t.trunkR + R);
      if (d2 > reach * reach) continue;

      if (s.y - R < t.trunkH) {
        const rr = t.trunkR + R;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 1e-4;
          const nx = dx / d;
          const nz = dz / d;
          s.x = t.x + nx * rr; // 推出树干
          s.z = t.z + nz * rr;
          const vn = s.vx * nx + s.vz * nz;
          if (vn < 0) {
            s.vx -= (1 + P.treeRestitution) * vn * nx;
            s.vz -= (1 + P.treeRestitution) * vn * nz;
            emit(out, "tree", s, "", -vn);
          }
          continue;
        }
      }

      const dy = s.y - t.canopyY;
      const d3sq = d2 + dy * dy;
      if (d3sq < t.canopyR * t.canopyR) {
        const f = Math.exp(-P.canopyDrag * dt);
        s.vx *= f;
        s.vy *= f;
        s.vz *= f;
        const d3 = Math.sqrt(d3sq) || 1e-4;
        const push = (P.canopyPush * dt) / d3;
        s.vx += dx * push;
        s.vz += dz * push;
        if (!s.inCanopy) emit(out, "tree", s, "", 1);
        inAny = true;
      }
    }
    s.inCanopy = inAny;
  }

  /** 进洞判定：球心在洞杯半径内且速度足够低 */
  function tryHole(s: BallBody, out: EventSink | null, fromAir: boolean): boolean {
    const h = requireCourse().hole;
    const dx = s.x - h.x;
    const dz = s.z - h.z;
    const r = P.holeRadius;
    if (dx * dx + dz * dz > r * r) {
      s.cupPass = false;
      return false;
    }
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    if (speed <= P.holeCaptureSpeed * (fromAir ? 1.6 : 1)) {
      s.mode = "dead";
      s.result = "holed";
      s.vx = 0;
      s.vy = 0;
      s.vz = 0;
      emit(out, "holed", s);
      return true;
    }
    if (!s.cupPass) {
      // 太快：涮洞而出，损失一点速度
      s.cupPass = true;
      s.vx *= 0.82;
      s.vz *= 0.82;
      if (!fromAir) emit(out, "lipOut", s);
    }
    return false;
  }

  /**
   * 推进一步。这是整个物理的核心：飞行 / 弹跳 / 滚动 / 落水 / 出界 / 进洞都在这里。
   * s: 球状态；out: 事件收集器
   */
  function integrate(s: BallBody, dt: number, out: EventSink | null): void {
    const c = requireCourse();
    s.px = s.x;
    s.py = s.y;
    s.pz = s.z;
    s.time += dt;

    if (s.mode === "air") {
      /* ----- 飞行：重力 + 空气阻力 ----- */
      const speed = Math.hypot(s.vx, s.vy, s.vz);
      const k = P.airDrag * speed * dt;
      s.vx -= s.vx * k;
      s.vy -= P.gravity * dt + s.vy * k;
      s.vz -= s.vz * k;

      collideTrees(s, dt, out);

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const surf = c.surfaceAt(s.x, s.z);
      if (surf === "water" && s.y - R <= c.waterLevel) {
        s.y = c.waterLevel + R;
        s.mode = "dead";
        s.result = "water";
        emit(out, "water", s);
        return;
      }

      const ground = c.heightAt(s.x, s.z) + R;
      if (s.y <= ground) {
        s.y = ground;
        if (surf === "ob") {
          s.mode = "dead";
          s.result = "ob";
          emit(out, "ob", s);
          return;
        }
        if (tryHole(s, out, true)) return;

        // 用地面法线把速度分解为法向 / 切向
        const g = c.gradientAt(s.x, s.z);
        const inv = 1 / Math.hypot(g.x, 1, g.z);
        const nx = -g.x * inv;
        const ny = inv;
        const nz = -g.z * inv;
        const vn = s.vx * nx + s.vy * ny + s.vz * nz;
        const tx = s.vx - vn * nx;
        const ty = s.vy - vn * ny;
        const tz = s.vz - vn * nz;

        const S = surfaceFor(surf);
        const keep = S.landingKeep * s.rollKeep; // 落地时损失的切向速度

        if (vn < -P.bounceMinNormalSpeed && s.bounces < P.maxBounces) {
          /* ----- 弹跳 ----- */
          const e = S.restitution;
          s.vx = tx * keep - vn * e * nx;
          s.vy = ty * keep - vn * e * ny;
          s.vz = tz * keep - vn * e * nz;
          s.bounces++;
          if (!s.landed) {
            s.landed = true;
            emit(out, "land", s, surf, -vn);
          } else {
            emit(out, "bounce", s, surf, -vn);
          }
        } else {
          /* ----- 不再弹起，转为滚动 ----- */
          s.vx = tx * keep;
          s.vy = ty * keep;
          s.vz = tz * keep;
          if (!s.landed) {
            s.landed = true;
            emit(out, "land", s, surf, -vn);
          }
          s.mode = "roll";
        }
      }
      return;
    }

    if (s.mode === "roll") {
      /* ----- 滚动：坡度加速 + 滚动阻力 ----- */
      const surf = c.surfaceAt(s.x, s.z);
      if (surf === "water") {
        s.mode = "dead";
        s.result = "water";
        emit(out, "water", s);
        return;
      }
      if (surf === "ob") {
        s.mode = "dead";
        s.result = "ob";
        emit(out, "ob", s);
        return;
      }
      const S = surfaceFor(surf);

      const g = c.gradientAt(s.x, s.z);
      const acc = P.gravity * P.slopeFactor;
      s.vx -= acc * g.x * dt;
      s.vz -= acc * g.z * dt;

      // 洞口对慢球有"吸入"作用（让擦边球更容易进洞）
      const h = c.hole;
      const hx = h.x - s.x;
      const hz = h.z - s.z;
      const hd = Math.hypot(hx, hz);
      if (
        hd < P.holeRadius * 1.35 &&
        hd > 1e-4 &&
        Math.hypot(s.vx, s.vz) < P.holeCaptureSpeed * 0.6
      ) {
        const pull = (P.holeRimPull * dt) / hd;
        s.vx += hx * pull;
        s.vz += hz * pull;
      }

      let speed = Math.hypot(s.vx, s.vz);
      if (speed > 0) {
        const dec = (S.rollingDecel + S.rollingDrag * speed) * dt;
        const next = speed > dec ? speed - dec : 0;
        s.vx *= next / speed;
        s.vz *= next / speed;
        speed = next;
      }

      collideTrees(s, dt, out);

      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.y = c.heightAt(s.x, s.z) + R;

      if (tryHole(s, out, false)) return;

      if (speed < P.stopSpeed) {
        s.restTimer += dt;
        if (s.restTimer >= P.stopDelay) {
          s.vx = 0;
          s.vy = 0;
          s.vz = 0;
          s.mode = "rest";
          s.result = "stopped";
          emit(out, "stopped", s, surf);
          return;
        }
      } else {
        s.restTimer = 0;
      }

      if (s.time > P.maxShotTime) {
        // 兜底：极端情况下强制停下
        s.vx = 0;
        s.vy = 0;
        s.vz = 0;
        s.mode = "rest";
        s.result = "stopped";
        emit(out, "stopped", s, surf);
      }
    }
  }

  /* ---------- 对外接口 ---------- */

  /** 把球静止地放在 (x, z) 上（发球台 / 罚杆复位） */
  function place(x: number, z: number): void {
    const c = requireCourse();
    ball.x = ball.px = lastSafe.x = x;
    ball.z = ball.pz = lastSafe.z = z;
    ball.y = ball.py = lastSafe.y = c.heightAt(x, z) + R;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.mode = "rest";
    ball.result = "";
    clearEvents();
  }

  /** 罚杆后回到上一杆的位置 */
  function resetToLastSafe(): void {
    ball.x = ball.px = lastSafe.x;
    ball.y = ball.py = lastSafe.y;
    ball.z = ball.pz = lastSafe.z;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.mode = "rest";
    ball.result = "";
    clearEvents();
  }

  /** 击球：记录安全位置并给球赋初速度 */
  function hit(yaw: number, power: number, club: Club): void {
    const c = requireCourse();
    lastSafe.x = ball.x;
    lastSafe.y = ball.y;
    lastSafe.z = ball.z;
    launchInto(ball, yaw, power, club, c.surfaceAt(ball.x, ball.z));
    ball.px = ball.x;
    ball.py = ball.y;
    ball.pz = ball.z;
    clearEvents();
  }

  /** 推进一个固定步长 */
  function step(dt: number): void {
    if (ball.mode !== "air" && ball.mode !== "roll") return;
    integrate(ball, dt, sink);
  }

  /** 渲染插值位置：alpha ∈ [0,1) 表示当前帧落在上一步与这一步之间的位置 */
  function getRenderPosition<T extends Vec3Target>(alpha: number, target: T): T {
    target.set(
      ball.px + (ball.x - ball.px) * alpha,
      ball.py + (ball.y - ball.py) * alpha,
      ball.pz + (ball.z - ball.pz) * alpha,
    );
    return target;
  }

  /**
   * 瞄准预览：从当前球位出发，用同一套积分器把这一杆完整模拟一遍，
   * 返回轨迹采样点、首次落点、最终停球点。不会影响真实的球。
   */
  function simulate(yaw: number, power: number, club: Club): Preview {
    const c = requireCourse();
    const dt = P.fixedTimeStep;
    const pts = preview.points;
    const maxPoints = PREVIEW.maxPoints;
    ghost.x = ball.x;
    ghost.y = ball.y;
    ghost.z = ball.z;
    launchInto(ghost, yaw, power, club, c.surfaceAt(ball.x, ball.z));

    let n = 1;
    pts[0] = ghost.x;
    pts[1] = ghost.y;
    pts[2] = ghost.z;
    preview.landingIndex = -1;

    const maxSteps = Math.ceil(P.maxShotTime / dt) + 4;
    for (let i = 0; i < maxSteps && (ghost.mode === "air" || ghost.mode === "roll"); i++) {
      integrate(ghost, dt, null);
      const justLanded = ghost.landed && preview.landingIndex < 0;
      if (justLanded) preview.landingIndex = n;
      const mode = modeOf(ghost);
      if (justLanded || i % PREVIEW.sampleEvery === 0 || mode === "rest" || mode === "dead") {
        if (n < maxPoints) {
          pts[n * 3] = ghost.x;
          pts[n * 3 + 1] = ghost.y;
          pts[n * 3 + 2] = ghost.z;
          n++;
        }
      }
    }
    // 落水 / 出界时没有"落地"事件，把终点当作落点
    if (preview.landingIndex < 0 && (ghost.result === "water" || ghost.result === "ob")) {
      preview.landingIndex = n - 1;
    }
    preview.count = n;
    preview.x = ghost.x;
    preview.y = ghost.y;
    preview.z = ghost.z;
    preview.result = ghost.result;
    return preview;
  }

  function distanceToHole(): number {
    const h = requireCourse().hole;
    return Math.hypot(h.x - ball.x, h.z - ball.z);
  }

  /** 消费完事件后调用：事件对象留在池里等待复用 */
  function clearEvents(): void {
    eventCount = 0;
  }

  const api: Physics = {
    ball: ball,
    events: events,
    get eventCount(): number {
      return eventCount;
    },
    clearEvents: clearEvents,
    setCourse: setCourse,
    place: place,
    resetToLastSafe: resetToLastSafe,
    hit: hit,
    step: step,
    simulate: simulate,
    getRenderPosition: getRenderPosition,
    distanceToHole: distanceToHole,
  };
  return api;
}
```

物理事件改成对象池：`events` 里前 `eventCount` 项是尚未消费的事件，对象只增不删；预览模拟传 `null`，不再需要空收集器。数值行为不变（`test:parity` 逐位通过）。

**`packages/core/src/types.ts`**（覆盖，SHA-256：`3097ea7d251c9416917043f72b90c95daa11bdd8f3673faca1fd24d711e55e65`）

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
  /** 事件对象池：只有前 eventCount 项是尚未消费的事件，对象由物理实例复用 */
  events: readonly PhysicsEvent[];
  /** 尚未消费的事件数 */
  eventCount: number;
  /** 消费完事件后调用 */
  clearEvents(): void;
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

`Physics` 接口跟着事件池调整：`events` 变成只读数组，新增 `eventCount` 与 `clearEvents()`。

**`apps/game/tests/render-baseline.ts`**（新增，SHA-256：`eabaee16164c0d3e0c14df90f8828e962f29e1a2442ca15314c666bc3a56391e`）

```ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";

/**
 * 渲染基线：冻结主循环 → 复位 → 固定步长推进 → 渲染一帧 → 与 tests/baselines/*.png 逐像素比较。
 *
 *   bun run tests/render-baseline.ts  校验（CI 用）
 *
 * 三个用例都是 1.0 的黄金画面，只能由 render-golden.ts 从 legacy/golf.html 生成；
 * 这里拒绝覆盖它们（加 --force 才允许）。
 *
 * 判定：单通道差 > 8 的像素不超过总像素的 0.1%，且最大差不超过 64。
 * 只在软件渲染（SwiftShader）下做像素比对；其他渲染器默认跳过，
 * 加 RENDER_BASELINE_STRICT=1 强制比对。
 */

// window.SunnyGolf 的类型由 src/main.ts 的 declare global 提供，这里不要重复声明

const VIEWPORT = { width: 640, height: 768 };
const SIGNIFICANT = 8;
const MAX_BAD_RATIO = 0.001;
const MAX_DIFF = 64;

interface Case {
  name: string;
  query: string;
  steps: number;
  /** 1.0 的黄金画面：只能由 render-golden.ts 生成 */
  golden: boolean;
}

const CASES: Case[] = [
  { name: "menu-120", query: "post=off&scale=1&auto=0", steps: 120, golden: true },
  { name: "menu-600", query: "post=off&scale=1&auto=0", steps: 600, golden: true },
  { name: "menu-1800", query: "post=off&scale=1&auto=0", steps: 1800, golden: true },
];

const update = process.argv.includes("--update");
const force = process.argv.includes("--force");
const strict = process.env.RENDER_BASELINE_STRICT === "1";
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? new Set(onlyArg.slice("--only=".length).split(",").filter(Boolean)) : null;
const baseDir = join(import.meta.dir, "baselines");
const distUrl = pathToFileURL(join(import.meta.dir, "..", "dist", "index.html")).href;

const browser = await chromium.launch();
let failed = false;
let written = 0;

async function openPage(query: string): Promise<{ page: Page; problems: string[] }> {
  const page = await browser.newPage({ viewport: VIEWPORT, hasTouch: true });
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/GL Driver Message|\[\.WebGL-/.test(m.text())) return;
    problems.push("console: " + m.text());
  });
  await page.goto(distUrl + "?" + query);
  await page.waitForFunction(
    () => {
      const G = window.SunnyGolf;
      return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
    },
    null,
    { timeout: 30000 },
  );
  return { page, problems };
}

function rendererName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const gl = window.SunnyGolf.SceneManager.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  });
}

function capture(page: Page, steps: number) {
  return page.evaluate((steps: number) => {
    const G = window.SunnyGolf;
    const d = G.Game._debug;
    d.freeze(true);
    d.reset();
    d.advance(steps, 1 / 60);
    d.renderNow();
    const canvas = G.SceneManager.renderer.domElement;
    return {
      png: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
      calls: G.SceneManager.renderer.info.render.calls,
    };
  }, steps);
}

function compare(page: Page, steps: number, baselineB64: string) {
  return page.evaluate(
    async (args: { steps: number; baselineB64: string; significant: number }) => {
      const G = window.SunnyGolf;
      const d = G.Game._debug;
      const canvas = G.SceneManager.renderer.domElement;
      // 先把基线图解码好；之后的复位、推进、渲染、读像素必须在同一个同步块里完成
      const img = new Image();
      img.src = "data:image/png;base64," + args.baselineB64;
      await img.decode();
      d.freeze(true);
      d.reset();
      d.advance(args.steps, 1 / 60);
      d.renderNow();
      const t = document.createElement("canvas");
      t.width = canvas.width;
      t.height = canvas.height;
      const ctx = t.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
      ctx.drawImage(img, 0, 0);
      const base = ctx.getImageData(0, 0, t.width, t.height).data;
      ctx.drawImage(canvas, 0, 0);
      const cur = ctx.getImageData(0, 0, t.width, t.height).data;
      let maxDiff = 0;
      let bad = 0;
      const total = t.width * t.height;
      for (let i = 0; i < total * 4; i += 4) {
        const diff = Math.max(
          Math.abs(base[i] - cur[i]),
          Math.abs(base[i + 1] - cur[i + 1]),
          Math.abs(base[i + 2] - cur[i + 2]),
        );
        if (diff > maxDiff) maxDiff = diff;
        if (diff > args.significant) bad++;
      }
      return {
        width: t.width,
        height: t.height,
        baseWidth: img.naturalWidth,
        baseHeight: img.naturalHeight,
        total,
        maxDiff,
        bad,
      };
    },
    { steps, baselineB64, significant: SIGNIFICANT },
  );
}

if (update) mkdirSync(baseDir, { recursive: true });

let renderer = "";
for (const c of CASES) {
  const { page, problems } = await openPage(c.query);
  if (!renderer) renderer = await rendererName(page);
  const file = join(baseDir, c.name + ".png");
  const write = update && (only === null || only.has(c.name));

  if (write && c.golden && !force) {
    console.error(
      c.name + " 是 1.0 黄金基线，只能由 render-golden.ts 生成；确实要覆盖请加 --force",
    );
    failed = true;
  } else if (write) {
    const shot = await capture(page, c.steps);
    writeFileSync(file, Buffer.from(shot.png.slice(shot.png.indexOf(",") + 1), "base64"));
    written++;
    console.log(
      "updated " + c.name + " " + shot.width + "x" + shot.height + " calls=" + shot.calls,
    );
  } else if (!/SwiftShader/i.test(renderer) && !strict) {
    console.log("skip " + c.name + "（渲染器不是 SwiftShader：" + renderer + "）");
  } else if (!existsSync(file)) {
    console.error("缺少基线 " + file + "，先运行：bun run tests/render-golden.ts");
    failed = true;
  } else {
    const r = await compare(page, c.steps, readFileSync(file).toString("base64"));
    const sizeOk = r.baseWidth === r.width && r.baseHeight === r.height;
    const ratio = r.bad / r.total;
    const ok = sizeOk && ratio <= MAX_BAD_RATIO && r.maxDiff <= MAX_DIFF;
    console.log(
      (ok ? "ok   " : "FAIL ") +
        c.name +
        " maxDiff=" +
        r.maxDiff +
        " bad=" +
        r.bad +
        "/" +
        r.total +
        (sizeOk
          ? ""
          : " 尺寸不一致 " + r.baseWidth + "x" + r.baseHeight + " vs " + r.width + "x" + r.height),
    );
    if (!ok) failed = true;
  }

  if (problems.length) {
    failed = true;
    console.error(c.name + " 页面报错：\n" + problems.join("\n"));
  }
  await page.close();
}

await browser.close();
if (failed) process.exit(1);
console.log(written > 0 ? "render baselines updated (" + written + ")" : "render baseline ok");
```

三个黄金用例的渲染基线：冻结主循环 → 复位 → 固定步长推进 → 渲染一帧 → 与 `tests/baselines/*.png` 逐像素比较。判定：单通道差 > 8 的像素不超过 0.1%，最大差不超过 64。1.0 的黄金基线只能由 `render-golden.ts` 生成，这里拒绝覆盖（除非加 `--force`）。只在软件渲染（SwiftShader）下比对，其他渲染器默认跳过。

**`apps/game/tests/hot-alloc.ts`**（新增，SHA-256：`aff87ddcc0ea46d136f58de50a4c1545e34233f71f8b9343d09d288fcc67fea7`）

```ts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

/**
 * 热路径零分配检查
 *
 *   1. 静态扫描：源码里的分配写法（new / 闭包 / 对象与数组字面量 / 模板字符串 / 展开 / 数组方法 / clone），
 *      按"所在函数"归类；
 *   2. 动态统计：在无头浏览器里用精确覆盖率（CDP Profiler.startPreciseCoverage）记录
 *      稳态帧（菜单、瞄准、蓄力、飞行）里真正被调用过的函数；
 *   3. 求交集：被调用过的函数里出现分配写法即失败。
 *
 * 判定范围：
 *   · 稳态窗口（菜单、瞄准、蓄力）：全部扫描目录都参与判定；
 *   · 飞行窗口：物理与渲染模块参与判定；界面（apps/game/src/ui、packages/ui）是事件驱动的
 *     DOM 操作，不参与判定；
 *   · audio.ts 整个文件不参与判定：Web Audio 节点本身就在分配。
 * 事件驱动、确实要分配的个别位置，在该行加 "// alloc-ok: 原因" 显式豁免。
 *
 * 需要未压缩构建（保留函数名与模块注释）：bun run test:hot 会先构建到 dist-hot/。
 * 局限：看不见库内部在调用里的分配（例如 three 的 lookAt、invert），
 * 那部分靠人工审查。
 *
 *   bun run tests/hot-alloc.ts             判定
 *   bun run tests/hot-alloc.ts -- --verbose 另外列出不参与判定的命中项
 */

// window.SunnyGolf 的类型由 src/main.ts 的 declare global 提供，这里不要重复声明

const ROOT = join(import.meta.dir, "..", "..", "..");
const SCAN_DIRS = ["apps/game/src", "packages/core/src", "packages/ui/src"];
const IGNORED_FILES = ["apps/game/src/audio.ts"];
const FLIGHT_IGNORED = [/^apps\/game\/src\/ui\//, /^packages\/ui\//];
const STEADY_WINDOWS = ["menu", "aim", "charge"];
/** 正向对照：这些函数必须出现在对应窗口的执行集合里，否则说明采样或映射失效 */
const REQUIRED: Array<{ window: string; key: string }> = [
  { window: "menu", key: "apps/game/src/game.ts::update" },
  { window: "aim", key: "apps/game/src/game.ts::update" },
  { window: "charge", key: "apps/game/src/game.ts::update" },
  { window: "flight", key: "packages/core/src/physics.ts::integrate" },
];
const BUNDLE = join(import.meta.dir, "..", "dist-hot", "index.html");
const verbose = process.argv.includes("--verbose");

type Site = { file: string; line: number; fn: string; kind: string; text: string };

const KEYWORDS = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "return",
  "function",
  "do",
  "else",
  "try",
  "typeof",
  "new",
  "delete",
  "void",
  "await",
  "yield",
  "get",
  "set",
  "constructor",
]);

const PATTERNS: Array<[string, RegExp]> = [
  ["new", /\bnew\s+[A-Za-z_$]/],
  ["closure", /=>|\bfunction\b/],
  ["template", /\x60/],
  ["object", /(?:=|\breturn|\(|,|\?)\s*\{\s*(?:[A-Za-z_$"'\[]|$)/],
  ["array", /(?:=|\breturn|\(|,|\?)\s*\[\s*(?:[^\]]|$)/],
  ["spread", /\.\.\./],
  [
    "array-op",
    /\.(?:map|filter|slice|concat|split|flatMap|reduce|forEach|find|some|every|keys|values|entries)\s*\(|Object\.(?:keys|values|entries|assign|fromEntries)\s*\(/,
  ],
  ["clone", /\.clone\s*\(/],
];

function listTs(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listTs(p));
    else if (name.endsWith(".ts") && !name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

interface LineState {
  block: boolean;
  template: boolean;
}

/** 去掉注释；跨行的块注释与模板字符串用状态位跟踪 */
function analyzeLine(raw: string, state: LineState): { code: string; skeleton: string } {
  let s = raw;
  if (state.block) {
    const end = s.indexOf("*/");
    if (end < 0) return { code: "", skeleton: "" };
    s = s.slice(end + 2);
    state.block = false;
  }
  const open = s.indexOf("/*");
  if (open >= 0) {
    const end = s.indexOf("*/", open + 2);
    if (end < 0) {
      state.block = true;
      s = s.slice(0, open);
    } else {
      s = s.slice(0, open) + s.slice(end + 2);
    }
  }
  if (state.template) {
    const end = s.indexOf("\x60");
    if (end < 0) return { code: "", skeleton: "" };
    s = s.slice(end + 1);
    state.template = false;
  }
  let code = s;
  const first = code.indexOf("\x60");
  if (first >= 0) {
    const count = (code.match(/(?<!\\)\x60/g) || []).length;
    if (count % 2 === 1) {
      state.template = true;
      code = code.slice(0, first);
    }
  }
  const line = code.indexOf("//");
  if (line >= 0 && !/https?:\/\//.test(code.slice(Math.max(0, line - 6), line + 2))) {
    code = code.slice(0, line);
  }
  const skeleton = code
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/\x60(?:\\.|[^\x60\\])*\x60/g, "\x60\x60");
  return { code, skeleton };
}

function countChar(text: string, ch: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) if (text[i] === ch) n++;
  return n;
}

/** 这一行是不是函数头；是则返回函数名 */
function matchHeader(skeleton: string): string | null {
  let m =
    /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/.exec(
      skeleton,
    );
  if (m) return m[1];
  m =
    /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b|\(|[A-Za-z_$][\w$]*\s*=>)/.exec(
      skeleton,
    );
  if (m && (/=>/.test(skeleton) || /\bfunction\b/.test(skeleton) || /\(\s*$/.test(skeleton))) {
    return m[1];
  }
  m =
    /^\s+([A-Za-z_$][\w$.]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]*)?=>\s*\{?\s*$/.exec(
      skeleton,
    );
  if (m) return m[1];
  m = /^\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::[^{]*)?\{\s*$/.exec(skeleton);
  if (m && !KEYWORDS.has(m[1])) return m[1];
  m = /^\s+([A-Za-z_$][\w$]*)\s*\(\s*$/.exec(skeleton);
  if (m && !KEYWORDS.has(m[1])) return m[1];
  m = /^\s+([A-Za-z_$][\w$]*)\s*:\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>)/.exec(skeleton);
  if (m) return m[1];
  return null;
}

function scan(file: string): Site[] {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const state: LineState = { block: false, template: false };
  const stack: Array<{ name: string; depth: number }> = [];
  const sites: Site[] = [];
  let depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const { code, skeleton } = analyzeLine(raw, state);
    const before = depth;
    while (stack.length > 0 && stack[stack.length - 1].depth > before) stack.pop();
    const opens = countChar(skeleton, "{") - countChar(skeleton, "}");
    depth = before + opens;
    const header = matchHeader(skeleton);
    if (header) {
      if (opens > 0) stack.push({ name: header, depth });
      continue;
    }
    if (/alloc-ok/.test(raw)) continue;
    if (/^\s*\)\s*(?::[^{]*)?=>\s*\{?\s*$/.test(skeleton)) continue;
    if (code.trim() === "") continue;
    const fn = stack.length > 0 ? stack[stack.length - 1].name : "(top)";
    for (const [kind, re] of PATTERNS) {
      if (re.test(code)) {
        sites.push({
          file: relative(ROOT, file).replace(/\\/g, "/"),
          line: i + 1,
          fn,
          kind,
          text: code.trim().slice(0, 110),
        });
      }
    }
  }
  return sites;
}

/* ---------- 产物：内联模块脚本的偏移 → 源文件 ---------- */

const html = readFileSync(BUNDLE, "utf8");
const inline = /<script type="module"[^>]*>([\s\S]*?)<\/script>/.exec(html);
if (!inline) throw new Error("dist-hot/index.html 里找不到内联的模块脚本");
const source = inline[1];
const lineStarts: number[] = [0];
for (let i = 0; i < source.length; i++) {
  if (source.charCodeAt(i) === 10) lineStarts.push(i + 1);
}
/** 未压缩产物里每个模块前有一行 "// 路径" 注释 */
const fileAt: string[] = [];
let currentFile = "";
let markers = 0;
for (const line of source.split(/\r?\n/)) {
  const m = /^\/\/ (\S+)$/.exec(line);
  if (m) {
    const p = m[1];
    if (/^(?:\.\.\/)+packages\//.test(p)) currentFile = p.replace(/^(?:\.\.\/)+/, "");
    else if (p.startsWith("src/")) currentFile = "apps/game/" + p;
    else currentFile = "";
    if (currentFile !== "") markers++;
  }
  fileAt.push(currentFile);
}
if (markers < 20) {
  console.error("产物里只找到 " + markers + " 个模块注释，无法把采样结果映射回源文件");
  process.exit(1);
}

function lineOf(offset: number): number {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/* ---------- 静态扫描 ---------- */

const files = SCAN_DIRS.map((d) => join(ROOT, d)).flatMap(listTs);
const sites = files.flatMap(scan);

/* ---------- 动态统计：每个窗口里被调用过的函数 ---------- */

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 768 }, hasTouch: true });
const problems: string[] = [];
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
const client = await page.context().newCDPSession(page);
await client.send("Profiler.enable");
await client.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
await page.goto(pathToFileURL(BUNDLE).href);
await page.waitForFunction(
  () => {
    const G = window.SunnyGolf;
    return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
  },
  null,
  { timeout: 30000 },
);
await client.send("Profiler.takePreciseCoverage"); // 清零：丢弃加载阶段的计数

const executed = new Map<string, Set<string>>();

async function sampleWindow(label: string, fn: () => unknown): Promise<void> {
  // 先清零：窗口之间发生的事（点击开始、切换球洞等）不算进这个窗口
  await client.send("Profiler.takePreciseCoverage");
  const info = await page.evaluate(fn);
  const { result } = await client.send("Profiler.takePreciseCoverage");
  const keys = new Set<string>();
  let calls = 0;
  for (const script of result) {
    if (!script.url.endsWith("index.html")) continue;
    for (const f of script.functions) {
      let range = f.ranges[0];
      for (const r of f.ranges) if (r.startOffset < range.startOffset) range = r;
      if (!range || !range.count) continue;
      calls += range.count;
      const file = fileAt[lineOf(range.startOffset)];
      const name = f.functionName || "";
      if (!file || !name) continue;
      keys.add(file + "::" + name);
      keys.add(file + "::" + name.replace(/\$\d+$/, ""));
    }
  }
  executed.set(label, keys);
  console.log(
    "window " + label + " functions=" + keys.size + " calls=" + calls + " " + JSON.stringify(info),
  );
}

await sampleWindow("menu", () => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  d.reset();
  d.advance(1200, 1 / 60);
  for (let i = 0; i < 90; i++) {
    d.advance(1, 1 / 60);
    d.renderNow();
  }
  return G.GameState.current;
});

await page.evaluate(() => window.SunnyGolf.Game._debug.freeze(false));
await page.getByRole("button", { name: "开始挥杆" }).click();
await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
  timeout: 15000,
});
await page.evaluate(() => window.SunnyGolf.Game._debug.freeze(true));

await sampleWindow("aim", () => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.advance(900, 1 / 60);
  for (let i = 0; i < 60; i++) {
    d.advance(1, 1 / 60);
    d.renderNow();
  }
  return G.GameState.current;
});

// 手势本身放在窗口之外：蓄力窗口只统计"按住不放"期间的稳态帧
await page.evaluate(() => {
  const d = window.SunnyGolf.Game._debug;
  d.aimStart(320, 500);
  d.aimMove(320, 650);
});

await sampleWindow("charge", () => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.advance(900, 1 / 60);
  for (let i = 0; i < 60; i++) {
    d.advance(1, 1 / 60);
    d.renderNow();
  }
  return d.aim.power;
});

await sampleWindow("flight", () => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.selectClub("driver");
  d.aimStart(320, 500);
  d.aimMove(320, 650);
  d.aimEnd();
  let n = 0;
  while (G.GameState.current !== "aiming" && n < 2400) {
    d.advance(1, 1 / 60);
    if (n % 6 === 0) d.renderNow();
    n++;
  }
  return { frames: n, state: G.GameState.current };
});

await client.send("Profiler.stopPreciseCoverage");
await browser.close();

/* ---------- 正向对照 ---------- */

for (const need of REQUIRED) {
  const keys = executed.get(need.window);
  if (!keys || keys.size === 0) {
    console.error("窗口 " + need.window + " 没有采到任何函数");
    process.exit(1);
  }
  if (!keys.has(need.key)) {
    console.error("窗口 " + need.window + " 里没有采到 " + need.key + "，采样或映射失效");
    process.exit(1);
  }
}

/* ---------- 求交集 ---------- */

const steady = new Set<string>();
for (const label of STEADY_WINDOWS) {
  for (const k of executed.get(label) ?? []) steady.add(k);
}
const flight = executed.get("flight") ?? new Set<string>();
const key = (s: Site): string => s.file + "::" + s.fn;
const inFlight = (s: Site): boolean =>
  flight.has(key(s)) && !FLIGHT_IGNORED.some((re) => re.test(s.file));
const isHot = (s: Site): boolean =>
  !IGNORED_FILES.includes(s.file) && (steady.has(key(s)) || inFlight(s));

const gated = sites.filter(isHot);
const informational = sites.filter((s) => !isHot(s) && (steady.has(key(s)) || flight.has(key(s))));
const where = (s: Site): string => {
  const labels: string[] = [];
  for (const [label, keys] of executed) if (keys.has(key(s))) labels.push(label);
  return labels.join(",");
};

console.log(
  "scanned files=" +
    files.length +
    " allocation sites=" +
    sites.length +
    " markers=" +
    markers +
    " steady functions=" +
    steady.size +
    " flight functions=" +
    flight.size +
    " gated=" +
    gated.length +
    " informational=" +
    informational.length,
);
for (const s of gated) {
  console.log(
    "FAIL " +
      s.file +
      ":" +
      s.line +
      " [" +
      s.fn +
      "] " +
      s.kind +
      " @" +
      where(s) +
      " | " +
      s.text,
  );
}
if (verbose) {
  for (const s of informational) {
    console.log(
      "info " +
        s.file +
        ":" +
        s.line +
        " [" +
        s.fn +
        "] " +
        s.kind +
        " @" +
        where(s) +
        " | " +
        s.text,
    );
  }
}
if (problems.length) {
  console.error("页面报错：\n" + problems.join("\n"));
  process.exit(1);
}
if (gated.length > 0) process.exit(1);
console.log("hot alloc ok");
```

热路径零分配检查：静态扫描分配写法 × 无头浏览器精确覆盖率（CDP `Profiler.startPreciseCoverage`）记录四个窗口（菜单、瞄准、蓄力、飞行）里真正执行过的函数，求交集。判定范围：菜单、瞄准、蓄力三个窗口判定全部扫描目录；飞行窗口不判定界面目录（`apps/game/src/ui`、`packages/ui`）；`audio.ts` 整个文件豁免；确实要分配的事件驱动位置加 `// alloc-ok: 原因`。需要未压缩构建，`bun run test:hot` 会先构建到 `apps/game/dist-hot/`。

### 精确替换

**`apps/game/src/course/meshes.ts`**（改完后 SHA-256：`0c3d844e4a11e81b1b472925905114312403de402f3e299a26c14438595dab08`）

第一步，在下面这一行之后插入新代码：

```ts
  const clothBase = Float32Array.from(clothGeo.attributes.position.array);
```

要插入的内容（旗面法线的手工实现与它的四个数组，共 47 行，缩进 2 空格）：

```ts
  const clothIndexAttr = clothGeo.index;
  if (!clothIndexAttr) throw new Error("旗面几何缺少索引");
  const clothIndex = clothIndexAttr.array;
  const clothPos = clothGeo.attributes.position.array;
  const clothNor = clothGeo.attributes.normal.array;

  /**
   * 旗面法线：与 BufferGeometry.computeVertexNormals() 的结果逐位相同，
   * 但直接读写类型化数组，不在每帧新建 8 个临时向量。
   */
  function updateClothNormals(): void {
    const nor = clothNor;
    for (let i = 0; i < nor.length; i++) nor[i] = 0;
    for (let i = 0; i < clothIndex.length; i += 3) {
      const a = clothIndex[i] * 3;
      const b = clothIndex[i + 1] * 3;
      const c = clothIndex[i + 2] * 3;
      const cbx = clothPos[c] - clothPos[b];
      const cby = clothPos[c + 1] - clothPos[b + 1];
      const cbz = clothPos[c + 2] - clothPos[b + 2];
      const abx = clothPos[a] - clothPos[b];
      const aby = clothPos[a + 1] - clothPos[b + 1];
      const abz = clothPos[a + 2] - clothPos[b + 2];
      const nx = cby * abz - cbz * aby;
      const ny = cbz * abx - cbx * abz;
      const nz = cbx * aby - cby * abx;
      nor[a] += nx;
      nor[a + 1] += ny;
      nor[a + 2] += nz;
      nor[b] += nx;
      nor[b + 1] += ny;
      nor[b + 2] += nz;
      nor[c] += nx;
      nor[c + 1] += ny;
      nor[c + 2] += nz;
    }
    for (let i = 0; i < nor.length; i += 3) {
      const x = nor[i];
      const y = nor[i + 1];
      const z = nor[i + 2];
      const inv = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      nor[i] = x * inv;
      nor[i + 1] = y * inv;
      nor[i + 2] = z * inv;
    }
    clothGeo.attributes.normal.needsUpdate = true;
  }
```

第二步，把

```ts
    pos.needsUpdate = true;
    clothGeo.computeVertexNormals();
```

换成

```ts
    pos.needsUpdate = true;
    updateClothNormals();
```

原因：`computeVertexNormals()` 每帧新建 8 个临时向量。手工实现直接读写类型化数组，结果与它逐位相同（下一节有一次校验）。

**`apps/game/package.json`**（改完后 SHA-256：`92f82071a3bb033f992bdac4d42c2e089fadb7e75f6cb04f3049341c8a4c15c9`）

把

```json
    "test:parity": "bun run tests/parity.ts"
```

换成

```json
    "test:parity": "bun run tests/parity.ts",
    "test:render": "bun run tests/render-baseline.ts",
    "test:hot": "vite build --minify false --outDir dist-hot && bun run tests/hot-alloc.ts"
```

**`package.json`**（仓库根，改完后 SHA-256：`f47f8c299e86a9163da0508fbd9e1bc3eea3e67b1dc051023e90456c521d59ee`）

把

```json
    "test:parity": "bun run --filter '@sunny-golf/game' test:parity",
    "ci": "bun run check && bun run build && bun run check:levels && bun test && bun run test:smoke && bun run test:ui && bun run test:parity",
```

换成

```json
    "test:parity": "bun run --filter '@sunny-golf/game' test:parity",
    "test:render": "bun run --filter '@sunny-golf/game' test:render",
    "test:hot": "bun run --filter '@sunny-golf/game' test:hot",
    "ci": "bun run check && bun run build && bun run check:levels && bun test && bun run test:smoke && bun run test:ui && bun run test:parity && bun run test:render && bun run test:hot",
```

**`.gitignore`**（改完后 SHA-256：`9451c5282a44cf9b5200e2e42e4c9fae07e52b1d5ad0b6c2970d0da7c5e8c549`）

把

```text
dist/
apps/game/tests/screenshots/
```

换成

```text
dist/
apps/game/dist-*/
apps/game/tests/screenshots/
```

`apps/game/dist-*/` 用来忽略热路径检查的未压缩构建产物。

### 一次性校验：旗面法线与 three 逐位相同

写入 `scratch/m2a-cloth-check.ts`（不进仓库，SHA-256：`f2b80c48a0b9dedc0d876fe734f26f4713248f2bacbfee1aa6ad5e403221cfd7`）：

```ts
import * as THREE from "../apps/game/node_modules/three/build/three.module.js";

/* 校验：手工计算的旗面法线与 BufferGeometry.computeVertexNormals() 逐位相同 */

const geo = new THREE.PlaneGeometry(1.3, 0.82, 8, 2);
geo.translate(0.65, 0, 0);
const base = Float32Array.from(geo.attributes.position.array);
const indexAttr = geo.index;
if (!indexAttr) throw new Error("no index");
const index = indexAttr.array;
const pos = geo.attributes.position.array;
const nor = geo.attributes.normal.array;

function displace(time: number): void {
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const x = base[i * 3];
    const w = x / 1.3;
    pos[i * 3 + 2] =
      Math.sin(time * 5.2 - x * 4.2) * 0.09 * w + Math.sin(time * 2.3 - x * 2.1) * 0.05 * w;
    pos[i * 3 + 1] = base[i * 3 + 1] - w * w * 0.12;
  }
}

function manual(): void {
  for (let i = 0; i < nor.length; i++) nor[i] = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3;
    const b = index[i + 1] * 3;
    const c = index[i + 2] * 3;
    const cbx = pos[c] - pos[b];
    const cby = pos[c + 1] - pos[b + 1];
    const cbz = pos[c + 2] - pos[b + 2];
    const abx = pos[a] - pos[b];
    const aby = pos[a + 1] - pos[b + 1];
    const abz = pos[a + 2] - pos[b + 2];
    const nx = cby * abz - cbz * aby;
    const ny = cbz * abx - cbx * abz;
    const nz = cbx * aby - cby * abx;
    nor[a] += nx;
    nor[a + 1] += ny;
    nor[a + 2] += nz;
    nor[b] += nx;
    nor[b + 1] += ny;
    nor[b + 2] += nz;
    nor[c] += nx;
    nor[c + 1] += ny;
    nor[c + 2] += nz;
  }
  for (let i = 0; i < nor.length; i += 3) {
    const x = nor[i];
    const y = nor[i + 1];
    const z = nor[i + 2];
    const inv = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    nor[i] = x * inv;
    nor[i + 1] = y * inv;
    nor[i + 2] = z * inv;
  }
}

let mismatches = 0;
let maxErr = 0;
let samples = 0;
for (let s = 0; s < 4000; s++) {
  const time = s * 0.0137;
  displace(time);
  geo.computeVertexNormals();
  const ref = Float32Array.from(nor);
  manual();
  for (let i = 0; i < nor.length; i++) {
    if (nor[i] !== ref[i]) mismatches++;
    const e = Math.abs(nor[i] - ref[i]);
    if (e > maxErr) maxErr = e;
  }
  samples++;
}
console.log("cloth normals: samples=" + samples + " vertices=" + nor.length / 3 + " mismatches=" + mismatches + " maxErr=" + maxErr);
```

运行 `bun run scratch/m2a-cloth-check.ts`，预期只有一行：

```text
cloth normals: samples=4000 vertices=27 mismatches=0 maxErr=0
```

然后用一条顶层命令删掉它：`rm "scratch/m2a-cloth-check.ts"`（不要与其他命令串联）。删不掉也没关系——`scratch/` 已被 git 与 Biome 忽略——在报告里说明即可。

### 步骤

1. 写入全部「整文件写入」的文件并逐个核对 SHA-256；应用四处「精确替换」，核对 `meshes.ts`、`apps/game/package.json`、根 `package.json`、`.gitignore` 的 SHA-256。

2. 跑上一节的一次性校验（旗面法线）。

3. 依次运行下面八条命令，全部零退出码：`bun run typecheck`、`bun run lint`、`bun run build`、`bun run check:levels`、`bun test`（45 个用例）、`bun run test:smoke`（末行 `smoke ok`）、`bun run test:ui`（末行 `ui layout ok`）、`bun run test:parity`（末行 `parity ok`）。

4. 渲染基线：`bun run test:render`。预期输出：

```text
ok   menu-120 maxDiff=10 bad=1/491520
ok   menu-600 maxDiff=3 bad=0/491520
ok   menu-1800 maxDiff=8 bad=0/491520
render baseline ok
```

`menu-120` 有 1 个像素超过容差（最大差 10），是合批与管线切换后的已知差异，在阈值内。若某个用例 FAIL，先确认构建是最新的（`bun run build` 之后重跑）；若报「缺少基线」，说明 Task 0 的三张 PNG 不在 `apps/game/tests/baselines/`，回去补。不要放宽阈值。

5. 热路径零分配：`bun run test:hot`。预期末行 `hot alloc ok`，且 `gated=0`、`markers=51`、`scanned files=60`（Task 3 会多出三个画质文件）。窗口里的函数数、调用数、`allocation sites` 与 `informational` 允许与 Task 3 的参考输出不同。

6. 产物大小：`apps/game/dist/index.html` 约 721,400 字节（以实际为准，上限 740,000）。

7. 提交：`feat: 渲染管线、远景合批与主循环零分配`

提交里要有新增的 `render-pipeline.ts`、`ui/text.ts`、`render-baseline.ts`、`hot-alloc.ts`，全部被覆盖的源文件，两个 `package.json` 与 `.gitignore`。不要提交 `apps/game/dist-hot/`、`apps/game/tests/screenshots/`、`scratch/`。

## Task 3：画质档位、自动降档与帧率浮层

目标：让后期处理与分辨率按设备能力分档，帧率不足时自动降档；提供 `?fps=1` 帧率浮层。判定逻辑放在纯逻辑模块里并配单元测试。

### 整文件写入

**`apps/game/src/perf-core.ts`**（新增，SHA-256：`e3afd733e50dd5e9d7a7c23d4476ca791a43632683f41222c5a5f69b06db73db`）

```ts
import type { PostMode } from "./render-pipeline";

/* =========================================================
 * 性能与画质档位的纯逻辑：不碰 DOM、不碰 three，可以在 Bun 里单测
 *   · QUALITY_LADDER    画质档位链：泛光 → 调色 → 直出 → 降分辨率
 *   · createAutoQuality 连续慢帧就降一档；降了没变快就退回上一档并锁定
 *   · parseOverrides    解析地址栏的 ?post= ?scale= ?auto= ?fps=
 *   · initialLevel      按设备能力挑起始档位
 * ========================================================= */

export interface QualityStep {
  readonly post: PostMode;
  /** 像素比系数：1 不降，0.75 / 0.5 为降分辨率 */
  readonly scale: number;
}

export const QUALITY_LADDER: readonly QualityStep[] = [
  { post: "bloom", scale: 1 },
  { post: "grade", scale: 1 },
  { post: "off", scale: 1 },
  { post: "off", scale: 0.75 },
  { post: "off", scale: 0.5 },
];

export interface AutoQualityOptions {
  /** 慢帧阈值（毫秒）。22 ms ≈ 45 fps */
  slowMs?: number;
  /** 连续多少个慢帧后降一档 */
  slowRun?: number;
  /** 超过这个时长的帧（切后台、卡顿）不计入 */
  ignoreMs?: number;
  /** 降档后至少观察多少帧，再判断有没有变快 */
  cooldownFrames?: number;
  /** 帧时间统计窗口（帧） */
  windowFrames?: number;
  /** 降档后平均帧时间至少要降到原来的这个比例，否则视为"降了也没用" */
  minGain?: number;
}

export interface FrameStats {
  /** 窗口内平均帧时间（毫秒） */
  frameMs: number;
  /** 窗口内平均帧率 */
  fps: number;
  /** 当前连续慢帧数 */
  slowRun: number;
  /** 窗口内样本数 */
  samples: number;
}

export interface AutoQuality {
  /** 记录一帧；返回要切换到的档位，null 表示保持不变 */
  push(frameMs: number): QualityStep | null;
  readonly level: number;
  /** 已锁定：不再自动降档 */
  readonly locked: boolean;
  stats(): FrameStats;
  reset(): void;
}

const DEFAULTS = {
  slowMs: 22,
  slowRun: 90,
  ignoreMs: 250,
  cooldownFrames: 240,
  windowFrames: 60,
  minGain: 0.92,
};

function clampLevel(level: number): number {
  return Math.min(QUALITY_LADDER.length - 1, Math.max(0, Math.floor(level)));
}

export function createAutoQuality(
  startLevel: number,
  options: AutoQualityOptions = {},
): AutoQuality {
  const slowMs = options.slowMs ?? DEFAULTS.slowMs;
  const slowRun = options.slowRun ?? DEFAULTS.slowRun;
  const ignoreMs = options.ignoreMs ?? DEFAULTS.ignoreMs;
  const cooldownFrames = options.cooldownFrames ?? DEFAULTS.cooldownFrames;
  const windowFrames = Math.max(1, Math.floor(options.windowFrames ?? DEFAULTS.windowFrames));
  const minGain = options.minGain ?? DEFAULTS.minGain;

  const ring = new Float32Array(windowFrames);
  let count = 0;
  let cursor = 0;
  let level = clampLevel(startLevel);
  let slow = 0;
  let cooldown = 0;
  let pending = false;
  let before = 0;
  let locked = false;

  function mean(): number {
    if (count === 0) return 0;
    let sum = 0;
    for (let i = 0; i < count; i++) sum += ring[i];
    return sum / count;
  }

  function push(frameMs: number): QualityStep | null {
    // 非正数（重复的时间戳）与超长帧（切后台、卡顿）不参与统计
    if (!(frameMs > 0) || frameMs > ignoreMs) return null;
    ring[cursor] = frameMs;
    cursor = (cursor + 1) % windowFrames;
    if (count < windowFrames) count++;

    if (locked) return null;

    if (cooldown > 0) {
      cooldown--;
      if (cooldown === 0 && pending) {
        pending = false;
        // 降了一档却没明显变快：瓶颈不在画质（CPU 或帧率上限），退回上一档并停止自动降档
        if (mean() > before * minGain) {
          level = Math.max(0, level - 1);
          locked = true;
          return QUALITY_LADDER[level];
        }
      }
      return null;
    }

    if (frameMs > slowMs) {
      slow++;
      if (slow >= slowRun) {
        slow = 0;
        if (level + 1 >= QUALITY_LADDER.length) {
          locked = true;
          return null;
        }
        before = mean();
        level++;
        cooldown = cooldownFrames;
        pending = true;
        return QUALITY_LADDER[level];
      }
    } else {
      slow = 0;
    }
    return null;
  }

  function stats(): FrameStats {
    const frameMs = mean();
    return {
      frameMs: frameMs,
      fps: frameMs > 0 ? 1000 / frameMs : 0,
      slowRun: slow,
      samples: count,
    };
  }

  function reset(): void {
    count = 0;
    cursor = 0;
    slow = 0;
    cooldown = 0;
    pending = false;
  }

  return {
    push: push,
    stats: stats,
    reset: reset,
    get level(): number {
      return level;
    },
    get locked(): boolean {
      return locked;
    },
  };
}

export interface QualityOverrides {
  /** 强制后期模式（指定后关闭自动降档） */
  post?: PostMode;
  /** 强制像素比系数（指定后关闭自动降档） */
  scale?: number;
  /** 是否允许自动降档 */
  auto: boolean;
  /** 是否显示帧率浮层 */
  fps: boolean;
}

export function parseOverrides(search: string): QualityOverrides {
  const params = new URLSearchParams(search);
  const out: QualityOverrides = {
    auto: params.get("auto") !== "0",
    fps: params.get("fps") === "1",
  };
  const post = params.get("post");
  if (post === "off" || post === "grade" || post === "bloom") out.post = post;
  if (params.has("scale")) {
    const scale = Number(params.get("scale"));
    if (Number.isFinite(scale) && scale >= 0.5 && scale <= 1) out.scale = scale;
  }
  if (out.post !== undefined || out.scale !== undefined) out.auto = false;
  return out;
}

export interface QualityEnv {
  /** 设备内存（GB）；浏览器不提供时为 undefined */
  deviceMemory?: number;
  hardwareConcurrency?: number;
  /** 以触屏为主的移动设备 */
  mobile: boolean;
}

/** 起始档位：低端机直出，移动端调色，桌面端够强才开泛光 */
export function initialLevel(env: QualityEnv): number {
  const memory = env.deviceMemory ?? 8;
  const cores = env.hardwareConcurrency ?? 8;
  if (memory <= 2 || cores <= 2) return 2;
  if (env.mobile) return 1;
  return memory >= 8 || cores >= 8 ? 0 : 1;
}
```

画质档位的纯逻辑，不碰 DOM 与 three，可以在 Bun 里单测。档位链：泛光 → 调色 → 直出 → ×0.75 → ×0.5。连续 90 帧慢于 22 ms 降一档；降档后观察 240 帧，平均帧时间没降到原来的 92% 以下就退回上一档并锁定；超过 250 ms 的帧（切后台）不计入。地址栏 `?post=` / `?scale=` / `?auto=` / `?fps=` 的解析也在这里。起始档位：内存 ≤ 2 或核心 ≤ 2 → 直出，移动端 → 调色，桌面端内存或核心 ≥ 8 → 泛光。

**`apps/game/src/quality.ts`**（新增，SHA-256：`1ff51df9d2752ee718005fd96b8b7fbbc5a1771d5a4b343c8f6fb1b47cee0da6`）

```ts
import { Perf } from "./perf";
import {
  type AutoQuality,
  createAutoQuality,
  initialLevel,
  parseOverrides,
  QUALITY_LADDER,
  type QualityEnv,
  type QualityOverrides,
  type QualityStep,
} from "./perf-core";
import { SceneManager } from "./scene";
import { UIManager } from "./ui";

/* =========================================================
 * Quality —— 画质档位的接线
 *     读取设备能力与地址栏参数 → 初始化渲染管线 → 每帧把帧时间交给
 *     自动降档器 → 降档时提示玩家。判定逻辑全部在 perf-core.ts。
 * ========================================================= */

export function detectEnv(): QualityEnv {
  const nav = window.navigator as Navigator & { deviceMemory?: number };
  const coarse =
    typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const mobile = coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || "");
  return {
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    mobile: mobile,
  };
}

export const Quality = (() => {
  let step: QualityStep = QUALITY_LADDER[2];
  let auto: AutoQuality | null = null;
  let overrides: QualityOverrides = { auto: false, fps: false };

  function apply(): void {
    SceneManager.setQuality(step.post, step.scale);
  }

  function describe(target: QualityStep): string {
    const post = target.post === "bloom" ? "泛光" : target.post === "grade" ? "调色" : "直出";
    if (target.scale >= 1) return post;
    return post + " · 分辨率 " + Math.round(target.scale * 100) + "%";
  }

  function init(): void {
    overrides = parseOverrides(window.location.search);
    if (overrides.post !== undefined || overrides.scale !== undefined) {
      step = { post: overrides.post ?? "off", scale: overrides.scale ?? 1 };
    } else {
      const level = initialLevel(detectEnv());
      step = QUALITY_LADDER[level];
      if (overrides.auto) auto = createAutoQuality(level);
    }
    apply();
    Perf.init(overrides.fps);
  }

  /** 每帧调用：记录帧时间；发生降档时返回 true */
  function frame(frameMs: number): boolean {
    if (!auto) return false;
    const next = auto.push(frameMs);
    if (!next) return false;
    step = next;
    apply();
    UIManager.toast("画质已自动调整", describe(next), "info", 2600);
    return true;
  }

  return {
    init: init,
    frame: frame,
    describe: describe,
    get step(): QualityStep {
      return step;
    },
    get auto(): boolean {
      return auto !== null && !auto.locked;
    },
    get overrides(): QualityOverrides {
      return overrides;
    },
  };
})();
```

画质档位的接线：读设备能力与地址栏参数 → 初始化渲染管线 → 每帧把帧时间交给自动降档器 → 降档时用提示条告诉玩家。指定了 `?post=` 或 `?scale=` 时关闭自动降档。

**`apps/game/src/perf.ts`**（新增，SHA-256：`837ad602b158b59882d961e1b85b52214ad9e5dcab56b3f0008adcfdaeffb6e5`）

```ts
import { h } from "@sunny-golf/ui";
import { SceneManager } from "./scene";

/* =========================================================
 * Perf —— 帧率浮层（地址栏加 ?fps=1 打开）
 *     每 30 帧刷新一次文字；其余帧只累加两个数字，不分配对象。
 * ========================================================= */

export const Perf = (() => {
  let text: HTMLElement | null = null;
  let frames = 0;
  let sum = 0;

  function init(show: boolean): void {
    if (!show) return;
    text = h("span", { class: "tabular-nums" }, "…");
    const el = h(
      "div",
      {
        class:
          "pointer-events-none fixed left-2 top-2 z-50 rounded-md bg-black/60 px-2 py-1 font-mono text-[11px] leading-tight text-white",
        dataset: { slot: "perf" },
      },
      text,
    );
    document.body.appendChild(el);
  }

  /** 每帧调用 */
  function frame(frameMs: number): void {
    if (!text) return;
    frames++;
    sum += frameMs;
    if (frames < 30) return;
    const ms = sum / frames;
    const fps = ms > 0 ? 1000 / ms : 0;
    frames = 0;
    sum = 0;
    const renderer = SceneManager.renderer;
    text.textContent =
      fps.toFixed(0) +
      " fps · " +
      ms.toFixed(1) +
      " ms · " +
      SceneManager.postMode +
      " · ×" +
      renderer.getPixelRatio().toFixed(2) +
      " · " +
      renderer.info.render.calls +
      " calls";
  }

  return {
    init: init,
    frame: frame,
    get visible(): boolean {
      return text !== null;
    },
  };
})();
```

帧率浮层（`?fps=1`）：每 30 帧刷新一次文字，其余帧只累加两个数字。显示帧率、帧时间、后期档位、像素比与绘制调用。

**`apps/game/tests/perf-core.test.ts`**（新增，SHA-256：`50c8ec4ee418e69d04410adfb82bfe528dcc448c0a5f712c030b214109bf7bea`）

```ts
import { describe, expect, test } from "bun:test";
import { createAutoQuality, initialLevel, parseOverrides, QUALITY_LADDER } from "../src/perf-core";

describe("createAutoQuality", () => {
  test("稳定 60 fps 不降档", () => {
    const q = createAutoQuality(0);
    for (let i = 0; i < 600; i++) expect(q.push(16.7)).toBeNull();
    expect(q.level).toBe(0);
    expect(q.locked).toBe(false);
    expect(q.stats().fps).toBeGreaterThan(59);
    expect(q.stats().fps).toBeLessThan(61);
  });

  test("偶发慢帧不会触发降档", () => {
    const q = createAutoQuality(0);
    for (let i = 0; i < 600; i++) q.push(i % 20 === 0 ? 40 : 16.7);
    expect(q.level).toBe(0);
  });

  test("超长帧（切后台）不计入", () => {
    const q = createAutoQuality(0);
    for (let i = 0; i < 89; i++) expect(q.push(30)).toBeNull();
    expect(q.push(1800)).toBeNull();
    expect(q.push(0)).toBeNull();
    expect(q.level).toBe(0);
    expect(q.push(30)).toEqual(QUALITY_LADDER[1]);
  });

  test("持续慢帧且每降一档都变快时，逐档降到底", () => {
    const q = createAutoQuality(0, { slowMs: 15, cooldownFrames: 20, windowFrames: 20 });
    const cost = [40, 30, 24, 20, 17];
    const seen: number[] = [];
    for (let i = 0; i < 2000; i++) {
      const next = q.push(cost[q.level]);
      if (next) seen.push(q.level);
    }
    expect(seen).toEqual([1, 2, 3, 4]);
    expect(q.level).toBe(4);
    expect(q.locked).toBe(true);
  });

  test("降档后没有变快：退回上一档并锁定", () => {
    const q = createAutoQuality(0, { cooldownFrames: 20, windowFrames: 20 });
    const seen: number[] = [];
    for (let i = 0; i < 600; i++) {
      const next = q.push(33);
      if (next) seen.push(q.level);
    }
    expect(seen).toEqual([1, 0]);
    expect(q.level).toBe(0);
    expect(q.locked).toBe(true);
  });

  test("reset 只清统计，不改档位", () => {
    const q = createAutoQuality(1);
    for (let i = 0; i < 10; i++) q.push(16.7);
    q.reset();
    expect(q.stats().samples).toBe(0);
    expect(q.level).toBe(1);
  });
});

describe("parseOverrides", () => {
  test("默认开启自动降档，不显示帧率", () => {
    expect(parseOverrides("")).toEqual({ auto: true, fps: false });
  });

  test("识别 post / scale / auto / fps", () => {
    expect(parseOverrides("?post=grade&scale=0.75&fps=1")).toEqual({
      post: "grade",
      scale: 0.75,
      auto: false,
      fps: true,
    });
    expect(parseOverrides("?auto=0").auto).toBe(false);
  });

  test("非法值被忽略", () => {
    expect(parseOverrides("?post=ultra&scale=3&fps=yes")).toEqual({ auto: true, fps: false });
  });
});

describe("initialLevel", () => {
  test("移动端用调色", () => {
    expect(initialLevel({ mobile: true, deviceMemory: 8, hardwareConcurrency: 8 })).toBe(1);
  });

  test("桌面端够强才开泛光", () => {
    expect(initialLevel({ mobile: false, deviceMemory: 8, hardwareConcurrency: 8 })).toBe(0);
    expect(initialLevel({ mobile: false, deviceMemory: 4, hardwareConcurrency: 4 })).toBe(1);
    expect(initialLevel({ mobile: false })).toBe(0);
  });

  test("低端机直接渲染", () => {
    expect(initialLevel({ mobile: true, deviceMemory: 2, hardwareConcurrency: 8 })).toBe(2);
    expect(initialLevel({ mobile: false, deviceMemory: 8, hardwareConcurrency: 2 })).toBe(2);
  });
});
```

`perf-core.ts` 的 12 个单元测试。文件名必须是 `.test.ts`，根目录的 `bun test` 才会扫到它。

**`apps/game/src/main.ts`**（覆盖，SHA-256：`c390adf97ae0110c3e36134385dcadae335a928e6ce8b0ab2a33a6c31936ffeb`）

```ts
import {
  clamp,
  createRng,
  DEG,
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
import { AimGuide } from "./aim";
import { AudioManager } from "./audio";
import { BallPhysics } from "./ball-physics";
import { CameraController } from "./camera";
import { Config } from "./config";
import { CourseBuilder } from "./course/index";
import { Effects } from "./effects";
import { Game } from "./game";
import { InputController } from "./input";
import { Perf } from "./perf";
import { Quality } from "./quality";
import { SceneManager } from "./scene";
import { GameState } from "./state";
import { UIManager } from "./ui";

/**
 * 1.0 版本挂在 window.SunnyGolf 上的工具集合。
 * 兼容层文件删除后，这里保留同名入口，方便控制台调参与自动化测试。
 */
const Utils = {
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

/** window.SunnyGolf 暴露的全部模块 */
export interface SunnyGolfGlobal {
  Config: typeof Config;
  Utils: typeof Utils;
  GameState: typeof GameState;
  Game: typeof Game;
  CourseBuilder: typeof CourseBuilder;
  SceneManager: typeof SceneManager;
  BallPhysics: typeof BallPhysics;
  CameraController: typeof CameraController;
  InputController: typeof InputController;
  Perf: typeof Perf;
  Quality: typeof Quality;
  UIManager: typeof UIManager;
  AudioManager: typeof AudioManager;
  Effects: typeof Effects;
  AimGuide: typeof AimGuide;
}

declare global {
  interface Window {
    SunnyGolf: SunnyGolfGlobal;
  }
}

/** 暴露模块引用，方便在控制台里调参、调试与自动化测试 */
window.SunnyGolf = {
  Config,
  Utils,
  GameState,
  Game,
  CourseBuilder,
  SceneManager,
  BallPhysics,
  CameraController,
  InputController,
  Perf,
  Quality,
  UIManager,
  AudioManager,
  Effects,
  AimGuide,
};

async function boot(): Promise<void> {
  try {
    UIManager.init();
    UIManager.setBootStatus("正在生成球场…");
    // 先让浏览器把提示画出来，再做同步的初始化
    await new Promise((resolve) => requestAnimationFrame(() => window.setTimeout(resolve, 0)));
    Game.init();
    UIManager.bootDone();
  } catch (err) {
    console.error(err);
    UIManager.bootError(err instanceof Error ? err.message : String(err));
  }
}

boot();
```

在 `window.SunnyGolf` 上多暴露 `Perf` 与 `Quality`，其余不变。

**`apps/game/src/game.ts`**（覆盖，SHA-256：`83f40292408c55e5d94a56155796c673a600cc2260c89c30d950b8cf26864285`）

```ts
import {
  type BallMode,
  type Club,
  clamp,
  DEG,
  lerp,
  type PhysicsEvent,
  type SurfaceKey,
  yawTo,
} from "@sunny-golf/core";
import { HOLES } from "@sunny-golf/levels";
import * as THREE from "three";
import { AimGuide } from "./aim";
import { AudioManager } from "./audio";
import { BallPhysics } from "./ball-physics";
import { type CameraContext, CameraController } from "./camera";
import { Config } from "./config";
import { CourseBuilder, type GameCourse } from "./course/index";
import { type BurstOptions, Effects } from "./effects";
import { InputController } from "./input";
import { Perf } from "./perf";
import { Quality } from "./quality";
import { SceneManager } from "./scene";
import { GameState, type GameStateName } from "./state";
import { type AimOverlayData, byId, UIManager } from "./ui";

/* =========================================================
 * 13. Game —— 主循环与流程调度
 *     把状态机、物理、相机、输入、UI、音效串起来：
 *       · 每帧：累加器驱动的固定步长物理 → 插值 → 相机 / 特效 / HUD
 *       · 所有流程切换都通过 GameState.go()，状态变化时同步 UI
 * ========================================================= */

/** 已完成球洞的成绩 */
interface ScoreRecord {
  name: string;
  par: number;
  strokes: number;
  holed: boolean;
}

/** 蓄力手势的状态 */
interface AimState {
  active: boolean;
  baseYaw: number;
  yaw: number;
  power: number;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
}

/** 进洞动画的状态 */
interface HoleAnim {
  t: number;
  fromX: number;
  fromY: number;
  fromZ: number;
}

/** 延时动作 */
interface Timer {
  t: number;
  fn: () => void;
}

/** 供调试 / 自动化测试读取的状态快照 */
export interface GameSnapshot {
  state: GameStateName;
  hole: number;
  par: number;
  strokes: number;
  total: number;
  club: string;
  power: number;
  distance: number;
  ball: { x: number; y: number; z: number; mode: BallMode };
  view: "follow" | "top";
  paused: boolean;
}

export const Game = (() => {
  const S = GameState.S;
  const P = Config.PHYSICS;

  // 状态集合：模块级常量数组，isAny() 不再为每次调用分配参数数组
  const MOVING: readonly GameStateName[] = [S.BALL_FLYING, S.BALL_ROLLING];
  const PLAYING: readonly GameStateName[] = [
    S.AIMING,
    S.CHARGING,
    S.BALL_FLYING,
    S.BALL_ROLLING,
    S.PENALTY,
    S.HOLED,
  ];
  const CLUB_SELECTABLE: readonly GameStateName[] = [S.AIMING, S.CHARGING];

  let course!: GameCourse;
  let courseReady = false;
  let holeIndex = 0;
  let strokes = 0; // 本洞已用杆数（含罚杆）
  let scores: (ScoreRecord | undefined)[] = []; // 已完成球洞
  let clubId = "driver";
  let time = 0;
  let accumulator = 0; // 物理时间累加器
  let paused = false;
  let lastFrameTime = 0;
  let ballHidden = false;
  const holeAnim: HoleAnim = { t: 0, fromX: 0, fromY: 0, fromZ: 0 }; // 进洞动画
  let holeAnimating = false;
  let bestTotal: number | null = null; // 个人最佳总杆数
  let previewDirty = false;
  let frozen = false; // 调试用：冻结主循环，由 advance() 手动推进
  let hudTick = 0;
  const timers: Timer[] = []; // 延时动作：随暂停冻结，随切洞 / 重开清空
  const timerPool: Timer[] = []; // 用完的定时器对象放回这里复用
  const NOOP = (): void => {};
  let timerGeneration = 0;

  const aim: AimState = {
    active: false,
    baseYaw: 0,
    yaw: 0,
    power: 0,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
  };
  let ballPos!: THREE.Vector3;
  let holePos!: THREE.Vector3;
  let rollAxis!: THREE.Vector3; // 延迟到 init() 中创建
  let cameraCtx!: CameraContext;

  /* ---------- 小工具 ---------- */
  function getClub(): Club {
    for (let i = 0; i < Config.CLUBS.length; i++)
      if (Config.CLUBS[i].id === clubId) return Config.CLUBS[i];
    return Config.CLUBS[0];
  }

  function completedTotal(): number {
    let total = 0;
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      if (s) total += s.strokes;
    }
    return total;
  }

  function totalStrokes(): number {
    return completedTotal() + (scores[holeIndex] ? 0 : strokes);
  }

  /** 球下方的地面高度（落水区域取水面） */
  function groundHeightAt(x: number, z: number): number {
    const h = course.heightAt(x, z);
    return course.surfaceAt(x, z) === "water" ? Math.max(h, course.waterLevel) : h;
  }

  /** 延时执行；与游戏时间同步，暂停时不会流逝。定时器对象来自对象池 */
  function after(seconds: number, fn: () => void): void {
    const timer = timerPool.pop() ?? { t: 0, fn: NOOP };
    timer.t = seconds;
    timer.fn = fn;
    timers.push(timer);
  }

  function runTimers(dt: number): void {
    for (let i = 0; i < timers.length; ) {
      const timer = timers[i];
      timer.t -= dt;
      if (timer.t > 0) {
        i++;
        continue;
      }
      timers.splice(i, 1);
      const fn = timer.fn;
      timer.fn = NOOP;
      timerPool.push(timer);
      const generation = timerGeneration;
      fn();
      if (generation !== timerGeneration) return; // 回调里重置了流程，剩余定时器作废
    }
  }

  function clearTimers(): void {
    for (let i = 0; i < timers.length; i++) {
      timers[i].fn = NOOP;
      timerPool.push(timers[i]);
    }
    timers.length = 0;
    timerGeneration++;
  }

  function isPlaying(): boolean {
    return GameState.isAny(PLAYING);
  }

  function scoreTitle(n: number, par: number, holed: boolean): string {
    if (!holed) return "杆数用尽";
    if (n === 1) return "一杆进洞！";
    const diff = n - par;
    if (diff <= -3) return Config.SCORE_TITLES["-3"];
    if (diff >= 4) return "+" + diff + " 杆";
    return Config.SCORE_TITLES[String(diff)];
  }

  function scoreTag(n: number, par: number, holed: boolean): string {
    if (!holed) return "未进洞";
    if (n === 1) return "一杆进洞";
    const diff = n - par;
    if (diff <= -3) return Config.SCORE_TAGS["-3"];
    if (diff >= 4) return "+" + diff;
    return Config.SCORE_TAGS[String(diff)];
  }

  /* ---------- 粒子：复用同一个参数对象，避免每次发射都分配 ---------- */
  const COLORS = {
    hit: [0xffffff, 0xdff3ff],
    tree: [0x3f9c40, 0x6cc24a, 0x2f8f52],
    sand: [0xf3dfa2, 0xe6c98a, 0xfff0c4],
    green: [0x8fe262, 0x6fcf55],
    rough: [0x3f9c40, 0x2d7c3a],
    fairway: [0x63c44b, 0x4aab42],
    water: [0xffffff, 0xbfe9ff, 0x6fc8ff],
    ob: [0xff5a4a, 0xffffff],
    hole: [0xff4b4b, 0xffd23f, 0x4fc3ff, 0x8fe262, 0xffffff, 0xff8a3d],
  } as const;

  const burstOpts: BurstOptions = {
    x: 0,
    y: 0,
    z: 0,
    count: 0,
    colors: COLORS.hit,
    speed: 0,
    up: 0,
    spread: 1,
    size: 0,
    life: 0,
    gravity: 9,
    drag: 0.6,
    radius: 0,
  };

  function burstHit(x: number, y: number, z: number, power: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 8 + Math.round(power * 10);
    o.colors = COLORS.hit;
    o.speed = 1.6 + power * 2.4;
    o.up = 1.2;
    o.spread = 1;
    o.size = 0.14;
    o.life = 0.45;
    o.gravity = 5;
    o.drag = 0.6;
    o.radius = 0;
    Effects.burst(o);
  }

  function burstTree(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 10;
    o.colors = COLORS.tree;
    o.speed = 2.6;
    o.up = 1.5;
    o.spread = 1;
    o.size = 0.22;
    o.life = 0.8;
    o.gravity = 6;
    o.drag = 0.6;
    o.radius = 0;
    Effects.burst(o);
  }

  function burstGround(
    x: number,
    y: number,
    z: number,
    surface: SurfaceKey,
    strength: number,
  ): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    if (surface === "sand") {
      o.count = 14 + Math.round(strength * 16);
      o.colors = COLORS.sand;
      o.speed = 2.2 + strength * 2.5;
      o.up = 3 + strength * 3;
      o.spread = 0.9;
      o.size = 0.2;
      o.life = 0.75;
      o.gravity = 12;
      o.drag = 0.6;
      o.radius = 0;
    } else {
      o.count = 6 + Math.round(strength * 10);
      o.colors =
        surface === "green" ? COLORS.green : surface === "rough" ? COLORS.rough : COLORS.fairway;
      o.speed = 1.6 + strength * 2.5;
      o.up = 2 + strength * 2.5;
      o.spread = 0.8;
      o.size = 0.16;
      o.life = 0.6;
      o.gravity = 11;
      o.drag = 0.6;
      o.radius = 0;
    }
    Effects.burst(o);
  }

  function burstWater(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 46;
    o.colors = COLORS.water;
    o.speed = 3.4;
    o.up = 7.5;
    o.spread = 0.75;
    o.size = 0.26;
    o.life = 1.0;
    o.gravity = 13;
    o.drag = 0.6;
    o.radius = 0.5;
    Effects.burst(o);
  }

  function burstOb(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 18;
    o.colors = COLORS.ob;
    o.speed = 3;
    o.up = 3;
    o.spread = 1;
    o.size = 0.22;
    o.life = 0.7;
    o.gravity = 9;
    o.drag = 0.6;
    o.radius = 0;
    Effects.burst(o);
  }

  function burstHole(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 70;
    o.colors = COLORS.hole;
    o.speed = 4.5;
    o.up = 8;
    o.spread = 0.9;
    o.size = 0.26;
    o.life = 1.5;
    o.gravity = 9;
    o.drag = 0.9;
    o.radius = 0.6;
    Effects.burst(o);
  }

  function loadBest(): void {
    try {
      const raw = window.localStorage.getItem(Config.RULES.bestStorageKey);
      const n = parseInt(raw ?? "", 10);
      if (n > 0) bestTotal = n;
    } catch {
      /* 隐私模式等场景下 localStorage 不可用，忽略 */
    }
  }

  function saveBest(total: number): void {
    try {
      window.localStorage.setItem(Config.RULES.bestStorageKey, String(total));
    } catch {
      /* 忽略 */
    }
  }

  /* =========================================================
   * 初始化
   * ========================================================= */
  function init(): void {
    ballPos = new THREE.Vector3();
    holePos = new THREE.Vector3();
    rollAxis = new THREE.Vector3();

    const canvas = byId<HTMLCanvasElement>("scene");
    SceneManager.init(canvas);
    Effects.init(SceneManager.scene);
    Effects.resize(SceneManager.renderer.domElement.height, SceneManager.camera.fov);
    AimGuide.init(SceneManager.scene);
    CameraController.init(SceneManager.camera);
    Quality.init(); // 画质档位：读取设备能力与地址栏参数，初始化渲染管线

    UIManager.bind({
      onStart: startGame,
      onNext: nextHole,
      onRestart: restart,
      onResume: () => {
        setPaused(false);
      },
      onPause: () => {
        setPaused(true);
      },
      onHelp: () => {
        UIManager.setScreen("help", true);
      },
      onHelpClose: () => {
        UIManager.setScreen("help", false);
      },
      onClub: selectClub,
      onToggleView: toggleView,
      onToggleSound: toggleSound,
    });

    InputController.init(canvas, {
      canAim: () => !paused && GameState.is(S.AIMING),
      canLook: () => !paused && GameState.is(S.AIMING),
      onAimStart: aimStart,
      onAimMove: aimMove,
      onAimEnd: aimEnd,
      onAimCancel: aimCancel,
      onLook: (dx, dy) => {
        CameraController.rotate(dx, dy);
      },
      onKey: onKey,
    });

    GameState.onChange(onStateChange);
    loadBest();
    const firstCourse = loadHole(0);
    cameraCtx = {
      state: GameState.current,
      ball: ballPos,
      hole: holePos,
      course: firstCourse,
      groundY: 0,
      vx: 0,
      vz: 0,
    };
    GameState.go(S.MENU);
    UIManager.setScreen("start", true);

    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) setPaused(true); // 切到后台自动暂停
    });

    lastFrameTime = performance.now();
    requestAnimationFrame(frame);
  }

  function onResize(): void {
    InputController.cancelAll(); // 坐标基准变了，先结束进行中的手势
    SceneManager.resize();
  }

  function onStateChange(next: GameStateName): void {
    UIManager.setClubEnabled(next === S.AIMING || next === S.CHARGING);
    if (next !== S.CHARGING) UIManager.setAimOverlay(null);
  }

  /* =========================================================
   * 主循环：requestAnimationFrame + delta time
   * ========================================================= */
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const rawMs = now - lastFrameTime;
    // 限制单帧时间增量：卡顿或切回前台时不会让物理"瞬移"
    const dt = Math.min(Math.max(rawMs / 1000, 0), P.maxFrameDelta);
    lastFrameTime = now;
    if (frozen || paused) return;
    update(dt);
    SceneManager.render();
    Quality.frame(rawMs); // 自动降档（用未夹取的帧时间）
    Perf.frame(rawMs); // 帧率浮层
  }

  function update(dt: number): void {
    time += dt;
    runTimers(dt);

    // 键盘转向（仅瞄准阶段）
    const turn = InputController.getTurnAxis();
    if (turn !== 0 && GameState.is(S.AIMING)) {
      CameraController.rotateByAngle(turn * Config.INPUT.keyboardTurnSpeed * dt);
    }

    // 物理：固定步长 + 累加器，与渲染帧率解耦
    if (GameState.isAny(MOVING)) {
      accumulator += dt;
      let steps = 0;
      while (accumulator >= P.fixedTimeStep && steps < 12) {
        BallPhysics.step(P.fixedTimeStep);
        accumulator -= P.fixedTimeStep;
        steps++;
        handlePhysicsEvents();
        if (!GameState.isAny(MOVING)) {
          accumulator = 0;
          break;
        }
        syncBallState();
      }
      if (steps >= 12) accumulator = 0;
    }

    // 渲染插值：当前帧落在上一步与这一步之间
    const alpha = clamp(accumulator / P.fixedTimeStep, 0, 1);
    BallPhysics.getRenderPosition(alpha, ballPos);

    updateBallView(dt);
    updateAim();

    cameraCtx.state = GameState.current;
    cameraCtx.groundY = groundHeightAt(ballPos.x, ballPos.z);
    cameraCtx.vx = BallPhysics.ball.vx;
    cameraCtx.vz = BallPhysics.ball.vz;
    CameraController.update(dt, cameraCtx);

    const topView = CameraController.mode === "top" && GameState.current !== S.MENU;
    AimGuide.setTopMarkers(topView, ballPos, holePos, CameraController.topHeight);
    AimGuide.update(dt, time, clamp(CameraController.heightAboveFocus / 45, 1, 5));

    Effects.update(dt);
    course.update(dt, time);
    SceneManager.update(dt);
    if (hudTick++ % 4 === 0) UIManager.setDistance(BallPhysics.distanceToHole());
  }

  /* ---------- 球的表现：位置、滚动旋转、贴地阴影 ---------- */
  function updateBallView(dt: number): void {
    const mesh = SceneManager.ballMesh;
    const shadow = SceneManager.ballShadow;
    const R = P.ballRadius;

    if (holeAnimating) {
      // 进洞：滑向洞心并下沉
      holeAnim.t += dt;
      const k = Math.min(1, holeAnim.t / 0.55);
      const eased = k * k * (3 - 2 * k);
      ballPos.set(
        lerp(holeAnim.fromX, course.hole.x, eased),
        lerp(holeAnim.fromY, course.hole.y - R * 1.7, eased),
        lerp(holeAnim.fromZ, course.hole.z, eased),
      );
      mesh.scale.setScalar(1 - 0.3 * eased);
      if (k >= 1) {
        holeAnimating = false;
        ballHidden = true;
      }
    }

    if (ballHidden) {
      SceneManager.setBallVisible(false);
      return;
    }
    SceneManager.setBallVisible(true);
    mesh.position.copy(ballPos);

    // 滚动旋转：角速度 = 速度 / 半径，转轴 = 运动方向 × 竖直方向
    const vx = BallPhysics.ball.vx,
      vz = BallPhysics.ball.vz;
    const speed = Math.hypot(vx, vz);
    if (speed > 0.05) {
      rollAxis.set(vz, 0, -vx).normalize();
      mesh.rotateOnWorldAxis(rollAxis, (speed * dt) / R);
    }

    // 阴影：球越高，影子越大越淡
    const ground = groundHeightAt(ballPos.x, ballPos.z);
    const altitude = Math.max(0, ballPos.y - R - ground);
    shadow.position.set(ballPos.x, ground + 0.05, ballPos.z);
    shadow.scale.setScalar(R * (1.35 + altitude * 0.07));
    shadow.material.opacity = clamp(0.5 - altitude * 0.014, 0.12, 0.5);
  }

  /* ---------- 瞄准预览 ---------- */
  function updateAim(): void {
    const st = GameState.current;
    if (st === S.AIMING) {
      AimGuide.showDirection(ballPos, CameraController.baseYaw);
      return;
    }
    if (st !== S.CHARGING || !aim.active || !previewDirty) return;
    previewDirty = false;
    const club = getClub();
    const preview = BallPhysics.simulate(aim.yaw, aim.power, club);
    AimGuide.showPreview(ballPos, aim.yaw, preview, club);
  }

  /* =========================================================
   * 流程：开局 / 切洞 / 每一杆
   * ========================================================= */

  /** 生成并切换到第 index 个球洞，球放到发球台 */
  function loadHole(index: number): GameCourse {
    holeIndex = index;
    strokes = 0;
    clearTimers();
    accumulator = 0;
    holeAnimating = false;
    ballHidden = false;

    if (courseReady) course.dispose();
    course = CourseBuilder.build(HOLES[index], index);
    courseReady = true;
    if (cameraCtx) cameraCtx.course = course;
    SceneManager.setCourse(course);
    BallPhysics.setCourse(course);
    AimGuide.setCourse(course);
    BallPhysics.place(course.tee.x, course.tee.z);
    SceneManager.ballMesh.scale.setScalar(1);

    holePos.set(course.hole.x, course.hole.y, course.hole.z);
    CameraController.alignTo(
      yawTo(course.hole.x - course.tee.x, course.hole.z - course.tee.z),
      true,
    );
    CameraController.snap();

    UIManager.setHoleInfo(index + 1, course.def.par);
    UIManager.setStrokes(0, totalStrokes());
    UIManager.setPower(0);
    return course;
  }

  function startGame(): void {
    AudioManager.unlock();
    scores = [];
    UIManager.setScreen("start", false);
    UIManager.setHudVisible(true);
    loadHole(0);
    beginTurn();
    UIManager.toast("第 1 洞", course.def.name + " · 标准杆 " + course.def.par, "info", 2400);
  }

  function restart(): void {
    InputController.cancelAll();
    paused = false;
    UIManager.setScreen("summary", false);
    UIManager.setScreen("pause", false);
    UIManager.setScreen("help", false);
    UIManager.setScreen("hole", false);
    UIManager.setScreen("start", false);
    UIManager.hideToast();
    UIManager.setHudVisible(true);
    scores = [];
    GameState.force(S.NEXT_HOLE); // 跳出当前流程
    loadHole(0); // loadHole 内部会清空定时器
    beginTurn();
    UIManager.toast("第 1 洞", course.def.name + " · 标准杆 " + course.def.par, "info", 2400);
  }

  /** 根据距离和地面推荐球杆 */
  function suggestClub(distance: number, surface: SurfaceKey): string {
    if (surface === "green") return "putter";
    const iron = Config.CLUBS[1];
    const carry =
      ((iron.maxSpeed * iron.maxSpeed * Math.sin(2 * iron.loftDeg * DEG)) / P.gravity) * 0.92;
    return distance <= carry ? "iron" : "driver";
  }

  /** 球停稳后进入下一杆：相机回到球后方并朝向球洞 */
  function beginTurn(): void {
    const b = BallPhysics.ball;
    const distance = BallPhysics.distanceToHole();
    const surface = course.surfaceAt(b.x, b.z);

    clubId = suggestClub(distance, surface);
    UIManager.setClub(clubId);
    UIManager.setPower(0);
    UIManager.setHint("上半屏拖动转视角 · 下半屏按住下拉蓄力", true);

    aim.active = false;
    aim.power = 0;
    AimGuide.hide();
    SceneManager.ballMesh.scale.setScalar(1);
    ballHidden = false;

    // 球离洞很近时收起旗杆，避免挡住视线
    course.setFlagVisible(!(surface === "green" && distance < 4.5));
    CameraController.alignTo(yawTo(course.hole.x - b.x, course.hole.z - b.z), false);
    GameState.go(S.AIMING);
  }

  function selectClub(id: string): void {
    if (paused || !GameState.isAny(CLUB_SELECTABLE) || id === clubId) return;
    clubId = id;
    UIManager.setClub(clubId);
    AudioManager.play("ui");
    previewDirty = true;
  }

  function toggleView(): void {
    UIManager.setViewMode(CameraController.toggleMode());
    AudioManager.play("ui");
  }

  function toggleSound(): void {
    AudioManager.unlock();
    AudioManager.setMuted(!AudioManager.muted);
    UIManager.setMuted(AudioManager.muted);
    AudioManager.play("ui");
  }

  function onKey(action: string, arg?: string): void {
    if (action === "pause") {
      if (paused) setPaused(false);
      else setPaused(true);
      return;
    }
    if (paused) return;
    if (action === "sound") toggleSound();
    else if (action === "view") toggleView();
    else if (action === "club" && arg) selectClub(arg);
  }

  function setPaused(flag: boolean): void {
    if (paused === flag) return;
    if (flag && !isPlaying()) return; // 菜单 / 结算界面不暂停
    paused = flag;
    InputController.cancelAll();
    UIManager.setScreen("pause", flag);
    UIManager.setScreen("help", false);
    if (!flag) lastFrameTime = performance.now();
  }

  /* ---------- 击球手势 ---------- */

  /** 蓄力橡皮筋：复用同一个数据对象，每次拖动只改字段 */
  const aimOverlay: AimOverlayData = { sx: 0, sy: 0, cx: 0, cy: 0, power: 0 };

  function publishAimOverlay(): void {
    aimOverlay.sx = aim.sx;
    aimOverlay.sy = aim.sy;
    aimOverlay.cx = aim.cx;
    aimOverlay.cy = aim.cy;
    aimOverlay.power = aim.power;
    UIManager.setAimOverlay(aimOverlay);
  }

  function aimStart(x: number, y: number): void {
    aim.active = true;
    aim.sx = aim.cx = x;
    aim.sy = aim.cy = y;
    aim.baseYaw = CameraController.baseYaw; // 蓄力期间相机不转，基准方向固定
    aim.yaw = aim.baseYaw;
    aim.power = 0;
    previewDirty = true;
    AudioManager.unlock();
    GameState.go(S.CHARGING);
    UIManager.setHint("", false);
    publishAimOverlay();
  }

  function aimMove(x: number, y: number): void {
    if (!aim.active) return;
    aim.cx = x;
    aim.cy = y;
    const dx = x - aim.sx,
      dy = y - aim.sy;
    const length = Math.hypot(dx, dy);
    aim.power = clamp(length / InputController.maxPullPx(), 0, 1);
    // 击球方向 = 拖动方向的反方向（弹弓手感）；拖动太短时不做方向修正
    aim.yaw = aim.baseYaw + (length > 8 ? Math.atan2(-dx, dy) : 0);
    previewDirty = true;
    UIManager.setPower(aim.power);
    publishAimOverlay();
  }

  function aimEnd(): void {
    if (!aim.active) return;
    aim.active = false;
    UIManager.setAimOverlay(null);
    if (aim.power < Config.INPUT.minPullRatio) {
      // 拉得太短：视为取消
      AimGuide.hide();
      UIManager.setPower(0);
      UIManager.setHint("拉得太短，已取消 · 按住下拉蓄力", true);
      GameState.go(S.AIMING);
      return;
    }
    hit();
  }

  function aimCancel(): void {
    if (!aim.active) return;
    aim.active = false;
    aim.power = 0; // 与 HUD 保持一致，避免残留上一杆的力度
    UIManager.setAimOverlay(null);
    UIManager.setPower(0);
    AimGuide.hide();
    if (GameState.is(S.CHARGING)) {
      GameState.go(S.AIMING);
      UIManager.setHint("已取消 · 按住下拉蓄力", true);
    }
  }

  /** 挥杆：计杆、给球初速度、进入飞行 / 滚动状态 */
  function hit(): void {
    const club = getClub();
    strokes++;
    UIManager.setStrokes(strokes, totalStrokes());
    UIManager.setHint("", false);

    BallPhysics.hit(aim.yaw, aim.power, club);
    accumulator = 0;
    AimGuide.hide();

    const lofted = club.loftDeg > 0;
    AudioManager.play("swing", aim.power);
    AudioManager.play(lofted ? "hit" : "putt", aim.power);
    const b = BallPhysics.ball;
    burstHit(b.x, b.y, b.z, aim.power);

    GameState.go(lofted ? S.BALL_FLYING : S.BALL_ROLLING);
  }

  /* =========================================================
   * 物理事件 → 反馈与流程
   * ========================================================= */
  function handlePhysicsEvents(): void {
    const events = BallPhysics.events;
    const count = BallPhysics.eventCount;
    for (let i = 0; i < count; i++) {
      const e = events[i];
      switch (e.type) {
        case "land":
        case "bounce":
          onGroundHit(e);
          break;
        case "tree":
          AudioManager.play("tree");
          burstTree(e.x, e.y, e.z);
          break;
        case "lipOut":
          UIManager.toast("涮洞而出", "力气大了一点", "info", 1400);
          break;
        case "water":
          onPenalty("water");
          break;
        case "ob":
          onPenalty("ob");
          break;
        case "holed":
          onHoled();
          break;
        case "stopped":
          onBallStopped();
          break;
      }
    }
    BallPhysics.clearEvents();
  }

  /** 让游戏状态与球的物理状态保持一致（飞行 ⇄ 滚动） */
  function syncBallState(): void {
    const mode = BallPhysics.ball.mode;
    if (GameState.is(S.BALL_FLYING) && mode === "roll") GameState.go(S.BALL_ROLLING);
    else if (GameState.is(S.BALL_ROLLING) && mode === "air") GameState.go(S.BALL_FLYING);
  }

  function onGroundHit(e: PhysicsEvent): void {
    const R = P.ballRadius;
    const y = e.y - R;
    const strength = clamp(e.speed / 18, 0.15, 1);
    if (e.surface === "sand") AudioManager.play("sand", strength);
    else if (e.speed > 2) AudioManager.play("bounce", e.speed);
    burstGround(e.x, y, e.z, e.surface as SurfaceKey, strength);
    if (e.type === "land" && e.speed > 6) {
      Effects.ring(e.x, y + 0.08, e.z, 0xffffff, 1.6 + strength * 1.6, 0.45);
    }
  }

  /** 落水 / 出界：罚杆并回到上一杆的位置 */
  function onPenalty(kind: "water" | "ob"): void {
    GameState.go(S.PENALTY);
    strokes += Config.RULES.penaltyStrokes;
    UIManager.setStrokes(strokes, totalStrokes());

    const water = kind === "water";
    const b = BallPhysics.ball;
    UIManager.toast(
      water ? "落水！" : "出界！",
      "罚 " + Config.RULES.penaltyStrokes + " 杆 · 回到原位",
      "bad",
      2000,
    );
    UIManager.flash(water ? "rgba(90,190,255,0.55)" : "rgba(255,95,75,0.5)");

    if (water) {
      AudioManager.play("water");
      const y = course.waterLevel + 0.1;
      burstWater(b.x, y, b.z);
      Effects.ring(b.x, y - 0.04, b.z, 0xffffff, 4.2, 0.9);
      Effects.ring(b.x, y - 0.04, b.z, 0xbfe9ff, 2.6, 0.6);
      ballHidden = true;
    } else {
      AudioManager.play("ob");
      burstOb(b.x, b.y, b.z);
    }

    after(1.9, resumeAfterPenalty);
  }

  /** 罚杆动画结束后：球回到上一杆的位置并继续（杆数用尽则结束本洞） */
  function resumeAfterPenalty(): void {
    BallPhysics.resetToLastSafe();
    ballHidden = false;
    if (strokes >= Config.RULES.maxStrokesPerHole) finishHole(false);
    else beginTurn();
  }

  function onHoled(): void {
    GameState.go(S.HOLED);
    const h = course.hole;
    UIManager.toast(
      scoreTitle(strokes, course.def.par, true),
      "第 " + (holeIndex + 1) + " 洞 · " + strokes + " 杆",
      "good",
      2400,
    );
    UIManager.flash("rgba(255,255,255,0.5)");
    AudioManager.play("hole");
    Effects.ring(h.x, h.y + 0.08, h.z, 0xffe45c, 5, 0.9);
    Effects.ring(h.x, h.y + 0.08, h.z, 0xffffff, 3, 0.6);
    burstHole(h.x, h.y + 0.3, h.z);
    holeAnim.t = 0;
    holeAnim.fromX = ballPos.x;
    holeAnim.fromY = ballPos.y;
    holeAnim.fromZ = ballPos.z;
    holeAnimating = true;
    after(2.2, finishHoled);
  }

  function finishHoled(): void {
    finishHole(true);
  }

  function onBallStopped(): void {
    if (strokes >= Config.RULES.maxStrokesPerHole) {
      UIManager.toast("杆数用尽", "本洞按 " + strokes + " 杆计", "info", 2000);
      finishHole(false);
    } else {
      beginTurn();
    }
  }

  /** 本洞结束（进洞或达到杆数上限）：记录成绩并弹出单洞面板 */
  function finishHole(holed: boolean): void {
    const def = course.def;
    scores[holeIndex] = { name: def.name, par: def.par, strokes: strokes, holed: holed };
    UIManager.setStrokes(strokes, totalStrokes());
    UIManager.setHint("", false);
    aim.power = 0; // 本洞结束，力度条归零，避免残留上一杆的力度
    UIManager.setPower(0);
    GameState.go(S.HOLE_SUMMARY);
    UIManager.showHolePanel({
      index: holeIndex + 1,
      name: def.name,
      par: def.par,
      strokes: strokes,
      title: scoreTitle(strokes, def.par, holed),
      total: totalStrokes(),
      isLast: holeIndex === HOLES.length - 1,
    });
  }

  /** 进入下一洞；最后一洞则进入总结算 */
  function nextHole(): void {
    if (!GameState.is(S.HOLE_SUMMARY)) return;
    GameState.go(S.NEXT_HOLE);
    UIManager.setScreen("hole", false);
    if (holeIndex >= HOLES.length - 1) {
      gameOver();
      return;
    }
    UIManager.fade(true);
    after(0.3, enterNextHole);
  }

  /** 转场结束后：切到下一洞并开始新的一杆 */
  function enterNextHole(): void {
    loadHole(holeIndex + 1);
    beginTurn();
    UIManager.fade(false);
    UIManager.toast(
      "第 " + (holeIndex + 1) + " 洞",
      course.def.name + " · 标准杆 " + course.def.par,
      "info",
      2400,
    );
  }

  function gameOver(): void {
    GameState.go(S.GAME_OVER);
    const rows: { name: string; par: number; strokes: number; diff: number; tag: string }[] = [];
    let total = 0,
      parTotal = 0;
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      if (!s) continue;
      total += s.strokes;
      parTotal += s.par;
      rows.push({
        name: s.name,
        par: s.par,
        strokes: s.strokes,
        diff: s.strokes - s.par,
        tag: scoreTag(s.strokes, s.par, s.holed),
      });
    }
    const diff = total - parTotal;
    let bestText: string;
    if (bestTotal === null || total < bestTotal) {
      bestTotal = total;
      saveBest(total);
      bestText = "刷新个人最佳！";
    } else {
      bestText = "个人最佳：" + bestTotal + " 杆";
    }
    UIManager.showSummary({
      rows: rows,
      total: total,
      parTotal: parTotal,
      diff: diff,
      bestText: bestText,
    });
    AudioManager.play("fanfare");
  }

  /* ---------- 渲染基线 / 性能测试用的调试钩子 ---------- */

  /** 冻结 / 恢复主循环 */
  function freeze(flag: boolean): void {
    frozen = flag;
  }

  /** 把所有随时间累积的量复位到初始值 */
  function reset(): void {
    time = 0;
    accumulator = 0;
    hudTick = 0;
    clearTimers();
    SceneManager.resetMotion();
    AimGuide.resetMotion();
    CameraController.resetMotion();
    Effects.clear();
  }

  /** 以固定步长推进若干帧（不渲染） */
  function advance(steps: number, dt: number): void {
    for (let i = 0; i < steps; i++) update(dt);
  }

  /** 立即渲染一帧 */
  function renderNow(): void {
    SceneManager.render();
  }

  /** 供调试 / 自动化测试读取的状态快照 */
  function getSnapshot(): GameSnapshot {
    const b = BallPhysics.ball;
    return {
      state: GameState.current,
      hole: holeIndex + 1,
      par: course.def.par,
      strokes: strokes,
      total: totalStrokes(),
      club: clubId,
      power: aim.power,
      distance: BallPhysics.distanceToHole(),
      ball: { x: b.x, y: b.y, z: b.z, mode: b.mode },
      view: CameraController.mode,
      paused: paused,
    };
  }

  return {
    init: init,
    getSnapshot: getSnapshot,
    // 以下为内部函数，仅供调试 / 自动化测试使用
    _debug: {
      aim: aim,
      aimStart: aimStart,
      aimMove: aimMove,
      aimEnd: aimEnd,
      hit: hit,
      loadHole: loadHole,
      beginTurn: beginTurn,
      selectClub: selectClub,
      setPaused: setPaused,
      freeze: freeze,
      reset: reset,
      advance: advance,
      renderNow: renderNow,
      get course(): GameCourse {
        return course;
      },
    },
  };
})();
```

Task 2 的版本加上画质接线：`init()` 里调用 `Quality.init()`；主循环每帧取未夹取的帧时间 `rawMs`，交给 `Quality.frame(rawMs)`（自动降档）与 `Perf.frame(rawMs)`（帧率浮层）。相对 Task 2 只有 7 行新增、1 行删除。

**`apps/game/tests/render-baseline.ts`**（覆盖，SHA-256：`f8c831d3ece29bc56d0ed8bd5b7587d11f06827d012d00892579cf8e2beaf249`）

```ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";

/**
 * 渲染基线：冻结主循环 → 复位 → 固定步长推进 → 渲染一帧 → 与 tests/baselines/*.png 逐像素比较。
 *
 *   bun run tests/render-baseline.ts                                   校验（CI 用）
 *   bun run tests/render-baseline.ts -- --update --only=menu-120-grade 重新生成指定基线
 *
 * menu-120 / menu-600 / menu-1800 是 1.0 的黄金画面，只能由 render-golden.ts 从 legacy/golf.html 生成；
 * 这里拒绝覆盖它们（加 --force 才允许）。menu-120-grade / menu-120-bloom 没有 1.0 对应物，
 * 是新构建自己的回归基线。
 *
 * 判定：单通道差 > 8 的像素不超过总像素的 0.1%，且最大差不超过 64。
 * 只在软件渲染（SwiftShader）下做像素比对；其他渲染器默认跳过，
 * 加 RENDER_BASELINE_STRICT=1 强制比对。
 */

// window.SunnyGolf 的类型由 src/main.ts 的 declare global 提供，这里不要重复声明

const VIEWPORT = { width: 640, height: 768 };
const SIGNIFICANT = 8;
const MAX_BAD_RATIO = 0.001;
const MAX_DIFF = 64;

interface Case {
  name: string;
  query: string;
  steps: number;
  /** 1.0 的黄金画面：只能由 render-golden.ts 生成 */
  golden: boolean;
}

const CASES: Case[] = [
  { name: "menu-120", query: "post=off&scale=1&auto=0", steps: 120, golden: true },
  { name: "menu-600", query: "post=off&scale=1&auto=0", steps: 600, golden: true },
  { name: "menu-1800", query: "post=off&scale=1&auto=0", steps: 1800, golden: true },
  { name: "menu-120-grade", query: "post=grade&scale=1&auto=0", steps: 120, golden: false },
  { name: "menu-120-bloom", query: "post=bloom&scale=1&auto=0", steps: 120, golden: false },
];

const update = process.argv.includes("--update");
const force = process.argv.includes("--force");
const strict = process.env.RENDER_BASELINE_STRICT === "1";
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? new Set(onlyArg.slice("--only=".length).split(",").filter(Boolean)) : null;
const baseDir = join(import.meta.dir, "baselines");
const distUrl = pathToFileURL(join(import.meta.dir, "..", "dist", "index.html")).href;

const browser = await chromium.launch();
let failed = false;
let written = 0;

async function openPage(query: string): Promise<{ page: Page; problems: string[] }> {
  const page = await browser.newPage({ viewport: VIEWPORT, hasTouch: true });
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/GL Driver Message|\[\.WebGL-/.test(m.text())) return;
    problems.push("console: " + m.text());
  });
  await page.goto(distUrl + "?" + query);
  await page.waitForFunction(
    () => {
      const G = window.SunnyGolf;
      return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
    },
    null,
    { timeout: 30000 },
  );
  return { page, problems };
}

function rendererName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const gl = window.SunnyGolf.SceneManager.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  });
}

function capture(page: Page, steps: number) {
  return page.evaluate((steps: number) => {
    const G = window.SunnyGolf;
    const d = G.Game._debug;
    d.freeze(true);
    d.reset();
    d.advance(steps, 1 / 60);
    d.renderNow();
    const canvas = G.SceneManager.renderer.domElement;
    return {
      png: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
      calls: G.SceneManager.renderer.info.render.calls,
    };
  }, steps);
}

function compare(page: Page, steps: number, baselineB64: string) {
  return page.evaluate(
    async (args: { steps: number; baselineB64: string; significant: number }) => {
      const G = window.SunnyGolf;
      const d = G.Game._debug;
      const canvas = G.SceneManager.renderer.domElement;
      // 先把基线图解码好；之后的复位、推进、渲染、读像素必须在同一个同步块里完成
      const img = new Image();
      img.src = "data:image/png;base64," + args.baselineB64;
      await img.decode();
      d.freeze(true);
      d.reset();
      d.advance(args.steps, 1 / 60);
      d.renderNow();
      const t = document.createElement("canvas");
      t.width = canvas.width;
      t.height = canvas.height;
      const ctx = t.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
      ctx.drawImage(img, 0, 0);
      const base = ctx.getImageData(0, 0, t.width, t.height).data;
      ctx.drawImage(canvas, 0, 0);
      const cur = ctx.getImageData(0, 0, t.width, t.height).data;
      let maxDiff = 0;
      let bad = 0;
      const total = t.width * t.height;
      for (let i = 0; i < total * 4; i += 4) {
        const diff = Math.max(
          Math.abs(base[i] - cur[i]),
          Math.abs(base[i + 1] - cur[i + 1]),
          Math.abs(base[i + 2] - cur[i + 2]),
        );
        if (diff > maxDiff) maxDiff = diff;
        if (diff > args.significant) bad++;
      }
      return {
        width: t.width,
        height: t.height,
        baseWidth: img.naturalWidth,
        baseHeight: img.naturalHeight,
        total,
        maxDiff,
        bad,
      };
    },
    { steps, baselineB64, significant: SIGNIFICANT },
  );
}

if (update) mkdirSync(baseDir, { recursive: true });

let renderer = "";
for (const c of CASES) {
  const { page, problems } = await openPage(c.query);
  if (!renderer) renderer = await rendererName(page);
  const file = join(baseDir, c.name + ".png");
  const write = update && (only === null || only.has(c.name));

  if (write && c.golden && !force) {
    console.error(
      c.name + " 是 1.0 黄金基线，只能由 render-golden.ts 生成；确实要覆盖请加 --force",
    );
    failed = true;
  } else if (write) {
    const shot = await capture(page, c.steps);
    writeFileSync(file, Buffer.from(shot.png.slice(shot.png.indexOf(",") + 1), "base64"));
    written++;
    console.log(
      "updated " + c.name + " " + shot.width + "x" + shot.height + " calls=" + shot.calls,
    );
  } else if (!/SwiftShader/i.test(renderer) && !strict) {
    console.log("skip " + c.name + "（渲染器不是 SwiftShader：" + renderer + "）");
  } else if (!existsSync(file)) {
    console.error("缺少基线 " + file + "，先运行：bun run tests/render-golden.ts");
    failed = true;
  } else {
    const r = await compare(page, c.steps, readFileSync(file).toString("base64"));
    const sizeOk = r.baseWidth === r.width && r.baseHeight === r.height;
    const ratio = r.bad / r.total;
    const ok = sizeOk && ratio <= MAX_BAD_RATIO && r.maxDiff <= MAX_DIFF;
    console.log(
      (ok ? "ok   " : "FAIL ") +
        c.name +
        " maxDiff=" +
        r.maxDiff +
        " bad=" +
        r.bad +
        "/" +
        r.total +
        (sizeOk
          ? ""
          : " 尺寸不一致 " + r.baseWidth + "x" + r.baseHeight + " vs " + r.width + "x" + r.height),
    );
    if (!ok) failed = true;
  }

  if (problems.length) {
    failed = true;
    console.error(c.name + " 页面报错：\n" + problems.join("\n"));
  }
  await page.close();
}

await browser.close();
if (failed) process.exit(1);
console.log(written > 0 ? "render baselines updated (" + written + ")" : "render baseline ok");
```

五个用例：三个 1.0 黄金用例，加 `menu-120-grade` 与 `menu-120-bloom`（新构建自己的回归基线，没有 1.0 对应物）。

### 步骤

1. 写入七个文件并逐个核对 SHA-256。

2. `bun test`：57 个用例（45 + 12），零失败。也可以单独跑 `bun test ./apps/game/tests/perf-core.test.ts`（12 pass）。

3. 依次运行，全部零退出码：`bun run typecheck`、`bun run lint`、`bun run build`、`bun run check:levels`、`bun run test:smoke`、`bun run test:ui`、`bun run test:parity`。

4. 生成后期档位的基线。这一步会写两个 PNG 进 `apps/game/tests/baselines/`，要一起提交：

`bun run apps/game/tests/render-baseline.ts -- --update --only=menu-120-grade,menu-120-bloom`

预期输出：

```text
updated menu-120-grade 640x768 calls=24
updated menu-120-bloom 640x768 calls=37
render baselines updated (2)
```

5. `bun run test:render`。预期五行 `ok` 加 `render baseline ok`；三个黄金用例的数字与 Task 2 相同，`menu-120-grade` 与 `menu-120-bloom` 是刚生成的基线（`maxDiff=0`）：

```text
ok   menu-120 maxDiff=10 bad=1/491520
ok   menu-600 maxDiff=3 bad=0/491520
ok   menu-1800 maxDiff=8 bad=0/491520
ok   menu-120-grade maxDiff=0 bad=0/491520
ok   menu-120-bloom maxDiff=0 bad=0/491520
render baseline ok
```

6. `bun run test:hot`。预期末行 `hot alloc ok` 且 `gated=0`。参考输出（函数数、调用数、`allocation sites`、`informational` 允许小幅波动）：

```text
window menu functions=123 calls=739018 "menu"
window aim functions=116 calls=986439 "aiming"
window charge functions=168 calls=1186452 0.5425347222222222
window flight functions=219 calls=173231 {"frames":172,"state":"aiming"}
scanned files=63 allocation sites=567 markers=54 steady functions=180 flight functions=219 gated=0 informational=10
hot alloc ok
```

7. 帧率浮层与自动降档实测。写入一次性脚本 `scratch/m2a-overlay-check.ts`（不进仓库，SHA-256：`3436ff2bdda162a5bba3fd5229e7dc9187fb58d3932a305cc56f041c25c3a38c`）：

```ts
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

/* 一次性检查：?fps=1 的帧率浮层与自动降档（软件渲染下约 9 秒后从调色降到直出） */

const here = import.meta.dir;
const outDir = join(here, "out");
mkdirSync(outDir, { recursive: true });
const url = pathToFileURL(join(here, "..", "apps", "game", "dist", "index.html")).href;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 768 }, hasTouch: true });
await page.goto(url + "?fps=1");
await page.waitForFunction(
  () => {
    const G = window.SunnyGolf;
    return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
  },
  null,
  { timeout: 30000 },
);
const read = () =>
  page.evaluate(() => {
    const G = window.SunnyGolf;
    const perf = document.querySelector('[data-slot="perf"]');
    const toast = document.querySelector('[data-slot="toast"]');
    return {
      step: G.Quality.step,
      auto: G.Quality.auto,
      perfVisible: G.Perf.visible,
      perfText: perf ? perf.textContent : null,
      toastOn: toast ? toast.getAttribute("data-on") : null,
      toastText: toast ? toast.textContent : null,
      pixelRatio: G.SceneManager.renderer.getPixelRatio(),
    };
  });
console.log("t=0 " + JSON.stringify(await read()));
await page.waitForTimeout(7000);
console.log("t=7 " + JSON.stringify(await read()));
await page.screenshot({ path: join(outDir, "fps-overlay.png") });
await page.waitForTimeout(7000);
console.log("t=14 " + JSON.stringify(await read()));
await browser.close();
```

运行 `bun run scratch/m2a-overlay-check.ts`，预期三行 `t=0` / `t=7` / `t=14`：

- `t=0`：`step` 是 `{"post":"grade","scale":1}`（无头 Chromium 带触屏，判定为移动端），`perfVisible: true`，`perfText` 形如 `10 fps · 97.2 ms · grade · ×1.00 · 24 calls`。
- `t=7`：软件渲染下仍然很慢，档位还没降。
- `t=14`：`step` 变成 `{"post":"off","scale":1}`，`toastText` 是 `画质已自动调整直出`（标题与描述拼在一起），`perfText` 形如 `46 fps · 21.7 ms · off · ×1.00 · 16 calls`。

帧率与帧时间的具体数字取决于本机渲染器。不是软件渲染时可能全程不降档，那就只核对浮层文字、档位与 `pixelRatio`，把结果写进报告。脚本会写一张截图到 `scratch/out/fps-overlay.png`，用读图工具打开确认浮层在左上角、样式正常。

看完用一条顶层命令删掉脚本：`rm "scratch/m2a-overlay-check.ts"`。

8. 产物大小：`apps/game/dist/index.html` 约 724,510 字节（上限 740,000）。

9. 提交：`feat: 画质档位、自动降档与帧率浮层`

提交里要有三个新源文件、`perf-core.test.ts`、被覆盖的 `main.ts` / `game.ts` / `render-baseline.ts`，以及 `apps/game/tests/baselines/menu-120-grade.png` 与 `menu-120-bloom.png`。

## Task 4：文档、ADR、changeset 与收尾

目标：把 M2a 的架构决策、脚本与性能检查写进文档，登记变更条目，最后跑完整流水线。

### 整文件写入

**`docs/adr/0003-render-pipeline-and-quality-ladder.md`**（新增，SHA-256：`89b714fee7082cb4d23b9a530403c272c31b83560b0f5148164e93d4d65f6944`）

```md
# ADR 0003：渲染管线分档，主循环零临时对象

- 状态：已采纳
- 日期：2026-12-04

## 背景

M2 要把「六条性能生死线」落到代码里：锁像素比、固定步长、零 GC 抖动、合批、低开销光影、防误触。1.0 的主循环每帧都会新建临时向量、事件对象与界面文本；远景的云朵与远山是几十个独立网格；Three.js 停在 0.160。画面必须保持 1.0 的观感，否则前面几个里程碑的对照就失去意义。

## 决定

1. Three.js 升到 0.187.0，源码零改动。
2. 新增 `RenderPipeline`：直出 / 调色 / 泛光三档，离屏缓冲带多重采样抗锯齿；直出档与 1.0 逐像素一致。
3. 画质档位链：泛光 → 调色 → 直出 → ×0.75 → ×0.5。起始档位按设备能力选；连续慢帧自动降档，降了没变快就退回上一档并锁定。判定逻辑放纯逻辑模块 `perf-core.ts`，可在 Bun 里单测。
4. 云朵与远山各自合成一个 `InstancedMesh`。
5. 主循环与物理步进零临时对象：物理事件改成对象池，界面高频数值走文本表，手势对象与画布基准复用。
6. 用检查器把关而不是靠约定：`test:hot`（静态分配写法 × 精确覆盖率执行集合）判定热路径，`test:render` 与 1.0 黄金画面逐像素比对。

## 理由

后期处理与降分辨率是手机上最有效的两个旋钮，但必须在帧率不足时才动，并且不能把画面改得不像 1.0；把判定逻辑与渲染隔离，才能在没有 GPU 的环境里测。零分配靠检查器而不是代码评审，因为一次评审很难覆盖每帧执行的全部函数。合批把远景的绘制调用从几十次降到两次，代价只是每帧重算几十个矩阵。

## 后果

- 物理事件接口变了：`events` 是只读数组，消费方要读 `eventCount` 并在消费后调用 `clearEvents()`。
- 直出档之外的画面与 1.0 有可见差异（调色、泛光），由新构建自己的回归基线把关。
- `test:hot` 需要未压缩构建（`apps/game/dist-hot/`）与无头 Chromium；`test:render` 只在软件渲染下做像素比对，其他渲染器默认跳过。
- 产物从 625,533 字节涨到约 724,510 字节（three 0.187 与后期处理通道），上限定为 740,000 字节。
```

**`.changeset/m2a-perf-and-render.md`**（新增，SHA-256：`5759767d873c0241cd59aaa795f37658e0258ffd307017aa2478be22288452b3`）

```md
---
"@sunny-golf/core": minor
"@sunny-golf/game": minor
---

渲染管线分档与自动降档、远景 InstancedMesh 合批、主循环零临时对象分配；Three.js 升到 0.187.0；新增渲染基线与热路径零分配检查
```

### 精确替换

下面每个代码块里的内容都是文件里的原文，逐字替换，不要改写周围代码。

**`README.md`**

第一处，脚本表：在下面这一行之后插入两行。

```markdown
| `bun run test:parity` | 新旧版本行为对照（只在本地跑，旧版需要联网） |
```

要插入的两行：

```markdown
| `bun run test:render` | 渲染基线：新构建与 1.0 黄金画面逐像素比对（只在软件渲染下比对） |
| `bun run test:hot` | 热路径零分配检查：先构建未压缩产物到 `apps/game/dist-hot/`，再检查主循环与物理步进有没有临时对象分配 |
```

第二处，脚本表：把

```markdown
| `bun run ci` | 类型检查、lint、构建、关卡校验、单元测试、冒烟、界面布局与对照依次执行 |
```

换成

```markdown
| `bun run ci` | 类型检查、lint、构建、关卡校验、单元测试、冒烟、界面布局、对照、渲染基线与热路径检查依次执行 |
```

第三处，「开发工具」代码块里的注释：把

```text
# 完整流水线：类型检查、lint、构建、关卡校验、单测、冒烟、界面布局、对照
```

换成

```text
# 完整流水线：类型检查、lint、构建、关卡校验、单测、冒烟、界面布局、对照、渲染基线、热路径检查
```

第四处，在 `## 目录` 这一行之前插入一节：

```markdown
## 性能与画质

- 设备像素比锁在 `min(devicePixelRatio, 2)`，自动降档时再乘 0.75 / 0.5。
- 物理用 1/120 秒固定步长加累加器，渲染按帧插值；主循环与物理步进不创建临时对象，由 `bun run test:hot` 把关。
- 云朵与远山各自合成一个 `InstancedMesh`，远景的绘制调用从几十次降到两次。
- 画质档位：泛光 → 调色 → 直出 → 分辨率 75% → 分辨率 50%。起始档位按设备能力选；连续 90 帧慢于 22 ms 降一档，降了没变快就退回上一档并锁定。
- 地址栏参数：`?post=off|grade|bloom`、`?scale=0.5..1`（指定后关闭自动降档）、`?auto=0`、`?fps=1`（帧率浮层）。
- 画面与 1.0 的黄金画面逐像素比对（`bun run test:render`），容差：单通道差 > 8 的像素不超过 0.1%，最大差不超过 64。
```

**`CONTRIBUTING.md`**

在文件末尾追加一节：

```markdown
## 性能

- 主循环（`requestAnimationFrame` 回调）与物理步进里不要 `new`、不要闭包、对象与数组字面量、模板字符串、展开与数组方法；临时对象放在模块顶层或闭包变量里预分配并复用。
- `bun run test:hot` 判定「稳态窗口里执行过的函数」里有没有分配写法：菜单、瞄准、蓄力三个窗口判定全部扫描目录，飞行窗口不判定界面目录，`audio.ts` 整个文件豁免。确实要分配的事件驱动位置，在该行加 `// alloc-ok: 原因`。
- 界面高频数值的文本走 `apps/game/src/ui/text.ts` 的文本表，不要每次拼字符串。
- 重复物体用 `InstancedMesh`，实例矩阵的临时对象在初始化时预分配。
- 渲染改动后跑 `bun run test:render`：与 1.0 黄金画面的差异必须在容差内。1.0 的黄金基线只能由 `apps/game/tests/render-golden.ts` 从 `legacy/golf.html` 重新生成，不要用 `render-baseline.ts --update` 覆盖。
- 产物大小上限 740,000 字节（`apps/game/dist/index.html`），超过先查是不是引入了不该进浏览器包的依赖。
```

**`docs/architecture.md`**

第一处，模块表：在下面这一行之后插入四行。

```markdown
| Game | `apps/game/src/game.ts` | 主循环、流程调度、计分 |
```

要插入的四行：

```markdown
| RenderPipeline | `apps/game/src/render-pipeline.ts` | 渲染管线：直出 / 调色 / 泛光，离屏缓冲与多重采样 |
| perf-core | `apps/game/src/perf-core.ts` | 画质档位链、自动降档、地址栏参数与起始档位的纯逻辑（可在 Bun 里单测） |
| Quality | `apps/game/src/quality.ts` | 画质档位的接线：设备能力、渲染管线、每帧帧时间、降档提示 |
| Perf | `apps/game/src/perf.ts` | 帧率浮层（`?fps=1`） |
```

第二处，在文件末尾追加一节：

```markdown
## 渲染管线与画质档位

`RenderPipeline` 包住 `WebGLRenderer`：直出（off）直接渲染到画布，与 1.0 完全一致；调色（grade）把场景画进带多重采样抗锯齿的离屏缓冲，再做饱和度与暗角；泛光（bloom）在调色前加一层泛光，不支持半浮点渲染目标的设备自动回退到调色。离屏缓冲与各个通道在第一次用到后期处理时才创建。一帧可能包含多个通道，绘制统计由管线手动清零。

画质档位是一条链：泛光 → 调色 → 直出 → 直出 ×0.75 → 直出 ×0.5。起始档位由 `perf-core.ts` 的 `initialLevel()` 按设备能力选（内存 ≤ 2 GB 或核心 ≤ 2 → 直出，移动端 → 调色，桌面端内存或核心 ≥ 8 → 泛光）。`createAutoQuality()` 每帧收一个帧时间：连续 90 帧慢于 22 ms 降一档；降档后观察 240 帧，平均帧时间没降到原来的 92% 以下就退回上一档并锁定（瓶颈不在画质）；超过 250 ms 的帧（切后台）不计入。`Quality` 负责接线：读地址栏参数、初始化管线、每帧把帧时间交给降档器、降档时提示玩家。指定 `?post=` 或 `?scale=` 时关闭自动降档。

判定逻辑与渲染、DOM 完全隔离，所以 `apps/game/tests/perf-core.test.ts` 能在 Bun 里直接测。`?fps=1` 打开帧率浮层，显示帧率、帧时间、后期档位、像素比与绘制调用。
```

### 步骤

1. 写入两个新文件并核对 SHA-256；应用三份文档的精确替换。

2. `bun run ci`：零退出码。这条流水线现在包含 `test:render` 与 `test:hot`，会先构建再比对，最后构建未压缩产物并跑热路径检查。

3. 提交：`docs: 补充渲染管线、画质档位与性能检查的说明`

提交里要有 ADR、changeset 与三份文档的改动。

## 收尾

### 交付

完成后 `main` 上应该有 5 个新提交（Task 0 到 Task 4），工作区干净：`git status --short` 只剩 `docs/superpowers/` 下主会话的提案与计划文件。

不要推送、不要建分支、不要部署。

### 报告

最终报告用中文，包含：

1. 五个提交的哈希与标题。
2. 每一步验收命令的实际输出末行：类型检查与 lint 的退出码、构建字节数、关卡校验、`bun test` 的用例数、冒烟、界面布局、对照、`test:render` 的五行、`test:hot` 的 `gated` 与末行。
3. 任何与本计划不一致的地方：多改的文件、少改的文件、输出与预期不同的命令、SHA-256 不一致的文件及原因。
4. 没能完成或没能验证的项。

### 已知限制

下面这些写进报告即可，不要当成缺陷去修：

- 帧率、帧时间与自动降档的实测数字来自无头 Chromium 的软件渲染；真机帧率没有验证。
- `test:render` 只在软件渲染下做像素比对，其他渲染器默认跳过（`RENDER_BASELINE_STRICT=1` 强制比对）。
- 页面隐藏时的自动暂停没有验证。
- 热路径检查看不见库内部的分配（例如 three 的 `lookAt`、`invert`），那部分靠人工审查。
- 画质设置界面没有做，只有地址栏参数与自动降档。

### 注意

- 不要在 `scratch/` 下留 `*.test.ts`：根目录的 `bun test` 会扫描整个工作区。
- `apps/game/tests/screenshots/` 与 `apps/game/dist-hot/` 都在 `.gitignore` 里，不要用 `git add -f` 把它们加进提交。
