import { DEG } from "@sunny-golf/core";
import * as THREE from "three";

/* =========================================================
 * 7. Effects —— 粒子与扩散光环（击球 / 落地 / 沙坑 / 落水 / 进洞）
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
  let vel!: Float32Array;
  let life!: Float32Array;
  let maxLife!: Float32Array;
  let grav!: Float32Array;
  let drag!: Float32Array;
  let baseSize!: Float32Array;
  let cursor = 0;
  let color!: THREE.Color; // 延迟到 init() 中创建
  const rings: Ring[] = [];

  function init(scene: THREE.Scene): void {
    color = new THREE.Color();
    pos = new Float32Array(MAX * 3);
    col = new Float32Array(MAX * 3);
    size = new Float32Array(MAX);
    alpha = new Float32Array(MAX);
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

    material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: [
        "attribute vec3 aColor;",
        "attribute float aSize;",
        "attribute float aAlpha;",
        "uniform float uScale;",
        "varying vec3 vColor;",
        "varying float vAlpha;",
        "void main() {",
        "  vColor = aColor;",
        "  vAlpha = aAlpha;",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_PointSize = aSize * uScale / max(0.1, -mv.z);", // aSize 以世界单位计
        "  gl_Position = projectionMatrix * mv;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor;",
        "varying float vAlpha;",
        "void main() {",
        "  float d = length(gl_PointCoord - 0.5);",
        "  if (d > 0.5) discard;",
        "  gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.3, d));",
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

  /**
   * 发射一批粒子。
   * o: { x, y, z, count, colors[], speed, up, spread, size, life, gravity, drag, radius }
   */
  function burst(o: BurstOptions): void {
    if (!points) return;
    const count = o.count || 12;
    const colors = o.colors;
    const speed = o.speed || 3;
    const up = o.up || 0;
    const spread = o.spread == null ? 1 : o.spread;
    const radius = o.radius || 0;
    for (let i = 0; i < count; i++) {
      const idx = cursor;
      cursor = (cursor + 1) % MAX;
      const i3 = idx * 3;
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.45 + Math.random() * 0.75);
      pos[i3] = o.x + (Math.random() - 0.5) * radius;
      pos[i3 + 1] = o.y + (Math.random() - 0.5) * radius * 0.4;
      pos[i3 + 2] = o.z + (Math.random() - 0.5) * radius;
      vel[i3] = Math.cos(ang) * spread * sp + (o.vx || 0);
      vel[i3 + 1] = up * (0.5 + Math.random() * 0.8) + Math.random() * sp * 0.35;
      vel[i3 + 2] = Math.sin(ang) * spread * sp + (o.vz || 0);
      if (colors && colors.length) color.set(colors[(Math.random() * colors.length) | 0]);
      else color.set(o.color || 0xffffff);
      col[i3] = color.r;
      col[i3 + 1] = color.g;
      col[i3 + 2] = color.b;
      baseSize[idx] = (o.size || 0.3) * (0.6 + Math.random() * 0.8);
      maxLife[idx] = life[idx] = (o.life || 0.8) * (0.6 + Math.random() * 0.7);
      grav[idx] = o.gravity == null ? 9 : o.gravity;
      drag[idx] = o.drag || 0.6;
      alpha[idx] = 1;
      size[idx] = baseSize[idx];
    }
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
    }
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
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) continue;
      life[i] -= simDt;
      if (life[i] <= 0) {
        alpha[i] = 0;
        size[i] = 0;
        continue;
      }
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
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aColor.needsUpdate = true;
    geometry.attributes.aSize.needsUpdate = true;
    geometry.attributes.aAlpha.needsUpdate = true;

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

  return { init: init, resize: resize, burst: burst, ring: ring, clear: clear, update: update };
})();
