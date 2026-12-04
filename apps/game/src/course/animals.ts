import type { CourseModel } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "../config";
import { type AnimalKind, type AnimalSpawn, buildAnimalLayout } from "./animals-layout";

/* =========================================================
 * 小动物：鸭、兔、松鼠、鸟、蝴蝶
 *   · 位置与行为参数由 animals-layout.ts 的纯函数派生（同一洞每次生成都一样）；
 *   · 每个物种一个合并几何体（顶点着色）的 InstancedMesh，挂在 course.group 上随洞销毁；
 *   · 几何体与材质放模块级缓存，不随洞释放；
 *   · 实例矩阵每帧原地更新，不分配临时对象；
 *   · 动物只是点缀与情绪反馈：不参与物理，球不会被挡，也不会改 packages/core。
 * ========================================================= */

/** 惊扰回调：把"哪只动物被惊扰了"交给上层发奖励与音效 */
export type AnimalStartleHandler = (kind: AnimalKind, x: number, y: number, z: number) => void;

/** 几何体的一个零件：基础几何 + 变换 + 颜色 */
interface Part {
  geo: THREE.BufferGeometry;
  color: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx: number;
  ry: number;
  rz: number;
}

/** 每个物种的实例网格与它对应的动物下标 */
interface SpeciesRuntime {
  kind: AnimalKind;
  mesh: THREE.InstancedMesh;
  /** 每个实例对应的全局动物下标 */
  global: number[];
}

/** 共享资源：几何体与材质只建一次，随洞不释放 */
interface AnimalAssets {
  mat: THREE.MeshLambertMaterial;
  duck: THREE.BufferGeometry;
  rabbit: THREE.BufferGeometry;
  squirrel: THREE.BufferGeometry;
  bird: THREE.BufferGeometry;
  butterfly: THREE.BufferGeometry;
  /** 贴地圆影：几何体与材质（地面动物共用） */
  shadowGeo: THREE.BufferGeometry;
  shadowMat: THREE.MeshBasicMaterial;
}

/* ---------- 模块级常量与临时对象（热路径里不再 new） ---------- */

/** 写实例矩阵用的临时对象 */
const dummy = new THREE.Object3D();

/** 全部物种，固定顺序 */
const KINDS: readonly AnimalKind[] = ["duck", "rabbit", "squirrel", "bird", "butterfly"];

let assets: AnimalAssets | null = null;

/* ---------- 当前洞的运行时状态 ---------- */

let group: THREE.Group | null = null;
let course: CourseModel | null = null;
let spawns: AnimalSpawn[] = [];
let counts: Record<AnimalKind, number> | null = null;
let count = 0;
let species: SpeciesRuntime[] = [];
/** 贴地圆影：地面动物（兔、松鼠）各一片；shadowList 是实例下标 → 动物下标 */
let shadowMesh: THREE.InstancedMesh | null = null;
let shadowList: number[] = [];
let handler: AnimalStartleHandler | null = null;
let playing = false;

/* 运行时状态：全部是定长数组，每帧原地改，不分配 */
let px: Float32Array = new Float32Array(0);
let py: Float32Array = new Float32Array(0);
let pz: Float32Array = new Float32Array(0);
let yawA: Float32Array = new Float32Array(0);
let rollA: Float32Array = new Float32Array(0);
let scaleA: Float32Array = new Float32Array(0);
/** 0 常态 / 1 受惊反应中 */
let stateA: Uint8Array = new Uint8Array(0);
/** 反应计时（秒） */
let timerA: Float32Array = new Float32Array(0);
/** 本洞是否已经被惊扰过：决定还要不要给金币 */
let hitA: Uint8Array = new Uint8Array(0);
/** 受惊时的逃逸方向与已经跑出去的距离 */
let dashX: Float32Array = new Float32Array(0);
let dashZ: Float32Array = new Float32Array(0);
let dashD: Float32Array = new Float32Array(0);
/** 鸟起飞后的速度 */
let flyX: Float32Array = new Float32Array(0);
let flyY: Float32Array = new Float32Array(0);
let flyZ: Float32Array = new Float32Array(0);
/** 动物脚下的地面高度、圆影大小（0..1）与基准半径（米）：每帧原地改 */
let gy: Float32Array = new Float32Array(0);
let shadowS: Float32Array = new Float32Array(0);
let shadowBase: Float32Array = new Float32Array(0);

