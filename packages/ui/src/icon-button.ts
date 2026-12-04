import { cn } from "./cn";
import { type Child, h } from "./dom";

export interface IconButtonOptions {
  /** 图标：用 icon() 生成 */
  icon: Child;
  /** 图标下方的小字 */
  label: string;
  onClick?: () => void;
  /** 无障碍名称；默认用 label */
  ariaLabel?: string;
  /** 开关型按钮的按下状态 */
  ariaPressed?: boolean;
  className?: string;
  disabled?: boolean;
}

/** 毛玻璃图标按钮（HUD 右上角） */
export function createIconButton({
  icon,
  label,
  onClick,
  ariaLabel,
  ariaPressed,
  className,
  disabled,
}: IconButtonOptions): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class: cn(
        "glass pointer-events-auto flex size-12 shrink-0 cursor-pointer flex-col items-center justify-center gap-px rounded-[15px] p-0",
        "transition-[transform,background-color] duration-150 outline-none hover:bg-glass-strong active:scale-90 active:bg-glass-strong",
        "focus-visible:ring-3 focus-visible:ring-white/80 disabled:pointer-events-none disabled:opacity-45 short-landscape:size-11",
        className,
      ),
      dataset: { slot: "icon-button" },
      "aria-label": ariaLabel ?? label,
      "aria-pressed": ariaPressed,
      disabled,
      on: onClick ? { click: onClick } : undefined,
    },
    icon,
    h("span", { class: "text-[9.5px] leading-none font-extrabold" }, label),
  );
}
