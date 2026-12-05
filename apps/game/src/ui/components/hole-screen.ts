import {
  createButton,
  createPanel,
  createPanelActions,
  createPanelKicker,
  createPanelTitle,
  createScreen,
  h,
  icon,
} from "@sunny-golf/ui";
import type { UIStore } from "../store";
import type { HolePanelData } from "../types";

const EMPTY: HolePanelData = {
  index: 1,
  regionName: "",
  name: "",
  par: 3,
  strokes: 0,
  title: "",
  total: 0,
  isLast: false,
};

/** 三颗星之间的错开延迟（毫秒）：靠 CSS 动画的 animation-delay，不用 JS 定时器 */
const STAR_DELAY = 140;

function createScoreCell(label: string, stat: string): { el: HTMLElement; value: HTMLElement } {
  const value = h(
    "b",
    { class: "text-[26px] leading-[1.2] font-black tabular-nums", dataset: { stat } },
    "0",
  );
  const el = h(
    "div",
    { class: "rounded-md bg-white/46 px-2 py-2.5 text-center" },
    h("small", { class: "block text-[11px] font-extrabold text-ink-soft" }, label),
    value,
  );
  return { el, value };
}

/** 金币明细的一行：左边是名目，右边是数目 */
function createCoinRow(label: string, stat: string): { el: HTMLElement; value: HTMLElement } {
  const value = h(
    "b",
    { class: "text-[13px] font-black text-ink tabular-nums", dataset: { stat } },
    "0",
  );
  const el = h(
    "div",
    { class: "flex items-baseline justify-between gap-2" },
    h("span", { class: "text-[11.5px] font-bold text-ink-soft" }, label),
    value,
  );
  return { el, value };
}

/**
 * 三颗星：拿到的填成金色，没拿到的留成浅色轮廓。
 * 逐颗弹出靠 CSS 动画（animation-delay 错开），数据变了就重新触发。
 */
function createStars(): { el: HTMLElement; stars: SVGSVGElement[] } {
  const stars: SVGSVGElement[] = [];
  const row = h("div", {
    class: "flex items-center justify-center gap-1.5",
    dataset: { slot: "stars" },
  });
  for (let i = 0; i < 3; i++) {
    const star = icon("star", "size-[26px] fill-transparent stroke-[1.6] text-ink/30");
    star.dataset.slot = "star";
    star.dataset.index = String(i);
    star.dataset.lit = "false";
    star.style.animationDelay = i * STAR_DELAY + "ms";
    row.appendChild(star);
    stars.push(star);
  }
  return { el: row, stars };
}

/** 让动画从头再放一遍：去掉类名 → 强制回流 → 加回来 */
function replay(el: Element): void {
  el.classList.remove("animate-star-pop");
  void el.getBoundingClientRect().width;
  el.classList.add("animate-star-pop");
}

/** 单洞成绩面板 */
export function createHoleScreen(store: UIStore): HTMLElement {
  const kicker = createPanelKicker("");
  const title = createPanelTitle("hole-title", "");
  // 显隐用 hidden 属性（样式表里 [hidden] 是 display:none），
  // 不要写成 hidden 类名：类名会盖过属性，标记就再也出不来了
  const record = h(
    "span",
    {
      class:
        "inline-flex items-center rounded-full bg-sun px-[10px] py-[3px] text-[12px] font-black text-ink " +
        "shadow-[0_2px_6px_rgba(16,56,43,0.22)]",
      hidden: true,
      dataset: { slot: "new-record" },
    },
    "新纪录",
  );
  const stars = createStars();
  const strokes = createScoreCell("本洞杆数", "strokes");
  const par = createScoreCell("标准杆", "par");
  const total = createScoreCell("累计", "total");
  const base = createCoinRow("基础", "coin-base");
  const starCoins = createCoinRow("星级", "coin-star");
  const bonus = createCoinRow("奖励", "coin-bonus");
  const streakCoins = createCoinRow("连击", "coin-streak");
  const coinTotal = h(
    "b",
    { class: "text-[15px] font-black text-ink tabular-nums", dataset: { stat: "coins" } },
    "0",
  );
  const next = createButton({
    label: "下一洞",
    onClick: () => store.getState().handlers?.onNext(),
  });
  const screen = createScreen({ titleId: "hole-title" });
  screen.setPrimaryButton(next);
  screen.el.appendChild(
    createPanel({
      children: [
        kicker,
        h("div", { class: "flex items-center gap-2.5" }, title, record),
        stars.el,
        h("div", { class: "grid grid-cols-3 gap-2" }, strokes.el, par.el, total.el),
        h(
          "div",
          {
            class:
              "mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-white/46 px-3 py-2.5 " +
              "short-landscape:mt-2 short-landscape:gap-y-0.5 short-landscape:py-2",
            dataset: { slot: "coin-breakdown" },
          },
          base.el,
          starCoins.el,
          bonus.el,
          streakCoins.el,
        ),
        h(
          "p",
          {
            class:
              "mt-2.5 flex items-center justify-center gap-1.5 text-[13px] font-extrabold text-ink-soft " +
              "short-landscape:mt-1.5",
            dataset: { slot: "coin-total" },
          },
          icon("coin", "size-[15px] shrink-0 stroke-[1.7] text-accent-deep"),
          coinTotal,
          h("span", { class: "font-extrabold" }, "金币"),
        ),
        createPanelActions(next),
      ],
    }),
  );

  store.watch(
    (s) => s.holePanel,
    (data) => {
      const d = data ?? EMPTY;
      kicker.textContent = `${d.regionName} · 第 ${d.index} 洞 · ${d.name}`;
      title.textContent = d.title;
      strokes.value.textContent = String(d.strokes);
      par.value.textContent = String(d.par);
      total.value.textContent = String(d.total);
      next.textContent = d.isLast ? "查看地区成绩" : "下一洞";

      // 星级：三颗星逐颗点亮，动画重新放一遍
      const lit = d.stars ?? 0;
      record.hidden = !d.newRecord;
      stars.stars.forEach((star, index) => {
        const earned = index < lit;
        star.dataset.lit = earned ? "true" : "false";
        star.setAttribute(
          "class",
          earned
            ? "size-[26px] fill-current stroke-[1.6] text-sun"
            : "size-[26px] fill-transparent stroke-[1.6] text-ink/30",
        );
        replay(star);
      });

      // 金币明细
      const reward = d.coins;
      base.value.textContent = String(reward?.base ?? 0);
      starCoins.value.textContent = String(reward?.starCoins ?? 0);
      bonus.value.textContent = String(reward?.bonus ?? 0);
      streakCoins.value.textContent = String(reward?.streakCoins ?? 0);
      coinTotal.textContent = String(reward?.total ?? 0);
    },
  );
  store.watch(
    (s) => s.screens.hole,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
