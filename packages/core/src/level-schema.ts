import { z } from "zod";

/*
 * 关卡数据 schema：球场包、关卡、客户端、校验器与服务端共用。
 * 坐标系：发球台在原点附近，球洞沿 -Z 方向延伸，单位为米。
 */

const Vec2Schema = z.object({ x: z.number(), z: z.number() });

const CircleSchema = Vec2Schema.extend({ r: z.number().positive() });

/**
 * 主题 id：决定这一洞的配色、植被、水体、天空与光照。
 * 洞可以自带 theme，缺省时用球场包的 theme，再缺省就是 meadow（1.0 的晨露草地）。
 */
export const ThemeIdSchema = z.enum(["meadow", "desert", "sakura", "snow"]);

/**
 * 树种：
 *   · pine  松树（锥形树冠）
 *   · round 圆冠树
 *   · cactus 仙人掌（柱身，只走树干圆柱碰撞）
 *   · rock   岩石（地面矮圆柱，只走树干圆柱碰撞）
 */
export const TreeTypeSchema = z.enum(["pine", "round", "cactus", "rock"]);

const TreeDefSchema = Vec2Schema.extend({
  s: z.number().positive().optional(),
  type: TreeTypeSchema.optional(),
});

const GreenDefSchema = Vec2Schema.extend({
  r: z.number().positive(),
  slopeX: z.number(),
  slopeZ: z.number(),
});

export const WindDefSchema = z.object({
  /** 风吹向的方向：与航向角同约定（0 = -Z，90 = +X） */
  dirDeg: z.number(),
  /** 风速 (m/s) */
  speed: z.number().min(0).max(9),
});

/**
 * 地标类型：只做外观、不参与物理。
 *   · windmill   风车（叶片转动）
 *   · lighthouse 灯塔（灯室发光）
 *   · lantern    石灯笼
 *   · bridge     桥
 *   · cabin      木屋
 *   · lookout    观景台
 */
export const LandmarkTypeSchema = z.enum([
  "windmill",
  "lighthouse",
  "lantern",
  "bridge",
  "cabin",
  "lookout",
]);

/**
 * 关卡数据里的地标。
 *   · x / z 省略时按球洞几何确定性推导；
 *     给出时必须落在界外（关卡校验会断言这一点）。
 *   · rotDeg 省略时朝向球道。
 */
const FeatureDefSchema = z.object({
  type: LandmarkTypeSchema,
  x: z.number().optional(),
  z: z.number().optional(),
  rotDeg: z.number().optional(),
});

export const HoleDefSchema = z.object({
  name: z.string().min(1),
  par: z.number().int().min(3).max(6),
  seed: z.number().int(),
  tee: Vec2Schema,
  green: GreenDefSchema,
  hole: Vec2Schema,
  /** 球道中线折线；距中线 ≤ fairwayWidth 为球道，≤ roughWidth 为长草，再远即出界 */
  path: z.array(Vec2Schema).min(2),
  fairwayWidth: z.number().positive(),
  roughWidth: z.number().positive(),
  /** 沙坑（圆形） */
  bunkers: z.array(CircleSchema),
  /** 水池（圆形） */
  waters: z.array(CircleSchema),
  /** 场内障碍树；场外森林带由 seed 自动生成 */
  trees: z.array(TreeDefSchema),
  /** 风；缺省即无风 */
  wind: WindDefSchema.optional(),
  /**
   * 严格水面：只有关卡声明的水池范围内、低于水位的地形才算水。
   * 缺省 false（1.0 行为：任何低于水位的地形都算水）；第 1 洞保持缺省以守住菜单基线与 parity。
   */
  waterStrict: z.boolean().optional(),
  /** 本洞的主题；缺省时用球场包的 theme，再缺省是 meadow */
  theme: ThemeIdSchema.optional(),
  /**
   * 地标：只做外观、不参与物理，全部落在界外。
   * 缺省时按地区取一种地标、位置由球洞几何确定性推导。
   */
  features: z.array(FeatureDefSchema).optional(),
});

export const LevelPackSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** 本包所有洞的默认主题；洞自身的 theme 优先 */
  theme: ThemeIdSchema.optional(),
  holes: z.array(HoleDefSchema).min(1),
});

export type Vec2 = z.infer<typeof Vec2Schema>;
export type ThemeId = z.infer<typeof ThemeIdSchema>;
export type TreeType = z.infer<typeof TreeTypeSchema>;
export type CircleDef = z.infer<typeof CircleSchema>;
export type TreeDef = z.infer<typeof TreeDefSchema>;
export type GreenDef = z.infer<typeof GreenDefSchema>;
export type WindDef = z.infer<typeof WindDefSchema>;
export type LandmarkType = z.infer<typeof LandmarkTypeSchema>;
export type FeatureDef = z.infer<typeof FeatureDefSchema>;
export type HoleDef = z.infer<typeof HoleDefSchema>;
export type LevelPack = z.infer<typeof LevelPackSchema>;
