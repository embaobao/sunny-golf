import { ENERGY, ITEMS, type ItemId } from "@sunny-golf/core";
import {
  createButton,
  createPanel,
  createPanelActions,
  createPanelKicker,
  createPanelTitle,
  createScreen,
  createSegmented,
  createSwitch,
  h,
  icon,
} from "@sunny-golf/ui";
import type { QualityTier } from "../../perf-core";
import type { UIStore } from "../store";

/** 设置区的一行：左边是标题，右边是开关；note 是开关下方的补充说明 */
function settingRow(label: string, sw: HTMLButtonElement, note?: HTMLElement): HTMLElement {
  const row = h(
    "div",
    { class: "flex items-center justify-between gap-3 py-[3px]" },
    h("span", { class: "text-[14px] font-bold text-ink" }, label),
    sw,
  );
  if (!note) return row;
  return h("div", {}, row, note);
}

/* =========================================================
 * 道具区：金币兑换 / 能量充能
 *     一行三样：名字与库存、兑换按钮（金币）、充能按钮（2 格能量）。
 *     库存满了两个按钮都禁用；金币不够时兑换按钮禁用。
 *     文字写死行高，不依赖字体默认行高（Linux 与 Windows 的中文字体度量不同）。
 * ========================================================= */

/** 金币兑换按钮：金币图标 + 价格 */
function coinButton(cost: number, label: string, onClick: () => void): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class:
        "inline-flex min-h-[44px] min-w-[52px] cursor-pointer items-center justify-center gap-1 " +
        "rounded-lg border-0 bg-ink px-2.5 text-[13px] leading-[1.2] font-black text-cream shadow-ink " +
        "transition-transform duration-100 outline-none active:translate-y-1 active:shadow-cta-down " +
        "focus-visible:ring-3 focus-visible:ring-white/80 disabled:pointer-events-none disabled:opacity-45",
      dataset: { slot: "button", variant: "ink", size: "md" },
      "aria-label": "用 " + cost + " 金币兑换" + label,
      on: { click: onClick },
    },
    icon("coin", "size-[13px] shrink-0 stroke-[1.8] text-sun"),
    String(cost),
  );
}

/** 充能按钮：消耗 2 格能量换 1 个库存 */
function chargeButton(label: string, onClick: () => void): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class:
        "inline-flex min-h-[44px] min-w-[52px] cursor-pointer items-center justify-center " +
        "rounded-lg border border-glass-line bg-white/42 px-2.5 text-[13px] leading-[1.2] font-black " +
        "text-ink transition-transform duration-100 outline-none active:scale-[.98] " +
        "focus-visible:ring-3 focus-visible:ring-white/80 disabled:pointer-events-none disabled:opacity-45",
      dataset: { slot: "button", variant: "ghost", size: "md" },
      "aria-label": "消耗 " + ENERGY.rechargeCost + " 格能量为" + label + "充能",
      on: { click: onClick },
    },
    "充能",
  );
}

/** 道具区 */
function createItemsSection(store: UIStore): HTMLElement {
  const ids: ItemId[] = ["mulligan", "magnet", "scope"];
  const stocks = new Map<ItemId, HTMLElement>();
  const buys = new Map<ItemId, HTMLButtonElement>();
  const charges = new Map<ItemId, HTMLButtonElement>();
  const rows: HTMLElement[] = [];

  for (const id of ids) {
    const def = ITEMS[id];
    const stock = h(
      "span",
      {
        class: "text-[12px] leading-[1.3] font-black text-accent-deep tabular-nums",
        dataset: { slot: "item-stock", item: id },
      },
      "×0",
    );
    stocks.set(id, stock);
    const buy = coinButton(def.cost, def.label, () => {
      store.getState().handlers?.onBuyItem(id);
    });
    buys.set(id, buy);
    const charge = chargeButton(def.label, () => {
      store.getState().handlers?.onRechargeItem(id);
    });
    charges.set(id, charge);

    rows.push(
      h(
        "div",
        { class: "flex items-center justify-between gap-1.5" },
        h(
          "span",
          { class: "flex items-baseline gap-1 text-[12px] leading-[1.3] font-bold text-ink" },
          h("span", { class: "leading-[1.3] whitespace-nowrap" }, def.label),
          stock,
        ),
        h("span", { class: "flex shrink-0 items-center gap-1.5" }, buy, charge),
      ),
    );
  }

  const section = h(
    "div",
    { class: "mt-2.5 flex min-w-[150px] flex-col", dataset: { slot: "items-section" } },
    h(
      "p",
      { class: "mb-1 text-[12px] leading-[1.3] font-extrabold tracking-[.14em] text-ink-soft" },
      "道具",
      // 提示与标题放在同一行：矮横屏下面板高度紧张，多一行就可能溢出
      h(
        "span",
        { class: "ml-1 text-[11px] leading-[1.3] font-semibold tracking-normal text-ink-soft" },
        "充能耗 " + ENERGY.rechargeCost + " 能量",
      ),
    ),
    ...rows,
  );

  /* 库存、金币与能量变化时更新数字与按钮的可用性 */
  let shownKey = "";
  store.watch(
    (s) =>
      s.items.mulligan +
      "/" +
      s.items.magnet +
      "/" +
      s.items.scope +
      "/" +
      s.coins +
      "/" +
      s.energy,
    () => {
      const s = store.getState();
      const key =
        s.items.mulligan +
        "/" +
        s.items.magnet +
        "/" +
        s.items.scope +
        "/" +
        s.coins +
        "/" +
        s.energy;
      if (key === shownKey) return;
      shownKey = key;
      for (const id of ids) {
        const def = ITEMS[id];
        const stock = stocks.get(id);
        if (stock) stock.textContent = "×" + s.items[id] + "/" + def.max;
        const buy = buys.get(id);
        if (buy) buy.disabled = s.coins < def.cost || s.items[id] >= def.max;
        const charge = charges.get(id);
        if (charge) charge.disabled = s.energy < ENERGY.rechargeCost || s.items[id] >= def.max;
      }
    },
  );

  return section;
}

