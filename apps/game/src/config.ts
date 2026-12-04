import {
  CLUBS,
  FOREST,
  PHYSICS,
  PREVIEW,
  RULES,
  SCORE_TAGS,
  SCORE_TITLES,
  SURFACES,
  TERRAIN,
  VERSION,
} from "@sunny-golf/core";

/* =========================================================
 * 客户端可调参数
 *    物理、地面、球杆、地形、森林、预览、规则、成绩名称来自 @sunny-golf/core，
 *    这里只放输入、相机、渲染与配色。
 * ========================================================= */

export const Config = {
  VERSION,
  PHYSICS,
  SURFACES,
  CLUBS,
  TERRAIN,
  FOREST,
  PREVIEW,
  SCORE_TITLES,
  SCORE_TAGS,

  RULES: {
    ...RULES,
    bestStorageKey: "sunny-golf-3d.best.v1",
  },

  /* ---------- 触控与鼠标输入 ---------- */
  INPUT: {
    shotZoneRatio: 0.56, // 屏幕底部这一比例的区域为"击球区"
    maxPullRatio: 0.36, // 满力度所需拖动长度 = 视口高度 × 该比例
    maxPullMinPx: 140,
    maxPullMaxPx: 320,
    minPullRatio: 0.08, // 拖动长度低于满力度的该比例视为取消
    lookSensitivity: 0.0042, // 转动视角：弧度 / 像素
    pitchSensitivity: 0.003, // 俯仰：弧度 / 像素
    keyboardTurnSpeed: 1.3, // 键盘转向：弧度 / 秒
  },

  /* ---------- 相机 ---------- */
  CAMERA: {
    fovLandscape: 55,
    fovPortrait: 70,
    near: 1,
    far: 2200,
    followDistance: 8.2, // 瞄准时相机到球的距离
    followPitchDefault: 0.3, // 瞄准时俯仰（弧度）
    followPitchMin: 0.08,
    followPitchMax: 1.05,
    lookAhead: 6, // 瞄准时注视点在球前方多远
    flyDistance: 13, // 飞行跟随距离
    flyHeight: 4.2, // 飞行时相机离地基础高度
    flyAltitudeRatio: 0.7, // 相机随球升高的高度比例
    rollDistance: 9.5,
    rollHeight: 3.6,
    holeOrbitDistance: 8.5,
    holeOrbitHeight: 4.6,
    menuOrbitDistance: 30,
    menuOrbitHeight: 12,
    topMinHeight: 42, // 俯视视角的相机高度范围
    topMaxHeight: 330,
    topMargin: 1.35, // 俯视时让球和洞同时入画的余量
    positionLambda: 5, // 位置平滑系数
    lookLambda: 7, // 注视点平滑系数
    yawLambda: 3.5, // 朝向平滑系数
  },

  /* ---------- 渲染 ---------- */
  RENDER: {
    maxPixelRatio: 2, // 限制高分屏像素比，保证手机帧率
    fogNear: 190,
    fogFar: 1250,
    sunDirection: [0.55, 0.78, 0.3], // 指向太阳的方向
  },

  /* ---------- 配色 ---------- */
  COLORS: {
    skyTop: 0x3f9df5,
    skyHorizon: 0xcdeaff,
    fog: 0xcdeaff,
    fairway: 0x63c44b,
    fairwayStripe: 0x58b944,
    green: 0x8fe262,
    greenStripe: 0x80d657,
    rough: 0x3f9c40,
    semiRough: 0x4aab42,
    ob: 0x2d7c3a,
    sand: 0xf3dfa2,
    waterDeep: 0x2a86a8,
    water: 0x35abe8,
    tee: 0x7ad85a,
    ball: 0xffffff,
    flag: 0xff4b4b,
    pine: 0x2f8f52,
    roundTree: 0x55b64c,
    trunk: 0x8a5a3c,
    hill: 0x7fbfa5,
    cloud: 0xffffff,
  },
};
