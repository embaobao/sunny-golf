import { type HapticKind, hapticDuration, vibrateSupported } from "./feel-core";

/* =========================================================
 * 14. Haptics —— 振动反馈
 *     浏览器要求用户手势后才允许振动，因此振动只在击球、落地这类
 *     已经发生过手势的时刻播放。navigator.vibrate 不存在时（iOS Safari）
 *     自动降级为画面与音效，不报错。
 *     play() 在热路径上：不创建数组、闭包或对象字面量。
 * ========================================================= */

/** 振动实现：与 navigator.vibrate 同签名 */
export type VibrateFn = (pattern: number | readonly number[]) => boolean;

export type { HapticKind };

/** 进洞的节奏：静态数组，不在热路径上新建 */
const HOLED_PATTERN: readonly number[] = [28, 60, 28, 60, 70];

/** 同一类别的最小间隔（毫秒）：连续弹跳时不叠加 */
const MIN_INTERVAL_MS = 30;

/** 类别序号：用来查上一次振动的时间 */
const KIND_INDEX: Record<HapticKind, number> = {
  tick: 0,
  hit: 1,
  putt: 2,
  land: 3,
  tree: 4,
  water: 5,
  ob: 6,
  holed: 7,
};

export const Haptics = (() => {
  let injected: VibrateFn | null = null; // 测试注入；为 null 时用 navigator.vibrate
  let enabled = true;
  let supportCache: boolean | undefined; // 惰性求值：第一次用到时才探测
  let navRef: { vibrate?: unknown } | undefined;
  let navResolved = false;
  const lastAt = new Float64Array(8).fill(-Infinity); // 每个类别上一次振动的时间

  /** 惰性取 navigator：模块加载时不做探测 */
  function getNav(): { vibrate?: unknown } | undefined {
    if (!navResolved) {
      navResolved = true;
      navRef =
        typeof navigator !== "undefined"
          ? (navigator as unknown as { vibrate?: unknown })
          : undefined;
    }
    return navRef;
  }

  /** 能力探测；有注入的实现就认为支持 */
  function detect(): boolean {
    if (supportCache !== undefined) return supportCache;
    if (injected) {
      supportCache = true;
      return true;
    }
    supportCache = vibrateSupported(getNav());
    return supportCache;
  }

  /** 注入振动实现（测试用）；传 null 恢复成 navigator.vibrate */
  function setVibrate(fn: VibrateFn | null): void {
    injected = fn;
    supportCache = undefined;
  }

  /** 开关：关掉后 play() 直接返回 */
  function setEnabled(on: boolean): void {
    enabled = !!on;
  }

  /** 调用振动实现；任何异常都不影响游戏 */
  function vibrateWith(pattern: number | readonly number[]): void {
    try {
      if (injected) {
        injected(pattern);
        return;
      }
      const nav = getNav();
      // 能力探测已经在 detect() 里确认过 nav.vibrate 可调用，这里直接用
      const fn = nav?.vibrate as VibrateFn | undefined;
      if (fn) fn.call(nav, pattern);
    } catch {
      /* 振动失败（权限、设备限制）忽略 */
    }
  }

  /**
   * 播放一次振动。
   *   · strength 是 0..1 的力度，决定时长；
   *   · 同一类别 30 毫秒内只振动一次；
   *   · 设备不支持或已关闭时什么都不做。
   */
  function play(kind: HapticKind, strength = 0.5): void {
    if (!enabled) return;
    if (!detect()) return;
    const index = KIND_INDEX[kind];
    const now = performance.now();
    if (now - lastAt[index] < MIN_INTERVAL_MS) return;
    if (kind === "holed") {
      lastAt[index] = now;
      vibrateWith(HOLED_PATTERN);
      return;
    }
    const duration = hapticDuration(kind, strength);
    if (duration <= 0) return;
    lastAt[index] = now;
    vibrateWith(duration);
  }

  return {
    setVibrate: setVibrate,
    setEnabled: setEnabled,
    play: play,
    /** 设备是否支持振动（惰性求值） */
    get supported(): boolean {
      return detect();
    },
    get enabled(): boolean {
      return enabled;
    },
  };
})();
