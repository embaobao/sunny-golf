import { createButton, createGlassCard, createScreen, h, icon } from "@sunny-golf/ui";
import type { UIStore } from "../store";
import { holeCountText } from "../text";

const STEPS: ReadonlyArray<readonly [string, string]> = [
  ["瞄准", "在上半屏左右拖动，转动视角对准球洞"],
  ["蓄力", "在下半屏按住并向后拉，拉得越长力度越大"],
  ["击球", "松手挥杆；拉回起点可取消"],
];

/** 开始界面 */
export function createStartScreen(store: UIStore): HTMLElement {
  const start = createButton({
    label: "开始挥杆",
    className: "w-full",
    onClick: () => store.getState().handlers?.onStart(),
  });
  // 累计成绩：星数与金币。底色用不透明的浅色片，天空与深绿色球场下都看得清
  const starsValue = h("b", { class: "tabular-nums", dataset: { stat: "total-stars" } }, "0");
  const coinsValue = h("b", { class: "tabular-nums", dataset: { stat: "total-coins" } }, "0");
  const totals = h(
    "div",
    {
      class: "mb-3.5 flex items-center justify-center gap-2.5 short-landscape:mb-2.5",
      dataset: { slot: "totals" },
    },
    h(
      "span",
      {
        class:
          "flex items-center gap-1.5 rounded-full bg-white/70 px-[11px] py-[5px] " +
          "text-[13px] font-extrabold text-ink",
      },
      icon("star", "size-[15px] shrink-0 stroke-[1.7] text-ink"),
      starsValue,
      h("span", { class: "font-bold text-ink-soft" }, "星"),
    ),
    h(
      "span",
      {
        class:
          "flex items-center gap-1.5 rounded-full bg-white/70 px-[11px] py-[5px] " +
          "text-[13px] font-extrabold text-ink",
      },
      icon("coin", "size-[15px] shrink-0 stroke-[1.7] text-accent-deep"),
      coinsValue,
      h("span", { class: "font-bold text-ink-soft" }, "金币"),
    ),
  );
  const screen = createScreen({ tone: "clear", titleId: "start-title" });
  screen.setPrimaryButton(start);
  screen.el.appendChild(
    h(
      "div",
      {
        class:
          "w-full max-w-[440px] text-center landscape:grid landscape:max-w-[760px] landscape:grid-cols-[auto_minmax(0,1fr)] landscape:items-center landscape:gap-x-7 landscape:text-left",
      },
      h(
        "div",
        { class: "landscape:text-left" },
        h(
          "p",
          {
            class: "mb-1.5 text-[12px] font-extrabold tracking-[.32em] text-white text-shadow-soft",
          },
          "SUNNY GOLF · 3D",
        ),
        h(
          "h1",
          {
            id: "start-title",
            class:
              "text-[clamp(40px,13vw,68px)] leading-[1.1] font-black tracking-[.06em] text-white text-shadow-title landscape:text-[clamp(30px,6.2vw,56px)] landscape:whitespace-nowrap",
          },
          "晴空高尔夫",
        ),
        h(
          "p",
          {
            class:
              "mt-2.5 mb-5 text-[14px] font-extrabold tracking-[.12em] text-white text-shadow-soft short-landscape:mt-1.5 short-landscape:mb-0 landscape:whitespace-nowrap",
          },
          holeCountText() + "巡回 · 触控挥杆 · 真实弹道",
        ),
      ),
      createGlassCard({
        className: "rounded-3xl px-[18px] py-[18px] text-left",
        children: [
          h(
            "ol",
            {
              class:
                "m-0 mb-4 grid list-none gap-[9px] p-0 short-landscape:mb-2.5 short-landscape:gap-[5px]",
            },
            ...STEPS.map(([title, text]) =>
              h(
                "li",
                {
                  class:
                    "grid grid-cols-[44px_1fr] items-center gap-2.5 text-[14px] leading-[1.4] font-bold",
                },
                h(
                  "b",
                  {
                    class:
                      "grid h-8 place-items-center rounded-sm bg-ink text-[13px] font-black tracking-[.06em] text-cream",
                  },
                  title,
                ),
                h("span", null, text),
              ),
            ),
          ),
          totals,
          start,
        ],
      }),
    ),
  );
  store.watch(
    (s) => s.totalStars,
    (stars) => {
      starsValue.textContent = String(stars);
    },
  );
  store.watch(
    (s) => s.coins,
    (coins) => {
      coinsValue.textContent = String(coins);
    },
  );
  store.watch(
    (s) => s.screens.start,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
