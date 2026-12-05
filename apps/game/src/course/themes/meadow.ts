import { Config } from "../../config";
import type { Theme } from "./types";

/**
 * meadow（晨露草地）：1.0 的配色与光照。
 * 每个值都直接引用 Config 里的同名常量，数值与 1.0 逐位一致——
 * 菜单画面就是这座主题的第 1 洞，改一个数字都会让渲染基线漂移。
 */
export const meadow: Theme = {
  id: "meadow",
  label: "晨露草地",
  palette: {
    fairway: Config.COLORS.fairway,
    fairwayStripe: Config.COLORS.fairwayStripe,
    green: Config.COLORS.green,
    greenStripe: Config.COLORS.greenStripe,
    rough: Config.COLORS.rough,
    semiRough: Config.COLORS.semiRough,
    ob: Config.COLORS.ob,
    sand: Config.COLORS.sand,
    waterDeep: Config.COLORS.waterDeep,
    tee: Config.COLORS.tee,
    flag: Config.COLORS.flag,
    skyTop: Config.COLORS.skyTop,
    skyHorizon: Config.COLORS.skyHorizon,
    fog: Config.COLORS.fog,
    hill: Config.COLORS.hill,
    cloud: Config.COLORS.cloud,
    pine: Config.COLORS.pine,
    roundTree: Config.COLORS.roundTree,
    trunk: Config.COLORS.trunk,
    cactus: 0x4f8f45,
    rock: 0x9aa2a8,
    deadWood: 0x7a6350,
  },
  light: {
    hemiSky: 0xeaf7ff,
    hemiGround: 0x8fc873,
    hemiIntensity: 1.9,
    sunColor: 0xfff2d2,
    sunIntensity: 1.6,
    sunDirection: Config.RENDER.sunDirection,
    fogNear: Config.RENDER.fogNear,
    fogFar: Config.RENDER.fogFar,
  },
  water: {
    base: Config.COLORS.water,
    specular: 0xa8d8ff,
    shininess: 90,
    opacity: 0.88,
  },
  detail: {
    base: "#f3f3f3",
    light: "rgba(255,255,255,0.6)",
    dark: "rgba(30,70,40,0.10)",
  },
  trees: {
    pineLayers: [
      [1.9, 2.8, 1.5],
      [1.5, 2.5, 2.9],
      [1.05, 2.2, 4.2],
    ],
    pineHue: 0.04,
    pineLight: 0.08,
    pineLayerLight: 0.035,
    roundScale: [2.15, 1.95, 2.15],
    roundHeight: 4.0,
    roundSecondOffset: [1.6, 1.4],
    roundSecondHeight: 5.3,
    roundSecondScale: 1.35,
    roundHue: 0.05,
    roundLight: 0.08,
    roundSecondLight: 0.05,
  },
  decor: {
    grass: 0x5aa844,
    flower: 0xfff27a,
    bush: 0x3f8f3a,
  },
  snowCap: false,
  deadTrees: 0,
};
