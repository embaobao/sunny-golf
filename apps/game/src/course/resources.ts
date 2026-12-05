import type * as THREE from "three";

/* =========================================================
 * 建场时创建、结束时要显式释放的资源
 *    地形、水面、植被与点缀物各自建各自的网格，
 *    但都往同一份清单里登记，球场销毁时一次性释放。
 * ========================================================= */

export interface Owned {
  geo: THREE.BufferGeometry[];
  mat: THREE.Material[];
  inst: THREE.InstancedMesh[];
}

/** 新建一份资源清单 */
export function createOwned(): Owned {
  return { geo: [], mat: [], inst: [] };
}

/** 释放清单里的资源 */
export function disposeOwned(own: Owned): void {
  for (let i = 0; i < own.geo.length; i++) own.geo[i].dispose();
  for (let i = 0; i < own.mat.length; i++) own.mat[i].dispose();
  for (let i = 0; i < own.inst.length; i++) own.inst[i].dispose();
  own.geo.length = 0;
  own.mat.length = 0;
  own.inst.length = 0;
}
