import type { HoleDef, LevelPack } from "@sunny-golf/core";
import mirrorLake from "./mirror-lake.json";
import morningBay from "./morning-bay.json";
import pineBend from "./pine-bend.json";

/**
 * 球场包，按巡回赛顺序。
 * 关卡数据在 Node 侧用 schema 校验（见 ./validate.ts，关卡校验命令会调用），
 * 这里只做类型标注：浏览器产物不引入 zod。
 */
export const LEVEL_PACKS = [morningBay, pineBend, mirrorLake] as unknown as readonly LevelPack[];

/** 全部球洞，按顺序展开 */
export const HOLES: readonly HoleDef[] = LEVEL_PACKS.flatMap((pack) => pack.holes);
