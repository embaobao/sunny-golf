import { cn } from "./cn";
import { type Child, h } from "./dom";

export interface PanelOptions {
  className?: string;
  children?: Child[];
}

/** 面板：全屏界面里的居中卡片。入场动画由外层 Screen 的 data-open 驱动。 */
export function createPanel({ className, children = [] }: PanelOptions = {}): HTMLDivElement {
  return h(
    "div",
    {
      class: cn(
        "w-full max-w-[420px] max-h-full overflow-auto overscroll-contain touch-pan-y rounded-3xl border border-glass-line bg-glass-strong",
        "px-[22px] pt-6 pb-[22px] shadow-panel backdrop-blur-[18px] backdrop-saturate-[1.7]",
        "translate-y-4 scale-[.97] transition-transform duration-500 ease-out",
        "group-data-[open=true]/screen:translate-y-0 group-data-[open=true]/screen:scale-100",
        "landscape:max-w-[520px] short-landscape:px-[18px] short-landscape:py-3",
        className,
      ),
      dataset: { slot: "panel" },
    },
    ...children,
  );
}

/** 面板顶部的小标签（PAUSED / HOW TO PLAY / 第 1 洞 · 标准杆 3） */
export function createPanelKicker(text: string): HTMLParagraphElement {
  return h(
    "p",
    {
      class:
        "mb-1 text-[12px] font-extrabold tracking-[.14em] text-ink-soft " +
        "short-landscape:leading-[1.2]",
    },
    text,
  );
}

/** 面板标题 */
export function createPanelTitle(id: string, text: string): HTMLHeadingElement {
  return h(
    "h2",
    {
      id,
      class:
        "mb-[14px] text-[clamp(26px,7vw,34px)] leading-[1.15] font-black tracking-[.03em] short-landscape:mb-2 short-landscape:text-[24px]",
    },
    text,
  );
}

/** 面板正文 */
export function createPanelText(text: string): HTMLParagraphElement {
  return h("p", { class: "mb-[14px] text-[14.5px] leading-[1.65] font-semibold text-ink" }, text);
}

/** 面板底部的按钮区：竖排，间距固定 */
export function createPanelActions(...buttons: Child[]): HTMLDivElement {
  return h("div", { class: "mt-4 flex flex-col gap-2.5 short-landscape:mt-2" }, ...buttons);
}
