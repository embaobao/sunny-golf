import { type CourseModel, deriveLandmarks, type LandmarkType } from "@sunny-golf/core";
import * as THREE from "three";
import type { Owned } from "./resources";
import type { Theme } from "./themes";

/* =========================================================
 * 地标：风车、灯塔、石灯笼、桥、木屋与观景台
 *   · 只做外观，不参与物理：球不会被它们挡住，也没有碰撞体；
 *   · 严格在界外：落点由 core 按球洞几何推导（surfaceAt 判出 "ob"），
 *     与灌木、枯树同一条红线；
 *   · 静态部分合并成一个带顶点色的网格，每个地标只占 1–3 次绘制调用；
 *   · 风车叶片转动、灯塔灯室发光：每帧只改旋转与材质参数，不新建对象；
 *   · 菜单状态隐藏（setPlaying）：菜单画面必须与 1.0 逐像素一致。
 * ========================================================= */

/** 几何体的一个零件：基础几何 + 位置、旋转与颜色 */
interface Part {
  geo: THREE.BufferGeometry;
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  color: number;
  /** 整体缩放（1 = 原尺寸） */
  scale: number;
}

/** 把零件合并成一个带顶点色的几何体（位置、法线、颜色与索引） */
function mergeColored(parts: Part[]): THREE.BufferGeometry {
  let total = 0;
  for (let i = 0; i < parts.length; i++) total += parts[i].geo.attributes.position.count;
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const color = new Float32Array(total * 3);
  const index: number[] = [];
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const org = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);
  const vtx = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const nmat = new THREE.Matrix3();
  const col = new THREE.Color();
  let vo = 0;
  let base = 0;
  for (let i = 0; i < parts.length; i++) {
    const piece = parts[i];
    euler.set(piece.rx, piece.ry, piece.rz);
    quat.setFromEuler(euler);
    scl.setScalar(piece.scale);
    mat.compose(org.set(piece.x, piece.y, piece.z), quat, scl);
    nmat.getNormalMatrix(mat);
    const src = piece.geo.attributes.position;
    const srcN = piece.geo.attributes.normal;
    col.setHex(piece.color);
    for (let k = 0; k < src.count; k++) {
      vtx.fromBufferAttribute(src, k).applyMatrix4(mat);
      position[vo] = vtx.x;
      position[vo + 1] = vtx.y;
      position[vo + 2] = vtx.z;
      nrm.fromBufferAttribute(srcN, k).applyMatrix3(nmat).normalize();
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
      for (let k = 0; k < idx.count; k++) index.push(idx.getX(k) + base);
    } else {
      for (let k = 0; k < src.count; k++) index.push(k + base);
    }
    base += src.count;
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

/** 放一个零件 */
function part(
  geo: THREE.BufferGeometry,
  color: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  scale = 1,
): Part {
  return {
    geo: geo,
    x: x,
    y: y,
    z: z,
    rx: rx,
    ry: ry,
    rz: rz,
    color: color,
    scale: scale,
  };
}

/* ---------- 各地标的零件 ---------- */

const CREAM = 0xf3ead7;
const ROOF_RED = 0xc9503c;
const WOOD_DARK = 0x6b4a33;
const STONE = 0x9aa0a6;
const METAL = 0x5b6672;

/** 风车：塔身 + 屋顶 + 门；叶片单独一个网格，转起来 */
function windmillParts(wood: number): { parts: Part[]; bladeParts: Part[] } {
  const parts: Part[] = [];
  const tower = new THREE.CylinderGeometry(1.5, 2.1, 7, 12);
  tower.translate(0, 3.5, 0);
  parts.push(part(tower, CREAM));
  const roof = new THREE.ConeGeometry(2, 1.7, 12);
  roof.translate(0, 7.85, 0);
  parts.push(part(roof, ROOF_RED));
  const door = new THREE.BoxGeometry(0.9, 1.5, 0.25);
  parts.push(part(door, wood, 0, 0.75, 1.95));
  const hub = new THREE.CylinderGeometry(0.28, 0.28, 0.7, 8);
  hub.rotateX(Math.PI / 2);
  parts.push(part(hub, wood, 0, 5.6, 1.5));

  const bladeParts: Part[] = [];
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.BoxGeometry(0.45, 2.8, 0.1);
    blade.translate(0, 1.7, 0);
    bladeParts.push(part(blade, ROOF_RED, 0, 0, 0, 0, 0, (i * Math.PI) / 2));
  }
  const cap = new THREE.SphereGeometry(0.42, 10, 8);
  bladeParts.push(part(cap, wood));
  return { parts: parts, bladeParts: bladeParts };
}