/* =========================================================
 * 几何体：每个物种合并成一个网格（顶点着色）
 * ========================================================= */

/** 造一个零件 */
function part(
  geo: THREE.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  rx = 0,
  ry = 0,
  rz = 0,
): Part {
  return {
    geo: geo,
    color: color,
    x: x,
    y: y,
    z: z,
    sx: sx,
    sy: sy,
    sz: sz,
    rx: rx,
    ry: ry,
    rz: rz,
  };
}

/** 把零件合并成一个带顶点色的 BufferGeometry */
function mergeParts(parts: Part[]): THREE.BufferGeometry {
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    total += parts[i].geo.attributes.position.count;
  }
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const color = new Float32Array(total * 3);
  const index: number[] = [];

  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const org = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const vtx = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const nmat = new THREE.Matrix3();
  const col = new THREE.Color();

  let vo = 0;
  let base = 0;
  for (let p = 0; p < parts.length; p++) {
    const piece = parts[p];
    euler.set(piece.rx, piece.ry, piece.rz);
    quat.setFromEuler(euler);
    mat.compose(org.set(piece.x, piece.y, piece.z), quat, scl.set(piece.sx, piece.sy, piece.sz));
    nmat.getNormalMatrix(mat);
    col.setHex(piece.color);

    const src = piece.geo.attributes.position;
    const srcN = piece.geo.attributes.normal;
    for (let i = 0; i < src.count; i++) {
      vtx.fromBufferAttribute(src, i).applyMatrix4(mat);
      position[vo] = vtx.x;
      position[vo + 1] = vtx.y;
      position[vo + 2] = vtx.z;
      nrm.fromBufferAttribute(srcN, i).applyMatrix3(nmat).normalize();
      normal[vo] = nrm.x;
      normal[vo + 1] = nrm.y;
      normal[vo + 2] = nrm.z;
      color[vo] = col.r;
      color[vo + 1] = col.g;
      color[vo + 2] = col.b;
      vo += 3;
    }

    const idx = piece.geo.index;
    if (idx) {
      for (let i = 0; i < idx.count; i++) index.push(idx.getX(i) + base);
    } else {
      for (let i = 0; i < src.count; i++) index.push(i + base);
    }
    base += src.count;
    // 基础几何只是临时素材，合并完就释放
    piece.geo.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(color, 3));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/** 鸭：白身子、绿头、橙嘴 */
function buildDuck(): THREE.BufferGeometry {
  const ball = new THREE.SphereGeometry(1, 10, 8);
  return mergeParts([
    part(ball, 0xf7f3e4, 0, 0.14, 0, 0.3, 0.22, 0.4),
    part(new THREE.SphereGeometry(1, 8, 6), 0x2f8f52, 0, 0.31, -0.29, 0.14, 0.15, 0.15),
    part(new THREE.BoxGeometry(1, 1, 1), 0xff9a3c, 0, 0.29, -0.43, 0.08, 0.045, 0.16),
    part(new THREE.BoxGeometry(1, 1, 1), 0x2a7a46, 0, 0.17, 0.36, 0.12, 0.1, 0.14),
    part(new THREE.SphereGeometry(1, 8, 6), 0xe8e2cf, 0.27, 0.16, 0, 0.05, 0.11, 0.2),
    part(new THREE.SphereGeometry(1, 8, 6), 0xe8e2cf, -0.27, 0.16, 0, 0.05, 0.11, 0.2),
  ]);
}

