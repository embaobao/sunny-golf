import { h, icon } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/* =========================================================
 * 金币计数：HUD 顶部的一枚胶囊
 *     · 底色用近乎不透明的浅色、字用墨色：俯视时背景是深绿色球场，
 *       半透明玻璃上的彩色小字看不清；
 *     · 走 store 切片：金币只在结算时变，不进高频通道。
 * ========================================================= */

export function createCoinPill(store: UIStore): HTMLElement {
  const value = h(
    "span",
    { class: "text-[14px] font-black text-ink tabular-nums", dataset: { slot: "coin-value" } },
    "0",
  );
  const el = h(
    "div",
    {
      class:
        "flex items-center gap-1.5 rounded-full border border-glass-line bg-white/88 py-[4px] pl-[7px] pr-[10px] " +
        "shadow-glass backdrop-blur-[14px] backdrop-saturate-[1.6]",
      dataset: { slot: "coin-pill" },
    },
    icon("coin", "size-[15px] shrink-0 stroke-[1.7] text-accent-deep"),
    value,
  );
  store.watch(
    (s) => s.coins,
    (coins) => {
      value.textContent = String(coins);
    },
  );
  return el;
}
