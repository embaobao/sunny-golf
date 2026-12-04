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
