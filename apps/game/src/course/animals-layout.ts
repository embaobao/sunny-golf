import { createRng, type HoleDef } from "@sunny-golf/core";
import { Config } from "../config";

/* =========================================================
 * 小动物的布局（纯函数，不依赖 DOM 与 three.js）
 *     位置、数量与行为相位全部由 def.seed 派生：
 *     同一座球场每次生成都一模一样，换个种子就是另一套布局。
 *
 *     数量规则：
 *       · 鸭子 = 水池数（每个水池 1 只，在水面上绕圈游动）
 *       · 松鼠 = 场内树数（每棵树 1 只，在树旁窜动）
 *       · 鸟   = 场内树数（每棵树 1 只，停在树上）
 *       · 兔子 = 球道长度决定（约每 50 米 1 只，在球道一侧横向跳跃）
 *       · 蝴蝶 = 固定 3 只（只是环境点缀，不惊扰也不给金币）
 *
 *     高度只给"基准"（地面 / 水面 / 树冠），具体数值由运行时的地形模型算，
 *     所以这个模块不需要 terrain，也不需要 three.js。
 * ========================================================= */

/** 物种 */
export type AnimalKind = "duck" | "rabbit" | "squirrel" | "bird" | "butterfly";

/** 物种的中文名：提示语与调试输出用 */
export const ANIMAL_LABEL: Record<AnimalKind, string> = {
  duck: "鸭子",
  rabbit: "野兔",
  squirrel: "松鼠",
  bird: "小鸟",
  butterfly: "蝴蝶",
};

/** 高度基准：地面 / 水面 / 树冠 */
export type AnimalPlace = "ground" | "water" | "canopy";

/** 运动方式：绕圈 / 横向穿过 / 停着不动 / 飘 */
export type AnimalMotion = "circle" | "cross" | "perch" | "flutter";

/** 一只动物的初始状态 */
export interface AnimalSpawn {
  kind: AnimalKind;
  /** 初始位置 */
  x: number;
  z: number;
  /** 高度基准 */
  place: AnimalPlace;
  /** place = canopy 时的树序号；place = water 时的水池序号 */
  anchor: number;
  /** 运动中心 */
  cx: number;
  cz: number;
  /** 运动的第一根轴（单位向量） */
  ux: number;
  uz: number;
  /** 运动的第二根轴（单位向量，与第一根垂直） */
  vx: number;
  vz: number;
  /** 运动方式 */
  motion: AnimalMotion;
  /** 运动幅度（米） */
  range: number;
  /** 初始朝向（弧度，航向角约定：0 = -Z） */
  yaw: number;
  /** 行为相位（弧度） */
  phase: number;
  /** 行为速度 */
  speed: number;
  /** 惊扰阈值（米） */
  radius: number;
  /** 是否参与惊扰与奖励（蝴蝶只是点缀） */
  startle: boolean;
}

/** 一洞的动物布局 */
export interface AnimalLayout {
  spawns: AnimalSpawn[];
  /** 每个物种的数量 */
  counts: Record<AnimalKind, number>;
}

const TAU = Math.PI * 2;

/**
 * 把关卡种子揉成另一个种子：
 * 地形起伏已经用了 def.seed，动物要用另一串随机数，
 * 否则改动物数量会连带改出球道。
 */
function mixSeed(seed: number): number {
  const mixed = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return mixed === 0 ? 1 : mixed;
}

/** 折线的总长（米） */
function pathLength(path: readonly { x: number; z: number }[]): number {
  let sum = 0;
  for (let i = 0; i < path.length - 1; i++) {
    sum += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
  }
  return sum;
}

/** 折线上按弧长比例取点与前进方向；结果写进复用的对象，调用方要立刻读 */
const at = { x: 0, z: 0, dx: 0, dz: -1 };
function pointAt(path: readonly { x: number; z: number }[], t: number): void {
  const total = pathLength(path);
  let rest = total * t;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len <= 0) continue;
    if (rest <= len || i === path.length - 2) {
      const k = len > 0 ? Math.min(1, Math.max(0, rest / len)) : 0;
      at.x = a.x + (b.x - a.x) * k;
      at.z = a.z + (b.z - a.z) * k;
      at.dx = (b.x - a.x) / len;
      at.dz = (b.z - a.z) / len;
      return;
    }
    rest -= len;
  }
  at.x = path[0].x;
  at.z = path[0].z;
  at.dx = 0;
  at.dz = -1;
}

/**
 * 按关卡数据生成一洞的动物布局。
 * 纯函数：同样的 def 一定得到同样的结果。
 */
