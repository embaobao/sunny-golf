import type { PostMode } from "./render-pipeline";

/* =========================================================
 * 性能与画质档位的纯逻辑：不碰 DOM、不碰 three，可以在 Bun 里单测
 *   · QUALITY_LADDER    画质档位链：泛光 → 调色 → 直出 → 降分辨率
 *   · createAutoQuality 连续慢帧就降一档；降了没变快就退回上一档并锁定
 *   · parseOverrides    解析地址栏的 ?post= ?scale= ?auto= ?fps=
 *   · initialLevel      按设备能力挑起始档位
 * ========================================================= */

export interface QualityStep {
  readonly post: PostMode;
  /** 像素比系数：1 不降，0.75 / 0.5 为降分辨率 */
  readonly scale: number;
  /** 特效预算（0..1）：粒子数量、速度线条数、风粒子数、彩带片数都乘它 */
  readonly fx: number;
  /** 实时阴影：只有「高」档开，且只在对局中开（菜单永远关） */
  readonly shadows: boolean;
  /** 点缀物密度（0..1）：草丛、花与灌木的实例数乘它 */
  readonly decor: number;
}

export const QUALITY_LADDER: readonly QualityStep[] = [
  { post: "bloom", scale: 1, fx: 1, shadows: false, decor: 1 },
  { post: "grade", scale: 1, fx: 1, shadows: false, decor: 1 },
  { post: "off", scale: 1, fx: 0.8, shadows: false, decor: 1 },
  { post: "off", scale: 0.75, fx: 0.6, shadows: false, decor: 1 },
  { post: "off", scale: 0.5, fx: 0.4, shadows: false, decor: 1 },
];

/**
 * 按 post 与 scale 找一档画质（地址栏覆盖参数时用）。
 * 找不到完全匹配的一档时（例如 grade 配 0.75 的分辨率），保留覆盖参数里的 post 与 scale，
 * 特效预算取同 post 满分辨率那一档的预算再乘以分辨率系数。
 */
export function findStep(post: PostMode, scale: number): QualityStep {
  let fallback: QualityStep | null = null;
  for (let i = 0; i < QUALITY_LADDER.length; i++) {
    const step = QUALITY_LADDER[i];
    if (step.post === post && step.scale === scale) return step;
    if (step.post === post && fallback === null) fallback = step;
  }
  const base = fallback ?? QUALITY_LADDER[0];
  const s = scale > 0 ? (scale < 1 ? scale : 1) : 1;
  return { post: post, scale: scale, fx: base.fx * s, shadows: base.shadows, decor: base.decor };
}

/* =========================================================
 * 画质档位：设置里选的「自动 / 高 / 中 / 低」
 *   · 自动：沿用上面的降档链（QUALITY_LADDER + createAutoQuality）
 *   · 高：   泛光 + 实时阴影（只在对局中）+ 满配点缀与粒子
 *   · 中：   调色 + 标准点缀
 *   · 低：   直出 ×0.75 + 稀疏点缀
 *   地址栏的 ?post= ?scale= ?auto= ?fps= 仍然优先于设置里的档位。
 * ========================================================= */

/** 画质档位 */
export type QualityTier = "auto" | "high" | "medium" | "low";

/** 全部档位（顺序与设置里的显示顺序一致） */
export const QUALITY_TIERS: readonly QualityTier[] = ["auto", "high", "medium", "low"];

/** 手动档位对应的渲染设置 */
export const TIER_STEPS: Readonly<Record<Exclude<QualityTier, "auto">, QualityStep>> = {
  high: { post: "bloom", scale: 1, fx: 1, shadows: true, decor: 1 },
  medium: { post: "grade", scale: 1, fx: 1, shadows: false, decor: 1 },
  low: { post: "off", scale: 0.75, fx: 0.6, shadows: false, decor: 0.5 },
};

/** 档位名（设置与界面用） */
export const TIER_LABELS: Readonly<Record<QualityTier, string>> = {
  auto: "自动",
  high: "高",
  medium: "中",
  low: "低",
};

/** 解析档位名；不是已知档位时返回 null（设置里旧档没有这个字段时用默认值） */
export function parseTier(value: unknown): QualityTier | null {
  for (let i = 0; i < QUALITY_TIERS.length; i++) {
    if (QUALITY_TIERS[i] === value) return QUALITY_TIERS[i];
  }
  return null;
}
export interface AutoQualityOptions {
  /** 慢帧阈值（毫秒）。22 ms ≈ 45 fps */
  slowMs?: number;
  /** 连续多少个慢帧后降一档 */
  slowRun?: number;
  /** 超过这个时长的帧（切后台、卡顿）不计入 */
  ignoreMs?: number;
  /** 降档后至少观察多少帧，再判断有没有变快 */
  cooldownFrames?: number;
  /** 帧时间统计窗口（帧） */
  windowFrames?: number;
  /** 降档后平均帧时间至少要降到原来的这个比例，否则视为"降了也没用" */
  minGain?: number;
}

export interface FrameStats {
  /** 窗口内平均帧时间（毫秒） */
  frameMs: number;
  /** 窗口内平均帧率 */
  fps: number;
  /** 当前连续慢帧数 */
  slowRun: number;
  /** 窗口内样本数 */
  samples: number;
}

