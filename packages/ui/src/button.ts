import { cn } from "./cn";
import { h } from "./dom";

export type ButtonVariant = "primary" | "ghost" | "ink";
export type ButtonSize = "lg" | "md" | "sm";

export interface ButtonStyle {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

const base =
  "inline-flex cursor-pointer items-center justify-center gap-2 border font-black tracking-[.08em] " +
  "touch-manipulation select-none outline-none transition-[transform,box-shadow,background-color,filter] duration-100 " +
  "focus-visible:ring-3 focus-visible:ring-white/80 disabled:pointer-events-none disabled:opacity-45";

const variants: Record<ButtonVariant, string> = {
  primary:
    "border-transparent bg-linear-to-b from-accent-light to-accent text-white shadow-cta " +
    "text-shadow-cta hover:brightness-105 active:translate-y-1 active:shadow-cta-down",
  ghost:
    "border-glass-line bg-white/42 text-ink hover:bg-white/55 active:scale-[.98] active:bg-white/62",
  ink: "border-transparent bg-ink text-cream shadow-ink hover:brightness-110 active:scale-[.97]",
};

const sizes: Record<ButtonSize, string> = {
  lg: "min-h-[52px] rounded-xl px-5 py-3 text-[17px] short-landscape:min-h-[46px] short-landscape:px-4 short-landscape:py-2",
  md: "min-h-[44px] rounded-lg px-4 py-2 text-[15px]",
  sm: "min-h-[36px] rounded-md px-3 py-1.5 text-[13px]",
};

/** 按钮的类名 */
export function buttonClass({
  variant = "primary",
  size = "lg",
  className,
}: ButtonStyle = {}): string {
  return cn(base, variants[variant], sizes[size], className);
}

export interface ButtonOptions extends ButtonStyle {
  label: string;
  onClick?: () => void;
  ariaLabel?: string;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
}

/** 按钮 */
export function createButton({
  label,
  onClick,
  ariaLabel,
  disabled,
  type = "button",
  ...style
}: ButtonOptions): HTMLButtonElement {
  return h(
    "button",
    {
      type,
      class: buttonClass(style),
      dataset: { slot: "button", variant: style.variant ?? "primary", size: style.size ?? "lg" },
      "aria-label": ariaLabel,
      disabled,
      on: onClick ? { click: onClick } : undefined,
    },
    label,
  );
}
