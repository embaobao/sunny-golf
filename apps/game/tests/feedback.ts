import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";

/**
 * 反馈测试：动态效果（拖尾 / 速度线 / 落地粒子 / 慢动作 / 彩带 / 风粒子）
 *
 *   bun run tests/feedback.ts
 *
 * 用法：冻结主循环 → _debug.advance() 确定性地推进 → 断言各效果的状态，
 * 并把每个阶段的截图写到 scratch/out/feedback/ 供人工查看。
 *
 * 真实推杆的物理路径由 tests/smoke.ts 覆盖；这里用 _debug.puttToHole()
 * 直接把球放到洞口旁边，走真实的进洞判定。
 */

// window.SunnyGolf 的类型由 src/main.ts 的 declare global 提供，这里不要重复声明。

const distUrl = pathToFileURL(join(import.meta.dir, "..", "dist", "index.html")).href;
const OUT = join(import.meta.dir, "..", "..", "..", "scratch", "out", "feedback");
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: "390x844", width: 390, height: 844 },
  { name: "844x390", width: 844, height: 390 },
];

const problems: string[] = [];

function expect(condition: boolean, message: string): void {
  if (!condition) problems.push("断言失败: " + message);
}

/** 渲染一帧并把画布存成 PNG */
async function shot(page: Page, name: string): Promise<void> {
  const png = await page.evaluate(() => {
    const G = window.SunnyGolf;
    G.Game._debug.renderNow();
    return G.SceneManager.renderer.domElement.toDataURL("image/png");
  });
  writeFileSync(join(OUT, name + ".png"), Buffer.from(png.slice(png.indexOf(",") + 1), "base64"));
}

