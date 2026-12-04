import { test, expect } from "bun:test";
import { HOLES } from "../src/levels/index.js";
import { solveHole } from "../tools/level-solver.mjs";

for (const [index, def] of HOLES.entries()) {
  test(def.name + " 可在标准杆 +3 以内通关", () => {
    const res = solveHole(def, index);
    expect(res.ok).toBe(true);
    expect(res.strokes).toBeLessThanOrEqual(def.par + 3);
  });
}
