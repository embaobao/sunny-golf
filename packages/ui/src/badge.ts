import { cn } from "./cn";
import { h } from "./dom";

export type BadgeTone = "neutral" | "under" | "over";

/** 成绩标签：under 低于标准杆，over 高于标准杆 */
export function createBadge(tone: BadgeTone, text: string): HTMLSpanElement {
  return h(
    "span",
    {
      class: cn(
        "inline-block rounded-full px-[9px] py-0.5 text-[12px] font-black",
        tone === "under" ? "bg-sun" : tone === "over" ? "bg-flag/16 text-flag-deep" : "bg-ink/12",
      ),
      dataset: { slot: "badge", tone },
    },
    text,
  );
}
