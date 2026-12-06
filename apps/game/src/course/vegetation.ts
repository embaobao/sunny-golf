import { type CourseModel, createRng, type Tree } from "@sunny-golf/core";
import * as THREE from "three";
import { type PathPoint, pickRoughSpot, type Spot } from "./placement";
import type { Owned } from "./resources";
import type { Theme } from "./themes";

/* =========================================================
 * 植被：按主题给树建模
 *   · 松树与圆冠树：三层锥体 + 两团树冠，全部用 InstancedMesh；
 *   · 仙人掌：柱身 + 两条手臂，合并成一个几何体；
 *   · 岩石：噪声位移的二十面体，平面着色；
 *   · 覆雪松树：松树顶部再扣一顶白帽；
 *   · 枯树：光秃的树干与几根枝杈。
 *
 *   meadow 主题的每个数字都与 1.0 一致（同一份几何参数、层高与 HSL 偏移），
 *   菜单画面就是这座主题的第 1 洞，改动会让渲染基线漂移。
 * ========================================================= */

/** 1.0 用的就是 6.283（不是 2π）：换常数会让菜单基线漂移 */
const TURN = 6.283;

/** 枯树位置的种子偏移：枯树不能挤掉地形与动物用的随机序列 */
const DEAD_SEED = 0x5bd1e995;

/* ---------- 复用的临时对象（建场时用，不是每帧） ---------- */
const dummy = new THREE.Object3D();
const color = new THREE.Color();

