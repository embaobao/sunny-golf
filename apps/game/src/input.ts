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
  // 进行中的手势：复用同一个对象，用 gestureActive 区分"有没有"
  const gesture: Gesture = { type: "aim", id: 0, startX: 0, startY: 0, lastX: 0, lastY: 0 };
  let gestureActive = false;
  let originX = 0; // 画布左上角在视口中的位置与画布高度：初始化 / 尺寸变化时刷新
  let originY = 0;
  let canvasHeight = 1;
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
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    measure();

    // 禁止浏览器默认手势：双指缩放、长按菜单、双击缩放
    const prevent = (e: Event): void => {
      e.preventDefault();
    };
    document.addEventListener("gesturestart", prevent, { passive: false });
    document.addEventListener("gesturechange", prevent, { passive: false });
    document.addEventListener("contextmenu", prevent);
    document.addEventListener("dblclick", prevent);
  }

  /** 读取画布的位置与高度并缓存：拖动时不再每次查询布局 */
  function measure(): void {
    const rect = canvas.getBoundingClientRect();
    originX = rect.left;
    originY = rect.top;
    canvasHeight = Math.max(1, canvas.clientHeight || rect.height);
  }

  function inShotZone(y: number): boolean {
    return y >= canvasHeight * (1 - Config.INPUT.shotZoneRatio);
  }

  /** 满力度所需的拖动长度（像素），随屏幕高度自适应 */
  function maxPullPx(): number {
    return clamp(
      canvasHeight * Config.INPUT.maxPullRatio,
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
    measure(); // 每次手势开始时取一次基准，拖动过程中沿用
    const x = clientX - originX,
      y = clientY - originY;
    const wantAim = !forceLook && inShotZone(y);
    if (wantAim && handlers.canAim()) {
      gesture.type = "aim";
      gesture.id = id;
      gesture.startX = gesture.lastX = x;
      gesture.startY = gesture.lastY = y;
      gestureActive = true;
      handlers.onAimStart(x, y);
    } else if (!wantAim && handlers.canLook()) {
      gesture.type = "look";
      gesture.id = id;
      gesture.startX = gesture.lastX = x;
      gesture.startY = gesture.lastY = y;
      gestureActive = true;
    } else {
      ignoredTouches.add(id); // 当前状态不接受这个手势
    }
  }

  function moveGesture(clientX: number, clientY: number): void {
    if (!gestureActive) return;
    const g = gesture;
    const x = clientX - originX,
      y = clientY - originY;
    if (g.type === "aim") {
      handlers.onAimMove(x, y);
    } else {
      handlers.onLook(x - g.lastX, y - g.lastY);
    }
    g.lastX = x;
    g.lastY = y;
  }

  function endGesture(cancelled: boolean): void {
    if (!gestureActive) return;
    const g = gesture;
    gestureActive = false;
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
      if (gestureActive) {
        // 第二根手指按下：安全取消当前手势
        if (gesture.type === "aim") handlers.onAimCancel("second-touch");
        ignoredTouches.add(gesture.id);
        ignoredTouches.add(t.identifier);
        gestureActive = false;
        continue;
      }
      if (ignoredTouches.has(t.identifier)) continue;
      beginGesture(t.identifier, t.clientX, t.clientY, false);
    }
  }

  function onTouchMove(e: TouchEvent): void {
    e.preventDefault();
    if (!gestureActive || gesture.id === "mouse") return;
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
      if (gestureActive && gesture.id === id) endGesture(e.type === "touchcancel");
    }
  }

  /* ---------- 鼠标 ---------- */
  function onMouseDown(e: MouseEvent): void {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    if (gestureActive && gesture.id === "mouse") endGesture(true); // 上一次松开事件丢失时的兜底
    if (gestureActive) return;
    beginGesture("mouse", e.clientX, e.clientY, e.button === 2 || e.shiftKey);
  }

  function onMouseMove(e: MouseEvent): void {
    if (gestureActive && gesture.id === "mouse") moveGesture(e.clientX, e.clientY);
  }

  function onMouseUp(_e: MouseEvent): void {
    if (gestureActive && gesture.id === "mouse") endGesture(false);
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
    if (!gestureActive) return;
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
      return gestureActive;
    },
  };
})();
