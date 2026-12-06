import { h, icon } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 操作提示胶囊 */
export function createHintPill(store: UIStore): HTMLElement {
  const text = h("span");
  const el = h(
    "div",
    {
      class:
        "glass max-w-full truncate rounded-full px-[13px] py-1.5 text-[12.5px] font-bold whitespace-nowrap transition-[opacity,transform] duration-300 ease-out " +
        "landscape:[grid-area:hint] landscape:mb-1.5 landscape:justify-self-center data-[on=false]:translate-y-1.5 data-[on=false]:opacity-0 max-[350px]:text-[11.5px]",
      dataset: { slot: "hint", on: "false" },
    },
    icon(
      "arrowDown",
      "mr-1 inline-block size-3.5 align-[-2px] stroke-[2.6] animate-nudge motion-reduce:animate-none",
    ),
    text,
  );
  store.watch(
    (s) => s.hint,
    (hint) => {
      text.textContent = hint.text;
      el.dataset.on = hint.visible ? "true" : "false";
    },
  );
  return el;
}
