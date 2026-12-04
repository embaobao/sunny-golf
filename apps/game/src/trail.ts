import * as THREE from "three";
import { Config } from "./config";

/* =========================================================
 * 9.1 Trail —— 飞行拖尾
 *     · 球在空中时采样：距上一个点 > 0.3 m 或间隔 > 0.05 秒才记一个新点；
 *     · 丝带每个采样点两个顶点，横向方向 = normalize(切线 × 指向相机)；
 *     · 宽度从尾端 0 渐变到头部 0.2 m，片元按到中线的距离柔边、按年龄淡出；
 *     · 头部顶点跟着球走；落地后停在最后一个空中采样点自然淡出。
 * ========================================================= */

export const Trail = (() => {
  const F = Config.FEEL.fx.trail;
  const N = F.samples; // 采样点上限
  const VERTS = N * 2; // 每个采样点两个顶点

  let mesh: THREE.Mesh | null = null;
  let geometry!: THREE.BufferGeometry;
  let material!: THREE.ShaderMaterial;
  let pos!: Float32Array; // 顶点位置
  let sideAttr!: Float32Array; // -1 / +1：到中线的横向距离
  let fadeAttr!: Float32Array; // 按采样年龄算出的不透明度
  let samples!: Float32Array; // 采样点（环形缓冲）
  let times!: Float32Array; // 采样时刻（游戏时间）

  let count = 0; // 有效采样数
  let head = -1; // 最新采样点的下标
  let now = 0; // 当前游戏时间
  let sinceSample = 0; // 距上次采样的游戏时间
  let lastX = 0;
  let lastY = 0;
  let lastZ = 0;
  let budget = 1;
  let activeSamples = N;

  // 复用的向量：模块初始化时创建，update 里不再分配
  let tan!: THREE.Vector3;
  let toCam!: THREE.Vector3;
  let nrm!: THREE.Vector3;

  function init(scene: THREE.Scene): void {
    pos = new Float32Array(VERTS * 3);
    sideAttr = new Float32Array(VERTS);
    fadeAttr = new Float32Array(VERTS);
    samples = new Float32Array(N * 3);
    times = new Float32Array(N);
    tan = new THREE.Vector3();
    toCam = new THREE.Vector3();
    nrm = new THREE.Vector3();

    geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("aSide", new THREE.BufferAttribute(sideAttr, 1));
    geometry.setAttribute("aFade", new THREE.BufferAttribute(fadeAttr, 1));
    const index = new Uint16Array((N - 1) * 6);
    for (let i = 0; i < N - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      const o = i * 6;
      index[o] = a;
      index[o + 1] = b;
      index[o + 2] = c;
      index[o + 3] = b;
      index[o + 4] = d;
      index[o + 5] = c;
    }
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.setDrawRange(0, 0);

    material = new THREE.ShaderMaterial({
      vertexShader: [
        "attribute float aSide;",
        "attribute float aFade;",
        "varying float vSide;",
        "varying float vFade;",
        "void main() {",
        "  vSide = aSide;",
        "  vFade = aFade;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}",
      ].join("\n"),
      fragmentShader: [
        "varying float vSide;",
        "varying float vFade;",
        "void main() {",
        // 横向到中线的距离做柔边
        "  float edge = 1.0 - abs(vSide);",
        "  float a = vFade * smoothstep(0.0, 0.45, edge);",
        "  if (a <= 0.003) discard;",
        "  gl_FragColor = vec4(1.0, 1.0, 1.0, a * 0.7);",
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

  /** 画质预算：可用的采样点数按预算缩放 */
  function setBudget(fx: number): void {
    budget = fx > 0 ? (fx > 1 ? 1 : fx) : 0.05;
    activeSamples = Math.max(2, Math.round(N * budget));
  }

  /** 清空拖尾（切洞 / 复位时用） */
  function clear(): void {
    count = 0;
    head = -1;
    now = 0;
    sinceSample = 0;
    lastX = 0;
    lastY = 0;
    lastZ = 0;
    if (geometry) geometry.setDrawRange(0, 0);
    if (mesh) mesh.visible = false;
  }

  /** 记一个新的采样点 */
  function push(x: number, y: number, z: number): void {
    head = (head + 1) % N;
    const i3 = head * 3;
    samples[i3] = x;
    samples[i3 + 1] = y;
    samples[i3 + 2] = z;
    times[head] = now;
    lastX = x;
    lastY = y;
    lastZ = z;
    if (count < N) count++;
  }

  /**
   * 每帧推进拖尾（走游戏时间）。
   *   · airborne 为真时按条件采样，并把头部顶点贴在球上；
   *   · 落地后不再采样，丝带停在最后一个空中采样点并自然淡出。
   */
  function update(
    simDt: number,
    camera: THREE.PerspectiveCamera,
    bx: number,
    by: number,
    bz: number,
    airborne: boolean,
  ): void {
    if (!mesh) return;
    now += simDt;
    sinceSample += simDt;
    if (airborne) {
      const moved = head < 0 ? 1e9 : Math.hypot(bx - lastX, by - lastY, bz - lastZ);
      if (head < 0 || moved > F.minDist || sinceSample > F.minInterval) {
        push(bx, by, bz);
        sinceSample = 0;
      }
      // 头部顶点取球的当前位置
      if (head >= 0) {
        const i3 = head * 3;
        samples[i3] = bx;
        samples[i3 + 1] = by;
        samples[i3 + 2] = bz;
      }
    }
    rebuild(camera);
  }

  /** 重建丝带几何 */
  function rebuild(camera: THREE.PerspectiveCamera): void {
    if (!mesh) return;
    if (count < 2) {
      mesh.visible = false;
      geometry.setDrawRange(0, 0);
      return;
    }
    // 最旧的采样点下标
    const start = (head - count + 1 + N * 2) % N;
    // 寿命已过的旧点先跳过
    let first = 0;
    while (first < count && now - times[(start + first) % N] >= F.life) first++;
    const limit = Math.min(count - first, activeSamples);
    if (limit < 2) {
      mesh.visible = false;
      geometry.setDrawRange(0, 0);
      return;
    }
    const base = (start + first) % N;
    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;
    for (let i = 0; i < limit; i++) {
      const idx = (base + i) % N;
      const i3 = idx * 3;
      const px = samples[i3];
      const py = samples[i3 + 1];
      const pz = samples[i3 + 2];
      // 切线
      let tx = 0;
      let ty = 0;
      let tz = 0;
      if (i === 0) {
        const j3 = ((base + 1) % N) * 3;
        tx = samples[j3] - px;
        ty = samples[j3 + 1] - py;
        tz = samples[j3 + 2] - pz;
      } else if (i === limit - 1) {
        const j3 = ((base + i - 1) % N) * 3;
        tx = px - samples[j3];
        ty = py - samples[j3 + 1];
        tz = pz - samples[j3 + 2];
      } else {
        const j3 = ((base + i + 1) % N) * 3;
        const k3 = ((base + i - 1 + N) % N) * 3;
        tx = samples[j3] - samples[k3];
        ty = samples[j3 + 1] - samples[k3 + 1];
        tz = samples[j3 + 2] - samples[k3 + 2];
      }
      tan.set(tx, ty, tz);
      toCam.set(camX - px, camY - py, camZ - pz);
      // 横向方向 = normalize(切线 × 指向相机)
      nrm.crossVectors(tan, toCam);
      let len = nrm.length();
      if (len < 1e-6) {
        nrm.set(-tz, 0, tx);
        len = nrm.length();
        if (len < 1e-6) {
          nrm.set(0, 1, 0);
          len = 1;
        }
      }
      nrm.multiplyScalar(1 / len);
      // 宽度：尾端 0 → 头部 headWidth
      const half = F.headWidth * 0.5 * (i / (limit - 1));
      // 按采样年龄淡出
      const age = now - times[idx];
      const fade = age >= F.life ? 0 : 1 - age / F.life;
      const v = i * 2;
      const v3 = v * 3;
      pos[v3] = px + nrm.x * half;
      pos[v3 + 1] = py + nrm.y * half;
      pos[v3 + 2] = pz + nrm.z * half;
      pos[v3 + 3] = px - nrm.x * half;
      pos[v3 + 4] = py - nrm.y * half;
      pos[v3 + 5] = pz - nrm.z * half;
      sideAttr[v] = 1;
      sideAttr[v + 1] = -1;
      fadeAttr[v] = fade;
      fadeAttr[v + 1] = fade;
    }
    geometry.setDrawRange(0, (limit - 1) * 6);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aSide.needsUpdate = true;
    geometry.attributes.aFade.needsUpdate = true;
    mesh.visible = true;
  }

  return {
    init: init,
    update: update,
    clear: clear,
    setBudget: setBudget,
    /** 当前是否有可见的拖尾（调试 / 自动化测试用） */
    get active(): boolean {
      return mesh !== null && mesh.visible;
    },
    /** 环形缓冲里的采样点数 */
    get samples(): number {
      return count;
    },
  };
})();
