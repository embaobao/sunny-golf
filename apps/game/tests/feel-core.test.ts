import { describe, expect, test } from "bun:test";
import { hapticDuration, vibrateSupported } from "../src/feel-core";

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
