import { build, createShadowMaterial } from "./meshes.js";

/** 对外接口保持不变：Game 里仍然调用 CourseBuilder.build(def, index) */
export const CourseBuilder = { build, createShadowMaterial };
