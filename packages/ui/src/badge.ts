import { cn } from "./cn";
import { h } from "./dom";

export type BadgeTone = "neutral" | "under" | "over";

/**
 * 成绩标签：under 低于标准杆，over 高于标准杆。
 * 矮横屏下去掉上下内边距：徽章是表格行里最高的东西，它一收紧整行都变矮，表格能多露几行。
 */
export function createBadge(tone: BadgeTone, text: string): HTMLSpanElement {
  return h(
    "span",
    {
      class: cn(
        "inline-block rounded-full px-[9px] py-0.5 text-[12px] font-black short-landscape:py-0",
        tone === "under" ? "bg-sun" : tone === "over" ? "bg-flag/16 text-flag-deep" : "bg-ink/12",
      ),
      dataset: { slot: "badge", tone },
    },
    text,
  );
}
