import type { Theme } from "./types";

/**
 * sakura（樱花庭院）：粉白的天空、樱花与枫树。
 * 圆冠树按 tint 分成两种：粉色是樱花，橙色是枫树。
 */
export const sakura: Theme = {
  id: "sakura",
  label: "樱花庭院",
  palette: {
    fairway: 0x7cc85c,
    fairwayStripe: 0x71bd54,
    green: 0x9ae873,
    greenStripe: 0x8fdc68,
    rough: 0x55a84a,
    semiRough: 0x62b752,
    ob: 0x3d7a3e,
    sand: 0xf0dfae,
    waterDeep: 0x3f86a0,
    tee: 0x8fd86a,
    flag: 0xff5f8f,
    skyTop: 0x6aa8f0,
    skyHorizon: 0xffe6ef,
    fog: 0xf7e2ec,
    hill: 0xb59fc0,
    cloud: 0xfff6fa,
    pine: 0x4a9a58,
    roundTree: 0xf0a8c4,
    trunk: 0x7a5a48,
    cactus: 0x4f8f45,
    rock: 0x9aa2a8,
    deadWood: 0x7a6350,
  },
  light: {
    hemiSky: 0xfff0f6,
    hemiGround: 0x9ac48a,
    hemiIntensity: 1.85,
    sunColor: 0xfff4e2,
    sunIntensity: 1.55,
    sunDirection: [0.45, 0.8, 0.4],
    fogNear: 200,
    fogFar: 1300,
  },
  water: {
    base: 0x4fb0d8,
    specular: 0xd8f0ff,
    shininess: 110,
    opacity: 0.88,
  },
  detail: {
    base: "#fbf3f5",
    light: "rgba(255,255,255,0.55)",
    dark: "rgba(180,120,150,0.10)",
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
    // 樱花树冠比圆冠树更饱满
    roundScale: [2.45, 2.2, 2.45],
    roundHeight: 3.9,
    roundSecondOffset: [1.7, 1.5],
    roundSecondHeight: 5.2,
    roundSecondScale: 1.5,
    roundHue: 0.04,
    roundLight: 0.1,
    roundSecondLight: 0.06,
  },
  decor: {
    grass: 0x62b055,
    flower: 0xffb7d5,
    bush: 0x4f9a55,
  },
  // 先按 tint 分半：粉色是樱花，橙色是枫树
  roundVariants: [0xf7b8cf, 0xe88a4a],
  snowCap: false,
  deadTrees: 0,
};
