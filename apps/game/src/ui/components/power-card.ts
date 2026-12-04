import { createProgress, h } from "@sunny-golf/ui";
import type { Hot } from "../hot";

/** 力度条：拖动时每次移动都更新，走高频通道 */
export function createPowerCard(hot: Hot): HTMLElement {
  const bar = createProgress({ tone: "heat", label: "力度", className: "flex-1" });
  const value = h(
    "span",
    { class: "min-w-[46px] text-right text-[15px] font-black tabular-nums" },
    "0%",
  );
  const el = h(
    "div",
    {
      class:
        "glass flex w-full max-w-[440px] items-center gap-2.5 rounded-md px-[14px] py-[9px] landscape:[grid-area:power] landscape:w-[min(300px,34vw)] landscape:max-w-none",
      dataset: { slot: "power-card" },
    },
    h("span", { class: "text-[12px] font-extrabold text-ink-soft" }, "力度"),
    bar.el,
    value,
  );

  let shown = -1;
  hot.bind("power", (power) => {
    const percent = Math.round(power * 100);
    if (percent === shown) return;
    shown = percent;
    bar.set(percent / 100);
    value.textContent = percent + "%";
  });
  return el;
}
