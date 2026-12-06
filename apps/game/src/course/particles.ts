import { createRng } from "@sunny-golf/core";
import * as THREE from "three";
import type { Owned } from "./resources";
import type { Theme } from "./themes";

/* =========================================================
 * 环境粒子：樱花花瓣与枫叶、飘雪、沙尘、浮尘
 *   · 按主题分配：meadow 浮尘、desert 沙尘、sakura 花瓣与枫叶、snow 飘雪；
 *   · 每类一个 InstancedMesh，实例数按画质预算缩放（mesh.count）；
 *   · 盒子跟着镜头注视点移动，粒子在盒子里循环；
 *   · 菜单状态隐藏（setPlaying）：菜单画面必须与 1.0 逐像素一致；
 *   · 更新循环零分配：状态全在类型化数组里，每帧只写矩阵。
 * ========================================================= */

/** 粒子盒子的尺寸（米） */
const BOX_X = 38;
const BOX_Y = 17;
const BOX_Z = 38;

/** 一类粒子的参数 */
interface KindSpec {
  /** 名字（调试用） */
  name: string;
  /** 最大实例数 */
  max: number;
  /** 单片的大小 */
  size: number;
  /** 下落速度 (m/s) */
  fall: number;
  /** 横向摆动的幅度 (m/s) */
  sway: number;
  /** 自转速度 */
  spin: number;
  /** 颜色 */
  color: number;
  /** 实例颜色扰动（0 表示不扰动） */
  jitter: number;
}

/** 一类粒子的运行时状态 */
interface Kind {
  spec: KindSpec;
  mesh: THREE.InstancedMesh;
  /** 实际显示的实例数 */
  active: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  fall: Float32Array;
  sway: Float32Array;
  spin: Float32Array;
  phase: Float32Array;
  scale: Float32Array;
}

/** 各地形对应的粒子 */
const THEME_PARTICLES: Record<string, KindSpec[]> = {
  meadow: [
    {
      name: "浮尘",
      max: 60,
      size: 0.05,
      fall: 0.12,
      sway: 0.5,
      spin: 0.6,
      color: 0xfff3c0,
      jitter: 0.1,
    },
  ],
  desert: [
    {
      name: "沙尘",
      max: 90,
      size: 0.06,
      fall: 0.25,
      sway: 1.5,
      spin: 1.2,
      color: 0xe6cf9a,
      jitter: 0.12,
    },
  ],
  sakura: [
    {
      name: "花瓣",
      max: 70,
      size: 0.16,
      fall: 0.75,
      sway: 0.8,
      spin: 1.6,
      color: 0xffc2d8,
      jitter: 0.12,
    },
    {
      name: "枫叶",
      max: 40,
      size: 0.18,
      fall: 1.05,
      sway: 0.7,
      spin: 2.1,
      color: 0xf08a3c,
      jitter: 0.14,
    },
  ],
  snow: [
    {
      name: "飘雪",
      max: 110,
      size: 0.08,
      fall: 0.45,
      sway: 0.45,
      spin: 0.9,
      color: 0xffffff,
      jitter: 0.04,
    },
  ],
};

/* ---------- 复用的临时对象（不是每帧新建） ---------- */
const dummy = new THREE.Object3D();
const color = new THREE.Color();

let group: THREE.Group | null = null;
let kinds: Kind[] = [];
let playing = false;
let budget = 1;
let rng: () => number = createRng(0x2b17f0);

/** 建一类粒子：几何体、材质与实例网格 */
function buildKind(spec: KindSpec, parent: THREE.Group, own: Owned): Kind {
  const geo = new THREE.PlaneGeometry(spec.size, spec.size * 0.75);
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    flatShading: true,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, spec.max);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  parent.add(mesh);

  const kind: Kind = {
    spec: spec,
    mesh: mesh,
    active: spec.max,
    x: new Float32Array(spec.max),
    y: new Float32Array(spec.max),
    z: new Float32Array(spec.max),
    fall: new Float32Array(spec.max),
    sway: new Float32Array(spec.max),
    spin: new Float32Array(spec.max),
    phase: new Float32Array(spec.max),
    scale: new Float32Array(spec.max),
  };
  for (let i = 0; i < spec.max; i++) {
    kind.x[i] = (rng() - 0.5) * BOX_X;
    kind.y[i] = (rng() - 0.5) * BOX_Y;
    kind.z[i] = (rng() - 0.5) * BOX_Z;
    kind.fall[i] = spec.fall * (0.75 + rng() * 0.5);
    kind.sway[i] = spec.sway * (0.6 + rng() * 0.8);
    kind.spin[i] = spec.spin * (0.6 + rng() * 0.8) * (rng() < 0.5 ? -1 : 1);
    kind.phase[i] = rng() * Math.PI * 2;
    kind.scale[i] = 0.7 + rng() * 0.6;
  }
  // 初始矩阵
  for (let i = 0; i < spec.max; i++) {
    dummy.position.set(kind.x[i], kind.y[i], kind.z[i]);
    dummy.rotation.set(0, 0, kind.phase[i]);
    dummy.scale.setScalar(kind.scale[i]);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    color.setHex(spec.color).offsetHSL(0, 0, (rng() - 0.5) * spec.jitter);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  own.geo.push(geo);
  own.mat.push(mat);
  own.inst.push(mesh);
  return kind;
}

