import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

// window.SunnyGolf 的类型由 src/main.ts 的 declare global（SunnyGolfGlobal）提供，这里不要重复声明，
// 否则 TypeScript 会报「Subsequent property declarations must have the same type」。

const file = pathToFileURL(join(import.meta.dir, "..", "dist", "index.html")).href;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 768 }, hasTouch: true });
const problems: string[] = [];
// Chromium 的 GPU 进程会把驱动层性能提示转发到页面控制台（如 "GL Driver Message ... GPU stall"），
// 旧版本同样会出现，且与页面代码无关，这里只保留应用自身抛出的错误与告警。
const isBrowserNoise = (text: string) => /GL Driver Message|\[\.WebGL-/.test(text);
page.on("console", (m) => {
  if (m.type() !== "error" && m.type() !== "warning") return;
  if (isBrowserNoise(m.text())) return;
  problems.push(m.type() + ": " + m.text());
});
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));

function expect(condition: boolean, message: string): void {
  if (!condition) problems.push("断言失败: " + message);
}

// 旧版的全局最好成绩：这个键之后只读，不再写入
await page.addInitScript(() => {
  if (!window.localStorage.getItem("sunny-golf-3d.best.v1")) {
    window.localStorage.setItem("sunny-golf-3d.best.v1", "72");
  }
});

await page.goto(file);
await page.waitForFunction(
  () => {
    const G = window.SunnyGolf;
    return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
  },
  null,
  { timeout: 30000 },
);

/* ---------- 开始界面 ---------- */
const start = await page.evaluate(() => {
  const open = document.querySelector('[data-slot="screen"][data-open="true"]');
  return {
    title: open?.querySelector("h1")?.textContent ?? null,
    steps: open?.querySelectorAll("ol li").length ?? 0,
    button: open?.querySelector('[data-slot="button"]')?.textContent ?? null,
    hudOn: document.querySelector('[data-slot="hud"]')?.getAttribute("data-on") ?? null,
    texts: Array.from(open?.querySelectorAll("p") ?? []).map((p) => p.textContent ?? ""),
  };
});
expect(start.title === "晴空高尔夫", "开始界面标题 " + JSON.stringify(start));
expect(
  start.texts.includes("六地区十八洞 · 触控挥杆 · 真实弹道"),
  "开始界面副标题应按地区数与洞数生成，实际 " + JSON.stringify(start.texts),
);
expect(start.steps === 3, "玩法步骤应为 3 条");
expect(start.button === "开始挥杆", "开始按钮文案");
expect(start.hudOn === "false", "开始界面时 HUD 应隐藏");
const menuWind = await page.evaluate(() => {
  const pill = document.querySelector('[data-slot="wind-pill"]');
  return pill ? getComputedStyle(pill).display : null;
});
expect(menuWind === "none", "开始界面不应显示风标，实际 display=" + menuWind);

/* ---------- 菜单状态：小动物不显示 ---------- */
const menuAnimals = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  return { visible: d.animals.visible(), total: d.animals.total() };
});
expect(menuAnimals.visible === false, "开始界面不应显示动物");
expect(menuAnimals.total > 0, "第 1 洞应该已经生成了动物");

/* ---------- 菜单状态：点缀物（草丛、花、灌木）不显示 ---------- */
const menuDecor = await page.evaluate(() => window.SunnyGolf.Game._debug.decor.visible());
expect(menuDecor === false, "开始界面不应显示点缀物");

/* ---------- 菜单状态：地标与环境粒子不显示 ---------- */
const menuScenery = await page.evaluate(() => {
  const d = window.SunnyGolf.Game._debug;
  return { landmarks: d.landmarks.visible(), particles: d.particles.visible() };
});
expect(menuScenery.landmarks === false, "开始界面不应显示地标");
expect(menuScenery.particles === false, "开始界面不应显示环境粒子");

/* ---------- 菜单状态：道具栏、能量格与超级击球按钮都不出现 ---------- */
const menuGear = await page.evaluate(() => {
  const bar = document.querySelector('[data-slot="item-bar"]');
  const hud = document.querySelector('[data-slot="hud"]');
  return {
    hudOn: hud?.getAttribute("data-on") ?? null,
    hudOpacity: hud ? getComputedStyle(hud).opacity : null,
    barInDom: !!bar,
    barOpacity: bar ? getComputedStyle(bar).opacity : null,
  };
});
expect(menuGear.hudOn === "false", "菜单里 HUD 应隐藏");
expect(
  menuGear.hudOpacity === "0",
  "菜单里 HUD 应完全透明，道具栏与能量格都不出现，实际 opacity=" + menuGear.hudOpacity,
);

/* ---------- 地区选择屏 ---------- */
await page.getByRole("button", { name: "开始挥杆" }).click();
await page.waitForFunction(
  () => window.SunnyGolf.Game.getSnapshot().state === "regionSelect",
  null,
  { timeout: 15000 },
);
const regionSelect = await page.evaluate(() => {
  const open = document.querySelector('[data-slot="screen"][data-open="true"]');
  const cards = Array.from(document.querySelectorAll('[data-slot="region-card"]'));
  return {
    title: open?.querySelector("h2")?.textContent ?? null,
    cards: cards.length,
    names: cards.map((c) => c.querySelector('[data-slot="region-name"]')?.textContent ?? ""),
    labels: cards.map((c) => c.getAttribute("aria-label") ?? ""),
    holes: cards.map((c) => c.getAttribute("data-holes") ?? ""),
    stars: cards.map((c) => c.getAttribute("data-stars") ?? ""),
    best: cards.map((c) => c.getAttribute("data-best") ?? ""),
    legacy: document.querySelector('[data-slot="legacy-best"]')?.textContent ?? null,
    hudOn: document.querySelector('[data-slot="hud"]')?.getAttribute("data-on") ?? null,
  };
});
expect(regionSelect.title === "选择地区", "地区选择屏标题 " + regionSelect.title);
expect(regionSelect.cards === 6, "地区选择屏应有 6 张地区卡，实际 " + regionSelect.cards);
expect(
  regionSelect.names.join(",") === "晨露湾,松风拐角,镜湖长廊,沙漠峡谷,樱花庭院,雪峰",
  "地区名与顺序 " + regionSelect.names.join(","),
);
expect(
  regionSelect.holes.every((v) => v === "3"),
  "每个地区都是三洞 " + regionSelect.holes.join(","),
);
expect(
  regionSelect.stars.every((v) => v === "0"),
  "新档案的地区星数应为 0 " + regionSelect.stars.join(","),
);
expect(
  regionSelect.best.every((v) => v === ""),
  "新档案的地区最好成绩应为空 " + regionSelect.best.join(","),
);
for (let i = 0; i < regionSelect.labels.length; i++) {
  expect(
    regionSelect.labels[i].includes(regionSelect.names[i]),
    "地区卡的无障碍名称要含地区名 " + regionSelect.labels[i],
  );
}
expect(
  regionSelect.legacy === "旧版巡回最佳 72 杆",
  "地区选择屏底部应显示旧版巡回最佳，实际 " + regionSelect.legacy,
);
expect(regionSelect.hudOn === "false", "地区选择屏时 HUD 应隐藏");

/* ---------- 选一个地区开打 ---------- */
await page.locator('[data-slot="region-card"][data-region="morning-bay"]').click();
await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
  timeout: 15000,
});
const picked = await page.evaluate(() => {
  const s = window.SunnyGolf.Game.getSnapshot();
  return { region: s.region, regionName: s.regionName, hole: s.hole, tourIndex: s.tourIndex };
});
expect(picked.region === "morning-bay", "快照里的地区 id " + picked.region);
expect(picked.regionName === "晨露湾", "快照里的地区名 " + picked.regionName);
expect(picked.hole === 1, "快照里的洞号是地区内序号，实际 " + picked.hole);
expect(picked.tourIndex === 0, "快照里的巡回下标 " + picked.tourIndex);

/* ---------- HUD ---------- */
const hud = await page.evaluate(() => {
  const q = (sel: string) => document.querySelector(sel);
  const checked = document.querySelectorAll('[data-slot="club-button"][aria-checked="true"]');
  return {
    hudOn: q('[data-slot="hud"]')?.getAttribute("data-on") ?? null,
    hole: q('[data-slot="hole-label"]')?.textContent ?? null,
    clubs: document.querySelectorAll('[data-slot="club-button"]').length,
    checked: checked.length,
    toast: q('[data-slot="toast"]')?.textContent ?? null,
    toastOn: q('[data-slot="toast"]')?.getAttribute("data-on") ?? null,
    hintOn: q('[data-slot="hint"]')?.getAttribute("data-on") ?? null,
  };
});
expect(hud.hudOn === "true", "开局后 HUD 应显示");
expect(hud.hole === "晨露湾 · 第 1 洞", "洞号应为「晨露湾 · 第 1 洞」，实际 " + hud.hole);
expect(hud.clubs === 3, "球杆按钮应为 3 个");
expect(hud.checked === 1, "应只有一个选中的球杆");
expect(hud.toastOn === "true" && (hud.toast ?? "").includes("第 1 洞"), "开局提示 " + hud.toast);
expect(hud.hintOn === "true", "操作提示应显示");

/* ---------- 提示的时长从画出来之后才开始算 ---------- */
// 进洞后的第一帧要编译新着色器，慢设备上可能比提示本身还久。
// 这里把主线程卡住 1.5 秒（比提示的 0.6 秒久得多）再放行：提示仍应在显示。
await page.evaluate(
  () =>
    new Promise<boolean>((resolve) => {
      window.SunnyGolf.UIManager.toast("计时测试", "", "info", 600);
      requestAnimationFrame(() => {
        const end = performance.now() + 1500;
        while (performance.now() < end) {
          // 卡住主线程：这一帧画不出来
        }
        resolve(true);
      });
    }),
);
const toastAfterStall = await page.evaluate(
  () =>
    new Promise<string | null>((resolve) => {
      // 等三帧：放行后的第一帧里提示才开始计时，这时离 0.6 秒还远
      const step = (left: number): void => {
        if (left === 0) {
          resolve(document.querySelector('[data-slot="toast"]')?.getAttribute("data-on") ?? null);
          return;
        }
        requestAnimationFrame(() => step(left - 1));
      };
      step(3);
    }),
);
expect(
  toastAfterStall === "true",
  "主线程卡住比提示还久时提示不应提前消失，实际 " + toastAfterStall,
);
await page.evaluate(() => window.SunnyGolf.UIManager.hideToast());

