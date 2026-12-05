import { expect, test } from "bun:test";
import { type HoleDef, type LevelPack, LevelPackSchema } from "@sunny-golf/core/level-schema";
import { z } from "zod";
import { flattenPacks, HOLES, LEVEL_PACKS } from "../src/index";

test("球场包数量与顺序", () => {
  expect(LEVEL_PACKS.map((p) => p.id)).toEqual([
    "morning-bay",
    "pine-bend",
    "mirror-lake",
    "desert-canyon",
    "sakura-court",
    "snow-peak",
  ]);
});

test("十八洞的标准杆依次为 3 / 4 / 5 · 4 / 4 / 3 · 5 / 3 / 5 · 4 / 3 / 5 · 3 / 4 / 5 · 4 / 3 / 5", () => {
  expect(HOLES.map((h) => h.par)).toEqual([3, 4, 5, 4, 4, 3, 5, 3, 5, 4, 3, 5, 3, 4, 5, 4, 3, 5]);
});

test("十八洞的标准杆合计 72 杆", () => {
  expect(HOLES.reduce((sum, h) => sum + h.par, 0)).toBe(72);
});

test("全部球场包都通过 schema 校验", () => {
  expect(() => z.array(LevelPackSchema).parse(LEVEL_PACKS)).not.toThrow();
});

test("六个球场包各三洞，共十八洞，洞名不重复", () => {
  for (const pack of LEVEL_PACKS) {
    expect(pack.holes.length).toBe(3);
  }
  expect(HOLES.length).toBe(18);
  expect(new Set(HOLES.map((h) => h.name)).size).toBe(HOLES.length);
});

test("三个新地区的三洞标准杆是 3 / 4 / 5 各一洞", () => {
  for (const pack of LEVEL_PACKS.slice(3)) {
    expect([...pack.holes.map((h) => h.par)].sort((a, b) => a - b)).toEqual([3, 4, 5]);
  }
});

test("十八个洞的种子互不相同", () => {
  expect(new Set(HOLES.map((h) => h.seed)).size).toBe(18);
});

test("洞序号在包内是 0 / 1 / 2：新洞只追加在已有第一洞之后", () => {
  expect(HOLES.map((h) => h.packIndex)).toEqual([
    0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2,
  ]);
});

test("第 2–18 洞开启严格水面，第 1 洞保持 1.0 行为", () => {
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
    true,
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

/* ---------- 主题（P1-A） ---------- */

/** 造一个最小的洞，用来测主题的合并规则 */
const BASE_HOLE: HoleDef = {
  name: "主题测试洞",
  par: 3,
  seed: 1,
  tee: { x: 0, z: 0 },
  green: { x: 0, z: -30, r: 9, slopeX: 0, slopeZ: 0 },
  hole: { x: 0, z: -30 },
  path: [
    { x: 0, z: 3 },
    { x: 0, z: -30 },
  ],
  fairwayWidth: 13,
  roughWidth: 21,
  bunkers: [],
  waters: [],
  trees: [],
};

test("主题合并规则：洞自身 → 球场包 → meadow", () => {
  const packs = [
    { id: "a", name: "A", holes: [{ ...BASE_HOLE, name: "a1" }] },
    {
      id: "b",
      name: "B",
      theme: "snow",
      holes: [
        { ...BASE_HOLE, name: "b1" },
        { ...BASE_HOLE, name: "b2", theme: "desert" },
      ],
    },
  ] as unknown as readonly LevelPack[];
  const flat = flattenPacks(packs);
  expect(flat.map((h) => h.theme)).toEqual(["meadow", "snow", "desert"]);
  expect(flat.map((h) => h.packId)).toEqual(["a", "b", "b"]);
  expect(flat.map((h) => h.packName)).toEqual(["A", "B", "B"]);
  expect(flat.map((h) => h.packIndex)).toEqual([0, 0, 1]);
});

test("现有三个球场包没有 theme，展开后都是 meadow", () => {
  for (const pack of LEVEL_PACKS.slice(0, 3)) {
    expect(pack.theme).toBeUndefined();
    for (const hole of flattenPacks([pack])) expect(hole.theme).toBe("meadow");
  }
  expect(HOLES.slice(0, 9).every((h) => h.theme === "meadow")).toBe(true);
});

test("三个新球场包各三洞，主题与严格水面都对", () => {
  const packs = LEVEL_PACKS.slice(3);
  expect(packs.map((p) => p.id)).toEqual(["desert-canyon", "sakura-court", "snow-peak"]);
  expect(packs.map((p) => p.theme)).toEqual(["desert", "sakura", "snow"]);
  expect(packs.map((p) => p.holes.length)).toEqual([3, 3, 3]);
  // 新洞在巡回里排在现有九洞之后：三个新包各三洞
  expect(HOLES.slice(9, 12).map((h) => h.theme)).toEqual(["desert", "desert", "desert"]);
  expect(HOLES.slice(12, 15).map((h) => h.theme)).toEqual(["sakura", "sakura", "sakura"]);
  expect(HOLES.slice(15, 18).map((h) => h.theme)).toEqual(["snow", "snow", "snow"]);
  for (const h of HOLES.slice(9)) expect(h.waterStrict).toBe(true);
  // 每个新包的第一洞仍是 P1-A 落下的那三洞，后两洞是 P1-B1 追加的
  expect(packs.map((p) => p.holes.map((h) => h.name))).toEqual([
    ["赤岩峡谷", "沙丘口", "落日峡"],
    ["樱花庭院", "花影径", "千本樱"],
    ["雪峰之巅", "冰潭", "白刃岭"],
  ]);
});

test("新洞用的是新球场包 id，不影响旧存档", () => {
  // 存档键是 `${courseId}:${holeIndex}`：新包是新 id，键不会与旧洞相撞
  const keys = new Set(
    LEVEL_PACKS.flatMap((pack) => pack.holes.map((_hole, index) => pack.id + ":" + index)),
  );
  expect(keys.size).toBe(HOLES.length);
  expect(HOLES[9].packId).toBe("desert-canyon");
  expect(HOLES[9].packIndex).toBe(0);
});
