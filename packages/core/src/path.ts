import type { Vec2 } from "./types";

/* =========================================================
 * 球道中线：折线的取点
 *   植被、点缀物与地标都长在球道两侧，
 *   这里统一提供「沿中线走一段」与「折线总长」的取点方法。
 *   纯计算，不依赖 three.js。
 * ========================================================= */

/** 折线的总长（米） */
export function pathLength(path: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < path.length - 1; i++) {
    sum += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
  }
  return sum;
}

/** 取点结果：中线上的点与前进方向 */
export interface PathPoint {
  x: number;
  z: number;
  /** 前进方向（单位向量） */
  dx: number;
  dz: number;
}

/** 按弧长比例取中线上的一点；结果写进 out，调用方要立刻读 */
export function pointOnPath(path: readonly Vec2[], t: number, out: PathPoint): void {
  const total = pathLength(path);
  let rest = total * t;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len <= 0) continue;
    if (rest <= len || i === path.length - 2) {
      const k = len > 0 ? Math.min(1, Math.max(0, rest / len)) : 0;
      out.x = a.x + (b.x - a.x) * k;
      out.z = a.z + (b.z - a.z) * k;
      out.dx = (b.x - a.x) / len;
      out.dz = (b.z - a.z) / len;
      return;
    }
    rest -= len;
  }
  out.x = path[0].x;
  out.z = path[0].z;
  out.dx = 0;
  out.dz = -1;
}