/** 兔：灰身、长耳朵、粉耳心 */
function buildRabbit(): THREE.BufferGeometry {
  return mergeParts([
    part(new THREE.SphereGeometry(1, 10, 8), 0xd9d2c6, 0, 0.18, 0.02, 0.2, 0.18, 0.27),
    part(new THREE.SphereGeometry(1, 8, 6), 0xe3ddd2, 0, 0.34, -0.2, 0.14, 0.14, 0.15),
    part(new THREE.BoxGeometry(1, 1, 1), 0xe8b7c4, 0.06, 0.53, -0.18, 0.045, 0.2, 0.03, 0, 0, 0.18),
    part(
      new THREE.BoxGeometry(1, 1, 1),
      0xe8b7c4,
      -0.06,
      0.53,
      -0.18,
      0.045,
      0.2,
      0.03,
      0,
      0,
      -0.18,
    ),
    part(new THREE.SphereGeometry(1, 6, 5), 0xffffff, 0, 0.2, 0.27, 0.07, 0.07, 0.07),
  ]);
}

/** 松鼠：棕身、大尾巴 */
function buildSquirrel(): THREE.BufferGeometry {
  return mergeParts([
    part(new THREE.SphereGeometry(1, 10, 8), 0x8a5a3c, 0, 0.15, 0, 0.12, 0.15, 0.19),
    part(new THREE.SphereGeometry(1, 8, 6), 0x9a6a48, 0, 0.29, -0.11, 0.1, 0.1, 0.1),
    part(new THREE.ConeGeometry(1, 1, 8), 0xa9713f, 0, 0.24, 0.2, 0.08, 0.32, 0.08, -1.1),
    part(new THREE.SphereGeometry(1, 6, 5), 0x9a6a48, 0.06, 0.37, -0.08, 0.04, 0.05, 0.03),
    part(new THREE.SphereGeometry(1, 6, 5), 0x9a6a48, -0.06, 0.37, -0.08, 0.04, 0.05, 0.03),
  ]);
}

/** 鸟：蓝身、橙嘴 */
function buildBird(): THREE.BufferGeometry {
  return mergeParts([
    part(new THREE.SphereGeometry(1, 10, 8), 0x4a86d8, 0, 0.1, 0, 0.09, 0.1, 0.13),
    part(new THREE.SphereGeometry(1, 8, 6), 0x5a95e0, 0, 0.19, -0.07, 0.075, 0.075, 0.075),
    part(new THREE.ConeGeometry(1, 1, 6), 0xffb43c, 0, 0.18, -0.11, 0.03, 0.09, 0.03, -1.5708),
    part(new THREE.BoxGeometry(1, 1, 1), 0x2f6bb5, 0, 0.11, 0.15, 0.05, 0.025, 0.12),
    part(new THREE.SphereGeometry(1, 6, 5), 0x3b74c0, 0.08, 0.1, 0.01, 0.02, 0.07, 0.1),
    part(new THREE.SphereGeometry(1, 6, 5), 0x3b74c0, -0.08, 0.1, 0.01, 0.02, 0.07, 0.1),
  ]);
}

/** 蝴蝶：一对彩翅膀 */
function buildButterfly(): THREE.BufferGeometry {
  return mergeParts([
    part(new THREE.BoxGeometry(1, 1, 1), 0x4a3a2a, 0, 0, 0, 0.02, 0.11, 0.02),
    part(new THREE.BoxGeometry(1, 1, 1), 0xff8ac0, 0.08, 0.01, 0, 0.14, 0.008, 0.11, 0, 0, 0.28),
    part(new THREE.BoxGeometry(1, 1, 1), 0xffd166, -0.08, 0.01, 0, 0.14, 0.008, 0.11, 0, 0, -0.28),
  ]);
}

