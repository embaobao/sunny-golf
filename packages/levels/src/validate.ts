import { type LevelPack, LevelPackSchema } from "@sunny-golf/core/level-schema";
import { z } from "zod";

/**
 * 用 schema 校验全部球场包，字段缺失或类型不对会直接抛错。
 * 校验在 Node 侧进行（关卡校验命令与单元测试），浏览器产物不需要携带 zod。
 */
export function validateLevelPacks(packs: unknown): LevelPack[] {
  return z.array(LevelPackSchema).parse(packs);
}
