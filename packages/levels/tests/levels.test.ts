import { expect, test } from "bun:test";
import { LevelPackSchema } from "@sunny-golf/core/level-schema";
import { z } from "zod";
import { HOLES, LEVEL_PACKS } from "../src/index";

test("球场包数量与顺序", () => {
  expect(LEVEL_PACKS.map((p) => p.id)).toEqual(["morning-bay", "pine-bend", "mirror-lake"]);
});

test("三洞的标准杆依次为 3 / 4 / 5", () => {
  expect(HOLES.map((h) => h.par)).toEqual([3, 4, 5]);
});

test("三个球场包都通过 schema 校验", () => {
  expect(() => z.array(LevelPackSchema).parse(LEVEL_PACKS)).not.toThrow();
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
