import {
  type CourseModel,
  clamp,
  createModel,
  createRng,
  dampAngle,
  type HoleDef,
  hash2,
} from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "../config";
import { Animals } from "./animals";
import { buildDecor, Decor } from "./decor";
import { buildLandmarks, Landmarks } from "./landmarks";
import { buildParticles, Particles } from "./particles";
import { createOwned, disposeOwned, type Owned } from "./resources";
import { getTheme, type Theme } from "./themes";
import { buildVegetation } from "./vegetation";

const T = Config.TERRAIN;

/**
 * 客户端球场：在 core 的纯数据模型之上，追加 three.js 网格、旗面动画与资源释放。
 * core 不认识 three.js，因此这些字段只在客户端存在。
 */
export interface GameCourse extends CourseModel {
  /** 本洞的主题：配色、光照与植被都按它来 */
  theme: Theme;
  /** 球场网格所在的组 */
  group: THREE.Group;
  /** 旗杆与旗面 */
  flag: THREE.Group;
  /** 显示 / 隐藏旗杆 */
  setFlagVisible(visible: boolean): void;
  /** 每帧更新：旗面飘动与水面波纹流动 */
  update(dt: number, time: number): void;
  /** 释放网格、材质与实例化网格 */
  dispose(): void;
}

/** 一次建场用到的共享资源（与主题无关的部分） */
interface SharedAssets {
  blobTex: THREE.Texture;
  shadowMat: THREE.Material;
}

/** 按主题缓存的资源：地形材质与水体材质各一套 */
interface ThemeAssets {
  grassTex: THREE.Texture;
  terrainMat: THREE.Material;
  rippleTex: THREE.Texture;
  waterMat: THREE.Material;
}

let shared: SharedAssets | null = null;
const themeAssets = new Map<string, ThemeAssets>();

/* ---------- 程序化贴图（Canvas 生成，不依赖外部图片） ---------- */

/** 近白色的草地细节纹理：与顶点色相乘，给近景一点颗粒感 */
function makeGrassTexture(detail: Theme["detail"]): THREE.Texture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
  ctx.fillStyle = detail.base;
  ctx.fillRect(0, 0, size, size);
  const rng = createRng(7);
  ctx.lineWidth = 1;
  for (let i = 0; i < 1000; i++) {
    const x = rng() * size,
      y = rng() * size;
    ctx.strokeStyle = rng() < 0.5 ? detail.light : detail.dark;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 3, y - 2 - rng() * 4);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 柔和的圆形阴影（径向渐变） */
function makeBlobTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.55, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 水面波纹：底色 + 明暗弧线，可平铺滚动 */
function makeRippleTexture(base: number): THREE.Texture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
  const color = new THREE.Color(base);
  ctx.fillStyle = "#" + color.getHexString();
  ctx.fillRect(0, 0, size, size);
  const rng = createRng(21);
  ctx.lineCap = "round";
  for (let i = 0; i < 70; i++) {
    const x = rng() * size,
      y = rng() * size,
      len = 10 + rng() * 28;
    const light = i % 3 !== 0;
    ctx.strokeStyle = light
      ? "rgba(255,255,255," + (0.1 + rng() * 0.22).toFixed(2) + ")"
      : "rgba(10,80,140," + (0.08 + rng() * 0.12).toFixed(2) + ")";
    ctx.lineWidth = 1 + rng() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len / 2, y - 3 - rng() * 5, x + len, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 建立（或复用）共享资源 */
function ensureShared(): SharedAssets {
  if (shared) return shared;
  const blobTex = makeBlobTexture();
  shared = {
    blobTex: blobTex,
    shadowMat: makeShadowMaterial(blobTex),
  };
  return shared;
}

/** 建立（或复用）某个主题的资源：地形材质与水体材质各一套 */
function ensureThemeAssets(theme: Theme): ThemeAssets {
  const cached = themeAssets.get(theme.id);
  if (cached) return cached;
  const grassTex = makeGrassTexture(theme.detail);
  const rippleTex = makeRippleTexture(theme.water.base);
  const assets: ThemeAssets = {
    grassTex: grassTex,
    terrainMat: new THREE.MeshLambertMaterial({ vertexColors: true, map: grassTex }),
    rippleTex: rippleTex,
    waterMat: new THREE.MeshPhongMaterial({
      map: rippleTex,
      transparent: true,
      opacity: theme.water.opacity,
      shininess: theme.water.shininess,
      specular: theme.water.specular,
    }),
  };
  themeAssets.set(theme.id, assets);
  return assets;
}

/** 贴地的柔和阴影材质（树影、球影共用贴图） */
function makeShadowMaterial(blobTex: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: blobTex,
    color: 0x0b3a22,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** 贴地的柔和阴影材质（树影、球影共用贴图） */
export function createShadowMaterial(): THREE.MeshBasicMaterial {
  return makeShadowMaterial(ensureShared().blobTex);
}

/* =========================================================
 * 网格构建
 * ========================================================= */

/** 地形：规则网格 + 顶点色（球道 / 果岭带割草条纹，长草 / 出界区更深） */
function buildTerrain(course: GameCourse, group: THREE.Group, own: Owned, theme: Theme): void {
  const assets = ensureThemeAssets(theme);
  const b = course.bounds,
    cell = T.cellSize,
    C = theme.palette,
    def = course.def;
  const nx = Math.ceil((b.maxX - b.minX) / cell) + 1;
  const nz = Math.ceil((b.maxZ - b.minZ) / cell) + 1;
  const count = nx * nz;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);

  const palette = {
    fairway: new THREE.Color(C.fairway),
    fairwayStripe: new THREE.Color(C.fairwayStripe),
    green: new THREE.Color(C.green),
    greenStripe: new THREE.Color(C.greenStripe),
    rough: new THREE.Color(C.rough),
    semiRough: new THREE.Color(C.semiRough),
    ob: new THREE.Color(C.ob),
    sand: new THREE.Color(C.sand),
    waterDeep: new THREE.Color(C.waterDeep),
  };

  let p = 0,
    c = 0,
    u = 0;
  for (let j = 0; j < nz; j++) {
    const z = b.minZ + j * cell;
    for (let i = 0; i < nx; i++) {
      const x = b.minX + i * cell;
      positions[p] = x;
      positions[p + 1] = course.heightAt(x, z);
      positions[p + 2] = z;
      p += 3;

      const surf = course.surfaceAt(x, z);
      let base: THREE.Color;
      if (surf === "green") {
        base = Math.floor((x + z) / 2.4) & 1 ? palette.green : palette.greenStripe;
      } else if (surf === "fairway") {
        base = Math.floor(z / 4.5) & 1 ? palette.fairway : palette.fairwayStripe;
      } else if (surf === "sand") {
        base = palette.sand;
      } else if (surf === "water") {
        base = palette.waterDeep;
      } else if (surf === "ob") {
        base = palette.ob;
      } else {
        base = course.distToPath(x, z) < def.fairwayWidth + 5 ? palette.semiRough : palette.rough;
      }
      const k = 0.955 + hash2(x, z) * 0.09; // 细微明暗变化
      colors[c] = base.r * k;
      colors[c + 1] = base.g * k;
      colors[c + 2] = base.b * k;
      c += 3;

      uvs[u] = x / 6.5;
      uvs[u + 1] = z / 6.5;
      u += 2;
    }
  }

  // 两个三角形组成一个格子，顶点顺序保证法线朝上
  const indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let q = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i,
        bb = a + 1,
        cc = a + nx,
        d = cc + 1;
      indices[q++] = a;
      indices[q++] = cc;
      indices[q++] = bb;
      indices[q++] = bb;
      indices[q++] = cc;
      indices[q++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, assets.terrainMat);
  mesh.name = "terrain";
  // 实时阴影落在地面上（球仍用假阴影，不受影响）
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
  own.geo.push(geo);
}

/** 水面：半透明圆盘，岸线由地形与水面的交线自然形成 */
function buildWater(course: GameCourse, group: THREE.Group, own: Owned, theme: Theme): void {
  const assets = ensureThemeAssets(theme);
  const waters = course.def.waters || [];
  for (let i = 0; i < waters.length; i++) {
    const w = waters[i];
    const geo = new THREE.CircleGeometry(w.r, 56);
    geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv,
      pos = geo.attributes.position;
    for (let k = 0; k < uv.count; k++) {
      uv.setXY(k, (pos.getX(k) + w.x) / 9, (pos.getZ(k) + w.z) / 9); // 按世界尺寸平铺波纹
    }
    const mesh = new THREE.Mesh(geo, assets.waterMat);
    mesh.position.set(w.x, course.waterLevel, w.z);
    mesh.renderOrder = 1;
    group.add(mesh);
    own.geo.push(geo);
  }
}

/** 发球台：浅色草垫 + 两个发球标记 */
function buildTee(course: GameCourse, group: THREE.Group, own: Owned, theme: Theme): void {
  const t = course.tee;
  const padGeo = new THREE.BoxGeometry(3.6, 0.1, 3.6);
  const padMat = new THREE.MeshLambertMaterial({ color: theme.palette.tee });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.set(t.x, t.y - 0.01, t.z);
  group.add(pad);

  const markerGeo = new THREE.SphereGeometry(0.17, 12, 8);
  const redMat = new THREE.MeshLambertMaterial({ color: 0xff5a4a });
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  [-1.25, 1.25].forEach((dx, i) => {
    const marker = new THREE.Mesh(markerGeo, i === 0 ? redMat : whiteMat);
    marker.position.set(t.x + dx, t.y + 0.2, t.z);
    group.add(marker);
  });
  own.geo.push(padGeo, markerGeo);
  own.mat.push(padMat, redMat, whiteMat);
}

/** 洞杯（深色圆片 + 白色洞口环）与旗杆（带飘动动画的旗面） */
function buildCupAndFlag(course: GameCourse, group: THREE.Group, own: Owned, theme: Theme): void {
  const assets = ensureThemeAssets(theme);
  const h = course.hole;
  const R = Config.PHYSICS.holeRadius;

  const cupGeo = new THREE.CircleGeometry(R, 40);
  cupGeo.rotateX(-Math.PI / 2);
  const cupMat = new THREE.MeshBasicMaterial({
    color: 0x0d1f18,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const cup = new THREE.Mesh(cupGeo, cupMat);
  cup.position.set(h.x, h.y + 0.015, h.z);

  const rimGeo = new THREE.RingGeometry(R, R + 0.07, 40);
  rimGeo.rotateX(-Math.PI / 2);
  const rimMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.set(h.x, h.y + 0.02, h.z);
  group.add(cup, rim);

  const flag = new THREE.Group();
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 3.6, 8);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.y = 1.6;
  const knobGeo = new THREE.SphereGeometry(0.09, 10, 8);
  const knob = new THREE.Mesh(knobGeo, poleMat);
  knob.position.y = 3.42;

  const clothGeo = new THREE.PlaneGeometry(1.3, 0.82, 8, 2);
  clothGeo.translate(0.65, 0, 0); // 让旗杆一侧成为原点
  const clothMat = new THREE.MeshLambertMaterial({
    color: theme.palette.flag,
    side: THREE.DoubleSide,
  });
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.position.set(0.04, 2.95, 0);

  flag.add(pole, knob, cloth);
  flag.position.set(h.x, h.y, h.z);
  group.add(flag);

  const clothBase = Float32Array.from(clothGeo.attributes.position.array);
  const clothIndexAttr = clothGeo.index;
  if (!clothIndexAttr) throw new Error("旗面几何缺少索引");
  const clothIndex = clothIndexAttr.array;
  const clothPos = clothGeo.attributes.position.array;
  const clothNor = clothGeo.attributes.normal.array;

  /**
   * 旗面法线：与 BufferGeometry.computeVertexNormals() 的结果逐位相同，
   * 但直接读写类型化数组，不在每帧新建 8 个临时向量。
   */
  function updateClothNormals(): void {
    const nor = clothNor;
    for (let i = 0; i < nor.length; i++) nor[i] = 0;
    for (let i = 0; i < clothIndex.length; i += 3) {
      const a = clothIndex[i] * 3;
      const b = clothIndex[i + 1] * 3;
      const c = clothIndex[i + 2] * 3;
      const cbx = clothPos[c] - clothPos[b];
      const cby = clothPos[c + 1] - clothPos[b + 1];
      const cbz = clothPos[c + 2] - clothPos[b + 2];
      const abx = clothPos[a] - clothPos[b];
      const aby = clothPos[a + 1] - clothPos[b + 1];
      const abz = clothPos[a + 2] - clothPos[b + 2];
      const nx = cby * abz - cbz * aby;
      const ny = cbz * abx - cbx * abz;
      const nz = cbx * aby - cby * abx;
      nor[a] += nx;
      nor[a + 1] += ny;
      nor[a + 2] += nz;
      nor[b] += nx;
      nor[b + 1] += ny;
      nor[b + 2] += nz;
      nor[c] += nx;
      nor[c + 1] += ny;
      nor[c + 2] += nz;
    }
    for (let i = 0; i < nor.length; i += 3) {
      const x = nor[i];
      const y = nor[i + 1];
      const z = nor[i + 2];
      const inv = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      nor[i] = x * inv;
      nor[i + 1] = y * inv;
      nor[i + 2] = z * inv;
    }
    clothGeo.attributes.normal.needsUpdate = true;
  }
  course.flag = flag;
  course.setFlagVisible = (visible: boolean): void => {
    flag.visible = visible;
  };
  // 旗面当前的偏转角（弧度）：平滑地转向下风方向
  let flagYaw = 0;
  course.update = (dt: number, time: number): void => {
    // 旗面朝下风方向偏转：局部 +X 轴转到风的方向（方向向量 (cos θ, -sin θ) ∝ (wx, wz)）
    const wind = course.wind;
    const windSpeed = Math.hypot(wind.x, wind.z);
    if (windSpeed > 0.001) {
      flagYaw = dampAngle(flagYaw, Math.atan2(-wind.z, wind.x), Config.WIND.flagLambda, dt);
      flag.rotation.y = flagYaw;
    }
    // 摆幅与频率随风速增大；无风时保持轻微飘动
    const gust = clamp(windSpeed / Config.WIND.flagFullSpeed, 0, 1);
    const amp = 0.09 + 0.1 * gust;
    const amp2 = 0.05 + 0.07 * gust;
    const freq = 5.2 + 2.4 * gust;
    const freq2 = 2.3 + 1.2 * gust;
    const pos = clothGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = clothBase[i * 3];
      const w = x / 1.3; // 0（旗杆侧）→ 1（旗尾）
      pos.setZ(
        i,
        Math.sin(time * freq - x * 4.2) * amp * w + Math.sin(time * freq2 - x * 2.1) * amp2 * w,
      );
      pos.setY(i, clothBase[i * 3 + 1] - w * w * 0.12);
    }
    pos.needsUpdate = true;
    updateClothNormals();
    // 水面波纹缓慢流动
    assets.rippleTex.offset.set(time * 0.012, time * 0.02);
  };

  own.geo.push(cupGeo, rimGeo, poleGeo, knobGeo, clothGeo);
  own.mat.push(cupMat, rimMat, poleMat, clothMat);
}

/** 树影：沿背光方向拉长的柔和圆片，贴合地形坡度 */
function buildTreeShadows(course: GameCourse, group: THREE.Group, own: Owned, theme: Theme): void {
  const assets = ensureShared();
  const trees = course.trees;
  if (!trees.length) return;
  const geo = new THREE.CircleGeometry(1, 18);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, assets.shadowMat, trees.length);
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const qTilt = new THREE.Quaternion(),
    qYaw = new THREE.Quaternion();

  const sun = theme.light.sunDirection;
  let yaw = 0;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    const s = t.s;
    // 树冠高度 / tan(太阳高度角)：没有树冠的仙人掌与岩石按树干高度算
    const height = t.canopyR > 0 ? 4.2 : t.trunkH * 1.6;
    const k = height / sun[1];
    const dx = -sun[0] * k,
      dz = -sun[2] * k;
    const x = t.x + dx * s,
      z = t.z + dz * s;
    const g = course.gradientAt(x, z);
    normal.set(-g.x, 1, -g.z).normalize();
    qTilt.setFromUnitVectors(up, normal);
    yaw = Math.atan2(-dz, dx);
    qYaw.setFromAxisAngle(up, yaw);
    dummy.position.set(x, course.heightAt(x, z) + 0.04, z);
    dummy.quaternion.copy(qTilt).multiply(qYaw);
    // 没有树冠的树按树干粗细投影
    const radius = t.canopyR > 0 ? t.canopyR : t.trunkR * 1.4;
    dummy.scale.set(radius * 1.55, 1, radius * 1.15);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  // 换洞重建时按当前状态套用：实时阴影开着就要隐藏假树影
  mesh.visible = treeShadowsVisible;
  group.add(mesh);
  own.geo.push(geo);
  own.inst.push(mesh);
  treeShadowMesh = mesh;
}

