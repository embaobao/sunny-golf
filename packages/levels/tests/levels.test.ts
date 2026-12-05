import { expect, test } from "bun:test";
import { LevelPackSchema } from "@sunny-golf/core/level-schema";
import { z } from "zod";
import { HOLES, LEVEL_PACKS } from "../src/index";

test("球场包数量与顺序", () => {
  expect(LEVEL_PACKS.map((p) => p.id)).toEqual(["morning-bay", "pine-bend", "mirror-lake"]);
});

test("九洞的标准杆依次为 3 / 4 / 5 · 4 / 4 / 3 · 5 / 3 / 5", () => {
  expect(HOLES.map((h) => h.par)).toEqual([3, 4, 5, 4, 4, 3, 5, 3, 5]);
});

test("九洞的标准杆合计 36 杆", () => {
  expect(HOLES.reduce((sum, h) => sum + h.par, 0)).toBe(36);
});

test("三个球场包都通过 schema 校验", () => {
  expect(() => z.array(LevelPackSchema).parse(LEVEL_PACKS)).not.toThrow();
});

test("每个球场包都有三洞，且洞名不重复", () => {
  for (const pack of LEVEL_PACKS) {
    expect(pack.holes.length).toBe(3);
  }
  expect(new Set(HOLES.map((h) => h.name)).size).toBe(HOLES.length);
});

test("第 2–9 洞开启严格水面，第 1 洞保持 1.0 行为", () => {
  expect(HOLES.map((h) => h.waterStrict ?? false)).toEqual([
    false,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
  ]);
});

test("第 1 洞关键数值与 1.0 版本一致", () => {
  const h = HOLES[0];
  expect(h.tee.x).toBe(0);
  expect(h.tee.z).toBe(0);
  expect(h.green.x).toBe(0);
  expect(h.green.z).toBe(-50);
  expect(h.green.r).toBe(9.5);
  expect(h.hole.x).toBe(1.6);
  expect(h.hole.z).toBe(-53);
  expect(h.fairwayWidth).toBe(13);
  expect(h.roughWidth).toBe(21);
});
