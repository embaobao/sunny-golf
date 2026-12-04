import { test, expect } from "bun:test";
import { createModel } from "../src/course/model.js";
import { HOLES } from "../src/levels/index.js";

test("第 1 洞：发球台在球道上，洞在果岭内，界外判定正确", () => {
  const m = createModel(HOLES[0], 0);
  expect(m.surfaceAt(m.tee.x, m.tee.z)).toBe("fairway");
  expect(m.surfaceAt(m.hole.x, m.hole.z)).toBe("green");
  expect(m.surfaceAt(999, 999)).toBe("ob");
  expect(m.heightAt(m.tee.x, m.tee.z)).toBeCloseTo(m.tee.y, 6);
});

test("同一洞两次生成的树完全一致（确定性）", () => {
  const a = createModel(HOLES[1], 1);
  const b = createModel(HOLES[1], 1);
  expect(a.trees.length).toBe(b.trees.length);
  expect(a.trees.map((t) => [t.x, t.z, t.s])).toEqual(b.trees.map((t) => [t.x, t.z, t.s]));
});
