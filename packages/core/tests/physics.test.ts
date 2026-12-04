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

/* ---------- 一杆的修正（mods）：超级击球 / 忽略风 / 磁力进洞 ---------- */

/** 默认的 mods：1 / 1 / 0 就是普通的一杆 */
const DEFAULT_MODS = { powerScale: 1, windScale: 1, magnet: 0 };

/** 带 mods 打一杆，返回停球点 */
function shootWith(
  course: CourseModel,
  club: Club,
  power: number,
  mods?: { powerScale: number; windScale: number; magnet: number },
): { x: number; y: number; z: number; result: string } {
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));
  p.hit(yaw, power, club, mods);
  settle(p);
  return { x: p.ball.x, y: p.ball.y, z: p.ball.z, result: p.ball.result };
}

test("默认 mods 与不传 mods 逐位相同", () => {
  const course = createModel(WIND_HOLE, 0, { wind: { x: 5, z: 0 } });
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));

  const a = p.simulate(yaw, 0.95, iron);
  const ax = a.x;
  const ay = a.y;
  const az = a.z;
  const b = p.simulate(yaw, 0.95, iron, DEFAULT_MODS);
  expect(b.x).toBe(ax);
  expect(b.y).toBe(ay);
  expect(b.z).toBe(az);

  // 真实击球也一样：默认 mods 与不传 mods 的停球点逐位相同
  const plain = shootWith(course, iron, 0.95);
  const withMods = shootWith(course, iron, 0.95, DEFAULT_MODS);
  expect(withMods.x).toBe(plain.x);
  expect(withMods.y).toBe(plain.y);
  expect(withMods.z).toBe(plain.z);
});

test("默认 mods 下物理结果与加 mods 之前逐位相同", () => {
  const course = createModel(WIND_HOLE, 0);
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));
  p.hit(yaw, 0.8, driver, DEFAULT_MODS);
  settle(p);
  // 这两个数字来自加入 mods 之前：默认 mods 不得改变任何一个比特
  expect(p.ball.x).toBe(0.25565266880555776);
  expect(p.ball.z).toBe(-52.94201167215837);
});

test("超级击球比普通击球远，而且不受风影响", () => {
  const windy = createModel(WIND_HOLE, 0, { wind: { x: 5, z: 0 } });
  const calm = createModel(WIND_HOLE, 0);
  const normal = shootWith(windy, iron, 0.9);
  const superShot = shootWith(windy, iron, 0.9, {
    powerScale: 1.25,
    windScale: 0,
    magnet: 0,
  });
  // 更远：停球点离发球台更远
  const normalDist = Math.hypot(normal.x, normal.z);
  const superDist = Math.hypot(superShot.x, superShot.z);
  expect(superDist).toBeGreaterThan(normalDist + 5);
  // 不受风影响：超级击球在有风与无风的球场里结果逐位相同
  const superCalm = shootWith(calm, iron, 0.9, {
    powerScale: 1.25,
    windScale: 0,
    magnet: 0,
  });
  expect(superShot.x).toBe(superCalm.x);
  expect(superShot.z).toBe(superCalm.z);
});

test("磁力把 2 m 内的慢球吸进洞", () => {
  const course = createModel(FLAT_HOLE, 0);
  const h = course.hole;
  // 从洞西侧 1.6 m 处轻轻推出去：没有磁力时球停在洞外
  const bx = h.x - 1.6;
  const bz = h.z;

  const plain = createPhysics();
  plain.setCourse(course);
  plain.place(bx, bz);
  plain.hit(Math.atan2(h.x - bx, -(h.z - bz)), 0.06, putter);
  settle(plain);
  expect(plain.ball.result).toBe("stopped");
  expect(Math.hypot(h.x - plain.ball.x, h.z - plain.ball.z)).toBeGreaterThan(0.6);

  // 带上磁力：同一杆被吸进洞
  const magnet = createPhysics();
  magnet.setCourse(course);
  magnet.place(bx, bz);
  magnet.hit(Math.atan2(h.x - bx, -(h.z - bz)), 0.06, putter, {
    powerScale: 1,
    windScale: 1,
    magnet: 1,
  });
  settle(magnet);
  expect(magnet.ball.result).toBe("holed");
});

test("磁力只在果岭上生效：球道上的球不会被吸走", () => {
  const course = createModel(FLAT_HOLE, 0);
  const h = course.hole;
  // 果岭半径是 9 m，这里放到球道上（离洞 12 m，超出磁力半径）
  const bx = h.x + 12;
  const bz = h.z;
  expect(course.surfaceAt(bx, bz)).not.toBe("green");

  const p = createPhysics();
  p.setCourse(course);
  p.place(bx, bz);
  p.hit(Math.atan2(h.x - bx, -(h.z - bz)), 0.4, putter, {
    powerScale: 1,
    windScale: 1,
    magnet: 1,
  });
  settle(p);
  expect(p.ball.result).toBe("stopped");
  expect(Math.hypot(h.x - p.ball.x, h.z - p.ball.z)).toBeGreaterThan(2.2);
});

test("三个 mods 同时开启时，预览仍与真实击球完全相等", () => {
  const course = createModel(WIND_HOLE, 0, { wind: { x: 4, z: -2 } });
  const p = createPhysics();
  p.setCourse(course);
  p.place(course.tee.x, course.tee.z);
  const yaw = Math.atan2(course.hole.x - course.tee.x, -(course.hole.z - course.tee.z));
  const mods = { powerScale: 1.25, windScale: 0, magnet: 1 };

  const pv = p.simulate(yaw, 0.9, iron, mods);
  const px = pv.x;
  const py = pv.y;
  const pz = pv.z;
  p.hit(yaw, 0.9, iron, mods);
  settle(p);
  expect(p.ball.x).toBe(px);
  expect(p.ball.y).toBe(py);
  expect(p.ball.z).toBe(pz);
});
