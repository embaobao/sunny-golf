import { cn } from "./cn";
import { type Child, h } from "./dom";

export interface GlassCardOptions {
  className?: string;
  children?: Child[];
}

/** 毛玻璃卡片：HUD 信息块、开始界面的说明卡 */
export function createGlassCard({
  className,
  children = [],
}: GlassCardOptions = {}): HTMLDivElement {
  return h(
    "div",
    { class: cn("glass rounded-md", className), dataset: { slot: "glass-card" } },
    ...children,
  );
}