/* ---------- 对局中：地标与环境粒子显示 ---------- */
const playScenery = await page.evaluate(() => {
  const d = window.SunnyGolf.Game._debug;
  return {
    landmarks: d.landmarks.visible(),
    particles: d.particles.visible(),
    count: d.particles.count(),
  };
});
expect(playScenery.landmarks === true, "对局中应显示地标");
expect(playScenery.particles === true, "对局中应显示环境粒子");
expect(playScenery.count > 0, "对局中应有环境粒子，实际 " + playScenery.count);

/* ---------- 画质档位：公开 API 切换，不写设置 ---------- */
const quality = await page.evaluate(() => {
  const Q = window.SunnyGolf.Quality;
  const key = "sunny-golf-3d.settings.v1";
  const before = window.localStorage.getItem(key);
  Q.setTier("high");
  const high = {
    post: Q.step.post,
    scale: Q.step.scale,
    fx: Q.fx,
    shadows: Q.shadows,
    tier: Q.tier,
  };
  Q.setTier("medium");
  const medium = { post: Q.step.post, scale: Q.step.scale, shadows: Q.shadows, tier: Q.tier };
  Q.setTier("low");
  const low = { post: Q.step.post, scale: Q.step.scale, shadows: Q.shadows, tier: Q.tier };
  Q.setTier("auto");
  const after = window.localStorage.getItem(key);
  return { before: before, after: after, high: high, medium: medium, low: low };
});
expect(
  quality.high.post === "bloom" && quality.high.scale === 1 && quality.high.shadows === true,
  "高画质应是泛光 + 实时阴影，实际 " + JSON.stringify(quality.high),
);
expect(
  quality.medium.post === "grade" && quality.medium.shadows === false,
  "中画质应是调色、不开实时阴影，实际 " + JSON.stringify(quality.medium),
);
expect(
  quality.low.post === "off" && quality.low.scale === 0.75 && quality.low.shadows === false,
  "低画质应是直出 ×0.75，实际 " + JSON.stringify(quality.low),
);
expect(quality.before === quality.after, "画质的公开 API 不应写设置");

/* ---------- 换洞后全局状态要重新套用：假树影（高档位）与点缀物密度（低档位） ---------- */
const rebuild = await page.evaluate(async () => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  const frames = (): Promise<boolean> =>
    new Promise((resolve) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))),
      ),
    );
  // 高档位：实时阴影开着，假树影必须隐藏；换洞之后仍然要隐藏
  G.Quality.setTier("high");
  await frames();
  const highBefore = d.scenery.treeShadowShown();
  d.loadHole(1);
  await frames();
  const highAfter = d.scenery.treeShadowShown();
  // 低档位：点缀物密度 0.5；换洞之后仍然是 0.5
  G.Quality.setTier("low");
  await frames();
  const lowBefore = d.scenery.decorDensity();
  d.loadHole(2);
  await frames();
  const lowAfter = d.scenery.decorDensity();
  // 复原：回到自动档与第 1 洞
  G.Quality.setTier("auto");
  d.loadHole(0);
  d.beginTurn();
  await frames();
  return {
    highBefore: highBefore,
    highAfter: highAfter,
    lowBefore: lowBefore,
    lowAfter: lowAfter,
  };
});
expect(rebuild.highBefore === false, "高档位下假树影应隐藏，实际 " + rebuild.highBefore);
expect(rebuild.highAfter === false, "高档位换洞后假树影仍应隐藏，实际 " + rebuild.highAfter);
expect(rebuild.lowBefore === 0.5, "低档位下点缀物密度应是 0.5，实际 " + rebuild.lowBefore);
expect(rebuild.lowAfter === 0.5, "低档位换洞后点缀物密度仍应是 0.5，实际 " + rebuild.lowAfter);

/* ---------- 风标：第 1 洞无风 ---------- */
const windHole1 = await page.evaluate(() => {
  const pill = document.querySelector('[data-slot="wind-pill"]');
  return {
    display: pill ? getComputedStyle(pill).display : null,
    text: document.querySelector('[data-slot="wind-speed"]')?.textContent ?? null,
    label: document.querySelector('[data-slot="wind-tier"]')?.textContent ?? null,
    tier: pill?.getAttribute("data-tier") ?? null,
    arrow: document.querySelector('[data-slot="wind-arrow"]')?.getAttribute("style") ?? null,
  };
});
expect(windHole1.display === "flex", "开局后风标应显示，实际 display=" + windHole1.display);
expect(windHole1.text === "0.0 m/s", "第 1 洞风标应显示 0.0 m/s，实际 " + windHole1.text);
expect(windHole1.label === "静风", "第 1 洞风力文字应为静风，实际 " + windHole1.label);
expect(windHole1.tier === "0", "第 1 洞风力分档应为静风，实际 " + windHole1.tier);

await page.getByRole("radio", { name: /推杆/ }).click();
expect(
  (await page.evaluate(() => window.SunnyGolf.Game.getSnapshot().club)) === "putter",
  "点推杆后应切到推杆",
);
await page.getByRole("radio", { name: /木杆/ }).click();
expect(
  (await page.evaluate(() => window.SunnyGolf.Game.getSnapshot().club)) === "driver",
  "点木杆后应切回木杆",
);

/* ---------- 击球：合成触摸事件完成一次下拉蓄力 ---------- */
const shot = await page.evaluate(async () => {
  const G = window.SunnyGolf;
  const canvas = document.getElementById("scene");
  if (!canvas) throw new Error("缺少 #scene");
  const mk = (x: number, y: number) =>
    new Touch({ identifier: 1, target: canvas, clientX: x, clientY: y });
  const fire = (type: string, pts: Array<[number, number]>) =>
    canvas.dispatchEvent(
      new TouchEvent(type, {
        cancelable: true,
        bubbles: true,
        touches: pts.map((p) => mk(p[0], p[1])),
        targetTouches: pts.map((p) => mk(p[0], p[1])),
        changedTouches: pts.map((p) => mk(p[0], p[1])),
      }),
    );
  const sx = innerWidth / 2;
  const sy = innerHeight * 0.5;
  const L = G.InputController.maxPullPx() * 0.7;
  fire("touchstart", [[sx, sy]]);
  fire("touchmove", [[sx, sy + L]]);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const fill = document.querySelector<HTMLElement>('[data-slot="progress"] > div');
  const value = document.querySelector('[data-slot="power-card"] span:last-child');
  const during = {
    power: G.Game.getSnapshot().power,
    fillTransform: fill?.style.transform ?? "",
    valueText: value?.textContent ?? "",
    aimOn: document.querySelector('[data-slot="aim-overlay"]')?.getAttribute("data-on") ?? null,
  };
  fire("touchend", [[sx, sy + L]]);
  return {
    ...during,
    state: G.Game.getSnapshot().state,
  };
});
expect(shot.power > 0.6 && shot.state !== "aiming", "击球未生效 " + JSON.stringify(shot));
const fillScale = Number((shot.fillTransform.match(/scaleX\(([\d.]+)\)/) ?? [])[1]);
expect(Math.abs(fillScale - 0.7) < 0.005, "力度条应跟随拖动 " + shot.fillTransform);
expect(shot.valueText === "70%", "力度数值应为 70%，实际 " + shot.valueText);
expect(shot.aimOn === "true", "蓄力时应显示橡皮筋");

// 松手后先进入下挥，接触时球才飞出去；球运动时球杆锁定
await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "ballFlying", null, {
  timeout: 15000,
});
expect(
  await page.evaluate(
    () => document.querySelector('[data-slot="club-button"]')?.getAttribute("disabled") !== null,
  ),
  "球运动时球杆应锁定",
);

await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
  timeout: 60000,
});
const after = await page.evaluate(() => ({
  strokes: window.SunnyGolf.Game.getSnapshot().strokes,
  hudStrokes: document.querySelector('[data-stat="strokes"]')?.textContent ?? null,
  distance: document.querySelector('[data-stat="distance"]')?.textContent ?? null,
  aimOn: document.querySelector('[data-slot="aim-overlay"]')?.getAttribute("data-on") ?? null,
}));
expect(after.strokes === 1, "杆数应为 1，实际 " + after.strokes);
expect(after.hudStrokes === "1", "HUD 本洞杆数应为 1，实际 " + after.hudStrokes);
expect(/^\d+ m$/.test(after.distance ?? ""), "HUD 距洞应显示「N m」，实际 " + after.distance);
expect(after.aimOn === "false", "停球后橡皮筋应隐藏");

/* ---------- 暂停与玩法说明 ---------- */
const openTitles = () =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-slot="screen"][data-open="true"] h2')).map(
      (n) => n.textContent,
    ),
  );
await page.getByRole("button", { name: "暂停" }).click();
await page.waitForSelector('[data-slot="screen"][data-open="true"] [data-slot="panel"]');
expect((await openTitles()).join(",") === "已暂停", "暂停面板应打开");

