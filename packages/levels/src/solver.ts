import {
  CLUBS,
  type Club,
  type CourseModel,
  createModel,
  createPhysics,
  type HoleDef,
  PHYSICS,
  type Physics,
} from "@sunny-golf/core";

const DT = PHYSICS.fixedTimeStep;
const MAX_STROKES = 12;

interface Plan {
  yaw: number;
  power: number;
  club: Club;
}

export interface ShotRecord {
  club: string;
  power: number;
  result: string;
}

export interface SolveResult {
  ok: boolean;
  strokes?: number;
  shots: ShotRecord[];
  reason?: string;
}

/** 在果岭上找一记能进洞的推杆 */
function findPutt(physics: Physics, base: number): Plan | null {
  const putter = CLUBS[2];
  for (let d = -0.12; d <= 0.1201; d += 0.01) {
    for (let p = 0.05; p <= 1.0001; p += 0.025) {
      const r = physics.simulate(base + d, p, putter);
      if (r.result === "holed") return { yaw: base + d, power: p, club: putter };
    }
  }
  return null;
}

/** 在球道上找一记离洞最近、且不会落水或出界的木杆或铁杆 */
function findApproach(
  physics: Physics,
  course: CourseModel,
  base: number,
): (Plan & { score: number }) | null {
  const b = physics.ball;
  const dist = Math.hypot(course.hole.x - b.x, course.hole.z - b.z);
  const club = dist > 60 ? CLUBS[0] : CLUBS[1];
  let best: (Plan & { score: number }) | null = null;
  for (let d = -0.3; d <= 0.3001; d += 0.02) {
    for (let p = 0.3; p <= 1.0001; p += 0.025) {
      const r = physics.simulate(base + d, p, club);
      if (r.result !== "stopped") continue;
      const surf = course.surfaceAt(r.x, r.z);
      if (surf !== "green" && surf !== "fairway" && surf !== "rough") continue;
      const toHole = Math.hypot(course.hole.x - r.x, course.hole.z - r.z);
      const score = toHole - (surf === "green" ? 60 : 0);
      if (!best || score < best.score) best = { yaw: base + d, power: p, club, score };
    }
  }
  return best;
}

/** 贪心求解一洞：返回 { ok, strokes, shots, reason } */
export function solveHole(def: HoleDef, index: number): SolveResult {
  const course = createModel(def, index);
  const physics = createPhysics();
  physics.setCourse(course);
  physics.place(course.tee.x, course.tee.z);
  const shots: ShotRecord[] = [];
  for (let stroke = 1; stroke <= MAX_STROKES; stroke++) {
    const b = physics.ball;
    const base = Math.atan2(course.hole.x - b.x, -(course.hole.z - b.z));
    const plan =
      course.surfaceAt(b.x, b.z) === "green"
        ? findPutt(physics, base)
        : findApproach(physics, course, base);
    if (!plan) return { ok: false, reason: "第 " + stroke + " 杆找不到可行方案", shots };
    physics.hit(plan.yaw, plan.power, plan.club);
    for (
      let i = 0;
      i < 200000 && (physics.ball.mode === "air" || physics.ball.mode === "roll");
      i++
    )
      physics.step(DT);
    const result = physics.ball.result;
    shots.push({ club: plan.club.id, power: Math.round(plan.power * 1000) / 1000, result });
    if (result === "holed") return { ok: true, strokes: stroke, shots };
    if (result === "water" || result === "ob") {
      physics.resetToLastSafe();
      stroke++;
    }
  }
  return { ok: false, reason: "超过 " + MAX_STROKES + " 杆仍未进洞", shots };
}
