import type { ThemeId } from "@sunny-golf/core";
import { HOLES, LEVEL_PACKS } from "@sunny-golf/levels";

/* =========================================================
 * 地区：一个球场包就是巡回里的一个地区
 *     六个地区各三洞，按巡回顺序排开。
 *     地区清单从关卡数据推导：加包、加洞时这里不用改。
 * ========================================================= */

/** 一个地区（球场包）的元数据 */
export interface RegionDef {
  /** 地区 id（球场包 id）：也是存档 bestByRegion 的键 */
  id: string;
  /** 地区名 */
  name: string;
  /** 生效的主题 */
  theme: ThemeId;
  /** 主题色：地区卡片上的色块，一眼看出地区的气氛 */
  color: string;
  /** 地区里的洞数 */
  holeCount: number;
  /** 在巡回里的序号（0 起） */
  index: number;
  /** 本地区第一洞在全部球洞里的下标 */
  startHole: number;
}

/** 主题色：与球场主题同一套配色 */
const THEME_COLORS: Record<ThemeId, string> = {
  meadow: "#63c44b",
  desert: "#d6b06a",
  sakura: "#ff5f8f",
  snow: "#c2d9f2",
};

/** 按关卡包展开地区清单：顺序、洞数与起始下标都从关卡数据来 */
function buildRegions(): RegionDef[] {
  const out: RegionDef[] = [];
  let start = 0;
  for (let i = 0; i < LEVEL_PACKS.length; i++) {
    const pack = LEVEL_PACKS[i];
    const theme = (pack.theme ?? "meadow") as ThemeId;
    out.push({
      id: pack.id,
      name: pack.name,
      theme: theme,
      color: THEME_COLORS[theme] ?? THEME_COLORS.meadow,
      holeCount: pack.holes.length,
      index: i,
      startHole: start,
    });
    start += pack.holes.length;
  }
  return out;
}

/** 全部地区，按巡回顺序 */
export const REGIONS: readonly RegionDef[] = buildRegions();

/** 地区总数 */
export const REGION_COUNT = REGIONS.length;

/** 全部球洞数 */
export const TOTAL_HOLES = HOLES.length;

/** 按巡回下标取地区（0 起） */
export function regionAt(holeIndex: number): RegionDef {
  for (let i = 0; i < REGIONS.length; i++) {
    const r = REGIONS[i];
    if (holeIndex >= r.startHole && holeIndex < r.startHole + r.holeCount) return r;
  }
  return REGIONS[0];
}

/** 按 id 取地区 */
export function regionById(id: string): RegionDef | undefined {
  for (let i = 0; i < REGIONS.length; i++) if (REGIONS[i].id === id) return REGIONS[i];
  return undefined;
}

/** 下一个地区；最后一个地区没有下一个 */
export function nextRegion(id: string): RegionDef | undefined {
  const cur = regionById(id);
  if (!cur) return undefined;
  return REGIONS[cur.index + 1];
}
