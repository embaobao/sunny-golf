import { cn } from "./cn";
import { h } from "./dom";

export type ScreenTone = "dim" | "clear";

export interface ScreenOptions {
  /** dim：整体压暗；clear：只在底部轻微压暗（开始界面，让 3D 场景透出来） */
  tone?: ScreenTone;
  /** 面板标题的 id，用于 aria-labelledby */
  titleId: string;
}

export interface ScreenHandle {
  el: HTMLElement;
  /** 打开时把键盘焦点放到这个按钮上 */
  setPrimaryButton(button: HTMLElement | null): void;
  setOpen(open: boolean): void;
}

/**
 * 全屏界面：始终挂载，用 data-open 切换显隐，这样进场与退场都有过渡。
 * 关闭时 inert：不可聚焦、不可点击、读屏器忽略。
 */
export function createScreen({ tone = "dim", titleId }: ScreenOptions): ScreenHandle {
  let primary: HTMLElement | null = null;
  const el = h("section", {
    class: cn(
      "group/screen pad-screen fixed inset-0 z-30 grid place-items-center transition-[opacity,visibility] duration-300",
      tone === "dim" ? "bg-scrim" : "bg-linear-to-b from-transparent to-scrim-soft",
      "pointer-events-none invisible opacity-0",
    ),
    dataset: { slot: "screen", open: "false" },
    role: "dialog",
    "aria-labelledby": titleId,
    "aria-hidden": "true",
  });
  el.inert = true;

  function setOpen(open: boolean): void {
    if ((el.dataset.open === "true") === open) return;
    el.dataset.open = open ? "true" : "false";
    el.classList.toggle("visible", open);
    el.classList.toggle("opacity-100", open);
    el.classList.toggle("pointer-events-none", !open);
    el.classList.toggle("invisible", !open);
    el.classList.toggle("opacity-0", !open);
    el.inert = !open;
    if (open) {
      el.removeAttribute("aria-hidden");
      el.setAttribute("aria-modal", "true");
      primary?.focus({ preventScroll: true });
    } else {
      el.removeAttribute("aria-modal");
      el.setAttribute("aria-hidden", "true");
    }
  }

  function setPrimaryButton(button: HTMLElement | null): void {
    primary = button;
  }

  return { el, setPrimaryButton, setOpen };
}
