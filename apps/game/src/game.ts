import {
  addEnergy,
  applyHoleResult,
  applyRegionResult,
  type BallMode,
  buyItem,
  type Club,
  clamp,
  useItem as consumeItem,
  DEG,
  damp,
  ENERGY,
  holeEnergy,
  holeKey,
  ITEMS,
  type ItemId,
  lerp,
  MAGNET,
  type PhysicsEvent,
  REWARD,
  rechargeItem,
  type ShotMods,
  SUPER,
  type SurfaceKey,
  shotEnergy,
  totalStars,
  wrapAngle,
  yawTo,
} from "@sunny-golf/core";
import { HOLES } from "@sunny-golf/levels";
import * as THREE from "three";
import { AimGuide } from "./aim";
import { AudioManager } from "./audio";
import { BallPhysics } from "./ball-physics";
import { type CameraContext, CameraController } from "./camera";
import { type ClubContext, ClubModel } from "./club";
import { Confetti } from "./confetti";
import { Config } from "./config";
import { Animals } from "./course/animals";
import { ANIMAL_LABEL, type AnimalKind } from "./course/animals-layout";
import { Decor } from "./course/decor";
import { CourseBuilder, type GameCourse } from "./course/index";
import { Landmarks } from "./course/landmarks";
import { Particles } from "./course/particles";
import { type BurstOptions, Effects } from "./effects";
import { hitStopDuration, slowmoTarget, traumaForHit } from "./feel-core";
import { Haptics } from "./haptics";
import { InputController } from "./input";
import { Items } from "./items";
import { Perf } from "./perf";
import type { QualityTier } from "./perf-core";
import { getProfile, loadProfile, saveProfile } from "./profile";
import { Quality } from "./quality";
import { nextRegion, REGION_COUNT, REGIONS, type RegionDef, regionAt, regionById } from "./regions";
import { SceneManager } from "./scene";
import { applySettings, type GameSettings, loadSettings, saveSettings } from "./settings";
import { SpeedLines } from "./speed-lines";
import { GameState, type GameStateName } from "./state";
import { Trail } from "./trail";
import {
  type AimOverlayData,
  byId,
  type RegionCardData,
  type ScopeData,
  UIManager,
  type WindPillData,
} from "./ui";
import { Wind } from "./wind";

/* =========================================================
 * 13. Game —— 主循环与流程调度
 *     把状态机、物理、相机、输入、UI、音效串起来：
 *       · 每帧：累加器驱动的固定步长物理 → 插值 → 相机 / 特效 / HUD
 *       · 所有流程切换都通过 GameState.go()，状态变化时同步 UI
 * ========================================================= */

/** 已完成球洞的成绩 */
interface ScoreRecord {
  name: string;
  par: number;
  strokes: number;
  holed: boolean;
  /** 本洞拿到的星数 */
  stars: number;
  /** 本洞拿到的金币 */
  coins: number;
}

/** 球洞在球场包里的位置：存档的键是 `${courseId}:${holeIndex}` */
interface HoleMeta {
  courseId: string;
  holeIndex: number;
}

/** 每个球洞的球场 id 与洞序号：取自展开结果里的元数据，与关卡校验看到的是同一份 */
const HOLE_META: readonly HoleMeta[] = HOLES.map((hole) => ({
  courseId: hole.packId,
  holeIndex: hole.packIndex,
}));

/** 蓄力手势的状态 */
interface AimState {
  active: boolean;
  baseYaw: number;
  yaw: number;
  power: number;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  /** 已经过的力度档位（0..4）：上行时跨档才振动 */
  tickTier: number;
}

/** 进洞动画的状态 */
interface HoleAnim {
  t: number;
  fromX: number;
  fromY: number;
  fromZ: number;
}

/** 延时动作 */
interface Timer {
  t: number;
  fn: () => void;
}

/** 反馈层状态快照（调试 / 自动化测试用） */
export interface FeelSnapshot {
  /** 命中停顿剩余时间（秒） */
  hitStop: number;
  /** 时间缩放（慢动作） */
  timeScale: number;
  /** 球杆阶段：0 待机 / 1 后拉 / 2 下挥 / 3 随挥 / 4 淡出 */
  swing: number;
  /** 当前视场角（度） */
  fov: number;
  /** 球杆锚点（接触点）的世界坐标：击球后应留在原地 */
  clubX: number;
  clubY: number;
  clubZ: number;
}

/** 供调试 / 自动化测试读取的状态快照 */
export interface GameSnapshot {
  state: GameStateName;
  /** 地区内的洞序号 1..3 */
  hole: number;
  par: number;
  strokes: number;
  total: number;
  club: string;
  power: number;
  distance: number;
  ball: { x: number; y: number; z: number; mode: BallMode };
  view: "follow" | "top";
  paused: boolean;
  /** 档案里的金币总数 */
  coins: number;
  /** 地区 id（球场包 id） */
  region: string;
  /** 地区名 */
  regionName: string;
  /** 巡回里的洞序号 0..17 */
  tourIndex: number;
}

