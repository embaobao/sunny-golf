import { HOLES } from "./levels/index.js";

/* =========================================================
 * 2. Config —— 所有可调参数集中在这里
 *    调平衡性只需要改这个对象，不用动任何逻辑代码。
 * ========================================================= */

export const Config = {
  VERSION: '1.0.0',

  /* ---------- 物理 ---------- */
  PHYSICS: {
    gravity: 9.8,                 // 重力加速度 (m/s²)
    fixedTimeStep: 1 / 120,       // 物理固定步长 (s)
    maxFrameDelta: 0.1,           // 单帧最大时间增量，防止卡顿后"瞬移"
    airDrag: 0.0026,              // 空气阻力系数（与速度平方成正比）
    slopeFactor: 5 / 7,           // 纯滚动时重力沿坡面分量的比例（实心球为 5/7）
    bounceMinNormalSpeed: 1.2,    // 法向速度低于此值不再弹起，转为滚动
    maxBounces: 5,                // 单次击球最多弹跳次数
    stopSpeed: 0.14,              // 低于此速度开始计时停止
    stopDelay: 0.22,              // 持续多久判定静止
    maxShotTime: 16,              // 单次击球最长模拟时间（兜底，防止极端情况卡死）
    treeRestitution: 0.3,         // 撞树干后的恢复系数
    canopyDrag: 2.4,              // 树冠内的速度衰减率 (1/s)
    canopyPush: 3.0,              // 树冠把球向外推的加速度
    ballRadius: 0.25,             // 球半径（刻意放大，方便小屏看清）
    holeRadius: 0.62,             // 洞杯半径
    holeCaptureSpeed: 5.6,        // 进洞允许的最大速度
    holeRimPull: 7.0              // 洞口对慢球的"吸入"加速度
  },

  /* ---------- 地面类型 ----------
   * rollingDecel : 基础滚动减速度 (m/s²)
   * rollingDrag  : 与速度成正比的附加减速度 (1/s)，让高速球更快停下
   * restitution  : 落地弹跳的恢复系数
   * landingKeep  : 落地瞬间保留的切向速度比例
   * powerFactor  : 在该地面击球的力度折扣
   */
  SURFACES: {
    green:   { label: '果岭', rollingDecel: 1.0,  rollingDrag: 0.22, restitution: 0.42, landingKeep: 0.60, powerFactor: 1.00 },
    fairway: { label: '球道', rollingDecel: 3.0,  rollingDrag: 0.15, restitution: 0.38, landingKeep: 0.75, powerFactor: 1.00 },
    rough:   { label: '长草', rollingDecel: 7.0,  rollingDrag: 0.40, restitution: 0.22, landingKeep: 0.40, powerFactor: 0.92 },
    sand:    { label: '沙坑', rollingDecel: 16.0, rollingDrag: 0.80, restitution: 0.06, landingKeep: 0.15, powerFactor: 0.80 }
  },

  /* ---------- 球杆 ----------
   * maxSpeed : 满力度时的出球速度 (m/s)
   * loftDeg  : 起飞仰角（决定抛物线弧度）
   * rollKeep : 落地后保留的切向速度比例（越小越"咬"住地面）
   */
  CLUBS: [
    { id: 'driver', name: '木杆', code: '1W', maxSpeed: 30, loftDeg: 30, rollKeep: 0.45 },
    { id: 'iron',   name: '铁杆', code: '7I', maxSpeed: 23, loftDeg: 50, rollKeep: 0.30 },
    { id: 'putter', name: '推杆', code: 'PT', maxSpeed: 9.5, loftDeg: 0, rollKeep: 1.00 }
  ],

  /* ---------- 规则 ---------- */
  RULES: {
    penaltyStrokes: 1,            // 落水 / 出界罚杆
    maxStrokesPerHole: 10,        // 单洞杆数上限（达到后直接结束本洞）
    bestStorageKey: 'sunny-golf-3d.best.v1'
  },

  /* ---------- 触控与鼠标输入 ---------- */
  INPUT: {
    shotZoneRatio: 0.56,          // 屏幕底部这一比例的区域为"击球区"
    maxPullRatio: 0.36,           // 满力度所需拖动长度 = 视口高度 × 该比例
    maxPullMinPx: 140,
    maxPullMaxPx: 320,
    minPullRatio: 0.08,           // 拖动长度低于满力度的该比例视为取消
    lookSensitivity: 0.0042,      // 转动视角：弧度 / 像素
    pitchSensitivity: 0.003,      // 俯仰：弧度 / 像素
    keyboardTurnSpeed: 1.3        // 键盘转向：弧度 / 秒
  },

  /* ---------- 相机 ---------- */
  CAMERA: {
    fovLandscape: 55,
    fovPortrait: 70,
    near: 1,
    far: 2200,
    followDistance: 8.2,          // 瞄准时相机到球的距离
    followPitchDefault: 0.3,      // 瞄准时俯仰（弧度）
    followPitchMin: 0.08,
    followPitchMax: 1.05,
    lookAhead: 6,                 // 瞄准时注视点在球前方多远
    flyDistance: 13,              // 飞行跟随距离
    flyHeight: 4.2,               // 飞行时相机离地基础高度
    flyAltitudeRatio: 0.7,        // 相机随球升高的高度比例
    rollDistance: 9.5,
    rollHeight: 3.6,
    holeOrbitDistance: 8.5,
    holeOrbitHeight: 4.6,
    menuOrbitDistance: 30,
    menuOrbitHeight: 12,
    topMinHeight: 42,             // 俯视视角的相机高度范围
    topMaxHeight: 330,
    topMargin: 1.35,              // 俯视时让球和洞同时入画的余量
    positionLambda: 5,            // 位置平滑系数
    lookLambda: 7,                // 注视点平滑系数
    yawLambda: 3.5                // 朝向平滑系数
  },

  /* ---------- 渲染 ---------- */
  RENDER: {
    maxPixelRatio: 2,             // 限制高分屏像素比，保证手机帧率
    fogNear: 190,
    fogFar: 1250,
    sunDirection: [0.55, 0.78, 0.3]   // 指向太阳的方向
  },

  /* ---------- 地形生成 ---------- */
  TERRAIN: {
    cellSize: 1.0,                // 地形网格边长 (m)
    margin: 46,                   // 可打区域外再多生成多远的地形
    edgeBlend: 16,                // 地形边缘下沉过渡带宽度
    edgeY: -2.4,                  // 地形边缘 / 外围地面的高度
    teeFlatRadius: 2.4,
    teeBlend: 4,
    greenBlend: 2.5,
    sandDepth: 0.32,
    waterDepth: 1.5,
    waterLevel: -0.35,
    waterFlatten: 1.7,            // 水池周围压平范围 = 半径 × 该系数
    undulation: [                 // 基础起伏：[振幅, x 频率, z 频率, 相位]
      [0.70, 0.045, 0.038, 0.0],
      [0.26, 0.062, 0.085, 1.7]
    ]
  },

  /* ---------- 场外森林带（出界区的树木） ---------- */
  FOREST: {
    inner: 3.5,                   // 距可打区域边界至少这么远
    outer: 30,                    // 距可打区域边界至多这么远
    spacing: 4.4                  // 平均间距
  },

  /* ---------- 瞄准预览 ---------- */
  PREVIEW: {
    sampleEvery: 3,               // 每隔几个物理步采样一个轨迹点
    maxPoints: 720,
    arcDots: 64,                  // 飞行弹道上的小球数量上限
    rollDots: 56,                 // 落地后滚动路线上的小点数量上限
    arcSpacing: 1.5,              // 弹道点间距 (m)
    rollSpacing: 0.75,            // 滚动点间距 (m)
    dirDots: 26,                  // 方向指示线上的小点数量
    dirSpacing: 0.95,
    showRollPath: true            // 是否预览落地后的滚动路线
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
    cloud: 0xffffff
  },

  /* ---------- 球洞数据 ----------
   * 坐标系：发球台在原点附近，球洞沿 -Z 方向延伸，单位为米。
   * path          : 球道中线折线；距中线 ≤ fairwayWidth 为球道，≤ roughWidth 为长草，再远即出界
   * green         : 果岭（圆形），slopeX / slopeZ 为果岭坡度
   * bunkers/waters: 沙坑 / 水池（圆形）
   * trees         : 场内障碍树；场外森林带由 seed 自动生成
   */
  HOLES: HOLES,

  /* ---------- 成绩名称 ---------- */
  SCORE_TITLES: {
    '-3': '信天翁！', '-2': '老鹰球！', '-1': '小鸟球！', '0': '标准杆',
    '1': '柏忌', '2': '双柏忌', '3': '三柏忌'
  },
  SCORE_TAGS: {
    '-3': '信天翁', '-2': '老鹰', '-1': '小鸟', '0': '标准杆',
    '1': '柏忌', '2': '双柏忌', '3': '三柏忌'
  }
};
