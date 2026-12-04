import * as THREE from "three";
import { Config } from "./config";
import {
  backswingAngle,
  easeInSwing,
  easeOutSwing,
  followThroughAngle,
  swingDownDuration,
} from "./feel-core";

/* =========================================================
 * 16. Club —— 程序化球杆
 *     球杆常驻场景（不属于任何球洞），只在蓄力与挥杆时可见。
 *     局部坐标：杆头在原点，杆身沿 +Y（0.02–1.05 m），握把 0.78–1.05 m，
 *     杆面法线为 +X。姿态每帧由 feel-core 的角度算出，直接写 group.matrix。
 * ========================================================= */

/** 球杆阶段 */
export const CLUB_PHASE = {
  /** 待机 */
  IDLE: 0,
  /** 后拉：跟随力度，带阻尼 */
  BACKSWING: 1,
  /** 下挥：到 0 角度即接触 */
  DOWN: 2,
  /** 随挥 */
  FOLLOW: 3,
  /** 淡出 */
  FADE: 4,
} as const;

/** 球杆姿态需要的上下文 */
export interface ClubContext {
  /** 球心 */
  ballX: number;
  ballY: number;
  ballZ: number;
  /** 击球方向（弧度） */
  yaw: number;
  /** 推杆：后拉角与随挥角都更小 */
  putter: boolean;
}

/**
 * 球杆整体放大倍率。
 *   球被刻意放大成 0.5 m 直径（方便小屏看清），真实比例的球杆会细得看不清，
 *   所以整体放大：杆头约为球直径的一半，一眼能看出是"球杆"。
 */
const SCALE = 2;

/** 三种杆头：厚度（沿面法线的一半）、面高、面宽 */
const HEAD_DRIVER = { half: 0.03 * SCALE, faceH: 0.085 * SCALE, faceW: 0.135 * SCALE };
const HEAD_IRON = { half: 0.019 * SCALE, faceH: 0.062 * SCALE, faceW: 0.098 * SCALE };
const HEAD_PUTTER = { half: 0.01 * SCALE, faceH: 0.044 * SCALE, faceW: 0.108 * SCALE };

/** 杆身与握把的长度与位置 */
const SHAFT_BOTTOM = 0.02 * SCALE;
const SHAFT_TOP = 1.05 * SCALE;
const GRIP_BOTTOM = 0.78 * SCALE;
const GRIP_TOP = 1.05 * SCALE;

/** 握点相对接触点的偏移：上方 / 后方 / 右侧 */
const GRIP_UP = 0.98 * SCALE;
const GRIP_BACK = 0.22 * SCALE;
const GRIP_RIGHT = 0.12 * SCALE;