/* ---------- 暂停面板里的设置开关 ---------- */
const switches = await page.evaluate(() => {
  const panel = document.querySelector(
    '[data-slot="screen"][data-open="true"] [data-slot="panel"]',
  );
  const list = Array.from(panel?.querySelectorAll('[role="switch"]') ?? []);
  return {
    count: list.length,
    labels: list.map((el) => el.getAttribute("aria-label")),
    checked: list.map((el) => el.getAttribute("aria-checked")),
  };
});
expect(switches.count === 4, "暂停面板应有 4 个设置开关，实际 " + switches.count);
expect(
  (switches.labels ?? []).join(",") === "音效,振动,镜头震动,预览含风",
  "设置开关应依次是音效 / 振动 / 镜头震动 / 预览含风，实际 " + JSON.stringify(switches.labels),
);
expect(
  (switches.checked ?? []).join(",") === "true,true,true,true",
  "默认四个开关都应打开，实际 " + JSON.stringify(switches.checked),
);
/* ---------- 暂停面板里的画质控件 ---------- */
const qualityOptions = await page.evaluate(() => {
  const panel = document.querySelector(
    '[data-slot="screen"][data-open="true"] [data-slot="panel"]',
  );
  const list = Array.from(panel?.querySelectorAll('[data-slot="segmented-option"]') ?? []);
  return {
    count: list.length,
    values: list.map((el) => el.getAttribute("data-value")),
    checked: list.map((el) => el.getAttribute("aria-checked")),
  };
});
expect(qualityOptions.count === 4, "暂停面板应有 4 个画质选项，实际 " + qualityOptions.count);
expect(
  (qualityOptions.values ?? []).join(",") === "auto,high,medium,low",
  "画质选项应是自动 / 高 / 中 / 低，实际 " + JSON.stringify(qualityOptions.values),
);
expect(
  (qualityOptions.checked ?? []).join(",") === "true,false,false,false",
  "默认应选中自动，实际 " + JSON.stringify(qualityOptions.checked),
);
await page.locator('[data-slot="segmented-option"][data-value="high"]').click();
const afterHigh = await page.evaluate(() => ({
  tier: window.SunnyGolf.Quality.tier,
  post: window.SunnyGolf.Quality.step.post,
  shadows: window.SunnyGolf.Quality.shadows,
  saved: window.localStorage.getItem("sunny-golf-3d.settings.v1"),
}));
expect(afterHigh.tier === "high", "点「高」后档位应是 high，实际 " + afterHigh.tier);
expect(afterHigh.post === "bloom", "点「高」后后期应是泛光，实际 " + afterHigh.post);
expect(afterHigh.shadows === true, "点「高」后应开实时阴影");
expect(
  (afterHigh.saved ?? "").includes('"quality":"high"'),
  "画质档位应写进设置，实际 " + afterHigh.saved,
);
// 改回自动，别影响后面的用例
await page.locator('[data-slot="segmented-option"][data-value="auto"]').click();
expect(
  (await page.evaluate(() => window.SunnyGolf.Quality.tier)) === "auto",
  "改回自动后档位应是 auto",
);

const vibrationSwitch = page.locator('[role="switch"][aria-label="振动"]');
await vibrationSwitch.click();
expect((await vibrationSwitch.getAttribute("aria-checked")) === "false", "点振动开关后应关闭");
await page.getByRole("button", { name: "玩法说明" }).click();
expect((await openTitles()).join(",") === "已暂停,玩法说明", "玩法说明应叠在暂停面板上");
await page.getByRole("button", { name: "知道了" }).click();
expect((await openTitles()).join(",") === "已暂停", "关闭玩法说明后应只剩暂停面板");
await page.getByRole("button", { name: "继续比赛" }).click();
expect((await openTitles()).length === 0, "继续比赛后不应有打开的面板");

/* ---------- 暂停面板的「重新开始」：重打当前地区，从该地区第一洞开始 ---------- */
await page.getByRole("button", { name: "暂停" }).click();
await page.waitForSelector('[data-slot="screen"][data-open="true"] [data-slot="panel"]');
await page.getByRole("button", { name: "重新开始" }).click();
await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
  timeout: 15000,
});
const restarted = await page.evaluate(() => {
  const s = window.SunnyGolf.Game.getSnapshot();
  return {
    hole: s.hole,
    region: s.region,
    regionName: s.regionName,
    tourIndex: s.tourIndex,
    label: document.querySelector('[data-slot="hole-label"]')?.textContent ?? null,
    panels: document.querySelectorAll('[data-slot="screen"][data-open="true"]').length,
  };
});
expect(restarted.hole === 1, "重新开始后应回到当前地区第 1 洞，实际 " + restarted.hole);
expect(restarted.region === "morning-bay", "重新开始后地区不变，实际 " + restarted.region);
expect(restarted.tourIndex === 0, "重新开始后巡回下标回到 0，实际 " + restarted.tourIndex);
expect(restarted.label === "晨露湾 · 第 1 洞", "重新开始后的洞号 " + restarted.label);
expect(restarted.panels === 0, "重新开始后不应有打开的面板");

/* ---------- 地区巡回：选地区 → 三洞 → 地区总结算 → 下一地区 / 回到地区选择 ---------- */
const regionFlow = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  const open = () => document.querySelector('[data-slot="screen"][data-open="true"]');
  const buttonLabels = () =>
    Array.from(open()?.querySelectorAll('[data-slot="button"]') ?? []).map(
      (b) => b.textContent ?? "",
    );
  const stat = (name: string) =>
    open()?.querySelector('[data-stat="' + name + '"]')?.textContent ?? null;
  const click = (label: string): boolean => {
    const btn = Array.from(open()?.querySelectorAll('[data-slot="button"]') ?? []).find(
      (b) => b.textContent === label,
    );
    if (!btn) return false;
    (btn as HTMLElement).click();
    return true;
  };
  const wait = (states: string[]): string => {
    let n = 0;
    while (!states.includes(G.Game.getSnapshot().state) && n < 600) {
      d.advance(1, 1 / 60);
      n++;
    }
    return G.Game.getSnapshot().state;
  };
  const pick = (id: string): boolean => {
    const card = document.querySelector<HTMLElement>(
      '[data-slot="region-card"][data-region="' + id + '"]',
    );
    if (!card) return false;
    card.click();
    return true;
  };
  /** 打一洞：推杆进洞 → 单洞结算 → 点主按钮进入下一洞或地区结算 */
  const playHole = () => {
    d.puttToHole();
    let n = 0;
    while (G.Game.getSnapshot().state !== "holeSummary" && n < 1200) {
      d.advance(1, 1 / 60);
      n++;
    }
    const panel = open();
    const button = panel?.querySelector('[data-slot="button"]')?.textContent ?? "";
    const out = {
      kicker: panel?.querySelector("p")?.textContent ?? null,
      button: button,
      coins: stat("coins"),
      record: panel?.querySelector<HTMLElement>('[data-slot="new-record"]')?.hidden === true,
    };
    click(button);
    wait(["aiming", "gameOver"]);
    return out;
  };
  /** 打完一个地区的三洞，读地区结算面板 */
  const playRegion = () => {
    const holes = [playHole(), playHole(), playHole()];
    const sum = open();
    return {
      holes: holes,
      kicker: sum?.querySelector("p")?.textContent ?? null,
      title: sum?.querySelector("h2")?.textContent ?? null,
      rows: Array.from(sum?.querySelectorAll("tbody tr") ?? []).map((r) => r.textContent ?? ""),
      buttons: buttonLabels(),
      best: sum?.querySelectorAll("p")[2]?.textContent ?? null,
      coins: stat("round-coins"),
    };
  };

  // 1) 晨露湾三洞 → 地区结算 → 回到地区选择
  // 先在本地区惊扰一只动物：地区结算的「金币」要把这笔小动物金币算进去
  const startled = d.animals.startle("rabbit");
  const first = playRegion();
  const backClicked = click("回到地区选择");
  const selectTitle = open()?.querySelector("h2")?.textContent ?? null;

  // 2) 换一个地区（不是第一个）打三洞
  const picked = pick("desert-canyon");
  const state = wait(["aiming"]);
  const snap = G.Game.getSnapshot();
  const second = playRegion();

  // 3) 「下一地区」进入下一个地区的第一洞
  const nextClicked = click("下一地区");
  const nextState = wait(["aiming"]);
  const nextSnap = G.Game.getSnapshot();

  // 4) 再打一个地区，回地区选择看卡片上的星数与最好成绩
  const third = playRegion();
  const backAgain = click("回到地区选择");
  const cards = Array.from(document.querySelectorAll('[data-slot="region-card"]')).map((c) => ({
    region: c.getAttribute("data-region") ?? "",
    stars: c.getAttribute("data-stars") ?? "",
    best: c.getAttribute("data-best") ?? "",
    label: c.getAttribute("aria-label") ?? "",
  }));
  return {
    startled: startled,
    first: first,
    backClicked: backClicked,
    selectTitle: selectTitle,
    picked: picked,
    state: state,
    snap: {
      region: snap.region,
      regionName: snap.regionName,
      hole: snap.hole,
      tourIndex: snap.tourIndex,
    },
    second: second,
    nextClicked: nextClicked,
    nextState: nextState,
    nextSnap: {
      region: nextSnap.region,
      regionName: nextSnap.regionName,
      hole: nextSnap.hole,
      tourIndex: nextSnap.tourIndex,
    },
    third: third,
    backAgain: backAgain,
    cards: cards,
    legacy: window.localStorage.getItem("sunny-golf-3d.best.v1"),
    bestByRegion: G.Profile.getProfile().bestByRegion ?? {},
  };
});
expect(
  regionFlow.first.buttons.join(",") === "下一地区,回到地区选择",
  "地区结算按钮 " + regionFlow.first.buttons.join(","),
);
expect(
  regionFlow.first.kicker === "「晨露湾」三洞巡回 · 完赛",
  "晨露湾结算抬头 " + regionFlow.first.kicker,
);
expect(
  regionFlow.first.rows.length === 4,
  "晨露湾结算应是三行 + 合计，实际 " + regionFlow.first.rows.length,
);
expect(
  (regionFlow.first.rows[3] ?? "").includes("合计"),
  "最后一行应是合计 " + regionFlow.first.rows[3],
);
expect(
  regionFlow.first.holes[0]?.kicker === "晨露湾 · 第 1 洞 · 晨露湾",
  "第 1 洞抬头 " + regionFlow.first.holes[0]?.kicker,
);
expect(
  regionFlow.first.holes[2]?.button === "查看地区成绩",
  "地区最后一洞的按钮 " + regionFlow.first.holes[2]?.button,
);
// 地区结算的「金币」= 三洞金币 + 本地区的小动物金币；没惊扰过动物的地区只有三洞金币
const firstHoleCoins = regionFlow.first.holes.reduce((n, h) => n + Number(h.coins ?? 0), 0);
const secondHoleCoins = regionFlow.second.holes.reduce((n, h) => n + Number(h.coins ?? 0), 0);
expect(regionFlow.startled === true, "应能惊扰晨露湾第 1 洞的兔子");
expect(
  regionFlow.first.coins === String(firstHoleCoins + 3),
  "晨露湾结算的金币应含本地区的小动物金币（" +
    firstHoleCoins +
    " + 3），实际 " +
    regionFlow.first.coins,
);
expect(
  regionFlow.second.coins === String(secondHoleCoins),
  "沙漠峡谷没惊扰过动物，结算金币应等于三洞金币之和 " +
    secondHoleCoins +
    "，实际 " +
    regionFlow.second.coins,
);
expect(regionFlow.backClicked === true, "地区结算里应能回到地区选择");
expect(regionFlow.selectTitle === "选择地区", "回到地区选择后的标题 " + regionFlow.selectTitle);
expect(regionFlow.picked === true, "应能选中沙漠峡谷");
expect(regionFlow.state === "aiming", "选地区后应进入瞄准状态，实际 " + regionFlow.state);
expect(regionFlow.snap.region === "desert-canyon", "快照里的地区 " + regionFlow.snap.region);
expect(regionFlow.snap.regionName === "沙漠峡谷", "快照里的地区名 " + regionFlow.snap.regionName);
expect(regionFlow.snap.hole === 1, "快照里的洞号 " + regionFlow.snap.hole);
expect(regionFlow.snap.tourIndex === 9, "沙漠峡谷第一洞的巡回下标 " + regionFlow.snap.tourIndex);
expect(
  regionFlow.second.kicker === "「沙漠峡谷」三洞巡回 · 完赛",
  "沙漠峡谷结算抬头 " + regionFlow.second.kicker,
);
expect(
  regionFlow.second.rows.length === 4,
  "沙漠峡谷结算应是三行 + 合计，实际 " + regionFlow.second.rows.length,
);
expect(
  regionFlow.second.buttons.join(",") === "下一地区,回到地区选择",
  "沙漠峡谷结算按钮 " + regionFlow.second.buttons.join(","),
);
expect(
  regionFlow.second.best === "刷新本地区最佳！",
  "沙漠峡谷的地区最佳文案 " + regionFlow.second.best,
);
expect(regionFlow.nextClicked === true, "地区结算里应能点「下一地区」");
expect(regionFlow.nextState === "aiming", "下一地区后应进入瞄准状态，实际 " + regionFlow.nextState);
expect(regionFlow.nextSnap.region === "sakura-court", "下一个地区 " + regionFlow.nextSnap.region);
expect(
  regionFlow.nextSnap.regionName === "樱花庭院",
  "下一个地区名 " + regionFlow.nextSnap.regionName,
);
expect(regionFlow.nextSnap.hole === 1, "下一个地区的第一洞 " + regionFlow.nextSnap.hole);
expect(
  regionFlow.nextSnap.tourIndex === 12,
  "樱花庭院第一洞的巡回下标 " + regionFlow.nextSnap.tourIndex,
);
expect(regionFlow.backAgain === true, "地区结算里应能回到地区选择");
const cardOf = (id: string) => regionFlow.cards.find((c) => c.region === id);
expect(cardOf("desert-canyon")?.stars === "9", "沙漠峡谷的星数 " + cardOf("desert-canyon")?.stars);
expect(
  cardOf("desert-canyon")?.best === "3",
  "沙漠峡谷的地区最佳 " + cardOf("desert-canyon")?.best,
);
expect(cardOf("sakura-court")?.stars === "9", "樱花庭院的星数 " + cardOf("sakura-court")?.stars);
expect(cardOf("morning-bay")?.best === "3", "晨露湾的地区最佳 " + cardOf("morning-bay")?.best);
expect(
  (cardOf("desert-canyon")?.label ?? "").includes("沙漠峡谷"),
  "地区卡的无障碍名称要含地区名 " + cardOf("desert-canyon")?.label,
);
expect(regionFlow.legacy === "72", "旧版巡回最好成绩不应被改写，实际 " + regionFlow.legacy);
expect(
  regionFlow.bestByRegion["desert-canyon"] === 3 &&
    regionFlow.bestByRegion["sakura-court"] === 3 &&
    regionFlow.bestByRegion["morning-bay"] === 3,
  "档案里的地区最好成绩 " + JSON.stringify(regionFlow.bestByRegion),
);

