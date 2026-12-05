import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * 合并类名：clsx 处理条件与假值，tailwind-merge 去掉同一属性组里互相冲突的类。
 * 自定义阴影名（shadow-glass / shadow-panel / shadow-cta / shadow-cta-down / shadow-ink /
 * shadow-sticky-top）登记到 shadow 组，这样 cn("shadow-cta", "shadow-none") 能正确互斥。
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      shadow: [{ shadow: ["glass", "panel", "cta", "cta-down", "ink", "sticky-top"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
