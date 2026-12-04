import { h } from "./dom";

/** 键盘按键 */
export function createKbd(text: string): HTMLElement {
  return h(
    "kbd",
    {
      class:
        "inline-block min-w-5 rounded-xs bg-ink px-[5px] text-center font-sans text-[11px] text-cream",
    },
    text,
  );
}
