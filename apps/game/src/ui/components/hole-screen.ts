import {
  createButton,
  createPanel,
  createPanelActions,
  createPanelKicker,
  createPanelTitle,
  createScreen,
  h,
} from "@sunny-golf/ui";
import type { UIStore } from "../store";
import type { HolePanelData } from "../types";

const EMPTY: HolePanelData = {
  index: 1,
  name: "",
  par: 3,
  strokes: 0,
  title: "",
  total: 0,
  isLast: false,
};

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

/** 单洞成绩面板 */
export function createHoleScreen(store: UIStore): HTMLElement {
  const kicker = createPanelKicker("");
  const title = createPanelTitle("hole-title", "");
  const strokes = createScoreCell("本洞杆数", "strokes");
  const par = createScoreCell("标准杆", "par");
  const total = createScoreCell("累计", "total");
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
        title,
        h("div", { class: "grid grid-cols-3 gap-2" }, strokes.el, par.el, total.el),
        createPanelActions(next),
      ],
    }),
  );

  store.watch(
    (s) => s.holePanel,
    (data) => {
      const d = data ?? EMPTY;
      kicker.textContent = `第 ${d.index} 洞 · ${d.name} · 标准杆 ${d.par}`;
      title.textContent = d.title;
      strokes.value.textContent = String(d.strokes);
      par.value.textContent = String(d.par);
      total.value.textContent = String(d.total);
      next.textContent = d.isLast ? "查看总成绩" : "下一洞";
    },
  );
  store.watch(
    (s) => s.screens.hole,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