/* ---------- 单洞成绩与总结算（直接调用 UIManager，避免依赖对局流程） ---------- */
await page.evaluate(() =>
  window.SunnyGolf.UIManager.showHolePanel({
    index: 1,
    regionName: "晨露湾",
    name: "晨露湾",
    par: 3,
    strokes: 2,
    title: "小鸟球",
    total: 2,
    isLast: false,
  }),
);
const holePanel = await page.evaluate(() => {
  const open = document.querySelector('[data-slot="screen"][data-open="true"]');
  return {
    title: open?.querySelector("h2")?.textContent ?? null,
    kicker: open?.querySelector("p")?.textContent ?? null,
    strokes: open?.querySelector('[data-stat="strokes"]')?.textContent ?? null,
    button: open?.querySelector('[data-slot="button"]')?.textContent ?? null,
  };
});
expect(holePanel.title === "小鸟球", "单洞面板标题 " + holePanel.title);
expect((holePanel.kicker ?? "").includes("晨露湾"), "单洞面板应显示洞名 " + holePanel.kicker);
expect(holePanel.strokes === "2", "单洞面板杆数 " + holePanel.strokes);
expect(holePanel.button === "下一洞", "单洞面板按钮 " + holePanel.button);
await page.evaluate(() => window.SunnyGolf.UIManager.setScreen("hole", false));

await page.evaluate(() =>
  window.SunnyGolf.UIManager.showSummary({
    rows: [
      { name: "晨露湾", par: 3, strokes: 2, diff: -1, tag: "小鸟" },
      { name: "潮汐沙丘", par: 4, strokes: 4, diff: 0, tag: "标准杆" },
      { name: "灯塔岬", par: 5, strokes: 5, diff: 0, tag: "标准杆" },
      { name: "松风拐角", par: 4, strokes: 4, diff: 0, tag: "标准杆" },
      { name: "密林小径", par: 4, strokes: 6, diff: 2, tag: "+2" },
      { name: "风口", par: 3, strokes: 3, diff: 0, tag: "标准杆" },
      { name: "镜湖长廊", par: 5, strokes: 6, diff: 1, tag: "+1" },
      { name: "湖心岛", par: 3, strokes: 2, diff: -1, tag: "小鸟" },
      { name: "长廊", par: 5, strokes: 5, diff: 0, tag: "标准杆" },
      { name: "赤岩峡谷", par: 4, strokes: 4, diff: 0, tag: "标准杆" },
      { name: "樱花庭院", par: 3, strokes: 3, diff: 0, tag: "标准杆" },
      { name: "雪峰之巅", par: 4, strokes: 5, diff: 1, tag: "+1" },
      { name: "沙丘口", par: 3, strokes: 4, diff: 1, tag: "+1" },
      { name: "落日峡", par: 5, strokes: 5, diff: 0, tag: "标准杆" },
      { name: "花影径", par: 4, strokes: 4, diff: 0, tag: "标准杆" },
      { name: "千本樱", par: 5, strokes: 6, diff: 1, tag: "+1" },
      { name: "冰潭", par: 3, strokes: 2, diff: -1, tag: "小鸟" },
      { name: "白刃岭", par: 5, strokes: 6, diff: 1, tag: "+1" },
    ],
    total: 75,
    parTotal: 72,
    diff: 3,
    bestText: "刷新个人最佳！",
  }),
);
const summary = await page.evaluate(() => {
  const open = document.querySelector('[data-slot="screen"][data-open="true"]');
  const rows = Array.from(open?.querySelectorAll("tbody tr") ?? []);
  return {
    title: open?.querySelector("h2")?.textContent ?? null,
    kicker: open?.querySelectorAll("p")[0]?.textContent ?? null,
    rows: rows.length,
    total: rows[rows.length - 1]?.textContent ?? null,
    best: open?.querySelectorAll("p")[2]?.textContent ?? null,
  };
});
expect(summary.title === "总杆数 75", "总结算标题 " + summary.title);
expect(summary.kicker === "十八洞巡回赛 · 完赛", "总结算抬头 " + summary.kicker);
expect(summary.rows === 19, "总结算表格应为 18 洞 + 合计，实际 " + summary.rows);
expect((summary.total ?? "").includes("合计"), "最后一行应为合计 " + summary.total);
expect(summary.best === "刷新个人最佳！", "个人最佳文案 " + summary.best);

/* ---------- 设置持久化：刷新后仍然保持 ---------- */
await page.reload();
await page.waitForFunction(
  () => {
    const G = window.SunnyGolf;
    return !!(G?.Game._debug.course && G.Game.getSnapshot().state === "menu");
  },
  null,
  { timeout: 30000 },
);
await page.getByRole("button", { name: "开始挥杆" }).click();
await page.waitForFunction(
  () => window.SunnyGolf.Game.getSnapshot().state === "regionSelect",
  null,
  { timeout: 15000 },
);
await page.locator('[data-slot="region-card"][data-region="morning-bay"]').click();
await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
  timeout: 15000,
});
await page.getByRole("button", { name: "暂停" }).click();
await page.waitForSelector('[data-slot="screen"][data-open="true"] [data-slot="panel"]');
const persisted = await page.evaluate(() => {
  const panel = document.querySelector(
    '[data-slot="screen"][data-open="true"] [data-slot="panel"]',
  );
  const sw = panel?.querySelector('[role="switch"][aria-label="振动"]');
  return sw?.getAttribute("aria-checked") ?? null;
});
expect(persisted === "false", "刷新后振动开关应保持关闭，实际 " + persisted);

