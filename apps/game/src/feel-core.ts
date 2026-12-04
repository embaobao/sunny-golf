/* =========================================================
 * feel-core —— 手感与反馈的纯函数层
 *     不依赖 DOM 与 Three，供单元测试与运行时共用。
 *     这里只放"算出来的数值"：时长、角度、比例；副作用留在各自模块里。
 * ========================================================= */

import { DEG } from "@sunny-golf/core";
import { Config } from "./config";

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

/* =========================================================
 * 拉弓与击球瞬间的纯函数
 *     只算数值：角度、时长、倍率。副作用（写矩阵、播音效）在各自模块里。
 * ========================================================= */

const FEEL = Config.FEEL;

/** 把力度夹到 0..1（NaN 也当 0） */
function power01(power: number): number {
  return power > 0 ? (power > 1 ? 1 : power) : 0;
}

/**
 * 后拉角（弧度）：球往后上方拉起的角度。
 *   · 高抛杆：lerp(20°, 125°, power^0.8)
 *   · 推杆：lerp(6°, 28°, power)
 */
export function backswingAngle(power: number, putter: boolean): number {
  const p = power01(power);
  if (putter) {
    return (
      (FEEL.backswingPutterDeg + (FEEL.backswingPutterMaxDeg - FEEL.backswingPutterDeg) * p) * DEG
    );
  }
  const k = p ** FEEL.backswingExponent;
  return (FEEL.backswingLoftDeg + (FEEL.backswingLoftMaxDeg - FEEL.backswingLoftDeg) * k) * DEG;
}

/** 随挥角（弧度）：后拉角的 0.6 倍（推杆 0.35 倍），方向相反 */
export function followThroughAngle(power: number, putter: boolean): number {
  const ratio = putter ? FEEL.followThroughPutterRatio : FEEL.followThroughRatio;
  return backswingAngle(power, putter) * ratio;
}

/** 下挥时长（秒）：lerp(0.020, 0.036, power)；推杆固定 0.020 */
export function swingDownDuration(power: number, putter: boolean): number {
  if (putter) return FEEL.swingDownPutter;
  const p = power01(power);
  return FEEL.swingDownMin + (FEEL.swingDownMax - FEEL.swingDownMin) * p;
}

/** 命中停顿（秒）：lerp(0.030, 0.065, power)；推杆固定 0.030 */
export function hitStopDuration(power: number, putter: boolean): number {
  if (putter) return FEEL.hitStopPutter;
  const p = power01(power);
  return FEEL.hitStopMin + (FEEL.hitStopMax - FEEL.hitStopMin) * p;
}

/** 下挥缓动：k ∈ [0,1] → 0..1，越到后面越快（加速） */
export function easeInSwing(k: number): number {
  const t = k < 0 ? 0 : k > 1 ? 1 : k;
  return t * t;
}

/** 随挥缓动：k ∈ [0,1] → 0..1，越到后面越慢（减速） */
export function easeOutSwing(k: number): number {
  const t = k < 0 ? 0 : k > 1 ? 1 : k;
  return 1 - (1 - t) * (1 - t);
}

/** 镜头后拉的距离倍率：1..1+0.20 */
export function pullBack(power: number): number {
  return 1 + FEEL.pullBackDistance * power01(power);
}

/** 镜头后拉的高度倍率：1..1+0.10 */
export function pullHeight(power: number): number {
  return 1 + FEEL.pullHeight * power01(power);
}

/** 视场角（度）：基础视场角 + 8°·力度 */
export function pullFov(baseFov: number, power: number): number {
  return baseFov + FEEL.fovGain * power01(power);
}

/** 击球震动的创伤值：0.3 + 0.45·力度 */
export function traumaForHit(power: number): number {
  return FEEL.traumaHitBase + FEEL.traumaHitGain * power01(power);
}

/**
 * 慢动作目标时间倍率。
 *   · 果岭上、距洞 < 1.5 m、速度 0.05–5 m/s 且还有预算时才慢动作；
 *   · budget 是这一杆剩余的慢动作预算（秒），用完就回到 1。
 */
export function slowmoTarget(
  dist: number,
  speed: number,
  onGreen: boolean,
  budget: number,
): number {
  if (!onGreen) return 1;
  if (budget <= 0) return 1;
  if (dist >= FEEL.slowmoDist) return 1;
  if (speed < FEEL.slowmoSpeedMin || speed > FEEL.slowmoSpeedMax) return 1;
  return FEEL.slowmoScale;
}
