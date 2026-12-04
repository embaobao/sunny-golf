import { describe, expect, test } from "bun:test";
import {
  backswingAngle,
  easeInSwing,
  easeOutSwing,
  followThroughAngle,
  hapticDuration,
  hitStopDuration,
  pullBack,
  pullFov,
  pullHeight,
  slowmoTarget,
  swingDownDuration,
  traumaForHit,
  vibrateSupported,
} from "../src/feel-core";

describe("hapticDuration", () => {
  test("刻度固定 6 毫秒", () => {
    expect(hapticDuration("tick", 0)).toBe(6);
    expect(hapticDuration("tick", 0.5)).toBe(6);
    expect(hapticDuration("tick", 1)).toBe(6);
  });

  test("击球 10–26 毫秒，随力度线性增长", () => {
    expect(hapticDuration("hit", 0)).toBe(10);
    expect(hapticDuration("hit", 0.5)).toBe(18);
    expect(hapticDuration("hit", 1)).toBe(26);
  });

  test("推杆固定 9 毫秒", () => {
    expect(hapticDuration("putt", 0.2)).toBe(9);
    expect(hapticDuration("putt", 1)).toBe(9);
  });

  test("落地 6–14 毫秒，力度太轻不振动", () => {
    expect(hapticDuration("land", 0)).toBe(0);
    expect(hapticDuration("land", 0.24)).toBe(0);
    expect(hapticDuration("land", 0.25)).toBe(8);
    expect(hapticDuration("land", 1)).toBe(14);
  });

  test("撞树 14、落水 110、出界 150 毫秒", () => {
    expect(hapticDuration("tree", 0)).toBe(14);
    expect(hapticDuration("tree", 1)).toBe(14);
    expect(hapticDuration("water", 0)).toBe(110);
    expect(hapticDuration("ob", 1)).toBe(150);
  });

  test("进洞不在这里算时长：它用静态节奏", () => {
    expect(hapticDuration("holed", 0)).toBe(0);
    expect(hapticDuration("holed", 1)).toBe(0);
  });

  test("力度夹到 0..1", () => {
    expect(hapticDuration("hit", -3)).toBe(10);
    expect(hapticDuration("hit", 5)).toBe(26);
    expect(hapticDuration("land", -1)).toBe(0);
  });
});

describe("vibrateSupported", () => {
  test("有 vibrate 函数才算支持", () => {
    expect(vibrateSupported({ vibrate: () => true })).toBe(true);
    expect(vibrateSupported({ vibrate: undefined })).toBe(false);
    expect(vibrateSupported({ vibrate: 1 })).toBe(false);
    expect(vibrateSupported({})).toBe(false);
    expect(vibrateSupported(undefined)).toBe(false);
  });
});

describe("backswingAngle", () => {
  test("高抛杆：lerp(20°,125°,power^0.8)", () => {
    expect(backswingAngle(0, false)).toBeCloseTo(0.34906585, 6); // 20°
    expect(backswingAngle(1, false)).toBeCloseTo(2.18166156, 6); // 125°
    expect(backswingAngle(0.5, false)).toBeCloseTo(1.40161569, 6); // 80.3067°
    expect(backswingAngle(0.25, false)).toBeLessThan(backswingAngle(0.75, false));
  });

  test("推杆：lerp(6°,28°,power)", () => {
    expect(backswingAngle(0, true)).toBeCloseTo(0.10471976, 6); // 6°
    expect(backswingAngle(1, true)).toBeCloseTo(0.48869219, 6); // 28°
    expect(backswingAngle(0.5, true)).toBeCloseTo(0.29670597, 6); // 17°
  });

  test("力度夹到 0..1", () => {
    expect(backswingAngle(-1, false)).toBe(backswingAngle(0, false));
    expect(backswingAngle(5, false)).toBe(backswingAngle(1, false));
  });
});

describe("followThroughAngle", () => {
  test("后拉角的 0.6 倍（推杆 0.35 倍）", () => {
    expect(followThroughAngle(1, false)).toBeCloseTo(1.30899694, 6); // 75°
    expect(followThroughAngle(0.5, false)).toBeCloseTo(0.84096942, 6);
    expect(followThroughAngle(1, true)).toBeCloseTo(0.17104227, 6); // 9.8°
    expect(followThroughAngle(0, false)).toBeCloseTo(0.20943951, 6); // 12°（后拉角最小 20°）
  });
});