/* ---------- 拉弓与击球瞬间：冻结后确定性的时序断言 ---------- */
const feel = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  d.reset();
  const snap = () => G.Game.getSnapshot();
  const ball = () => {
    const s = snap();
    return { x: s.ball.x, y: s.ball.y, z: s.ball.z };
  };
  const zero = () => ({ x: 0, y: 0, z: 0 });
  const club = () => {
    const f = d.feel();
    return { x: f.clubX, y: f.clubY, z: f.clubZ };
  };
  const out = {
    power: 0,
    overlayOn: "",
    tickTransform: "",
    arcOffset: 0,
    fovBefore: 0,
    fovCharging: 0,
    stateDown: "",
    swingDown: 0,
    stateHit: "",
    hitStop: 0,
    swingHit: 0,
    hitStopAfter: 0,
    swingFreeze: 0,
    swingAfter: 0,
    ballBefore: zero(),
    ballDown: zero(),
    ballHit: zero(),
    ballStop: zero(),
    ballAfter: zero(),
    ballFar: zero(),
    clubHit: zero(),
    clubFar: zero(),
  };
  out.fovBefore = d.feel().fov;

  // 蓄力到 70%
  d.aimStart(320, 500);
  d.aimMove(320, 500 + G.InputController.maxPullPx() * 0.7);
  d.advance(4, 1 / 60);
  out.power = snap().power;
  out.overlayOn =
    document.querySelector('[data-slot="aim-overlay"]')?.getAttribute("data-on") ?? "";
  out.tickTransform =
    document.querySelector('[data-slot="aim-ticks"]')?.getAttribute("transform") ?? "";
  out.arcOffset = Number(
    document.querySelector('[data-slot="aim-ticks"] circle')?.getAttribute("stroke-dashoffset") ??
      "NaN",
  );
  out.fovCharging = d.feel().fov;
  out.ballBefore = ball();

  // 松手 → 下挥阶段：球不动，状态仍是 charging
  d.aimEnd();
  d.advance(1, 1 / 60);
  out.stateDown = snap().state;
  out.ballDown = ball();
  out.swingDown = d.feel().swing;

  // 第二帧到达接触点：给出球初速度并进入命中停顿；球杆停在接触姿态
  d.advance(1, 1 / 60);
  out.stateHit = snap().state;
  out.hitStop = d.feel().hitStop;
  out.swingHit = d.feel().swing;
  out.ballHit = ball();
  out.clubHit = club();

  // 停顿期间球不动，球杆也停在接触姿态
  d.advance(2, 1 / 60);
  out.ballStop = ball();
  out.hitStopAfter = d.feel().hitStop;
  out.swingFreeze = d.feel().swing;

  // 停顿结束：球飞出去，球杆进入随挥
  d.advance(2, 1 / 60);
  out.swingAfter = d.feel().swing;
  out.ballAfter = ball();

  // 球飞远后球杆仍留在接触位置
  d.advance(40, 1 / 60);
  out.ballFar = ball();
  out.clubFar = club();
  return out;
});

expect(feel.power > 0.65 && feel.power < 0.75, "力度应约为 70%，实际 " + feel.power);
expect(feel.overlayOn === "true", "蓄力时应显示刻度环");
expect(
  String(feel.tickTransform).startsWith("translate("),
  "刻度组应跟随锚点 " + feel.tickTransform,
);
expect(
  Number(feel.arcOffset) > 0 && Number(feel.arcOffset) < 360,
  "功率弧应按力度显示 " + feel.arcOffset,
);
expect(
  Number(feel.fovCharging) > Number(feel.fovBefore),
  "蓄力时视场角应变宽 " + feel.fovBefore + " → " + feel.fovCharging,
);
expect(feel.stateDown === "charging", "下挥阶段状态应仍是 charging，实际 " + feel.stateDown);
expect(Number(feel.swingDown) === 2, "下挥阶段球杆应在下挥，实际 " + feel.swingDown);
expect(
  Math.abs(Number(feel.ballDown.x) - Number(feel.ballBefore.x)) < 1e-9 &&
    Math.abs(Number(feel.ballDown.z) - Number(feel.ballBefore.z)) < 1e-9,
  "下挥阶段球不应移动",
);
const moved = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(Number(a.x) - Number(b.x), Number(a.z) - Number(b.z));
expect(feel.stateHit === "ballFlying", "接触后应进入飞行状态，实际 " + feel.stateHit);
expect(Number(feel.swingHit) === 2, "接触帧球杆应停在接触姿态，实际 " + feel.swingHit);
expect(Number(feel.hitStop) > 0, "接触后应有命中停顿，实际 " + feel.hitStop);
expect(Number(feel.hitStopAfter) > 0, "停顿期间停顿计时仍在走，实际 " + feel.hitStopAfter);
expect(Number(feel.swingFreeze) === 2, "停顿期间球杆应停在接触姿态，实际 " + feel.swingFreeze);
expect(moved(feel.ballStop, feel.ballHit) < 1e-9, "命中停顿期间球不应移动");
expect(Number(feel.swingAfter) === 3, "停顿结束后球杆应进入随挥，实际 " + feel.swingAfter);
expect(moved(feel.ballAfter, feel.ballHit) > 0.01, "停顿结束后球应移动");
expect(moved(feel.ballFar, feel.ballHit) > 5, "球应已飞远");
expect(
  Math.abs(Number(feel.clubFar.x) - Number(feel.clubHit.x)) < 1e-6 &&
    Math.abs(Number(feel.clubFar.y) - Number(feel.clubHit.y)) < 1e-6 &&
    Math.abs(Number(feel.clubFar.z) - Number(feel.clubHit.z)) < 1e-6,
  "击球后球杆应留在接触位置 " + JSON.stringify(feel.clubHit) + " → " + JSON.stringify(feel.clubFar),
);

/* ---------- 镜头震动：关闭期间创伤值照常衰减，重新打开不会用到残留值 ---------- */
const shake = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const C = G.CameraController;
  C.resetMotion();
  C.setShakeEnabled(false);
  C.addTrauma(0.8);
  const before = C.trauma;
  G.Game._debug.advance(60, 1 / 60);
  const after = C.trauma;
  C.setShakeEnabled(true);
  return { before, after };
});
expect(shake.before > 0.7, "关闭震动后加的创伤值应先被记录，实际 " + shake.before);
expect(shake.after === 0, "关闭震动期间创伤值应衰减到 0，实际 " + shake.after);

/* ---------- 风：切到第 2 洞，风标显示风速；关掉「预览含风」后落点环位置改变 ---------- */
const wind = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  // 主循环已冻结：两次瞄准的手势完全一致，只有风开关不同
  G.GameState.force("aiming");
  d.loadHole(1);
  d.beginTurn();
  d.advance(2, 1 / 60);
  const pill = document.querySelector('[data-slot="wind-pill"]');
  const text = document.querySelector('[data-slot="wind-speed"]')?.textContent ?? null;
  const label = document.querySelector('[data-slot="wind-tier"]')?.textContent ?? null;
  const tier = pill?.getAttribute("data-tier") ?? null;
  const arrow = document.querySelector('[data-slot="wind-arrow"]')?.getAttribute("style") ?? null;

  // 蓄力到 70%，记下落点圆环的位置（预览含风）
  d.aimStart(320, 500);
  d.aimMove(320, 500 + G.InputController.maxPullPx() * 0.7);
  d.advance(4, 1 / 60);
  const on = { x: G.AimGuide.landingX, z: G.AimGuide.landingZ };

  // 关掉「预览含风」，同样的手势再算一次
  document.querySelector<HTMLElement>('[role="switch"][aria-label="预览含风"]')?.click();
  d.aimStart(320, 500);
  d.aimMove(320, 500 + G.InputController.maxPullPx() * 0.7);
  d.advance(4, 1 / 60);
  const off = { x: G.AimGuide.landingX, z: G.AimGuide.landingZ };
  const switched = document
    .querySelector('[role="switch"][aria-label="预览含风"]')
    ?.getAttribute("aria-checked");
  return { text, label, tier, arrow, on, off, switched };
});
expect(wind.text === "2.2 m/s", "第 2 洞风标应显示 2.2 m/s，实际 " + wind.text);
expect(wind.label === "微风", "第 2 洞风力文字应为微风，实际 " + wind.label);
expect(wind.tier === "1", "第 2 洞风力分档应为微风，实际 " + wind.tier);
expect((wind.arrow ?? "").includes("rotate("), "风标箭头应带旋转角，实际 " + wind.arrow);
expect(wind.switched === "false", "点「预览含风」开关后应关闭，实际 " + wind.switched);
expect(
  Math.hypot(wind.on.x - wind.off.x, wind.on.z - wind.off.z) > 1,
  "关掉「预览含风」后落点环位置应不同 " + JSON.stringify(wind),
);

/* ---------- 奖励与存档：单洞面板出现星级与金币，刷新后金币保留 ---------- */
const reward = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  // 回到第 1 洞，用调试推杆把球送进洞：走真实的进洞判定与结算
  G.GameState.force("aiming");
  d.loadHole(0);
  d.beginTurn();
  d.puttToHole();
  let n = 0;
  while (G.Game.getSnapshot().state !== "holeSummary" && n < 1200) {
    d.advance(1, 1 / 60);
    n++;
  }
  return {
    state: G.Game.getSnapshot().state,
    stars: document.querySelectorAll('[data-slot="star"][data-lit="true"]').length,
    total: document.querySelector('[data-stat="coins"]')?.textContent ?? null,
    base: document.querySelector('[data-stat="coin-base"]')?.textContent ?? null,
    streak: document.querySelector('[data-stat="coin-streak"]')?.textContent ?? null,
    streakBefore: G.Profile.getProfile().stats.streak,
    hud: document.querySelector('[data-slot="coin-value"]')?.textContent ?? null,
    coins: G.Game.getSnapshot().coins,
  };
});
expect(reward.state === "holeSummary", "推杆进洞后应进入单洞结算，实际 " + reward.state);
expect(reward.stars === 3, "一杆进洞应是 3 星，实际 " + reward.stars);
expect(reward.base === "10", "基础金币应为 10，实际 " + reward.base);
// 连击金币 = 本洞之后的连击（最多 5 级）× 5；一杆进洞合计 = 10 + 24 + 100 + 连击金币
const wantStreakCoins = Math.min(reward.streakBefore + 1, 5) * 5;
expect(
  reward.streak === String(wantStreakCoins),
  "连击金币应为 " + wantStreakCoins + "，实际 " + reward.streak,
);
expect(
  reward.total === String(10 + 24 + 100 + wantStreakCoins),
  "一杆进洞合计应是 " + (10 + 24 + 100 + wantStreakCoins) + " 金币，实际 " + reward.total,
);
expect(reward.hud === String(reward.coins), "HUD 金币应与档案一致 " + JSON.stringify(reward));

