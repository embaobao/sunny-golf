import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const file = pathToFileURL(join(import.meta.dir, "..", "dist", "index.html")).href;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 768 }, hasTouch: true });
const problems: string[] = [];
// Chromium 的 GPU 进程会把驱动层性能提示转发到页面控制台（如 "GL Driver Message ... GPU stall"），
// 旧版本同样会出现，且与页面代码无关，这里只保留应用自身抛出的错误与告警。
const isBrowserNoise = (text: string): boolean => /GL Driver Message|\[\.WebGL-/.test(text);
page.on("console", (m) => {
  if (m.type() !== "error" && m.type() !== "warning") return;
  if (isBrowserNoise(m.text())) return;
  problems.push(m.type() + ": " + m.text());
});
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));

await page.goto(file);
await page.waitForFunction(
  () => {
    const G = window.SunnyGolf;
    return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
  },
  null,
  { timeout: 30000 },
);

await page.getByRole("button", { name: "开始挥杆" }).click();
await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
  timeout: 15000,
});

// 用合成触摸事件完成一次下拉蓄力并击球
const shot = await page.evaluate(async () => {
  const G = window.SunnyGolf;
  const canvas = document.getElementById("scene") as HTMLCanvasElement;
  const mk = (x: number, y: number) =>
    new Touch({ identifier: 1, target: canvas, clientX: x, clientY: y });
  const fire = (type: string, pts: number[][]) =>
    canvas.dispatchEvent(
      new TouchEvent(type, {
        cancelable: true,
        bubbles: true,
        touches: pts.map((p) => mk(p[0], p[1])),
        targetTouches: pts.map((p) => mk(p[0], p[1])),
        changedTouches: pts.map((p) => mk(p[0], p[1])),
      }),
    );
  const sx = innerWidth / 2,
    sy = innerHeight * 0.5;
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

await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
  timeout: 60000,
});
const snap = await page.evaluate(() => window.SunnyGolf.Game.getSnapshot());
if (snap.strokes !== 1) throw new Error("杆数应为 1，实际 " + snap.strokes);

await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("smoke ok");
