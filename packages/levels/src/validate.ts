import { createModel, deriveLandmarks } from "@sunny-golf/core";
import { type LevelPack, LevelPackSchema } from "@sunny-golf/core/level-schema";
import { z } from "zod";
import { flattenPacks } from "./index";

/**
 * 用 schema 校验全部球场包，字段缺失或类型不对会直接抛错。
 * 校验在 Node 侧进行（关卡校验命令与单元测试），浏览器产物不需要携带 zod。
 */
export function validateLevelPacks(packs: unknown): LevelPack[] {
  return z.array(LevelPackSchema).parse(packs);
}

/** 一洞里一个地标的核对结果 */
export interface LandmarkCheck {
  /** 所属地区（球场包 id） */
  packId: string;
  /** 洞名 */
  holeName: string;
  /** 地标类型 */
  type: string;
  /** 落点 */
  x: number;
  z: number;
  /** 落点的地面类型：地标必须落在界外（ob） */
  surface: string;
  /** 是否严格在界外 */
  outOfBounds: boolean;
}

/**
 * 核对全部球洞的地标：
 *   · 关卡数据里给了 x / z 的地标，必须落在界外；
 *   · 按几何推导出来的落点同样必须落在界外。
 *
 * 界外判定用 core 现成的 CourseModel.surfaceAt（与灌木、枯树同一条红线），
 * 不另造一套标准。有违反就抛错。
 */
export function validateLandmarks(packs: readonly LevelPack[]): LandmarkCheck[] {
  const checks: LandmarkCheck[] = [];
  const problems: string[] = [];
  const holes = flattenPacks(packs);
  for (let index = 0; index < holes.length; index++) {
    const def = holes[index];
    const model = createModel(def, index);
    const label = def.packName + " · " + def.name;

    // 关卡数据里给了位置的地标：x 与 z 要么都写，要么都不写
    const features = def.features ?? [];
    for (const f of features) {
      if ((f.x === undefined) !== (f.z === undefined)) {
        problems.push(label + "：地标的 x 与 z 要么都写，要么都不写");
      }
    }

    const placements = deriveLandmarks(model, def.packId);
    for (const p of placements) {
      const surface = model.surfaceAt(p.x, p.z);
      const outOfBounds = surface === "ob";
      checks.push({
        packId: def.packId,
        holeName: def.name,
        type: p.type,
        x: p.x,
        z: p.z,
        surface: surface,
        outOfBounds: outOfBounds,
      });
      if (!outOfBounds) {
        problems.push(label + "：地标 " + p.type + " 落在 " + surface + " 上，必须严格在界外");
      }
    }
  }
  if (problems.length) throw new Error("地标校验未通过：\n" + problems.join("\n"));
  return checks;
}
