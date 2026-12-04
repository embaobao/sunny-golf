import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { HoleDef } from "@sunny-golf/core";
import { Config } from "../src/config";
import { buildAnimalLayout } from "../src/course/animals-layout";

/* =========================================================
 * 小动物布局的纯函数单测
 *     · 同一个 def 两次调用结果完全一样（同一座球场每次生成都一样）
 *     · 换种子就是另一套布局
 *     · 数量规则：鸭 = 水池数，松鼠与鸟 = 场内树数，兔 = 球道长度，蝴蝶固定 3 只
 *     · 模块不依赖 DOM 与 three.js
 * ========================================================= */

/** 造一个可控的洞：水池与树的数量由参数决定 */
function makeDef(seed: number, waterCount: number, treeCount: number): HoleDef {
  const waters = [];
  for (let i = 0; i < waterCount; i++) {
    waters.push({ x: -14 - i * 12, z: -20 - i * 8, r: 8 });
  }
  const trees = [];
  for (let i = 0; i < treeCount; i++) {
    trees.push({ x: 16 + i * 3, z: -12 - i * 9, s: 1 + (i % 2) * 0.2, type: "round" as const });
  }
  return {
    name: "测试洞",
    par: 3,
    seed: seed,
    tee: { x: 0, z: 0 },
    green: { x: 0, z: -50, r: 9.5, slopeX: 0.01, slopeZ: 0.01 },
    hole: { x: 1.6, z: -53 },
    path: [
      { x: 0, z: 3 },
      { x: 0, z: -50 },
    ],
    fairwayWidth: 13,
    roughWidth: 21,
    bunkers: [],
    waters: waters,
    trees: trees,
  };
}

/** 到折线中线的距离 */
function distToPath(def: HoleDef, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < def.path.length - 1; i++) {
    const a = def.path[i];
    const b = def.path[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    let t = len2 > 0 ? ((x - a.x) * abx + (z - a.z) * abz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)));
  }
  return best;
}

describe("buildAnimalLayout · 确定性", () => {
  test("同一个 def 两次调用结果完全一样", () => {
    const def = makeDef(101, 1, 4);
    const a = buildAnimalLayout(def);
    const b = buildAnimalLayout(def);
    expect(a.spawns.length).toBe(b.spawns.length);
    expect(a.spawns).toEqual(b.spawns);
    expect(a.counts).toEqual(b.counts);
  });

  test("换个种子就是另一套布局", () => {
    const a = buildAnimalLayout(makeDef(101, 1, 4));
    const b = buildAnimalLayout(makeDef(202, 1, 4));
    expect(a.spawns.length).toBe(b.spawns.length);
    expect(a.spawns).not.toEqual(b.spawns);
  });

  test("结果与调用顺序无关：同样的种子在别的洞里也给出同样的动物", () => {
    const def = makeDef(303, 2, 3);
    const first = buildAnimalLayout(def);
    buildAnimalLayout(makeDef(999, 1, 1));
    const again = buildAnimalLayout(def);
    expect(again.spawns).toEqual(first.spawns);
  });
});

describe("buildAnimalLayout · 数量规则", () => {
  test("鸭子 = 水池数，每池 1 只", () => {
    const layout = buildAnimalLayout(makeDef(101, 1, 4));
    expect(layout.counts.duck).toBe(1);
    const layout2 = buildAnimalLayout(makeDef(101, 3, 4));
    expect(layout2.counts.duck).toBe(3);
  });

  test("松鼠与鸟 = 场内树数", () => {
    const layout = buildAnimalLayout(makeDef(101, 1, 4));
    expect(layout.counts.squirrel).toBe(4);
    expect(layout.counts.bird).toBe(4);
    const layout2 = buildAnimalLayout(makeDef(101, 1, 0));
    expect(layout2.counts.squirrel).toBe(0);
    expect(layout2.counts.bird).toBe(0);
  });

  test("兔子 = 球道长度决定（约每 50 米 1 只，至少 1 只）", () => {
    const short = buildAnimalLayout(makeDef(101, 1, 2));
    expect(short.counts.rabbit).toBe(1);
    const long = buildAnimalLayout({
      ...makeDef(101, 1, 2),
      path: [
        { x: 0, z: 3 },
        { x: 0, z: -150 },
      ],
    });
    expect(long.counts.rabbit).toBe(Math.round(153 / Config.ANIMALS.rabbitPerMeters));
  });

  test("蝴蝶固定 3 只，且不参与惊扰与奖励", () => {
    const layout = buildAnimalLayout(makeDef(101, 1, 4));
    expect(layout.counts.butterfly).toBe(Config.ANIMALS.butterflyCount);
    for (const spawn of layout.spawns) {
      if (spawn.kind !== "butterfly") continue;
      expect(spawn.startle).toBe(false);
      expect(spawn.radius).toBe(0);
    }
  });

  test("每只动物都带上惊扰阈值与是否给金币", () => {
    const layout = buildAnimalLayout(makeDef(101, 1, 2));
    for (const spawn of layout.spawns) {
      if (spawn.kind === "butterfly") continue;
      expect(spawn.startle).toBe(true);
      expect(spawn.radius).toBeGreaterThan(0);
    }
    const duck = layout.spawns.find((s) => s.kind === "duck");
    const bird = layout.spawns.find((s) => s.kind === "bird");
    expect(duck?.radius).toBe(Config.ANIMALS.duckRadius);
    expect(bird?.radius).toBe(Config.ANIMALS.birdRadius);
  });
});

