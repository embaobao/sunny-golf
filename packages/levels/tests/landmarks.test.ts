import { expect, test } from "bun:test";
import { createModel, deriveLandmarks, REGION_LANDMARKS } from "@sunny-golf/core";
import { type HoleDef, type LevelPack, LevelPackSchema } from "@sunny-golf/core/level-schema";
import { HOLES, LEVEL_PACKS } from "../src/index";
import { validateLandmarks } from "../src/validate";

/** 造一个最小的洞，用来测地标的落点与校验 */
const BASE_HOLE: HoleDef = {
  name: "地标测试洞",
  par: 3,
  seed: 7,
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

function pack(holes: HoleDef[]): readonly LevelPack[] {
  return [{ id: "test-region", name: "测试地区", holes: holes }] as unknown as readonly LevelPack[];
}

/* ---------- schema ---------- */

test("features 的 x 与 z 都是可选的", () => {
  const holes: HoleDef[] = [
    { ...BASE_HOLE, name: "省略位置", features: [{ type: "windmill" }] },
    { ...BASE_HOLE, name: "给出位置", features: [{ type: "cabin", x: 30, z: -12 }] },
    { ...BASE_HOLE, name: "给出朝向", features: [{ type: "bridge", x: 30, z: -12, rotDeg: 90 }] },
  ];
  const parsed = LevelPackSchema.parse({ id: "p", name: "P", holes: holes });
  expect(parsed.holes.length).toBe(3);
  expect(parsed.holes[0].features?.[0].x).toBeUndefined();
  expect(parsed.holes[1].features?.[0].x).toBe(30);
});

test("features 的类型必须是已知的地标类型", () => {
  expect(() =>
    LevelPackSchema.parse({
      id: "p",
      name: "P",
      holes: [{ ...BASE_HOLE, features: [{ type: "castle" }] }],
    }),
  ).toThrow();
});

/* ---------- 地区与类型 ---------- */

test("六个地区配六种地标类型，两两不同", () => {
  const ids = Object.keys(REGION_LANDMARKS);
  expect(ids.length).toBe(6);
  const types = ids.map((id) => REGION_LANDMARKS[id]);
  expect(new Set(types).size).toBe(6);
  // 六个地区就是六个球场包
  expect([...ids].sort()).toEqual(LEVEL_PACKS.map((p) => p.id).sort());
});

test("十八洞的地标类型按地区取，不是按主题取", () => {
  const byPack = new Map<string, string>();
  for (const hole of HOLES) {
    const expected = REGION_LANDMARKS[hole.packId];
    expect(expected).toBeDefined();
    if (byPack.has(hole.packId)) {
      // 同一个地区里三洞的地标类型一样
      expect(byPack.get(hole.packId)).toBe(expected);
    } else {
      byPack.set(hole.packId, expected);
    }
  }
  expect(byPack.size).toBe(6);
  // 前三个地区共用 meadow 主题，但地标类型各不相同
  const first = HOLES.slice(0, 9).map((h) => REGION_LANDMARKS[h.packId]);
  expect(new Set(first).size).toBe(3);
});

/* ---------- 落点 ---------- */

test("十八洞每洞都推导出一个地标", () => {
  for (let i = 0; i < HOLES.length; i++) {
    const model = createModel(HOLES[i], i);
    const places = deriveLandmarks(model, HOLES[i].packId);
    expect(places.length).toBe(1);
    expect(places[0].type).toBe(REGION_LANDMARKS[HOLES[i].packId]);
  }
});

test("地标严格在界外（core 的 surfaceAt 判出 ob）", () => {
  for (let i = 0; i < HOLES.length; i++) {
    const model = createModel(HOLES[i], i);
    const places = deriveLandmarks(model, HOLES[i].packId);
    for (const p of places) {
      expect(model.surfaceAt(p.x, p.z)).toBe("ob");
      // 离球道中线比长草带还远：不会落在可打区域里
      expect(model.distToPath(p.x, p.z)).toBeGreaterThan(HOLES[i].roughWidth);
    }
  }
});

test("同一个 def 两次推导结果完全一样", () => {
  for (let i = 0; i < HOLES.length; i++) {
    const a = deriveLandmarks(createModel(HOLES[i], i), HOLES[i].packId);
    const b = deriveLandmarks(createModel(HOLES[i], i), HOLES[i].packId);
    expect(a).toEqual(b);
  }
});

/* ---------- 关卡校验 ---------- */

test("关卡校验覆盖十八洞，全部在界外", () => {
  const checks = validateLandmarks(LEVEL_PACKS);
  expect(checks.length).toBe(18);
  for (const c of checks) {
    expect(c.outOfBounds).toBe(true);
    expect(c.surface).toBe("ob");
  }
});

test("关卡数据给出的地标位置必须也在界外", () => {
  // 界外：通过
  expect(() =>
    validateLandmarks(pack([{ ...BASE_HOLE, features: [{ type: "cabin", x: 30, z: -12 }] }])),
  ).not.toThrow();
  // 界内（球道上）：报错
  expect(() =>
    validateLandmarks(pack([{ ...BASE_HOLE, features: [{ type: "cabin", x: 0, z: -12 }] }])),
  ).toThrow();
  // x 与 z 只给一个：报错
  expect(() =>
    validateLandmarks(pack([{ ...BASE_HOLE, features: [{ type: "cabin", x: 30 }] }])),
  ).toThrow();
});
