import { formatRelative } from "@sunny-golf/core";
import { clear, createBadge, h } from "@sunny-golf/ui";
import type { SummaryRow } from "../types";

/* =========================================================
 * 成绩表格：总结算与地区总结算共用
 *     行高与内边距都写死成与字体无关的值：
 *     行高不写死时，Linux 与 Windows 的中文字体度量不同，远端 CI 上表格会高出十几像素、面板要滚动。
 *     合计行吸在表格区域底部：表格怎么滚，合计都看得见。
 * ========================================================= */

// 行高与内边距都写死成与字体无关的值（见文件头注释）
const cell =
  "border-b border-ink/10 px-1 py-2 tabular-nums " +
  "short-landscape:py-[1px] short-landscape:leading-[1.15]";
const head =
  "border-b-[1.5px] border-ink/18 px-1 py-1.5 text-left text-[11px] font-extrabold tracking-[.08em] text-ink-soft " +
  "short-landscape:py-[1px] short-landscape:leading-[1.15]";
// 合计行吸在表格区域底部：滚到哪里合计都看得见。
// 底色必须不透明（面板是半透明玻璃），否则滚到合计行下面的行会透出来。
const totalCell =
  "sticky bottom-0 z-10 bg-panel-solid shadow-sticky-top " +
  "px-1 py-2 tabular-nums short-landscape:py-[1px] short-landscape:leading-[1.15]";
// 表格区域的高度上限：按视口高度算，桌面小窗口（1280×720）也放不下多行，
// 超出的部分在这里滚动，面板本身不被撑开。矮横屏另有一道更紧的上限。
const tableWrap =
  "max-h-[min(460px,calc(100dvh_-_340px))] overflow-y-auto overscroll-contain " +
  "short-landscape:max-h-[132px]";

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

/** 成绩表格 */
export interface SummaryTable {
  /** 表格区域（可滚动的那一块） */
  el: HTMLElement;
  /** 写入成绩行与合计行 */
  setRows(rows: SummaryRow[], total: { parTotal: number; total: number; diff: number }): void;
}

/** 建一张成绩表格：表头固定，数据行与合计行由 setRows 写入 */
export function createSummaryTable(): SummaryTable {
  const body = h("tbody");
  const el = h(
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
  );
  return {
    el: el,
    setRows: (rows, total) => {
      clear(body);
      rows.forEach((row, index) => {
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
          String(total.parTotal),
          String(total.total),
          formatRelative(total.diff),
          total.diff,
          true,
        ),
      );
    },
  };
}