describe("buildAnimalLayout · 位置规则", () => {
  test("鸭子在水池里，标成水面", () => {
    const def = makeDef(101, 2, 1);
    const layout = buildAnimalLayout(def);
    const ducks = layout.spawns.filter((s) => s.kind === "duck");
    for (const duck of ducks) {
      expect(duck.place).toBe("water");
      const pool = def.waters[duck.anchor];
      expect(pool).toBeDefined();
      expect(Math.hypot(duck.cx - pool.x, duck.cz - pool.z)).toBeLessThan(0.0001);
      expect(Math.hypot(duck.x - pool.x, duck.z - pool.z)).toBeLessThanOrEqual(pool.r);
    }
  });

  test("松鼠在树旁，鸟停在树上", () => {
    const def = makeDef(101, 1, 3);
    const layout = buildAnimalLayout(def);
    for (const spawn of layout.spawns) {
      const tree = def.trees[spawn.anchor];
      if (spawn.kind === "squirrel") {
        expect(spawn.place).toBe("ground");
        expect(Math.hypot(spawn.x - tree.x, spawn.z - tree.z)).toBeLessThan(2.2);
      } else if (spawn.kind === "bird") {
        expect(spawn.place).toBe("canopy");
        expect(Math.hypot(spawn.cx - tree.x, spawn.cz - tree.z)).toBeLessThan(0.0001);
      }
    }
  });

  test("兔子在球道一侧，与中线留出安全距离（正对球道的一杆不会误触发）", () => {
    const def = makeDef(101, 1, 2);
    const layout = buildAnimalLayout(def);
    const rabbits = layout.spawns.filter((s) => s.kind === "rabbit");
    expect(rabbits.length).toBeGreaterThan(0);
    for (const rabbit of rabbits) {
      const d = distToPath(def, rabbit.x, rabbit.z);
      expect(d).toBeGreaterThanOrEqual(Config.ANIMALS.rabbitClearance - 0.001);
      expect(d).toBeLessThanOrEqual(def.fairwayWidth);
    }
  });

  test("兔子在球道的可打范围内（不是界外）", () => {
    const def = makeDef(101, 1, 2);
    const layout = buildAnimalLayout(def);
    for (const rabbit of layout.spawns.filter((s) => s.kind === "rabbit")) {
      expect(distToPath(def, rabbit.x, rabbit.z)).toBeLessThan(def.roughWidth);
    }
  });
});

describe("buildAnimalLayout · 模块边界", () => {
  test("不依赖 DOM 与 three.js", () => {
    const src = readFileSync(
      join(import.meta.dir, "..", "src", "course", "animals-layout.ts"),
      "utf8",
    );
    // 只看 import：注释里提到 three.js 不算数
    const imports = src
      .split("\n")
      .filter((line) => line.trimStart().startsWith("import "))
      .join("\n");
    expect(imports).not.toContain("three");
    expect(imports).not.toContain("@sunny-golf/game");
    expect(src).not.toContain("document");
    expect(src).not.toContain("window");
  });

  test("整个过程不用 Math.random：同一个种子必须给出同一份布局", () => {
    const src = readFileSync(
      join(import.meta.dir, "..", "src", "course", "animals-layout.ts"),
      "utf8",
    );
    expect(src).not.toContain("Math.random");
  });
});
