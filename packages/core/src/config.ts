import type {
  Club,
  ItemDef,
  ItemId,
  SurfaceKey,
  SurfaceParams,
  SurfaceType,
  ThemeId,
  TreeType,
} from "./types";

/* =========================================================
 * 仿真可调参数
 *    调平衡性只需要改这个文件，不用动任何逻辑代码。
 *    客户端专用的参数（输入、相机、渲染、配色）在 apps/game/src/config.ts。
 * ========================================================= */

export const VERSION = "1.0.0";

/**
 * 物理版本号：物理规则变化时递增
 *   · 1.1.0 起飞行段受风影响；
 *   · 1.2.0 起一杆可以带 mods（超级击球 / 忽略风 / 磁力进洞）。
 * 服务端重放按版本区分，避免新旧结果混用。
 */
export const PHYSICS_VERSION = "1.2.0";

/* ---------- 物理 ---------- */
export const PHYSICS = {
  /** 重力加速度 (m/s²) */
  gravity: 9.8,
  /** 物理固定步长 (s) */
  fixedTimeStep: 1 / 120,
  /** 单帧最大时间增量，防止卡顿后"瞬移" */
  maxFrameDelta: 0.1,
  /** 空气阻力系数（与速度平方成正比） */
  airDrag: 0.0026,
  /**
   * 风的放大倍数：按 0.0026 的阻力系数估算，不放大时 5 m/s 的侧风对铁杆只偏约 1 m，
   * 风会形同虚设；放大 3 倍后铁杆偏 3–4 m、木杆偏 5–6 m。
   */
  windFactor: 3,
  /** 纯滚动时重力沿坡面分量的比例（实心球为 5/7） */
  slopeFactor: 5 / 7,
  /** 法向速度低于此值不再弹起，转为滚动 */
  bounceMinNormalSpeed: 1.2,
  /** 单次击球最多弹跳次数 */
  maxBounces: 5,
  /** 低于此速度开始计时停止 */
  stopSpeed: 0.14,
  /** 持续多久判定静止 */
  stopDelay: 0.22,
  /** 单次击球最长模拟时间（兜底，防止极端情况卡死） */
  maxShotTime: 16,
  /** 撞树干后的恢复系数 */
  treeRestitution: 0.3,
  /** 树冠内的速度衰减率 (1/s) */
  canopyDrag: 2.4,
  /** 树冠把球向外推的加速度 */
  canopyPush: 3.0,
  /** 球半径（刻意放大，方便小屏看清） */
  ballRadius: 0.25,
  /** 洞杯半径 */
  holeRadius: 0.62,
  /** 进洞允许的最大速度 */
  holeCaptureSpeed: 5.6,
  /** 洞口对慢球的"吸入"加速度 */
  holeRimPull: 7.0,
} as const;

/* ---------- 磁力进洞 ---------- */
export const MAGNET = {
  /** 生效半径（米）：球在果岭上且离洞不超过这个距离时受磁力 */
  radius: 2.2,
  /** 指向洞心的加速度 (m/s²) */
  accel: 9,
} as const;

/* ---------- 超级击球 ---------- */
export const SUPER = {
  /** 出球速度倍率 */
  powerScale: 1.25,
  /** 风的权重：超级击球不受风影响 */
  windScale: 0,
} as const;

/* ---------- 能量槽 ---------- */
export const ENERGY = {
  /** 能量槽上限（格） */
  max: 5,
  /** 上果岭（球从果岭外击出并停在果岭上）获得的格数 */
  onGreen: 1,
  /** 停球离洞不超过 nearHoleDist 米的格数 */
  nearHole: 1,
  /** 停球离洞多近才算「靠近洞」（米） */
  nearHoleDist: 1.5,
  /** 小鸟获得的格数 */
  birdie: 2,
  /** 老鹰获得的格数 */
  eagle: 3,
  /** 给一件道具充能消耗的格数 */
  rechargeCost: 2,
} as const;

/* ---------- 道具 ---------- */
export const ITEMS: Readonly<Record<ItemId, ItemDef>> = {
  /** 撤销上一杆 */
  mulligan: { label: "重打", cost: 60, max: 3 },
  /** 下一杆被磁力吸向洞心 */
  magnet: { label: "磁力进洞", cost: 80, max: 3 },
  /** 标出到洞建议力度 */
  scope: { label: "瞄准镜", cost: 40, max: 3 },
} as const;

/* ---------- 地面类型 ---------- */
export const SURFACES: Readonly<Record<SurfaceType, SurfaceParams>> = {
  green: {
    label: "果岭",
    rollingDecel: 1.0,
    rollingDrag: 0.22,
    restitution: 0.42,
    landingKeep: 0.6,
    powerFactor: 1.0,
  },
  fairway: {
    label: "球道",
    rollingDecel: 3.0,
    rollingDrag: 0.15,
    restitution: 0.38,
    landingKeep: 0.75,
    powerFactor: 1.0,
  },
  rough: {
    label: "长草",
    rollingDecel: 7.0,
    rollingDrag: 0.4,
    restitution: 0.22,
    landingKeep: 0.4,
    powerFactor: 0.92,
  },
  sand: {
    label: "沙坑",
    rollingDecel: 16.0,
    rollingDrag: 0.8,
    restitution: 0.06,
    landingKeep: 0.15,
    powerFactor: 0.8,
  },
};

