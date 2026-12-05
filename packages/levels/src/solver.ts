import {
  CLUBS,
  type Club,
  type CourseModel,
  clamp,
  createModel,
  createPhysics,
  type HoleDef,
  PHYSICS,
  type Physics,
  yawTo,
} from "@sunny-golf/core";

const DT = PHYSICS.fixedTimeStep;
const MAX_STROKES = 12;

/** 一杆最多试几个候选：最好的那杆走不通就退到下一个 */
const BRANCH = 4;

/**
 * 搜索预算：最多展开多少个节点（一个节点 = 在一个球位上把候选扫一遍）。
 * 可解的关卡很快就能找到方案；无解的关卡会让回溯一层一层展开，没有上限时会卡死校验命令。
 * 九洞实测最多展开 4 个节点，这里留十倍余量（无解的关卡最坏约二十秒内失败）。
 * 求解器测试会守住「十倍余量」这条线：新洞更费搜索时要把预算调高。
 */
export const MAX_NODES = 40;

/* 扫描参数：粗扫找大致落点，细扫把最好的一杆调准 */
const YAW_STEP = 0.06; // 粗扫偏航步长 (rad)
const YAW_FINE = 0.02; // 细扫偏航步长 (rad)
const YAW_FINE_RANGE = 0.06; // 细扫偏航半宽 (rad)
const P_MIN = 0.15; // 粗扫的最小力度
const P_STEP = 0.085; // 粗扫力度步长
const P_FINE = 0.025; // 细扫力度步长
const P_FINE_RANGE = 0.1; // 细扫力度半宽
const HOLE_YAW = 0.3; // 直瞄洞杯时允许的偏航范围 (rad)
const CORNER_YAW = 0.15; // 打拐角时允许的偏航范围 (rad)
/** 进洞的分数：比任何落点都优先 */
const HOLED_SCORE = -1000;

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
  /** 建议标准杆：按实际求解杆数推出来的，只给关卡校验命令用 */
  suggestedPar?: number;
  /** 难度 1–5：按球道宽度、障碍与风推出来的，只给关卡校验命令用 */
  difficulty?: number;
  /** 搜索展开的节点数：只给关卡校验命令用 */
  nodes?: number;
}

/** 一个候选落点 */
interface Candidate extends Plan {
  x: number;
  z: number;
  /** 停球点到洞杯的直线距离（停在果岭上有奖励） */
  score: number;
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

/** 球在球道中线折线上的投影：落在哪一段、段内比例是多少 */
function projectOnPath(path: HoleDef["path"], x: number, z: number): { seg: number; t: number } {
  let seg = 0;
  let t = 0;
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    const u0 = len2 > 0 ? ((x - a.x) * abx + (z - a.z) * abz) / len2 : 0;
    const u = clamp(u0, 0, 1);
    const d = Math.hypot(x - (a.x + abx * u), z - (a.z + abz * u));
    if (d < best) {
      best = d;
      seg = i;
      t = u;
    }
  }
  return { seg, t };
}

/**
 * 一杆的目标：洞杯 + 球在球道中线上投影之后的最多两个拐点。
 * 狗腿洞就是靠拐点把球一层一层带到下一个球道段上。
 */
export function shotTargets(
  course: CourseModel,
  x: number,
  z: number,
): { x: number; z: number; yaw: number }[] {
  const path = course.def.path;
  const proj = projectOnPath(path, x, z);
  // 投影落在段尾时，这一段的终点就是当前位置，拐点从再下一个顶点算起
  const first = proj.seg + (proj.t >= 0.999 ? 2 : 1);
  const out = [{ x: course.hole.x, z: course.hole.z, yaw: HOLE_YAW }];
  for (let k = 0; k < 2; k++) {
    const v = path[first + k];
    if (!v) break;
    out.push({ x: v.x, z: v.z, yaw: CORNER_YAW });
  }
  return out;
}

/** 模拟一杆：只收停在球道 / 长草 / 果岭上的落点 */
function tryLanding(
  course: CourseModel,
  physics: Physics,
  yaw: number,
  power: number,
  club: Club,
): Candidate | null {
  const r = physics.simulate(yaw, power, club);
  if (r.result === "holed") {
    return {
      yaw,
      power,
      club,
      x: course.hole.x,
      z: course.hole.z,
      score: HOLED_SCORE,
    };
  }
  if (r.result !== "stopped") return null;
  const surf = course.surfaceAt(r.x, r.z);
  if (surf !== "green" && surf !== "fairway" && surf !== "rough") return null;
  const toHole = Math.hypot(course.hole.x - r.x, course.hole.z - r.z);
  return { yaw, power, club, x: r.x, z: r.z, score: toHole - (surf === "green" ? 60 : 0) };
}

