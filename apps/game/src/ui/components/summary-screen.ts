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
import { holeCountText } from "../text";
import type { SummaryData } from "../types";
import { createSummaryTable } from "./summary-table";

const EMPTY: SummaryData = { rows: [], total: 0, parTotal: 0, diff: 0, bestText: "" };

/** 总结算面板：一轮巡回打完的总成绩 */
export function createSummaryScreen(store: UIStore): HTMLElement {
  const title = createPanelTitle("summary-title", "");
  // 极矮横屏：标题下边距收紧，否则面板要滚动才看得全
  title.classList.add("tiny-landscape:mb-1");
  const relation = createPanelText("");
  // 矮横屏下收紧正文：行高与下边距都减小，给表格留出余量
  relation.classList.add(
    "short-landscape:mb-2",
    "short-landscape:text-[13.5px]",
    "short-landscape:leading-[1.4]",
    "tiny-landscape:mb-1",
  );
  // 本轮的收获：星级合计、获得金币与当前连击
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
  // 用 div 而不是 p：面板里 p 的顺序（说明、个人最佳）已有测试在读
  const round = h(
    "div",
    {
      class:
        "-mt-[6px] mb-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 " +
        "text-[12.5px] font-extrabold text-ink-soft short-landscape:mb-1",
      dataset: { slot: "round-totals" },
    },
    h("span", null, "本轮 ", roundStars, " 星"),
    h("span", null, "金币 ", roundCoins),
    h("span", null, "连击 ", roundStreak),
  );
  const table = createSummaryTable();
  const best = h("p", {
    class: "mt-2.5 text-[12.5px] font-extrabold text-ink-soft short-landscape:mt-1",
  });
  const again = createButton({
    label: "再打一轮",
    // 两个按钮并排：大号的「回到地区选择」放不下会折行，改用小一号
    size: "md",
    className: "flex-1 whitespace-nowrap",
    onClick: () => store.getState().handlers?.onRestartTour(),
  });
  const back = createButton({
    label: "回到地区选择",
    variant: "ghost",
    size: "md",
    className: "flex-1 whitespace-nowrap",
    onClick: () => store.getState().handlers?.onRegionSelect(),
  });
  const screen = createScreen({ titleId: "summary-title" });
  screen.setPrimaryButton(again);
  screen.el.appendChild(
    createPanel({
      // 极矮横屏（高度 ≤ 340px）：收紧面板内边距，否则放不下
      className: "tiny-landscape:py-2",
      children: [
        createPanelKicker(holeCountText() + "巡回赛 · 完赛"),
        title,
        relation,
        round,
        table.el,
        best,
        // 两个按钮并排：竖排会把面板撑高，矮屏上就要滚动才看得全
        h(
          "div",
          { class: "mt-4 flex gap-2.5 short-landscape:mt-2 tiny-landscape:mt-1.5" },
          again,
          back,
        ),
      ],
    }),
  );

  store.watch(
    (s) => s.summary,
    (data) => {
      const d = data ?? EMPTY;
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
    },
  );
  store.watch(
    (s) => s.screens.summary,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
