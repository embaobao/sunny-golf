import { expect, test } from "bun:test";
import {
  CLUBS,
  type Club,
  type CourseModel,
  createModel,
  createPhysics,
  PHYSICS,
} from "@sunny-golf/core";
import { FLAT_HOLE, WIND_HOLE } from "./fixtures";

const putter = CLUBS[2];
const driver = CLUBS[0];
const iron = CLUBS[1];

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

/* ---------- 风 ---------- */

/** 一杆的结果快照：首次落点与最终停球点 */
interface Shot {
  landX: number;
  landZ: number;
  x: number;
  z: number;
  result: string;
}

/** 正对球洞打一杆，返回落点与停球点 */
function shoot(course: CourseModel, club: Club, power: number): Shot {
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));
  const pv = p.simulate(yaw, power, club);
  const landX = pv.landingIndex >= 0 ? pv.points[pv.landingIndex * 3] : pv.x;
  const landZ = pv.landingIndex >= 0 ? pv.points[pv.landingIndex * 3 + 2] : pv.z;
  p.hit(yaw, power, club);
  settle(p);
  return { landX, landZ, x: p.ball.x, z: p.ball.z, result: p.ball.result };
}

test("无风时飞行积分与加风之前逐位相同", () => {
  const course = createModel(WIND_HOLE, 0);
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));
  p.hit(yaw, 0.8, driver);
  settle(p);
  // 这两个数字来自加入风之前的积分器：飞行段改了之后必须逐位不变
  expect(p.ball.x).toBe(0.25565266880555776);
  expect(p.ball.z).toBe(-52.94201167215837);
});

test("5 m/s 侧风把球吹偏 3–8 m；顶风少飞、顺风多飞（以停球点计）", () => {
  const noWind = shoot(createModel(WIND_HOLE, 0), iron, 0.95);
  const side = shoot(createModel(WIND_HOLE, 0, { wind: { x: 5, z: 0 } }), iron, 0.95);
  const head = shoot(createModel(WIND_HOLE, 0, { wind: { x: 0, z: 5 } }), iron, 0.95);
  const tail = shoot(createModel(WIND_HOLE, 0, { wind: { x: 0, z: -5 } }), iron, 0.95);
  expect(noWind.result).toBe("stopped");
  // 侧风：横向偏移 3–8 m（落点与停球点都在区间内）
  expect(Math.abs(side.landX - noWind.landX)).toBeGreaterThanOrEqual(3);
  expect(Math.abs(side.landX - noWind.landX)).toBeLessThanOrEqual(8);
  expect(Math.abs(side.x - noWind.x)).toBeGreaterThanOrEqual(3);
  expect(Math.abs(side.x - noWind.x)).toBeLessThanOrEqual(8);
  // 顶风 / 顺风按停球点计（z 越小越远）：落点上的差值更小，顺风在落点上不到 4 m，
  // 而停球点才是玩家实际看到的结果
  // 顶风：比无风少飞 ≥ 8 m
  expect(head.z - noWind.z).toBeGreaterThanOrEqual(8);
  // 顺风：比无风多飞 ≥ 4 m
  expect(tail.z - noWind.z).toBeLessThanOrEqual(-4);
});

test("关卡数据里的风与 overrides 给出同一个风矢量", () => {
  const fromDef = createModel({ ...WIND_HOLE, wind: { dirDeg: 90, speed: 5 } }, 0);
  const fromOverride = createModel(WIND_HOLE, 0, { wind: { x: 5, z: 0 } });
  expect(fromDef.wind.x).toBeCloseTo(fromOverride.wind.x, 12);
  expect(fromDef.wind.z).toBeCloseTo(fromOverride.wind.z, 12);
  // 没有风数据的洞，风矢量必须精确为 0
  expect(createModel(WIND_HOLE, 0).wind.x).toBe(0);
  expect(createModel(WIND_HOLE, 0).wind.z).toBe(0);
});

test("有风时预览与真实击球完全相等", () => {
  const course = createModel(WIND_HOLE, 0, { wind: { x: 5, z: 0 } });
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));
  const pv = p.simulate(yaw, 0.95, iron);
  p.hit(yaw, 0.95, iron);
  settle(p);
  expect(p.ball.x).toBe(pv.x);
  expect(p.ball.y).toBe(pv.y);
  expect(p.ball.z).toBe(pv.z);
});

test("关掉「预览含风」只影响预览，真实击球仍然受风影响", () => {
  const windy = createModel(WIND_HOLE, 0, { wind: { x: 5, z: 0 } });
  const calm = createModel(WIND_HOLE, 0);
  const p = createPhysics();
  p.setCourse(windy);
  p.place(windy.tee.x, windy.tee.z);
  const yaw = Math.atan2(windy.hole.x - windy.tee.x, -(windy.hole.z - windy.tee.z));

  p.setPreviewWind(true);
  const a = p.simulate(yaw, 0.95, iron);
  const withWind = { x: a.x, z: a.z };
  p.setPreviewWind(false);
  const b = p.simulate(yaw, 0.95, iron);
  const withoutWind = { x: b.x, z: b.z };
  expect(withoutWind.x).not.toBe(withWind.x);

  // 预览不含风的结果与真正无风的预览逐位相同
  const q = createPhysics();
  q.setCourse(calm);
  q.place(calm.tee.x, calm.tee.z);
  const c = q.simulate(yaw, 0.95, iron);
  expect(withoutWind.x).toBe(c.x);
  expect(withoutWind.z).toBe(c.z);

  // 真实击球仍然受风影响
  p.setPreviewWind(false);
  p.hit(yaw, 0.95, iron);
  settle(p);
  expect(p.ball.x).toBe(withWind.x);
  expect(p.ball.z).toBe(withWind.z);
});
