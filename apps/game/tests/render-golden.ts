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