/** 取地面参数。水面与界外没有专属参数，按球道处理（与 1.0 的 `SURFACES[key] || fairway` 行为一致）。 */
export function surfaceParams(key: SurfaceKey): SurfaceParams {
  return key in SURFACES ? SURFACES[key as SurfaceType] : SURFACES.fairway;
}

/* ---------- 球杆 ---------- */
export const CLUBS: readonly Club[] = [
  { id: "driver", name: "木杆", code: "1W", maxSpeed: 30, loftDeg: 30, rollKeep: 0.45 },
  { id: "iron", name: "铁杆", code: "7I", maxSpeed: 23, loftDeg: 50, rollKeep: 0.3 },
  { id: "putter", name: "推杆", code: "PT", maxSpeed: 9.5, loftDeg: 0, rollKeep: 1.0 },
];

/* ---------- 规则 ---------- */
export const RULES = {
  /** 落水 / 出界罚杆 */
  penaltyStrokes: 1,
  /** 单洞杆数上限（达到后直接结束本洞） */
  maxStrokesPerHole: 10,
} as const;

/* ---------- 奖励 ---------- */
export const REWARD = {
  /** 进洞的基础金币 */
  baseHoled: 10,
  /** 未进洞的基础金币（安慰奖） */
  baseMissed: 2,
  /** 每颗星的金币 */
  perStar: 8,
  /** 小鸟球奖励 */
  birdie: 15,
  /** 老鹰球奖励 */
  eagle: 40,
  /** 一杆进洞奖励（与小鸟、老鹰取最高的一档） */
  ace: 100,
  /** 每只动物每洞第一次被惊扰的金币 */
  animal: 3,
  /** 连击每级加的金币 */
  streakPerLevel: 5,
  /** 连击最多按几级计金币 */
  streakCap: 5,
} as const;

/* ---------- 地形生成 ---------- */
export const TERRAIN = {
  /** 地形网格边长 (m) */
  cellSize: 1.0,
  /** 可打区域外再多生成多远的地形 */
  margin: 46,
  /** 地形边缘下沉过渡带宽度 */
  edgeBlend: 16,
  /** 地形边缘 / 外围地面的高度 */
  edgeY: -2.4,
  teeFlatRadius: 2.4,
  teeBlend: 4,
  greenBlend: 2.5,
  sandDepth: 0.32,
  waterDepth: 1.5,
  waterLevel: -0.35,
  /** 水池周围压平范围 = 半径 × 该系数 */
  waterFlatten: 1.7,
  /** 基础起伏：[振幅, x 频率, z 频率, 相位] */
  undulation: [
    [0.7, 0.045, 0.038, 0.0],
    [0.26, 0.062, 0.085, 1.7],
  ],
} as const;

/* ---------- 场外森林带（出界区的树木） ---------- */
export const FOREST = {
  /** 距可打区域边界至少这么远 */
  inner: 3.5,
  /** 距可打区域边界至多这么远 */
  outer: 30,
  /** 平均间距 */
  spacing: 4.4,
} as const;

/* ---------- 主题的森林带树种配比 ---------- */
/**
 * 每棵场外树的类型按累计阈值抽样：先抽尺寸，再抽类型（两次抽样，顺序固定）。
 *   meadow  松树与圆冠树，比例与 1.0 一致
 *   desert  仙人掌与岩石
 *   sakura  圆冠树（客户端渲染成樱花 / 枫树）
 *   snow    松树（客户端渲染成覆雪松）与圆冠树
 */
export const TREE_MIX: Readonly<Record<ThemeId, readonly { type: TreeType; p: number }[]>> = {
  meadow: [
    { type: "pine", p: 0.6 },
    { type: "round", p: 0.4 },
  ],
  desert: [
    { type: "cactus", p: 0.62 },
    { type: "rock", p: 0.38 },
  ],
  sakura: [{ type: "round", p: 1 }],
  snow: [
    { type: "pine", p: 0.78 },
    { type: "round", p: 0.22 },
  ],
};

/* ---------- 瞄准预览 ---------- */
export const PREVIEW = {
  /** 每隔几个物理步采样一个轨迹点 */
  sampleEvery: 3,
  maxPoints: 720,
  /** 飞行弹道上的小球数量上限 */
  arcDots: 64,
  /** 落地后滚动路线上的小点数量上限 */
  rollDots: 56,
  /** 弹道点间距 (m) */
  arcSpacing: 1.5,
  /** 滚动点间距 (m) */
  rollSpacing: 0.75,
  /** 方向指示线上的小点数量 */
  dirDots: 26,
  dirSpacing: 0.95,
  /** 是否预览落地后的滚动路线 */
  showRollPath: true,
} as const;

/* ---------- 成绩名称 ---------- */
export const SCORE_TITLES: Readonly<Record<string, string>> = {
  "-3": "信天翁！",
  "-2": "老鹰球！",
  "-1": "小鸟球！",
  "0": "标准杆",
  "1": "柏忌",
  "2": "双柏忌",
  "3": "三柏忌",
};

export const SCORE_TAGS: Readonly<Record<string, string>> = {
  "-3": "信天翁",
  "-2": "老鹰",
  "-1": "小鸟",
  "0": "标准杆",
  "1": "柏忌",
  "2": "双柏忌",
  "3": "三柏忌",
};
