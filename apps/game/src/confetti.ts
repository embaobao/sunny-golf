import { createRng } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "./config";

/* =========================================================
 * 9.4 Confetti —— 进洞彩带
 *     · 140 片 InstancedMesh 小四边形（instanceColor），从洞杯向上喷出；
 *     · 初速 5–9 m/s，水平散布 2.5 m，重力 6、阻力 1.4，带翻转；
 *     · 寿命 2.2–3.2 秒，落到地面后停住并淡出，全部消失后不再更新矩阵。
 * ========================================================= */

export const Confetti = (() => {
  const F = Config.FEEL.fx.confetti;
  const MAX = F.count;

  let mesh: THREE.InstancedMesh | null = null;
  let geometry!: THREE.PlaneGeometry;
  let material!: THREE.MeshBasicMaterial;
  let alphaAttr!: THREE.InstancedBufferAttribute;

  const px = new Float32Array(MAX);
  const py = new Float32Array(MAX);
  const pz = new Float32Array(MAX);
  const vx = new Float32Array(MAX);
  const vy = new Float32Array(MAX);
  const vz = new Float32Array(MAX);
  const rotX = new Float32Array(MAX);
  const rotY = new Float32Array(MAX);
  const spinX = new Float32Array(MAX);
  const spinY = new Float32Array(MAX);
  const life = new Float32Array(MAX);
  const maxLife = new Float32Array(MAX);
  const alphaArr = new Float32Array(MAX);

  let alive = 0;
  let count = MAX;
  let budget = 1;
  let floorY = 0; // 地面高度：彩带落到这里就停住
  let rng: ReturnType<typeof createRng> = createRng(0xc0ffee);

  // 复用的矩阵与向量：初始化时创建，update 里不再分配
  let matrix!: THREE.Matrix4;
  let quat!: THREE.Quaternion;
  let euler!: THREE.Euler;
  let position!: THREE.Vector3;
  let scale!: THREE.Vector3;
  let color!: THREE.Color;

  function init(scene: THREE.Scene): void {
    matrix = new THREE.Matrix4();
    quat = new THREE.Quaternion();
    euler = new THREE.Euler();
    position = new THREE.Vector3();
    scale = new THREE.Vector3();
    color = new THREE.Color();

    geometry = new THREE.PlaneGeometry(F.size, F.size * 1.4);
    alphaAttr = new THREE.InstancedBufferAttribute(alphaArr, 1);
    geometry.setAttribute("aAlpha", alphaAttr);

    material = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // 每片彩带单独的不透明度（末期淡出）
    material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "attribute float aAlpha;\nvarying float vAlpha;\n" +
        shader.vertexShader.replace("void main() {", "void main() {\n\tvAlpha = aAlpha;");
      shader.fragmentShader =
        "varying float vAlpha;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          "#include <opaque_fragment>\n\tgl_FragColor.a *= vAlpha;",
        );
    };

    mesh = new THREE.InstancedMesh(geometry, material, MAX);
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    mesh.count = count;
    // 初始全部隐藏（缩放为 0）
    scale.setScalar(0);
    for (let i = 0; i < MAX; i++) {
      position.set(0, -1000, 0);
      matrix.compose(position, quat, scale);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.setHex(0xffffff));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
  }

  /** 画质预算：彩带片数按预算缩放（至少 1 片） */
  function setBudget(fx: number): void {
    budget = fx > 0 ? (fx > 1 ? 1 : fx) : 0.05;
    count = Math.max(1, Math.round(MAX * budget));
    if (mesh) mesh.count = count;
  }

  /** 重新设种子：随机数可复现（测试用） */
  function reseed(seed: number): void {
    rng = createRng(seed);
  }

  /** 清空彩带 */
  function clear(): void {
    for (let i = 0; i < MAX; i++) {
      life[i] = 0;
      alphaArr[i] = 0;
    }
    alive = 0;
    if (!mesh) return;
    scale.setScalar(0);
    position.set(0, -1000, 0);
    for (let i = 0; i < MAX; i++) {
      matrix.compose(position, quat, scale);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  /** 从洞杯向上喷出彩带（y 是洞杯处的地面高度） */
  function emit(x: number, y: number, z: number): void {
    if (!mesh) return;
    floorY = y + 0.03;
    const palette = PALETTE;
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const up = F.speedMin + rng() * (F.speedMax - F.speedMin);
      const spread = rng() * F.spread;
      px[i] = x + (rng() - 0.5) * 0.4;
      py[i] = y + 0.1 + rng() * 0.2;
      pz[i] = z + (rng() - 0.5) * 0.4;
      vx[i] = Math.cos(ang) * spread * 0.5;
      vz[i] = Math.sin(ang) * spread * 0.5;
      vy[i] = up;
      rotX[i] = rng() * Math.PI * 2;
      rotY[i] = rng() * Math.PI * 2;
      spinX[i] = (rng() * 2 - 1) * 9;
      spinY[i] = (rng() * 2 - 1) * 9;
      maxLife[i] = life[i] = F.lifeMin + rng() * (F.lifeMax - F.lifeMin);
      alphaArr[i] = 1;
      mesh.setColorAt(i, color.setHex(palette[(rng() * palette.length) | 0]));
    }
    alive = count;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  /** 每帧推进彩带（走游戏时间） */
  function update(simDt: number): void {
    if (!mesh) return;
    if (alive === 0) return; // 全部消失后不再更新矩阵
    let live = 0;
    for (let i = 0; i < count; i++) {
      if (life[i] <= 0) continue;
      life[i] -= simDt;
      if (life[i] <= 0) {
        life[i] = 0;
        alphaArr[i] = 0;
        scale.setScalar(0);
        position.set(0, -1000, 0);
        matrix.compose(position, quat, scale);
        mesh.setMatrixAt(i, matrix);
        continue;
      }
      live++;
      vy[i] -= F.gravity * simDt;
      const f = Math.max(0, 1 - F.drag * simDt);
      vx[i] *= f;
      vy[i] *= f;
      vz[i] *= f;
      px[i] += vx[i] * simDt;
      py[i] += vy[i] * simDt;
      pz[i] += vz[i] * simDt;
      if (py[i] < floorY) {
        // 落到地面：停住并减速，不再翻转，等寿命到了淡出
        py[i] = floorY;
        vy[i] = 0;
        const settle = Math.max(0, 1 - 10 * simDt);
        vx[i] *= settle;
        vz[i] *= settle;
        spinX[i] *= settle;
        spinY[i] *= settle;
      }
      rotX[i] += spinX[i] * simDt;
      rotY[i] += spinY[i] * simDt;
      const k = life[i] / maxLife[i];
      const s = k < 0.25 ? k / 0.25 : 1;
      position.set(px[i], py[i], pz[i]);
      euler.set(rotX[i], rotY[i], 0);
      quat.setFromEuler(euler);
      scale.setScalar(s);
      matrix.compose(position, quat, scale);
      mesh.setMatrixAt(i, matrix);
      alphaArr[i] = Math.min(1, k * 3);
    }
    alive = live;
    mesh.instanceMatrix.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  // 彩带配色（进洞时的喜庆色）
  const PALETTE = [0xff4b4b, 0xffd23f, 0x4fc3ff, 0x8fe262, 0xffffff, 0xff8a3d, 0xff6ec7, 0x7c6bff];

  return {
    init: init,
    emit: emit,
    update: update,
    clear: clear,
    setBudget: setBudget,
    reseed: reseed,
    /** 当前还在飞的彩带片数（调试 / 自动化测试用） */
    get alive(): number {
      return alive;
    },
  };
})();
