import { expect, test } from "bun:test";
import { createModel } from "@sunny-golf/core";
import type { HoleDef } from "../src/index";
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

/** 严格水面测试：长草里有一个水池；水池之外的低洼地在 1.0 行为下会被当成水 */
const WATER_HOLE: HoleDef = {
  ...FLAT_HOLE,
  name: "水面测试洞",
  waters: [{ x: 14, z: -15, r: 5 }],
};

test("严格水面：水池之内算水，水池之外的低洼地不算水", () => {
  const loose = createModel({ ...WATER_HOLE, waterStrict: false }, 0);
  const strict = createModel({ ...WATER_HOLE, waterStrict: true }, 0);
  let inside = 0;
  let outside = 0;
  for (let z = -60; z <= 30; z += 0.5) {
    for (let x = -40; x <= 40; x += 0.5) {
      if (loose.surfaceAt(x, z) !== "water") continue;
      if (Math.hypot(x - 14, z + 15) <= 5) {
        inside++;
        expect(strict.surfaceAt(x, z)).toBe("water");
      } else {
        outside++;
        expect(strict.surfaceAt(x, z)).not.toBe("water");
      }
    }
  }
  // 两种区域都要真的采到点，否则这条测试什么也没证明
  expect(inside).toBeGreaterThan(0);
  expect(outside).toBeGreaterThan(0);
});
