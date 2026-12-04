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
