import {
  createButton,
  createPanel,
  createPanelKicker,
  createPanelText,
  createPanelTitle,
  createScreen,
  h,
} from "@sunny-golf/ui";
import type { UIStore } from "../store";
import { cnNumber } from "../text";
import type { RegionSummaryData } from "../types";
import { createSummaryTable } from "./summary-table";

const EMPTY: RegionSummaryData = {
  regionName: "",
  holeCount: 3,
  rows: [],
  total: 0,
  parTotal: 0,
  diff: 0,
  bestText: "",
  stars: 0,
  coins: 0,
  streak: 0,
  nextLabel: "下一地区",
};

/* =========================================================
 * 地区总结算：一个地区三洞打完的成绩
 *     抬头按地区生成：「「沙漠峡谷」三洞巡回 · 完赛」。
 * ========================================================= */
export function createRegionSummaryScreen(store: UIStore): HTMLElement {
  const kicker = createPanelKicker("");
  const title = createPanelTitle("region-summary-title", "");
  const relation = createPanelText("");
  // 矮横屏下收紧正文：行高与下边距都减小，给表格留出余量
  relation.classList.add(
    "short-landscape:mb-2",
    "short-landscape:text-[13.5px]",
    "short-landscape:leading-[1.4]",
  );
  const roundStars = h(
    "b",
    { class: "text-ink tabular-nums", dataset: { stat: "round-stars" } },
    "0",
  );
  const roundCoins = h(
    "b",
    { class: "text-ink tabular-nums", dataset: { stat: "round-coins" } },
    "0",
  );
  const roundStreak = h(
    "b",
    { class: "text-ink tabular-nums", dataset: { stat: "round-streak" } },
    "0",
  );
  const round = h(
    "div",
    {
      class:
        "-mt-[6px] mb-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 " +
        "text-[12.5px] font-extrabold text-ink-soft short-landscape:mb-1",
      dataset: { slot: "round-totals" },
    },
    h("span", null, "本区 ", roundStars, " 星"),
    h("span", null, "金币 ", roundCoins),
    h("span", null, "连击 ", roundStreak),
  );
  const table = createSummaryTable();
  const best = h("p", {
    class: "mt-2.5 text-[12.5px] font-extrabold text-ink-soft short-landscape:mt-1",
  });
  const next = createButton({
    label: "下一地区",
    // 两个按钮并排：大号的「回到地区选择」放不下会折行，改用小一号
    size: "md",
    className: "flex-1 whitespace-nowrap",
    onClick: () => store.getState().handlers?.onRegionNext(),
  });
  const back = createButton({
    label: "回到地区选择",
    variant: "ghost",
    size: "md",
    className: "flex-1 whitespace-nowrap",
    onClick: () => store.getState().handlers?.onRegionSelect(),
  });
  const screen = createScreen({ titleId: "region-summary-title" });
  screen.setPrimaryButton(next);
  screen.el.appendChild(
    createPanel({
      children: [
        kicker,
        title,
        relation,
        round,
        table.el,
        best,
        // 两个按钮并排：竖排会把面板撑高，矮屏上就要滚动才看得全
        h("div", { class: "mt-4 flex gap-2.5 short-landscape:mt-2" }, next, back),
      ],
    }),
  );

  store.watch(
    (s) => s.regionSummary,
    (data) => {
      const d = data ?? EMPTY;
      kicker.textContent = `「${d.regionName}」${cnNumber(d.holeCount)}洞巡回 · 完赛`;
      title.textContent = `总杆数 ${d.total}`;
      relation.textContent =
        d.diff === 0
          ? "平标准杆，稳扎稳打！"
          : d.diff < 0
            ? `低于标准杆 ${-d.diff} 杆，漂亮！`
            : `高于标准杆 ${d.diff} 杆，再接再厉！`;
      table.setRows(d.rows, { parTotal: d.parTotal, total: d.total, diff: d.diff });
      best.textContent = d.bestText;
      roundStars.textContent = String(d.stars ?? 0);
      roundCoins.textContent = String(d.coins ?? 0);
      roundStreak.textContent = String(d.streak ?? 0);
      next.textContent = d.nextLabel;
    },
  );
  store.watch(
    (s) => s.screens.regionSummary,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
