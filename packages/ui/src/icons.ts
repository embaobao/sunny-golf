import { svg } from "./dom";

/** 图标路径（24×24 视框，线性风格）。全部内联，不引入图标库。 */
const PATHS = {
  eye: [
    "M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z",
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  ],
  volumeOn: [
    "M4 9.5v5h3.5L12 18V6L7.5 9.5H4z",
    "M15.5 9a4 4 0 0 1 0 6",
    "M18 6.5a7.5 7.5 0 0 1 0 11",
  ],
  volumeOff: ["M4 9.5v5h3.5L12 18V6L7.5 9.5H4z", "M16 9.5l5 5M21 9.5l-5 5"],
  pause: ["M8.5 5.5v13M15.5 5.5v13"],
  play: ["M8 5.5v13l10-6.5z"],
  arrowDown: ["M12 5v14M6 13l6 6 6-6"],
  close: ["M6 6l12 12M18 6L6 18"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  star: ["M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"],
  coin: [
    "M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 0 0 0-17.6z",
    "M12 7.4v9.2",
    "M14.6 9.6c0-1.3-1.2-2.2-2.6-2.2s-2.6.9-2.6 2.2c0 2.7 5.2 1.4 5.2 4.1 0 1.3-1.2 2.2-2.6 2.2s-2.6-.9-2.6-2.2",
  ],
} as const;

export type IconName = keyof typeof PATHS;

/** 生成内联 SVG 图标。默认尺寸与描边和 1.0 的图标按钮一致。 */
export function icon(name: IconName, className = "size-5 stroke-[2.2]"): SVGSVGElement {
  const el = svg("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    class: className,
    "aria-hidden": "true",
  });
  for (const d of PATHS[name]) el.appendChild(svg("path", { d }));
  return el;
}
