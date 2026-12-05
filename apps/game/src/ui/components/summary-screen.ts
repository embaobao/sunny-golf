import { formatRelative } from "@sunny-golf/core";
import {
  clear,
  createBadge,
  createButton,
  createPanel,
  createPanelActions,
  createPanelKicker,
  createPanelText,
  createPanelTitle,
  createScreen,
  h,
} from "@sunny-golf/ui";
import type { UIStore } from "../store";
import { holeCountText } from "../text";
import type { SummaryData } from "../types";

const EMPTY: SummaryData = { rows: [], total: 0, parTotal: 0, diff: 0, bestText: "" };

// 横屏矮屏（short-landscape）下行高与内边距都写死成与字体无关的值：
// 行高不写死时，Linux 与 Windows 的中文字体度量不同，远端 CI 上表格会高出十几像素、面板要滚动。
// 九洞的表格有十行，再加一道高度上限：表格超高时在表格这一块里滚动，面板本身不被撑开。
// 合计行吸在表格区域底部：表格怎么滚，合计都看得见。
const cell =
  "border-b border-ink/10 px-1 py-2 tabular-nums " +
  "short-landscape:py-[1px] short-landscape:leading-[1.15]";
const head =
  "border-b-[1.5px] border-ink/18 px-1 py-1.5 text-left text-[11px] font-extrabold tracking-[.08em] text-ink-soft " +
  "short-landscape:py-[1px] short-landscape:leading-[1.15]";
// 吸底只在矮横屏生效：其他视口表格本来就放得下，而面板自身也能滚动，
// 合计行一旦吸底，竖屏小手机上会浮到「个人最佳」和按钮上面。
// 底色必须不透明（面板是半透明玻璃），否则滚到合计行下面的行会透出来。
const totalCell =
  "px-1 py-2 tabular-nums short-landscape:py-[1px] short-landscape:leading-[1.15] " +
  "short-landscape:sticky short-landscape:bottom-0 short-landscape:z-10 " +
  "short-landscape:bg-panel-solid short-landscape:shadow-sticky-top";
// 表格区域的高度上限：矮横屏下十行放不下时，超出的部分在这里滚动
const tableWrap =
  "short-landscape:max-h-[132px] short-landscape:overflow-y-auto " +
  "short-landscape:overscroll-contain";

function toneOf(diff: number): "under" | "over" | "neutral" {
  return diff < 0 ? "under" : diff > 0 ? "over" : "neutral";
}

function createRow(
  label: string,
  par: string,
  strokes: string,
  tag: string,
  diff: number,
  total: boolean,
): HTMLTableRowElement {
  const td = total ? totalCell : cell;
  return h(
    "tr",
    { class: total ? "text-[16px] font-black short-landscape:text-[13px]" : "" },
    h("td", { class: td }, label),
    h("td", { class: td }, par),
    h("td", { class: td }, strokes),
    h("td", { class: `${td} text-right` }, createBadge(toneOf(diff), tag)),
  );
}

/** 总结算面板 */
export function createSummaryScreen(store: UIStore): HTMLElement {
  const title = createPanelTitle("summary-title", "");
  const relation = createPanelText("");
  // 矮横屏下收紧正文：行高与下边距都减小，给表格留出余量
  relation.classList.add(
    "short-landscape:mb-2",
    "short-landscape:text-[13.5px]",
    "short-landscape:leading-[1.4]",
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
  const body = h("tbody");
  const best = h("p", {
    class: "mt-2.5 text-[12.5px] font-extrabold text-ink-soft short-landscape:mt-1",
  });
  const restart = createButton({
    label: "重新开始",
    onClick: () => store.getState().handlers?.onRestart(),
  });
  const screen = createScreen({ titleId: "summary-title" });
  screen.setPrimaryButton(restart);
  screen.el.appendChild(
    createPanel({
      children: [
        createPanelKicker(holeCountText() + "巡回赛 · 完赛"),
        title,
        relation,
        round,
        h(
          "div",
          { class: tableWrap },
          h(
            "table",
            {
              class: "w-full border-collapse text-[14.5px] font-bold short-landscape:text-[12px]",
            },
            h(
              "thead",
              null,
              h(
                "tr",
                null,
                h("th", { class: head }, "球洞"),
                h("th", { class: head }, "标准杆"),
                h("th", { class: head }, "杆数"),
                h("th", { class: `${head} text-right` }, "成绩"),
              ),
            ),
            body,
          ),
        ),
        best,
        createPanelActions(restart),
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
      clear(body);
      d.rows.forEach((row, index) => {
        body.appendChild(
          createRow(
            `第 ${index + 1} 洞 ${row.name}`,
            String(row.par),
            String(row.strokes),
            row.tag,
            row.diff,
            false,
          ),
        );
      });
      body.appendChild(
        createRow(
          "合计",
          String(d.parTotal),
          String(d.total),
          formatRelative(d.diff),
          d.diff,
          true,
        ),
      );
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
