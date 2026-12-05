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

  /* ---------- 手感与反馈 ---------- */
  FEEL: {
    /* 后拉角（度）：高抛 lerp(20,125,power^0.8)，推杆 lerp(6,28,power) */
    backswingLoftDeg: 20,
    backswingLoftMaxDeg: 125,
    backswingPutterDeg: 6,
    backswingPutterMaxDeg: 28,
    backswingExponent: 0.8,
    /** 后拉角跟随力度的平滑系数 */
    backswingLambda: 9,
    /* 随挥：0.32 秒，角度为后拉角的 0.6 倍（推杆 0.35 倍） */
    followThroughRatio: 0.6,
    followThroughPutterRatio: 0.35,
    followThroughDuration: 0.32,
    /* 下挥时长（秒）：lerp(0.020,0.036,power)，推杆 0.020 */
    swingDownMin: 0.02,
    swingDownMax: 0.036,
    swingDownPutter: 0.02,
    /* 命中停顿（秒）：lerp(0.030,0.065,power)，推杆 0.030 */
    hitStopMin: 0.03,
    hitStopMax: 0.065,
    hitStopPutter: 0.03,
    /* 镜头后拉：距离 ×(1+0.20·power)，高度 ×(1+0.10·power) */
    pullBackDistance: 0.2,
    pullHeight: 0.1,
    /* 视场角：base + 8°·power，平滑系数 10 */
    fovGain: 8,
    fovLambda: 10,
    fovEpsilon: 0.01,
    /* 镜头震动：击球 0.3+0.45·power，衰减 1.8/秒 */
    traumaHitBase: 0.3,
    traumaHitGain: 0.45,
    traumaDecay: 1.8,
    /** 震动最大位移（米）与最大滚转（弧度） */
    shakeMaxOffset: 0.22,
    shakeMaxRoll: 0.02,
    /** prefers-reduced-motion 时震动幅度降到 30% */
    reducedMotionFactor: 0.3,
    /* 球杆淡入 / 淡出时长（秒） */
    clubFadeIn: 0.12,
    clubFadeOut: 0.2,
    /* 慢动作（任务 C 使用触发逻辑，这里只固定目标值） */
    slowmoScale: 0.35,
    slowmoLambda: 12,
    slowmoMaxSeconds: 2.4,
    slowmoDist: 1.5,
    slowmoSpeedMin: 0.05,
    slowmoSpeedMax: 5,
    /* 风粒子：阵风起伏（风速来自关卡数据，这里只做起伏） */
    windGust: 0.35,
    /* 特效常量：拖尾 / 速度线 / 彩带 / 风粒子 */
    fx: {
      trail: {
        samples: 36, // 环形缓冲的采样点数
        minDist: 0.3, // 距上一个采样点超过这个距离才记新点（米）
        minInterval: 0.05, // 或者距上次采样超过这个时间才记新点（秒）
        life: 0.5, // 采样点的寿命（秒）
        headWidth: 0.2, // 头部丝带的宽度（米），尾端为 0
      },
      speedLines: {
        count: 18,
        speedMin: 10, // 低于这个速度不显示（米/秒）
        speedMax: 22, // 到这个速度完全显示（米/秒）
        near: 8, // 生成点离球的前向距离下限（米）
        far: 14, // 生成点离球的前向距离上限（米）
        radiusMin: 0.8, // 生成圆柱的半径下限（米）
        radiusMax: 2.6, // 生成圆柱的半径上限（米）
        lengthMin: 2, // 线条长度下限（米）
        lengthMax: 5, // 线条长度上限（米）
        opacity: 0.35, // 整体不透明度上限
        width: 0.16, // 线条宽度（米）
        respawn: 6, // 球越过线条多少米后重新生成（米）
      },
      confetti: {
        count: 140,
        speedMin: 5, // 向上喷出的初速下限（米/秒）
        speedMax: 9,
        spread: 2.5, // 水平散布半径（米）
        gravity: 6,
        drag: 1.4,
        lifeMin: 2.2, // 寿命下限（秒）
        lifeMax: 3.2,
        size: 0.16, // 单片彩带的大小（米）
      },
      wind: {
        count: 60,
        boxX: 40, // 风粒子盒子的尺寸（米）
        boxY: 12,
        boxZ: 40,
        size: 0.14, // 粒子的世界尺寸（米）
        alpha: 0.5, // 粒子的基础不透明度
      },
    },
  },

  /* ---------- 风 ---------- */
  WIND: {
    /** 风力分档阈值 (m/s)：低于 calm 是静风，低于 breeze 是微风，低于 strong 是强风，其余大风 */
    calmSpeed: 1.5,
    breezeSpeed: 4,
    strongSpeed: 6.5,
    /** 风向标：风速或相机朝向变化超过这个角度（度）才发布 */
    publishEpsilonDeg: 0.5,
    /** 风粒子：风速低于这个值 (m/s) 就淡出 */
    particleFadeSpeed: 0.3,
    /** 旗帜：风速达到这个值 (m/s) 时摆幅与频率最大 */
    flagFullSpeed: 6,
    /** 旗帜：朝向跟随下风方向的平滑系数 */
    flagLambda: 4,
  },

  /* ---------- 小动物 ---------- */
  ANIMALS: {
    /** 球速超过这个值 (m/s) 才可能惊扰动物 */
    startleSpeed: 3,
    /** 惊扰距离（米）：鸟 6、兔 4、鸭 3、松鼠 4 */
    duckRadius: 3,
    rabbitRadius: 4,
    squirrelRadius: 4,
    birdRadius: 6,
    /** 兔子横向活动带与球道中线的最小距离（米）：中线留出安全距离，避免正对球道的杆误触发 */
    rabbitClearance: 5,
    /** 球道每多少米放一只兔子 */
    rabbitPerMeters: 50,
    /** 鸭子绕圈的半径占水池半径的比例 */
    duckCircleRatio: 0.45,
    /** 鸭子的游动速度（弧度 / 秒） */
    duckSpeed: 0.26,
    /** 兔子的跳跃速度（弧度 / 秒）与跳跃高度（米） */
    rabbitSpeed: 1.9,
    rabbitHop: 0.32,
    /** 松鼠窜动的速度（弧度 / 秒）与活动半径（米） */
    squirrelSpeed: 1.5,
    squirrelRange: 0.9,
    /** 兔与松鼠的贴地圆影半径（米） */
    rabbitShadow: 0.42,
    squirrelShadow: 0.24,
    /** 蝴蝶数量（环境点缀，不惊扰也不给金币） */
    butterflyCount: 3,
    /** 蝴蝶的悬停高度（米）与活动半径（米） */
    butterflyHover: 1.1,
    butterflyRange: 2.2,
    /** 受惊后的反应时长（秒） */
    duckStartleTime: 1.2,
    rabbitStartleTime: 1.6,
    /** 松鼠上树要多久（秒）、鸟飞走要多久（秒） */
    squirrelClimbTime: 0.9,
    birdFlyTime: 2.6,
  },

  /* ---------- 能量槽与道具 ---------- */
  ITEMS: {
    /** 瞄准镜：视角转动超过这个角度（度）才重算建议力度 */
    scopeYawEpsilonDeg: 3,
    /** 瞄准镜两次重算之间的最短间隔（秒） */
    scopeInterval: 0.2,
  },

  /* ---------- 渲染 ---------- */
  RENDER: {
    maxPixelRatio: 2, // 限制高分屏像素比，保证手机帧率
    fogNear: 190,
    fogFar: 1250,
    sunDirection: [0.55, 0.78, 0.3] as const, // 指向太阳的方向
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
