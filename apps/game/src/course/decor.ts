import { type CourseModel, createRng } from "@sunny-golf/core";
import * as THREE from "three";
import { type PathPoint, pickRoughSpot, type Spot } from "./placement";
import type { Owned } from "./resources";
import type { Theme } from "./themes";

/* =========================================================
 * 点缀物：草丛、花与灌木
 *   · 位置由 createRng(def.seed ^ 常量) 派生：同一座球场每次生成都一样，
 *     换个种子就是另一片点缀；
 *   · 草丛与花落在长草与出界区：球道、果岭、沙坑与水面上一律不放，
 *     不影响击球，截图里也不该看到点缀物压在球道上；
 *   · 灌木有体积、又没有碰撞，只放在出界区：球进不去，不会出现球穿过灌木；
 *   · 全部用 InstancedMesh，每类只占 1–2 次绘制调用；
 *   · 菜单状态隐藏（setPlaying），菜单画面必须与 1.0 逐像素一致。
 * ========================================================= */

/** 点缀物位置的种子偏移：不能挤掉地形、动物与植被用的随机序列 */
const DECOR_SEED = 0x27d4eb2f;

/** 每类点缀物的数量 */
const GRASS_COUNT = 520;
const FLOWER_COUNT = 170;
const BUSH_COUNT = 110;

/* ---------- 复用的临时对象（建场时用，不是每帧） ---------- */
const dummy = new THREE.Object3D();
const color = new THREE.Color();

/** 当前球场的点缀物 */
let group: THREE.Group | null = null;
let playing = false;
/** 画质预算：点缀物密度（0..1） */
let budget = 1;
/** 每类点缀物的实例网格与实际放下的数量 */
const meshes: Record<string, THREE.InstancedMesh | null> = {
  grass: null,
  stem: null,
  head: null,
  bush: null,
};
const placed: Record<string, number> = { grass: 0, stem: 0, head: 0, bush: 0 };

/** 草丛：几片细长的叶子交叉在一起 */
function buildGrass(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.ConeGeometry(0.055, 0.46, 4);
    blade.translate(0, 0.23, 0);
    blade.rotateZ((i - 1) * 0.32);
    blade.rotateY(i * 1.05);
    blade.translate((i - 1) * 0.07, 0, (i - 1) * 0.05);
    parts.push(blade);
  }
  return mergeSimple(parts);
}

/** 花的茎与花心：分开的两个几何体，花心才有颜色变化 */
function buildStem(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.018, 0.026, 0.36, 5);
  geo.translate(0, 0.18, 0);
  return geo;
}

function buildFlowerHead(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.1, 0);
  geo.scale(1, 0.75, 1);
  geo.translate(0, 0.4, 0);
  return geo;
}

/** 灌木：两团压扁的球 */
function buildBush(): THREE.BufferGeometry {
  const a = new THREE.IcosahedronGeometry(0.42, 0);
  a.scale(1, 0.8, 1);
  a.translate(-0.16, 0.34, 0.05);
  const b = new THREE.IcosahedronGeometry(0.32, 0);
  b.scale(1, 0.8, 1);
  b.translate(0.22, 0.26, -0.12);
  return mergeSimple([a, b]);
}

