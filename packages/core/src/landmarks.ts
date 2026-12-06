import type { FeatureDef, LandmarkType } from "./level-schema";
import { type PathPoint, pointOnPath } from "./path";
import type { CourseModel } from "./types";
import { createRng } from "./utils";

/* =========================================================
 * 地标：只做外观、不参与物理
 *   · 类型按地区（球场包 id）取：六个地区六种地标。
 *     前三个地区共用 meadow 主题，按主题取会得到三个一样的地标，
 *     按地区取才是六个地区六种。
 *   · 位置由球洞几何确定性推导：createRng(def.seed ^ 常量)，
 *     同一个洞每次生成都落在同一个位置，不用 Math.random。
 *   · 严格在界外：core 的 surfaceAt 判出 "ob" 才放。
 *     有体积又没有碰撞的东西不进可打区域（与灌木、枯树同一条红线）。
 *   · 关卡数据可以在 features 里覆盖类型与位置；
 *     给出 x / z 时必须通过同一套界外校验（见 packages/levels 的关卡校验）。
 * ========================================================= */

/** 六个地区各配一种地标 */
export const REGION_LANDMARKS: Readonly<Record<string, LandmarkType>> = {
  "morning-bay": "lighthouse",
  "pine-bend": "cabin",
  "mirror-lake": "bridge",
  "desert-canyon": "windmill",
  "sakura-court": "lantern",
  "snow-peak": "lookout",
};

/** 未知地区默认的地标 */
export const DEFAULT_LANDMARK: LandmarkType = "lighthouse";

/** 地标位置的种子偏移：不能挤掉地形、动物与植被用的随机序列 */
const LANDMARK_SEED = 0x5a1d3c77;

/**
 * 地标离球道中线的距离范围（米）：出界区里，森林带的内侧。
 * 太靠里会挡住球道，太靠外会被树挡住：这段范围正好落在树线前排的空地里。
 */
const NEAR = 5;
const FAR = 14;

/** 兜底落位：森林带之外（那里的树生成器够不到） */
const FALLBACK = 34;

/** 与树的最小间距（米）：地标要落在树线前排的空地里，压在树上不好看 */
const TREE_CLEAR = 5;

/** 一个地标的落位 */
export interface LandmarkPlacement {
  type: LandmarkType;
  x: number;
  z: number;
  /** 朝向（度）：正前方是 +Z，转向球道 */
  rotDeg: number;
}

/** 地区对应的地标类型 */
export function landmarkTypeForRegion(packId: string): LandmarkType {
  return REGION_LANDMARKS[packId] ?? DEFAULT_LANDMARK;
}

/** 落点是否离树太近 */
function tooCloseToTree(course: CourseModel, x: number, z: number): boolean {
  const trees = course.trees;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (Math.abs(t.x - x) > TREE_CLEAR) continue;
    if (Math.abs(t.z - z) > TREE_CLEAR) continue;
    if (Math.hypot(t.x - x, t.z - z) < TREE_CLEAR) return true;
  }
  return false;
}

/**
 * 沿球道中线走一段，再往侧边挪到出界区，取一个合法的地标落点。
 * 找不到就用兜底位置（末段延长到森林带之外）。
 */
function pickSpot(course: CourseModel, rng: () => number, out: LandmarkPlacement): boolean {
  const def = course.def;
  const scratch: PathPoint = { x: 0, z: 0, dx: 0, dz: -1 };
  for (let attempt = 0; attempt < 48; attempt++) {
    pointOnPath(def.path, rng(), scratch);
    const side = rng() < 0.5 ? -1 : 1;
    const off = (def.roughWidth + NEAR + rng() * (FAR - NEAR)) * side;
    const x = scratch.x - scratch.dz * off;
    const z = scratch.z + scratch.dx * off;
    // 严格在界外：core 的 surfaceAt 判出 "ob" 才放
    if (course.surfaceAt(x, z) !== "ob") continue;
    if (tooCloseToTree(course, x, z)) continue;
    out.x = x;
    out.z = z;
    out.rotDeg = (Math.atan2(scratch.x - x, scratch.z - z) * 180) / Math.PI;
    return true;
  }
  // 兜底：末段再往前延长一段，越过森林带（那里的树生成器够不到）
  const path = def.path;
  const last = path.length - 1;
  const a = path[last - 1];
  const b = path[last];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const ux = (b.x - a.x) / len;
  const uz = (b.z - a.z) / len;
  const d = def.roughWidth + FALLBACK;
  out.x = b.x + ux * d;
  out.z = b.z + uz * d;
  out.rotDeg = (Math.atan2(-ux, -uz) * 180) / Math.PI;
  return course.surfaceAt(out.x, out.z) === "ob";
}

/** 落点朝向球道中线最近点的角度（度）：正前方是 +Z */
function facingDeg(course: CourseModel, x: number, z: number): number {
  const path = course.def.path;
  let best = Infinity;
  let bx = path[0].x;
  let bz = path[0].z;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    let k = len2 > 0 ? ((x - a.x) * abx + (z - a.z) * abz) / len2 : 0;
    k = Math.max(0, Math.min(k, 1));
    const px = a.x + abx * k;
    const pz = a.z + abz * k;
    const d = (px - x) * (px - x) + (pz - z) * (pz - z);
    if (d < best) {
      best = d;
      bx = px;
      bz = pz;
    }
  }
  return (Math.atan2(bx - x, bz - z) * 180) / Math.PI;
}

/**
 * 推导一洞的地标。
 *   · 关卡数据给了 features 就用数据里的（x / z 省略时按几何推导）；
 *   · 没给就按地区取一种地标，推导一个位置。
 */
export function deriveLandmarks(course: CourseModel, packId: string): LandmarkPlacement[] {
  const def = course.def;
  const features: FeatureDef[] =
    def.features && def.features.length > 0
      ? def.features
      : [{ type: landmarkTypeForRegion(packId) }];
  const rng = createRng(def.seed ^ LANDMARK_SEED);
  const out: LandmarkPlacement[] = [];
  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    const placement: LandmarkPlacement = {
      type: f.type,
      x: 0,
      z: 0,
      rotDeg: 0,
    };
    if (f.x !== undefined && f.z !== undefined) {
      // 关卡数据给了位置：直接用，朝向默认朝向球道
      placement.x = f.x;
      placement.z = f.z;
      placement.rotDeg = f.rotDeg ?? facingDeg(course, f.x, f.z);
    } else {
      pickSpot(course, rng, placement);
      if (f.rotDeg !== undefined) placement.rotDeg = f.rotDeg;
    }
    out.push(placement);
  }
  return out;
}