export const Game = (() => {
  const S = GameState.S;
  const P = Config.PHYSICS;

  // 状态集合：模块级常量数组，isAny() 不再为每次调用分配参数数组
  const MOVING: readonly GameStateName[] = [S.BALL_FLYING, S.BALL_ROLLING];
  const PLAYING: readonly GameStateName[] = [
    S.AIMING,
    S.CHARGING,
    S.BALL_FLYING,
    S.BALL_ROLLING,
    S.PENALTY,
    S.HOLED,
  ];
  const CLUB_SELECTABLE: readonly GameStateName[] = [S.AIMING, S.CHARGING];

  let course!: GameCourse;
  let courseReady = false;
  let holeIndex = 0;
  let strokes = 0; // 本洞已用杆数（含罚杆）
  let scores: (ScoreRecord | undefined)[] = []; // 已完成球洞
  const regionsCompleted = new Set<string>(); // 本轮打完的地区 id
  let roundCounted = false; // 本轮是否已记过轮数（六个地区打完时记一次）
  // 本轮各地区额外的金币（惊扰小动物），下标是地区序号；不计入洞成绩
  const extraByRegion: number[] = new Array(REGION_COUNT).fill(0);
  let clubId = "driver";
  let time = 0;
  let accumulator = 0; // 物理时间累加器
  let paused = false;
  let lastFrameTime = 0;
  let ballHidden = false;
  const holeAnim: HoleAnim = { t: 0, fromX: 0, fromY: 0, fromZ: 0 }; // 进洞动画
  let holeAnimating = false;
  let legacyBest: number | null = null; // 旧版的全局最好成绩（只读，不再写入）
  let holePenalties = 0; // 本洞的罚杆次数
  let holeWaters = 0; // 本洞的落水次数
  let previewDirty = false;
  let frozen = false; // 调试用：冻结主循环，由 advance() 手动推进
  let hudTick = 0;
  let hitStop = 0; // 命中停顿剩余时间（秒）：> 0 时世界冻结
  let timeScale = 1; // 时间缩放：慢动作时 < 1
  let slowmoBudget = 0; // 本杆剩余的慢动作预算（真实秒）
  let swingPhase = 0; // 0 无 / 1 下挥中
  let swingFrames = 0; // 下挥已经过的帧数（至少渲染 2 帧才击球）
  let followPending = false; // 已击球：命中停顿结束后才进入随挥
  let holeEnded = false; // 本洞是否已结束（进洞后不能再重打）
  let shotFromOffGreen = false; // 这一杆是从果岭外击出的（停球时判断「上果岭」）
  const timers: Timer[] = []; // 延时动作：随暂停冻结，随切洞 / 重开清空
  /* ---------- 一杆的修正：超级击球 / 磁力进洞 ---------- */
  // 模块级复用的对象：热路径上传给物理，不分配
  const mods: ShotMods = { powerScale: 1, windScale: 1, magnet: 0 };
  const timerPool: Timer[] = []; // 用完的定时器对象放回这里复用
  const NOOP = (): void => {};
  let timerGeneration = 0;

  const aim: AimState = {
    active: false,
    baseYaw: 0,
    yaw: 0,
    power: 0,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
    tickTier: 0,
  };
  let settings!: GameSettings; // 玩家设置：启动时读取，之后每次切换立即保存
  let shadowsOn = false; // 实时阴影当前是否开着
  let ballPos!: THREE.Vector3;
  let holePos!: THREE.Vector3;
  let rollAxis!: THREE.Vector3; // 延迟到 init() 中创建
  let cameraCtx!: CameraContext;
  /** 球杆姿态的上下文：球心、击球方向与杆型 */
  const clubCtx: ClubContext = { ballX: 0, ballY: 0, ballZ: 0, yaw: 0, putter: false };

  /* ---------- 小工具 ---------- */
  function getClub(): Club {
    for (let i = 0; i < Config.CLUBS.length; i++)
      if (Config.CLUBS[i].id === clubId) return Config.CLUBS[i];
    return Config.CLUBS[0];
  }

  function completedTotal(): number {
    let total = 0;
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      if (s) total += s.strokes;
    }
    return total;
  }

  function totalStrokes(): number {
    return completedTotal() + (scores[holeIndex] ? 0 : strokes);
  }

  /** 本轮（当前这次巡回）的星级合计 */
  function roundStars(): number {
    let sum = 0;
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      if (s) sum += s.stars;
    }
    return sum;
  }

  /** 本轮获得的金币合计（洞成绩 + 惊扰小动物的额外奖励） */
  function roundCoins(): number {
    let sum = 0;
    for (let i = 0; i < extraByRegion.length; i++) sum += extraByRegion[i];
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      if (s) sum += s.coins;
    }
    return sum;
  }

  /** 球下方的地面高度（落水区域取水面） */
  function groundHeightAt(x: number, z: number): number {
    const h = course.heightAt(x, z);
    return course.surfaceAt(x, z) === "water" ? Math.max(h, course.waterLevel) : h;
  }

  /** 延时执行；与游戏时间同步，暂停时不会流逝。定时器对象来自对象池 */
  function after(seconds: number, fn: () => void): void {
    const timer = timerPool.pop() ?? { t: 0, fn: NOOP };
    timer.t = seconds;
    timer.fn = fn;
    timers.push(timer);
  }

  function runTimers(dt: number): void {
    for (let i = 0; i < timers.length; ) {
      const timer = timers[i];
      timer.t -= dt;
      if (timer.t > 0) {
        i++;
        continue;
      }
      timers.splice(i, 1);
      const fn = timer.fn;
      timer.fn = NOOP;
      timerPool.push(timer);
      const generation = timerGeneration;
      fn();
      if (generation !== timerGeneration) return; // 回调里重置了流程，剩余定时器作废
    }
  }

  function clearTimers(): void {
    for (let i = 0; i < timers.length; i++) {
      timers[i].fn = NOOP;
      timerPool.push(timers[i]);
    }
    timers.length = 0;
    timerGeneration++;
  }

  function isPlaying(): boolean {
    return GameState.isAny(PLAYING);
  }

  function scoreTitle(n: number, par: number, holed: boolean): string {
    if (!holed) return "杆数用尽";
    if (n === 1) return "一杆进洞！";
    const diff = n - par;
    if (diff <= -3) return Config.SCORE_TITLES["-3"];
    if (diff >= 4) return "+" + diff + " 杆";
    return Config.SCORE_TITLES[String(diff)];
  }

  function scoreTag(n: number, par: number, holed: boolean): string {
    if (!holed) return "未进洞";
    if (n === 1) return "一杆进洞";
    const diff = n - par;
    if (diff <= -3) return Config.SCORE_TAGS["-3"];
    if (diff >= 4) return "+" + diff;
    return Config.SCORE_TAGS[String(diff)];
  }

  /* ---------- 粒子：复用同一个参数对象，避免每次发射都分配 ---------- */
  const COLORS = {
    hit: [0xffffff, 0xdff3ff],
    tree: [0x3f9c40, 0x6cc24a, 0x2f8f52],
    sand: [0xf3dfa2, 0xe6c98a, 0xfff0c4],
    green: [0x8fe262, 0x6fcf55],
    rough: [0x3f9c40, 0x2d7c3a, 0x6b5334],
    fairway: [0x63c44b, 0x4aab42],
    water: [0xffffff, 0xbfe9ff, 0x6fc8ff],
    ob: [0xff5a4a, 0xffffff],
    hole: [0xff4b4b, 0xffd23f, 0x4fc3ff, 0x8fe262, 0xffffff, 0xff8a3d],
  } as const;

  const burstOpts: BurstOptions = {
    x: 0,
    y: 0,
    z: 0,
    count: 0,
    colors: COLORS.hit,
    speed: 0,
    up: 0,
    spread: 1,
    size: 0,
    life: 0,
    gravity: 9,
    drag: 0.6,
    radius: 0,
  };

  function burstHit(x: number, y: number, z: number, power: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 8 + Math.round(power * 10);
    o.colors = COLORS.hit;
    o.speed = 1.6 + power * 2.4;
    o.up = 1.2;
    o.spread = 1;
    o.size = 0.14;
    o.life = 0.45;
    o.gravity = 5;
    o.drag = 0.6;
    o.radius = 0;
    o.soft = 0;
    Effects.burst(o);
  }

  function burstTree(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 10;
    o.colors = COLORS.tree;
    o.speed = 2.6;
    o.up = 1.5;
    o.spread = 1;
    o.size = 0.22;
    o.life = 0.8;
    o.gravity = 6;
    o.drag = 0.6;
    o.radius = 0;
    o.soft = 0;
    Effects.burst(o);
  }

  function burstGround(
    x: number,
    y: number,
    z: number,
    surface: SurfaceKey,
    strength: number,
  ): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    if (surface === "sand") {
      /* 沙坑：大而柔的沙尘团（柔度 1），低重力、高阻力、寿命 0.9–1.3 秒 */
      o.count = 14 + Math.round(strength * 16);
      o.colors = COLORS.sand;
      o.speed = 2.2 + strength * 2.5;
      o.up = 3 + strength * 3;
      o.spread = 0.9;
      o.size = 0.3;
      o.life = 1.1;
      o.gravity = 6;
      o.drag = 1.6;
      o.radius = 0.3;
      o.soft = 1;
    } else {
      /* 草屑：清晰的小颗粒（柔度 0），数量与速度成正比，寿命短 */
      o.count = 6 + Math.round(strength * 10);
      o.colors =
        surface === "green" ? COLORS.green : surface === "rough" ? COLORS.rough : COLORS.fairway;
      o.speed = 1.6 + strength * 2.5;
      o.up = 2 + strength * 2.5;
      o.spread = 0.8;
      o.size = 0.12;
      o.life = 0.6;
      o.gravity = 11;
      o.drag = 0.6;
      o.radius = 0;
      o.soft = 0;
    }
    Effects.burst(o);
  }

  function burstWater(x: number, y: number, z: number): void {
    const o = burstOpts;
    /* 水柱：柔度 0.6 的大团 */
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 24;
    o.colors = COLORS.water;
    o.speed = 2.4;
    o.up = 8;
    o.spread = 0.55;
    o.size = 0.34;
    o.life = 0.95;
    o.gravity = 13;
    o.drag = 0.6;
    o.radius = 0.4;
    o.soft = 0.6;
    Effects.burst(o);
    /* 水珠：更小、更清晰的颗粒 */
    o.count = 26;
    o.speed = 3.6;
    o.up = 4.5;
    o.spread = 0.9;
    o.size = 0.16;
    o.life = 0.8;
    o.gravity = 13;
    o.drag = 0.7;
    o.radius = 0.6;
    o.soft = 0.25;
    Effects.burst(o);
  }

  function burstOb(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 18;
    o.colors = COLORS.ob;
    o.speed = 3;
    o.up = 3;
    o.spread = 1;
    o.size = 0.22;
    o.life = 0.7;
    o.gravity = 9;
    o.drag = 0.6;
    o.radius = 0;
    o.soft = 0;
    Effects.burst(o);
  }

  function burstHole(x: number, y: number, z: number): void {
    const o = burstOpts;
    o.x = x;
    o.y = y;
    o.z = z;
    o.count = 70;
    o.colors = COLORS.hole;
    o.speed = 4.5;
    o.up = 8;
    o.spread = 0.9;
    o.size = 0.26;
    o.life = 1.5;
    o.gravity = 9;
    o.drag = 0.9;
    o.radius = 0.6;
    o.soft = 0;
    Effects.burst(o);
  }

  /**
   * 读旧版的全局最好成绩。
   * 这个键只读不写：地区巡回的成绩记在档案的 bestByRegion 里，
   * 旧成绩原样保留，地区选择屏底部还会把它显示出来。
   */
  function loadBest(): void {
    try {
      const raw = window.localStorage.getItem(Config.RULES.bestStorageKey);
      const n = parseInt(raw ?? "", 10);
      if (n > 0) legacyBest = n;
    } catch {
      /* 隐私模式等场景下 localStorage 不可用，忽略 */
    }
  }

  /* =========================================================
   * 初始化
   * ========================================================= */
  function init(): void {
    ballPos = new THREE.Vector3();
    holePos = new THREE.Vector3();
    rollAxis = new THREE.Vector3();

    const canvas = byId<HTMLCanvasElement>("scene");
    SceneManager.init(canvas);
    Effects.init(SceneManager.scene);
    Effects.resize(SceneManager.renderer.domElement.height, SceneManager.camera.fov);
    Trail.init(SceneManager.scene);
    SpeedLines.init(SceneManager.scene);
    Confetti.init(SceneManager.scene);
    Wind.init(SceneManager.scene);
    AimGuide.init(SceneManager.scene);
    CameraController.init(SceneManager.camera);
    ClubModel.init(SceneManager.scene);
    ClubModel.setClub(clubId);
    // 小动物被惊扰时由这里发金币与音效
    Animals.setHandler(onAnimalStartle);
    // 设置先读：画质档位从设置里取（地址栏覆盖仍然优先）
    settings = loadSettings();
    Quality.init(settings.quality); // 画质档位：读取设备能力与地址栏参数，初始化渲染管线

    UIManager.bind({
      onStart: startGame,
      onNext: nextHole,
      onRestart: restart,
      onResume: () => {
        setPaused(false);
      },
      onPause: () => {
        setPaused(true);
      },
      onHelp: () => {
        UIManager.setScreen("help", true);
      },
      onHelpClose: () => {
        UIManager.setScreen("help", false);
      },
      onClub: selectClub,
      onToggleView: toggleView,
      onToggleSound: toggleSound,
      onToggleVibration: toggleVibration,
      onToggleShake: toggleShake,
      onTogglePreviewWind: togglePreviewWind,
      onSetQuality: setQualityTier,
      onToggleSuper: toggleSuper,
      onUseItem: useItemById,
      onBuyItem: buyItemById,
      onRechargeItem: rechargeItemById,
      onRegionPick: pickRegion,
      onRegionNext: regionNext,
      onRegionSelect: backToRegionSelect,
      onStartMenu: backToStartMenu,
      onRestartTour: restartTour,
    });

    // 把设置应用到音效、振动与镜头震动
    applySettings(settings);
    // 画质档位：暂停面板里的控件跟着设置走
    UIManager.setQualityTier(settings.quality);
    // 预览是否计入风：默认开
    UIManager.setPreviewWind(settings.previewWind);
    BallPhysics.setPreviewWind(settings.previewWind);

    InputController.init(canvas, {
      canAim: () => !paused && GameState.is(S.AIMING),
      canLook: () => !paused && GameState.is(S.AIMING),
      onAimStart: aimStart,
      onAimMove: aimMove,
      onAimEnd: aimEnd,
      onAimCancel: aimCancel,
      onLook: (dx, dy) => {
        CameraController.rotate(dx, dy);
      },
      onKey: onKey,
    });

    GameState.onChange(onStateChange);
    loadBest();
    UIManager.setLegacyBest(legacyBest);
    // 档案：启动时读一次，金币与累计星数送到界面
    const profile = loadProfile();
    UIManager.setCoins(profile.coins);
    UIManager.setTotalStars(totalStars(profile));
    const firstCourse = loadHole(0);
    cameraCtx = {
      state: GameState.current,
      ball: ballPos,
      hole: holePos,
      course: firstCourse,
      groundY: 0,
      vx: 0,
      vz: 0,
      power: 0,
    };
    GameState.go(S.MENU);
    UIManager.setScreen("start", true);

    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) setPaused(true); // 切到后台自动暂停
    });

    lastFrameTime = performance.now();
    requestAnimationFrame(frame);
  }

  function onResize(): void {
    InputController.cancelAll(); // 坐标基准变了，先结束进行中的手势
    SceneManager.resize();
  }

  /**
   * 切换画质档位：存进设置并立即生效。
   * 画质本身（Quality）不写设置，写存档的是这里。
   */
  function setQualityTier(tier: QualityTier): void {
    settings.quality = tier;
    saveSettings(settings);
    Quality.setTier(tier);
    UIManager.setQualityTier(tier);
  }

  function onStateChange(next: GameStateName): void {
    UIManager.setClubEnabled(next === S.AIMING || next === S.CHARGING);
    // 道具栏只在瞄准与蓄力时可操作：球在动的时候不能改下一杆
    UIManager.setGearEnabled(next === S.AIMING || next === S.CHARGING);
    if (next !== S.CHARGING) UIManager.setAimOverlay(null);
  }

  /* =========================================================
   * 主循环：requestAnimationFrame + delta time
   * ========================================================= */
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const rawMs = now - lastFrameTime;
    // 限制单帧时间增量：卡顿或切回前台时不会让物理"瞬移"
    const dt = Math.min(Math.max(rawMs / 1000, 0), P.maxFrameDelta);
    lastFrameTime = now;
    if (frozen || paused) return;
    update(dt);
    SceneManager.render();
    Quality.frame(rawMs); // 自动降档（用未夹取的帧时间）
    Perf.frame(rawMs); // 帧率浮层
  }

  /**
   * 每帧推进。两种时间：
   *   · realDt 真实帧时间：镜头、球杆动画、冲击环；
   *   · simDt 游戏时间：物理累加器、time、runTimers、球的表现、粒子、旗面与云。
   * 命中停顿期间 simDt = 0：世界冻结但继续渲染。
   */
  function update(dt: number): void {
    const realDt = dt;
    if (hitStop > 0) hitStop = Math.max(0, hitStop - realDt);
    // 慢动作：按真实时间平滑（只缩放 simDt，物理步长不变）
    updateTimeScale(realDt);
    const simDt = hitStop > 0 ? 0 : realDt * timeScale;
    // 停顿结束的这一帧：球杆从接触姿态进入随挥
    if (hitStop === 0 && followPending) {
      followPending = false;
      ClubModel.startFollowThrough();
    }
    time += simDt;
    runTimers(simDt);

    // 键盘转向（仅瞄准阶段）
    const turn = InputController.getTurnAxis();
    if (turn !== 0 && GameState.is(S.AIMING)) {
      CameraController.rotateByAngle(turn * Config.INPUT.keyboardTurnSpeed * realDt);
    }

    // 物理：固定步长 + 累加器，与渲染帧率解耦
    if (GameState.isAny(MOVING)) {
      accumulator += simDt;
      let steps = 0;
      while (accumulator >= P.fixedTimeStep && steps < 12) {
        BallPhysics.step(P.fixedTimeStep);
        accumulator -= P.fixedTimeStep;
        steps++;
        handlePhysicsEvents();
        if (!GameState.isAny(MOVING)) {
          accumulator = 0;
          break;
        }
        syncBallState();
      }
      if (steps >= 12) accumulator = 0;
    }

    // 渲染插值：当前帧落在上一步与这一步之间
    const alpha = clamp(accumulator / P.fixedTimeStep, 0, 1);
    BallPhysics.getRenderPosition(alpha, ballPos);

    updateBallView(simDt);
    updateAim(realDt);

    // 小动物：球速够快又靠近某只动物时惊扰它（动物不参与物理）
    const ballBody = BallPhysics.ball;
    Animals.update(
      simDt,
      time,
      ballBody.x,
      ballBody.y,
      ballBody.z,
      Math.hypot(ballBody.vx, ballBody.vy, ballBody.vz),
    );

    // 球杆：后拉 → 下挥 → 随挥；到达接触点时给出球初速度。
    // 只在蓄力与下挥时锚定球的当前位置；击球后球杆留在接触位置，不跟着球飞。
    if (GameState.is(S.CHARGING)) {
      clubCtx.ballX = BallPhysics.ball.x;
      clubCtx.ballY = BallPhysics.ball.y;
      clubCtx.ballZ = BallPhysics.ball.z;
      clubCtx.yaw = aim.yaw;
      clubCtx.putter = clubId === "putter";
    }
    ClubModel.update(realDt, clubCtx);
    if (swingPhase === 1) {
      swingFrames++;
      // 下挥时长到、且至少渲染 2 帧，才真正击球
      if (ClubModel.contact && swingFrames >= 2) {
        swingPhase = 0;
        hit();
      }
    }

    cameraCtx.state = GameState.current;
    cameraCtx.groundY = groundHeightAt(ballPos.x, ballPos.z);
    cameraCtx.vx = BallPhysics.ball.vx;
    cameraCtx.vz = BallPhysics.ball.vz;
    // 蓄力时镜头后拉并拉宽视场角
    cameraCtx.power = GameState.is(S.CHARGING) ? aim.power : 0;
    CameraController.update(realDt, cameraCtx);
    updateWindPill();

    const topView = CameraController.mode === "top" && GameState.current !== S.MENU;
    AimGuide.setTopMarkers(topView, ballPos, holePos, CameraController.topHeight);
    AimGuide.update(simDt, time, clamp(CameraController.heightAboveFocus / 45, 1, 5));

    Effects.update(simDt, realDt, SceneManager.camera, SceneManager.renderer.domElement.height);
    updateDynamicEffects(simDt);
    course.update(simDt, time);
    SceneManager.update(simDt);
    if (hudTick++ % 4 === 0) UIManager.setDistance(BallPhysics.distanceToHole());
  }

  /**
   * 慢动作：目标倍率由 slowmoTarget 决定，按真实时间平滑。
   *   · 只缩放 simDt，物理步长仍是 1/120 秒，所以结果与帧率、缩放无关；
   *   · 每杆最多 2.4 秒真实时间，预算在 hit() 里重置；
   *   · 进洞（holed 事件）立即回到 1。
   */
  function updateTimeScale(realDt: number): void {
    let target = 1;
    if (slowmoBudget > 0 && GameState.isAny(MOVING)) {
      const b = BallPhysics.ball;
      const dist = BallPhysics.distanceToHole();
      if (dist < Config.FEEL.slowmoDist) {
        const speed = Math.hypot(b.vx, b.vz);
        const onGreen = course.surfaceAt(b.x, b.z) === "green";
        target = slowmoTarget(dist, speed, onGreen, slowmoBudget);
      }
    }
    if (target < 1) slowmoBudget = Math.max(0, slowmoBudget - realDt);
    timeScale = damp(timeScale, target, Config.FEEL.slowmoLambda, realDt);
  }

  /** 动态效果：飞行拖尾、速度线、彩带与风粒子（都走游戏时间） */
  function updateDynamicEffects(simDt: number): void {
    const b = BallPhysics.ball;
    const airborne = b.mode === "air";
    Trail.update(simDt, SceneManager.camera, ballPos.x, ballPos.y, ballPos.z, airborne);
    SpeedLines.update(
      simDt,
      SceneManager.camera,
      ballPos.x,
      ballPos.y,
      ballPos.z,
      b.vx,
      b.vy,
      b.vz,
      airborne,
    );
    Confetti.update(simDt);
    // 风粒子只在开局后显示：菜单画面必须逐像素不变；盒子以镜头注视点为中心
    // 地区选择屏只是盖在菜单画面上的界面，同样按菜单处理
    const inMenu = GameState.current === S.MENU || GameState.current === S.REGION_SELECT;
    Wind.setPlaying(!inMenu);
    // 小动物同理：菜单状态既不显示也不更新
    Animals.setPlaying(!inMenu);
    // 点缀物（草丛、花、灌木）同理：菜单画面必须逐像素不变
    Decor.setPlaying(!inMenu);
    // 地标与环境粒子同理：菜单状态既不显示也不更新
    Landmarks.setPlaying(!inMenu);
    Particles.setPlaying(!inMenu);
    // 实时阴影：只有「高」档开，且只在对局中开（菜单状态永远关）
    const shadows = Quality.shadows && !inMenu;
    if (shadows !== shadowsOn) {
      shadowsOn = shadows;
      SceneManager.setShadows(shadows);
      // 实时阴影开着时，假树影让位（两者重叠会发黑）
      CourseBuilder.setTreeShadowsVisible(!shadows);
    }
    Wind.update(
      simDt,
      SceneManager.camera,
      SceneManager.renderer.domElement.height,
      CameraController.lookX,
      CameraController.lookY,
      CameraController.lookZ,
    );
    // 环境粒子：盒子跟着注视点移动，数量按画质预算
    Particles.update(
      simDt,
      time,
      CameraController.lookX,
      CameraController.lookY,
      CameraController.lookZ,
    );
  }

  /* ---------- 球的表现：位置、滚动旋转、贴地阴影 ---------- */
  function updateBallView(dt: number): void {
    const mesh = SceneManager.ballMesh;
    const shadow = SceneManager.ballShadow;
    const R = P.ballRadius;

    if (holeAnimating) {
      // 进洞：滑向洞心并下沉
      holeAnim.t += dt;
      const k = Math.min(1, holeAnim.t / 0.55);
      const eased = k * k * (3 - 2 * k);
      ballPos.set(
        lerp(holeAnim.fromX, course.hole.x, eased),
        lerp(holeAnim.fromY, course.hole.y - R * 1.7, eased),
        lerp(holeAnim.fromZ, course.hole.z, eased),
      );
      mesh.scale.setScalar(1 - 0.3 * eased);
      if (k >= 1) {
        holeAnimating = false;
        ballHidden = true;
      }
    }

    if (ballHidden) {
      SceneManager.setBallVisible(false);
      return;
    }
    SceneManager.setBallVisible(true);
    mesh.position.copy(ballPos);

    // 滚动旋转：角速度 = 速度 / 半径，转轴 = 运动方向 × 竖直方向
    const vx = BallPhysics.ball.vx,
      vz = BallPhysics.ball.vz;
    const speed = Math.hypot(vx, vz);
    if (speed > 0.05) {
      rollAxis.set(vz, 0, -vx).normalize();
      mesh.rotateOnWorldAxis(rollAxis, (speed * dt) / R);
    }

    // 阴影：球越高，影子越大越淡
    const ground = groundHeightAt(ballPos.x, ballPos.z);
    const altitude = Math.max(0, ballPos.y - R - ground);
    shadow.position.set(ballPos.x, ground + 0.05, ballPos.z);
    shadow.scale.setScalar(R * (1.35 + altitude * 0.07));
    shadow.material.opacity = clamp(0.5 - altitude * 0.014, 0.12, 0.5);
  }

  /* ---------- 瞄准预览 ---------- */
  function updateAim(realDt: number): void {
    const st = GameState.current;
    // 预览与真实击球用同一组 mods：超级击球与磁力在预览里也一样
    syncMods();
    // 瞄准镜：分帧搜索建议力度（评估会改写预览缓冲，所以评估过的那一帧要重算预览）
    if (updateScope(realDt)) previewDirty = true;
    if (st === S.AIMING) {
      AimGuide.showDirection(ballPos, CameraController.baseYaw);
      publishScope();
      return;
    }
    if (st !== S.CHARGING || !aim.active || !previewDirty) {
      publishScope();
      return;
    }
    previewDirty = false;
    const club = getClub();
    // 预览按设置决定是否计入风；真实击球始终受风影响
    BallPhysics.setPreviewWind(settings.previewWind);
    const preview = BallPhysics.simulate(aim.yaw, aim.power, club, mods);
    AimGuide.showPreview(ballPos, aim.yaw, preview, club);
    publishScope();
  }

  /* ---------- 瞄准镜：到洞建议力度 ---------- */
  // 搜索分帧进行：每帧最多评估一个力度（一次 simulate），热路径零分配
  let scopePower = 0;
  let scopeLandX = 0;
  let scopeLandZ = 0;
  let scopeHasResult = false;
  let scopeYaw = 0;
  let scopeClubId = "";
  let scopeCooldown = 0;
  let scopeShownPower = -2;
  let scopeShownX = 0;
  let scopeShownZ = 0;
  const scopeData: ScopeData = { power: -1, on: false };
  /** 粗扫的力度点：找到「没到洞 → 到了洞」的括号后用割线细化 */
  const SCOPE_COARSE: readonly number[] = [0.08, 0.28, 0.48, 0.68, 0.88];
  /** 一次搜索最多评估的力度数：5 粗扫 + 1 边界 + 3 细化 + 1 取中 */
  const SCOPE_MAX = 10;
  const scopeEvalPow = new Float64Array(SCOPE_MAX);
  const scopeEvalAlong = new Float64Array(SCOPE_MAX); // 沿出球方向的误差：负数没到洞，正数过了洞
  const scopeEvalScore = new Float64Array(SCOPE_MAX); // 罚杆记 Infinity，进洞记 0，否则是离洞距离
  const scopeEvalRaw = new Float64Array(SCOPE_MAX); // 停球点离洞的实际距离（全是罚杆时兜底）
  const scopeEvalX = new Float64Array(SCOPE_MAX);
  const scopeEvalZ = new Float64Array(SCOPE_MAX);
  const scopeEvalHoled = new Uint8Array(SCOPE_MAX);
  let scopeCount = 0;
  let scopeHoledCount = 0;
  let scopeHoledMin = 0;
  let scopeHoledMax = 0;
  /** 搜索阶段：0 空闲 / 1 粗扫 / 2 细化 / 3 边界试探 / 4 进洞区间取中 / 5 收尾 */
  let scopeStage = 0;
  let scopeIdx = 0;
  let scopeLoP = 0;
  let scopeLoS = 0;
  let scopeHiP = 0;
  let scopeHiS = 0;
  let scopeHiHoled = 0;
  let scopeEdge = 0;

  /** 把待发的道具状态写进 mods：预览与真实击球用同一组参数 */
  function syncMods(): void {
    const superOn = Items.superReady();
    mods.powerScale = superOn ? SUPER.powerScale : 1;
    mods.windScale = superOn ? SUPER.windScale : 1;
    mods.magnet = Items.magnetReady() ? 1 : 0;
  }

  /** 这一杆到了洞没有：进洞，或者停球点已经越过洞 */
  function scopeReached(i: number): boolean {
    return scopeEvalHoled[i] === 1 || scopeEvalAlong[i] >= 0;
  }

  /**
   * 评估一个力度并记进结果表，返回这一杆沿出球方向的误差
   * （负数没到洞，正数过了洞）。
   */
  function scopeEval(power: number): number {
    // 建议必须与真实击球一致：搜索时强制计入风（预览开关只管瞄准弧线）
    BallPhysics.setPreviewWind(true);
    const pv = BallPhysics.simulate(scopeYaw, power, getClub(), mods);
    const hole = course.hole;
    const dx = pv.x - hole.x;
    const dz = pv.z - hole.z;
    const holed = pv.result === "holed";
    const penalty = pv.result === "water" || pv.result === "ob";
    const i = scopeCount;
    if (i < SCOPE_MAX) {
      scopeEvalPow[i] = power;
      scopeEvalAlong[i] = dx * Math.sin(scopeYaw) - dz * Math.cos(scopeYaw);
      scopeEvalRaw[i] = Math.hypot(dx, dz);
      scopeEvalScore[i] = penalty ? Infinity : holed ? 0 : scopeEvalRaw[i];
      scopeEvalHoled[i] = holed ? 1 : 0;
      // 有飞行段就标落点，纯滚动（推杆）就标停球点
      const li = pv.landingIndex;
      if (li >= 0) {
        scopeEvalX[i] = pv.points[li * 3];
        scopeEvalZ[i] = pv.points[li * 3 + 2];
      } else {
        scopeEvalX[i] = pv.x;
        scopeEvalZ[i] = pv.z;
      }
      scopeCount = i + 1;
    }
    if (holed) {
      if (scopeHoledCount === 0) {
        scopeHoledMin = power;
        scopeHoledMax = power;
      } else {
        if (power < scopeHoledMin) scopeHoledMin = power;
        if (power > scopeHoledMax) scopeHoledMax = power;
      }
      scopeHoledCount++;
    }
    return scopeEvalAlong[i];
  }

  /** 开始一次搜索：清空结果表，从粗扫开始。keepOld 为真时旧建议先留着 */
  function scopeStart(yaw: number, keepOld: boolean): void {
    scopeYaw = yaw;
    scopeStage = 1;
    scopeIdx = 0;
    scopeCount = 0;
    scopeHoledCount = 0;
    scopeCooldown = Config.ITEMS.scopeInterval;
    if (!keepOld) scopeHasResult = false;
  }

  /** 接上括号：第 lo 个点没到洞，第 hi 个点到了洞 */
  function scopeSetBracket(lo: number, hi: number): void {
    scopeLoP = scopeEvalPow[lo];
    scopeLoS = scopeEvalAlong[lo];
    scopeHiP = scopeEvalPow[hi];
    scopeHiS = scopeEvalAlong[hi];
    scopeHiHoled = scopeEvalHoled[hi];
    scopeStage = 2;
    scopeIdx = 0;
  }

  /**
   * 搜索的一步：评估一个力度。返回 true 表示这一步评估过
   * （评估会改写预览缓冲，所以这一帧的预览要跟着重算）。
   */
  function scopeStep(): boolean {
    if (scopeStage === 1) {
      scopeEval(SCOPE_COARSE[scopeIdx]);
      scopeIdx++;
      if (scopeIdx < SCOPE_COARSE.length) return true;
      // 粗扫结束：找「没到洞 → 到了洞」的一对相邻点
      for (let i = 0; i < scopeCount - 1; i++) {
        if (!scopeReached(i) && scopeReached(i + 1)) {
          scopeSetBracket(i, i + 1);
          return true;
        }
      }
      // 没有括号：最远一档也到不了洞就试满力，最近一档也过了洞就试更轻
      if (!scopeReached(scopeCount - 1)) {
        scopeEdge = 1;
        scopeStage = 3;
      } else if (scopeReached(0)) {
        scopeEdge = 0.02;
        scopeStage = 3;
      } else {
        scopeStage = 5;
      }
      return true;
    }
    if (scopeStage === 2) {
      // 细化：上界已经进洞时二分（进洞点说不出「过了多少」），否则按割线插值
      let power = (scopeLoP + scopeHiP) / 2;
      if (scopeHiHoled === 0) {
        const c = scopeLoP + ((scopeHiP - scopeLoP) * -scopeLoS) / (scopeHiS - scopeLoS);
        if (c > scopeLoP && c < scopeHiP) power = c;
      }
      const i = scopeCount;
      scopeEval(power);
      if (scopeReached(i)) {
        scopeHiP = scopeEvalPow[i];
        scopeHiS = scopeEvalAlong[i];
        scopeHiHoled = scopeEvalHoled[i];
      } else {
        scopeLoP = scopeEvalPow[i];
        scopeLoS = scopeEvalAlong[i];
      }
      scopeIdx++;
      if (scopeIdx < 3) return true;
      scopeStage = scopeHoledCount > 0 ? 4 : 5;
      return true;
    }
    if (scopeStage === 3) {
      const i = scopeCount;
      scopeEval(scopeEdge);
      // 边界试探出了过渡：把边界与相邻的粗扫点接成新的括号继续细化
      if (scopeEdge === 1 && scopeReached(i)) scopeSetBracket(i - 1, i);
      else if (scopeEdge !== 1 && !scopeReached(i)) scopeSetBracket(i, 0);
      else scopeStage = 5;
      return true;
    }
    if (scopeStage === 4) {
      // 进洞区间的中点：最稳的一杆
      const mid = (scopeHoledMin + scopeHoledMax) / 2;
      let seen = false;
      for (let i = 0; i < scopeCount; i++) {
        if (Math.abs(scopeEvalPow[i] - mid) < 1e-9) seen = true;
      }
      if (!seen) scopeEval(mid);
      scopeStage = 5;
      return true;
    }
    scopeFinish();
    scopeStage = 0;
    return false;
  }

  /** 搜索结束：选出最好的一杆。进洞优先（取进洞区间的中点），否则离洞最近且不罚杆 */
  function scopeFinish(): void {
    let best = -1;
    if (scopeHoledCount > 0) {
      const mid = (scopeHoledMin + scopeHoledMax) / 2;
      let gap = Infinity;
      for (let i = 0; i < scopeCount; i++) {
        if (scopeEvalHoled[i] === 0) continue;
        const g = Math.abs(scopeEvalPow[i] - mid);
        if (g < gap) {
          gap = g;
          best = i;
        }
      }
    } else {
      let score = Infinity;
      for (let i = 0; i < scopeCount; i++) {
        if (scopeEvalScore[i] < score) {
          score = scopeEvalScore[i];
          best = i;
        }
      }
      if (best < 0) {
        // 每一档都罚杆：退而求其次，取离洞最近的
        let raw = Infinity;
        for (let i = 0; i < scopeCount; i++) {
          if (scopeEvalRaw[i] < raw) {
            raw = scopeEvalRaw[i];
            best = i;
          }
        }
      }
    }
    if (best < 0) return;
    scopePower = scopeEvalPow[best];
    scopeLandX = scopeEvalX[best];
    scopeLandZ = scopeEvalZ[best];
    scopeHasResult = true;
  }

  /**
   * 瞄准镜的重算时机：球杆变化、球位变化或刚激活时立刻重新搜索；
   * 视角转动超过阈值时，两次搜索之间至少隔 0.2 秒。
   * 搜索每帧只评估一个力度，所以不会卡帧。返回 true 表示这一帧评估过。
   */
  function updateScope(realDt: number): boolean {
    if (scopeCooldown > 0) scopeCooldown = Math.max(0, scopeCooldown - realDt);
    if (!Items.scopeOn()) {
      scopeStage = 0;
      return false;
    }
    if (!GameState.is(S.AIMING) && !GameState.is(S.CHARGING)) {
      // 球在动或本洞已结束：搜索作废
      scopeStage = 0;
      scopeHasResult = false;
      return false;
    }
    const yaw = aim.active ? aim.yaw : CameraController.baseYaw;
    const club = getClub();
    if (club.id !== scopeClubId) {
      // 切球杆、换位置或刚激活：旧建议作废，立刻重新搜索
      scopeClubId = club.id;
      scopeStart(yaw, false);
    } else if (
      scopeStage === 0 &&
      scopeCooldown <= 0 &&
      Math.abs(wrapAngle(yaw - scopeYaw)) > Config.ITEMS.scopeYawEpsilonDeg * DEG
    ) {
      // 转视角：旧建议先留着，新结果出来再换
      scopeStart(yaw, true);
    }
    if (scopeStage === 0) return false;
    return scopeStep();
  }

  /** 把瞄准镜的建议力度发给刻度环与场景（只在瞄准与蓄力时显示） */
  function publishScope(): void {
    const aiming = GameState.is(S.AIMING) || GameState.is(S.CHARGING);
    const on = Items.scopeOn() && scopeHasResult && aiming;
    const power = on ? scopePower : -1;
    if (
      power === scopeShownPower &&
      (!on || (scopeLandX === scopeShownX && scopeLandZ === scopeShownZ))
    ) {
      return;
    }
    scopeShownPower = power;
    scopeShownX = scopeLandX;
    scopeShownZ = scopeLandZ;
    scopeData.power = power;
    scopeData.on = on;
    UIManager.setScope(scopeData);
    if (on) {
      const y = course.heightAt(scopeLandX, scopeLandZ) + P.ballRadius;
      AimGuide.showScopePreview(scopeLandX, y, scopeLandZ);
    } else {
      AimGuide.hideScopePreview();
    }
  }

  /* ---------- HUD 风标 ---------- */
  // 复用的数据对象：只有风或相机朝向变化超过阈值才发布，主循环零分配
  const windPill: WindPillData = { angle: 0, speed: 0, visible: false };
  let windPillAngle = 0;
  let windPillSpeed = -1;
  let windPillVisible = false;
  let windPillReady = false;

  /**
   * 风向标：箭头相对当前视角旋转（风向角 − 相机朝向）。
   * 风或相机朝向变化超过 0.5° 才发布一次，菜单状态不显示。
   */
  function updateWindPill(): void {
    const w = course.wind;
    const speed = Math.hypot(w.x, w.z);
    const visible = GameState.current !== S.MENU;
    // 风的方位角：航向角约定（0 = -Z，增大向右）
    const windYaw = speed > 0 ? Math.atan2(w.x, -w.z) : 0;
    const angle = wrapAngle(windYaw - CameraController.baseYaw);
    if (
      windPillReady &&
      visible === windPillVisible &&
      Math.abs(speed - windPillSpeed) < 0.05 &&
      Math.abs(wrapAngle(angle - windPillAngle)) <= Config.WIND.publishEpsilonDeg * DEG
    ) {
      return;
    }
    windPillReady = true;
    windPillVisible = visible;
    windPillSpeed = speed;
    windPillAngle = angle;
    windPill.angle = angle;
    windPill.speed = speed;
    windPill.visible = visible;
    UIManager.setWind(windPill);
  }

  /* =========================================================
   * 流程：开局 / 切洞 / 每一杆
   * ========================================================= */

  /** 生成并切换到第 index 个球洞，球放到发球台 */
  function loadHole(index: number): GameCourse {
    holeIndex = index;
    strokes = 0;
    holePenalties = 0;
    holeWaters = 0;
    holeEnded = false;
    // 新的一洞：待发的道具与重打快照全部作废
    Items.clear();
    scopeHasResult = false;
    scopeShownPower = -2;
    scopeStage = 0;
    scopeClubId = "";
    clearTimers();
    accumulator = 0;
    holeAnimating = false;
    ballHidden = false;
    // 切洞时取消未完成的下挥，收起球杆
    hitStop = 0;
    swingPhase = 0;
    followPending = false;
    ClubModel.reset();
    // 清空动态特效：切洞后不能留着上一洞的拖尾、速度线、彩带与风粒子
    timeScale = 1;
    slowmoBudget = 0;
    Trail.clear();
    SpeedLines.clear();
    Confetti.clear();
    Wind.clear();

    if (courseReady) course.dispose();
    course = CourseBuilder.build(HOLES[index], index, HOLES[index].packId);
    courseReady = true;
    // 风粒子跟随本洞的真实风矢量
    Wind.set(course.wind.x, course.wind.z);
    if (cameraCtx) cameraCtx.course = course;
    SceneManager.setCourse(course);
    BallPhysics.setCourse(course);
    AimGuide.setCourse(course);
    BallPhysics.place(course.tee.x, course.tee.z);
    SceneManager.ballMesh.scale.setScalar(1);

    holePos.set(course.hole.x, course.hole.y, course.hole.z);
    CameraController.alignTo(
      yawTo(course.hole.x - course.tee.x, course.hole.z - course.tee.z),
      true,
    );
    CameraController.snap();

    const region = regionAt(index);
    UIManager.setHoleInfo(region.name, index - region.startHole + 1, course.def.par);
    UIManager.setStrokes(0, totalStrokes());
    UIManager.setPower(0);
    syncGear();
    return course;
  }

  /* =========================================================
   * 地区巡回：菜单 → 地区选择 → 一个地区三洞 → 地区总结算
   * ========================================================= */

  /** 地区清单（界面用）：星数与最好成绩都来自档案 */
  function regionCards(): RegionCardData[] {
    const profile = getProfile();
    const best = profile.bestByRegion ?? {};
    const out: RegionCardData[] = [];
    for (let i = 0; i < REGIONS.length; i++) {
      const region = REGIONS[i];
      let stars = 0;
      for (let j = 0; j < region.holeCount; j++) {
        const rec = profile.holes[holeKey(region.id, j)];
        if (rec) stars += rec.stars;
      }
      const b = best[region.id];
      out.push({
        id: region.id,
        name: region.name,
        holeCount: region.holeCount,
        stars: stars,
        best: typeof b === "number" ? b : null,
        color: region.color,
      });
    }
    return out;
  }

  /** 把最新的地区成绩送到界面 */
  function refreshRegionCards(): void {
    UIManager.setRegions(regionCards());
  }

  /** 打开地区选择屏（从菜单进来） */
  function openRegionSelect(): void {
    if (!GameState.go(S.REGION_SELECT)) return;
    UIManager.setScreen("start", false);
    UIManager.setScreen("hole", false);
    UIManager.setScreen("summary", false);
    UIManager.setScreen("regionSummary", false);
    UIManager.setScreen("regionSelect", true);
    UIManager.setHudVisible(false);
    refreshRegionCards();
  }

  /** 回到地区选择屏（地区结算里点「回到地区选择」） */
  function backToRegionSelect(): void {
    if (!GameState.go(S.REGION_SELECT)) return;
    UIManager.setScreen("summary", false);
    UIManager.setScreen("regionSummary", false);
    UIManager.setScreen("regionSelect", true);
    UIManager.setHudVisible(false);
    refreshRegionCards();
  }

  /** 回到开始界面 */
  function backToStartMenu(): void {
    if (!GameState.go(S.MENU)) return;
    UIManager.setScreen("regionSelect", false);
    UIManager.setScreen("start", true);
    UIManager.setHudVisible(false);
  }

  /** 选一个地区开始打 */
  function pickRegion(id: string): void {
    const region = regionById(id);
    if (!region) return;
    startRegion(region);
  }

  /** 进入一个地区：从该地区的第一洞开始 */
  function startRegion(region: RegionDef): void {
    UIManager.setScreen("regionSelect", false);
    UIManager.setScreen("regionSummary", false);
    UIManager.setScreen("summary", false);
    UIManager.setHudVisible(true);
    loadHole(region.startHole);
    beginTurn(); // 里面会迁移到 aiming
    UIManager.toast(
      region.name + " · 第 1 洞",
      course.def.name + " · 标准杆 " + course.def.par,
      "info",
      2400,
    );
  }

  /** 开始挥杆：先进入地区选择屏 */
  function startGame(): void {
    AudioManager.unlock();
    scores = [];
    extraByRegion.fill(0);
    regionsCompleted.clear();
    roundCounted = false;
    openRegionSelect();
  }

  /** 暂停面板的「重新开始」：重打当前地区（从该地区第一洞开始） */
  function restart(): void {
    const region = regionAt(holeIndex);
    // 合法迁移：对局中的状态 → nextHole（切洞）→ aiming
    if (!GameState.go(S.NEXT_HOLE)) return;
    InputController.cancelAll();
    paused = false;
    UIManager.setScreen("pause", false);
    UIManager.setScreen("help", false);
    UIManager.setScreen("hole", false);
    UIManager.setScreen("summary", false);
    UIManager.setScreen("regionSummary", false);
    UIManager.setScreen("start", false);
    UIManager.setScreen("regionSelect", false);
    UIManager.hideToast();
    UIManager.setHudVisible(true);
    // 重打当前地区：本地区三洞的成绩清掉，从第一洞重来
    for (let i = 0; i < region.holeCount; i++) scores[region.startHole + i] = undefined;
    regionsCompleted.delete(region.id);
    // 只清本地区的小动物金币：别的地区本轮已经拿到的不能跟着丢
    extraByRegion[region.index] = 0;
    Items.clear();
    loadHole(region.startHole); // loadHole 内部会清空定时器
    beginTurn();
    UIManager.toast("重新开始", region.name + " · 第 1 洞", "info", 2400);
  }

  /** 总成绩页的「再打一轮」：清空本轮，从第一个地区重新开始 */
  function restartTour(): void {
    if (!GameState.is(S.GAME_OVER)) return;
    scores = [];
    extraByRegion.fill(0);
    regionsCompleted.clear();
    roundCounted = false;
    UIManager.setScreen("summary", false);
    UIManager.setScreen("regionSummary", false);
    startRegion(REGIONS[0]);
  }

  /** 根据距离和地面推荐球杆 */
  function suggestClub(distance: number, surface: SurfaceKey): string {
    if (surface === "green") return "putter";
    const iron = Config.CLUBS[1];
    const carry =
      ((iron.maxSpeed * iron.maxSpeed * Math.sin(2 * iron.loftDeg * DEG)) / P.gravity) * 0.92;
    return distance <= carry ? "iron" : "driver";
  }

  /** 球停稳后进入下一杆：相机回到球后方并朝向球洞 */
  function beginTurn(): void {
    const b = BallPhysics.ball;
    const distance = BallPhysics.distanceToHole();
    const surface = course.surfaceAt(b.x, b.z);

    clubId = suggestClub(distance, surface);
    UIManager.setClub(clubId);
    ClubModel.setClub(clubId);
    UIManager.setPower(0);
    UIManager.setHint("上半屏拖动转视角 · 下半屏按住下拉蓄力", true);

    aim.active = false;
    aim.power = 0;
    AimGuide.hide();
    SceneManager.ballMesh.scale.setScalar(1);
    ballHidden = false;

    // 球离洞很近时收起旗杆，避免挡住视线
    course.setFlagVisible(!(surface === "green" && distance < 4.5));
    CameraController.alignTo(yawTo(course.hole.x - b.x, course.hole.z - b.z), false);
    GameState.go(S.AIMING);
    // 球位变了：瞄准镜的建议要按新位置重算
    scopeClubId = "";
    syncGear();
  }

  function selectClub(id: string): void {
    if (paused || !GameState.isAny(CLUB_SELECTABLE) || id === clubId) return;
    clubId = id;
    UIManager.setClub(clubId);
    ClubModel.setClub(clubId);
    AudioManager.play("ui");
    previewDirty = true;
  }

  function toggleView(): void {
    UIManager.setViewMode(CameraController.toggleMode());
    AudioManager.play("ui");
  }

  function toggleSound(): void {
    AudioManager.unlock();
    AudioManager.setMuted(!AudioManager.muted);
    UIManager.setMuted(AudioManager.muted);
    AudioManager.play("ui");
    settings.muted = AudioManager.muted;
    saveSettings(settings);
  }

  /** 振动反馈开关：关掉后不再调用 navigator.vibrate */
  function toggleVibration(): void {
    settings.vibration = !Haptics.enabled;
    Haptics.setEnabled(settings.vibration);
    UIManager.setVibration(settings.vibration);
    AudioManager.play("ui");
    saveSettings(settings);
  }

  /** 镜头震动开关 */
  function toggleShake(): void {
    settings.shake = !CameraController.shakeEnabled;
    CameraController.setShakeEnabled(settings.shake);
    UIManager.setShake(settings.shake);
    AudioManager.play("ui");
    saveSettings(settings);
  }

  /** 瞄准预览是否计入风：关掉后预览忽略风，真实击球仍然受风影响 */
  function togglePreviewWind(): void {
    settings.previewWind = !settings.previewWind;
    BallPhysics.setPreviewWind(settings.previewWind);
    UIManager.setPreviewWind(settings.previewWind);
    AudioManager.play("ui");
    saveSettings(settings);
    previewDirty = true; // 预览立刻按新的设置重算
  }

  /* =========================================================
   * 能量槽与道具
   * ========================================================= */

  /** 把能量、道具库存与待发状态同步给界面 */
  function syncGear(): void {
    const profile = getProfile();
    UIManager.setEnergy(profile.energy);
    UIManager.setItems(profile.items.mulligan, profile.items.magnet, profile.items.scope);
    UIManager.setSuperArmed(Items.superReady());
    UIManager.setMagnetArmed(Items.magnetReady());
    UIManager.setScopeActive(Items.scopeOn());
    UIManager.setMulliganReady(Items.canMulligan(holeEnded));
  }

  /** 超级击球：能量满 5 格时可点，再点取消 */
  function toggleSuper(): void {
    if (!isPlaying()) return;
    const profile = getProfile();
    if (profile.energy < ENERGY.max) {
      UIManager.toast("能量不足", "上果岭、靠近洞与好成绩都能攒能量", "info", 1800);
      return;
    }
    const on = Items.toggleSuper();
    // 出球速度变了：预览与瞄准镜的建议都要重算
    scopeClubId = "";
    previewDirty = true;
    syncGear();
    AudioManager.play("ui");
    UIManager.toast(
      on ? "超级击球待发" : "已取消超级击球",
      on ? "下一杆出球速度 ×1.25，且不受风影响" : "",
      on ? "good" : "info",
      1800,
    );
  }

  /** 使用道具：重打 / 磁力进洞 / 瞄准镜 */
  function useItemById(id: ItemId): void {
    if (!isPlaying()) return;
    const profile = getProfile();
    if (id === "mulligan") {
      if (!Items.canMulligan(holeEnded)) return;
      const snap = Items.takeShot();
      if (!snap) return;
      if (!consumeItem(profile, "mulligan")) return;
      saveProfile();
      // 把球放回上一杆的位置，杆数与罚杆一并回退
      BallPhysics.place(snap.x, snap.z);
      strokes = snap.strokes;
      holePenalties = snap.penalties;
      holeWaters = snap.waters;
      UIManager.setStrokes(strokes, totalStrokes());
      UIManager.toast("重打", "回到上一杆的位置，杆数与罚杆已撤销", "good", 1800);
      AudioManager.play("item");
      syncGear();
      beginTurn();
      return;
    }
    if (id === "magnet") {
      if (Items.magnetReady()) {
        UIManager.toast("磁力进洞已待发", "下一杆就会生效，不用再点", "info", 1400);
        return;
      }
      if (!consumeItem(profile, "magnet")) return;
      saveProfile();
      Items.armMagnet();
      // 带磁力的一杆：预览与瞄准镜的建议都要重算
      scopeClubId = "";
      previewDirty = true;
      UIManager.toast(
        "磁力进洞",
        "下一杆在果岭上、离洞 " + MAGNET.radius + " 米内会被吸进洞",
        "good",
        2000,
      );
      AudioManager.play("item");
      syncGear();
      return;
    }
    // 瞄准镜：开着就一直开着，再点关闭
    if (Items.scopeOn()) {
      Items.setScope(false);
      UIManager.toast("瞄准镜关闭", "", "info", 1400);
      syncGear();
      return;
    }
    if (!consumeItem(profile, "scope")) return;
    saveProfile();
    Items.setScope(true);
    scopeClubId = ""; // 立刻重算一次建议力度
    UIManager.toast("瞄准镜", "刻度环上标出到洞建议力度", "good", 1800);
    AudioManager.play("item");
    syncGear();
  }

  /** 暂停面板：用金币兑换道具 */
  function buyItemById(id: ItemId): void {
    const profile = getProfile();
    if (!buyItem(profile, id)) {
      UIManager.toast(
        "兑换失败",
        profile.coins < ITEMS[id].cost ? "金币不够" : "库存已满",
        "bad",
        1600,
      );
      return;
    }
    saveProfile();
    UIManager.setCoins(profile.coins);
    syncGear();
    AudioManager.play("item");
    UIManager.toast("兑换成功", ITEMS[id].label + " +1", "good", 1500);
  }

  /** 暂停面板：用 2 格能量给道具充能 */
  function rechargeItemById(id: ItemId): void {
    const profile = getProfile();
    if (!rechargeItem(profile, id)) {
      UIManager.toast(
        "充能失败",
        profile.energy < ENERGY.rechargeCost ? "能量不够" : "库存已满",
        "bad",
        1600,
      );
      return;
    }
    saveProfile();
    syncGear();
    AudioManager.play("energy");
    UIManager.toast("充能成功", ITEMS[id].label + " +1", "good", 1500);
  }

  function onKey(action: string, arg?: string): void {
    if (action === "pause") {
      if (paused) setPaused(false);
      else setPaused(true);
      return;
    }
    if (paused) return;
    if (action === "sound") toggleSound();
    else if (action === "view") toggleView();
    else if (action === "club" && arg) selectClub(arg);
  }

  function setPaused(flag: boolean): void {
    if (paused === flag) return;
    if (flag && !isPlaying()) return; // 菜单 / 结算界面不暂停
    paused = flag;
    InputController.cancelAll();
    UIManager.setScreen("pause", flag);
    UIManager.setScreen("help", false);
    if (!flag) lastFrameTime = performance.now();
  }

  /* ---------- 击球手势 ---------- */

  /** 力度档位：0 = 不到 25%，4 = 满力 */
  function powerTier(power: number): number {
    if (power >= 1) return 4;
    if (power >= 0.75) return 3;
    if (power >= 0.5) return 2;
    if (power >= 0.25) return 1;
    return 0;
  }

  /** 蓄力橡皮筋：复用同一个数据对象，每次拖动只改字段 */
  const aimOverlay: AimOverlayData = { sx: 0, sy: 0, cx: 0, cy: 0, power: 0 };

  function publishAimOverlay(): void {
    aimOverlay.sx = aim.sx;
    aimOverlay.sy = aim.sy;
    aimOverlay.cx = aim.cx;
    aimOverlay.cy = aim.cy;
    aimOverlay.power = aim.power;
    UIManager.setAimOverlay(aimOverlay);
  }

  function aimStart(x: number, y: number): void {
    aim.active = true;
    aim.sx = aim.cx = x;
    aim.sy = aim.cy = y;
    aim.baseYaw = CameraController.baseYaw; // 蓄力期间相机不转，基准方向固定
    aim.yaw = aim.baseYaw;
    aim.power = 0;
    aim.tickTier = 0;
    previewDirty = true;
    AudioManager.unlock();
    GameState.go(S.CHARGING);
    UIManager.setHint("", false);
    publishAimOverlay();
    // 球杆淡入，进入后拉阶段
    ClubModel.startCharge();
  }

  function aimMove(x: number, y: number): void {
    if (!aim.active) return;
    aim.cx = x;
    aim.cy = y;
    const dx = x - aim.sx,
      dy = y - aim.sy;
    const length = Math.hypot(dx, dy);
    aim.power = clamp(length / InputController.maxPullPx(), 0, 1);
    // 力度每跨过一档（25 / 50 / 75 / 100%）振一下，只在上行时
    const tier = powerTier(aim.power);
    if (tier > aim.tickTier) Haptics.play("tick");
    aim.tickTier = tier;
    // 击球方向 = 拖动方向的反方向（弹弓手感）；拖动太短时不做方向修正
    aim.yaw = aim.baseYaw + (length > 8 ? Math.atan2(-dx, dy) : 0);
    previewDirty = true;
    UIManager.setPower(aim.power);
    publishAimOverlay();
    // 后拉角跟着力度走
    ClubModel.setPower(aim.power);
  }

  function aimEnd(): void {
    if (!aim.active) return;
    aim.active = false;
    UIManager.setAimOverlay(null);
    if (aim.power < Config.INPUT.minPullRatio) {
      // 拉得太短：视为取消
      AimGuide.hide();
      UIManager.setPower(0);
      UIManager.setHint("拉得太短，已取消 · 按住下拉蓄力", true);
      GameState.go(S.AIMING);
      ClubModel.reset();
      swingPhase = 0;
      return;
    }
    // 进入下挥阶段：状态仍是 CHARGING，力度与方向锁定；
    // 真正击球要等下挥时长到、且至少渲染 2 帧
    AudioManager.play("swing", aim.power);
    ClubModel.setPower(aim.power);
    ClubModel.startSwing();
    swingPhase = 1;
    swingFrames = 0;
  }

  function aimCancel(): void {
    if (!aim.active) return;
    aim.active = false;
    aim.power = 0; // 与 HUD 保持一致，避免残留上一杆的力度
    UIManager.setAimOverlay(null);
    UIManager.setPower(0);
    AimGuide.hide();
    ClubModel.reset();
    swingPhase = 0;
    followPending = false;
    if (GameState.is(S.CHARGING)) {
      GameState.go(S.AIMING);
      UIManager.setHint("已取消 · 按住下拉蓄力", true);
    }
  }

  /**
   * 击球瞬间：计杆、给球初速度、命中停顿、冲击环、镜头震动、振动与音效。
   * 停顿期间世界冻结（simDt = 0），球杆停在接触姿态，冲击环与震动照常。
   */
  function hit(): void {
    const club = getClub();
    const body = BallPhysics.ball;
    // 记下上一杆：重打可以把球放回这里，杆数与罚杆一并回退
    Items.recordShot(body.x, body.y, body.z, strokes, holePenalties, holeWaters);
    // 这一杆是不是从果岭外打出去的：停球时用来判断「上果岭」
    shotFromOffGreen = course.surfaceAt(body.x, body.z) !== "green";
    strokes++;
    UIManager.setStrokes(strokes, totalStrokes());
    UIManager.setHint("", false);

    // 超级击球与磁力进洞在这一杆生效：预览用的是同一组 mods
    const isSuper = Items.takeSuper();
    const isMagnet = Items.takeMagnet();
    mods.powerScale = isSuper ? SUPER.powerScale : 1;
    mods.windScale = isSuper ? SUPER.windScale : 1;
    mods.magnet = isMagnet ? 1 : 0;

    BallPhysics.hit(aim.yaw, aim.power, club, mods);
    accumulator = 0;
    AimGuide.hide();
    // 每杆重置：慢动作预算与上一杆留下的拖尾、速度线
    slowmoBudget = Config.FEEL.slowmoMaxSeconds;
    Trail.clear();
    SpeedLines.clear();

    const lofted = club.loftDeg > 0;
    AudioManager.play(lofted ? "hit" : "putt", aim.power);
    Haptics.play(lofted ? "hit" : "putt", aim.power);
    const b = BallPhysics.ball;
    burstHit(b.x, b.y, b.z, aim.power);

    // 命中停顿
    hitStop = hitStopDuration(aim.power, !lofted);
    // 冲击环：接触点地面一圈白光，力度大再加一圈金色
    const ringY = groundHeightAt(b.x, b.z) + 0.08;
    const ringScale = 1.2 + 2.2 * aim.power;
    const ringDur = lerp(0.35, 0.6, aim.power);
    Effects.ring(b.x, ringY, b.z, 0xffffff, ringScale, ringDur);
    if (aim.power > 0.55) {
      Effects.ring(b.x, ringY, b.z, 0xffe45c, ringScale * 0.75, ringDur * 0.8);
    }
    // 镜头震动
    CameraController.addTrauma(traumaForHit(aim.power));
    // 力度很大时加一次很淡的白闪
    if (aim.power > 0.9) UIManager.flash("rgba(255,255,255,0.16)");

    GameState.go(lofted ? S.BALL_FLYING : S.BALL_ROLLING);
    // 球杆先停在接触姿态，停顿结束的那一帧再进入随挥（见 update）
    followPending = true;
    if (isSuper) {
      // 超级击球：击球瞬间能量清零
      const profile = getProfile();
      profile.energy = 0;
      saveProfile();
      AudioManager.play("super");
      UIManager.toast("超级击球！", "能量已清零", "good", 1600);
    }
    syncGear();
  }

  /* =========================================================
   * 物理事件 → 反馈与流程
   * ========================================================= */
  function handlePhysicsEvents(): void {
    const events = BallPhysics.events;
    const count = BallPhysics.eventCount;
    for (let i = 0; i < count; i++) {
      const e = events[i];
      switch (e.type) {
        case "land":
        case "bounce":
          onGroundHit(e);
          break;
        case "tree":
          AudioManager.play("tree");
          Haptics.play("tree");
          burstTree(e.x, e.y, e.z);
          break;
        case "lipOut":
          UIManager.toast("涮洞而出", "力气大了一点", "info", 1400);
          break;
        case "water":
          onPenalty("water");
          break;
        case "ob":
          onPenalty("ob");
          break;
        case "holed":
          onHoled();
          break;
        case "stopped":
          onBallStopped();
          break;
      }
    }
    BallPhysics.clearEvents();
  }

  /** 让游戏状态与球的物理状态保持一致（飞行 ⇄ 滚动） */
  function syncBallState(): void {
    const mode = BallPhysics.ball.mode;
    if (GameState.is(S.BALL_FLYING) && mode === "roll") GameState.go(S.BALL_ROLLING);
    else if (GameState.is(S.BALL_ROLLING) && mode === "air") GameState.go(S.BALL_FLYING);
  }

  function onGroundHit(e: PhysicsEvent): void {
    const R = P.ballRadius;
    const y = e.y - R;
    const strength = clamp(e.speed / 18, 0.15, 1);
    if (e.surface === "sand") AudioManager.play("sand", strength);
    else if (e.speed > 2) AudioManager.play("bounce", e.speed);
    // 落地振动：速度够快才有反馈，力度随速度从 0.25 涨到 1
    if (e.speed > 4) Haptics.play("land", clamp(e.speed / 16, 0, 1));
    burstGround(e.x, y, e.z, e.surface as SurfaceKey, strength);
    if (e.type === "land" && e.speed > 6) {
      Effects.ring(e.x, y + 0.08, e.z, 0xffffff, 1.6 + strength * 1.6, 0.45);
    }
  }

  /**
   * 动物被惊扰：加金币、播音效、弹提示。
   * 每只动物每洞只算一次（惊扰判定在 course/animals 里做）。
   * 动物不参与物理，这里只动奖励与反馈。
   */
  function onAnimalStartle(kind: AnimalKind, x: number, y: number, z: number): void {
    AudioManager.play(kind);
    const profile = getProfile();
    profile.coins += REWARD.animal;
    profile.stats.animals += 1;
    saveProfile();
    extraByRegion[regionAt(holeIndex).index] += REWARD.animal;
    UIManager.setCoins(profile.coins);
    UIManager.toast(ANIMAL_LABEL[kind] + "受惊！", "+" + REWARD.animal + " 金币", "good", 1500);
    // 鸭子扑水：溅起一小片水花
    if (kind === "duck") {
      const o = burstOpts;
      o.x = x;
      o.y = y;
      o.z = z;
      o.count = 12;
      o.colors = COLORS.water;
      o.speed = 2.2;
      o.up = 3.2;
      o.spread = 0.7;
      o.size = 0.14;
      o.life = 0.6;
      o.gravity = 12;
      o.drag = 0.6;
      o.radius = 0.25;
      o.soft = 0.4;
      Effects.burst(o);
    }
  }

  /** 落水 / 出界：罚杆并回到上一杆的位置 */
  function onPenalty(kind: "water" | "ob"): void {
    GameState.go(S.PENALTY);
    strokes += Config.RULES.penaltyStrokes;
    holePenalties += 1;
    if (kind === "water") holeWaters += 1;
    UIManager.setStrokes(strokes, totalStrokes());

    const water = kind === "water";
    const b = BallPhysics.ball;
    UIManager.toast(
      water ? "落水！" : "出界！",
      "罚 " + Config.RULES.penaltyStrokes + " 杆 · 回到原位",
      "bad",
      2000,
    );
    UIManager.flash(water ? "rgba(90,190,255,0.55)" : "rgba(255,95,75,0.5)");

    if (water) {
      AudioManager.play("water");
      Haptics.play("water");
      const y = course.waterLevel + 0.1;
      burstWater(b.x, y, b.z);
      // 三圈交错涟漪
      Effects.ring(b.x, y - 0.04, b.z, 0xffffff, 4.2, 0.9);
      Effects.ring(b.x, y - 0.04, b.z, 0xbfe9ff, 2.6, 0.6);
      Effects.ring(b.x, y - 0.04, b.z, 0x8fd8ff, 5.8, 1.3);
      ballHidden = true;
    } else {
      AudioManager.play("ob");
      Haptics.play("ob");
      burstOb(b.x, b.y, b.z);
    }

    after(1.9, resumeAfterPenalty);
  }

  /** 罚杆动画结束后：球回到上一杆的位置并继续（杆数用尽则结束本洞） */
  function resumeAfterPenalty(): void {
    BallPhysics.resetToLastSafe();
    ballHidden = false;
    if (strokes >= Config.RULES.maxStrokesPerHole) finishHole(false);
    else beginTurn();
  }

  function onHoled(): void {
    GameState.go(S.HOLED);
    // 进洞：慢动作立即回到 1，并喷出彩带
    timeScale = 1;
    slowmoBudget = 0;
    const h = course.hole;
    UIManager.toast(
      scoreTitle(strokes, course.def.par, true),
      "第 " + (holeIndex + 1) + " 洞 · " + strokes + " 杆",
      "good",
      2400,
    );
    UIManager.flash("rgba(255,255,255,0.5)");
    AudioManager.play("hole");
    Haptics.play("holed");
    Effects.ring(h.x, h.y + 0.08, h.z, 0xffe45c, 5, 0.9);
    Effects.ring(h.x, h.y + 0.08, h.z, 0xffffff, 3, 0.6);
    burstHole(h.x, h.y + 0.3, h.z);
    Confetti.emit(h.x, h.y, h.z);
    holeAnim.t = 0;
    holeAnim.fromX = ballPos.x;
    holeAnim.fromY = ballPos.y;
    holeAnim.fromZ = ballPos.z;
    holeAnimating = true;
    after(2.2, finishHoled);
  }

  function finishHoled(): void {
    finishHole(true);
  }

  function onBallStopped(): void {
    // 停球结算：上果岭与靠近洞都能攒能量
    const body = BallPhysics.ball;
    const onGreen = !shotFromOffGreen && course.surfaceAt(body.x, body.z) === "green";
    const gain = shotEnergy(onGreen, BallPhysics.distanceToHole());
    if (gain > 0) {
      const profile = getProfile();
      addEnergy(profile, gain);
      saveProfile();
      UIManager.setEnergy(profile.energy);
      AudioManager.play("energy");
    }
    if (strokes >= Config.RULES.maxStrokesPerHole) {
      UIManager.toast("杆数用尽", "本洞按 " + strokes + " 杆计", "info", 2000);
      finishHole(false);
    } else {
      beginTurn();
    }
  }

  /** 本洞结束（进洞或达到杆数上限）：记录成绩、结算奖励并弹出单洞面板 */
  function finishHole(holed: boolean): void {
    const def = course.def;
    const region = regionAt(holeIndex);
    scores[holeIndex] = {
      name: def.name,
      par: def.par,
      strokes: strokes,
      holed: holed,
      stars: 0,
      coins: 0,
    };
    UIManager.setStrokes(strokes, totalStrokes());
    UIManager.setHint("", false);
    aim.power = 0; // 本洞结束，力度条归零，避免残留上一杆的力度
    UIManager.setPower(0);

    // 奖励与存档：算账在 core 的纯规则里，这里只负责取档案、写回与刷新界面
    holeEnded = true;
    const meta = HOLE_META[holeIndex];
    const outcome = applyHoleResult(getProfile(), {
      courseId: meta.courseId,
      holeIndex: meta.holeIndex,
      par: def.par,
      strokes: strokes,
      holed: holed,
      penalties: holePenalties,
      waters: holeWaters,
    });
    // 成绩带来的能量：小鸟 +2、老鹰 +3、一杆进洞直接充满
    const gain = holeEnergy(strokes, def.par, holed);
    if (gain > 0) addEnergy(getProfile(), gain);
    saveProfile();
    syncGear();
    // 本洞的星数与金币记进成绩表（本轮的合计由成绩表求和得到）
    const record = scores[holeIndex];
    if (record) {
      record.stars = outcome.stars;
      record.coins = outcome.coins;
    }
    UIManager.setCoins(outcome.totalCoins);
    UIManager.setTotalStars(outcome.totalStars);

    GameState.go(S.HOLE_SUMMARY);
    UIManager.showHolePanel({
      index: holeIndex - region.startHole + 1,
      regionName: region.name,
      name: def.name,
      par: def.par,
      strokes: strokes,
      title: scoreTitle(strokes, def.par, holed),
      total: totalStrokes(),
      isLast: holeIndex >= region.startHole + region.holeCount - 1,
      stars: outcome.stars,
      coins: outcome.reward,
      newRecord: outcome.newRecord,
      streak: outcome.streak,
    });
  }

  /** 进入下一洞；本地区最后一洞则进入地区结算 */
  function nextHole(): void {
    if (!GameState.is(S.HOLE_SUMMARY)) return;
    GameState.go(S.NEXT_HOLE);
    UIManager.setScreen("hole", false);
    const region = regionAt(holeIndex);
    if (holeIndex >= region.startHole + region.holeCount - 1) {
      regionOver();
      return;
    }
    UIManager.fade(true);
    after(0.3, enterNextHole);
  }

  /** 转场结束后：切到下一洞并开始新的一杆 */
  function enterNextHole(): void {
    loadHole(holeIndex + 1);
    beginTurn();
    UIManager.fade(false);
    UIManager.toast(
      "第 " + (holeIndex + 1) + " 洞",
      course.def.name + " · 标准杆 " + course.def.par,
      "info",
      2400,
    );
  }

  /** 一个地区的三洞打完：出地区总结算 */
  function regionOver(): void {
    GameState.go(S.GAME_OVER);
    const region = regionAt(holeIndex);
    const rows: { name: string; par: number; strokes: number; diff: number; tag: string }[] = [];
    let total = 0;
    let parTotal = 0;
    let stars = 0;
    let coins = 0;
    for (let i = 0; i < region.holeCount; i++) {
      const s = scores[region.startHole + i];
      if (!s) continue;
      total += s.strokes;
      parTotal += s.par;
      stars += s.stars;
      coins += s.coins;
      rows.push({
        name: s.name,
        par: s.par,
        strokes: s.strokes,
        diff: s.strokes - s.par,
        tag: scoreTag(s.strokes, s.par, s.holed),
      });
    }
    // 本地区的小动物金币也算进「本区金币」：六个地区加起来就是总成绩里的本轮金币
    coins += extraByRegion[region.index];
    // 地区最好成绩入档：只有更低才覆盖（core 的纯规则）
    const profile = getProfile();
    const outcome = applyRegionResult(profile, region.id, total);
    regionsCompleted.add(region.id);
    // 六个地区都打完：一轮巡回完成，档案里的轮数加一（每轮只记一次，
    // 之后重打某个地区再看总成绩不会再记）；主按钮变成「查看总成绩」
    const allDone = regionsCompleted.size >= REGIONS.length;
    if (allDone && !roundCounted) {
      roundCounted = true;
      profile.stats.rounds += 1;
    }
    saveProfile();
    const bestText = outcome.newRecord ? "刷新本地区最佳！" : "本地区最佳：" + outcome.best + " 杆";
    UIManager.showRegionSummary({
      regionName: region.name,
      holeCount: region.holeCount,
      rows: rows,
      total: total,
      parTotal: parTotal,
      diff: total - parTotal,
      bestText: bestText,
      stars: stars,
      coins: coins,
      streak: profile.stats.streak,
      nextLabel: allDone ? "查看总成绩" : "下一地区",
    });
    refreshRegionCards();
    AudioManager.play("fanfare");
  }

  /** 地区结算的主按钮：下一个地区 / 查看总成绩 */
  function regionNext(): void {
    if (!GameState.is(S.GAME_OVER)) return;
    if (regionsCompleted.size >= REGIONS.length) {
      showTourSummary();
      return;
    }
    const next = nextRegion(regionAt(holeIndex).id);
    if (!next) {
      backToRegionSelect();
      return;
    }
    startRegion(next);
  }

  /** 一轮巡回打完：总成绩（旧版的全局最好成绩只读展示，不再写入） */
  function showTourSummary(): void {
    const rows: { name: string; par: number; strokes: number; diff: number; tag: string }[] = [];
    let total = 0;
    let parTotal = 0;
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      if (!s) continue;
      total += s.strokes;
      parTotal += s.par;
      rows.push({
        name: s.name,
        par: s.par,
        strokes: s.strokes,
        diff: s.strokes - s.par,
        tag: scoreTag(s.strokes, s.par, s.holed),
      });
    }
    // 轮数在第六个地区打完时已经记过：这里只是把总成绩显示出来
    const profile = getProfile();
    UIManager.showSummary({
      rows: rows,
      total: total,
      parTotal: parTotal,
      diff: total - parTotal,
      bestText: legacyBest === null ? "旧版巡回最佳 —" : "旧版巡回最佳 " + legacyBest + " 杆",
      stars: roundStars(),
      coins: roundCoins(),
      streak: profile.stats.streak,
    });
  }

  /* ---------- 渲染基线 / 性能测试用的调试钩子 ---------- */

  /** 冻结 / 恢复主循环 */
  function freeze(flag: boolean): void {
    frozen = flag;
  }

  /** 把所有随时间累积的量复位到初始值 */
  function reset(): void {
    time = 0;
    accumulator = 0;
    hudTick = 0;
    hitStop = 0;
    timeScale = 1;
    slowmoBudget = 0;
    swingPhase = 0;
    swingFrames = 0;
    followPending = false;
    clearTimers();
    SceneManager.resetMotion();
    AimGuide.resetMotion();
    CameraController.resetMotion();
    ClubModel.reset();
    Effects.clear();
    Trail.clear();
    SpeedLines.clear();
    Confetti.clear();
    Wind.clear();
    Animals.reset();
  }

  /** 反馈层状态快照（调试 / 自动化测试用） */
  function feel(): FeelSnapshot {
    return {
      hitStop: hitStop,
      timeScale: timeScale,
      swing: ClubModel.phase,
      fov: CameraController.fov,
      clubX: ClubModel.anchorX,
      clubY: ClubModel.anchorY,
      clubZ: ClubModel.anchorZ,
    };
  }

  /** 以固定步长推进若干帧（不渲染） */
  function advance(steps: number, dt: number): void {
    for (let i = 0; i < steps; i++) update(dt);
  }

  /**
   * 仅供自动化测试：把球放到洞口旁边并轻轻滚向洞杯，
   * 之后走真实的物理判定进洞（真实的推杆路径由 smoke.ts 覆盖）。
   */
  function puttToHole(): void {
    const h = course.hole;
    const b = BallPhysics.ball;
    // 这一推算一杆：调试用的推杆进洞也要计入杆数
    strokes++;
    UIManager.setStrokes(strokes, totalStrokes());
    let px = h.x;
    let pz = h.z;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const tx = h.x + Math.cos(a) * 1.1;
      const tz = h.z + Math.sin(a) * 1.1;
      if (course.surfaceAt(tx, tz) === "green") {
        px = tx;
        pz = tz;
        break;
      }
    }
    b.x = b.px = px;
    b.z = b.pz = pz;
    b.y = b.py = course.heightAt(px, pz) + P.ballRadius;
    const dx = h.x - px;
    const dz = h.z - pz;
    const len = Math.hypot(dx, dz) || 1;
    b.vx = (dx / len) * 1.4;
    b.vz = (dz / len) * 1.4;
    b.vy = 0;
    b.mode = "roll";
    b.time = 0;
    b.restTimer = 0;
    b.result = "";
    slowmoBudget = Config.FEEL.slowmoMaxSeconds;
    GameState.force(S.BALL_ROLLING);
  }

  /**
   * 仅供自动化测试：把球放到某只动物旁边并给一个够快的速度，
   * 让"球从动物身边经过"这条真实路径被触发（惊扰判定走的是运行时逻辑）。
   * 注意：水上的鸭子没法这样靠近（球会落水），那种情况用 startle 强制惊扰。
   */
  function placeBallNearAnimal(kind: AnimalKind): boolean {
    const a = Animals.probeAnimal(kind);
    if (!a.found) return false;
    const b = BallPhysics.ball;
    // 从动物的西侧放球、往东冲：距离在惊扰阈值内
    const dx = a.x - 3;
    const dz = a.z;
    b.x = b.px = dx;
    b.z = b.pz = dz;
    b.y = b.py = course.heightAt(dx, dz) + P.ballRadius;
    b.vx = 6;
    b.vy = 0;
    b.vz = 0;
    b.mode = "roll";
    b.time = 0;
    b.restTimer = 0;
    b.bounces = 0;
    b.landed = true;
    b.cupPass = false;
    b.inCanopy = false;
    b.result = "";
    GameState.force(S.BALL_ROLLING);
    return true;
  }

  /** 立即渲染一帧 */
  function renderNow(): void {
    SceneManager.render();
  }

  /** 供调试 / 自动化测试读取的状态快照 */
  function getSnapshot(): GameSnapshot {
    const b = BallPhysics.ball;
    const region = regionAt(holeIndex);
    return {
      state: GameState.current,
      hole: holeIndex - region.startHole + 1,
      par: course.def.par,
      strokes: strokes,
      total: totalStrokes(),
      club: clubId,
      power: aim.power,
      distance: BallPhysics.distanceToHole(),
      ball: { x: b.x, y: b.y, z: b.z, mode: b.mode },
      view: CameraController.mode,
      paused: paused,
      coins: getProfile().coins,
      region: region.id,
      regionName: region.name,
      tourIndex: holeIndex,
    };
  }

  return {
    init: init,
    getSnapshot: getSnapshot,
    // 以下为内部函数，仅供调试 / 自动化测试使用
    _debug: {
      aim: aim,
      aimStart: aimStart,
      aimMove: aimMove,
      aimEnd: aimEnd,
      hit: hit,
      loadHole: loadHole,
      /** 跳到某个地区的某一洞（holeIndex 是地区内的序号，从 0 起） */
      loadRegion: (packId: string, holeIndex: number) => {
        const region = regionById(packId);
        if (!region) return null;
        const index = region.startHole + Math.max(0, Math.min(region.holeCount - 1, holeIndex));
        return loadHole(index);
      },
      beginTurn: beginTurn,
      selectClub: selectClub,
      setPaused: setPaused,
      freeze: freeze,
      reset: reset,
      advance: advance,
      renderNow: renderNow,
      feel: feel,
      puttToHole: puttToHole,
      /** 能量与道具的调试钩子（仅供自动化测试） */
      items: {
        energy: () => getProfile().energy,
        stock: (id: ItemId) => getProfile().items[id],
        superArmed: () => Items.superReady(),
        magnetArmed: () => Items.magnetReady(),
        scopeOn: () => Items.scopeOn(),
        /** 瞄准镜给出的建议力度（0..1）；没有结果时是 -1 */
        scopePower: () => (scopeHasResult ? scopePower : -1),
        scopeLand: () => ({ x: scopeLandX, z: scopeLandZ }),
        /** 瞄准镜的搜索是否还在进行 */
        scopeBusy: () => scopeStage !== 0,
        /**
         * 用瞄准镜搜索时的方向、球杆与待发道具模拟一杆，
         * 返回停球点离洞的距离与结果（仅供测试对照）
         */
        probe: (power: number) => {
          syncMods();
          BallPhysics.setPreviewWind(true);
          const pv = BallPhysics.simulate(scopeYaw, power, getClub(), mods);
          previewDirty = true;
          return {
            dist: Math.hypot(pv.x - course.hole.x, pv.z - course.hole.z),
            result: pv.result,
          };
        },
        /** 直接给能量 / 道具 / 金币，省得测试自己去打一局 */
        grantEnergy: (n: number) => {
          const profile = getProfile();
          addEnergy(profile, n);
          saveProfile();
          syncGear();
        },
        setEnergy: (n: number) => {
          const profile = getProfile();
          profile.energy = Math.max(0, Math.min(ENERGY.max, Math.floor(n)));
          saveProfile();
          syncGear();
        },
        grantItem: (id: ItemId, n: number) => {
          const profile = getProfile();
          profile.items[id] = Math.min(ITEMS[id].max, profile.items[id] + n);
          saveProfile();
          syncGear();
        },
        grantCoins: (n: number) => {
          const profile = getProfile();
          profile.coins += n;
          saveProfile();
          UIManager.setCoins(profile.coins);
          syncGear();
        },
        toggleSuper: () => toggleSuper(),
        use: (id: ItemId) => useItemById(id),
        buy: (id: ItemId) => buyItemById(id),
        recharge: (id: ItemId) => rechargeItemById(id),
      },
      /** 点缀物的调试钩子（仅供自动化测试） */
      decor: {
        visible: () => Decor.visible,
      },
      /** 地标与环境粒子的调试钩子（仅供自动化测试） */
      landmarks: {
        visible: () => Landmarks.visible,
      },
      particles: {
        visible: () => Particles.visible,
        count: () => Particles.count,
      },
      /** 假树影与点缀物密度的调试钩子（仅供自动化测试） */
      scenery: {
        treeShadowShown: () => CourseBuilder.treeShadowShown(),
        decorDensity: () => Decor.density,
      },
      /** 小动物的调试钩子（仅供自动化测试） */
      animals: {
        counts: () => Animals.counts,
        total: () => Animals.total,
        visible: () => Animals.visible,
        probe: (kind: AnimalKind) => Animals.probeAnimal(kind),
        startle: (kind: AnimalKind) => Animals.startleFirst(kind),
        placeBallNear: (kind: AnimalKind) => placeBallNearAnimal(kind),
      },
      get course(): GameCourse {
        return course;
      },
    },
  };
})();
