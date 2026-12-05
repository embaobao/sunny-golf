import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = join(import.meta.dir, "..", "..", "..");
const legacy = pathToFileURL(join(root, process.env.LEGACY_HTML || "legacy/golf.html")).href;
const next = pathToFileURL(join(root, "apps", "game", "dist", "index.html")).href;

/** 一次击球后的球位快照 */
interface BallSnapshot {
  x: number;
  y: number;
  z: number;
  mode: string;
}

const browser = await chromium.launch();
const results: { name: string; ball: BallSnapshot; strokes: number }[] = [];
for (const [name, url] of [
  ["legacy", legacy],
  ["new", next],
]) {
  const page = await browser.newPage({ viewport: { width: 640, height: 768 }, hasTouch: true });
  await page.goto(url);
  await page.waitForFunction(
    () => {
      const G = window.SunnyGolf;
      return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
    },
    null,
    { timeout: 30000 },
  );
  await page.getByRole("button", { name: "开始挥杆" }).click();
  // 新版：开始挥杆后先进地区选择屏，选第一个地区（晨露湾）再开打；
  // 旧版没有这一步。比对的口径不变：都是第 1 洞的一次击球。
  const regionCard = page.locator('[data-slot="region-card"][data-region="morning-bay"]');
  if (await regionCard.count()) {
    await regionCard.first().click();
  }
  await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
    timeout: 15000,
  });
  await page.evaluate(async () => {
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
    fire("touchend", [[sx, sy + L]]);
  });
  await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
    timeout: 60000,
  });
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