export interface AutoQuality {
  /** 记录一帧；返回要切换到的档位，null 表示保持不变 */
  push(frameMs: number): QualityStep | null;
  readonly level: number;
  /** 已锁定：不再自动降档 */
  readonly locked: boolean;
  stats(): FrameStats;
  reset(): void;
}

const DEFAULTS = {
  slowMs: 22,
  slowRun: 90,
  ignoreMs: 250,
  cooldownFrames: 240,
  windowFrames: 60,
  minGain: 0.92,
};

function clampLevel(level: number): number {
  return Math.min(QUALITY_LADDER.length - 1, Math.max(0, Math.floor(level)));
}

export function createAutoQuality(
  startLevel: number,
  options: AutoQualityOptions = {},
): AutoQuality {
  const slowMs = options.slowMs ?? DEFAULTS.slowMs;
  const slowRun = options.slowRun ?? DEFAULTS.slowRun;
  const ignoreMs = options.ignoreMs ?? DEFAULTS.ignoreMs;
  const cooldownFrames = options.cooldownFrames ?? DEFAULTS.cooldownFrames;
  const windowFrames = Math.max(1, Math.floor(options.windowFrames ?? DEFAULTS.windowFrames));
  const minGain = options.minGain ?? DEFAULTS.minGain;

  const ring = new Float32Array(windowFrames);
  let count = 0;
  let cursor = 0;
  let level = clampLevel(startLevel);
  let slow = 0;
  let cooldown = 0;
  let pending = false;
  let before = 0;
  let locked = false;

  function mean(): number {
    if (count === 0) return 0;
    let sum = 0;
    for (let i = 0; i < count; i++) sum += ring[i];
    return sum / count;
  }

  function push(frameMs: number): QualityStep | null {
    // 非正数（重复的时间戳）与超长帧（切后台、卡顿）不参与统计
    if (!(frameMs > 0) || frameMs > ignoreMs) return null;
    ring[cursor] = frameMs;
    cursor = (cursor + 1) % windowFrames;
    if (count < windowFrames) count++;

    if (locked) return null;

    if (cooldown > 0) {
      cooldown--;
      if (cooldown === 0 && pending) {
        pending = false;
        // 降了一档却没明显变快：瓶颈不在画质（CPU 或帧率上限），退回上一档并停止自动降档
        if (mean() > before * minGain) {
          level = Math.max(0, level - 1);
          locked = true;
          return QUALITY_LADDER[level];
        }
      }
      return null;
    }

    if (frameMs > slowMs) {
      slow++;
      if (slow >= slowRun) {
        slow = 0;
        if (level + 1 >= QUALITY_LADDER.length) {
          locked = true;
          return null;
        }
        before = mean();
        level++;
        cooldown = cooldownFrames;
        pending = true;
        return QUALITY_LADDER[level];
      }
    } else {
      slow = 0;
    }
    return null;
  }

  function stats(): FrameStats {
    const frameMs = mean();
    return {
      frameMs: frameMs,
      fps: frameMs > 0 ? 1000 / frameMs : 0,
      slowRun: slow,
      samples: count,
    };
  }

  function reset(): void {
    count = 0;
    cursor = 0;
    slow = 0;
    cooldown = 0;
    pending = false;
  }

  return {
    push: push,
    stats: stats,
    reset: reset,
    get level(): number {
      return level;
    },
    get locked(): boolean {
      return locked;
    },
  };
}

export interface QualityOverrides {
  /** 强制后期模式（指定后关闭自动降档） */
  post?: PostMode;
  /** 强制像素比系数（指定后关闭自动降档） */
  scale?: number;
  /** 是否允许自动降档 */
  auto: boolean;
  /** 是否显示帧率浮层 */
  fps: boolean;
}

export function parseOverrides(search: string): QualityOverrides {
  const params = new URLSearchParams(search);
  const out: QualityOverrides = {
    auto: params.get("auto") !== "0",
    fps: params.get("fps") === "1",
  };
  const post = params.get("post");
  if (post === "off" || post === "grade" || post === "bloom") out.post = post;
  if (params.has("scale")) {
    const scale = Number(params.get("scale"));
    if (Number.isFinite(scale) && scale >= 0.5 && scale <= 1) out.scale = scale;
  }
  if (out.post !== undefined || out.scale !== undefined) out.auto = false;
  return out;
}

export interface QualityEnv {
  /** 设备内存（GB）；浏览器不提供时为 undefined */
  deviceMemory?: number;
  hardwareConcurrency?: number;
  /** 以触屏为主的移动设备 */
  mobile: boolean;
}

/** 起始档位：低端机直出，移动端调色，桌面端够强才开泛光 */
export function initialLevel(env: QualityEnv): number {
  const memory = env.deviceMemory ?? 8;
  const cores = env.hardwareConcurrency ?? 8;
  if (memory <= 2 || cores <= 2) return 2;
  if (env.mobile) return 1;
  return memory >= 8 || cores >= 8 ? 0 : 1;
}