/** 灯塔：塔身 + 红条 + 观景台 + 屋顶；灯室单独一个发光网格 */
function lighthouseParts(): { parts: Part[]; lamp: Part } {
  const parts: Part[] = [];
  const tower = new THREE.CylinderGeometry(1.05, 1.9, 8, 14);
  tower.translate(0, 4, 0);
  parts.push(part(tower, CREAM));
  const band = new THREE.CylinderGeometry(1.42, 1.56, 1.3, 14);
  band.translate(0, 5.6, 0);
  parts.push(part(band, ROOF_RED));
  const gallery = new THREE.CylinderGeometry(1.5, 1.5, 0.2, 14);
  gallery.translate(0, 8.1, 0);
  parts.push(part(gallery, METAL));
  const roof = new THREE.ConeGeometry(1.15, 1, 14);
  roof.translate(0, 9.9, 0);
  parts.push(part(roof, ROOF_RED));
  const door = new THREE.BoxGeometry(0.9, 1.6, 0.25);
  parts.push(part(door, WOOD_DARK, 0, 0.8, 1.6));

  const lamp = part(new THREE.CylinderGeometry(0.85, 0.9, 1.4, 12), 0xfff0b8, 0, 8.8, 0);
  return { parts: parts, lamp: lamp };
}

/** 石灯笼：基座 + 柱 + 灯室 + 屋顶 */
function lanternParts(): { parts: Part[]; lamp: Part } {
  const parts: Part[] = [];
  const S = 1.35; // 石灯笼整体放大：太小的地标在场上看不见
  const base = new THREE.CylinderGeometry(0.48, 0.6, 0.3, 8);
  base.translate(0, 0.15, 0);
  parts.push(part(base, STONE, 0, 0, 0, 0, 0, 0, S));
  const pillar = new THREE.CylinderGeometry(0.17, 0.22, 0.9, 8);
  pillar.translate(0, 0.75, 0);
  parts.push(part(pillar, STONE, 0, 0, 0, 0, 0, 0, S));
  const plate = new THREE.CylinderGeometry(0.42, 0.3, 0.16, 8);
  plate.translate(0, 1.28, 0);
  parts.push(part(plate, STONE, 0, 0, 0, 0, 0, 0, S));
  const roof = new THREE.ConeGeometry(0.62, 0.38, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 2.18, 0);
  parts.push(part(roof, STONE, 0, 0, 0, 0, 0, 0, S));
  const finial = new THREE.SphereGeometry(0.11, 8, 6);
  finial.translate(0, 2.42, 0);
  parts.push(part(finial, STONE, 0, 0, 0, 0, 0, 0, S));
  const lamp = part(new THREE.BoxGeometry(0.52, 0.52, 0.52), 0xffe9a8, 0, 1.78 * S, 0, 0, 0, 0, S);
  return { parts: parts, lamp: lamp };
}

/** 桥：桥面 + 两侧栏杆与立柱 */
function bridgeParts(wood: number): Part[] {
  const parts: Part[] = [];
  const deck = new THREE.BoxGeometry(7, 0.32, 2.4);
  parts.push(part(deck, wood, 0, 0.7, 0));
  for (let i = 0; i < 4; i++) {
    const post = new THREE.BoxGeometry(0.18, 1, 0.18);
    parts.push(part(post, WOOD_DARK, -2.7 + i * 1.8, 1.3, 1.05));
    parts.push(part(post, WOOD_DARK, -2.7 + i * 1.8, 1.3, -1.05));
  }
  for (let i = 0; i < 2; i++) {
    const rail = new THREE.BoxGeometry(7, 0.14, 0.14);
    parts.push(part(rail, WOOD_DARK, 0, 1.78, i === 0 ? 1.05 : -1.05));
  }
  const pier = new THREE.BoxGeometry(0.6, 0.8, 2.2);
  parts.push(part(pier, STONE, -3.2, 0.25, 0));
  parts.push(part(pier, STONE, 3.2, 0.25, 0));
  return parts;
}

/** 木屋：墙 + 门 + 烟囱 + 四坡顶 */
function cabinParts(wood: number): Part[] {
  const parts: Part[] = [];
  const walls = new THREE.BoxGeometry(3.4, 2.5, 2.8);
  parts.push(part(walls, wood, 0, 1.25, 0));
  const roof = new THREE.ConeGeometry(2.6, 1.3, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 3.1, 0);
  parts.push(part(roof, WOOD_DARK));
  const door = new THREE.BoxGeometry(0.9, 1.6, 0.12);
  parts.push(part(door, WOOD_DARK, 0, 0.8, 1.42));
  const chimney = new THREE.BoxGeometry(0.5, 1.3, 0.5);
  parts.push(part(chimney, STONE, 1.1, 3.2, -0.5));
  return parts;
}

