import { type CourseModel, type PathPoint, pointOnPath } from "@sunny-golf/core";

/* =========================================================
 * 摆放位置：按球道中线取点
 *    植被与点缀物都长在球道两侧的长草与出界区，
 *    这里统一提供「沿球道走一段、再往旁边挪多远」的取点方法。
 *    纯计算，不依赖 three.js。
 * ========================================================= */

export type { PathPoint } from "@sunny-golf/core";
export { pathLength, pointOnPath } from "@sunny-golf/core";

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
