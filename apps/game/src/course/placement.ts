import type { CourseModel, Vec2 } from "@sunny-golf/core";

/* =========================================================
 * 摆放位置：按球道中线取点
 *    植被与点缀物都长在球道两侧的长草与出界区，
 *    这里统一提供「沿球道走一段、再往旁边挪多远」的取点方法。
 *    纯计算，不依赖 three.js。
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

/** 取点结果：世界里的一点 */
export interface Spot {
  x: number;
  z: number;
}

/**
 * 在长草与出界区里取一个点：
 * 沿球道随机走一段，再垂直方向挪开 fairwayWidth 一点，
 * 保证不会落在球道与果岭上（沙坑与水还要由调用方再判一次）。
 * 找到就返回 true，结果写进 out。
 */
export function pickRoughSpot(
  course: CourseModel,
  rng: () => number,
  out: Spot,
  scratch: PathPoint,
): boolean {
  const def = course.def;
  const t = rng();
  pointOnPath(def.path, t, scratch);
  const side = rng() < 0.5 ? -1 : 1;
  // 球道外一点：贴着长草内侧，远处就是出界区
  const near = def.fairwayWidth + 1.5;
  const far = def.roughWidth + 12;
  const off = (near + (far - near) * rng()) * side;
  // 垂直方向 = 中线方向转 90 度
  out.x = scratch.x - scratch.dz * off;
  out.z = scratch.z + scratch.dx * off;
  return true;
}