export function buildAnimalLayout(def: HoleDef): AnimalLayout {
  const A = Config.ANIMALS;
  const rng = createRng(mixSeed(def.seed));
  const spawns: AnimalSpawn[] = [];
  const counts: Record<AnimalKind, number> = {
    duck: 0,
    rabbit: 0,
    squirrel: 0,
    bird: 0,
    butterfly: 0,
  };

  /* ---------- 鸭子：每个水池 1 只，在水面上绕圈 ---------- */
  for (let i = 0; i < def.waters.length; i++) {
    const w = def.waters[i];
    const ang = rng() * TAU;
    const ux = Math.cos(ang);
    const uz = Math.sin(ang);
    const range = w.r * A.duckCircleRatio;
    spawns.push({
      kind: "duck",
      x: w.x + range * ux,
      z: w.z + range * uz,
      place: "water",
      anchor: i,
      cx: w.x,
      cz: w.z,
      ux: ux,
      uz: uz,
      vx: -uz,
      vz: ux,
      motion: "circle",
      range: range,
      yaw: ang + Math.PI * 0.5,
      phase: rng() * TAU,
      speed: A.duckSpeed * (0.8 + rng() * 0.4),
      radius: A.duckRadius,
      startle: true,
    });
    counts.duck++;
  }

  /* ---------- 松鼠与鸟：每棵场内树各 1 只 ---------- */
  for (let i = 0; i < def.trees.length; i++) {
    const tree = def.trees[i];
    // 松鼠：在树旁 1.3–2.1 米处小范围窜动
    const away = rng() * TAU;
    const dist = 1.3 + rng() * 0.8;
    const sx = tree.x + Math.cos(away) * dist;
    const sz = tree.z + Math.sin(away) * dist;
    const orbit = rng() * TAU;
    const sux = Math.cos(orbit);
    const suz = Math.sin(orbit);
    spawns.push({
      kind: "squirrel",
      x: sx,
      z: sz,
      place: "ground",
      anchor: i,
      cx: sx,
      cz: sz,
      ux: sux,
      uz: suz,
      vx: -suz,
      vz: sux,
      motion: "circle",
      range: A.squirrelRange * (0.7 + rng() * 0.6),
      yaw: rng() * TAU,
      phase: rng() * TAU,
      speed: A.squirrelSpeed * (0.8 + rng() * 0.5),
      radius: A.squirrelRadius,
      startle: true,
    });
    counts.squirrel++;

    // 鸟：停在同一棵树上
    const perch = rng() * TAU;
    spawns.push({
      kind: "bird",
      x: tree.x + Math.cos(perch) * 0.4,
      z: tree.z + Math.sin(perch) * 0.4,
      place: "canopy",
      anchor: i,
      cx: tree.x,
      cz: tree.z,
      ux: Math.cos(perch),
      uz: Math.sin(perch),
      vx: 0,
      vz: 0,
      motion: "perch",
      range: 0,
      yaw: perch + Math.PI,
      phase: rng() * TAU,
      speed: 0.6 + rng() * 0.5,
      radius: A.birdRadius,
      startle: true,
    });
    counts.bird++;
  }

  /* ---------- 兔子：沿球道一侧横向跳跃穿行 ---------- */
  const rabbitCount = Math.max(1, Math.round(pathLength(def.path) / A.rabbitPerMeters));
  const inner = A.rabbitClearance;
  const outer = Math.max(inner + 1, def.fairwayWidth * 0.85);
  const amp = (outer - inner) * 0.5;
  const band = (inner + outer) * 0.5;
  for (let i = 0; i < rabbitCount; i++) {
    // 沿球道散开：靠前的一段，别都挤在发球台
    const t = 0.16 + ((i + 0.5) / rabbitCount) * 0.56;
    pointAt(def.path, t);
    const px = at.x;
    const pz = at.z;
    // 横向 = 垂直于球道方向
    const nx = -at.dz;
    const nz = at.dx;
    const side = rng() < 0.5 ? -1 : 1;
    spawns.push({
      kind: "rabbit",
      x: px + nx * band * side,
      z: pz + nz * band * side,
      place: "ground",
      anchor: i,
      cx: px + nx * band * side,
      cz: pz + nz * band * side,
      ux: nx,
      uz: nz,
      vx: -nz,
      vz: nx,
      motion: "cross",
      range: amp,
      yaw: Math.atan2(nx * side, -nz * side),
      phase: rng() * TAU,
      speed: A.rabbitSpeed * (0.85 + rng() * 0.3),
      radius: A.rabbitRadius,
      startle: true,
    });
    counts.rabbit++;
  }

  /* ---------- 蝴蝶：环境点缀 ---------- */
  for (let i = 0; i < A.butterflyCount; i++) {
    const t = 0.2 + rng() * 0.6;
    pointAt(def.path, t);
    const side = rng() < 0.5 ? -1 : 1;
    const off = side * def.fairwayWidth * (0.35 + rng() * 0.4);
    spawns.push({
      kind: "butterfly",
      x: at.x - at.dz * off,
      z: at.z + at.dx * off,
      place: "ground",
      anchor: i,
      cx: at.x - at.dz * off,
      cz: at.z + at.dx * off,
      ux: 1,
      uz: 0,
      vx: 0,
      vz: 1,
      motion: "flutter",
      range: A.butterflyRange * (0.7 + rng() * 0.6),
      yaw: rng() * TAU,
      phase: rng() * TAU,
      speed: 0.8 + rng() * 0.5,
      radius: 0,
      startle: false,
    });
    counts.butterfly++;
  }

  return { spawns: spawns, counts: counts };
}
