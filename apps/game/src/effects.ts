import { createRng, DEG } from "@sunny-golf/core";
import * as THREE from "three";

/* =========================================================
 * 7. Effects —— 粒子与扩散光环（击球 / 落地 / 沙坑 / 落水 / 进洞）
 *     粒子带"柔度"属性：草屑是清晰的小颗粒（0），沙尘是大而柔的团（1）。
 * ========================================================= */

/** 一次粒子发射的参数 */
export interface BurstOptions {
  x: number;
  y: number;
  z: number;
  count?: number;
  colors?: readonly number[];
  color?: number;
  speed?: number;
  up?: number;
  spread?: number;
  size?: number;
  life?: number;
  gravity?: number;
  drag?: number;
  radius?: number;
  vx?: number;
  vz?: number;
  /** 柔度：0 = 清晰小颗粒，1 = 大而柔的团 */
  soft?: number;
}

/** 特效的只读状态（调试 / 自动化测试用） */
export interface EffectsStats {
  /** 存活粒子数 */
  alive: number;
  /** 存活粒子里柔度大于 0.5 的数量（沙尘团） */
  softAlive: number;
  /** 存活粒子的最大柔度 */
  maxSoft: number;
  /** 当前特效预算（画质档位给的 0..1） */
  budget: number;
}

/** 光环对象池中的一环 */
interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  dur: number;
  max: number;
}

