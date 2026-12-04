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
