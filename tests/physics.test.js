import { test, expect } from "bun:test";
import { createPhysics } from "../src/physics/physics.js";
import { createModel } from "../src/course/model.js";
import { Config } from "../src/config.js";
import { HOLES } from "../src/levels/index.js";

const putter = Config.CLUBS[2];
const driver = Config.CLUBS[0];

test("推杆在果岭上滚动后停下", () => {
  const course = createModel(HOLES[0], 0);
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.green.x, course.green.z + 3);
  const r = p.simulate(0, 0.5, putter);
  expect(["stopped", "holed"]).toContain(r.result);
  expect(course.surfaceAt(r.x, r.z)).toBe("green");
});

test("两个实例互不影响", () => {
  const course = createModel(HOLES[0], 0);
  const a = createPhysics();
  const b = createPhysics();
  a.setCourse(course);
  b.setCourse(course);
  a.place(0, 0);
  b.place(course.green.x, course.green.z);
  a.hit(0, 1, driver);
  expect(a.ball.mode).toBe("air");
  expect(b.ball.mode).toBe("rest");
});

test("预览与真实击球的停球点完全一致", () => {
  const course = createModel(HOLES[0], 0);
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));
  const pv = p.simulate(yaw, 0.8, driver);
  const expected = { x: pv.x, z: pv.z };
  p.hit(yaw, 0.8, driver);
  const dt = Config.PHYSICS.fixedTimeStep;
  for (let i = 0; i < 100000 && (p.ball.mode === "air" || p.ball.mode === "roll"); i++) p.step(dt);
  expect(p.ball.x).toBeCloseTo(expected.x, 6);
  expect(p.ball.z).toBeCloseTo(expected.z, 6);
});