/** 当前球洞的假树影网格：实时阴影开启时隐藏（两者重叠会发黑） */
let treeShadowMesh: THREE.InstancedMesh | null = null;
/** 假树影应该显示还是隐藏：换洞重建时按它套用 */
let treeShadowsVisible = true;

/** 显示 / 隐藏假树影 */
export function setTreeShadowsVisible(on: boolean): void {
  treeShadowsVisible = on;
  if (treeShadowMesh) treeShadowMesh.visible = on;
}

/** 假树影当前是否真的显示（自动化测试用） */
export function treeShadowShown(): boolean {
  return treeShadowMesh ? treeShadowMesh.visible : false;
}

/** 出界桩：沿可打区域边界排列的白色小木桩 */
function buildStakes(course: GameCourse, group: THREE.Group, own: Owned): void {
  const def = course.def,
    path = def.path;
  const off = def.roughWidth - 0.7;
  const step = 9;
  const points: number[] = [];

  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len;
    const nx = -uz,
      nz = ux;
    const count = Math.max(1, Math.round(len / step));
    for (let k = 0; k <= count; k++) {
      const t = k / count;
      const cx = a.x + (b.x - a.x) * t,
        cz = a.z + (b.z - a.z) * t;
      points.push(cx + nx * off, cz + nz * off, cx - nx * off, cz - nz * off);
    }
    // 两端的半圆
    const arc = Math.round((Math.PI * off) / step);
    for (let k = 1; k < arc; k++) {
      const ang = (k / arc) * Math.PI;
      const c = Math.cos(ang) * off,
        s = Math.sin(ang) * off;
      if (i === 0) points.push(a.x + nx * c - ux * s, a.z + nz * c - uz * s);
      if (i === path.length - 2) points.push(b.x + nx * c + ux * s, b.z + nz * c + uz * s);
    }
  }

  const geo = new THREE.CylinderGeometry(0.08, 0.08, 1.0, 6);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, points.length / 2);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < points.length; i += 2) {
    dummy.position.set(points[i], course.heightAt(points[i], points[i + 1]) - 0.05, points[i + 1]);
    dummy.updateMatrix();
    mesh.setMatrixAt(i / 2, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  group.add(mesh);
  own.geo.push(geo);
  own.mat.push(mat);
  own.inst.push(mesh);
}

/* =========================================================
 * 对外接口
 * ========================================================= */
export function build(def: HoleDef, index: number, packId = ""): GameCourse {
  ensureShared();
  const theme = getTheme(def.theme);
  const course = createModel(def, index) as GameCourse;
  const group = new THREE.Group();
  group.name = "course-" + index;
  const own = createOwned();

  buildTerrain(course, group, own, theme);
  buildWater(course, group, own, theme);
  buildTee(course, group, own, theme);
  buildCupAndFlag(course, group, own, theme);
  // 植被与树影：按主题建模（松树 / 圆冠树 / 仙人掌 / 岩石 / 覆雪松 / 枯树）
  buildVegetation(course, theme, group, own);
  buildTreeShadows(course, group, own, theme);
  buildStakes(course, group, own);
  // 点缀物：草丛、花与灌木，只落在长草与出界区
  buildDecor(course, theme, group, own);
  // 地标：风车、灯塔、石灯笼、桥、木屋与观景台，全部在界外
  buildLandmarks(course, packId, theme, group, own);
  // 环境粒子：按主题分配，数量乘画质预算
  buildParticles(theme, def.seed, group, own);

  // 每帧更新：旗面与水面（buildCupAndFlag 里接的）+ 地标动画
  const baseUpdate = course.update;
  course.update = (dt: number, time: number): void => {
    baseUpdate(dt, time);
    Landmarks.update(dt, time);
  };

  course.group = group;
  course.theme = theme;
  // 小动物：实例网格挂在球场组下，随洞一起销毁（共享的几何体与材质不释放）
  Animals.build(course, group);
  course.dispose = (): void => {
    disposeOwned(own);
    Decor.dispose();
    Landmarks.dispose();
    Particles.dispose();
    Animals.dispose();
    treeShadowMesh = null;
  };
  return course;
}