/** 找一个指定地表的点（球洞周围的扫描） */
async function findSurface(
  page: Page,
  surface: string,
  radius: number,
): Promise<{ x: number; z: number; y: number } | null> {
  return page.evaluate(
    (args: { surface: string; radius: number }) => {
      const c = window.SunnyGolf.Game._debug.course;
      for (let r = 4; r <= args.radius; r += 1) {
        for (let a = 0; a < 24; a++) {
          const ang = (a / 24) * Math.PI * 2;
          const x = c.hole.x + Math.cos(ang) * r;
          const z = c.hole.z + Math.sin(ang) * r;
          if (c.surfaceAt(x, z) === args.surface) {
            return { x: x, z: z, y: c.heightAt(x, z) };
          }
        }
      }
      return null;
    },
    { surface: surface, radius: radius },
  );
}

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
    hasTouch: true,
  });
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/GL Driver Message|\[\.WebGL-/.test(m.text())) return;
    problems.push("console: " + m.text());
  });

  await page.goto(distUrl);
  await page.waitForFunction(
    () => {
      const G = window.SunnyGolf;
      return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
    },
    null,
    { timeout: 30000 },
  );

  /* ---------- 菜单：新效果一个都不能出现 ---------- */
  const menu = await page.evaluate(() => {
    const G = window.SunnyGolf;
    const d = G.Game._debug;
    d.freeze(true);
    d.reset();
    d.advance(30, 1 / 60);
    d.renderNow();
    return {
      state: G.Game.getSnapshot().state,
      trail: G.Trail.active,
      lines: G.SpeedLines.active,
      confetti: G.Confetti.alive,
      wind: G.Wind.active,
      particles: G.Effects.stats().alive,
    };
  });
  expect(menu.state === "menu", vp.name + " 初始状态应是 menu，实际 " + menu.state);
  expect(menu.trail === false, vp.name + " 菜单里不应有拖尾");
  expect(menu.lines === false, vp.name + " 菜单里不应有速度线");
  expect(menu.confetti === 0, vp.name + " 菜单里不应有彩带");
  expect(menu.wind === false, vp.name + " 菜单里不应有风粒子");
  expect(menu.particles === 0, vp.name + " 菜单里不应有粒子");
  await shot(page, vp.name + "-1-menu");

  /* ---------- 开局 ---------- */
  await page.evaluate(() => window.SunnyGolf.Game._debug.freeze(false));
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
  await page.evaluate(() => window.SunnyGolf.Game._debug.freeze(true));

  /* ---------- 飞行：拖尾与速度线都要激活 ---------- */
  const flight = await page.evaluate(() => {
    const G = window.SunnyGolf;
    const d = G.Game._debug;
    d.reset();
    d.selectClub("driver");
    d.aimStart(200, 400);
    d.aimMove(200, 400 + G.InputController.maxPullPx() * 0.85);
    d.aimEnd();
    let trail = false;
    let lines = false;
    let frames = 0;
    let speed = 0;
    for (let i = 0; i < 240; i++) {
      d.advance(1, 1 / 60);
      frames++;
      if (G.Trail.active) trail = true;
      if (G.SpeedLines.active) lines = true;
      const b = G.BallPhysics.ball;
      speed = Math.hypot(b.vx, b.vy, b.vz);
      if (trail && lines && frames > 40) break;
    }
    return {
      trail: trail,
      lines: lines,
      frames: frames,
      speed: speed,
      samples: G.Trail.samples,
      lineAlive: G.SpeedLines.alive,
      state: G.Game.getSnapshot().state,
    };
  });
  expect(flight.state === "ballFlying", vp.name + " 击球后应进入飞行，实际 " + flight.state);
  expect(flight.trail === true, vp.name + " 飞行中拖尾应激活");
  expect(flight.lines === true, vp.name + " 飞行中速度线应激活");
  expect(flight.samples > 1, vp.name + " 拖尾应有采样点，实际 " + flight.samples);
  expect(flight.lineAlive > 0, vp.name + " 速度线应有存活线条，实际 " + flight.lineAlive);
  await shot(page, vp.name + "-2-flight");

  /* ---------- 落地粒子：沙坑是柔度 1，果岭是清晰颗粒 ---------- */
  const sandSpot = await findSurface(page, "sand", 90);
  expect(sandSpot !== null, vp.name + " 球场里应能找到沙坑");
  const greenSpot = await findSurface(page, "green", 40);
  expect(greenSpot !== null, vp.name + " 球场里应能找到果岭");

  const drop = async (spot: { x: number; y: number; z: number } | null) =>
    page.evaluate((s: { x: number; y: number; z: number } | null) => {
      const G = window.SunnyGolf;
      const d = G.Game._debug;
      if (!s) return null;
      const b = G.BallPhysics.ball;
      G.Effects.clear();
      b.x = b.px = s.x;
      b.z = b.pz = s.z;
      b.y = b.py = s.y + 3;
      b.vx = 0;
      b.vy = 0;
      b.vz = 0;
      b.mode = "air";
      b.landed = false;
      b.bounces = 0;
      G.GameState.force("ballFlying");
      let out = null;
      for (let i = 0; i < 240; i++) {
        d.advance(1, 1 / 60);
        const st = G.Effects.stats();
        if (st.alive > 0) {
          out = { alive: st.alive, softAlive: st.softAlive, maxSoft: st.maxSoft };
          break;
        }
      }
      return out;
    }, spot);

  const sand = await drop(sandSpot);
  expect(sand !== null, vp.name + " 沙坑落地应产生粒子");
  expect(
    sand !== null && sand.maxSoft > 0.5 && sand.softAlive > 0,
    vp.name + " 沙坑落地应是柔度 1 的沙尘，实际 " + JSON.stringify(sand),
  );
  // 再推进几帧，让沙尘团散开再截图
  await page.evaluate(() => window.SunnyGolf.Game._debug.advance(12, 1 / 60));
  await shot(page, vp.name + "-3-sand");

  const green = await drop(greenSpot);
  expect(green !== null, vp.name + " 果岭落地应产生粒子");
  expect(
    green !== null && green.maxSoft < 0.5,
    vp.name + " 果岭落地应是清晰颗粒，实际 " + JSON.stringify(green),
  );

  /* ---------- 进洞：慢动作被触发过，彩带激活，holed 后回到 1 ---------- */
  const holeOut = await page.evaluate(() => {
    const G = window.SunnyGolf;
    const d = G.Game._debug;
    d.reset();
    d.puttToHole();
    let minScale = 1;
    let confetti = 0;
    let holed = false;
    let scaleAfter = 1;
    for (let i = 0; i < 400; i++) {
      d.advance(1, 1 / 60);
      const f = d.feel();
      if (f.timeScale < minScale) minScale = f.timeScale;
      if (G.Confetti.alive > 0) confetti = G.Confetti.alive;
      if (G.Game.getSnapshot().state === "holed") {
        holed = true;
        scaleAfter = f.timeScale;
        break;
      }
    }
    return {
      minScale: minScale,
      confetti: confetti,
      holed: holed,
      scaleAfter: scaleAfter,
    };
  });
  expect(holeOut.holed === true, vp.name + " 应该能进洞");
  expect(
    holeOut.minScale < 0.95,
    vp.name + " 接近洞杯时应触发慢动作，实际最小 timeScale=" + holeOut.minScale,
  );
  expect(holeOut.confetti > 0, vp.name + " 进洞应有彩带，实际 " + holeOut.confetti);
  expect(holeOut.scaleAfter === 1, vp.name + " 进洞后时间缩放应回到 1，实际 " + holeOut.scaleAfter);
  // 再推进几帧，让彩带散开再截图
  await page.evaluate(() => window.SunnyGolf.Game._debug.advance(14, 1 / 60));
  await shot(page, vp.name + "-4-holed");
  // 彩带落到地面后停住淡出（进洞约 1.6 秒后）
  await page.evaluate(() => window.SunnyGolf.Game._debug.advance(84, 1 / 60));
  await shot(page, vp.name + "-5-holed-late");

  await page.close();
}

await browser.close();

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("feedback ok：拖尾 / 速度线 / 落地粒子 / 慢动作 / 彩带 / 风粒子");
