import { expect, test } from "bun:test";
import { CLUBS, createModel, createPhysics, PHYSICS } from "@sunny-golf/core";
import { FLAT_HOLE } from "./fixtures";

const putter = CLUBS[2];
const driver = CLUBS[0];

/** 推进到球停下为止 */
function settle(p: ReturnType<typeof createPhysics>): void {
  const dt = PHYSICS.fixedTimeStep;
  for (let i = 0; i < 100000 && (p.ball.mode === "air" || p.ball.mode === "roll"); i++) {
    p.step(dt);
  }
}

test("推杆在果岭上滚动后停下", () => {
  const course = createModel(FLAT_HOLE, 0);
  const p = createPhysics();
  p.setCourse(course);
  p.place(0, -25);
  const yaw = Math.atan2(course.hole.x - p.ball.x, -(course.hole.z - p.ball.z));
  p.hit(yaw, 0.3, putter);
  settle(p);
  expect(p.ball.mode).toBe("rest");
  expect(p.ball.result).toBe("stopped");
  expect(course.surfaceAt(p.ball.x, p.ball.z)).toBe("green");
});

test("两个实例互不影响", () => {
  const course = createModel(FLAT_HOLE, 0);
  const a = createPhysics();
  const b = createPhysics();
  a.setCourse(course);
  b.setCourse(course);
  a.place(0, 0);
  b.place(course.green.x, course.green.z);
  a.hit(0, 1, driver);
  expect(a.ball.mode).toBe("air");
  settle(a);
  expect(b.ball.mode).toBe("rest");
  expect(b.ball.x).toBe(course.green.x);
  expect(b.ball.z).toBe(course.green.z);
});

test("预览与真实击球的停球点完全一致", () => {
  const course = createModel(FLAT_HOLE, 0);
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));
  const pv = p.simulate(yaw, 0.8, driver);
  p.hit(yaw, 0.8, driver);
  settle(p);
  expect(p.ball.x).toBe(pv.x);
  expect(p.ball.y).toBe(pv.y);
  expect(p.ball.z).toBe(pv.z);
});