/** 合并几个几何体（只处理位置、法线与索引） */
function mergeSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let total = 0;
  for (let i = 0; i < parts.length; i++) total += parts[i].attributes.position.count;
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const index: number[] = [];
  let vo = 0;
  let base = 0;
  for (let i = 0; i < parts.length; i++) {
    const src = parts[i].attributes.position;
    const srcN = parts[i].attributes.normal;
    for (let k = 0; k < src.count; k++) {
      position[vo] = src.getX(k);
      position[vo + 1] = src.getY(k);
      position[vo + 2] = src.getZ(k);
      normal[vo] = srcN.getX(k);
      normal[vo + 1] = srcN.getY(k);
      normal[vo + 2] = srcN.getZ(k);
      vo += 3;
    }
    const idx = parts[i].index;
    if (idx) {
      for (let k = 0; k < idx.count; k++) index.push(idx.getX(k) + base);
    } else {
      for (let k = 0; k < src.count; k++) index.push(k + base);
    }
    base += src.count;
    parts[i].dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 在长草与出界区里撒下 n 个点缀。
 * 位置由 rng 派生；落在球道、果岭、沙坑与水面上的直接跳过。
 */
function scatter(
  course: CourseModel,
  rng: () => number,
  mesh: THREE.InstancedMesh,
  count: number,
  scaleMin: number,
  scaleMax: number,
  base: THREE.Color | null,
  hueJitter: number,
  /** 有体积又没有碰撞的（灌木）：只放在出界区 */
  solid: boolean,
): void {
  const spot: Spot = { x: 0, z: 0 };
  const scratch: PathPoint = { x: 0, z: 0, dx: 0, dz: -1 };
  const limit = solid ? count * 40 : count * 14;
  let n = 0;
  let guard = 0;
  while (n < count && guard < limit) {
    guard++;
    pickRoughSpot(course, rng, spot, scratch);
    const surf = course.surfaceAt(spot.x, spot.z);
    // 球道、果岭、沙坑与水面上都不放；灌木只放在出界区（球进不去，不会穿过它）
    if (solid ? surf !== "ob" : surf !== "rough" && surf !== "ob") continue;
    dummy.position.set(spot.x, course.heightAt(spot.x, spot.z) - 0.04, spot.z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(scaleMin + rng() * (scaleMax - scaleMin));
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    if (base) {
      color.copy(base).offsetHSL((rng() - 0.5) * hueJitter, 0, (rng() - 0.5) * 0.12);
      mesh.setColorAt(n, color);
    }
    n++;
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/** 为一洞生成点缀物：实例网格挂在 parent（course.group）下，随洞销毁 */
export function buildDecor(
  course: CourseModel,
  theme: Theme,
  parent: THREE.Group,
  own: Owned,
): void {
  dispose();
  const rng = createRng(course.def.seed ^ DECOR_SEED);
  const D = theme.decor;

  const container = new THREE.Group();
  container.name = "decor";
  container.visible = playing;

  /* ---------- 草丛 ---------- */
  const grassGeo = buildGrass();
  const grassMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_COUNT);
  grassMesh.frustumCulled = false;
  scatter(course, rng, grassMesh, GRASS_COUNT, 0.7, 1.5, new THREE.Color(D.grass), 0.05, false);
  container.add(grassMesh);
  meshes.grass = grassMesh;
  placed.grass = grassMesh.count;

  /* ---------- 花：茎与花心分开，花心才有颜色变化 ---------- */
  const stemGeo = buildStem();
  const stemMat = new THREE.MeshLambertMaterial({ color: 0x4f8f3a, flatShading: true });
  const stemMesh = new THREE.InstancedMesh(stemGeo, stemMat, FLOWER_COUNT);
  stemMesh.frustumCulled = false;
  scatter(course, rng, stemMesh, FLOWER_COUNT, 0.8, 1.4, null, 0, false);
  meshes.stem = stemMesh;
  placed.stem = stemMesh.count;

  const headGeo = buildFlowerHead();
  const headMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, FLOWER_COUNT);
  headMesh.frustumCulled = false;
  scatter(course, rng, headMesh, FLOWER_COUNT, 0.8, 1.4, new THREE.Color(D.flower), 0.08, false);
  container.add(stemMesh, headMesh);
  meshes.head = headMesh;
  placed.head = headMesh.count;

  /* ---------- 灌木 ---------- */
  const bushGeo = buildBush();
  const bushMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, BUSH_COUNT);
  bushMesh.frustumCulled = false;
  scatter(course, rng, bushMesh, BUSH_COUNT, 0.8, 1.6, new THREE.Color(D.bush), 0.05, true);
  container.add(bushMesh);
  meshes.bush = bushMesh;
  placed.bush = bushMesh.count;

  parent.add(container);
  group = container;

  own.geo.push(grassGeo, stemGeo, headGeo, bushGeo);
  own.mat.push(grassMat, stemMat, headMat, bushMat);
  own.inst.push(grassMesh, stemMesh, headMesh, bushMesh);

  // 换洞重建时按当前画质预算套用（低画质只留稀疏的一部分）
  setBudget(budget);
}

/**
 * 画质预算：点缀物密度（0..1）。
 * 低画质档位只留稀疏的一部分（实例数组的前若干个，位置仍是确定性的）。
 */
export function setBudget(density: number): void {
  budget = density > 0 ? (density > 1 ? 1 : density) : 0.05;
  for (const key of Object.keys(meshes)) {
    const mesh = meshes[key];
    if (!mesh) continue;
    mesh.count = Math.max(1, Math.round(placed[key] * budget));
  }
}

/** 只在对局状态显示；菜单状态必须完全隐藏 */
export function setPlaying(on: boolean): void {
  playing = on;
  if (group) group.visible = on;
}

/** 释放本洞的实例网格 */
export function dispose(): void {
  if (group) {
    if (group.parent) group.parent.remove(group);
    group = null;
  }
  for (const key of Object.keys(meshes)) meshes[key] = null;
}

/** 对外接口 */
export const Decor = {
  build: buildDecor,
  dispose: dispose,
  setPlaying: setPlaying,
  setBudget: setBudget,
  /** 当前是否显示（菜单状态应为 false） */
  get visible(): boolean {
    return group ? group.visible : false;
  },
  /** 当前实际应用的密度：实例数 / 满配实例数的最小值（自动化测试用） */
  get density(): number {
    let min = 1;
    for (const key of Object.keys(meshes)) {
      const mesh = meshes[key];
      if (!mesh || placed[key] <= 0) continue;
      const ratio = mesh.count / placed[key];
      if (ratio < min) min = ratio;
    }
    return min;
  },
};
