import { h } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 全屏闪光：重新加类名并强制回流，让动画从头播放 */
export function createFlash(store: UIStore): HTMLElement {
  const el = h("div", {
    class: "pointer-events-none fixed inset-0 z-[13] opacity-0",
    "aria-hidden": "true",
    dataset: { slot: "flash" },
  });
  store.watch(
    (s) => s.flash,
    (flash) => {
      if (!flash) return;
      el.style.background = flash.color;
      el.classList.remove("animate-flash");
      void el.offsetWidth;
      el.classList.add("animate-flash");
    },
  );
  return el;
}

/** 切洞转场 */
export function createFade(store: UIStore): HTMLElement {
  const el = h("div", {
    class:
      "pointer-events-none fixed inset-0 z-40 bg-fade opacity-0 transition-opacity duration-200 data-[on=true]:opacity-100",
    "aria-hidden": "true",
    dataset: { slot: "fade", on: "false" },
  });
  store.watch(
    (s) => s.fade,
    (on) => {
      el.dataset.on = on ? "true" : "false";
    },
  );
  return el;
}
