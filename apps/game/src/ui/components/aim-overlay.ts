import { svg } from "@sunny-golf/ui";
import type { Hot } from "../hot";

/** 蓄力橡皮筋：拖动时每次移动都更新，直接改属性 */
export function createAimOverlay(hot: Hot): SVGSVGElement {
  const shadow = svg("line", {
    class: "stroke-ink/28",
    stroke: "currentColor",
    "stroke-width": 7,
    "stroke-linecap": "round",
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
  });
  const band = svg("line", {
    class: "stroke-white",
    stroke: "currentColor",
    "stroke-width": 3.5,
    "stroke-linecap": "round",
    "stroke-dasharray": "2 9",
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
  });
  const anchor = svg("circle", {
    class: "fill-white/22 stroke-white",
    stroke: "currentColor",
    "stroke-width": 2.5,
    r: 13,
    cx: 0,
    cy: 0,
  });
  const knob = svg("circle", {
    class: "fill-white/40 stroke-white",
    stroke: "currentColor",
    "stroke-width": 3,
    r: 24,
    cx: 0,
    cy: 0,
  });
  const core = svg("circle", {
    class: "fill-sun transition-[fill] duration-100",
    r: 9,
    cx: 0,
    cy: 0,
  });
  const el = svg(
    "svg",
    {
      class:
        "pointer-events-none fixed inset-0 z-[11] h-full w-full opacity-0 transition-opacity duration-150 data-[on=true]:opacity-100",
      "aria-hidden": "true",
      dataset: { slot: "aim-overlay", on: "false" },
    },
    shadow,
    band,
    anchor,
    knob,
    core,
  );

  hot.bind("aim", (data) => {
    if (!data) {
      el.dataset.on = "false";
      return;
    }
    el.dataset.on = "true";
    const sx = String(data.sx);
    const sy = String(data.sy);
    const cx = String(data.cx);
    const cy = String(data.cy);
    shadow.setAttribute("x1", sx);
    shadow.setAttribute("y1", sy);
    shadow.setAttribute("x2", cx);
    shadow.setAttribute("y2", cy);
    band.setAttribute("x1", sx);
    band.setAttribute("y1", sy);
    band.setAttribute("x2", cx);
    band.setAttribute("y2", cy);
    anchor.setAttribute("cx", sx);
    anchor.setAttribute("cy", sy);
    knob.setAttribute("cx", cx);
    knob.setAttribute("cy", cy);
    core.setAttribute("cx", cx);
    core.setAttribute("cy", cy);
    // 力度越大，中心颜色越"热"
    core.style.fill =
      data.power > 0.75
        ? "var(--color-flag)"
        : data.power > 0.4
          ? "var(--color-heat-3)"
          : "var(--color-sun)";
  });
  return el;
}
