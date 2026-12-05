import { ENERGY, ITEMS, type ItemId } from "@sunny-golf/core";
import { h } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/* =========================================================
 * HUD 道具栏：能量格 + 超级击球 + 三个道具按钮
 *     · 能量格是 5 个小圆点，满格时点亮；
 *     · 超级击球在能量满 5 格时可点，点亮表示"下一杆生效"；
 *     · 道具按钮右上角是库存角标，没有库存时禁用（已经点亮的除外，点亮时要能取消）。
 *     所有按钮都保证 44px 以上的触控目标；文字写死行高，
 *     不依赖字体默认行高（Linux 与 Windows 的中文字体度量不同）。
 *     禁用的按钮保留指针事件：否则触摸会漏到画布上，变成一次误触的蓄力。
 * ========================================================= */

/** 按钮上显示的短名字：完整名字在暂停面板里 */
const SHORT: Record<ItemId, string> = {
  mulligan: "重打",
  magnet: "磁力",
  scope: "瞄准",
};

/** 道具按钮的统一样式 */
const ITEM_CLASS =
  "pointer-events-auto relative flex h-[44px] min-w-[48px] max-[350px]:min-w-[44px] cursor-pointer items-center justify-center " +
  "rounded-xl border border-glass-line bg-white/72 px-[9px] text-[12px] leading-[1.2] font-black text-ink " +
  "shadow-glass transition-[transform,background-color,box-shadow] duration-150 outline-none " +
  "hover:bg-white/85 active:scale-95 focus-visible:ring-3 focus-visible:ring-white/80 " +
  "disabled:cursor-default disabled:opacity-45 data-[on=true]:bg-accent data-[on=true]:text-white";

/** 库存角标 */
function createBadge(id: ItemId): HTMLElement {
  return h(
    "i",
    {
      class:
        "absolute -top-[4px] -right-[4px] min-w-[15px] rounded-full bg-ink px-[3px] " +
        "text-center text-[9.5px] leading-[15px] font-black text-cream tabular-nums",
      dataset: { slot: "item-count", item: id },
    },
    "0",
  );
}

