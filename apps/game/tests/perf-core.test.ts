import { describe, expect, test } from "bun:test";
import {
  createAutoQuality,
  findStep,
  initialLevel,
  parseOverrides,
  QUALITY_LADDER,
} from "../src/perf-core";

describe("createAutoQuality", () => {
  test("稳定 60 fps 不降档", () => {
    const q = createAutoQuality(0);
    for (let i = 0; i < 600; i++) expect(q.push(16.7)).toBeNull();
    expect(q.level).toBe(0);
    expect(q.locked).toBe(false);
    expect(q.stats().fps).toBeGreaterThan(59);
    expect(q.stats().fps).toBeLessThan(61);
  });

  test("偶发慢帧不会触发降档", () => {
    const q = createAutoQuality(0);
    for (let i = 0; i < 600; i++) q.push(i % 20 === 0 ? 40 : 16.7);
    expect(q.level).toBe(0);
  });

  test("超长帧（切后台）不计入", () => {
    const q = createAutoQuality(0);
    for (let i = 0; i < 89; i++) expect(q.push(30)).toBeNull();
    expect(q.push(1800)).toBeNull();
    expect(q.push(0)).toBeNull();
    expect(q.level).toBe(0);
    expect(q.push(30)).toEqual(QUALITY_LADDER[1]);
  });

  test("持续慢帧且每降一档都变快时，逐档降到底", () => {
    const q = createAutoQuality(0, { slowMs: 15, cooldownFrames: 20, windowFrames: 20 });
    const cost = [40, 30, 24, 20, 17];
    const seen: number[] = [];
    for (let i = 0; i < 2000; i++) {
      const next = q.push(cost[q.level]);
      if (next) seen.push(q.level);
    }
    expect(seen).toEqual([1, 2, 3, 4]);
    expect(q.level).toBe(4);
    expect(q.locked).toBe(true);
  });

  test("降档后没有变快：退回上一档并锁定", () => {
    const q = createAutoQuality(0, { cooldownFrames: 20, windowFrames: 20 });
    const seen: number[] = [];
    for (let i = 0; i < 600; i++) {
      const next = q.push(33);
      if (next) seen.push(q.level);
    }
    expect(seen).toEqual([1, 0]);
    expect(q.level).toBe(0);
    expect(q.locked).toBe(true);
  });

  test("reset 只清统计，不改档位", () => {
    const q = createAutoQuality(1);
    for (let i = 0; i < 10; i++) q.push(16.7);
    q.reset();
    expect(q.stats().samples).toBe(0);
    expect(q.level).toBe(1);
  });
});

describe("QUALITY_LADDER", () => {
  test("每档都带特效预算 fx", () => {
    expect(QUALITY_LADDER.map((s) => s.fx)).toEqual([1, 1, 0.8, 0.6, 0.4]);
  });

  test("画质越低，特效预算越小", () => {
    for (let i = 1; i < QUALITY_LADDER.length; i++) {
      expect(QUALITY_LADDER[i].fx).toBeLessThanOrEqual(QUALITY_LADDER[i - 1].fx);
    }
  });

  test("findStep 按 post 与 scale 找到对应档位", () => {
    expect(findStep("bloom", 1)).toBe(QUALITY_LADDER[0]);
    expect(findStep("off", 0.75)).toBe(QUALITY_LADDER[3]);
    // 没有完全匹配的一档时：保留覆盖参数里的 post 与 scale，预算按分辨率系数缩放
    const off09 = findStep("off", 0.9);
    expect(off09.post).toBe("off");
    expect(off09.scale).toBe(0.9);
    expect(off09.fx).toBeCloseTo(0.72, 5);
    const grade075 = findStep("grade", 0.75);
    expect(grade075.post).toBe("grade");
    expect(grade075.scale).toBe(0.75);
    expect(grade075.fx).toBeCloseTo(0.75, 5);
  });
});

describe("parseOverrides", () => {
  test("默认开启自动降档，不显示帧率", () => {
    expect(parseOverrides("")).toEqual({ auto: true, fps: false });
  });

  test("识别 post / scale / auto / fps", () => {
    expect(parseOverrides("?post=grade&scale=0.75&fps=1")).toEqual({
      post: "grade",
      scale: 0.75,
      auto: false,
      fps: true,
    });
    expect(parseOverrides("?auto=0").auto).toBe(false);
  });

  test("非法值被忽略", () => {
    expect(parseOverrides("?post=ultra&scale=3&fps=yes")).toEqual({ auto: true, fps: false });
  });
});

describe("initialLevel", () => {
  test("移动端用调色", () => {
    expect(initialLevel({ mobile: true, deviceMemory: 8, hardwareConcurrency: 8 })).toBe(1);
  });

  test("桌面端够强才开泛光", () => {
    expect(initialLevel({ mobile: false, deviceMemory: 8, hardwareConcurrency: 8 })).toBe(0);
    expect(initialLevel({ mobile: false, deviceMemory: 4, hardwareConcurrency: 4 })).toBe(1);
    expect(initialLevel({ mobile: false })).toBe(0);
  });

  test("低端机直接渲染", () => {
    expect(initialLevel({ mobile: true, deviceMemory: 2, hardwareConcurrency: 8 })).toBe(2);
    expect(initialLevel({ mobile: false, deviceMemory: 8, hardwareConcurrency: 2 })).toBe(2);
  });
});
