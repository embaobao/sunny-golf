import type { ThemeId } from "@sunny-golf/core";

/* =========================================================
 * 主题：一套配色、光照与植被参数
 *    主题只放数据，不放逻辑：地形、水体、树与点缀物各自按这份数据取参数。
 *    meadow 的每个值都直接引用 Config 里的同名常量，保证与 1.0 逐位一致。
 * ========================================================= */

/** 主题的配色 */
export interface ThemePalette {
  /** 球道（隔一条更深的条纹） */
  fairway: number;
  fairwayStripe: number;
  /** 果岭 */
  green: number;
  greenStripe: number;
  /** 长草 */
  rough: number;
  /** 近球道的长草 */
  semiRough: number;
  /** 出界区 */
  ob: number;
  /** 沙坑 */
  sand: number;
  /** 水底（低于水面的地形） */
  waterDeep: number;
  /** 发球台垫 */
  tee: number;
  /** 旗面 */
  flag: number;
  /** 天空渐变的上端与地平线 */
  skyTop: number;
  skyHorizon: number;
  /** 雾色 */
  fog: number;
  /** 远山 */
  hill: number;
  /** 云朵 */
  cloud: number;
  /** 松树与圆冠树的叶色 */
  pine: number;
  roundTree: number;
  /** 树干 */
  trunk: number;
  /** 仙人掌 */
  cactus: number;
  /** 岩石 */
  rock: number;
  /** 枯树 */
  deadWood: number;
}

/** 主题的光照与雾 */
export interface ThemeLight {
  /** 半球光的天空色与地面反光色 */
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  /** 太阳的颜色与强度 */
  sunColor: number;
  sunIntensity: number;
  /** 指向太阳的方向 */
  sunDirection: readonly [number, number, number];
  /** 雾的近端与远端距离 */
  fogNear: number;
  fogFar: number;
}

/** 水体材质 */
export interface ThemeWater {
  /** 波纹贴图的底色 */
  base: number;
  /** 高光色 */
  specular: number;
  shininess: number;
  opacity: number;
}

/** 地形细节纹理（Canvas 生成，给近景一点颗粒感） */
export interface ThemeDetail {
  /** 底色 */
  base: string;
  /** 亮笔触 */
  light: string;
  /** 暗笔触 */
  dark: string;
}

/** 树的造型参数：尺寸都以树的缩放 s 为单位 */
export interface ThemeTrees {
  /** 松树的三层锥体：[半径, 高度, 底部高度] */
  pineLayers: readonly (readonly [number, number, number])[];
  /** 松树每层的色相与明度偏移 */
  pineHue: number;
  pineLight: number;
  /** 每层额外加的明度 */
  pineLayerLight: number;
  /** 圆冠树主冠的缩放与中心高度 */
  roundScale: readonly [number, number, number];
  roundHeight: number;
  /** 圆冠树第二团：水平偏移倍率与高度 */
  roundSecondOffset: readonly [number, number];
  roundSecondHeight: number;
  roundSecondScale: number;
  /** 圆冠树的色相与明度偏移 */
  roundHue: number;
  roundLight: number;
  /** 第二团额外加的明度 */
  roundSecondLight: number;
}

/** 点缀物（草丛、花、灌木）的配色 */
export interface ThemeDecor {
  grass: number;
  flower: number;
  bush: number;
}

/** 一个主题 */
export interface Theme {
  id: ThemeId;
  /** 中文名 */
  label: string;
  palette: ThemePalette;
  light: ThemeLight;
  water: ThemeWater;
  detail: ThemeDetail;
  trees: ThemeTrees;
  decor: ThemeDecor;
  /** 圆冠树的两种配色：先按 tint 分半，主题没有这一项就只用一个颜色 */
  roundVariants?: readonly [number, number];
  /** 松树顶部是否覆雪 */
  snowCap: boolean;
  /** 枯树数量 */
  deadTrees: number;
}
