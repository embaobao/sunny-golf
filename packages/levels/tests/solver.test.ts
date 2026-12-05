import { expect, test } from "bun:test";
import { createModel, type HoleDef } from "@sunny-golf/core";
import { HOLES } from "../src/index";
import { difficultyOf, shotTargets, solveHole } from "../src/solver";

/**
 * 一条合成出来的狗腿洞：第一段向北，第二段向东拐弯。
 * 直瞄洞杯只能把球留在第一段上，要靠近洞就得先打到拐角。
 */
const DOGLEG: HoleDef = {
  name: "测试狗腿",
  par: 4,
  seed: 4242,
  tee: { x: 0, z: 0 },
  green: { x: 48, z: -90, r: 9.5, slopeX: 0.012, slopeZ: 0.01 },
  hole: { x: 50, z: -92 },
  path: [
    { x: 0, z: 3 },
    { x: 0, z: -58 },
    { x: 48, z: -90 },
  ],
  fairwayWidth: 12,
  roughWidth: 19,
  bunkers: [{ x: 5, z: -55, r: 4.5 }],
  waters: [{ x: 15, z: -30, r: 9 }],
  trees: [
    { x: 14, z: -48, s: 1.1, type: "pine" },
    { x: 40, z: -102, s: 1.2, type: "round" },
  ],
};

const points = (course: ReturnType<typeof createModel>, x: number, z: number) =>
  shotTargets(course, x, z).map((t) => [t.x, t.z]);

test("目标点里有球道拐角", () => {
  const course = createModel(DOGLEG, 0);
  // 球还在第一段上：下一个拐角是第一段的终点
  expect(points(course, 0, 0)).toContainEqual([0, -58]);
  // 球已经过了拐角：拐角不再作为目标，只剩球道末段与洞杯
  const after = points(course, 10, -70);
  expect(after).toContainEqual([48, -90]);
  expect(after).not.toContainEqual([0, -58]);
});

test("狗腿洞能靠拐点打通", () => {
  const res = solveHole(DOGLEG, 0);
  expect(res.ok).toBe(true);
  expect(res.strokes).toBeLessThanOrEqual(DOGLEG.par + 3);
  // 洞在一百米开外，不可能一杆进洞
  expect(res.strokes).toBeGreaterThan(1);
});

test("求解结果给出建议标准杆与难度", () => {
  const res = solveHole(DOGLEG, 0);
  expect(res.suggestedPar).toBeGreaterThanOrEqual(3);
  expect(res.suggestedPar).toBeLessThanOrEqual(6);
  expect(res.difficulty).toBeGreaterThanOrEqual(1);
  expect(res.difficulty).toBeLessThanOrEqual(5);
  // 窄球道 + 水池：难度要比宽球道高
  expect(difficultyOf(DOGLEG)).toBeGreaterThan(difficultyOf(HOLES[0]));
});

test("每一洞都能求解并给出难度", () => {
  for (const [index, def] of HOLES.entries()) {
    const res = solveHole(def, index);
    expect(res.ok).toBe(true);
    expect(res.suggestedPar).toBeGreaterThanOrEqual(3);
    expect(res.suggestedPar).toBeLessThanOrEqual(6);
    expect(res.difficulty).toBeGreaterThanOrEqual(1);
    expect(res.difficulty).toBeLessThanOrEqual(5);
  }
});
