import { HOLES, LEVEL_PACKS } from "../src/levels/index.js";
import { solveHole } from "./level-solver.mjs";

let failed = 0;
HOLES.forEach((def, index) => {
  const pack = LEVEL_PACKS.find((p) => p.holes.includes(def));
  const label = (pack ? pack.name : "?") + " · " + def.name;
  const res = solveHole(def, index);
  if (res.ok) {
    console.log("通过  " + label + "  标准杆 " + def.par + "  可 " + res.strokes + " 杆通关");
  } else {
    failed++;
    console.error("失败  " + label + "  " + res.reason);
  }
});

if (failed) {
  console.error(failed + " 洞未通过校验");
  process.exit(1);
}
console.log("全部 " + HOLES.length + " 洞通过校验");
