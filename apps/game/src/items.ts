/* =========================================================
 * 道具与能量的运行时记账
 *     · 超级击球 / 磁力进洞 / 瞄准镜的待发状态；
 *     · 重打用的上一杆快照（球位、杆数、罚杆、落水）。
 *     规则本身（能量怎么来、兑换价、库存上限）在 @sunny-golf/core 里，
 *     这里只保存运行时状态：全是模块级标量与复用的对象，热路径零分配。
 * ========================================================= */

/** 上一杆的快照：重打时把球放回这里 */
export interface ShotSnapshot {
  x: number;
  y: number;
  z: number;
  /** 击球前的杆数 */
  strokes: number;
  /** 击球前的罚杆次数 */
  penalties: number;
  /** 击球前的落水次数 */
  waters: number;
}

export const Items = (() => {
  /** 超级击球待发：下一杆出球速度 ×1.25 且不受风 */
  let superArmed = false;
  /** 磁力进洞待发：下一杆带上磁力 */
  let magnetArmed = false;
  /** 瞄准镜是否激活 */
  let scopeActive = false;
  /** 上一杆的快照（重打用） */
  const snap: ShotSnapshot = {
    x: 0,
    y: 0,
    z: 0,
    strokes: 0,
    penalties: 0,
    waters: 0,
  };
  let snapValid = false;

  /** 超级击球：点了就待发，再点取消 */
  function toggleSuper(): boolean {
    superArmed = !superArmed;
    return superArmed;
  }

  function cancelSuper(): void {
    superArmed = false;
  }

  function superReady(): boolean {
    return superArmed;
  }

  /** 击球瞬间取走超级击球：返回这一杆是不是超级击球 */
  function takeSuper(): boolean {
    const on = superArmed;
    superArmed = false;
    return on;
  }

  /** 磁力进洞：待发，下一杆生效 */
  function armMagnet(): void {
    magnetArmed = true;
  }

  function magnetReady(): boolean {
    return magnetArmed;
  }

  /** 击球瞬间取走磁力进洞：返回这一杆是不是带磁力 */
  function takeMagnet(): boolean {
    const on = magnetArmed;
    magnetArmed = false;
    return on;
  }

  /** 瞄准镜：开着就一直开着，切球杆与转视角时重算建议力度 */
  function setScope(on: boolean): void {
    scopeActive = on;
  }

  function scopeOn(): boolean {
    return scopeActive;
  }

  /** 记下上一杆：重打时把球放回这里，杆数与罚杆一并回退 */
  function recordShot(
    x: number,
    y: number,
    z: number,
    strokes: number,
    penalties: number,
    waters: number,
  ): void {
    snap.x = x;
    snap.y = y;
    snap.z = z;
    snap.strokes = strokes;
    snap.penalties = penalties;
    snap.waters = waters;
    snapValid = true;
  }

  /** 取走上一杆的快照：只能撤销一次 */
  function takeShot(): ShotSnapshot | null {
    if (!snapValid) return null;
    snapValid = false;
    return snap;
  }

  /** 重打是否可用：进洞后不可用 */
  function canMulligan(holed: boolean): boolean {
    return snapValid && !holed;
  }

  /** 清空待发状态与快照（切洞 / 重开时） */
  function clear(): void {
    superArmed = false;
    magnetArmed = false;
    scopeActive = false;
    snapValid = false;
  }

  return {
    toggleSuper: toggleSuper,
    cancelSuper: cancelSuper,
    superReady: superReady,
    takeSuper: takeSuper,
    armMagnet: armMagnet,
    magnetReady: magnetReady,
    takeMagnet: takeMagnet,
    setScope: setScope,
    scopeOn: scopeOn,
    recordShot: recordShot,
    takeShot: takeShot,
    canMulligan: canMulligan,
    clear: clear,
  };
})();