/** 观景台：平台 + 四条腿 + 栏杆 */
function lookoutParts(wood: number): Part[] {
  const parts: Part[] = [];
  const deck = new THREE.BoxGeometry(3.6, 0.26, 3.6);
  parts.push(part(deck, wood, 0, 1.5, 0));
  for (let i = 0; i < 4; i++) {
    const sx = i < 2 ? -1 : 1;
    const sz = i % 2 === 0 ? -1 : 1;
    const leg = new THREE.BoxGeometry(0.26, 1.5, 0.26);
    parts.push(part(leg, WOOD_DARK, sx * 1.5, 0.75, sz * 1.5));
  }
  for (let i = 0; i < 4; i++) {
    const rail = new THREE.BoxGeometry(3.6, 0.12, 0.12);
    if (i < 2) parts.push(part(rail, WOOD_DARK, 0, 2.4, i === 0 ? 1.7 : -1.7));
    else {
      const side = new THREE.BoxGeometry(0.12, 0.12, 3.6);
      parts.push(part(side, WOOD_DARK, i === 2 ? 1.7 : -1.7, 2.4, 0));
    }
  }
  return parts;
}

/* ---------- 当前球场的地标 ---------- */

let group: THREE.Group | null = null;
let playing = false;
/** 风车叶片：每帧只改旋转（一洞可能有多个地标，所以用数组） */
let blades: THREE.Object3D[] = [];
/** 灯塔 / 石灯笼的发光材质 */
let lampMats: THREE.MeshLambertMaterial[] = [];

/** 按类型造一个地标 */
function buildOne(type: LandmarkType, wood: number, parent: THREE.Group, own: Owned): void {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  own.mat.push(mat);
  let parts: Part[] = [];
  let bladeParts: Part[] = [];
  let lampPart: Part | null = null;

  if (type === "windmill") {
    const built = windmillParts(wood);
    parts = built.parts;
    bladeParts = built.bladeParts;
  } else if (type === "lighthouse") {
    const built = lighthouseParts();
    parts = built.parts;
    lampPart = built.lamp;
  } else if (type === "lantern") {
    const built = lanternParts();
    parts = built.parts;
    lampPart = built.lamp;
  } else if (type === "bridge") {
    parts = bridgeParts(wood);
  } else if (type === "cabin") {
    parts = cabinParts(wood);
  } else {
    parts = lookoutParts(wood);
  }

  const geo = mergeColored(parts);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  parent.add(mesh);
  own.geo.push(geo);

  if (bladeParts.length) {
    const bladeGeo = mergeColored(bladeParts);
    const bladeMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const bladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
    bladeMesh.position.set(0, 5.6, 1.85);
    bladeMesh.castShadow = true;
    parent.add(bladeMesh);
    own.geo.push(bladeGeo);
    own.mat.push(bladeMat);
    blades.push(bladeMesh);
  }

  if (lampPart) {
    const lampGeo = mergeColored([lampPart]);
    const glow = new THREE.MeshLambertMaterial({
      color: 0xfff3c4,
      emissive: 0xffd76a,
      emissiveIntensity: 1,
    });
    const lampMesh = new THREE.Mesh(lampGeo, glow);
    parent.add(lampMesh);
    own.geo.push(lampGeo);
    own.mat.push(glow);
    lampMats.push(glow);
  }
}

/** 为一洞生成地标：位置由 core 按球洞几何推导，全部落在界外 */
export function buildLandmarks(
  course: CourseModel,
  packId: string,
  theme: Theme,
  parent: THREE.Group,
  own: Owned,
): void {
  dispose();
  const places = deriveLandmarks(course, packId);
  if (!places.length) return;

  const container = new THREE.Group();
  container.name = "landmarks";
  container.visible = playing;

  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    const holder = new THREE.Group();
    holder.position.set(p.x, course.heightAt(p.x, p.z), p.z);
    holder.rotation.y = (p.rotDeg * Math.PI) / 180;
    buildOne(p.type, theme.palette.trunk, holder, own);
    container.add(holder);
  }

  parent.add(container);
  group = container;
}

/** 只在对局状态显示；菜单状态必须完全隐藏 */
export function setPlaying(on: boolean): void {
  playing = on;
  if (group) group.visible = on;
}

/** 每帧推进：风车叶片转动、灯室发光。零分配。 */
export function update(dt: number, time: number): void {
  if (!playing) return;
  for (let i = 0; i < blades.length; i++) blades[i].rotation.z += dt * 0.7;
  const glow = 0.85 + 0.15 * Math.sin(time * 2.2);
  for (let i = 0; i < lampMats.length; i++) lampMats[i].emissiveIntensity = glow;
}

/** 释放本洞的地标 */
export function dispose(): void {
  if (group) {
    if (group.parent) group.parent.remove(group);
    group = null;
  }
  blades = [];
  lampMats = [];
}

/** 对外接口 */
export const Landmarks = {
  build: buildLandmarks,
  dispose: dispose,
  setPlaying: setPlaying,
  update: update,
  /** 当前是否显示（菜单状态应为 false） */
  get visible(): boolean {
    return group ? group.visible : false;
  },
};
