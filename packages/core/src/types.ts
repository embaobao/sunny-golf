import type { GreenDef, HoleDef, ThemeId, TreeType } from "./level-schema";

/** 平面坐标：x 向右，z 向屏幕内（球洞沿 -Z 延伸），单位米 */
export interface Vec2 {
  x: number;
  z: number;
}

export type SurfaceType = "green" | "fairway" | "rough" | "sand";
export type SurfaceKey = SurfaceType | "water" | "ob";

export interface SurfaceParams {
  label: string;
  /** 基础滚动减速度 (m/s²) */
  rollingDecel: number;
  /** 与速度成正比的附加减速度 (1/s)，让高速球更快停下 */
  rollingDrag: number;
  /** 落地弹跳的恢复系数 */
  restitution: number;
  /** 落地瞬间保留的切向速度比例 */
  landingKeep: number;
  /** 在该地面击球的力度折扣 */
  powerFactor: number;
}

export interface Club {
  id: string;
  name: string;
  code: string;
  /** 满力度时的出球速度 (m/s) */
  maxSpeed: number;
  /** 起飞仰角（决定抛物线弧度） */
  loftDeg: number;
  /** 落地后保留的切向速度比例（越小越"咬"住地面） */
  rollKeep: number;
}

/**
 * 一杆的物理修正。
 *   默认值 1 / 1 / 0 就是普通的一杆：不传 mods 时结果与加 mods 之前逐位相同。
 *   预览与真实击球用同一组 mods，所以两者永远相等。
 */
export interface ShotMods {
  /** 出球速度倍率（超级击球 1.25） */
  powerScale: number;
  /** 风的权重（超级击球 0；关掉「预览含风」时预览用 0） */
  windScale: number;
  /** 磁力强度：非 0 时球会被吸向洞心 */
  magnet: number;
}

/** 道具 id */
export type ItemId = "mulligan" | "magnet" | "scope";

/** 一件道具的规则 */
export interface ItemDef {
  /** 界面与提示里的名字 */
  label: string;
  /** 兑换价（金币） */
  cost: number;
  /** 库存上限 */
  max: number;
}

// 主题与树种的取值来自 schema（level-schema.ts），这里只做类型转发：zod 不进浏览器包
export type { ThemeId, TreeType };

export interface Tree {
  x: number;
  z: number;
  s: number;
  type: TreeType;
  /** 树干半径（碰撞用） */
  trunkR: number;
  /** 树干高度 */
  trunkH: number;
  /** 树冠球心高度 */
  canopyY: number;
  /** 树冠球半径 */
  canopyR: number;
  /** 颜色 / 朝向的随机量 */
  tint: number;
}

/** 建模时的覆盖项：每日挑战等场景按数据派生关卡属性时用 */
export interface CourseOverrides {
  /** 覆盖关卡数据里的风：世界坐标下的风速向量 */
  wind?: Vec2;
}

export interface CourseBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** 球场数据模型：纯计算，不依赖 three.js 与 DOM，浏览器与 Bun 共用 */
export interface CourseModel {
  def: HoleDef;
  index: number;
  bounds: CourseBounds;
  waterLevel: number;
  /** 世界坐标下的风速向量（m/s）：x 向右，z 向屏幕内；无风时精确为 0 */
  wind: Vec2;
  trees: Tree[];
  green: GreenDef;
  tee: Vec2 & { y: number };
  hole: Vec2 & { y: number };
  heightAt(x: number, z: number): number;
  surfaceAt(x: number, z: number): SurfaceKey;
  /** 有限差分坡度。返回的对象是复用的，调用方需立即读取。 */
  gradientAt(x: number, z: number): Vec2;
  distToPath(x: number, z: number): number;
}

export type BallMode = "rest" | "air" | "roll" | "dead";
export type ShotResult = "" | "stopped" | "holed" | "water" | "ob";

export interface BallBody {
  x: number;
  y: number;
  z: number;
  /** 上一步位置（渲染插值用） */
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  mode: BallMode;
  /** 本次击球已模拟的时间 */
  time: number;
  /** 低速持续时间 */
  restTimer: number;
  /** 已弹跳次数 */
  bounces: number;
  /** 是否已经落地过 */
  landed: boolean;
  /** 本次经过洞口是否已"涮洞" */
  cupPass: boolean;
  inCanopy: boolean;
  /** 球杆的落地保留系数 */
  rollKeep: number;
  /** 结束原因 */
  result: ShotResult;
}

export type PhysicsEventType =
  | "tree"
  | "holed"
  | "lipOut"
  | "water"
  | "ob"
  | "land"
  | "bounce"
  | "stopped";

export interface PhysicsEvent {
  type: PhysicsEventType;
  x: number;
  y: number;
  z: number;
  surface: string;
  speed: number;
}

export interface EventSink {
  push(event: PhysicsEvent): void;
}

/** 瞄准预览的结果（复用的缓冲区，避免每帧分配） */
export interface Preview {
  count: number;
  points: Float32Array;
  /** 首次落地点在 points 中的索引（推杆为 -1） */
  landingIndex: number;
  /** 预测的最终位置 */
  x: number;
  y: number;
  z: number;
  result: ShotResult;
}

/** 渲染插值目标：只需要一个 set 方法，three.js 的 Vector3 天然满足 */
export interface Vec3Target {
  set(x: number, y: number, z: number): unknown;
}

export interface Physics {
  ball: BallBody;
  /** 事件对象池：只有前 eventCount 项是尚未消费的事件，对象由物理实例复用 */
  events: readonly PhysicsEvent[];
  /** 尚未消费的事件数 */
  eventCount: number;
  /** 消费完事件后调用 */
  clearEvents(): void;
  setCourse(course: CourseModel): void;
  place(x: number, z: number): void;
  resetToLastSafe(): void;
  /**
   * 击球。mods 可选：不传就是普通的一杆。
   * 传了 mods 时，本杆的风权重与磁力会一直保留到这一杆结束。
   */
  hit(yaw: number, power: number, club: Club, mods?: ShotMods): void;
  step(dt: number): void;
  /** 预览。mods 与 hit 用同一组时，预览与真实击球的结果完全相等 */
  simulate(yaw: number, power: number, club: Club, mods?: ShotMods): Preview;
  /**
   * 瞄准预览是否计入风：关掉时预览按零风计算。
   * 真实的击球始终受风影响，这个开关只影响 simulate()。
   */
  setPreviewWind(on: boolean): void;
  getRenderPosition<T extends Vec3Target>(alpha: number, target: T): T;
  distanceToHole(): number;
}
