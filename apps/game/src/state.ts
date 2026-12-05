/* =========================================================
 * 3. GameState —— 有限状态机
 *    所有流程切换都必须经过 go()，非法迁移会被拒绝并告警，
 *    避免"球还在飞 UI 已经切洞"之类的状态错乱。
 *
 *    主流程：
 *    menu → regionSelect → aiming → charging → ballFlying ⇄ ballRolling
 *          → holed → holeSummary → nextHole → aiming … → gameOver
 *          （落水 / 出界会进入 penalty，再回到 aiming）
 *    gameOver 是地区结算：可以回地区选择（regionSelect），也可以直接打下一个地区（aiming）。
 * ========================================================= */

/** 全部状态名 */
const S = {
  BOOT: "boot",
  MENU: "menu",
  REGION_SELECT: "regionSelect",
  AIMING: "aiming",
  CHARGING: "charging",
  BALL_FLYING: "ballFlying",
  BALL_ROLLING: "ballRolling",
  PENALTY: "penalty",
  HOLED: "holed",
  HOLE_SUMMARY: "holeSummary",
  NEXT_HOLE: "nextHole",
  GAME_OVER: "gameOver",
} as const;

/** 状态名的联合类型 */
export type GameStateName = (typeof S)[keyof typeof S];

/** 状态变化回调：(next, prev, payload) => void */
export type GameStateListener = (
  next: GameStateName,
  prev: GameStateName,
  payload: Record<string, unknown>,
) => void;

/** 没有附带数据时传给监听器的空对象（只读，模块级复用，避免每次迁移分配） */
const NO_PAYLOAD: Record<string, unknown> = Object.freeze({});
/** force() 传给监听器的数据 */
const FORCED_PAYLOAD: Record<string, unknown> = Object.freeze({ forced: true });

export const GameState = (() => {
  /** 允许的状态迁移表 */
  const TRANSITIONS: Record<GameStateName, GameStateName[]> = {
    boot: ["menu"],
    menu: ["regionSelect"],
    regionSelect: ["aiming", "menu"],
    // nextHole 是"切洞中"：暂停面板的"重新开始"（重打当前地区）也走这条路，
    // 所以各个对局中的状态都能合法地切到它。
    aiming: ["charging", "nextHole"],
    charging: ["aiming", "ballFlying", "ballRolling", "nextHole"],
    ballFlying: ["ballRolling", "holed", "penalty", "aiming", "holeSummary", "nextHole"],
    ballRolling: ["ballFlying", "holed", "penalty", "aiming", "holeSummary", "nextHole"],
    penalty: ["aiming", "holeSummary", "nextHole"],
    holed: ["holeSummary", "nextHole"],
    holeSummary: ["nextHole"],
    nextHole: ["aiming", "gameOver"],
    gameOver: ["aiming", "regionSelect"],
  };

  let current: GameStateName = S.BOOT;
  const listeners: GameStateListener[] = [];

  function can(next: GameStateName): boolean {
    return (TRANSITIONS[current] || []).indexOf(next) !== -1;
  }

  /** 迁移到下一状态；非法迁移返回 false */
  function go(next: GameStateName, payload?: Record<string, unknown>): boolean {
    if (next === current) return false;
    if (!can(next)) {
      console.warn("[GameState] 非法状态迁移：" + current + " → " + next);
      return false;
    }
    const prev = current;
    current = next;
    for (let i = 0; i < listeners.length; i++) {
      listeners[i](next, prev, payload || NO_PAYLOAD);
    }
    return true;
  }

  /** 强制切换（仅用于"重新开始"这类需要跳出当前流程的操作） */
  function force(next: GameStateName): void {
    const prev = current;
    current = next;
    for (let i = 0; i < listeners.length; i++) {
      listeners[i](next, prev, FORCED_PAYLOAD);
    }
  }

  return {
    S: S,
    TRANSITIONS: TRANSITIONS,
    get current(): GameStateName {
      return current;
    },
    is(state: GameStateName): boolean {
      return current === state;
    },
    /** 当前状态是否在 states 里。传模块级常量数组，避免每次调用分配 */
    isAny(states: readonly GameStateName[]): boolean {
      for (let i = 0; i < states.length; i++) if (current === states[i]) return true;
      return false;
    },
    can: can,
    go: go,
    force: force,
    /** 注册状态变化回调：(next, prev, payload) => void */
    onChange(fn: GameStateListener): void {
      listeners.push(fn);
    },
  };
})();
