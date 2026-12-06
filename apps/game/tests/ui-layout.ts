import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";

interface SunnyGolf {
  Game: { _debug: { course: unknown }; getSnapshot(): { state: string } };
  UIManager: {
    setScreen(name: string, open: boolean): void;
    showHolePanel(d: unknown): void;
    showSummary(d: unknown): void;
    showRegionSummary(d: unknown): void;
    setRegions(regions: unknown): void;
    setLegacyBest(best: number | null): void;
    hideToast(): void;
  };
}

const root = join(import.meta.dir, "..");
const url = pathToFileURL(join(root, "dist", "index.html")).href;
const shotDir = join(import.meta.dir, "screenshots");

const VIEWPORTS = [
  { name: "desktop-1280x720", width: 1280, height: 720, touch: false },
  { name: "desktop-1920x1080", width: 1920, height: 1080, touch: false },
  { name: "phone-landscape-844x390", width: 844, height: 390, touch: true },
  // 极矮横屏（高度 ≤ 340px）：刚上线的紧凑排布要在 CI 里盯住
  { name: "phone-landscape-568x320", width: 568, height: 320, touch: true },
  { name: "phone-portrait-390x844", width: 390, height: 844, touch: true },
] as const;

const HOLE_PANEL = {
  index: 2,
  name: "松风拐角",
  par: 4,
  strokes: 3,
  title: "小鸟球",
  total: 5,
  isLast: false,
  stars: 3,
  coins: {
    stars: 3,
    base: 10,
    starCoins: 24,
    bonus: 15,
    streakCoins: 10,
    total: 59,
    nextStreak: 2,
  },
  newRecord: true,
  streak: 2,
};
// 总结算用十八洞的真实行数：洞多了表格才会变高，布局检查才算数
const SUMMARY = {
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
  stars: 32,
  coins: 172,
  streak: 2,
};

// 地区选择屏：六个地区，前三个打过（有星数与最好成绩），后三个还没打
const REGIONS = [
  { id: "morning-bay", name: "晨露湾", holeCount: 3, stars: 9, best: 11, color: "#63c44b" },
  { id: "pine-bend", name: "松风拐角", holeCount: 3, stars: 6, best: 14, color: "#63c44b" },
  { id: "mirror-lake", name: "镜湖长廊", holeCount: 3, stars: 3, best: 16, color: "#63c44b" },
  { id: "desert-canyon", name: "沙漠峡谷", holeCount: 3, stars: 0, best: null, color: "#d6b06a" },
  { id: "sakura-court", name: "樱花庭院", holeCount: 3, stars: 0, best: null, color: "#ff5f8f" },
  { id: "snow-peak", name: "雪峰", holeCount: 3, stars: 0, best: null, color: "#c2d9f2" },
];
// 地区总结算：地区里的三个洞 + 合计
const REGION_SUMMARY = {
  regionName: "沙漠峡谷",
  holeCount: 3,
  rows: [
    { name: "赤岩峡谷", par: 4, strokes: 3, diff: -1, tag: "小鸟" },
    { name: "沙丘口", par: 3, strokes: 4, diff: 1, tag: "+1" },
    { name: "落日峡", par: 5, strokes: 5, diff: 0, tag: "标准杆" },
  ],
  total: 12,
  parTotal: 12,
  diff: 0,
  bestText: "刷新本地区最佳！",
  stars: 6,
  coins: 78,
  streak: 2,
  nextLabel: "下一地区",
};

const problems: string[] = [];

