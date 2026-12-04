/* =========================================================
 * 3. GameState —— 有限状态机
 *    所有流程切换都必须经过 go()，非法迁移会被拒绝并告警，
 *    避免"球还在飞 UI 已经切洞"之类的状态错乱。
 *
 *    主流程：
 *    menu → aiming → charging → ballFlying ⇄ ballRolling
 *          → holed → holeSummary → nextHole → aiming … → gameOver
 *          （落水 / 出界会进入 penalty，再回到 aiming）
 * ========================================================= */

export const GameState = (() => {
  const S = {
    BOOT: 'boot',
    MENU: 'menu',
    AIMING: 'aiming',
    CHARGING: 'charging',
    BALL_FLYING: 'ballFlying',
    BALL_ROLLING: 'ballRolling',
    PENALTY: 'penalty',
    HOLED: 'holed',
    HOLE_SUMMARY: 'holeSummary',
    NEXT_HOLE: 'nextHole',
    GAME_OVER: 'gameOver'
  };

  /** 允许的状态迁移表 */
  const TRANSITIONS = {
    boot:         ['menu'],
    menu:         ['aiming'],
    aiming:       ['charging'],
    charging:     ['aiming', 'ballFlying', 'ballRolling'],
    ballFlying:   ['ballRolling', 'holed', 'penalty', 'aiming', 'holeSummary'],
    ballRolling:  ['ballFlying', 'holed', 'penalty', 'aiming', 'holeSummary'],
    penalty:      ['aiming', 'holeSummary'],
    holed:        ['holeSummary'],
    holeSummary:  ['nextHole'],
    nextHole:     ['aiming', 'gameOver'],
    gameOver:     ['aiming']
  };

  let current = S.BOOT;
  const listeners = [];

  function can(next) {
    return (TRANSITIONS[current] || []).indexOf(next) !== -1;
  }

  /** 迁移到下一状态；非法迁移返回 false */
  function go(next, payload) {
    if (next === current) return false;
    if (!can(next)) {
      console.warn('[GameState] 非法状态迁移：' + current + ' → ' + next);
      return false;
    }
    const prev = current;
    current = next;
    for (let i = 0; i < listeners.length; i++) {
      listeners[i](next, prev, payload || {});
    }
    return true;
  }

  /** 强制切换（仅用于"重新开始"这类需要跳出当前流程的操作） */
  function force(next) {
    const prev = current;
    current = next;
    for (let i = 0; i < listeners.length; i++) {
      listeners[i](next, prev, { forced: true });
    }
  }

  return {
    S: S,
    TRANSITIONS: TRANSITIONS,
    get current() { return current; },
    is(state) { return current === state; },
    isAny() {
      for (let i = 0; i < arguments.length; i++) if (current === arguments[i]) return true;
      return false;
    },
    can: can,
    go: go,
    force: force,
    /** 注册状态变化回调：(next, prev, payload) => void */
    onChange(fn) { listeners.push(fn); }
  };
})();
