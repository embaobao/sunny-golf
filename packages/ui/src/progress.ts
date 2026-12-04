import { cn } from "./cn";
import { h } from "./dom";

export type ProgressTone = "heat" | "accent" | "ink";

export interface ProgressOptions {
  tone?: ProgressTone;
  /** 无障碍名称 */
  label?: string;
  className?: string;
}

export interface ProgressHandle {
  el: HTMLDivElement;
  /** 设置进度，夹在 0..1 */
  set(value: number): void;
}

const tones: Record<ProgressTone, string> = {
  heat: "bg-linear-to-r from-heat-1 via-heat-2 to-heat-3",
  accent: "bg-accent",
  ink: "bg-ink",
};

/** 进度条。填充用 scaleX 实现，高频更新时只改 transform。 */
export function createProgress({
  tone = "heat",
  label,
  className,
}: ProgressOptions = {}): ProgressHandle {
  const fill = h("div", {
    class: cn(
      "h-full w-full origin-left scale-x-0 rounded-[inherit] transition-transform duration-[60ms] ease-linear",
      tones[tone],
    ),
  });
  const el = h(
    "div",
    {
      class: cn("h-3 overflow-hidden rounded-full bg-ink/16", className),
      role: "progressbar",
      "aria-label": label,
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      "aria-valuenow": 0,
      dataset: { slot: "progress" },
    },
    fill,
  );

  function set(value: number): void {
    const v = Math.min(1, Math.max(0, value));
    fill.style.transform = "scaleX(" + v + ")";
    el.setAttribute("aria-valuenow", String(Math.round(v * 100)));
  }

  return { el, set };
}