/** 在页面里执行的结构检查：元素在视口内、互不重叠、触控目标不小于 44px、面板不用滚动。返回问题列表。 */
function audit(page: Page, viewport: string, state: string): Promise<string[]> {
  return page.evaluate(
    ({ viewport, state }) => {
      const found: string[] = [];
      const tag = `${viewport}/${state}`;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rectOf = (el: Element): DOMRect => el.getBoundingClientRect();

      const inViewport = (el: Element | null | undefined, name: string): DOMRect | null => {
        if (!el) {
          found.push(`${tag}: 找不到 ${name}`);
          return null;
        }
        const r = rectOf(el);
        if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) {
          found.push(
            `${tag}: ${name} 超出视口 [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}] / ${vw}x${vh}`,
          );
        }
        return r;
      };

      const noOverlap = (a: DOMRect | null, b: DOMRect | null, name: string): void => {
        if (!a || !b) return;
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 1 && y > 1) found.push(`${tag}: ${name} 重叠 ${Math.round(x)}x${Math.round(y)}`);
      };

      const touchTarget = (el: Element | null | undefined, name: string, min = 44): void => {
        if (!el) {
          found.push(`${tag}: 找不到 ${name}`);
          return;
        }
        const r = rectOf(el);
        if (r.width < min - 0.5 || r.height < min - 0.5) {
          found.push(`${tag}: ${name} 触控目标过小 ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
      };

      const q = (sel: string): Element | null => document.querySelector(sel);
      const qa = (sel: string): Element[] => Array.from(document.querySelectorAll(sel));

      if (document.documentElement.scrollWidth > vw + 0.5) found.push(`${tag}: 页面出现横向滚动`);

      const openScreen = q('[data-slot="screen"][data-open="true"]');
      const panel = openScreen?.querySelector('[data-slot="panel"]') ?? null;

      if (state === "start") {
        const title = openScreen?.querySelector("h1") ?? null;
        const card = openScreen?.querySelector('[data-slot="glass-card"]') ?? null;
        const button = openScreen?.querySelector('[data-slot="button"]') ?? null;
        const totals = q('[data-slot="totals"]');
        const titleRect = inViewport(title, "标题");
        const cardRect = inViewport(card, "说明卡");
        const totalsRect = inViewport(totals, "累计成绩");
        const buttonRect = inViewport(button, "开始按钮");
        noOverlap(titleRect, cardRect, "标题与说明卡");
        noOverlap(totalsRect, buttonRect, "累计成绩与开始按钮");
        touchTarget(button, "开始按钮");
        if (q('[data-slot="hud"]')?.getAttribute("data-on") !== "false")
          found.push(`${tag}: 开始界面时 HUD 应隐藏`);
      }

      if (state === "hud") {
        const holeCard = inViewport(q('[data-slot="hole-card"]'), "信息卡");
        const windPill = inViewport(q('[data-slot="wind-pill"]'), "风向标");
        const coinPill = inViewport(q('[data-slot="coin-pill"]'), "金币计数");
        const actions = inViewport(q('[data-slot="hud-actions"]'), "操作按钮组");
        const hint = inViewport(q('[data-slot="hint"]'), "提示");
        const power = inViewport(q('[data-slot="power-card"]'), "力度条");
        const clubs = inViewport(q('[data-slot="club-bar"]'), "球杆栏");
        // 能量槽与道具栏（M3d）
        const itemBar = inViewport(q('[data-slot="item-bar"]'), "道具栏");
        const energyGauge = inViewport(q('[data-slot="energy-gauge"]'), "能量槽");
        const superButton = inViewport(q('[data-slot="super-button"]'), "超级击球按钮");
        noOverlap(holeCard, actions, "信息卡与操作按钮");
        noOverlap(holeCard, clubs, "信息卡与球杆栏");
        noOverlap(windPill, holeCard, "风向标与信息卡");
        noOverlap(windPill, actions, "风向标与操作按钮");
        noOverlap(windPill, clubs, "风向标与球杆栏");
        noOverlap(coinPill, holeCard, "金币计数与信息卡");
        noOverlap(coinPill, windPill, "金币计数与风向标");
        noOverlap(coinPill, actions, "金币计数与操作按钮");
        noOverlap(coinPill, clubs, "金币计数与球杆栏");
        noOverlap(hint, power, "提示与力度条");
        noOverlap(hint, clubs, "提示与球杆栏");
        noOverlap(power, clubs, "力度条与球杆栏");
        noOverlap(itemBar, holeCard, "道具栏与信息卡");
        noOverlap(itemBar, windPill, "道具栏与风向标");
        noOverlap(itemBar, coinPill, "道具栏与金币计数");
        noOverlap(itemBar, actions, "道具栏与操作按钮");
        noOverlap(itemBar, hint, "道具栏与提示");
        noOverlap(itemBar, power, "道具栏与力度条");
        noOverlap(itemBar, clubs, "道具栏与球杆栏");
        noOverlap(energyGauge, superButton, "能量槽与超级击球按钮");
        touchTarget(q('[data-slot="super-button"]'), "超级击球按钮");
        const itemButtons = qa('[data-slot="item-button"]');
        itemButtons.forEach((el, i) => {
          inViewport(el, `道具按钮 ${i}`);
          touchTarget(el, `道具按钮 ${i}`);
        });
        for (let i = 0; i < itemButtons.length; i++) {
          for (let j = i + 1; j < itemButtons.length; j++) {
            noOverlap(rectOf(itemButtons[i]), rectOf(itemButtons[j]), `道具按钮 ${i} 与 ${j}`);
          }
        }
        qa('[data-slot="icon-button"]').forEach((el, i) => {
          inViewport(el, `图标按钮 ${i}`);
          touchTarget(el, `图标按钮 ${i}`);
        });
        qa('[data-slot="club-button"]').forEach((el, i) => {
          inViewport(el, `球杆按钮 ${i}`);
          touchTarget(el, `球杆按钮 ${i}`);
        });
      }

      if (state === "hole") {
        // 星级、金币明细与合计都要在面板里，不能被挤出去
        const stars = inViewport(q('[data-slot="stars"]'), "星级");
        const breakdown = inViewport(q('[data-slot="coin-breakdown"]'), "金币明细");
        const coinTotal = inViewport(q('[data-slot="coin-total"]'), "金币合计");
        const record = q('[data-slot="new-record"]');
        if (record instanceof HTMLElement && !record.hidden) inViewport(record, "新纪录");
        noOverlap(stars, breakdown, "星级与金币明细");
        noOverlap(breakdown, coinTotal, "金币明细与金币合计");
      }

      if (state === "summary") {
        inViewport(q('[data-slot="round-totals"]'), "本轮统计");
        // 十八洞 + 合计共十九行，矮横屏放不下：表格区域自己滚动（summary-screen 的 max-h），
        // 面板本身仍然不允许溢出。表格比容器高时，容器必须可滚动。
        const table = openScreen?.querySelector("table") ?? null;
        const wrap = table?.parentElement ?? null;
        if (table && wrap && table.scrollHeight > wrap.clientHeight + 1) {
          const overflowY = getComputedStyle(wrap).overflowY;
          if (overflowY !== "auto" && overflowY !== "scroll") {
            found.push(`${tag}: 总结算表格超高但表格区域不能滚动（overflow-y=${overflowY}）`);
          }
        }
        // 合计行必须始终在表格区域里：矮横屏下它吸在底部，滚到哪里都看得见；
        // 滚到底时它回到自己的位置，不能盖住最后一洞。
        // 量的是单元格而不是行：吸底的单元格移位后，表格行自己的包围盒还留在原处。
        const totalRow = table?.querySelector("tbody tr:last-child") ?? null;
        const prevRow = totalRow?.previousElementSibling ?? null;
        const totalCells = Array.from(totalRow?.querySelectorAll("td") ?? []);
        if (wrap && totalCells.length) {
          const inside = (): boolean => {
            const wr = rectOf(wrap);
            return totalCells.every((c) => {
              const r = rectOf(c);
              return r.top >= wr.top - 1 && r.bottom <= wr.bottom + 1;
            });
          };
          if (!inside()) found.push(`${tag}: 合计行不在表格区域内`);
          if (prevRow && wrap.scrollHeight > wrap.clientHeight + 1) {
            const before = wrap.scrollTop;
            wrap.scrollTop = wrap.scrollHeight;
            if (!inside()) found.push(`${tag}: 滚到底后合计行不在表格区域内`);
            const lastCell = prevRow.querySelector("td:last-child");
            if (lastCell && rectOf(lastCell).bottom > rectOf(totalCells[0]).top + 1) {
              found.push(`${tag}: 滚到底后合计行盖住了最后一洞`);
            }
            wrap.scrollTop = before;
          }
        }
      }

      if (state === "pause") {
        inViewport(q('[data-slot="items-section"]'), "道具区");
        // 画质控件：自动 / 高 / 中 / 低
        //   · 四个选项都要在视口里，触控目标不小于 44px；
        //   · 控件整体不能超出面板（面板本身不能滚动）。
        const segRect = inViewport(q('[data-slot="segmented"]'), "画质控件");
        const options = qa('[data-slot="segmented-option"]');
        if (options.length !== 4) found.push(`${tag}: 画质选项应有 4 个，实际 ${options.length}`);
        options.forEach((el, i) => {
          inViewport(el, `画质选项 ${i}`);
          touchTarget(el, `画质选项 ${i}`);
        });
        if (segRect && panel) {
          const pr = rectOf(panel);
          if (
            segRect.left < pr.left - 1 ||
            segRect.right > pr.right + 1 ||
            segRect.top < pr.top - 1 ||
            segRect.bottom > pr.bottom + 1
          ) {
            found.push(`${tag}: 画质控件超出面板`);
          }
        }
      }

      if (state === "regionSelect") {
        // 地区选择屏：标题、六张卡、卡片上的地区名与旧版巡回最佳
        inViewport(openScreen?.querySelector("h2") ?? null, "地区选择屏标题");
        const cards = qa('[data-slot="region-card"]');
        if (cards.length !== 6) found.push(`${tag}: 地区卡应有 6 张，实际 ${cards.length}`);
        // 卡片区在矮屏上自己滚动：卡片可以滚出视口，但不能超出卡片区
        const list = q('[data-slot="region-cards"]');
        const listRect = inViewport(list, "地区卡区域");
        cards.forEach((el, i) => {
          touchTarget(el, `地区卡 ${i}`);
          // 卡片的无障碍名称要含地区名
          const name = el.querySelector('[data-slot="region-name"]')?.textContent ?? "";
          const label = el.getAttribute("aria-label") ?? "";
          if (!name || !label.includes(name)) {
            found.push(`${tag}: 地区卡 ${i} 的无障碍名称不含地区名（${label}）`);
          }
          if (listRect) {
            const r = rectOf(el);
            if (r.left < listRect.left - 1 || r.right > listRect.right + 1) {
              found.push(`${tag}: 地区卡 ${i} 超出卡片区域`);
            }
          }
        });
        // 第一张卡要看得见（卡片区从顶部开始）
        if (cards.length) inViewport(cards[0], "第一张地区卡");
        // 矮横屏（手机横持）两列排布：六个地区都要完整显示在卡片区域里，不用滚
        if (vw > vh && vh <= 480 && listRect) {
          cards.forEach((el, i) => {
            const r = rectOf(el);
            if (r.top < listRect.top - 1 || r.bottom > listRect.bottom + 1) {
              found.push(`${tag}: 矮横屏下地区卡 ${i} 没有完整显示在卡片区域里`);
            }
          });
        }
        for (let i = 0; i < cards.length; i++) {
          for (let j = i + 1; j < cards.length; j++) {
            noOverlap(rectOf(cards[i]), rectOf(cards[j]), `地区卡 ${i} 与 ${j}`);
          }
        }
        // 卡片区放不下时自己滚动（竖屏小手机上六张卡放不下）
        if (list) {
          const overflowY = getComputedStyle(list).overflowY;
          if (
            list.scrollHeight > list.clientHeight + 1 &&
            overflowY !== "auto" &&
            overflowY !== "scroll"
          ) {
            found.push(`${tag}: 地区卡超高但卡片区不能滚动（overflow-y=${overflowY}）`);
          }
        }
        inViewport(q('[data-slot="legacy-best"]'), "旧版巡回最佳");
      }

      if (state === "regionSummary") {
        inViewport(q('[data-slot="round-totals"]'), "本地区统计");
        // 地区结算：三行 + 合计
        const table = openScreen?.querySelector("table") ?? null;
        const rows = table?.querySelectorAll("tbody tr").length ?? 0;
        if (rows !== 4) found.push(`${tag}: 地区结算应是三行 + 合计，实际 ${rows}`);
        const totalCells = Array.from(table?.querySelectorAll("tbody tr:last-child td") ?? []);
        if (totalCells.length === 0) found.push(`${tag}: 地区结算没有合计行`);
      }

      if (
        state === "pause" ||
        state === "hole" ||
        state === "summary" ||
        state === "regionSummary"
      ) {
        const panelRect = inViewport(panel, "面板");
        const buttons = panel ? Array.from(panel.querySelectorAll('[data-slot="button"]')) : [];
        if (buttons.length === 0) found.push(`${tag}: 面板里没有按钮`);
        buttons.forEach((el, i) => {
          inViewport(el, `面板按钮 ${i}`);
          touchTarget(el, `面板按钮 ${i}`);
        });
        if (panel && panel.scrollHeight > panel.clientHeight + 1) {
          found.push(
            `${tag}: 面板需要滚动才能看全（${panel.scrollHeight} > ${panel.clientHeight}）`,
          );
        }
        if (panelRect && panelRect.height > vh + 0.5) found.push(`${tag}: 面板高度超过视口`);
      }

      if (state === "help") {
        const panelRect = inViewport(panel, "面板");
        const button = panel?.querySelector('[data-slot="button"]') ?? null;
        if (panel && button) {
          const r = rectOf(button);
          const scrollable = panel.scrollHeight > panel.clientHeight + 1;
          if (r.bottom > vh + 0.5 && !scrollable)
            found.push(`${tag}: 「知道了」按钮在视口外且面板不可滚动`);
        } else {
          found.push(`${tag}: 找不到「知道了」按钮`);
        }
        if (panelRect && panelRect.height > vh + 0.5) found.push(`${tag}: 面板高度超过视口`);
      }

      return found;
    },
    { viewport, state },
  );
}

await mkdir(shotDir, { recursive: true });
const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
    hasTouch: vp.touch,
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (e) => problems.push(`${vp.name}: pageerror: ${e.message}`));
  await page.goto(url);
  await page.waitForFunction(
    () => {
      const G = (window as unknown as { SunnyGolf?: SunnyGolf }).SunnyGolf;
      return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
    },
    null,
    { timeout: 30000 },
  );

  const check = async (state: string, wait = 700): Promise<void> => {
    await page.waitForTimeout(wait);
    await page.screenshot({ path: join(shotDir, `${vp.name}-${state}.png`) });
    problems.push(...(await audit(page, vp.name, state)));
  };

  await check("start", 900); // 等启动画面 0.5 秒淡出

  await page.getByRole("button", { name: "开始挥杆" }).click();
  await page.waitForFunction(
    () =>
      (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.Game.getSnapshot().state ===
      "regionSelect",
    null,
    { timeout: 15000 },
  );
  // 地区选择屏：真实数据（有的地区打过、有的还没打）
  await page.evaluate(
    (d) => {
      const G = (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf;
      G.UIManager.setRegions(d.regions);
      G.UIManager.setLegacyBest(72);
    },
    { regions: REGIONS },
  );
  await check("regionSelect");

  // 选一个地区开打（点卡片后地区选择屏自己关掉）
  await page.locator('[data-slot="region-card"][data-region="morning-bay"]').click();
  await page.waitForFunction(
    () =>
      (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.Game.getSnapshot().state ===
      "aiming",
    null,
    { timeout: 15000 },
  );
  await page.evaluate(() =>
    (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.hideToast(),
  );
  await check("hud");

  await page.getByRole("button", { name: "暂停" }).click();
  await check("pause");

  await page.getByRole("button", { name: "玩法说明" }).click();
  await check("help");
  await page.getByRole("button", { name: "知道了" }).click();
  await page.getByRole("button", { name: "继续比赛" }).click();
  await page.waitForTimeout(400);

  await page.evaluate(
    (d) => (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.showHolePanel(d),
    HOLE_PANEL,
  );
  await check("hole");
  await page.evaluate(() =>
    (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.setScreen("hole", false),
  );

  await page.evaluate(
    (d) => (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.showSummary(d),
    SUMMARY,
  );
  await check("summary");

  // 地区总结算：先把总成绩面板关掉，两块面板不同时开着
  await page.evaluate(() =>
    (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.setScreen("summary", false),
  );
  await page.evaluate(
    (d) => (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.showRegionSummary(d),
    REGION_SUMMARY,
  );
  await check("regionSummary");

  await page.close();
}

await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`ui layout ok（${VIEWPORTS.length} 种视口 × 8 个界面，截图在 tests/screenshots/）`);
