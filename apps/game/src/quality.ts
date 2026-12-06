import { Confetti } from "./confetti";
import { Decor } from "./course/decor";
import { Particles } from "./course/particles";
import { Effects } from "./effects";
import { Perf } from "./perf";
import {
  type AutoQuality,
  createAutoQuality,
  findStep,
  initialLevel,
  parseOverrides,
  QUALITY_LADDER,
  type QualityEnv,
  type QualityOverrides,
  type QualityStep,
  type QualityTier,
  TIER_STEPS,
} from "./perf-core";
import { SceneManager } from "./scene";
import { SpeedLines } from "./speed-lines";
import { Trail } from "./trail";
import { UIManager } from "./ui";
import { Wind } from "./wind";

/* =========================================================
 * Quality —— 画质档位的接线
 *     读取设备能力与地址栏参数 → 初始化渲染管线 → 每帧把帧时间交给
 *     自动降档器 → 降档时提示玩家。判定逻辑全部在 perf-core.ts。
 * ========================================================= */

export function detectEnv(): QualityEnv {
  const nav = window.navigator as Navigator & { deviceMemory?: number };
  const coarse =
    typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const mobile = coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || "");
  return {
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    mobile: mobile,
  };
}

export const Quality = (() => {
  let step: QualityStep = QUALITY_LADDER[2];
  let tier: QualityTier = "auto";
  let auto: AutoQuality | null = null;
  let overrides: QualityOverrides = { auto: false, fps: false };

  function apply(): void {
    SceneManager.setQuality(step.post, step.scale);
    // 特效预算：粒子、速度线、风粒子、彩带都按它缩放
    Effects.setBudget(step.fx);
    Trail.setBudget(step.fx);
    SpeedLines.setBudget(step.fx);
    Confetti.setBudget(step.fx);
    Wind.setBudget(step.fx);
    // 点缀物（草丛、花、灌木）：低画质档位只留稀疏的一部分
    Decor.setBudget(step.decor);
    // 环境粒子：数量乘特效预算
    Particles.setBudget(step.fx);
  }

  function describe(target: QualityStep): string {
    const post = target.post === "bloom" ? "泛光" : target.post === "grade" ? "调色" : "直出";
    if (target.scale >= 1) return post;
    return post + " · 分辨率 " + Math.round(target.scale * 100) + "%";
  }

  /**
   * 初始化。preferred 是设置里选的画质档位（自动 / 高 / 中 / 低）。
   * 地址栏的 ?post= ?scale= ?auto= ?fps= 仍然优先于设置里的档位。
   */
  function init(preferred: QualityTier = "auto"): void {
    overrides = parseOverrides(window.location.search);
    if (overrides.post !== undefined || overrides.scale !== undefined) {
      // 地址栏覆盖：沿用档位链里对应的特效预算
      step = findStep(overrides.post ?? "off", overrides.scale ?? 1);
      tier = "auto";
    } else if (preferred !== "auto") {
      // 设置里选了固定档位
      tier = preferred;
      step = TIER_STEPS[preferred];
    } else {
      tier = "auto";
      const level = initialLevel(detectEnv());
      step = QUALITY_LADDER[level];
      if (overrides.auto) auto = createAutoQuality(level);
    }
    apply();
    Perf.init(overrides.fps);
  }

  /**
   * 切换画质档位（公开 API）。
   * 不写设置：设置由暂停面板调用时另存，截图脚本只调这里，不落盘。
   */
  function setTier(next: QualityTier): void {
    tier = next;
    auto = null;
    if (next === "auto") {
      const level = initialLevel(detectEnv());
      step = QUALITY_LADDER[level];
      if (overrides.auto) auto = createAutoQuality(level);
    } else {
      step = TIER_STEPS[next];
    }
    apply();
  }

  /** 每帧调用：记录帧时间；发生降档时返回 true */
  function frame(frameMs: number): boolean {
    if (!auto) return false;
    const next = auto.push(frameMs);
    if (!next) return false;
    step = next;
    apply();
    UIManager.toast("画质已自动调整", describe(next), "info", 2600);
    return true;
  }

  return {
    init: init,
    frame: frame,
    describe: describe,
    /** 切换画质档位（不写设置） */
    setTier: setTier,
    /** 当前档位（自动 / 高 / 中 / 低） */
    get tier(): QualityTier {
      return tier;
    },
    /** 当前档位是否开实时阴影（只在对局中生效） */
    get shadows(): boolean {
      return step.shadows;
    },
    get step(): QualityStep {
      return step;
    },
    get auto(): boolean {
      return auto !== null && !auto.locked;
    },
    /** 当前档位的特效预算（0..1） */
    get fx(): number {
      return step.fx;
    },
    get overrides(): QualityOverrides {
      return overrides;
    },
  };
})();
