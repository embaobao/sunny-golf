import type { HoleDef } from "../src/index";

/** 测试用的最小球洞：直球道，30 米外的圆形果岭，洞在果岭中央。 */
export const FLAT_HOLE: HoleDef = {
  name: "测试洞",
  par: 3,
  seed: 7,
  tee: { x: 0, z: 0 },
  green: { x: 0, z: -30, r: 9, slopeX: 0, slopeZ: 0 },
  hole: { x: 0, z: -30 },
  path: [
    { x: 0, z: 3 },
    { x: 0, z: -30 },
  ],
  fairwayWidth: 13,
  roughWidth: 21,
  bunkers: [],
  waters: [],
  trees: [],
};

/**
 * 风力测试用的长直球洞：150 米直球道，够长以便比较有无风的落点与停球点。
 * 改动飞行积分之前，这个洞上满力度木杆的停球点是
 * x = 0.25565266880555776、z = -52.94201167215837（见 physics.test.ts）。
 */
export const WIND_HOLE: HoleDef = {
  name: "风测试洞",
  par: 4,
  seed: 11,
  tee: { x: 0, z: 0 },
  green: { x: 0, z: -140, r: 12, slopeX: 0, slopeZ: 0 },
  hole: { x: 0, z: -140 },
  path: [
    { x: 0, z: 3 },
    { x: 0, z: -140 },
  ],
  fairwayWidth: 18,
  roughWidth: 30,
  bunkers: [],
  waters: [],
  trees: [],
};

/**
 * meadow 基线洞：晨露湾第 1 洞的副本。
 * 主题系统上线后，这座洞的森林带必须逐位不变——菜单画面与 parity 都依赖它，
 * 所以这里把整座洞的数据抄一份进来，让 core 的单测不依赖 packages/levels。
 */
export const MEADOW_HOLE: HoleDef = {
  name: "晨露湾",
  par: 3,
  seed: 101,
  tee: { x: 0, z: 0 },
  green: { x: 0, z: -50, r: 9.5, slopeX: 0.014, slopeZ: 0.018 },
  hole: { x: 1.6, z: -53 },
  path: [
    { x: 0, z: 3 },
    { x: 0, z: -50 },
  ],
  fairwayWidth: 13,
  roughWidth: 21,
  bunkers: [
    { x: 10.5, z: -41, r: 4.4 },
    { x: -9.5, z: -55.5, r: 4 },
  ],
  waters: [{ x: -12.5, z: -27, r: 8.5 }],
  trees: [
    { x: 15.5, z: -18, s: 1.15, type: "pine" },
    { x: -17, z: -10, s: 1, type: "round" },
    { x: 16, z: -58, s: 1.2, type: "round" },
    { x: -15.5, z: -44, s: 1.05, type: "pine" },
  ],
  wind: { dirDeg: 0, speed: 0 },
};
