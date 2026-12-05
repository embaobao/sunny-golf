import type { HoleDef, LevelPack, ThemeId } from "@sunny-golf/core";
import desertCanyon from "./desert-canyon.json";
import mirrorLake from "./mirror-lake.json";
import morningBay from "./morning-bay.json";
import pineBend from "./pine-bend.json";
import sakuraCourt from "./sakura-court.json";
import snowPeak from "./snow-peak.json";

/**
 * 球场包，按巡回赛顺序。
 * 关卡数据在 Node 侧用 schema 校验（见 ./validate.ts，关卡校验命令会调用），
 * 这里只做类型标注：浏览器产物不引入 zod。
 */
export const LEVEL_PACKS = [
  morningBay,
  pineBend,
  mirrorLake,
  desertCanyon,
  sakuraCourt,
  snowPeak,
] as unknown as readonly LevelPack[];

/** 展开后的一个洞：带上生效主题与所属球场包的元数据 */
export interface FlatHole extends HoleDef {
  /** 所属球场包 id（存档键的一部分） */
  packId: string;
  /** 所属球场包的名字 */
  packName: string;
  /** 洞在球场包内的序号（存档键的一部分） */
  packIndex: number;
  /** 生效的主题：洞自身 → 球场包 → meadow */
  theme: ThemeId;
}

/**
 * 把球场包展开成一串洞。
 * 主题的合并规则是「洞自身 → 球场包 → meadow」：
 * 洞没写 theme 就用所在包的 theme，包也没写就是 meadow（1.0 的晨露草地）。
 * 元数据一起带上，关卡校验命令与测试都用这一份展开结果，
 * 不用再回头找包，运行时与校验看到的洞也就完全一致。
 */
export function flattenPacks(packs: readonly LevelPack[]): FlatHole[] {
  const out: FlatHole[] = [];
  for (const pack of packs) {
    const packTheme: ThemeId = pack.theme ?? "meadow";
    for (let i = 0; i < pack.holes.length; i++) {
      const hole = pack.holes[i];
      out.push({
        ...hole,
        theme: hole.theme ?? packTheme,
        packId: pack.id,
        packName: pack.name,
        packIndex: i,
      });
    }
  }
  return out;
}

/** 全部球洞，按顺序展开 */
export const HOLES: readonly FlatHole[] = flattenPacks(LEVEL_PACKS);
