import { FOREST, TERRAIN, TREE_MIX } from "./config";
import type { HoleDef, WindDef } from "./level-schema";
import type {
  CourseBounds,
  CourseModel,
  CourseOverrides,
  SurfaceKey,
  ThemeId,
  Tree,
  TreeType,
  Vec2,
} from "./types";
import { createRng, DEG, distToSegment, lerp, smoothstep } from "./utils";

const T = TERRAIN;

/**
 * 风的方位角与风速 → 世界坐标下的风速向量。
 * 方位角与航向角同约定（0 = -Z，90 = +X），指向风吹去的方向。
 */
export function windVector(wind: WindDef): Vec2 {
  // 无风必须精确为 0：飞行积分要能与加风之前逐位一致
  if (wind.speed === 0) return { x: 0, z: 0 };
  const a = wind.dirDeg * DEG;
  return { x: Math.sin(a) * wind.speed, z: -Math.cos(a) * wind.speed };
}

/** 球场数据模型：纯计算，不依赖 three.js 与 DOM，浏览器与 Bun 共用 */
/* =========================================================
 * 球场数据模型（纯计算，不涉及 three.js）
 * ========================================================= */
export function createModel(def: HoleDef, index: number, overrides?: CourseOverrides): CourseModel {
  const rng = createRng(def.seed);
  const path = def.path;
  const green = def.green;
  const bunkers = def.bunkers;
  const waters = def.waters;
  const waterLevel = T.waterLevel;

  // 起伏相位由种子决定：同一洞每次生成都一样
  const phases = [rng() * 6.283, rng() * 6.283];

  function undulation(x: number, z: number): number {
    let h = 0;
    for (let i = 0; i < T.undulation.length; i++) {
      const u = T.undulation[i];
      const phase = phases[i % phases.length];
      h += u[0] * Math.sin(x * u[1] + phase) * Math.cos(z * u[2] + phase * 0.7);
    }
    return h;
  }

  const teeH = undulation(def.tee.x, def.tee.z);
  const greenH = undulation(green.x, green.z);

  // 地形包围盒：可打区域 + 外围缓冲
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < path.length; i++) {
    minX = Math.min(minX, path[i].x);
    maxX = Math.max(maxX, path[i].x);
    minZ = Math.min(minZ, path[i].z);
    maxZ = Math.max(maxZ, path[i].z);
  }
  const margin = def.roughWidth + T.margin;
  const bounds: CourseBounds = {
    minX: minX - margin,
    maxX: maxX + margin,
    minZ: minZ - margin,
    maxZ: maxZ + margin,
  };

  /** 到球道中线折线的距离：决定球道 / 长草 / 出界 */
  function distToPath(x: number, z: number): number {
    let best = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const d = distToSegment(x, z, a.x, a.z, b.x, b.z);
      if (d < best) best = d;
    }
    return best;
  }

  /** 地面高度 */
  function heightAt(x: number, z: number): number {
    let h = undulation(x, z);

    // 发球台压平
    const dTee = Math.hypot(x - def.tee.x, z - def.tee.z);
    if (dTee < T.teeFlatRadius + T.teeBlend) {
      h = lerp(teeH, h, smoothstep(T.teeFlatRadius, T.teeFlatRadius + T.teeBlend, dTee));
    }

    // 果岭压平，并叠加一个可控的坡度（推杆时的"线路"就来自这里）
    const dGreen = Math.hypot(x - green.x, z - green.z);
    if (dGreen < green.r + T.greenBlend) {
      const mask = 1 - smoothstep(green.r - 0.5, green.r + T.greenBlend, dGreen);
      const tilt = (x - green.x) * green.slopeX + (z - green.z) * green.slopeZ;
      h = lerp(h, greenH + tilt, mask);
    }

    // 沙坑下凹
    for (let i = 0; i < bunkers.length; i++) {
      const b = bunkers[i];
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < b.r) h -= T.sandDepth * (1 - smoothstep(b.r * 0.45, b.r, d));
    }

    // 水池：周围压平到 0，池底深挖
    for (let i = 0; i < waters.length; i++) {
      const w = waters[i];
      const d = Math.hypot(x - w.x, z - w.z);
      if (d < w.r * T.waterFlatten) {
        const flat = 1 - smoothstep(w.r * 0.95, w.r * T.waterFlatten, d);
        h = lerp(h, 0, flat);
        if (d < w.r) h -= T.waterDepth * (1 - smoothstep(w.r * 0.5, w.r, d));
      }
    }

    // 地形边缘下沉，与外围大地面衔接
    const edge = Math.min(x - bounds.minX, bounds.maxX - x, z - bounds.minZ, bounds.maxZ - z);
    if (edge < T.edgeBlend) h = lerp(T.edgeY, h, smoothstep(0, T.edgeBlend, edge));

    return h;
  }

  /** 地面类型：'ob' | 'green' | 'sand' | 'water' | 'fairway' | 'rough' */
  function surfaceAt(x: number, z: number): SurfaceKey {
    const d = distToPath(x, z);
    if (d > def.roughWidth) return "ob";
    if (Math.hypot(x - green.x, z - green.z) <= green.r) return "green";
    for (let i = 0; i < bunkers.length; i++) {
      const b = bunkers[i];
      if (Math.hypot(x - b.x, z - b.z) <= b.r) return "sand";
    }
    if (waters.length && heightAt(x, z) < waterLevel) {
      if (!def.waterStrict) return "water";
      // 严格水面：只认关卡声明的水池，低洼的球道与长草不再被当成水
      for (let i = 0; i < waters.length; i++) {
        const w = waters[i];
        if (Math.hypot(x - w.x, z - w.z) <= w.r) return "water";
      }
    }
    if (d <= def.fairwayWidth) return "fairway";
    return "rough";
  }

  // 坡度（有限差分）。返回的对象是复用的，调用方需立即读取。
  const grad: Vec2 = { x: 0, z: 0 };
  function gradientAt(x: number, z: number): Vec2 {
    const e = 0.25;
    grad.x = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    grad.z = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    return grad;
  }

  /* ---------- 树木：场内障碍树 + 场外森林带 ---------- */
  const trees: Tree[] = [];
  /**
   * 各类型的树参数。cactus 与 rock 没有树冠（canopyR = 0），
   * 因此只走树干圆柱碰撞，physics.ts 不需要为它们加分支。
   */
  function addTree(x: number, z: number, s: number, type: TreeType): void {
    const pine = type === "pine";
    const round = type === "round";
    trees.push({
      x: x,
      z: z,
      s: s,
      type: type,
      trunkR: (pine ? 0.26 : round ? 0.3 : type === "cactus" ? 0.42 : 1.25) * s, // 树干半径（碰撞用）
      trunkH: (pine ? 1.7 : round ? 2.3 : type === "cactus" ? 3.6 : 1.3) * s, // 树干高度
      canopyY: pine ? 4.3 * s : round ? 4.1 * s : 0, // 树冠球心高度
      canopyR: (pine ? 1.75 : round ? 2.2 : 0) * s, // 树冠球半径
      tint: rng(), // 颜色 / 朝向的随机量
    });
  }
  for (let i = 0; i < def.trees.length; i++) {
    const t = def.trees[i];
    addTree(t.x, t.z, t.s || 1, t.type || "round");
  }

  // 本洞的主题：洞自身 → 球场包 → meadow（球场包的主题在 packages/levels 展开时写进洞）
  const theme: ThemeId = def.theme ?? "meadow";

  /**
   * 森林带的树种抽样。meadow 保留 1.0 的表达式与抽样顺序
   * （菜单基线与 parity 依赖森林带逐位一致），其余主题按累计阈值选。
   */
  function sampleTreeType(): TreeType {
    if (theme === "meadow") return rng() < 0.6 ? "pine" : "round";
    const r = rng();
    const mix = TREE_MIX[theme];
    let acc = 0;
    for (let i = 0; i < mix.length; i++) {
      acc += mix[i].p;
      if (r < acc) return mix[i].type;
    }
    return mix[mix.length - 1].type;
  }

  let perimeter = Math.PI * 2 * def.roughWidth;
  for (let i = 0; i < path.length - 1; i++) {
    perimeter += 2 * Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
  }
  const forestTarget = Math.round(perimeter / FOREST.spacing);
  let tries = 0,
    placed = 0;
  while (placed < forestTarget && tries < forestTarget * 40) {
    tries++;
    const x = lerp(bounds.minX + 6, bounds.maxX - 6, rng());
    const z = lerp(bounds.minZ + 6, bounds.maxZ - 6, rng());
    const d = distToPath(x, z);
    if (d < def.roughWidth + FOREST.inner || d > def.roughWidth + FOREST.outer) continue;
    let crowded = false;
    for (let i = 0; i < trees.length; i++) {
      if (Math.hypot(trees[i].x - x, trees[i].z - z) < 3.4) {
        crowded = true;
        break;
      }
    }
    if (crowded) continue;
    // 每棵树两次抽样：先尺寸后类型（顺序固定，改动会连带改变森林带）
    addTree(x, z, 0.85 + rng() * 0.65, sampleTreeType());
    placed++;
  }

  const hole = { x: def.hole.x, z: def.hole.z, y: heightAt(def.hole.x, def.hole.z) };

  // 风：关卡数据优先，可被 overrides 覆盖（每日挑战按种子派生风）
  const wind = overrides?.wind
    ? { x: overrides.wind.x, z: overrides.wind.z }
    : def.wind
      ? windVector(def.wind)
      : { x: 0, z: 0 };

  return {
    def: def,
    index: index,
    bounds: bounds,
    waterLevel: waterLevel,
    wind: wind,
    trees: trees,
    green: green,
    tee: { x: def.tee.x, z: def.tee.z, y: teeH },
    hole: hole,
    heightAt: heightAt,
    surfaceAt: surfaceAt,
    gradientAt: gradientAt,
    distToPath: distToPath,
  };
}
