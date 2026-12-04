import { svg } from "@sunny-golf/ui";
import type { Hot } from "../hot";

/* =========================================================
 * 蓄力指示器：橡皮筋 + 刻度环 + 功率弧
 *     刻度环以锚点为圆心，24 根短刻度（每 15°），四档加长加亮；
 *     外圈是功率弧：dasharray 固定，dashoffset 随力度变化。
 *     拖动时只多写两个属性：刻度组的 transform 与弧的 stroke-dashoffset。
 * ========================================================= */

/** 刻度数量：每 15° 一根 */
const TICK_COUNT = 24;
/** 刻度环半径 */
const TICK_R = 46;
/** 短刻度长度 */
const TICK_LEN = 9;
/** 四档刻度长度 */
const MAJOR_LEN = 16;
/** 功率弧半径 */
const ARC_R = 60;
/** 功率弧的周长：dasharray 固定不变 */
const ARC_LEN = 2 * Math.PI * ARC_R;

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

  /* ---------- 刻度组：以锚点为圆心 ---------- */
  const ticks = svg("g", { dataset: { slot: "aim-ticks" } });
  for (let i = 0; i < TICK_COUNT; i++) {
    const a = (i / TICK_COUNT) * Math.PI * 2;
    const major = i % 6 === 0; // 每 90° 一根加长加亮的档位刻度
    const r1 = TICK_R - (major ? MAJOR_LEN : TICK_LEN);
    const r2 = TICK_R;
    ticks.appendChild(
      svg("line", {
        class: major ? "stroke-white" : "stroke-ink/28",
        stroke: "currentColor",
        "stroke-width": major ? 3 : 1.6,
        "stroke-linecap": "round",
        x1: Math.sin(a) * r1,
        y1: -Math.cos(a) * r1,
        x2: Math.sin(a) * r2,
        y2: -Math.cos(a) * r2,
      }),
    );
  }
  /* 功率弧：dasharray 固定，dashoffset 随力度变化 */
  const arc = svg("circle", {
    fill: "none",
    stroke: "var(--color-sun)",
    "stroke-width": 4,
    "stroke-linecap": "round",
    "stroke-dasharray": ARC_LEN,
    "stroke-dashoffset": ARC_LEN,
    cx: 0,
    cy: 0,
    r: ARC_R,
    transform: "rotate(-90)",
  });
  ticks.appendChild(arc);

  /* 瞄准镜的建议力度标记：落在功率弧的终点角度上，三角形朝外 */
  const scopeMark = svg("path", {
    class:
      "fill-sky stroke-white opacity-0 transition-opacity duration-150 data-[on=true]:opacity-100",
    "stroke-width": 1.5,
    d: "M0 0 L-5.5 -10 L5.5 -10 Z",
    dataset: { slot: "scope-mark", on: "false" },
  });
  ticks.appendChild(scopeMark);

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
    ticks,
  );

  /** 力度分档：0 冷 / 1 热 / 2 极热；只在跨档时改弧的颜色 */
  let colorTier = -1;

  /* 瞄准镜的建议力度：标记跟着功率弧的终点转 */
  hot.bind("scope", (data) => {
    if (!data || !data.on) {
      scopeMark.dataset.on = "false";
      return;
    }
    scopeMark.dataset.on = "true";
    // 功率弧从正上方顺时针展开，终点角度 = -90° + 力度 × 360°
    const a = ((-90 + data.power * 360) * Math.PI) / 180;
    const x = Math.cos(a) * ARC_R;
    const y = Math.sin(a) * ARC_R;
    const deg = (a * 180) / Math.PI + 90;
    scopeMark.setAttribute("transform", "translate(" + x + " " + y + ") rotate(" + deg + ")");
  });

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
    // 刻度组跟随锚点
    ticks.setAttribute("transform", "translate(" + sx + " " + sy + ")");
    // 功率弧：露出的长度与力度成正比
    arc.setAttribute("stroke-dashoffset", String(ARC_LEN * (1 - data.power)));
    // 弧的颜色沿用热度色，只在跨档时改
    const tier = data.power > 0.75 ? 2 : data.power > 0.4 ? 1 : 0;
    if (tier !== colorTier) {
      colorTier = tier;
      arc.style.stroke =
        tier === 2 ? "var(--color-flag)" : tier === 1 ? "var(--color-heat-3)" : "var(--color-sun)";
    }
  });
  return el;
}