export function createItemBar(store: UIStore): HTMLElement {
  /* ---------- 能量格 ---------- */
  const cells: HTMLElement[] = [];
  const gauge = h("div", {
    class:
      "flex h-[28px] items-center gap-[3px] rounded-full border border-glass-line bg-white/72 " +
      "px-[8px] shadow-glass",
    dataset: { slot: "energy-gauge" },
    "aria-label": "能量",
  });
  for (let i = 0; i < ENERGY.max; i++) {
    const cell = h("span", {
      class:
        "h-[9px] w-[9px] rounded-full bg-ink/18 transition-colors duration-150 data-[on=true]:bg-accent",
      dataset: { slot: "energy-cell", index: String(i), on: "false" },
    });
    cells.push(cell);
    gauge.appendChild(cell);
  }

  /* ---------- 超级击球 ---------- */
  const superButton = h(
    "button",
    {
      type: "button",
      class:
        "pointer-events-auto flex h-[44px] min-w-[64px] max-[350px]:min-w-[56px] cursor-pointer items-center justify-center " +
        "rounded-xl border border-glass-line bg-white/72 px-[10px] text-[12px] leading-[1.2] font-black " +
        "whitespace-nowrap text-ink shadow-glass transition-[transform,background-color,box-shadow] duration-150 " +
        "outline-none hover:bg-white/85 active:scale-95 focus-visible:ring-3 focus-visible:ring-white/80 " +
        "disabled:cursor-default disabled:opacity-45 data-[on=true]:border-accent data-[on=true]:bg-accent " +
        "data-[on=true]:text-white",
      dataset: { slot: "super-button", on: "false" },
      "aria-pressed": "false",
      "aria-label": "超级击球",
      on: { click: () => store.getState().handlers?.onToggleSuper() },
    },
    "超级击球",
  );

  /* ---------- 三个道具按钮 ---------- */
  const buttons = new Map<ItemId, HTMLButtonElement>();
  const badges = new Map<ItemId, HTMLElement>();
  const ids: ItemId[] = ["mulligan", "magnet", "scope"];
  for (const id of ids) {
    const badge = createBadge(id);
    badges.set(id, badge);
    const button = h(
      "button",
      {
        type: "button",
        class: ITEM_CLASS,
        dataset: { slot: "item-button", item: id, on: "false" },
        "aria-label": ITEMS[id].label,
        on: { click: () => store.getState().handlers?.onUseItem(id) },
      },
      h("span", { class: "leading-[1.2] whitespace-nowrap" }, SHORT[id]),
      badge,
    );
    buttons.set(id, button);
  }

  const el = h(
    "div",
    {
      class: "pointer-events-none flex items-center gap-2 max-[350px]:gap-1",
      dataset: { slot: "item-bar" },
    },
    gauge,
    superButton,
    buttons.get("mulligan") as HTMLButtonElement,
    buttons.get("magnet") as HTMLButtonElement,
    buttons.get("scope") as HTMLButtonElement,
  );

  /* ---------- 状态同步 ---------- */
  let shownEnergy = -1;
  store.watch(
    (s) => s.energy,
    (energy) => {
      if (energy === shownEnergy) return;
      shownEnergy = energy;
      for (let i = 0; i < cells.length; i++) {
        cells[i].dataset.on = i < energy ? "true" : "false";
      }
    },
  );

  let shownItems = "";
  store.watch(
    (s) => s.items,
    (items) => {
      const key = items.mulligan + "/" + items.magnet + "/" + items.scope;
      if (key === shownItems) return;
      shownItems = key;
      for (const id of ids) {
        const badge = badges.get(id);
        if (badge) badge.textContent = String(items[id]);
      }
    },
  );

  let shownSuper = false;
  store.watch(
    (s) => s.superArmed,
    (on) => {
      if (on === shownSuper) return;
      shownSuper = on;
      superButton.dataset.on = on ? "true" : "false";
      superButton.setAttribute("aria-pressed", String(on));
    },
  );

  let shownMagnet = false;
  store.watch(
    (s) => s.magnetArmed,
    (on) => {
      if (on === shownMagnet) return;
      shownMagnet = on;
      const button = buttons.get("magnet");
      if (button) button.dataset.on = on ? "true" : "false";
    },
  );

  let shownScope = false;
  store.watch(
    (s) => s.scopeActive,
    (on) => {
      if (on === shownScope) return;
      shownScope = on;
      const button = buttons.get("scope");
      if (button) button.dataset.on = on ? "true" : "false";
    },
  );

  /*
   * 道具按钮的可用性：道具栏可操作，且库存大于 0 或已经点亮。
   * 点亮时不能禁用：用掉最后一个库存后还要点得到，才能取消。
   */
  store.watch(
    (s) =>
      s.gearEnabled +
      "/" +
      s.items.mulligan +
      "/" +
      s.items.magnet +
      "/" +
      s.items.scope +
      "/" +
      s.magnetArmed +
      "/" +
      s.scopeActive +
      "/" +
      s.mulliganReady,
    () => {
      const s = store.getState();
      for (const id of ids) {
        const button = buttons.get(id);
        if (!button) continue;
        if (id === "mulligan") {
          button.disabled = !s.gearEnabled || !s.mulliganReady;
        } else {
          const lit = id === "magnet" ? s.magnetArmed : s.scopeActive;
          button.disabled = !s.gearEnabled || (!lit && s.items[id] <= 0);
        }
      }
    },
  );

  /* 超级击球：能量满 5 格才可点 */
  store.watch(
    (s) => s.gearEnabled + "/" + s.energy,
    () => {
      const s = store.getState();
      superButton.disabled = !s.gearEnabled || s.energy < ENERGY.max;
    },
  );

  return el;
}