/** 几何体的一个零件：基础几何 + 位置与旋转 */
interface Part {
  geo: THREE.BufferGeometry;
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

/** 把零件合并成一个几何体（位置、法线、索引） */
function mergeParts(parts: Part[]): THREE.BufferGeometry {
  let total = 0;
  for (let i = 0; i < parts.length; i++) total += parts[i].geo.attributes.position.count;
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const index: number[] = [];
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const org = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);
  const vtx = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const nmat = new THREE.Matrix3();
  let vo = 0;
  let base = 0;
  for (let i = 0; i < parts.length; i++) {
    const piece = parts[i];
    euler.set(piece.rx, piece.ry, piece.rz);
    quat.setFromEuler(euler);
    mat.compose(org.set(piece.x, piece.y, piece.z), quat, scl);
    nmat.getNormalMatrix(mat);
    const src = piece.geo.attributes.position;
    const srcN = piece.geo.attributes.normal;
    for (let i2 = 0; i2 < src.count; i2++) {
      vtx.fromBufferAttribute(src, i2).applyMatrix4(mat);
      position[vo] = vtx.x;
      position[vo + 1] = vtx.y;
      position[vo + 2] = vtx.z;
      nrm.fromBufferAttribute(srcN, i2).applyMatrix3(nmat).normalize();
      normal[vo] = nrm.x;
      normal[vo + 1] = nrm.y;
      normal[vo + 2] = nrm.z;
      vo += 3;
    }
    const idx = piece.geo.index;
    if (idx) {
      for (let i2 = 0; i2 < idx.count; i2++) index.push(idx.getX(i2) + base);
    } else {
      for (let i2 = 0; i2 < src.count; i2++) index.push(i2 + base);
    }
    base += src.count;
    // 基础几何只是素材，合并完就释放
    piece.geo.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 仙人掌：柱身 + 两条手臂（几何按 s = 1 建模，实例再乘 s）。
 * 柱身半径与高度和 core 里的碰撞圆柱一致（0.42 / 3.6）。
 */
function buildCactus(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(0.42, 0.48, 3.6, 10);
  body.translate(0, 1.8, 0);
  const armParts: Part[] = [{ geo: body, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 }];
  // 一条手臂：先横着伸出去，再竖起来
  const arm = (h: number, side: number, reach: number, up: number): void => {
    const horiz = new THREE.CylinderGeometry(0.13, 0.15, reach, 8);
    horiz.rotateZ(Math.PI / 2);
    armParts.push({
      geo: horiz,
      x: side * (0.4 + reach / 2),
      y: h,
      z: 0,
      rx: 0,
      ry: 0,
      rz: 0,
    });
    const vert = new THREE.CylinderGeometry(0.12, 0.13, up, 8);
    vert.translate(0, up / 2, 0);
    armParts.push({
      geo: vert,
      x: side * (0.4 + reach),
      y: h,
      z: 0,
      rx: 0,
      ry: 0,
      rz: 0,
    });
  };
  arm(1.9, 1, 0.85, 1.15);
  arm(1.25, -1, 0.7, 1.0);
  return mergeParts(armParts);
}

/** 岩石：噪声位移的二十面体，压扁成矮丘（高度约 1.3 米，与碰撞圆柱一致） */
function buildRock(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.05, 1);
  const pos = geo.attributes.position;
  const rng = createRng(0x9e3779b9);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 0.82 + rng() * 0.36;
    pos.setXYZ(i, x * k, y * k * 0.62, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 枯树：光秃的树干与几根枝杈 */
function buildDeadTree(): THREE.BufferGeometry {
  const parts: Part[] = [];
  const trunk = new THREE.CylinderGeometry(0.18, 0.26, 3.4, 7);
  trunk.translate(0, 1.7, 0);
  parts.push({ geo: trunk, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 });
  const branch = (h: number, a: number, len: number, ry: number): void => {
    const geo = new THREE.CylinderGeometry(0.06, 0.09, len, 5);
    parts.push({
      geo: geo,
      x: -Math.sin(a) * (len / 2),
      y: h + Math.cos(a) * (len / 2),
      z: 0,
      rx: 0,
      ry: ry,
      rz: a,
    });
  };
  branch(1.9, 0.85, 1.2, 0);
  branch(2.4, -0.7, 1.0, 1.2);
  branch(2.8, 0.6, 0.85, 2.4);
  branch(1.3, -1.0, 0.9, 0.6);
  return mergeParts(parts);
}

/**
 * 按主题建场内的树。
 * 每种树 1–3 个 InstancedMesh：树干、树冠、树干配件各一个。
 */
export function buildVegetation(
  course: CourseModel,
  theme: Theme,
  group: THREE.Group,
  own: Owned,
): void {
  const trees = course.trees;
  if (!trees.length) return;
  const P = theme.palette;
  const S = theme.trees;

  const pines: Tree[] = [];
  const rounds: Tree[] = [];
  const cacti: Tree[] = [];
  const rocks: Tree[] = [];
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (t.type === "pine") pines.push(t);
    else if (t.type === "round") rounds.push(t);
    else if (t.type === "cactus") cacti.push(t);
    else rocks.push(t);
  }

  /* ---------- 树干：松树与圆冠树共用一份圆柱 ---------- */
  if (pines.length + rounds.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.75, 1, 1, 6);
    trunkGeo.translate(0, 0.5, 0);
    const trunkMat = new THREE.MeshLambertMaterial({ color: P.trunk, flatShading: true });
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, pines.length + rounds.length);
    let ti = 0;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      if (t.type === "cactus" || t.type === "rock") continue;
      const y0 = course.heightAt(t.x, t.z) - 0.15;
      dummy.position.set(t.x, y0, t.z);
      dummy.rotation.set(0, t.tint * TURN, 0);
      dummy.scale.set(t.trunkR, t.trunkH + 0.15, t.trunkR);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(ti++, dummy.matrix);
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.frustumCulled = false;
    group.add(trunkMesh);
    trunkMesh.castShadow = true;
    own.geo.push(trunkGeo);
    own.mat.push(trunkMat);
    own.inst.push(trunkMesh);
  }