/** 对一个目标与一根球杆做粗扫 + 细扫，返回最好的那一杆 */
function scanTarget(
  course: CourseModel,
  physics: Physics,
  fromX: number,
  fromZ: number,
  target: { x: number; z: number; yaw: number },
  club: Club,
): Candidate | null {
  const base = yawTo(target.x - fromX, target.z - fromZ);
  const step = target.yaw >= HOLE_YAW ? YAW_STEP : 0.05;
  let best: Candidate | null = null;
  for (let off = -target.yaw; off <= target.yaw + 1e-9; off += step) {
    for (let p = P_MIN; p <= 1.0001; p += P_STEP) {
      const c = tryLanding(course, physics, base + off, p, club);
      if (c && (!best || c.score < best.score)) best = c;
    }
  }
  if (!best) return null;
  // 细扫：在最好的一杆附近再调准方向与力度
  const cy = best.yaw;
  const cp = best.power;
  for (let off = -YAW_FINE_RANGE; off <= YAW_FINE_RANGE + 1e-9; off += YAW_FINE) {
    for (let p = cp - P_FINE_RANGE; p <= cp + P_FINE_RANGE + 1e-9; p += P_FINE) {
      if (p < P_MIN || p > 1) continue;
      const c = tryLanding(course, physics, cy + off, p, club);
      if (c && c.score < best.score) best = c;
    }
  }
  return best;
}

/** 找出当前球位下所有值得考虑的落点，按分数从好到差排 */
function findCandidates(course: CourseModel, physics: Physics, x: number, z: number): Candidate[] {
  const out: Candidate[] = [];
  // 果岭上先试推杆：推不进就当切球处理
  if (course.surfaceAt(x, z) === "green") {
    const putt = findPutt(physics, yawTo(course.hole.x - x, course.hole.z - z));
    if (putt) {
      out.push({
        yaw: putt.yaw,
        power: putt.power,
        club: putt.club,
        x: course.hole.x,
        z: course.hole.z,
        score: HOLED_SCORE,
      });
      return out;
    }
  }
  const targets = shotTargets(course, x, z);
  for (const t of targets) {
    // 木杆与铁杆都试：远距离用木杆、近距离用铁杆只是常见情况
    for (let i = 0; i < 2; i++) {
      const c = scanTarget(course, physics, x, z, t, CLUBS[i]);
      if (c) out.push(c);
    }
  }
  out.sort((a, b) => a.score - b.score);
  return out;
}

/** 难度 1–5：球道越窄、障碍越多、风越大越难 */
export function difficultyOf(def: HoleDef): number {
  let d = 3;
  if (def.fairwayWidth <= 11) d += 1;
  else if (def.fairwayWidth <= 12) d += 0.5;
  else if (def.fairwayWidth >= 16) d -= 0.5;
  if (def.waters.length + def.bunkers.length >= 6) d += 0.5;
  const wind = def.wind ? def.wind.speed : 0;
  if (wind >= 6) d += 1;
  else if (wind >= 4) d += 0.5;
  return clamp(Math.round(d), 1, 5);
}

/**
 * 带回溯地求解一洞：返回 { ok, strokes, shots, reason }。
 * maxNodes 是搜索预算，用尽即失败；只在测试里需要调小。
 */
export function solveHole(def: HoleDef, index: number, maxNodes = MAX_NODES): SolveResult {
  const course = createModel(def, index);
  const physics = createPhysics();
  physics.setCourse(course);
  physics.place(course.tee.x, course.tee.z);
  const shots: ShotRecord[] = [];
  const attempts: ShotRecord[] = [];
  let strokes = 0;
  let nodes = 0;
  let exhausted = false;

  /**
   * 从 (x, z) 往下求解：每个候选都真打一杆，走不通就退到下一个候选。
   * 落水与出界按罚杆算（回到本杆起点，杆数 +2）。
   */
  function search(x: number, z: number): boolean {
    if (nodes >= maxNodes) {
      exhausted = true;
      return false;
    }
    if (strokes >= MAX_STROKES) return false;
    nodes++;
    physics.place(x, z);
    const cands = findCandidates(course, physics, x, z);
    const limit = Math.min(BRANCH, cands.length);
    for (let i = 0; i < limit; i++) {
      if (strokes >= MAX_STROKES) break;
      // 预算用尽后不再试剩下的候选：一路退回去，让上层也立刻收手
      if (nodes >= maxNodes) {
        exhausted = true;
        break;
      }
      const c = cands[i];
      physics.place(x, z);
      strokes++;
      physics.hit(c.yaw, c.power, c.club);
      for (
        let s = 0;
        s < 200000 && (physics.ball.mode === "air" || physics.ball.mode === "roll");
        s++
      )
        physics.step(DT);
      const result = physics.ball.result;
      const rec: ShotRecord = {
        club: c.club.id,
        power: Math.round(c.power * 1000) / 1000,
        result,
      };
      shots.push(rec);
      attempts.push(rec);
      let done = false;
      if (result === "holed") {
        done = true;
      } else if (result === "water" || result === "ob") {
        strokes++; // 罚杆
        done = search(x, z);
        if (!done) strokes--;
      } else {
        const b = physics.ball;
        done = search(b.x, b.z);
      }
      if (done) return true;
      shots.pop();
      strokes--;
    }
    return false;
  }

  if (!search(course.tee.x, course.tee.z)) {
    // 回溯会把杆数减回去，所以预算用尽要单独记，不能靠杆数判断
    const reason = exhausted
      ? "搜索预算用尽（已展开 " + nodes + " 个节点，上限 " + maxNodes + "）"
      : strokes >= MAX_STROKES
        ? "超过 " + MAX_STROKES + " 杆仍未进洞"
        : "找不到可行方案";
    return { ok: false, reason, shots: attempts, nodes };
  }
  return {
    ok: true,
    strokes,
    shots,
    suggestedPar: clamp(strokes + 1, 3, 6),
    difficulty: difficultyOf(def),
    nodes,
  };
}
