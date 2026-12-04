import * as THREE from "three";
import { Config } from "./config.js";
import { Utils } from "./utils.js";

/* =========================================================
 * 8. AimGuide —— 瞄准辅助
 *    · 方向指示线：从球出发、贴地排列的小圆点（朝目标方向流动）
 *    · 弹道预览：沿预测轨迹等距排列的小球
 *    · 落点标记：首次落地处的圆环（落水 / 出界会变色）+ 预测停球点的小环
 * ========================================================= */

export const AimGuide = (() => {
  const PV = Config.PREVIEW;
  const R = Config.PHYSICS.ballRadius;
  let course = null;
  let dirMesh, arcMesh, rollMesh, landingRing, landingDot, restRing, ballMarker, holeMarker;
  let dummy = null,
    origin = null; // 延迟到 init() 中创建
  let yaw = 0;
  let dirPhase = 0;
  let pv = null; // 当前预览数据（BallPhysics.preview）
  let isPutter = false;
  let topMarkersOn = false;
  let topBall = null,
    topHole = null; // 延迟到 init() 中创建
  let topScale = 1;

  const DECAL = {
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  };

  function init(scene) {
    dummy = new THREE.Object3D();
    origin = new THREE.Vector3();
    topBall = new THREE.Vector3();
    topHole = new THREE.Vector3();
    const flat = new THREE.CircleGeometry(1, 14);
    flat.rotateX(-Math.PI / 2);

    dirMesh = new THREE.InstancedMesh(
      flat,
      new THREE.MeshBasicMaterial(Object.assign({ color: 0xffffff, opacity: 0.92 }, DECAL)),
      PV.dirDots,
    );
    rollMesh = new THREE.InstancedMesh(
      flat,
      new THREE.MeshBasicMaterial(Object.assign({ color: 0xffffff, opacity: 0.62 }, DECAL)),
      PV.rollDots,
    );
    arcMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }),
      PV.arcDots,
    );

    const ringGeo = new THREE.RingGeometry(0.8, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial(
      Object.assign({ color: 0xffe45c, opacity: 0.98, side: THREE.DoubleSide }, DECAL),
    );
    landingRing = new THREE.Mesh(ringGeo, ringMat);

    const dotGeo = new THREE.CircleGeometry(0.24, 20);
    dotGeo.rotateX(-Math.PI / 2);
    landingDot = new THREE.Mesh(
      dotGeo,
      new THREE.MeshBasicMaterial(Object.assign({ color: 0xffe45c, opacity: 0.95 }, DECAL)),
    );

    const restGeo = new THREE.RingGeometry(0.36, 0.52, 32);
    restGeo.rotateX(-Math.PI / 2);
    restRing = new THREE.Mesh(
      restGeo,
      new THREE.MeshBasicMaterial(
        Object.assign({ color: 0xffffff, opacity: 0.9, side: THREE.DoubleSide }, DECAL),
      ),
    );

    // 俯视视角下球 / 洞的标记：关闭深度测试，保证在高处也能看见
    const markerGeo = new THREE.RingGeometry(0.76, 1, 40);
    markerGeo.rotateX(-Math.PI / 2);
    ballMarker = new THREE.Mesh(
      markerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    holeMarker = new THREE.Mesh(
      markerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff4b4b,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );

    [dirMesh, arcMesh, rollMesh, landingRing, landingDot, restRing, ballMarker, holeMarker].forEach(
      (mesh) => {
        mesh.frustumCulled = false;
        mesh.visible = false;
        mesh.renderOrder = 4;
        scene.add(mesh);
      },
    );
    ballMarker.renderOrder = 7;
    holeMarker.renderOrder = 7;
  }

  function setCourse(c) {
    course = c;
  }

  /** 只显示方向指示线（瞄准阶段、尚未蓄力） */
  function showDirection(ballPos, dirYaw) {
    origin.copy(ballPos);
    yaw = dirYaw;
    pv = null;
    dirMesh.visible = true;
  }

  /** 显示方向线 + 弹道预览 + 落点（蓄力阶段） */
  function showPreview(ballPos, dirYaw, previewData, club) {
    origin.copy(ballPos);
    yaw = dirYaw;
    pv = previewData;
    isPutter = club.loftDeg <= 0;
    dirMesh.visible = true;
  }

  function hide() {
    pv = null;
    dirMesh.visible = arcMesh.visible = rollMesh.visible = false;
    landingRing.visible = landingDot.visible = restRing.visible = false;
  }

  /** 俯视视角下高亮球和洞 */
  function setTopMarkers(visible, ballPos, holePos, cameraHeight) {
    topMarkersOn = visible;
    ballMarker.visible = holeMarker.visible = visible;
    if (!visible) return;
    topBall.copy(ballPos);
    topHole.copy(holePos);
    topScale = Utils.clamp(cameraHeight * 0.012, 0.55, 4.2);
    ballMarker.position.set(ballPos.x, ballPos.y + 0.1, ballPos.z);
    holeMarker.position.set(holePos.x, holePos.y + 0.1, holePos.z);
    ballMarker.scale.setScalar(topScale);
    holeMarker.scale.setScalar(topScale);
  }

  /** 方向指示线：贴地小圆点，流动动画；遇到水或出界就停下 */
  function drawDirection(scale) {
    const sx = Math.sin(yaw),
      sz = -Math.cos(yaw);
    let n = 0;
    for (let i = 0; i < PV.dirDots; i++) {
      const d = 0.9 + i * PV.dirSpacing + dirPhase;
      const x = origin.x + sx * d,
        z = origin.z + sz * d;
      const surf = course.surfaceAt(x, z);
      if (surf === "ob" || surf === "water") break;
      const fade = 1 - (i / PV.dirDots) * 0.6;
      dummy.position.set(x, course.heightAt(x, z) + 0.07, z);
      dummy.scale.setScalar((0.14 * fade + 0.03) * scale);
      dummy.updateMatrix();
      dirMesh.setMatrixAt(n++, dummy.matrix);
    }
    dirMesh.count = n;
    dirMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * 沿轨迹按弧长等距放置小点。
   * pts: 轨迹点 (x,y,z)；[start, end): 使用的线段范围；lift: 离地高度
   */
  function fillDots(mesh, pts, start, end, spacing, radius, lift, shrink, scale) {
    const max = mesh.instanceMatrix.count;
    let n = 0;
    let acc = spacing * 0.6;
    for (let i = start; i < end && n < max; i++) {
      const ax = pts[i * 3],
        ay = pts[i * 3 + 1],
        az = pts[i * 3 + 2];
      const bx = pts[i * 3 + 3],
        by = pts[i * 3 + 4],
        bz = pts[i * 3 + 5];
      const seg = Math.hypot(bx - ax, by - ay, bz - az);
      if (seg <= 1e-6) continue;
      let t = acc;
      while (t <= seg && n < max) {
        const k = t / seg;
        dummy.position.set(ax + (bx - ax) * k, ay + (by - ay) * k + lift, az + (bz - az) * k);
        dummy.scale.setScalar(radius * (1 - shrink * (n / max)) * scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(n++, dummy.matrix);
        t += spacing;
      }
      acc = t - seg;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = n > 0;
  }

  function drawPreview(time, scale) {
    const pts = pv.points;
    const last = pv.count - 1;
    const land = pv.landingIndex;
    const flightEnd = land >= 0 ? land : last;

    // 飞行弹道（推杆没有飞行段）
    if (isPutter || land <= 0) {
      arcMesh.visible = false;
    } else {
      fillDots(arcMesh, pts, 0, flightEnd, PV.arcSpacing, 0.15, 0, 0.45, scale);
    }

    // 落地后的滚动路线
    if (PV.showRollPath && land >= 0 && land < last) {
      fillDots(rollMesh, pts, land, last, PV.rollSpacing, 0.11, -R + 0.07, 0.3, scale);
    } else if (isPutter) {
      fillDots(rollMesh, pts, 0, last, PV.rollSpacing, 0.12, -R + 0.07, 0.3, scale);
    } else {
      rollMesh.visible = false;
    }

    // 落点圆环：落水变蓝、出界变红
    let ringX,
      ringY,
      ringZ,
      tone = 0xffe45c;
    if (land >= 0) {
      ringX = pts[land * 3];
      ringY = pts[land * 3 + 1] - R + 0.09;
      ringZ = pts[land * 3 + 2];
      const surf = course.surfaceAt(ringX, ringZ);
      if (surf === "water") tone = 0x4fc3ff;
      else if (surf === "ob") tone = 0xff5a4a;
    } else if (pv.result === "water" || pv.result === "ob") {
      ringX = pv.x;
      ringY = pv.y - R + 0.09;
      ringZ = pv.z;
      tone = pv.result === "water" ? 0x4fc3ff : 0xff5a4a;
    } else {
      ringX = NaN;
    }
    if (ringX === ringX) {
      const pulse = 1 + Math.sin(time * 6) * 0.1;
      landingRing.visible = landingDot.visible = true;
      landingRing.position.set(ringX, ringY, ringZ);
      landingRing.scale.setScalar((isPutter ? 0.62 : 0.95) * pulse * scale);
      landingRing.material.color.set(tone);
      landingDot.position.set(ringX, ringY, ringZ);
      landingDot.scale.setScalar(scale);
      landingDot.material.color.set(tone);
    } else {
      landingRing.visible = landingDot.visible = false;
    }

    // 预测停球点
    if (pv.result === "stopped") {
      restRing.visible = true;
      restRing.position.set(pv.x, pv.y - R + 0.08, pv.z);
      restRing.scale.setScalar(scale);
    } else {
      restRing.visible = false;
    }
  }

  /** 每帧调用：推进动画并重画（点很少，开销可忽略） */
  function update(dt, time, viewScale) {
    dirPhase = (dirPhase + dt * 2.2) % PV.dirSpacing;
    if (dirMesh.visible) drawDirection(viewScale);
    if (pv) drawPreview(time, viewScale);
    if (topMarkersOn) {
      const s = topScale * (1 + Math.sin(time * 5) * 0.08);
      ballMarker.scale.setScalar(s);
      holeMarker.scale.setScalar(s);
    }
  }

  return {
    init: init,
    setCourse: setCourse,
    showDirection: showDirection,
    showPreview: showPreview,
    hide: hide,
    setTopMarkers: setTopMarkers,
    update: update,
  };
})();
