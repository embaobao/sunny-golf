import { h } from "@sunny-golf/ui";
import type { Hot } from "../hot";
import type { UIStore } from "../store";
import { distText, intText } from "../text";

/** 数字变化时的小动画：重新加类名并强制回流，让动画从头播放 */
function bump(node: HTMLElement): void {
  node.classList.remove("animate-bump");
  void node.offsetWidth;
  node.classList.add("animate-bump");
}

function createStat(
  label: string,
  channel: "strokes" | "total" | "distance",
  hot: Hot,
): HTMLElement {
  const value = h(
    "b",
    {
      class: "text-[19px] leading-[1.15] font-extrabold tabular-nums short-landscape:text-[16px]",
      dataset: { stat: channel },
    },
    channel === "distance" ? "—" : "0",
  );
  let shown: number | null = null;
  hot.bind(channel, (next) => {
    const n = channel === "distance" ? Math.round(next) : next;
    if (shown === n) return;
    const first = shown === null;
    shown = n;
    if (channel === "distance") {
      value.textContent = distText(n);
      return;
    }
    value.textContent = intText(n);
    if (!first) bump(value);
  });
  return h(
    "div",
    null,
    h("small", { class: "block text-[10.5px] font-bold text-ink-soft" }, label),
    value,
  );
}

/** 左上角信息卡：地区与洞号、标准杆、本洞 / 总计 / 距洞 */
export function createHoleCard(store: UIStore, hot: Hot): HTMLElement {
  // 地区名用小字，洞号用大字：竖屏窄机上这一行才放得下
  const region = h("span", { class: "text-[12px] font-bold text-ink-soft" });
  const hole = h("span", { class: "text-[15px] leading-[1.25] font-extrabold" });
  const label = h(
    "span",
    {
      class: "flex items-baseline gap-1 whitespace-nowrap",
      dataset: { slot: "hole-label" },
    },
    region,
    h("span", { class: "text-[12px] text-ink-soft" }, " · "),
    hole,
  );
  const par = h("b", { class: "text-[14px] text-ink" });
  const el = h(
    "div",
    {
      class:
        "glass min-w-[150px] rounded-lg px-[14px] pt-2.5 pb-[9px] short-landscape:px-3 short-landscape:pt-[7px] short-landscape:pb-1.5",
      dataset: { slot: "hole-card" },
    },
    h(
      "div",
      {
        class:
          "flex items-baseline gap-2 text-[15px] font-extrabold tracking-[.02em] whitespace-nowrap",
      },
      label,
      h("span", { class: "text-[12px] font-bold text-ink-soft" }, "标准杆 ", par),
    ),
    h(
      "div",
      { class: "mt-[5px] flex gap-[14px]" },
      createStat("本洞", "strokes", hot),
      createStat("总计", "total", hot),
      createStat("距洞", "distance", hot),
    ),
  );
  store.watch(
    (s) => s.hole,
    (info) => {
      region.textContent = info.region;
      hole.textContent = `第 ${info.index} 洞`;
      par.textContent = String(info.par);
    },
  );
  return el;
}
