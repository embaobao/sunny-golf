import {
  clamp,
  createRng,
  DEG,
  damp,
  dampAngle,
  distToSegment,
  formatRelative,
  hash2,
  lerp,
  smoothstep,
  wrapAngle,
  yawTo,
} from "@sunny-golf/core";

/** 兼容层：客户端暂时仍按 Utils.xxx 调用，Task 2 改成具名导入后删除本文件。 */
export const Utils = {
  DEG,
  clamp,
  createRng,
  damp,
  dampAngle,
  distToSegment,
  formatRelative,
  hash2,
  lerp,
  smoothstep,
  wrapAngle,
  yawTo,
};