/* ---------- 存档：刷新后金币与星数仍然保留 ---------- */
await page.reload();
await page.waitForFunction(
  () => {
    const G = window.SunnyGolf;
    return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
  },
  null,
  { timeout: 30000 },
);
const kept = await page.evaluate(() => ({
  hud: document.querySelector('[data-slot="coin-value"]')?.textContent ?? null,
  coins: window.SunnyGolf.Game.getSnapshot().coins,
  stars: document.querySelector('[data-stat="total-stars"]')?.textContent ?? null,
}));
expect(kept.coins === reward.coins, "刷新后金币应保留，实际 " + kept.coins);
expect(kept.hud === String(reward.coins), "刷新后 HUD 金币应保留，实际 " + kept.hud);
// 前面打过九个地区的洞（每洞三颗星）：累计星数应为 27
expect(kept.stars === "27", "刷新后累计星数应保留，实际 " + kept.stars);

/* ---------- 一整轮六地区十八洞：连击跨地区累计，打完六个地区出总成绩 ---------- */
await page.getByRole("button", { name: "开始挥杆" }).click();
await page.waitForFunction(
  () => window.SunnyGolf.Game.getSnapshot().state === "regionSelect",
  null,
  { timeout: 15000 },
);
const beforeTour = await page.evaluate(() => ({
  coins: window.SunnyGolf.Game.getSnapshot().coins,
  streak: window.SunnyGolf.Profile.getProfile().stats.streak,
  holes: Object.keys(window.SunnyGolf.Profile.getProfile().holes),
}));
const tour = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  const open = () => document.querySelector('[data-slot="screen"][data-open="true"]');
  const stat = (name: string) =>
    open()?.querySelector('[data-stat="' + name + '"]')?.textContent ?? null;
  const click = (label: string): boolean => {
    const btn = Array.from(open()?.querySelectorAll('[data-slot="button"]') ?? []).find(
      (b) => b.textContent === label,
    );
    if (!btn) return false;
    (btn as HTMLElement).click();
    return true;
  };
  const wait = (states: string[]): string => {
    let n = 0;
    while (!states.includes(G.Game.getSnapshot().state) && n < 600) {
      d.advance(1, 1 / 60);
      n++;
    }
    return G.Game.getSnapshot().state;
  };
  const holes: {
    button: string | null;
    kicker: string | null;
    streak: string | null;
    total: string | null;
    record: boolean;
  }[] = [];
  const summaries: { kicker: string | null; rows: number; button: string | null }[] = [];
  // 从地区选择屏挑第一个地区，后面的地区用「下一地区」接上
  document
    .querySelector<HTMLElement>('[data-slot="region-card"][data-region="morning-bay"]')
    ?.click();
  wait(["aiming"]);
  for (let r = 0; r < 6; r++) {
    for (let i = 0; i < 3; i++) {
      d.puttToHole();
      let n = 0;
      while (G.Game.getSnapshot().state !== "holeSummary" && n < 1200) {
        d.advance(1, 1 / 60);
        n++;
      }
      const panel = open();
      const button = panel?.querySelector('[data-slot="button"]')?.textContent ?? "";
      holes.push({
        button: button,
        kicker: panel?.querySelector("p")?.textContent ?? null,
        streak: stat("coin-streak"),
        total: stat("coins"),
        record: panel?.querySelector<HTMLElement>('[data-slot="new-record"]')?.hidden === true,
      });
      // 点面板上的主按钮（下一洞 / 查看地区成绩）；转场由游戏内定时器推进
      click(button);
      wait(["aiming", "gameOver"]);
    }
    // 地区结算：三行 + 合计，主按钮是「下一地区」（最后一个地区是「查看总成绩」）
    const sum = open();
    const summary = {
      kicker: sum?.querySelector("p")?.textContent ?? null,
      rows: sum?.querySelectorAll("tbody tr").length ?? 0,
      button: sum?.querySelector('[data-slot="button"]')?.textContent ?? null,
    };
    summaries.push(summary);
    click(summary.button ?? "");
    wait(["aiming", "gameOver"]);
  }
  const sum = open();
  const profile = G.Profile.getProfile();
  return {
    holes: holes,
    summaries: summaries,
    title: sum?.querySelector("h2")?.textContent ?? null,
    kicker: sum?.querySelectorAll("p")[0]?.textContent ?? null,
    rows: Array.from(sum?.querySelectorAll("tbody tr") ?? []).map((r) => r.textContent ?? ""),
    best: sum?.querySelectorAll("p")[2]?.textContent ?? null,
    roundStars: stat("round-stars"),
    roundCoins: stat("round-coins"),
    roundStreak: stat("round-streak"),
    rounds: profile.stats.rounds,
    streak: profile.stats.streak,
    coins: G.Game.getSnapshot().coins,
    hud: document.querySelector('[data-slot="coin-value"]')?.textContent ?? null,
  };
});

expect(tour.holes.length === 18, "一整轮应打完十八洞，实际 " + tour.holes.length);
expect(tour.holes[0]?.button === "下一洞", "第 1 洞面板按钮 " + tour.holes[0]?.button);
expect(tour.holes[2]?.button === "查看地区成绩", "第 3 洞面板按钮 " + tour.holes[2]?.button);
expect(tour.holes[8]?.button === "查看地区成绩", "第 9 洞面板按钮 " + tour.holes[8]?.button);
expect(tour.holes[17]?.button === "查看地区成绩", "第 18 洞面板按钮 " + tour.holes[17]?.button);
expect(
  tour.holes[0]?.kicker === "晨露湾 · 第 1 洞 · 晨露湾",
  "第 1 洞抬头 " + tour.holes[0]?.kicker,
);
expect(
  tour.holes[9]?.kicker === "沙漠峡谷 · 第 1 洞 · 赤岩峡谷",
  "第 10 洞抬头 " + tour.holes[9]?.kicker,
);
expect(
  tour.holes[17]?.kicker === "雪峰 · 第 3 洞 · 白刃岭",
  "第 18 洞抬头 " + tour.holes[17]?.kicker,
);
// 六个地区各一次结算：抬头按地区名生成，三行 + 合计
const tourRegions = ["晨露湾", "松风拐角", "镜湖长廊", "沙漠峡谷", "樱花庭院", "雪峰"];
expect(tour.summaries.length === 6, "应有六次地区结算，实际 " + tour.summaries.length);
for (let r = 0; r < tour.summaries.length; r++) {
  const name = tourRegions[r];
  expect(
    tour.summaries[r]?.kicker === "「" + name + "」三洞巡回 · 完赛",
    name + "结算抬头 " + tour.summaries[r]?.kicker,
  );
  expect(
    tour.summaries[r]?.rows === 4,
    name + "结算应是三行 + 合计，实际 " + tour.summaries[r]?.rows,
  );
  expect(
    tour.summaries[r]?.button === (r === 5 ? "查看总成绩" : "下一地区"),
    name + "结算主按钮 " + tour.summaries[r]?.button,
  );
}
// 新纪录：档案里还没有成绩的洞才算新纪录
const tourRegionIds = [
  "morning-bay",
  "pine-bend",
  "mirror-lake",
  "desert-canyon",
  "sakura-court",
  "snow-peak",
];
for (let i = 0; i < 18; i++) {
  const key = tourRegionIds[Math.floor(i / 3)] + ":" + (i % 3);
  const isNew = !beforeTour.holes.includes(key);
  expect(tour.holes[i]?.record === !isNew, "第 " + (i + 1) + " 洞的新纪录标记不对（" + key + "）");
}
// 连击金币：每洞一杆进洞，连击逐洞 +1，第 5 级封顶
const wantStreak: string[] = [];
const wantTotal: string[] = [];
for (let i = 0; i < 18; i++) {
  const next = beforeTour.streak + 1 + i;
  const coins = Math.min(next, 5) * 5;
  wantStreak.push(String(coins));
  // 本洞合计 = 基础 10 + 三星 24 + 一杆进洞 100 + 连击金币
  wantTotal.push(String(10 + 24 + 100 + coins));
}
let wantRoundCoins = 0;
for (let i = 0; i < 18; i++) {
  const no = "第 " + (i + 1) + " 洞";
  expect(
    tour.holes[i]?.streak === wantStreak[i],
    no + "连击金币应为 " + wantStreak[i] + "，实际 " + tour.holes[i]?.streak,
  );
  expect(
    tour.holes[i]?.total === wantTotal[i],
    no + "合计应为 " + wantTotal[i] + "，实际 " + tour.holes[i]?.total,
  );
  wantRoundCoins += Number(wantTotal[i]);
}
expect(tour.title === "总杆数 18", "总成绩标题 " + tour.title);
expect(tour.kicker === "十八洞巡回赛 · 完赛", "总成绩抬头 " + tour.kicker);
expect(tour.rows.length === 19, "总成绩表格应为 18 洞 + 合计，实际 " + tour.rows.length);
expect((tour.rows[18] ?? "").includes("合计"), "总成绩最后一行应是合计 " + tour.rows[18]);
expect(tour.best === "旧版巡回最佳 72 杆", "总成绩里的旧版最佳文案 " + tour.best);
expect(tour.roundStars === "54", "本轮星数应为 54，实际 " + tour.roundStars);
expect(
  tour.roundCoins === String(wantRoundCoins),
  "本轮金币应为 " + wantRoundCoins + "，实际 " + tour.roundCoins,
);
expect(
  tour.roundStreak === String(beforeTour.streak + 18),
  "总成绩连击应为 " + (beforeTour.streak + 18) + "，实际 " + tour.roundStreak,
);
expect(tour.rounds === 1, "完成一轮后档案轮数应为 1，实际 " + tour.rounds);
expect(
  tour.streak === beforeTour.streak + 18,
  "档案连击应为 " + (beforeTour.streak + 18) + "，实际 " + tour.streak,
);
expect(
  tour.coins === beforeTour.coins + wantRoundCoins,
  "一轮后金币应增加 " + wantRoundCoins + "，实际 " + (tour.coins - beforeTour.coins),
);
expect(tour.hud === String(tour.coins), "HUD 金币应与档案一致 " + tour.hud);