  /* ---------- 叶色：松树锥体与圆冠树共用一份材质 ---------- */
  const leafMat =
    pines.length + rounds.length > 0
      ? new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true })
      : null;

  /* ---------- 松树：三层锥体 ---------- */
  if (pines.length > 0) {
    const coneGeo = new THREE.ConeGeometry(1, 1, 7);
    coneGeo.translate(0, 0.5, 0);
    const coneMesh = new THREE.InstancedMesh(coneGeo, leafMat as THREE.Material, pines.length * 3);
    const pineBase = new THREE.Color(P.pine);
    let ci = 0;
    for (let i = 0; i < pines.length; i++) {
      const t = pines[i];
      const s = t.s;
      const y0 = course.heightAt(t.x, t.z) - 0.15;
      for (let k = 0; k < 3; k++) {
        const layer = S.pineLayers[k];
        dummy.position.set(t.x, y0 + layer[2] * s, t.z);
        dummy.rotation.set(0, t.tint * TURN + k * 0.7, 0);
        dummy.scale.set(layer[0] * s, layer[1] * s, layer[0] * s);
        dummy.updateMatrix();
        coneMesh.setMatrixAt(ci, dummy.matrix);
        color
          .copy(pineBase)
          .offsetHSL(
            (t.tint - 0.5) * S.pineHue,
            0,
            (t.tint - 0.5) * S.pineLight + k * S.pineLayerLight,
          );
        coneMesh.setColorAt(ci++, color);
      }
    }
    coneMesh.count = ci;
    coneMesh.instanceMatrix.needsUpdate = true;
    if (coneMesh.instanceColor) coneMesh.instanceColor.needsUpdate = true;
    coneMesh.frustumCulled = false;
    group.add(coneMesh);
    coneMesh.castShadow = true;
    own.geo.push(coneGeo);
    own.inst.push(coneMesh);
  }

  /* ---------- 雪帽：松树顶部再扣一顶白帽 ---------- */
  if (theme.snowCap && pines.length > 0) {
    const capGeo = new THREE.ConeGeometry(1, 1, 7);
    capGeo.translate(0, 0.5, 0);
    const capMat = new THREE.MeshLambertMaterial({ color: 0xf7fbff, flatShading: true });
    const capMesh = new THREE.InstancedMesh(capGeo, capMat, pines.length);
    const top = S.pineLayers[S.pineLayers.length - 1];
    for (let i = 0; i < pines.length; i++) {
      const t = pines[i];
      const s = t.s;
      const y0 = course.heightAt(t.x, t.z) - 0.15;
      dummy.position.set(t.x, y0 + (top[2] + top[1] * 0.52) * s, t.z);
      dummy.rotation.set(0, t.tint * TURN + 0.4, 0);
      dummy.scale.set(top[0] * 0.52 * s, top[1] * 0.52 * s, top[0] * 0.52 * s);
      dummy.updateMatrix();
      capMesh.setMatrixAt(i, dummy.matrix);
    }
    capMesh.instanceMatrix.needsUpdate = true;
    capMesh.frustumCulled = false;
    group.add(capMesh);
    capMesh.castShadow = true;
    own.geo.push(capGeo);
    own.mat.push(capMat);
    own.inst.push(capMesh);
  }

  /* ---------- 圆冠树：两团树冠 ---------- */
  if (rounds.length > 0) {
    const blobGeo = new THREE.IcosahedronGeometry(1, 1);
    const blobMesh = new THREE.InstancedMesh(blobGeo, leafMat as THREE.Material, rounds.length * 2);
    const roundBase = new THREE.Color(P.roundTree);
    // 樱花主题：粉色是樱花，橙色是枫树，按 tint 分半
    const variantA = theme.roundVariants ? new THREE.Color(theme.roundVariants[0]) : null;
    const variantB = theme.roundVariants ? new THREE.Color(theme.roundVariants[1]) : null;
    let bi = 0;
    for (let i = 0; i < rounds.length; i++) {
      const t = rounds[i];
      const s = t.s;
      const y0 = course.heightAt(t.x, t.z) - 0.15;
      const base = variantA && variantB ? (t.tint < 0.5 ? variantA : variantB) : roundBase;

      dummy.position.set(t.x, y0 + S.roundHeight * s, t.z);
      dummy.rotation.set(t.tint * 3, t.tint * TURN, 0);
      dummy.scale.set(S.roundScale[0] * s, S.roundScale[1] * s, S.roundScale[2] * s);
      dummy.updateMatrix();
      blobMesh.setMatrixAt(bi, dummy.matrix);
      color.copy(base).offsetHSL((t.tint - 0.5) * S.roundHue, 0, (t.tint - 0.5) * S.roundLight);
      blobMesh.setColorAt(bi++, color);

      // 第二团：位置与颜色都比主冠浅一点
      dummy.position.set(
        t.x + (t.tint - 0.5) * S.roundSecondOffset[0] * s,
        y0 + S.roundSecondHeight * s,
        t.z + (0.5 - t.tint) * S.roundSecondOffset[1] * s,
      );
      dummy.scale.setScalar(S.roundSecondScale * s);
      dummy.updateMatrix();
      blobMesh.setMatrixAt(bi, dummy.matrix);
      color
        .copy(base)
        .offsetHSL(
          (t.tint - 0.5) * S.roundHue,
          0,
          (t.tint - 0.5) * S.roundLight + S.roundSecondLight,
        );
      blobMesh.setColorAt(bi++, color);
    }
    blobMesh.count = bi;
    blobMesh.instanceMatrix.needsUpdate = true;
    if (blobMesh.instanceColor) blobMesh.instanceColor.needsUpdate = true;
    blobMesh.frustumCulled = false;
    group.add(blobMesh);
    blobMesh.castShadow = true;
    own.geo.push(blobGeo);
    own.inst.push(blobMesh);
  }

  /* ---------- 仙人掌 ---------- */
  if (cacti.length > 0) {
    const geo = buildCactus();
    const mat = new THREE.MeshLambertMaterial({ color: P.cactus, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, cacti.length);
    for (let i = 0; i < cacti.length; i++) {
      const t = cacti[i];
      dummy.position.set(t.x, course.heightAt(t.x, t.z) - 0.15, t.z);
      dummy.rotation.set(0, t.tint * TURN, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    mesh.castShadow = true;
    own.geo.push(geo);
    own.mat.push(mat);
    own.inst.push(mesh);
  }

  /* ---------- 岩石 ---------- */
  if (rocks.length > 0) {
    const geo = buildRock();
    const mat = new THREE.MeshLambertMaterial({ color: P.rock, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
    for (let i = 0; i < rocks.length; i++) {
      const t = rocks[i];
      dummy.position.set(t.x, course.heightAt(t.x, t.z) - 0.12, t.z);
      dummy.rotation.set(t.tint * 0.6, t.tint * TURN, t.tint * 0.3);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    mesh.castShadow = true;
    own.geo.push(geo);
    own.mat.push(mat);
    own.inst.push(mesh);
  }

  /* ---------- 枯树：雪主题的点缀，位置由种子派生 ---------- */
  if (theme.deadTrees > 0) {
    const geo = buildDeadTree();
    const mat = new THREE.MeshLambertMaterial({ color: P.deadWood, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, theme.deadTrees);
    const rng = createRng(course.def.seed ^ DEAD_SEED);
    const spot: Spot = { x: 0, z: 0 };
    const scratch: PathPoint = { x: 0, z: 0, dx: 0, dz: -1 };
    let n = 0;
    let guard = 0;
    while (n < theme.deadTrees && guard < theme.deadTrees * 40) {
      guard++;
      pickRoughSpot(course, rng, spot, scratch);
      // 枯树是纯装饰（没有碰撞）：只放在出界区，球进不去，不会出现球穿过树干；
      // 也不与场上的树重叠
      if (course.surfaceAt(spot.x, spot.z) !== "ob") continue;
      let crowded = false;
      for (let i = 0; i < trees.length; i++) {
        if (Math.hypot(trees[i].x - spot.x, trees[i].z - spot.z) < 3) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;
      dummy.position.set(spot.x, course.heightAt(spot.x, spot.z) - 0.12, spot.z);
      dummy.rotation.set(0, rng() * TURN, 0);
      dummy.scale.setScalar(0.8 + rng() * 0.5);
      dummy.updateMatrix();
      mesh.setMatrixAt(n++, dummy.matrix);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    mesh.castShadow = true;
    own.geo.push(geo);
    own.mat.push(mat);
    own.inst.push(mesh);
  }

  // 叶色材质与其它材质一起释放
  if (leafMat) own.mat.push(leafMat);
}
