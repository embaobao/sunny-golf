/* =========================================================
 * 1. Utils —— 通用数学与工具函数
 * ========================================================= */

export const Utils = {
  DEG: Math.PI / 180,

  clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); },
  lerp(a, b, t) { return a + (b - a) * t; },

  /** 平滑阶跃：edge0 → 0，edge1 → 1 */
  smoothstep(edge0, edge1, x) {
    const t = Utils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  },

  /** 与帧率无关的指数平滑：lambda 越大，跟随越快 */
  damp(current, target, lambda, dt) {
    return current + (target - current) * (1 - Math.exp(-lambda * dt));
  },

  /** 把角度规整到 (-π, π] */
  wrapAngle(a) {
    a = (a + Math.PI) % (Math.PI * 2);
    if (a < 0) a += Math.PI * 2;
    return a - Math.PI;
  },

  dampAngle(current, target, lambda, dt) {
    return current + Utils.wrapAngle(target - current) * (1 - Math.exp(-lambda * dt));
  },

  /** 点 (px,pz) 到线段 (ax,az)-(bx,bz) 的距离 */
  distToSegment(px, pz, ax, az, bx, bz) {
    const abx = bx - ax, abz = bz - az;
    const len2 = abx * abx + abz * abz;
    let t = len2 > 0 ? ((px - ax) * abx + (pz - az) * abz) / len2 : 0;
    t = Utils.clamp(t, 0, 1);
    return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
  },

  /** 可复现的伪随机数（mulberry32）：同一个种子生成同一座球场 */
  createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  /** 顶点明暗用的确定性哈希，返回 [0,1) */
  hash2(x, z) {
    const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    return s - Math.floor(s);
  },

  /**
   * 航向角约定：yaw = 0 时方向为 -Z，yaw 增大向右（+X）转。
   * 方向向量 = (sin yaw, 0, -cos yaw)
   */
  yawTo(dx, dz) { return Math.atan2(dx, -dz); },

  /** 相对标准杆的显示：E / +2 / -1 */
  formatRelative(diff) {
    if (diff === 0) return 'E';
    return diff > 0 ? '+' + diff : String(diff);
  }
};
