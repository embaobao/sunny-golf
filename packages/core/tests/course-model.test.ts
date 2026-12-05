import { expect, test } from "bun:test";
import { createModel, createPhysics } from "@sunny-golf/core";
import type { HoleDef, ThemeId } from "../src/index";
import { FLAT_HOLE, MEADOW_HOLE } from "./fixtures";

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

/* ---------- 主题系统（P1-A） ---------- */

test("meadow 的森林带与 1.0 逐位一致（菜单基线与 parity 依赖）", () => {
  const m = createModel(MEADOW_HOLE, 0);
  expect(m.trees.length).toBe(58);
  // 场内障碍树
  expect(m.trees[0]).toEqual({
    x: 15.5,
    z: -18,
    s: 1.15,
    type: "pine",
    trunkR: 0.299,
    trunkH: 1.9549999999999998,
    canopyY: 4.944999999999999,
    canopyR: 2.0124999999999997,
    tint: 0.5406083094421774,
  });
  // 场外森林带的第一棵与第三棵：位置、尺寸与类型都要一模一样
  expect(m.trees[4]).toEqual({
    x: -13.941159547306597,
    z: 27.962873781565577,
    s: 1.1043577086296863,
    type: "round",
    trunkR: 0.3313073125889059,
    trunkH: 2.5400227298482783,
    canopyY: 4.527866605381713,
    canopyR: 2.42958695898531,
    tint: 0.47591003542765975,
  });
  expect(m.trees[6].type).toBe("round");
  // meadow 只有松树与圆冠树
  const kinds = new Set(m.trees.map((t) => t.type));
  expect([...kinds].sort()).toEqual(["pine", "round"]);
});

test("四种主题的森林带确定且互不相同", () => {
  const themes: readonly ThemeId[] = ["meadow", "desert", "sakura", "snow"];
  const lists = themes.map((th) => createModel({ ...MEADOW_HOLE, theme: th }, 0).trees);
  for (let i = 0; i < themes.length; i++) {
    // 同一主题两次生成完全一致
    const again = createModel({ ...MEADOW_HOLE, theme: themes[i] }, 0).trees;
    expect(again).toEqual(lists[i]);
    // 四个主题两两不同
    for (let j = i + 1; j < themes.length; j++) expect(lists[i]).not.toEqual(lists[j]);
  }
  const kinds = lists.map((ts) => new Set(ts.map((t) => t.type)));
  expect(kinds[0].has("cactus")).toBe(false);
  expect(kinds[0].has("rock")).toBe(false);
  expect(kinds[1].has("cactus")).toBe(true);
  expect(kinds[1].has("rock")).toBe(true);
  // sakura 的森林带全是圆冠树（雪松与枫树由客户端渲染）
  const sakuraForest = lists[2].slice(MEADOW_HOLE.trees.length);
  expect(sakuraForest.every((t) => t.type === "round")).toBe(true);
});

test("仙人掌与岩石没有树冠，只走树干圆柱碰撞", () => {
  const def: HoleDef = {
    ...FLAT_HOLE,
    name: "障碍树洞",
    trees: [
      { x: 0, z: -12, s: 1, type: "cactus" },
      { x: 6, z: -12, s: 1, type: "rock" },
    ],
  };
  const course = createModel(def, 0);
  const cactus = course.trees[0];
  expect(cactus.trunkR).toBeCloseTo(0.42, 10);
  expect(cactus.trunkH).toBeCloseTo(3.6, 10);
  expect(cactus.canopyY).toBe(0);
  expect(cactus.canopyR).toBe(0);
  const rock = course.trees[1];
  expect(rock.trunkR).toBeCloseTo(1.25, 10);
  expect(rock.trunkH).toBeCloseTo(1.3, 10);
  expect(rock.canopyY).toBe(0);
  expect(rock.canopyR).toBe(0);
});

test("球撞仙人掌与岩石会被弹开，不会穿模", () => {
  for (const type of ["cactus", "rock"] as const) {
    const def: HoleDef = {
      ...FLAT_HOLE,
      name: "障碍树洞",
      trees: [{ x: 0, z: -12, s: 1, type }],
    };
    const course = createModel(def, 0);
    const physics = createPhysics();
    physics.setCourse(course);
    physics.place(0, -9);
    const ball = physics.ball;
    ball.vz = -8;
    ball.mode = "roll";
    ball.landed = true;
    let bumped = false;
    for (let i = 0; i < 240; i++) {
      physics.step(1 / 120);
      for (let e = 0; e < physics.eventCount; e++) {
        if (physics.events[e].type === "tree") bumped = true;
      }
      physics.clearEvents();
    }
    const tree = course.trees[0];
    const d = Math.hypot(ball.x - tree.x, ball.z - tree.z);
    expect(bumped).toBe(true);
    expect(d).toBeGreaterThanOrEqual(tree.trunkR - 1e-9);
  }
});
