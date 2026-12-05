import { z } from "zod";

/*
 * 关卡数据 schema：球场包、关卡、客户端、校验器与服务端共用。
 * 坐标系：发球台在原点附近，球洞沿 -Z 方向延伸，单位为米。
 */

const Vec2Schema = z.object({ x: z.number(), z: z.number() });

const CircleSchema = Vec2Schema.extend({ r: z.number().positive() });

const TreeDefSchema = Vec2Schema.extend({
  s: z.number().positive().optional(),
  type: z.enum(["pine", "round"]).optional(),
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
});

export const LevelPackSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  holes: z.array(HoleDefSchema).min(1),
});

export type Vec2 = z.infer<typeof Vec2Schema>;
export type CircleDef = z.infer<typeof CircleSchema>;
export type TreeDef = z.infer<typeof TreeDefSchema>;
export type GreenDef = z.infer<typeof GreenDefSchema>;
export type WindDef = z.infer<typeof WindDefSchema>;
export type HoleDef = z.infer<typeof HoleDefSchema>;
export type LevelPack = z.infer<typeof LevelPackSchema>;
