import { build, createShadowMaterial, setTreeShadowsVisible, treeShadowShown } from "./meshes";

export type { GameCourse } from "./meshes";

/** 对外接口保持不变：Game 里仍然调用 CourseBuilder.build(def, index) */
export const CourseBuilder = {
  build,
  createShadowMaterial,
  setTreeShadowsVisible,
  treeShadowShown,
};
