import { type CourseModel, clamp, DEG, dampAngle, wrapAngle, yawTo } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "./config";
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
}

export const CameraController = (() => {
  const C = Config.CAMERA;
  const S = GameState.S;
  let camera!: THREE.PerspectiveCamera;
  let mode: "follow" | "top" = "follow"; // 'follow' | 'top'
  let baseYaw = 0; // 视角朝向（地面投影），也是瞄准的基准方向
  let pitch = C.followPitchDefault; // 跟随视角的俯仰
  let yaw = 0; // 平滑后的实际朝向
  let orbit = 0; // 菜单 / 进洞时的环绕角
  let ready = false; // false 时下一帧直接就位（不插值）
  let topHeight = 0;
  let shakeEnabled = true; // 镜头震动开关（震动的计算由后续里程碑补上）
  let pos!: THREE.Vector3;
  let look!: THREE.Vector3;
  let tPos!: THREE.Vector3;
  let tLook!: THREE.Vector3;
  let up!: THREE.Vector3;
  let tUp!: THREE.Vector3;
  let focus!: THREE.Vector3; // 延迟到 init() 中创建

  function init(cam: THREE.PerspectiveCamera): void {
    camera = cam;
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

  /** 把随时间累积的量复位（渲染基线用） */
  function resetMotion(): void {
    orbit = 0;
    ready = false;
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

    if (st === S.MENU) {
      /* 开始界面：绕发球台缓慢环绕，展示球场 */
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
      /* 瞄准 / 蓄力 / 切洞：相机位于球后方，朝向即瞄准方向 */
      dist = C.followDistance * Math.cos(pitch);
      height = C.followDistance * Math.sin(pitch) + 0.6;
      lookAhead = C.lookAhead;
    }

    if (mode === "top" && st !== S.MENU) {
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
    snap: snap,
    resetMotion: resetMotion,
    get mode(): "follow" | "top" {
      return mode;
    },
    get shakeEnabled(): boolean {
      return shakeEnabled;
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
  };
})();
