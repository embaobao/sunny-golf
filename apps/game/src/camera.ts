import { type CourseModel, clamp, DEG, damp, dampAngle, wrapAngle, yawTo } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "./config";
import { pullBack, pullFov, pullHeight } from "./feel-core";
import { GameState, type GameStateName } from "./state";

/* =========================================================
 * 9. CameraController —— 相机逻辑
 *    相机始终围绕"目标位姿"做指数平滑，因此任何切换（瞄准 → 飞行 → 停球 → 俯视）
 *    都是连续运动，不会跳变。
 *    · 跟随视角：瞄准时在球后方；球飞行时尾随；停球后自动回到球后方并朝向球洞
 *    · 俯视视角：从正上方俯视，并自动调整高度让球和球洞同时入画
 * ========================================================= */

/** 相机每帧需要的世界状态 */
export interface CameraContext {
  state: GameStateName;
  ball: THREE.Vector3;
  hole: THREE.Vector3;
  course: CourseModel;
  groundY: number;
  vx: number;
  vz: number;
  /** 蓄力力度（0..1）：镜头据此后拉并改变视场角 */
  power: number;
}

export const CameraController = (() => {
  const C = Config.CAMERA;
  const F = Config.FEEL;
  const S = GameState.S;
  let camera!: THREE.PerspectiveCamera;
  let mode: "follow" | "top" = "follow"; // 'follow' | 'top'
  let baseYaw = 0; // 视角朝向（地面投影），也是瞄准的基准方向
  let pitch = C.followPitchDefault; // 跟随视角的俯仰
  let yaw = 0; // 平滑后的实际朝向
  let orbit = 0; // 菜单 / 进洞时的环绕角
  let ready = false; // false 时下一帧直接就位（不插值）
  let topHeight = 0;
  let shakeEnabled = true; // 镜头震动开关
  let baseFov = C.fovPortrait; // 基础视场角（SceneManager.resize() 之后读入）
  let fov = C.fovPortrait; // 当前视场角
  let trauma = 0; // 震动创伤值（0..1）
  let shakeTime = 0; // 伪噪声的时间
  let reducedMotion = false; // prefers-reduced-motion: reduce 时震动幅度降到 30%
  let pos!: THREE.Vector3;
  let look!: THREE.Vector3;
  let tPos!: THREE.Vector3;
  let tLook!: THREE.Vector3;
  let up!: THREE.Vector3;
  let tUp!: THREE.Vector3;
  let focus!: THREE.Vector3; // 延迟到 init() 中创建
  const fwd = new THREE.Vector3(); // 震动用的相机前向
  const right = new THREE.Vector3(); // 震动用的相机右向

  function init(cam: THREE.PerspectiveCamera): void {
    camera = cam;
    baseFov = cam.fov;
    fov = cam.fov;
    reducedMotion = prefersReducedMotion();
    pos = new THREE.Vector3();
    look = new THREE.Vector3();
    tPos = new THREE.Vector3();
    tLook = new THREE.Vector3();
    up = new THREE.Vector3(0, 1, 0);
    tUp = new THREE.Vector3(0, 1, 0);
    focus = new THREE.Vector3();
  }

  /** 转动视角：dx / dy 为屏幕像素位移（向右拖 → 视角右转；向下拖 → 视角抬高） */
  function rotate(dx: number, dy: number): void {
    baseYaw = wrapAngle(baseYaw + dx * Config.INPUT.lookSensitivity);
    if (mode === "follow") {
      pitch = clamp(pitch + dy * Config.INPUT.pitchSensitivity, C.followPitchMin, C.followPitchMax);
    }
  }

  function rotateByAngle(angle: number): void {
    baseYaw = wrapAngle(baseYaw + angle);
  }

  /** 把视角朝向对准某个方向；instant = true 时立即就位（切洞时用） */
  function alignTo(targetYaw: number, instant?: boolean): void {
    baseYaw = wrapAngle(targetYaw);
    if (instant) {
      yaw = baseYaw;
      ready = false;
    }
  }

  function setMode(next: "follow" | "top"): void {
    mode = next;
  }
  function toggleMode(): "follow" | "top" {
    mode = mode === "follow" ? "top" : "follow";
    return mode;
  }
  function snap(): void {
    ready = false;
  }

  /** 镜头震动开关：关掉后任何震动请求都不生效 */
  function setShakeEnabled(on: boolean): void {
    shakeEnabled = !!on;
  }

  /** 读入基础视场角（横竖屏切换后由 SceneManager.resize() 之后调用） */
  function setBaseFov(next: number): void {
    if (next > 0) baseFov = next;
  }

  /** 加一笔震动：多次叠加，但不超过 1 */
  function addTrauma(v: number): void {
    trauma = Math.min(1, trauma + (v > 0 ? v : 0));
  }

  /** 系统是否要求减少动态效果 */
  function prefersReducedMotion(): boolean {
    try {
      return (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    } catch {
      return false;
    }
  }

  /** 把随时间累积的量复位（渲染基线用） */
  function resetMotion(): void {
    orbit = 0;
    ready = false;
    trauma = 0;
    shakeTime = 0;
    fov = baseFov;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  /** 根据当前状态计算相机的目标位姿 */
  function computeTargets(dt: number, ctx: CameraContext): void {
    const st = ctx.state;
    const b = ctx.ball;
    let yawTarget = baseYaw;
    let dist = 0,
      height = 0,
      lookAhead = 0;
    tUp.set(0, 1, 0);
    focus.copy(b);

    if (st === S.MENU || st === S.REGION_SELECT) {
      /* 开始界面与地区选择屏：绕发球台缓慢环绕，展示球场 */
      orbit += dt * 0.1;
      yawTarget = orbit;
      focus.y += 2;
      dist = C.menuOrbitDistance;
      height = C.menuOrbitHeight;
    } else if (st === S.HOLED || st === S.HOLE_SUMMARY || st === S.GAME_OVER) {
      /* 进洞后：绕球洞环绕 */
      orbit += dt * 0.35;
      yawTarget = orbit;
      focus.set(ctx.hole.x, ctx.hole.y + 0.6, ctx.hole.z);
      dist = C.holeOrbitDistance;
      height = C.holeOrbitHeight;
    } else if (st === S.BALL_FLYING || st === S.BALL_ROLLING || st === S.PENALTY) {
      /* 球在运动：尾随。相机高度随球的飞行高度按比例抬升，保留"球飞起来"的感觉 */
      const flying = st === S.BALL_FLYING;
      dist = flying ? C.flyDistance : C.rollDistance;
      height = (flying ? C.flyHeight : C.rollHeight) + (b.y - ctx.groundY) * C.flyAltitudeRatio;
      lookAhead = 4;
      if (st !== S.PENALTY && Math.hypot(ctx.vx, ctx.vz) > 2.5) {
        yawTarget = yawTo(ctx.vx, ctx.vz);
      }
    } else {
      /* 瞄准 / 蓄力 / 切洞：相机位于球后方，朝向即瞄准方向；蓄力时后拉 */
      dist = C.followDistance * Math.cos(pitch) * pullBack(ctx.power);
      height = (C.followDistance * Math.sin(pitch) + 0.6) * pullHeight(ctx.power);
      lookAhead = C.lookAhead;
    }

    if (mode === "top" && st !== S.MENU && st !== S.REGION_SELECT) {
      /* 俯视：取球与洞的中点作为画面中心，并算出让两者同时入画所需的高度 */
      const hx = ctx.hole.x - b.x,
        hz = ctx.hole.z - b.z;
      yaw = ready ? dampAngle(yaw, baseYaw, C.yawLambda, dt) : baseYaw;
      const fx = Math.sin(yaw),
        fz = -Math.cos(yaw); // 屏幕"上"方向
      const rx = Math.cos(yaw),
        rz = Math.sin(yaw); // 屏幕"右"方向
      const along = Math.abs(hx * fx + hz * fz);
      const across = Math.abs(hx * rx + hz * rz);
      const tanV = Math.tan((camera.fov * DEG) / 2);
      const tanH = tanV * camera.aspect;
      const need = Math.max(along / tanV, across / tanH) * C.topMargin + 14;
      topHeight = clamp(need, C.topMinHeight, C.topMaxHeight);
      focus.set(
        b.x + hx * 0.5,
        ctx.course.heightAt(b.x + hx * 0.5, b.z + hz * 0.5),
        b.z + hz * 0.5,
      );
      tPos.set(focus.x, focus.y + topHeight, focus.z);
      tLook.copy(focus);
      tUp.set(fx, 0, fz);
      return;
    }
    topHeight = 0;

    yaw = ready ? dampAngle(yaw, yawTarget, C.yawLambda, dt) : yawTarget;
    const sx = Math.sin(yaw),
      sz = -Math.cos(yaw);
    tPos.set(focus.x - sx * dist, focus.y + height, focus.z - sz * dist);
    tLook.set(focus.x + sx * lookAhead, focus.y + 0.7, focus.z + sz * lookAhead);

    // 不要钻进地里
    const floor = ctx.course.heightAt(tPos.x, tPos.z) + 1.2;
    if (tPos.y < floor) tPos.y = floor;
  }

  function update(dt: number, ctx: CameraContext): void {
    computeTargets(dt, ctx);
    if (!ready) {
      pos.copy(tPos);
      look.copy(tLook);
      up.copy(tUp);
      ready = true;
    } else {
      pos.lerp(tPos, 1 - Math.exp(-C.positionLambda * dt));
      look.lerp(tLook, 1 - Math.exp(-C.lookLambda * dt));
      up.lerp(tUp, 1 - Math.exp(-6 * dt)).normalize();
    }
    camera.position.copy(pos);
    camera.up.copy(up);
    camera.lookAt(look);

    // 视场角：蓄力时略微拉宽，变化超过阈值才写回
    const nextFov = damp(fov, pullFov(baseFov, ctx.power), F.fovLambda, dt);
    if (Math.abs(nextFov - fov) > F.fovEpsilon) {
      fov = nextFov;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    applyShake(dt);
  }

  /**
   * 震动：trauma² 乘两个正弦叠加的伪噪声，沿相机自身的右 / 上方向偏移，
   * 并加一点滚转。只改 camera.position / camera.rotation，不污染平滑状态。
   */
  function applyShake(dt: number): void {
    if (trauma <= 0) return;
    // 先衰减再判断是否施加：关闭震动期间创伤值照常归零，重新打开时不会用到残留值
    trauma = Math.max(0, trauma - F.traumaDecay * dt);
    shakeTime += dt;
    if (!shakeEnabled || trauma <= 0) return;
    const t2 = trauma * trauma;
    const scale = reducedMotion ? F.reducedMotionFactor : 1;
    const n1 = Math.sin(shakeTime * 37.1) * Math.sin(shakeTime * 21.7);
    const n2 = Math.sin(shakeTime * 29.3 + 1.3) * Math.sin(shakeTime * 17.9 + 0.7);
    const amp = F.shakeMaxOffset * t2 * scale;
    if (amp <= 0) return;
    // 相机自身的右 / 上方向
    fwd.set(look.x - pos.x, look.y - pos.y, look.z - pos.z);
    if (fwd.lengthSq() < 1e-8) return;
    fwd.normalize();
    right.crossVectors(fwd, up);
    if (right.lengthSq() < 1e-8) return;
    right.normalize();
    camera.position.addScaledVector(right, n1 * amp);
    camera.position.addScaledVector(up, n2 * amp);
    camera.rotation.z += n1 * F.shakeMaxRoll * t2 * scale;
  }

  return {
    init: init,
    update: update,
    rotate: rotate,
    rotateByAngle: rotateByAngle,
    alignTo: alignTo,
    setMode: setMode,
    toggleMode: toggleMode,
    setShakeEnabled: setShakeEnabled,
    setBaseFov: setBaseFov,
    addTrauma: addTrauma,
    snap: snap,
    resetMotion: resetMotion,
    get mode(): "follow" | "top" {
      return mode;
    },
    get shakeEnabled(): boolean {
      return shakeEnabled;
    },
    /** 当前视场角（度） */
    get fov(): number {
      return fov;
    },
    /** 当前震动创伤值 */
    get trauma(): number {
      return trauma;
    },
    get baseYaw(): number {
      return baseYaw;
    },
    get topHeight(): number {
      return topHeight;
    },
    get heightAboveFocus(): number {
      return Math.max(1, pos.y - look.y);
    },
    /** 注视点（世界坐标）：特效以它为中心 */
    get lookX(): number {
      return look.x;
    },
    get lookY(): number {
      return look.y;
    },
    get lookZ(): number {
      return look.z;
    },
  };
})();
