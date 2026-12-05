import type { ThemeId } from "@sunny-golf/core";
import { desert } from "./desert";
import { meadow } from "./meadow";
import { sakura } from "./sakura";
import { snow } from "./snow";
import type { Theme } from "./types";

/** 全部主题 */
const THEMES: Readonly<Record<ThemeId, Theme>> = {
  meadow: meadow,
  desert: desert,
  sakura: sakura,
  snow: snow,
};

/** 按主题 id 取主题；缺省是 meadow（1.0 的晨露草地） */
export function getTheme(id: ThemeId | undefined): Theme {
  if (!id) return meadow;
  return THEMES[id] ?? meadow;
}

export type { Theme } from "./types";
