import { createButton, createScreen, h, icon } from "@sunny-golf/ui";
import type { UIStore } from "../store";
import type { RegionCardData } from "../types";

/* =========================================================
 * 地区选择屏
 *     六个地区各一张卡：色块、地区名、洞数、累计星数与最好成绩。
 *     卡片节点只建一次：数据变了只改文字，不重建整屏。
 *     卡片区在窄屏上自己滚动，头尾（标题、旧版最佳、回到开始界面）始终看得见。
 * ========================================================= */

/** 一张地区卡片上的各个部件 */
interface Card {
  el: HTMLButtonElement;
  swatch: HTMLElement;
  name: HTMLElement;
  holes: HTMLElement;
  stars: HTMLElement;
  best: HTMLElement;
}

function createCard(store: UIStore): Card {
  const swatch = h("span", {
    class: "h-9 w-9 shrink-0 rounded-full border border-white/70 shadow-ink",
    dataset: { slot: "region-swatch" },
  });
  const name = h("b", {
    class: "text-[15px] leading-[1.3] font-black text-ink",
    dataset: { slot: "region-name" },
  });
  const holes = h("span", {
    class: "text-[12px] leading-[1.3] font-bold text-ink-soft",
    dataset: { slot: "region-holes" },
  });
  const stars = h(
    "span",
    {
      class: "flex items-center gap-1 text-[12px] leading-[1.3] font-extrabold text-ink-soft",
      dataset: { slot: "region-stars" },
    },
    icon("star", "size-[13px] shrink-0 stroke-[1.7] text-accent-deep"),
    h("b", { class: "tabular-nums" }, "0/9"),
  );
  const best = h("span", {
    class: "text-[12px] leading-[1.3] font-extrabold text-accent-deep",
    dataset: { slot: "region-best" },
  });
  const el = h(
    "button",
    {
      type: "button",
      class:
        "flex w-full items-center gap-3 rounded-xl border border-glass-line bg-white/60 " +
        "px-3 py-2.5 text-left shadow-[0_2px_10px_rgba(16,56,43,0.14)] " +
        "transition-transform duration-100 outline-none active:scale-[.99] " +
        "focus-visible:ring-3 focus-visible:ring-white/80 tiny-landscape:py-1.5",
      dataset: { slot: "region-card" },
      on: {
        click: () => {
          const id = el.dataset.region;
          if (id) store.getState().handlers?.onRegionPick(id);
        },
      },
    },
    swatch,
    h(
      "div",
      { class: "min-w-0 flex-1" },
      name,
      h(
        "div",
        { class: "mt-[3px] flex flex-wrap items-center gap-x-3 gap-y-[2px]" },
        holes,
        stars,
        best,
      ),
    ),
  );
  return { el: el, swatch: swatch, name: name, holes: holes, stars: stars, best: best };
}

/** 地区选择屏 */
export function createRegionSelectScreen(store: UIStore): HTMLElement {
  const cards = new Map<string, Card>();
  const list = h("div", {
    // 矮横屏（手机横持）改成两列：六个地区一屏看全，不用滚
    class:
      "flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain touch-pan-y " +
      "short-landscape:grid short-landscape:grid-cols-2 tiny-landscape:gap-2",
    dataset: { slot: "region-cards" },
  });
  // 旧版的全局最好成绩：只读，不再写入
  const legacy = h(
    "p",
    {
      class:
        "mt-2.5 text-center text-[12px] leading-[1.4] font-bold text-white/85 text-shadow-soft",
      dataset: { slot: "legacy-best" },
    },
    "旧版巡回最佳 —",
  );
  const back = createButton({
    label: "回到开始界面",
    variant: "ghost",
    className: "w-full",
    onClick: () => store.getState().handlers?.onStartMenu(),
  });
  const screen = createScreen({ tone: "dim", titleId: "region-select-title" });
  screen.setPrimaryButton(back);
  // 卡片区要占满整屏高度（标题在上、卡片可滚动、页脚在下）：
  // 行高定成 100%、竖向对齐改成拉伸，卡片区才能在矮屏上收缩并自己滚动
  screen.el.style.alignItems = "stretch";
  screen.el.style.gridTemplateRows = "100%";
  screen.el.appendChild(
    h(
      "div",
      { class: "flex h-full w-full max-w-[520px] flex-col short-landscape:max-w-[760px]" },
      h(
        "p",
        {
          class:
            "mb-1 text-[12px] font-extrabold tracking-[.32em] text-white text-shadow-soft " +
            "short-landscape:hidden",
        },
        "REGION TOUR",
      ),
      h(
        "h2",
        {
          id: "region-select-title",
          class:
            "text-[clamp(26px,7vw,34px)] leading-[1.15] font-black tracking-[.03em] text-white text-shadow-title " +
            "short-landscape:text-[22px]",
        },
        "选择地区",
      ),
      h(
        "p",
        {
          class:
            "mt-1.5 mb-3 text-[13px] leading-[1.4] font-bold text-white/90 text-shadow-soft " +
            "short-landscape:mt-0.5 short-landscape:mb-1.5 short-landscape:text-[12px] " +
            // 极矮的横屏（高度不超过 340px）：省掉这一行，三行卡片才放得下
            "tiny-landscape:hidden",
        },
        "每个地区三洞 · 打完给出地区成绩",
      ),
      list,
      legacy,
      h("div", { class: "mt-2.5" }, back),
    ),
  );

  store.watch(
    (s) => s.regions,
    (regions) => {
      const wanted = new Set<string>();
      regions.forEach((region: RegionCardData, index: number) => {
        wanted.add(region.id);
        let card = cards.get(region.id);
        if (!card) {
          card = createCard(store);
          cards.set(region.id, card);
        }
        const maxStars = region.holeCount * 3;
        card.el.dataset.region = region.id;
        card.el.dataset.holes = String(region.holeCount);
        card.el.dataset.stars = String(region.stars);
        card.el.dataset.best = region.best === null ? "" : String(region.best);
        card.el.setAttribute(
          "aria-label",
          region.name +
            "，" +
            region.holeCount +
            " 洞，★ " +
            region.stars +
            "/" +
            maxStars +
            "，" +
            (region.best === null ? "暂无成绩" : "最佳 " + region.best + " 杆"),
        );
        card.swatch.style.background = region.color;
        card.name.textContent = region.name;
        card.holes.textContent = region.holeCount + " 洞";
        const starText = card.stars.querySelector("b");
        if (starText) starText.textContent = region.stars + "/" + maxStars;
        card.best.textContent = region.best === null ? "暂无成绩" : "最佳 " + region.best + " 杆";
        // 顺序按巡回来：已有节点就挪位置，不重建
        const current = list.children[index];
        if (current !== card.el) list.insertBefore(card.el, current ?? null);
      });
      // 数据里没有的地区：卡片收起来
      for (const [id, card] of cards) {
        if (wanted.has(id)) continue;
        card.el.remove();
        cards.delete(id);
      }
    },
  );
  store.watch(
    (s) => s.legacyBest,
    (best) => {
      legacy.textContent = best === null ? "旧版巡回最佳 —" : "旧版巡回最佳 " + best + " 杆";
    },
  );
  store.watch(
    (s) => s.screens.regionSelect,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