/**
 * 贴地的柔和圆影：圆心不透明、圆周透明（顶点 alpha），观感与树影、球影一致。
 * 不占贴图，地面动物（兔、松鼠）共用。
 */
function buildShadow(): { geo: THREE.BufferGeometry; mat: THREE.MeshBasicMaterial } {
  const geo = new THREE.CircleGeometry(1, 16);
  geo.rotateX(-Math.PI / 2);
  const count = geo.attributes.position.count;
  const color = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    color[i * 4] = 1;
    color[i * 4 + 1] = 1;
    color[i * 4 + 2] = 1;
    // CircleGeometry 的第 0 个顶点在圆心，其余在圆周上
    color[i * 4 + 3] = i === 0 ? 1 : 0;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(color, 4));
  const mat = new THREE.MeshBasicMaterial({
    color: 0x0b3a22,
    vertexColors: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  return { geo: geo, mat: mat };
}

/** 建立（或复用）共享资源 */
function ensureAssets(): AnimalAssets {
  if (assets) return assets;
  const shadow = buildShadow();
  assets = {
    mat: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    duck: buildDuck(),
    rabbit: buildRabbit(),
    squirrel: buildSquirrel(),
    bird: buildBird(),
    butterfly: buildButterfly(),
    shadowGeo: shadow.geo,
    shadowMat: shadow.mat,
  };
  return assets;
}

/** 取某个物种的共享几何体 */
function assetGeometry(kind: AnimalKind): THREE.BufferGeometry {
  const a = ensureAssets();
  if (kind === "duck") return a.duck;
  if (kind === "rabbit") return a.rabbit;
  if (kind === "squirrel") return a.squirrel;
  if (kind === "bird") return a.bird;
  return a.butterfly;
}

/* =========================================================
 * 对外接口
 * ========================================================= */

/** 注册惊扰回调（发金币与音效） */
function setHandler(fn: AnimalStartleHandler | null): void {
  handler = fn;
}

/** 只在对局状态显示；菜单状态必须完全隐藏 */
function setPlaying(on: boolean): void {
  playing = on;
  if (group) group.visible = on;
}

/**
 * 为一洞生成动物：实例网格挂在 parent（course.group）下，随洞销毁。
 * 共享的几何体与材质不释放。
 */
function build(next: CourseModel, parent: THREE.Group): void {
  dispose();
  const layout = buildAnimalLayout(next.def);
  spawns = layout.spawns;
  counts = layout.counts;
  count = spawns.length;
  course = next;

  px = new Float32Array(count);
  py = new Float32Array(count);
  pz = new Float32Array(count);
  yawA = new Float32Array(count);
  rollA = new Float32Array(count);
  scaleA = new Float32Array(count);
  stateA = new Uint8Array(count);
  timerA = new Float32Array(count);
  hitA = new Uint8Array(count);
  dashX = new Float32Array(count);
  dashZ = new Float32Array(count);
  dashD = new Float32Array(count);
  flyX = new Float32Array(count);
  flyY = new Float32Array(count);
  flyZ = new Float32Array(count);
  gy = new Float32Array(count);
  shadowS = new Float32Array(count);
  shadowBase = new Float32Array(count);

  const shared = ensureAssets();
  group = new THREE.Group();
  group.name = "animals";
  group.visible = playing;

  for (let k = 0; k < KINDS.length; k++) {
    const kind = KINDS[k];
    const list: number[] = [];
    for (let i = 0; i < count; i++) {
      if (spawns[i].kind === kind) list.push(i);
    }
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(assetGeometry(kind), shared.mat, list.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    group.add(mesh);
    species.push({ kind: kind, mesh: mesh, global: list });
  }

  // 贴地圆影：兔与松鼠各一片（鸭在水上、鸟在树冠上、蝴蝶太小，都不需要）
  shadowList = [];
  shadowMesh = null;
  for (let i = 0; i < count; i++) {
    const kind = spawns[i].kind;
    if (kind !== "rabbit" && kind !== "squirrel") continue;
    shadowBase[i] = kind === "rabbit" ? Config.ANIMALS.rabbitShadow : Config.ANIMALS.squirrelShadow;
    shadowList.push(i);
  }
  if (shadowList.length) {
    shadowMesh = new THREE.InstancedMesh(shared.shadowGeo, shared.shadowMat, shadowList.length);
    shadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    shadowMesh.frustumCulled = false;
    shadowMesh.renderOrder = 3; // 与球影一致：画在地形之后
    group.add(shadowMesh);
  }

  parent.add(group);
  reset();
}

/** 释放本洞的实例网格（共享的几何体与材质不动） */
function dispose(): void {
  for (let i = 0; i < species.length; i++) {
    const mesh = species[i].mesh;
    if (mesh.parent) mesh.parent.remove(mesh);
    mesh.dispose();
  }
  species = [];
  if (shadowMesh) {
    if (shadowMesh.parent) shadowMesh.parent.remove(shadowMesh);
    shadowMesh.dispose();
    shadowMesh = null;
  }
  shadowList = [];
  if (group) {
    if (group.parent) group.parent.remove(group);
    group = null;
  }
  spawns = [];
  counts = null;
  count = 0;
  course = null;
}

/** 复位：所有动物回到常态，位置回到布局给的初始值 */
function reset(): void {
  for (let i = 0; i < count; i++) {
    stateA[i] = 0;
    timerA[i] = 0;
    hitA[i] = 0;
    dashD[i] = 0;
    scaleA[i] = 1;
    rollA[i] = 0;
    px[i] = spawns[i].x;
    pz[i] = spawns[i].z;
  }
  advance(0, 0);
  writeInstances();
}

/* ---------- 每帧推进 ---------- */

/** 惊扰检测：球速够快又靠得够近时惊扰 */
function detectStartle(bx: number, by: number, bz: number, speed: number): void {
  if (speed <= Config.ANIMALS.startleSpeed) return;
  for (let i = 0; i < count; i++) {
    if (hitA[i] !== 0) continue;
    const sp = spawns[i];
    if (!sp.startle) continue;
    const dx = px[i] - bx;
    const dy = py[i] - by;
    const dz = pz[i] - bz;
    const r = sp.radius;
    if (dx * dx + dy * dy + dz * dz < r * r) doStartle(i, bx, bz);
  }
}

/** 惊扰：进入反应状态，并把事件交给上层（金币 + 音效） */
function doStartle(i: number, bx: number, bz: number): void {
  const sp = spawns[i];
  hitA[i] = 1;
  stateA[i] = 1;
  timerA[i] = 0;
  let dx = px[i] - bx;
  let dz = pz[i] - bz;
  const len = Math.hypot(dx, dz);
  if (len > 0.001) {
    dx /= len;
    dz /= len;
  } else {
    dx = 1;
    dz = 0;
  }
  dashX[i] = dx;
  dashZ[i] = dz;
  if (sp.kind === "bird") {
    flyX[i] = dx * 7;
    flyZ[i] = dz * 7;
    flyY[i] = 4.5;
  }
  if (handler) handler(sp.kind, px[i], py[i], pz[i]);
}

/** 更新每只动物的位置与状态 */
function advance(dt: number, time: number): void {
  const A = Config.ANIMALS;
  const c = course;
  if (!c) return;
  for (let i = 0; i < count; i++) {
    const sp = spawns[i];
    const reacting = stateA[i] === 1;
    if (reacting) timerA[i] += dt;
    const ang = sp.phase + time * sp.speed;

    if (sp.kind === "duck") {
      // 绕着水池游；受惊时扑水加速
      const a2 = sp.phase + time * sp.speed * (reacting ? 4 : 1);
      const cs = Math.cos(a2);
      const sn = Math.sin(a2);
      px[i] = sp.cx + sp.range * (cs * sp.ux + sn * sp.vx);
      pz[i] = sp.cz + sp.range * (cs * sp.uz + sn * sp.vz);
      const tx = -sn * sp.ux + cs * sp.vx;
      const tz = -sn * sp.uz + cs * sp.vz;
      yawA[i] = Math.atan2(tx, -tz);
      const bob = reacting ? 0.08 * Math.sin(timerA[i] * 26) : 0.02 * Math.sin(time * 2 + sp.phase);
      py[i] = c.waterLevel + bob;
      scaleA[i] = 1;
      if (reacting && timerA[i] > A.duckStartleTime) stateA[i] = 0;
    } else if (sp.kind === "squirrel") {
      const tree = c.trees[sp.anchor];
      if (reacting) {
        // 上树：沿着树干爬到树冠
        const k = Math.min(1, timerA[i] / A.squirrelClimbTime);
        const base = c.heightAt(tree.x, tree.z);
        px[i] = tree.x + 0.22;
        pz[i] = tree.z;
        py[i] = base - 0.15 + k * tree.canopyY * 0.75;
        gy[i] = base;
        // 爬得越高影子越小，到树上就没了
        shadowS[i] = Math.max(0, 1 - k * 2.5);
        yawA[i] = Math.atan2(tree.x - px[i], -(tree.z - pz[i]));
      } else {
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        px[i] = sp.cx + sp.range * (cs * sp.ux + sn * sp.vx);
        pz[i] = sp.cz + sp.range * (cs * sp.uz + sn * sp.vz);
        const hop = Math.max(0, Math.sin(ang * 3));
        gy[i] = c.heightAt(px[i], pz[i]);
        py[i] = gy[i] + 0.06 * hop;
        yawA[i] = ang;
        shadowS[i] = 1;
      }
      scaleA[i] = 1;
    } else if (sp.kind === "bird") {
      const tree = c.trees[sp.anchor];
      if (reacting) {
        // 起飞：向上并远离球飞走
        flyY[i] -= 9.8 * dt;
        px[i] += flyX[i] * dt;
        py[i] += flyY[i] * dt;
        pz[i] += flyZ[i] * dt;
        yawA[i] = Math.atan2(flyX[i], -flyZ[i]);
        rollA[i] = 0.4 * Math.sin(timerA[i] * 9);
        scaleA[i] = timerA[i] > A.birdFlyTime ? 0 : 1;
      } else {
        const off = tree.canopyR * 0.45;
        px[i] = tree.x + sp.ux * off;
        pz[i] = tree.z + sp.uz * off;
        py[i] =
          c.heightAt(tree.x, tree.z) -
          0.15 +
          tree.canopyY +
          tree.canopyR * 0.35 +
          0.03 * Math.sin(time * 3 + sp.phase);
        yawA[i] = sp.yaw + 0.25 * Math.sin(time * 0.8 + sp.phase);
        rollA[i] = 0;
        scaleA[i] = 1;
      }
    } else if (sp.kind === "rabbit") {
      // 受惊时先加速冲刺，之后慢慢跑回原来的活动带
      if (reacting) {
        dashD[i] = Math.min(6, dashD[i] + 6 * dt);
        if (timerA[i] > A.rabbitStartleTime) stateA[i] = 0;
      } else if (dashD[i] > 0) {
        dashD[i] = Math.max(0, dashD[i] - 3 * dt);
      }
      const a2 = sp.phase + time * sp.speed * (reacting ? 2.2 : 1);
      const lateral = sp.range * Math.sin(a2);
      px[i] = sp.cx + lateral * sp.ux + dashX[i] * dashD[i];
      pz[i] = sp.cz + lateral * sp.uz + dashZ[i] * dashD[i];
      const hop = Math.max(0, Math.sin(a2));
      gy[i] = c.heightAt(px[i], pz[i]);
      py[i] = gy[i] + A.rabbitHop * hop;
      // 跳起来时影子收小
      shadowS[i] = 1 - 0.45 * hop;
      const dir = sp.range * sp.speed * Math.cos(a2);
      yawA[i] = Math.atan2(dir * sp.ux, -dir * sp.uz);
      scaleA[i] = 1;
    } else {
      // 蝴蝶：绕着一点飘来飘去
      px[i] = sp.cx + sp.range * Math.sin(ang);
      pz[i] = sp.cz + sp.range * Math.sin(ang * 1.7);
      py[i] = c.heightAt(sp.cx, sp.cz) + A.butterflyHover + 0.3 * Math.sin(ang * 2.3);
      yawA[i] = ang * 1.3;
      rollA[i] = 0.5 * Math.sin(ang * 6);
      scaleA[i] = 1;
    }
  }
}

/** 把位置写进实例矩阵 */
function writeInstances(): void {
  for (let s = 0; s < species.length; s++) {
    const sp = species[s];
    const list = sp.global;
    for (let k = 0; k < list.length; k++) {
      const i = list[k];
      dummy.position.set(px[i], py[i], pz[i]);
      dummy.rotation.set(0, yawA[i], rollA[i]);
      dummy.scale.setScalar(scaleA[i]);
      dummy.updateMatrix();
      sp.mesh.setMatrixAt(k, dummy.matrix);
    }
    sp.mesh.instanceMatrix.needsUpdate = true;
  }
  if (shadowMesh) {
    for (let k = 0; k < shadowList.length; k++) {
      const i = shadowList[k];
      const s = shadowBase[i] * shadowS[i];
      dummy.position.set(px[i], gy[i] + 0.03, pz[i]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s, 1, s);
      dummy.updateMatrix();
      shadowMesh.setMatrixAt(k, dummy.matrix);
    }
    shadowMesh.instanceMatrix.needsUpdate = true;
  }
}

/**
 * 每帧推进：惊扰检测 + 行为 + 写实例矩阵。
 * 球速够快又靠近某只动物时惊扰它（鸟飞走、兔冲刺、鸭扑水、松鼠上树）。
 */
function update(dt: number, time: number, bx: number, by: number, bz: number, speed: number): void {
  if (!playing || !group || !course) return;
  detectStartle(bx, by, bz, speed);
  advance(dt, time);
  writeInstances();
}

/* ---------- 调试与自动化测试 ---------- */

/** 某只动物的位置：复用同一个对象，调用方要立刻读 */
const probe = { kind: "duck" as AnimalKind, x: 0, y: 0, z: 0, found: false };

/** 找出某物种的第一只动物，写进复用的 probe */
function probeAnimal(kind: AnimalKind): typeof probe {
  probe.found = false;
  for (let i = 0; i < count; i++) {
    if (spawns[i].kind !== kind) continue;
    probe.kind = kind;
    probe.x = px[i];
    probe.y = py[i];
    probe.z = pz[i];
    probe.found = true;
    return probe;
  }
  return probe;
}

/** 强制惊扰某物种的第一只动物（走同一条奖励与音效路径） */
function startleFirst(kind: AnimalKind): boolean {
  for (let i = 0; i < count; i++) {
    if (spawns[i].kind !== kind) continue;
    doStartle(i, px[i] + 3, pz[i]);
    return true;
  }
  return false;
}

export const Animals = {
  build: build,
  dispose: dispose,
  reset: reset,
  update: update,
  setPlaying: setPlaying,
  setHandler: setHandler,
  probeAnimal: probeAnimal,
  startleFirst: startleFirst,
  /** 每个物种的数量（调试 / 自动化测试用） */
  get counts(): Record<AnimalKind, number> | null {
    return counts;
  },
  /** 动物总只数 */
  get total(): number {
    return count;
  },
  /** 当前是否显示（菜单状态应为 false） */
  get visible(): boolean {
    return group ? group.visible : false;
  },
};