export const ClubModel = (() => {
  const FEEL = Config.FEEL;
  const R = Config.PHYSICS.ballRadius;

  let group!: THREE.Group;
  let headDriver!: THREE.Mesh;
  let headIron!: THREE.Mesh;
  let headPutter!: THREE.Mesh;
  let shaft!: THREE.Mesh;
  let grip!: THREE.Mesh;
  /** 需要跟着淡入淡出一起变透明的材质 */
  const mats: THREE.Material[] = [];

  /** 当前的杆头半厚：接触点要用它算 */
  let headHalf = HEAD_DRIVER.half;
  let putter = false;

  /* ---------- 姿态计算用的临时向量（全部复用，不分配） ---------- */
  const h0 = new THREE.Vector3(); // 接触点
  const p = new THREE.Vector3(); // 握点
  const v = new THREE.Vector3(); // 握点 → 接触点
  const b = new THREE.Vector3(); // 后拉方向
  const axis = new THREE.Vector3(); // 转轴
  const head = new THREE.Vector3(); // 杆头位置
  const shaftDir = new THREE.Vector3(); // 杆身方向
  const face = new THREE.Vector3(); // 杆面法线
  const zAxis = new THREE.Vector3();
  const mat = new THREE.Matrix4();

  let phase: number = CLUB_PHASE.IDLE;
  let theta = 0; // 当前挥杆角（弧度）
  let power = 0; // 蓄力力度
  let swingT = 0; // 下挥 / 随挥计时
  let swingDur = 0.02; // 下挥时长
  let swingStart = 0; // 下挥起始角
  let followAmount = 0; // 随挥总角度
  let fadeT = 0; // 淡入 / 淡出计时
  let opacity = 0;
  let shown = false; // 是否已经显示过（决定要不要淡入）
  let contact = false; // 本帧到达接触点

  function init(scene: THREE.Scene): void {
    group = new THREE.Group();
    group.matrixAutoUpdate = false; // 姿态直接写 matrix
    group.frustumCulled = false;
    group.visible = false;

    headDriver = buildHead(HEAD_DRIVER, 0xf4f4ef);
    headIron = buildHead(HEAD_IRON, 0xc3c9cf);
    headPutter = buildHead(HEAD_PUTTER, 0xd2d8de);

    const shaftMat = new THREE.MeshLambertMaterial({ color: 0xa9b1b9 });
    shaftMat.transparent = true;
    mats.push(shaftMat);
    shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011 * SCALE, 0.014 * SCALE, SHAFT_TOP - SHAFT_BOTTOM, 8),
      shaftMat,
    );
    shaft.position.set(0, (SHAFT_TOP + SHAFT_BOTTOM) / 2, 0);

    const gripMat = new THREE.MeshLambertMaterial({ color: 0x1c2026 });
    gripMat.transparent = true;
    mats.push(gripMat);
    grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02 * SCALE, 0.017 * SCALE, GRIP_TOP - GRIP_BOTTOM, 8),
      gripMat,
    );
    grip.position.set(0, (GRIP_TOP + GRIP_BOTTOM) / 2, 0);

    group.add(headDriver, headIron, headPutter, shaft, grip);
    scene.add(group);
  }

  /**
   * 造一个杆头：杆头中心放在局部原点，击球面在局部 x = +half，
   * 于是接触点（原点）与球面之间正好留出 1 厘米。
   */
  function buildHead(
    dim: { half: number; faceH: number; faceW: number },
    color: number,
  ): THREE.Mesh {
    const mat = new THREE.MeshLambertMaterial({ color: color });
    mat.transparent = true;
    mats.push(mat);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(dim.half * 2, dim.faceH, dim.faceW), mat);
    mesh.position.set(0, 0, 0);
    return mesh;
  }

  /** 切换杆头（driver / iron / putter） */
  function setClub(id: string): void {
    const driver = id === "driver";
    const iron = id === "iron";
    headDriver.visible = driver;
    headIron.visible = iron;
    headPutter.visible = !driver && !iron;
    headHalf = driver ? HEAD_DRIVER.half : iron ? HEAD_IRON.half : HEAD_PUTTER.half;
    putter = !driver && !iron;
  }

  /** 蓄力开始：球杆淡入，进入后拉阶段 */
  function startCharge(): void {
    phase = CLUB_PHASE.BACKSWING;
    shown = true;
    fadeT = 0;
    opacity = 0;
    group.visible = true;
    theta = 0;
  }

  /** 蓄力中：更新力度（后拉角跟着力度走） */
  function setPower(next: number): void {
    power = next;
  }

  /** 松手：进入下挥阶段 */
  function startSwing(): void {
    phase = CLUB_PHASE.DOWN;
    swingT = 0;
    swingDur = swingDownDuration(power, putter);
    swingStart = theta;
    contact = false;
  }

  /** 接触之后：进入随挥 */
  function startFollowThrough(): void {
    phase = CLUB_PHASE.FOLLOW;
    swingT = 0;
    followAmount = followThroughAngle(power, putter);
    contact = false;
  }

  /** 复位：收起球杆，取消未完成的下挥 */
  function reset(): void {
    phase = CLUB_PHASE.IDLE;
    shown = false;
    contact = false;
    opacity = 0;
    theta = 0;
    power = 0;
    group.visible = false;
  }

  /**
   * 每帧：推进阶段并写入姿态。
   * ctx 里的球心与方向决定球杆贴在球的位置；theta 由 feel-core 的缓动给出。
   */
  function update(realDt: number, ctx: ClubContext): void {
    if (phase === CLUB_PHASE.IDLE) return;
    putter = ctx.putter;

    if (phase === CLUB_PHASE.BACKSWING) {
      fadeT += realDt;
      opacity = Math.min(1, fadeT / FEEL.clubFadeIn);
      const target = backswingAngle(power, putter);
      // 后拉角跟随力度（带阻尼，手感更顺）
      theta += (target - theta) * (1 - Math.exp(-FEEL.backswingLambda * realDt));
    } else if (phase === CLUB_PHASE.DOWN) {
      opacity = 1;
      swingT += realDt;
      const k = swingDur > 0 ? swingT / swingDur : 1;
      theta = swingStart * (1 - easeInSwing(k));
      if (k >= 1) {
        theta = 0;
        contact = true;
      }
    } else if (phase === CLUB_PHASE.FOLLOW) {
      opacity = 1;
      swingT += realDt;
      const k = swingT / FEEL.followThroughDuration;
      theta = -followAmount * easeOutSwing(k);
      if (k >= 1) {
        phase = CLUB_PHASE.FADE;
        fadeT = 0;
      }
    } else {
      // 淡出：姿态停在随挥的终点
      fadeT += realDt;
      opacity = Math.max(0, 1 - fadeT / FEEL.clubFadeOut);
      if (fadeT >= FEEL.clubFadeOut) {
        phase = CLUB_PHASE.IDLE;
        shown = false;
        group.visible = false;
      }
    }

    applyOpacity();
    applyPose(ctx, theta);
  }

  /** 把不透明度写到所有材质上 */
  function applyOpacity(): void {
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i] as THREE.MeshLambertMaterial;
      m.opacity = opacity;
    }
  }

  /**
   * 姿态：直接写 group.matrix。
   *   接触点 H0 = 球心 − 方向·(球半径 + 杆头半厚 + 0.01)
   *   握点   P  = H0 + 上·0.98·S − 方向·0.22·S + 右·0.12·S（S = 放大倍率）
   *   转轴   a  = normalize((H0 − P) × 后拉方向)
   *   杆头   H  = P + rotate(H0 − P, a, θ)
   *   杆身   s  = normalize(P − H)，杆面法线 f = normalize(方向 − s·(方向·s))
   */
  function applyPose(ctx: ClubContext, angle: number): void {
    const dirX = Math.sin(ctx.yaw);
    const dirZ = -Math.cos(ctx.yaw);
    const rightX = Math.cos(ctx.yaw);
    const rightZ = Math.sin(ctx.yaw);

    // 接触点
    const back = R + headHalf + 0.01;
    h0.set(ctx.ballX - dirX * back, ctx.ballY, ctx.ballZ - dirZ * back);
    // 握点
    p.set(
      h0.x - dirX * GRIP_BACK + rightX * GRIP_RIGHT,
      h0.y + GRIP_UP,
      h0.z - dirZ * GRIP_BACK + rightZ * GRIP_RIGHT,
    );
    // 握点 → 接触点
    v.subVectors(h0, p);
    // 后拉方向：后方 0.8 + 上方 0.2 + 右侧 0.3（保证正角度向后上方运动）
    b.set(-dirX * 0.8 + rightX * 0.3, 0.2 * SCALE, -dirZ * 0.8 + rightZ * 0.3);
    // 转轴
    axis.crossVectors(v, b).normalize();
    // 杆头
    head.copy(v).applyAxisAngle(axis, angle).add(p);
    // 杆身方向
    shaftDir.subVectors(p, head).normalize();
    // 杆面法线
    const dot = dirX * shaftDir.x + dirZ * shaftDir.z;
    face.set(dirX, 0, dirZ).addScaledVector(shaftDir, -dot).normalize();
    // 局部基：X = 杆面法线，Y = 杆身方向，Z = X × Y
    zAxis.crossVectors(face, shaftDir);
    mat.makeBasis(face, shaftDir, zAxis);
    mat.setPosition(head);
    group.matrix.copy(mat);
    group.matrixWorldNeedsUpdate = true;
  }

  return {
    init: init,
    setClub: setClub,
    startCharge: startCharge,
    setPower: setPower,
    startSwing: startSwing,
    startFollowThrough: startFollowThrough,
    reset: reset,
    update: update,
    /** 本帧是否到达接触点（由 game 读取后清除） */
    get contact(): boolean {
      return contact;
    },
    /** 当前阶段 */
    get phase(): number {
      return phase;
    },
    /** 当前挥杆角（弧度） */
    get angle(): number {
      return theta;
    },
    /** 锚点（接触点）的世界坐标：击球后球杆留在这里 */
    get anchorX(): number {
      return h0.x;
    },
    get anchorY(): number {
      return h0.y;
    },
    get anchorZ(): number {
      return h0.z;
    },
    /** 是否正在显示 */
    get visible(): boolean {
      return shown && group.visible;
    },
  };
})();
