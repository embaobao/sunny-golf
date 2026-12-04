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
import type { SummaryData } from "../types";

const EMPTY: SummaryData = { rows: [], total: 0, parTotal: 0, diff: 0, bestText: "" };

const cell = "border-b border-ink/10 px-1 py-2 tabular-nums short-landscape:py-[5px]";
const head =
  "border-b-[1.5px] border-ink/18 px-1 py-1.5 text-left text-[11px] font-extrabold tracking-[.08em] text-ink-soft";
const totalCell = "px-1 py-2 tabular-nums";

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
    { class: total ? "text-[16px] font-black" : "" },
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
  const body = h("tbody");
  const best = h("p", {
    class: "mt-2.5 text-[12.5px] font-extrabold text-ink-soft short-landscape:mt-1.5",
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
        createPanelKicker("三洞巡回赛 · 完赛"),
        title,
        relation,
        h(
          "table",
          { class: "w-full border-collapse text-[14.5px] font-bold short-landscape:text-[13.5px]" },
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
    },
  );
  store.watch(
    (s) => s.screens.summary,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