/* ---------- 打完一轮后重打一个地区：轮数不再加；再打一轮后本轮重新计数 ---------- */
const replay = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  const open = () => document.querySelector('[data-slot="screen"][data-open="true"]');
  const click = (label: string): boolean => {
    const btn = Array.from(open()?.querySelectorAll('[data-slot="button"]') ?? []).find(
      (b) => b.textContent === label,
    );
    if (!btn) return false;
    (btn as HTMLElement).click();
    return true;
  };
  const wait = (states: string[]): string => {
    let n = 0;
    while (!states.includes(G.Game.getSnapshot().state) && n < 600) {
      d.advance(1, 1 / 60);
      n++;
    }
    return G.Game.getSnapshot().state;
  };
  const playRegion = (): string | null => {
    for (let i = 0; i < 3; i++) {
      d.puttToHole();
      let n = 0;
      while (G.Game.getSnapshot().state !== "holeSummary" && n < 1200) {
        d.advance(1, 1 / 60);
        n++;
      }
      click(open()?.querySelector('[data-slot="button"]')?.textContent ?? "");
      wait(["aiming", "gameOver"]);
    }
    return open()?.querySelector('[data-slot="button"]')?.textContent ?? null;
  };
  // 总成绩 → 回到地区选择 → 重打雪峰三洞 → 查看总成绩
  const back = click("回到地区选择");
  const selectState = wait(["regionSelect"]);
  document
    .querySelector<HTMLElement>('[data-slot="region-card"][data-region="snow-peak"]')
    ?.click();
  const aimState = wait(["aiming"]);
  const regionLabel = playRegion();
  click(regionLabel ?? "");
  wait(["gameOver"]);
  const afterReplay = {
    rounds: G.Profile.getProfile().stats.rounds,
    rows: open()?.querySelectorAll("tbody tr").length ?? 0,
  };
  // 再打一轮：从第一个地区重新开始，本轮重新计数（只打完一个地区时主按钮是「下一地区」）
  const again = click("再打一轮");
  const restartState = wait(["aiming"]);
  const snap = G.Game.getSnapshot();
  const firstLabel = playRegion();
  return {
    back: back,
    selectState: selectState,
    aimState: aimState,
    regionLabel: regionLabel,
    afterReplay: afterReplay,
    again: again,
    restartState: restartState,
    region: snap.region,
    hole: snap.hole,
    firstLabel: firstLabel,
    rounds: G.Profile.getProfile().stats.rounds,
  };
});
expect(replay.back === true, "总成绩里应能回到地区选择");
expect(replay.selectState === "regionSelect", "回到地区选择后的状态 " + replay.selectState);
expect(replay.aimState === "aiming", "重选雪峰后的状态 " + replay.aimState);
expect(
  replay.regionLabel === "查看总成绩",
  "六个地区都打过，地区结算主按钮应是「查看总成绩」，实际 " + replay.regionLabel,
);
expect(
  replay.afterReplay.rounds === 1,
  "重打一个地区再看总成绩不应再记一轮，实际 " + replay.afterReplay.rounds,
);
expect(replay.afterReplay.rows === 19, "总成绩仍是 18 洞 + 合计，实际 " + replay.afterReplay.rows);
expect(replay.again === true, "总成绩里应能再打一轮");
expect(
  replay.restartState === "aiming" && replay.region === "morning-bay" && replay.hole === 1,
  "再打一轮后应从晨露湾第 1 洞开始 " + JSON.stringify(replay),
);
expect(
  replay.firstLabel === "下一地区",
  "新一轮只打完一个地区，主按钮应是「下一地区」，实际 " + replay.firstLabel,
);
expect(replay.rounds === 1, "新一轮没打完不应记轮数，实际 " + replay.rounds);

/* ---------- 小动物：球经过身边就惊扰，金币 +3、档案 +1、HUD 同步 ---------- */
const animals = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  G.GameState.force("aiming");
  d.loadHole(0);
  d.beginTurn();
  const counts = d.animals.counts();
  const before = {
    coins: G.Game.getSnapshot().coins,
    stats: G.Profile.getProfile().stats.animals,
    hud: document.querySelector('[data-slot="coin-value"]')?.textContent ?? null,
  };
  // 把球放到兔子旁边并冲过去：走真实的惊扰判定（球速 > 3 m/s 且距离够近）
  const placed = d.animals.placeBallNear("rabbit");
  d.advance(4, 1 / 60);
  const after = {
    coins: G.Game.getSnapshot().coins,
    stats: G.Profile.getProfile().stats.animals,
    hud: document.querySelector('[data-slot="coin-value"]')?.textContent ?? null,
    toast: document.querySelector('[data-slot="toast"]')?.textContent ?? null,
    // 金币跳动：数字变化时加 animate-bump 类
    jump: document.querySelector('[data-slot="coin-value"]')?.className ?? "",
  };
  return { counts: counts, before: before, after: after, placed: placed };
});
expect(animals.counts !== null, "应该能读到动物的布局");
expect((animals.counts?.duck ?? 0) === 1, "第 1 洞有 1 个水池，应该是 1 只鸭子");
expect((animals.counts?.rabbit ?? 0) === 1, "第 1 洞球道 53 米，应该是 1 只兔子");
expect((animals.counts?.bird ?? 0) === 4, "第 1 洞有 4 棵树，应该是 4 只鸟");
expect(animals.placed, "应该能把球放到兔子旁边");
expect(animals.after.coins === animals.before.coins + 3, "惊扰后金币应 +3");
expect(animals.after.stats === animals.before.stats + 1, "档案 stats.animals 应 +1");
expect(animals.after.hud === String(animals.after.coins), "HUD 金币应与档案一致");
expect((animals.after.toast ?? "").includes("受惊"), "应弹出惊扰提示，实际 " + animals.after.toast);
expect(animals.after.jump.includes("animate-bump"), "金币应跳动一下，实际 " + animals.after.jump);

/* ---------- 小动物不影响物理：同一杆在惊扰前后停球点完全一致 ---------- */
const physics = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  const shot = (startle: boolean) => {
    G.GameState.force("aiming");
    d.loadHole(0);
    d.beginTurn();
    d.aimStart(320, 500);
    d.aimMove(320, 500 + G.InputController.maxPullPx() * 0.7);
    d.aimEnd();
    d.advance(2, 1 / 60);
    // 半空中惊扰一只鸭子：动物会飞走 / 扑水，但不该碰到球
    if (startle) d.animals.startle("duck");
    d.advance(600, 1 / 60);
    const s = G.Game.getSnapshot();
    return { x: s.ball.x, y: s.ball.y, z: s.ball.z, strokes: s.strokes };
  };
  return { a: shot(false), b: shot(true) };
});
expect(
  physics.a.x === physics.b.x && physics.a.y === physics.b.y && physics.a.z === physics.b.z,
  "动物受惊不应改变球路 " + JSON.stringify(physics),
);
expect(physics.a.strokes === physics.b.strokes, "动物受惊不应改变杆数");

/* ---------- 能量槽与道具（M3d） ---------- */
const gear = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  d.loadHole(0);
  G.GameState.force("aiming");
  d.beginTurn();
  const btn = document.querySelector<HTMLButtonElement>('[data-slot="super-button"]');
  const cells = document.querySelectorAll('[data-slot="energy-cell"]');

  // 能量不足：超级击球按钮应禁用
  d.items.setEnergy(0);
  const empty = {
    energy: d.items.energy(),
    disabled: btn?.hasAttribute("disabled") ?? null,
    litCells: document.querySelectorAll('[data-slot="energy-cell"][data-on="true"]').length,
  };

  // 能量满 5 格：按钮可点，能量格全亮
  d.items.setEnergy(5);
  const full = {
    energy: d.items.energy(),
    disabled: btn?.hasAttribute("disabled") ?? null,
    litCells: document.querySelectorAll('[data-slot="energy-cell"][data-on="true"]').length,
    totalCells: cells.length,
  };

  // 点一下进入待发，再点取消
  btn?.click();
  const armed = d.items.superArmed();
  btn?.click();
  const cancelled = d.items.superArmed();
  btn?.click();

  // 打一杆：击球瞬间能量清零
  d.aimStart(320, 500);
  d.aimMove(320, 500 + G.InputController.maxPullPx() * 0.7);
  d.aimEnd();
  d.advance(4, 1 / 60);
  const afterHit = {
    energy: d.items.energy(),
    armed: d.items.superArmed(),
    strokes: G.Game.getSnapshot().strokes,
  };
  return { empty, full, armed, cancelled, afterHit };
});
expect(gear.empty.energy === 0, "能量应被清零，实际 " + gear.empty.energy);
expect(gear.empty.disabled === true, "能量不足时超级击球按钮应禁用");
expect(gear.empty.litCells === 0, "能量为 0 时不应有亮起的能量格");
expect(gear.full.energy === 5, "能量应为 5，实际 " + gear.full.energy);
expect(gear.full.disabled === false, "能量满 5 格时超级击球按钮应可点");
expect(gear.full.totalCells === 5, "能量槽应有 5 格，实际 " + gear.full.totalCells);
expect(gear.full.litCells === 5, "能量满格时 5 格都应亮起，实际 " + gear.full.litCells);
expect(gear.armed === true, "点超级击球后应进入待发状态");
expect(gear.cancelled === false, "再点一次应取消待发状态");
expect(gear.afterHit.energy === 0, "击球后能量应清零，实际 " + gear.afterHit.energy);
expect(gear.afterHit.armed === false, "击球后待发状态应清除");