/** 暂停面板 */
export function createPauseScreen(store: UIStore): HTMLElement {
  const resume = createButton({
    label: "继续比赛",
    onClick: () => store.getState().handlers?.onResume(),
  });
  const screen = createScreen({ titleId: "pause-title" });
  screen.setPrimaryButton(resume);

  /* ---------- 设置区：音效 / 振动 / 镜头震动 ---------- */
  const sound = createSwitch({
    label: "音效",
    checked: true,
    onChange: () => {
      store.getState().handlers?.onToggleSound();
    },
  });
  const vibration = createSwitch({
    label: "振动",
    checked: true,
    onChange: () => {
      store.getState().handlers?.onToggleVibration();
    },
  });
  const shake = createSwitch({
    label: "镜头震动",
    checked: true,
    onChange: () => {
      store.getState().handlers?.onToggleShake();
    },
  });
  const previewWind = createSwitch({
    label: "预览含风",
    checked: true,
    onChange: () => {
      store.getState().handlers?.onTogglePreviewWind();
    },
  });
  const vibrationNote = h(
    "p",
    { class: "text-[12px] font-semibold text-ink-soft tiny-landscape:hidden" },
    "此设备不支持",
  );
  vibrationNote.hidden = true;

  /* ---------- 画质：自动 / 高 / 中 / 低 ---------- */
  const quality = createSegmented({
    options: [
      { value: "auto", label: "自动" },
      { value: "high", label: "高" },
      { value: "medium", label: "中" },
      { value: "low", label: "低" },
    ],
    value: "auto",
    label: "画质",
    onChange: (value) => {
      store.getState().handlers?.onSetQuality(value as QualityTier);
    },
  });

  const settings = h(
    "div",
    { class: "flex min-w-[150px] flex-col" },
    // 「设置」标题与画质控件同一行：暂停面板本来就满，能省一行是一行
    h(
      "div",
      { class: "mb-1 flex items-center justify-between gap-2 tiny-landscape:mb-0.5" },
      h("p", { class: "text-[12px] font-extrabold tracking-[.14em] text-ink-soft" }, "设置"),
      h(
        "div",
        { class: "flex items-center gap-1.5" },
        h("span", { class: "text-[12px] font-extrabold text-ink-soft" }, "画质"),
        quality.el,
      ),
    ),
    // 四个开关排成两列：两列比一列省一行的高度
    h(
      "div",
      { class: "grid grid-cols-2 gap-x-2" },
      settingRow("音效", sound.el),
      settingRow("振动", vibration.el, vibrationNote),
      settingRow("镜头震动", shake.el),
      settingRow("预览含风", previewWind.el),
    ),
  );

  // 开关状态跟着设置走：静音时音效开关是关的，设备不支持振动时振动开关禁用
  store.watch(
    (s) => !s.muted,
    (on) => sound.setChecked(on),
  );
  store.watch(
    (s) => s.vibration && s.vibrationSupported,
    (on) => vibration.setChecked(on),
  );
  store.watch(
    (s) => s.shake,
    (on) => shake.setChecked(on),
  );
  store.watch(
    (s) => s.previewWind,
    (on) => previewWind.setChecked(on),
  );
  store.watch(
    (s) => s.quality,
    (tier) => quality.setValue(tier),
  );
  store.watch(
    (s) => s.vibrationSupported,
    (supported) => {
      vibration.el.disabled = !supported;
      vibrationNote.hidden = supported;
    },
  );

  const main = h(
    "div",
    { class: "flex flex-col" },
    createPanelKicker("PAUSED"),
    createPanelTitle("pause-title", "已暂停"),
    createPanelActions(
      resume,
      createButton({
        label: "玩法说明",
        variant: "ghost",
        onClick: () => store.getState().handlers?.onHelp(),
      }),
      createButton({
        label: "重新开始",
        variant: "ghost",
        onClick: () => store.getState().handlers?.onRestart(),
      }),
    ),
  );

  // 矮横屏（手机横持）改成两列：左边标题与按钮，右边设置与道具，避免面板出现滚动条
  const body = h(
    "div",
    {
      class:
        "grid grid-cols-1 gap-3 short-landscape:grid-cols-[minmax(0,1fr)_auto] short-landscape:gap-x-7 short-landscape:items-start",
    },
    main,
    h("div", { class: "flex flex-col" }, settings, createItemsSection(store)),
  );

  // 极矮横屏（高度 ≤ 340px）：收紧面板内边距，否则放不下
  screen.el.appendChild(createPanel({ className: "tiny-landscape:py-2", children: [body] }));
  store.watch(
    (s) => s.screens.pause,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
