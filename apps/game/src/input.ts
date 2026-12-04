import { clamp } from "@sunny-golf/core";
import { Config } from "./config";

/* =========================================================
 * 10. InputController —— 触控 / 鼠标 / 键盘
 *     · 屏幕下半区按下 → "击球手势"（向后拉蓄力，松手击球）
 *     · 屏幕上半区按下 → "转视角手势"
 *     · 多点触控：已有手势时再按下第二根手指 → 取消当前蓄力并忽略这些手指，
 *       避免两根手指交替触发导致输入状态错乱
 *     · 鼠标与触摸走同一套逻辑（右键 / Shift+拖动 强制转视角）
 * ========================================================= */

/** 进行中的手势 */
interface Gesture {
  type: "aim" | "look";
  /** 触摸用 identifier，鼠标用 "mouse" */
  id: number | string;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
}

/** Game 提供给输入层的回调 */
export interface InputHandlers {
  canAim(): boolean;
  canLook(): boolean;
  onAimStart(x: number, y: number): void;
  onAimMove(x: number, y: number): void;
  onAimEnd(): void;
  onAimCancel(reason: string): void;
  onLook(dx: number, dy: number): void;
  onKey(action: string, arg?: string): void;
}

export const InputController = (() => {
  let canvas!: HTMLCanvasElement;
  let handlers!: InputHandlers;
  let gesture: Gesture | null = null;
  const ignoredTouches = new Set<number | string>(); // 已取消手势的手指，抬起前不再响应
  const keys = { left: false, right: false };

  function init(canvasEl: HTMLCanvasElement, h: InputHandlers): void {
    canvas = canvasEl;
    handlers = h;
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd, { passive: false });
    canvas.addEventListener("touchcancel", onTouchEnd, { passive: false });
    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("blur", cancelAll);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // 禁止浏览器默认手势：双指缩放、长按菜单、双击缩放
    const prevent = (e: Event): void => {
      e.preventDefault();
    };
    document.addEventListener("gesturestart", prevent, { passive: false });
    document.addEventListener("gesturechange", prevent, { passive: false });
    document.addEventListener("contextmenu", prevent);
    document.addEventListener("dblclick", prevent);
  }

  function inShotZone(y: number): boolean {
    return y >= canvas.clientHeight * (1 - Config.INPUT.shotZoneRatio);
  }

  /** 满力度所需的拖动长度（像素），随屏幕高度自适应 */
  function maxPullPx(): number {
    return clamp(
      canvas.clientHeight * Config.INPUT.maxPullRatio,
      Config.INPUT.maxPullMinPx,
      Config.INPUT.maxPullMaxPx,
    );
  }

  function beginGesture(
    id: number | string,
    clientX: number,
    clientY: number,
    forceLook: boolean,
  ): void {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left,
      y = clientY - rect.top;
    const wantAim = !forceLook && inShotZone(y);
    if (wantAim && handlers.canAim()) {
      gesture = { type: "aim", id: id, startX: x, startY: y, lastX: x, lastY: y };
      handlers.onAimStart(x, y);
    } else if (!wantAim && handlers.canLook()) {
      gesture = { type: "look", id: id, startX: x, startY: y, lastX: x, lastY: y };
    } else {
      ignoredTouches.add(id); // 当前状态不接受这个手势
    }
  }

  function moveGesture(clientX: number, clientY: number): void {
    const g = gesture;
    if (!g) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left,
      y = clientY - rect.top;
    if (g.type === "aim") {
      handlers.onAimMove(x, y);
    } else {
      handlers.onLook(x - g.lastX, y - g.lastY);
    }
    g.lastX = x;
    g.lastY = y;
  }

  function endGesture(cancelled: boolean): void {
    const g = gesture;
    gesture = null;
    if (!g) return;
    if (g.type === "aim") {
      if (cancelled) handlers.onAimCancel("cancelled");
      else handlers.onAimEnd();
    }
  }

  /* ---------- 触摸 ---------- */
  function onTouchStart(e: TouchEvent): void {
    e.preventDefault(); // 阻止滚动 / 缩放等浏览器行为
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (gesture) {
        // 第二根手指按下：安全取消当前手势
        if (gesture.type === "aim") handlers.onAimCancel("second-touch");
        ignoredTouches.add(gesture.id);
        ignoredTouches.add(t.identifier);
        gesture = null;
        continue;
      }
      if (ignoredTouches.has(t.identifier)) continue;
      beginGesture(t.identifier, t.clientX, t.clientY, false);
    }
  }

  function onTouchMove(e: TouchEvent): void {
    e.preventDefault();
    if (!gesture || gesture.id === "mouse") return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === gesture.id) moveGesture(t.clientX, t.clientY);
    }
  }

  function onTouchEnd(e: TouchEvent): void {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const id = e.changedTouches[i].identifier;
      ignoredTouches.delete(id);
      if (gesture && gesture.id === id) endGesture(e.type === "touchcancel");
    }
  }

  /* ---------- 鼠标 ---------- */
  function onMouseDown(e: MouseEvent): void {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    if (gesture && gesture.id === "mouse") endGesture(true); // 上一次松开事件丢失时的兜底
    if (gesture) return;
    beginGesture("mouse", e.clientX, e.clientY, e.button === 2 || e.shiftKey);
  }

  function onMouseMove(e: MouseEvent): void {
    if (gesture && gesture.id === "mouse") moveGesture(e.clientX, e.clientY);
  }

  function onMouseUp(_e: MouseEvent): void {
    if (gesture && gesture.id === "mouse") endGesture(false);
  }

  /* ---------- 键盘（桌面测试辅助） ---------- */
  function onKeyDown(e: KeyboardEvent): void {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case "ArrowLeft":
      case "a":
      case "A":
        keys.left = true;
        break;
      case "ArrowRight":
      case "d":
      case "D":
        keys.right = true;
        break;
      case "1":
        handlers.onKey("club", "driver");
        break;
      case "2":
        handlers.onKey("club", "iron");
        break;
      case "3":
        handlers.onKey("club", "putter");
        break;
      case "v":
      case "V":
        handlers.onKey("view");
        break;
      case "m":
      case "M":
        handlers.onKey("sound");
        break;
      case "Escape":
      case "p":
      case "P":
        handlers.onKey("pause");
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
  }

  /** 取消所有进行中的手势（失焦 / 页面隐藏 / 窗口尺寸变化时调用） */
  function cancelAll(): void {
    keys.left = keys.right = false;
    if (!gesture) return;
    if (gesture.id !== "mouse") ignoredTouches.add(gesture.id);
    endGesture(true);
  }

  return {
    init: init,
    cancelAll: cancelAll,
    maxPullPx: maxPullPx,
    /** 键盘转向：-1 左 / 0 / +1 右 */
    getTurnAxis(): number {
      return (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    },
    get isBusy(): boolean {
      return gesture !== null;
    },
  };
})();
