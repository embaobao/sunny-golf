import { clamp, createRng } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "./config";

/* =========================================================
 * 9.2 SpeedLines —— 速度线
 *     · 18 条细长四边形：长轴沿速度方向，宽度方向朝相机；
 *     · 球速 10–22 m/s 之间线性淡入，整体不透明度不超过 0.35；
 *     · 在球前方 8–14 m、半径 0.8–2.6 m 的圆柱内生成，被球越过后退到 6 m 以外再重生。
 * ========================================================= */

export const SpeedLines = (() => {
  const F = Config.FEEL.fx.speedLines;
  const COUNT = F.count;
  const VERTS = COUNT * 4;

  let mesh: THREE.Mesh | null = null;
  let geometry!: THREE.BufferGeometry;
  let material!: THREE.ShaderMaterial;
  let pos!: Float32Array; // 顶点位置
  let fadeAttr!: Float32Array; // 每条线的不透明度

  const lx = new Float32Array(COUNT); // 每条线的位置
  const ly = new Float32Array(COUNT);
  const lz = new Float32Array(COUNT);
  const lenScale = new Float32Array(COUNT); // 长度系数（生成时定下）
  const lfade = new Float32Array(COUNT); // 当前不透明度

  let budget = 1;
  let count = COUNT; // 实际启用的线条数
  let alive = 0; // 正在显示的线条数
  let rng: ReturnType<typeof createRng> = createRng(0x51eed2);
  // 复用的向量：取相机前向
  const dir = new THREE.Vector3();

  function init(scene: THREE.Scene): void {
    pos = new Float32Array(VERTS * 3);
    fadeAttr = new Float32Array(VERTS);

    geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("aFade", new THREE.BufferAttribute(fadeAttr, 1));
    const index = new Uint16Array(COUNT * 6);
    for (let i = 0; i < COUNT; i++) {
      const v = i * 4;
      const o = i * 6;
      index[o] = v;
      index[o + 1] = v + 1;
      index[o + 2] = v + 2;
      index[o + 3] = v + 1;
      index[o + 4] = v + 3;
      index[o + 5] = v + 2;
    }
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.setDrawRange(0, 0);

    material = new THREE.ShaderMaterial({
      vertexShader: [
        "attribute float aFade;",
        "varying float vFade;",
        "void main() {",
        "  vFade = aFade;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}",
      ].join("\n"),
      fragmentShader: [
        "varying float vFade;",
        "void main() {",
        "  if (vFade <= 0.002) discard;",
        "  gl_FragColor = vec4(1.0, 1.0, 1.0, vFade);",
        "  #include <colorspace_fragment>",
        "}",
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.visible = false;
    scene.add(mesh);
  }

  /** 画质预算：线条数按预算缩放（至少 1 条） */
  function setBudget(fx: number): void {
    budget = fx > 0 ? (fx > 1 ? 1 : fx) : 0.05;
    count = Math.max(1, Math.round(COUNT * budget));
  }

  /** 重新设种子：随机数可复现（测试用） */
  function reseed(seed: number): void {
    rng = createRng(seed);
  }

  /** 清空速度线 */
  function clear(): void {
    for (let i = 0; i < COUNT; i++) {
      lfade[i] = 0;
      lx[i] = 0;
      ly[i] = 0;
      lz[i] = 0;
    }
    alive = 0;
    if (geometry) geometry.setDrawRange(0, 0);
    if (mesh) mesh.visible = false;
  }

  /** 在球前方的圆柱里生成一条线 */
  function spawn(i: number, bx: number, by: number, bz: number, ax: number, az: number): void {
    const ahead = F.near + rng() * (F.far - F.near);
    const radius = F.radiusMin + rng() * (F.radiusMax - F.radiusMin);
    const ang = rng() * Math.PI * 2;
    // 圆柱的横截面：垂直于前进方向的水平方向 + 竖直方向
    const rx = -az;
    const rz = ax;
    const cx = Math.cos(ang) * radius;
    const cy = Math.sin(ang) * radius;
    lx[i] = bx + ax * ahead + rx * cx;
    ly[i] = by + cy;
    lz[i] = bz + az * ahead + rz * cx;
    lenScale[i] = 0.75 + rng() * 0.5;
    lfade[i] = 0;
  }

  /**
   * 每帧推进速度线（走游戏时间）。
   *   · 球速决定整体不透明度与线条长度；
   *   · 被球越过的线条退到 6 m 以外再重生。
   */
  function update(
    simDt: number,
    camera: THREE.PerspectiveCamera,
    bx: number,
    by: number,
    bz: number,
    vx: number,
    vy: number,
    vz: number,
    airborne: boolean,
  ): void {
    if (!mesh) return;
    const speed = Math.hypot(vx, vy, vz);
    const k = clamp((speed - F.speedMin) / (F.speedMax - F.speedMin), 0, 1);
    const target = k * F.opacity;
    // 前进方向用水平速度；太慢时退回相机前方
    let ax = vx;
    let az = vz;
    let alen = Math.hypot(ax, az);
    if (alen < 0.5) {
      camera.getWorldDirection(dir);
      ax = dir.x;
      az = dir.z;
      alen = Math.hypot(ax, az);
      if (alen < 1e-4) {
        ax = 0;
        az = -1;
        alen = 1;
      }
    }
    ax /= alen;
    az /= alen;

    const step = Math.min(1, 8 * simDt);
    let shown = 0;
    for (let i = 0; i < count; i++) {
      // 球越过这条线：退到远处再重生
      const behind = (lx[i] - bx) * ax + (lz[i] - bz) * az;
      if (lfade[i] <= 0 || behind < -F.respawn) {
        spawn(i, bx, by, bz, ax, az);
      }
      if (k <= 0 || !airborne) {
        lfade[i] = Math.max(0, lfade[i] - F.opacity * step);
      } else {
        lfade[i] += (target - lfade[i]) * step;
        if (lfade[i] > F.opacity) lfade[i] = F.opacity;
      }
      if (lfade[i] <= 0.002) {
        // 已经淡出的线：把顶点的不透明度清零，否则会留下上一帧的残影
        const f = i * 4;
        fadeAttr[f] = 0;
        fadeAttr[f + 1] = 0;
        fadeAttr[f + 2] = 0;
        fadeAttr[f + 3] = 0;
        continue;
      }
      shown++;
      writeQuad(i, camera, ax, az, k);
    }
    // 没启用的线条清掉
    for (let i = count; i < COUNT; i++) lfade[i] = 0;
    alive = shown;
    if (shown === 0) {
      mesh.visible = false;
      geometry.setDrawRange(0, 0);
      return;
    }
    geometry.setDrawRange(0, count * 6);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aFade.needsUpdate = true;
    mesh.visible = true;
  }

  /** 写出一条线的四个顶点 */
  function writeQuad(
    i: number,
    camera: THREE.PerspectiveCamera,
    ax: number,
    az: number,
    k: number,
  ): void {
    const px = lx[i];
    const py = ly[i];
    const pz = lz[i];
    // 长度随速度变化（2–5 m）
    const half = (F.lengthMin + (F.lengthMax - F.lengthMin) * k) * lenScale[i] * 0.5;
    // 宽度方向朝相机：取 normalize(长轴 × 指向相机)，四边形才会正对镜头
    const tx = camera.position.x - px;
    const ty = camera.position.y - py;
    const tz = camera.position.z - pz;
    let wx = -az * ty;
    let wy = az * tx - ax * tz;
    let wz = ax * ty;
    let wlen = Math.hypot(wx, wy, wz);
    if (wlen < 1e-5) {
      // 长轴与视线重合：退回到竖直方向
      wx = -az;
      wy = 0;
      wz = ax;
      wlen = 1;
    }
    wx /= wlen;
    wy /= wlen;
    wz /= wlen;
    const hw = F.width * 0.5;
    const v = i * 4;
    const v3 = v * 3;
    // 后左 / 后右 / 前左 / 前右
    pos[v3] = px - ax * half - wx * hw;
    pos[v3 + 1] = py - wy * hw;
    pos[v3 + 2] = pz - az * half - wz * hw;
    pos[v3 + 3] = px - ax * half + wx * hw;
    pos[v3 + 4] = py + wy * hw;
    pos[v3 + 5] = pz - az * half + wz * hw;
    pos[v3 + 6] = px + ax * half - wx * hw;
    pos[v3 + 7] = py - wy * hw;
    pos[v3 + 8] = pz + az * half - wz * hw;
    pos[v3 + 9] = px + ax * half + wx * hw;
    pos[v3 + 10] = py + wy * hw;
    pos[v3 + 11] = pz + az * half + wz * hw;
    const a = lfade[i];
    fadeAttr[v] = a;
    fadeAttr[v + 1] = a;
    fadeAttr[v + 2] = a;
    fadeAttr[v + 3] = a;
  }

  return {
    init: init,
    update: update,
    clear: clear,
    setBudget: setBudget,
    reseed: reseed,
    /** 当前是否有可见的速度线（调试 / 自动化测试用） */
    get active(): boolean {
      return mesh !== null && mesh.visible;
    },
    /** 正在显示的线条数 */
    get alive(): number {
      return alive;
    },
  };
})();
