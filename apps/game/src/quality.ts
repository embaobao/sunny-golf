import { Confetti } from "./confetti";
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
  }

  function describe(target: QualityStep): string {
    const post = target.post === "bloom" ? "泛光" : target.post === "grade" ? "调色" : "直出";
    if (target.scale >= 1) return post;
    return post + " · 分辨率 " + Math.round(target.scale * 100) + "%";
  }

  function init(): void {
    overrides = parseOverrides(window.location.search);
    if (overrides.post !== undefined || overrides.scale !== undefined) {
      // 地址栏覆盖：沿用档位链里对应的特效预算
      step = findStep(overrides.post ?? "off", overrides.scale ?? 1);
    } else {
      const level = initialLevel(detectEnv());
      step = QUALITY_LADDER[level];
      if (overrides.auto) auto = createAutoQuality(level);
    }
    apply();
    Perf.init(overrides.fps);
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