export const Effects = (() => {
  const MAX = 480;
  /** 光环对象池大小：击球、落地、落水、进洞可能同时出现 */
  const RING_POOL = 10;
  let points: THREE.Points | null = null;
  let geometry!: THREE.BufferGeometry;
  let material!: THREE.ShaderMaterial;
  let pos!: Float32Array;
  let col!: Float32Array;
  let size!: Float32Array;
  let alpha!: Float32Array;
  let soft!: Float32Array;
  let vel!: Float32Array;
  let life!: Float32Array;
  let maxLife!: Float32Array;
  let grav!: Float32Array;
  let drag!: Float32Array;
  let baseSize!: Float32Array;
  let cursor = 0;
  let color!: THREE.Color; // 延迟到 init() 中创建
  let rng: ReturnType<typeof createRng> = createRng(0x5eed1e);
  let budget = 1; // 画质档位给的特效预算
  let aliveCount = 0; // 上一帧的存活粒子数
  let pendingUpload = false; // 有粒子刚被清掉时仍需上传一次缓冲
  const rings: Ring[] = [];

  // 复用的统计对象：测试读取时不分配
  const statsObj: EffectsStats = { alive: 0, softAlive: 0, maxSoft: 0, budget: 1 };

  function init(scene: THREE.Scene): void {
    color = new THREE.Color();
    pos = new Float32Array(MAX * 3);
    col = new Float32Array(MAX * 3);
    size = new Float32Array(MAX);
    alpha = new Float32Array(MAX);
    soft = new Float32Array(MAX);
    vel = new Float32Array(MAX * 3);
    life = new Float32Array(MAX);
    maxLife = new Float32Array(MAX);
    grav = new Float32Array(MAX);
    drag = new Float32Array(MAX);
    baseSize = new Float32Array(MAX);

    geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geometry.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geometry.setAttribute("aSoft", new THREE.BufferAttribute(soft, 1));

    material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: [
        "attribute vec3 aColor;",
        "attribute float aSize;",
        "attribute float aAlpha;",
        "attribute float aSoft;",
        "uniform float uScale;",
        "varying vec3 vColor;",
        "varying float vAlpha;",
        "varying float vSoft;",
        "void main() {",
        "  vColor = aColor;",
        "  vAlpha = aAlpha;",
        "  vSoft = aSoft;",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_PointSize = aSize * uScale * (1.0 + 0.9 * aSoft) / max(0.1, -mv.z);",
        "  gl_Position = projectionMatrix * mv;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor;",
        "varying float vAlpha;",
        "varying float vSoft;",
        "void main() {",
        "  float d = length(gl_PointCoord - 0.5);",
        "  if (d > 0.5) discard;",
        "  // 柔度 0：清晰小颗粒；柔度 1：大而柔的团",
        "  float core = mix(0.34, 0.04, vSoft);",
        "  float a = 1.0 - smoothstep(core, 0.5, d);",
        "  gl_FragColor = vec4(vColor, vAlpha * a);",
        "  #include <colorspace_fragment>",
        "}",
      ].join("\n"),
      transparent: true,
      depthWrite: false,
    });

    points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 6;
    scene.add(points);

    // 光环对象池
    const ringGeo = new THREE.RingGeometry(0.82, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < RING_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      scene.add(mesh);
      rings.push({ mesh: mesh, mat: mat, t: 0, dur: 1, max: 3 });
    }
  }

  /** 让粒子的大小以"世界单位"解释：uScale = 画布像素高度 / (2·tan(fov/2)) */
  function resize(pixelHeight: number, fovDeg: number): void {
    if (!material) return;
    material.uniforms.uScale.value = pixelHeight / (2 * Math.tan((fovDeg * DEG) / 2));
  }

  /** 画质档位给的特效预算：粒子数量按它缩放（至少 1 个） */
  function setBudget(fx: number): void {
    budget = fx > 0 ? (fx > 1 ? 1 : fx) : 0.05;
    statsObj.budget = budget;
  }

  /** 重新设种子：随机数可复现（测试用） */
  function reseed(seed: number): void {
    rng = createRng(seed);
  }

  /**
   * 发射一批粒子。
   * o: { x, y, z, count, colors[], speed, up, spread, size, life, gravity, drag, radius, soft }
   */
  function burst(o: BurstOptions): void {
    if (!points) return;
    const count = Math.max(1, Math.round((o.count || 12) * budget));
    const colors = o.colors;
    const speed = o.speed || 3;
    const up = o.up || 0;
    const spread = o.spread == null ? 1 : o.spread;
    const radius = o.radius || 0;
    const softBase = o.soft || 0;
    for (let i = 0; i < count; i++) {
      const idx = cursor;
      cursor = (cursor + 1) % MAX;
      const i3 = idx * 3;
      const ang = rng() * Math.PI * 2;
      const sp = speed * (0.45 + rng() * 0.75);
      pos[i3] = o.x + (rng() - 0.5) * radius;
      pos[i3 + 1] = o.y + (rng() - 0.5) * radius * 0.4;
      pos[i3 + 2] = o.z + (rng() - 0.5) * radius;
      vel[i3] = Math.cos(ang) * spread * sp + (o.vx || 0);
      vel[i3 + 1] = up * (0.5 + rng() * 0.8) + rng() * sp * 0.35;
      vel[i3 + 2] = Math.sin(ang) * spread * sp + (o.vz || 0);
      if (colors && colors.length) color.set(colors[(rng() * colors.length) | 0]);
      else color.set(o.color || 0xffffff);
      col[i3] = color.r;
      col[i3 + 1] = color.g;
      col[i3 + 2] = color.b;
      baseSize[idx] = (o.size || 0.3) * (0.6 + rng() * 0.8);
      maxLife[idx] = life[idx] = (o.life || 0.8) * (0.6 + rng() * 0.7);
      grav[idx] = o.gravity == null ? 9 : o.gravity;
      drag[idx] = o.drag || 0.6;
      soft[idx] = softBase > 0 ? Math.min(1, softBase * (0.85 + rng() * 0.3)) : 0;
      alpha[idx] = 1;
      size[idx] = baseSize[idx];
    }
    pendingUpload = true;
  }

  /** 在地面上放一个向外扩散的光环 */
  function ring(
    x: number,
    y: number,
    z: number,
    hex: number,
    maxScale?: number,
    duration?: number,
  ): void {
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (r.t > 0) continue;
      r.t = r.dur = duration || 0.7;
      r.max = maxScale || 3;
      r.mat.color.set(hex);
      r.mesh.position.set(x, y, z);
      r.mesh.scale.setScalar(0.2);
      r.mesh.visible = true;
      return;
    }
  }

  /** 立即清空全部粒子与光环（渲染基线复位用） */
  function clear(): void {
    for (let i = 0; i < MAX; i++) {
      life[i] = 0;
      alpha[i] = 0;
      size[i] = 0;
      soft[i] = 0;
    }
    aliveCount = 0;
    pendingUpload = true;
    for (let i = 0; i < rings.length; i++) {
      rings[i].t = 0;
      rings[i].mesh.visible = false;
    }
  }

  /**
   * 每帧推进特效。
   *   · 粒子走游戏时间（慢动作与命中停顿时冻结）
   *   · 光环走真实时间（停顿期间照常扩散）
   *   · 粒子大小按当前视场角折算成世界单位，所以每帧按 camera.fov 重算 uScale
   */
  function update(
    simDt: number,
    realDt: number,
    camera: THREE.PerspectiveCamera,
    pixelHeight: number,
  ): void {
    if (!points) return;
    // 粒子尺寸以世界单位解释：uScale = 画布像素高度 / (2·tan(fov/2))
    material.uniforms.uScale.value = pixelHeight / (2 * Math.tan((camera.fov * DEG) / 2));
    let alive = 0;
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) continue;
      life[i] -= simDt;
      if (life[i] <= 0) {
        alpha[i] = 0;
        size[i] = 0;
        continue;
      }
      alive++;
      const i3 = i * 3;
      vel[i3 + 1] -= grav[i] * simDt;
      const f = Math.max(0, 1 - drag[i] * simDt);
      vel[i3] *= f;
      vel[i3 + 1] *= f;
      vel[i3 + 2] *= f;
      pos[i3] += vel[i3] * simDt;
      pos[i3 + 1] += vel[i3 + 1] * simDt;
      pos[i3 + 2] += vel[i3 + 2] * simDt;
      const k = life[i] / maxLife[i];
      alpha[i] = Math.min(1, k * 2.2);
      size[i] = baseSize[i] * (0.5 + 0.5 * k);
    }
    // 没有存活粒子时不上传属性缓冲（但刚清空的那一帧要上传一次，把残留抹掉）
    if (alive > 0 || aliveCount > 0 || pendingUpload) {
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.aColor.needsUpdate = true;
      geometry.attributes.aSize.needsUpdate = true;
      geometry.attributes.aAlpha.needsUpdate = true;
      geometry.attributes.aSoft.needsUpdate = true;
      pendingUpload = false;
    }
    aliveCount = alive;

    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (r.t <= 0) continue;
      r.t -= realDt;
      if (r.t <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const k = 1 - r.t / r.dur;
      const eased = 1 - (1 - k) * (1 - k) * (1 - k);
      r.mesh.scale.setScalar(0.2 + (r.max - 0.2) * eased);
      r.mat.opacity = (1 - k) * 0.9;
    }
  }

  /** 只读状态快照（调试 / 自动化测试用） */
  function stats(): EffectsStats {
    let alive = 0;
    let softAlive = 0;
    let maxSoft = 0;
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) continue;
      alive++;
      if (soft[i] > 0.5) softAlive++;
      if (soft[i] > maxSoft) maxSoft = soft[i];
    }
    statsObj.alive = alive;
    statsObj.softAlive = softAlive;
    statsObj.maxSoft = maxSoft;
    statsObj.budget = budget;
    return statsObj;
  }

  return {
    init: init,
    resize: resize,
    burst: burst,
    ring: ring,
    clear: clear,
    update: update,
    setBudget: setBudget,
    reseed: reseed,
    stats: stats,
  };
})();