/* ---------- 兑换与充能：金币减少、库存增加 ---------- */
const trade = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.items.grantCoins(300);
  const beforeBuy = { coins: G.Game.getSnapshot().coins, stock: d.items.stock("magnet") };
  d.items.buy("magnet");
  const afterBuy = { coins: G.Game.getSnapshot().coins, stock: d.items.stock("magnet") };
  // 充能：消耗 2 格能量换 1 个库存
  d.items.setEnergy(4);
  const beforeCharge = { energy: d.items.energy(), stock: d.items.stock("scope") };
  d.items.recharge("scope");
  const afterCharge = { energy: d.items.energy(), stock: d.items.stock("scope") };
  return { beforeBuy, afterBuy, beforeCharge, afterCharge };
});
expect(
  trade.afterBuy.coins === trade.beforeBuy.coins - 80,
  "兑换磁力进洞后金币应减少 80，实际 " + JSON.stringify(trade),
);
expect(
  trade.afterBuy.stock === trade.beforeBuy.stock + 1,
  "兑换后磁力进洞库存应 +1，实际 " + JSON.stringify(trade),
);
expect(trade.afterCharge.energy === 2, "充能后能量应剩 2 格，实际 " + trade.afterCharge.energy);
expect(
  trade.afterCharge.stock === trade.beforeCharge.stock + 1,
  "充能后瞄准镜库存应 +1，实际 " + JSON.stringify(trade),
);

/* ---------- 重打：球回到上一杆位置，杆数减 1 ---------- */
const mulligan = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  d.loadHole(0);
  G.GameState.force("aiming");
  d.beginTurn();
  const tee = { x: G.Game.getSnapshot().ball.x, z: G.Game.getSnapshot().ball.z };
  d.aimStart(320, 500);
  d.aimMove(320, 500 + G.InputController.maxPullPx() * 0.7);
  d.aimEnd();
  d.advance(600, 1 / 60);
  const after = G.Game.getSnapshot();
  const moved = Math.hypot(after.ball.x - tee.x, after.ball.z - tee.z);
  d.items.grantItem("mulligan", 1);
  d.items.use("mulligan");
  const back = G.Game.getSnapshot();
  return {
    moved: moved,
    strokesBefore: after.strokes,
    strokesAfter: back.strokes,
    backToTee: Math.hypot(back.ball.x - tee.x, back.ball.z - tee.z),
    stock: d.items.stock("mulligan"),
  };
});
expect(mulligan.moved > 1, "球应该已经打出去了，实际位移 " + mulligan.moved);
expect(
  mulligan.strokesAfter === mulligan.strokesBefore - 1,
  "重打后杆数应减 1，实际 " + mulligan.strokesBefore + " → " + mulligan.strokesAfter,
);
expect(mulligan.backToTee < 0.01, "重打后球应回到上一杆的位置，偏差 " + mulligan.backToTee);
expect(mulligan.stock === 0, "重打后道具库存应减少 1，实际 " + mulligan.stock);

/* ---------- 磁力进洞：洞边的慢球被吸进洞 ---------- */
const magnet = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  const putt = (useMagnet: boolean) => {
    d.freeze(true);
    d.loadHole(0);
    G.GameState.force("aiming");
    d.beginTurn();
    const c = d.course;
    const h = c.hole;
    const b = G.BallPhysics.ball;
    // 把球放到洞西侧 1.2 m 处
    b.x = b.px = h.x - 1.2;
    b.z = b.pz = h.z;
    b.y = b.py = c.heightAt(b.x, b.z) + G.Config.PHYSICS.ballRadius;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.mode = "rest";
    b.result = "";
    if (useMagnet) {
      d.items.grantItem("magnet", 1);
      d.items.use("magnet");
    }
    d.selectClub("putter");
    d.aimStart(320, 500);
    d.aimMove(320, 500 + G.InputController.maxPullPx() * 0.09);
    d.aimEnd();
    d.advance(4, 1 / 60);
    let n = 0;
    while ((G.BallPhysics.ball.mode === "roll" || G.BallPhysics.ball.mode === "air") && n < 900) {
      d.advance(1, 1 / 60);
      n++;
    }
    return {
      armed: d.items.magnetArmed(),
      result: G.BallPhysics.ball.result,
      dist: Math.hypot(h.x - G.BallPhysics.ball.x, h.z - G.BallPhysics.ball.z),
    };
  };
  const plain = putt(false);
  const withMagnet = putt(true);
  return { plain, withMagnet };
});
expect(magnet.plain.result === "stopped", "没有磁力时球应该停在洞外，实际 " + magnet.plain.result);
expect(magnet.plain.dist > 0.5, "没有磁力时球应停在洞外，实际距离 " + magnet.plain.dist);
expect(
  magnet.withMagnet.result === "holed",
  "有磁力时球应被吸进洞，实际 " + magnet.withMagnet.result,
);

/* ---------- 瞄准镜：给出到洞建议力度 ---------- */
const scope = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  d.loadHole(0);
  G.GameState.force("aiming");
  d.beginTurn();
  d.items.grantItem("scope", 1);
  const stockBefore = d.items.stock("scope");
  d.items.use("scope");
  // 搜索分帧进行：10 帧以内出结果
  d.advance(30, 1 / 60);
  const mark = document.querySelector('[data-slot="scope-mark"]');
  return {
    on: d.items.scopeOn(),
    power: d.items.scopePower(),
    stock: d.items.stock("scope"),
    stockBefore: stockBefore,
    markOn: mark?.getAttribute("data-on") ?? null,
    markTransform: mark?.getAttribute("transform") ?? null,
    litButton:
      document
        .querySelector('[data-slot="item-button"][data-item="scope"]')
        ?.getAttribute("data-on") ?? null,
  };
});
expect(scope.on === true, "瞄准镜应激活");
expect(scope.power > 0 && scope.power <= 1, "瞄准镜应给出 0..1 的建议力度，实际 " + scope.power);
expect(
  scope.stock === scope.stockBefore - 1,
  "激活瞄准镜后库存应减少 1，实际 " + scope.stockBefore + " → " + scope.stock,
);
expect(scope.markOn === "true", "刻度环上应标出建议力度");
expect(
  (scope.markTransform ?? "").includes("rotate("),
  "建议力度标记应带旋转角，实际 " + scope.markTransform,
);
expect(scope.litButton === "true", "瞄准镜按钮点亮表示已激活");

/* ---------- 瞄准镜：建议力度与穷举对照、过期重算、击球后收起 ---------- */
const scopeQuality = await page.evaluate(() => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  const mark = document.querySelector('[data-slot="scope-mark"]');
  /** 穷举 200 个力度：有没有能进洞的、离洞最近的非罚杆停球点 */
  const reference = () => {
    let dist = Infinity;
    let holed = false;
    for (let i = 1; i <= 200; i++) {
      const r = d.items.probe(i / 200);
      if (r.result === "holed") holed = true;
      else if (r.result !== "water" && r.result !== "ob" && r.dist < dist) dist = r.dist;
    }
    return { dist: dist, holed: holed };
  };
  /** 建议力度本身：进洞，或者与穷举最优相差不超过 0.5 m */
  const quality = () => {
    const ref = reference();
    const power = d.items.scopePower();
    const shot = d.items.probe(power);
    return {
      power: power,
      result: shot.result,
      dist: shot.dist,
      best: ref.dist,
      bestHoled: ref.holed,
      ok: power > 0 && (shot.result === "holed" || shot.dist <= ref.dist + 0.5),
    };
  };
  d.freeze(true);
  d.loadHole(0);
  G.GameState.force("aiming");
  d.beginTurn();
  d.items.grantItem("scope", 1);
  d.items.use("scope");
  d.advance(30, 1 / 60);
  const plain = quality();

  // 超级击球：出球速度变了，建议必须重算
  d.items.setEnergy(5);
  d.items.toggleSuper();
  d.advance(30, 1 / 60);
  const withSuper = quality();
  d.items.toggleSuper();

  // 球位变了（同一支球杆也要重算）
  const c = d.course;
  const hole = c.hole;
  const b = G.BallPhysics.ball;
  b.x = b.px = hole.x - 9;
  b.z = b.pz = hole.z + 1;
  b.y = b.py = c.heightAt(b.x, b.z) + G.Config.PHYSICS.ballRadius;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.mode = "rest";
  b.result = "";
  G.GameState.force("aiming");
  d.beginTurn();
  d.advance(30, 1 / 60);
  const moved = quality();

  // 击球后建议标记要收起
  d.aimStart(320, 500);
  d.aimMove(320, 500 + G.InputController.maxPullPx() * 0.5);
  d.aimEnd();
  d.advance(20, 1 / 60);
  const flying = {
    state: G.Game.getSnapshot().state,
    markOn: mark?.getAttribute("data-on") ?? null,
  };
  return { plain: plain, withSuper: withSuper, moved: moved, flying: flying };
});
expect(
  scopeQuality.plain.ok,
  "瞄准镜建议应进洞或与穷举最优相差不超过 0.5 m，实际 " + JSON.stringify(scopeQuality.plain),
);
expect(
  scopeQuality.withSuper.ok,
  "超级击球待发时建议应重算，实际 " + JSON.stringify(scopeQuality.withSuper),
);
expect(scopeQuality.moved.ok, "球位变化后建议应重算，实际 " + JSON.stringify(scopeQuality.moved));
expect(
  scopeQuality.flying.markOn === "false",
  "击球后建议标记应收起，实际 " + JSON.stringify(scopeQuality.flying),
);
await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("smoke ok");
