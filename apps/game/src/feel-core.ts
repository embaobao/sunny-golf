/* =========================================================
 * feel-core —— 手感与反馈的纯函数层
 *     不依赖 DOM 与 Three，供单元测试与运行时共用。
 *     这里只放"算出来的数值"：时长、角度、比例；副作用留在各自模块里。
 * ========================================================= */

/** 振动类别 */
export type HapticKind = "tick" | "hit" | "putt" | "land" | "tree" | "water" | "ob" | "holed";

/**
 * 振动时长（毫秒）。
 *   · 刻度 6；击球 10–26（随力度线性）；推杆 9；落地 6–14（力度太轻不振动）；
 *   · 撞树 14；落水 110；出界 150；
 *   · 进洞不进这里：它用 haptics.ts 里的静态节奏 [28, 60, 28, 60, 70]。
 * 返回 0 表示这一下不振动。
 */
export function hapticDuration(kind: HapticKind, strength: number): number {
  // 力度夹到 0..1；NaN 也当 0 处理
  const s = strength > 0 ? Math.min(strength, 1) : 0;
  switch (kind) {
    case "tick":
      return 6;
    case "hit":
      return 10 + 16 * s;
    case "putt":
      return 9;
    case "land":
      return s < 0.25 ? 0 : 6 + 8 * s;
    case "tree":
      return 14;
    case "water":
      return 110;
    case "ob":
      return 150;
    case "holed":
      return 0;
  }
}

/** 设备是否支持振动：navigator.vibrate 存在即可（iOS Safari 没有，会自动降级） */
export function vibrateSupported(nav: { vibrate?: unknown } | undefined): boolean {
  return !!nav && typeof nav.vibrate === "function";
}