/** 按主题生成环境粒子 */
export function buildParticles(theme: Theme, seed: number, parent: THREE.Group, own: Owned): void {
  dispose();
  const specs = THEME_PARTICLES[theme.id] ?? THEME_PARTICLES.meadow;
  rng = createRng(seed ^ 0x51a3d7);
  const container = new THREE.Group();
  container.name = "particles";
  container.visible = playing;
  for (let i = 0; i < specs.length; i++) {
    kinds.push(buildKind(specs[i], container, own));
  }
  parent.add(container);
  group = container;
  setBudget(budget);
}

/** 画质预算：实例数按预算缩放 */
export function setBudget(fx: number): void {
  budget = fx > 0 ? Math.min(fx, 1) : 0.05;
  for (let i = 0; i < kinds.length; i++) {
    const kind = kinds[i];
    kind.active = Math.max(1, Math.round(kind.spec.max * budget));
    kind.mesh.count = kind.active;
  }
}

/** 只在对局状态显示；菜单状态必须完全隐藏 */
export function setPlaying(on: boolean): void {
  playing = on;
  if (group) group.visible = on;
}

/**
 * 每帧推进粒子。盒子跟着镜头注视点移动，粒子落到盒底就回到盒顶。
 * 零分配：状态全在类型化数组里，每帧只写实例矩阵。
 */
export function update(dt: number, time: number, cx: number, cy: number, cz: number): void {
  if (!group) return;
  if (!playing) {
    group.visible = false;
    return;
  }
  group.visible = true;
  group.position.set(cx, cy, cz);

  const halfX = BOX_X / 2;
  const halfY = BOX_Y / 2;
  const halfZ = BOX_Z / 2;
  for (let k = 0; k < kinds.length; k++) {
    const kind = kinds[k];
    const mesh = kind.mesh;
    const n = kind.active;
    for (let i = 0; i < n; i++) {
      let x = kind.x[i];
      let y = kind.y[i] - kind.fall[i] * dt;
      let z = kind.z[i];
      // 横向摆动：正弦漂移，风大时飘得远
      const phase = kind.phase[i];
      x += Math.sin(time * 1.3 + phase) * kind.sway[i] * dt;
      z += Math.cos(time * 1.1 + phase) * kind.sway[i] * dt;
      // 落到盒底就回到盒顶（顺便换个水平位置）
      if (y < -halfY) {
        y += BOX_Y;
        x = (rng() - 0.5) * BOX_X;
        z = (rng() - 0.5) * BOX_Z;
      }
      if (x > halfX) x -= BOX_X;
      else if (x < -halfX) x += BOX_X;
      if (z > halfZ) z -= BOX_Z;
      else if (z < -halfZ) z += BOX_Z;
      kind.x[i] = x;
      kind.y[i] = y;
      kind.z[i] = z;
      dummy.position.set(x, y, z);
      dummy.rotation.set(
        kind.spin[i] * time,
        kind.spin[i] * 0.7 * time + phase,
        phase + kind.spin[i] * time * 0.3,
      );
      dummy.scale.setScalar(kind.scale[i]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/** 释放本洞的粒子 */
export function dispose(): void {
  if (group) {
    if (group.parent) group.parent.remove(group);
    group = null;
  }
  kinds = [];
}

/** 对外接口 */
export const Particles = {
  build: buildParticles,
  dispose: dispose,
  setPlaying: setPlaying,
  setBudget: setBudget,
  update: update,
  /** 当前是否显示（菜单状态应为 false） */
  get visible(): boolean {
    return group ? group.visible : false;
  },
  /** 正在显示的粒子总数（调试 / 自动化测试用） */
  get count(): number {
    let n = 0;
    for (let i = 0; i < kinds.length; i++) n += kinds[i].active;
    return n;
  },
};