describe("swingDownDuration", () => {
  test("lerp(0.020,0.036,power)；推杆固定 0.020", () => {
    expect(swingDownDuration(0, false)).toBe(0.02);
    expect(swingDownDuration(1, false)).toBe(0.036);
    expect(swingDownDuration(0.5, false)).toBeCloseTo(0.028, 10);
    expect(swingDownDuration(0.7, true)).toBe(0.02);
  });
});

describe("hitStopDuration", () => {
  test("lerp(0.030,0.065,power)；推杆固定 0.030", () => {
    expect(hitStopDuration(0, false)).toBe(0.03);
    expect(hitStopDuration(1, false)).toBe(0.065);
    expect(hitStopDuration(0.5, false)).toBeCloseTo(0.0475, 10);
    expect(hitStopDuration(1, true)).toBe(0.03);
  });
});

describe("easeInSwing / easeOutSwing", () => {
  test("下挥加速：起点 0、终点 1、中点 0.25", () => {
    expect(easeInSwing(0)).toBe(0);
    expect(easeInSwing(1)).toBe(1);
    expect(easeInSwing(0.5)).toBeCloseTo(0.25, 10);
    expect(easeInSwing(0.25)).toBeLessThan(easeInSwing(0.75));
  });

  test("随挥减速：起点 0、终点 1、中点 0.75", () => {
    expect(easeOutSwing(0)).toBe(0);
    expect(easeOutSwing(1)).toBe(1);
    expect(easeOutSwing(0.5)).toBeCloseTo(0.75, 10);
    // 前半段涨得快、后半段涨得慢（与下摆的加速相反）
    expect(easeOutSwing(0.5) - easeOutSwing(0)).toBeGreaterThan(
      easeOutSwing(1) - easeOutSwing(0.5),
    );
    expect(easeInSwing(0.5) - easeInSwing(0)).toBeLessThan(easeInSwing(1) - easeInSwing(0.5));
  });

  test("越界夹到 0..1", () => {
    expect(easeInSwing(-1)).toBe(0);
    expect(easeInSwing(2)).toBe(1);
    expect(easeOutSwing(-1)).toBe(0);
    expect(easeOutSwing(2)).toBe(1);
  });
});

describe("pullBack / pullHeight / pullFov", () => {
  test("距离倍率 1..1.2，高度倍率 1..1.1", () => {
    expect(pullBack(0)).toBe(1);
    expect(pullBack(1)).toBeCloseTo(1.2, 10);
    expect(pullBack(0.5)).toBeCloseTo(1.1, 10);
    expect(pullHeight(0)).toBe(1);
    expect(pullHeight(1)).toBeCloseTo(1.1, 10);
    expect(pullHeight(0.5)).toBeCloseTo(1.05, 10);
  });

  test("视场角 = 基础 + 8°·力度", () => {
    expect(pullFov(55, 0)).toBe(55);
    expect(pullFov(55, 1)).toBe(63);
    expect(pullFov(70, 0.5)).toBe(74);
  });
});

describe("traumaForHit", () => {
  test("0.3 + 0.45·力度", () => {
    expect(traumaForHit(0)).toBeCloseTo(0.3, 10);
    expect(traumaForHit(1)).toBeCloseTo(0.75, 10);
    expect(traumaForHit(0.5)).toBeCloseTo(0.525, 10);
    expect(traumaForHit(5)).toBeCloseTo(0.75, 10);
  });
});

describe("slowmoTarget", () => {
  test("果岭上、距洞 < 1.5 m、速度 0.05–5 m/s 且有预算才慢动作", () => {
    expect(slowmoTarget(1, 1, true, 2)).toBe(0.35);
    expect(slowmoTarget(1.49, 0.05, true, 2)).toBe(0.35);
    expect(slowmoTarget(1, 5, true, 2)).toBe(0.35);
    expect(slowmoTarget(1.5, 1, true, 2)).toBe(1); // 1.5 m 不触发
    expect(slowmoTarget(1, 0.04, true, 2)).toBe(1); // 太慢
    expect(slowmoTarget(1, 5.01, true, 2)).toBe(1); // 太快
    expect(slowmoTarget(1, 1, false, 2)).toBe(1); // 不在果岭上
    expect(slowmoTarget(1, 1, true, 0)).toBe(1); // 预算用完
  });
});
