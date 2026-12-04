/* =========================================================
 * 数学与通用工具（纯函数，无 DOM / three.js 依赖）
 * ========================================================= */

export const DEG = Math.PI / 180;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 平滑阶跃：edge0 → 0，edge1 → 1 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 与帧率无关的指数平滑：lambda 越大，跟随越快 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/** 把角度规整到 (-π, π] */
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return current + wrapAngle(target - current) * (1 - Math.exp(-lambda * dt));
}

/** 点 (px,pz) 到线段 (ax,az)-(bx,bz) 的距离 */
export function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const len2 = abx * abx + abz * abz;
  let t = len2 > 0 ? ((px - ax) * abx + (pz - az) * abz) / len2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

/** 可复现的伪随机数（mulberry32）：同一个种子生成同一座球场 */
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 顶点明暗用的确定性哈希，返回 [0,1) */
export function hash2(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * 航向角约定：yaw = 0 时方向为 -Z，yaw 增大向右（+X）转。
 * 方向向量 = (sin yaw, 0, -cos yaw)
 */
export function yawTo(dx: number, dz: number): number {
  return Math.atan2(dx, -dz);
}

/** 相对标准杆的显示：E / +2 / -1 */
export function formatRelative(diff: number): string {
  if (diff === 0) return "E";
  return diff > 0 ? "+" + diff : String(diff);
}
