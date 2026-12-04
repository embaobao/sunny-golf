import { expect, test } from "bun:test";
import { createModel } from "@sunny-golf/core";
import { FLAT_HOLE } from "./fixtures";

test("发球台在球道上，洞在果岭内，界外判定正确", () => {
  const m = createModel(FLAT_HOLE, 0);
  expect(m.surfaceAt(m.tee.x, m.tee.z)).toBe("fairway");
  expect(m.surfaceAt(m.hole.x, m.hole.z)).toBe("green");
  expect(m.surfaceAt(40, 0)).toBe("ob");
  expect(m.heightAt(m.tee.x, m.tee.z)).toBeCloseTo(m.tee.y, 6);
});

test("同一洞两次生成的树完全一致（确定性）", () => {
  const a = createModel(FLAT_HOLE, 0);
  const b = createModel(FLAT_HOLE, 0);
  expect(a.trees.length).toBe(b.trees.length);
  expect(a.trees).toEqual(b.trees);
});
