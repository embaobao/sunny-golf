import { describe, expect, test } from "bun:test";
import { Haptics, type VibrateFn } from "../src/haptics";

/** 记录收到的振动图案 */
interface Recorder {
  calls: (number | readonly number[])[];
  fn: VibrateFn;
}

function recorder(): Recorder {
  const calls: (number | readonly number[])[] = [];
  return {
    calls,
    fn: (pattern) => {
      calls.push(pattern);
      return true;
    },
  };
}

/** 等待同类别的最小间隔（30 毫秒）过去 */
async function waitGap(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 35));
}

const nav = globalThis.navigator as unknown as { vibrate?: unknown };

describe("Haptics", () => {
  test("注入振动实现后认为支持，撤掉后回到 navigator 的能力", () => {
    const rec = recorder();
    Haptics.setVibrate(rec.fn);
    expect(Haptics.supported).toBe(true);
    Haptics.setVibrate(null);
    expect(Haptics.supported).toBe(typeof nav.vibrate === "function");
  });

  test("关闭振动时不调用，开启后恢复", async () => {
    const rec = recorder();
    Haptics.setVibrate(rec.fn);
    Haptics.setEnabled(true);
    await waitGap();
    Haptics.setEnabled(false);
    expect(Haptics.enabled).toBe(false);
    Haptics.play("ob");
    expect(rec.calls.length).toBe(0);
    Haptics.setEnabled(true);
    expect(Haptics.enabled).toBe(true);
    Haptics.play("ob");
    expect(rec.calls.length).toBe(1);
  });

  test("各类别的时长符合设计", async () => {
    const rec = recorder();
    Haptics.setVibrate(rec.fn);
    Haptics.setEnabled(true);
    await waitGap();
    Haptics.play("tick");
    Haptics.play("hit", 0);
    await waitGap();
    Haptics.play("hit", 1);
    Haptics.play("putt");
    Haptics.play("tree");
    Haptics.play("water");
    expect(rec.calls).toEqual([6, 10, 26, 9, 14, 110]);
  });

  test("进洞用静态节奏 28 / 60 / 28 / 60 / 70", async () => {
    const rec = recorder();
    Haptics.setVibrate(rec.fn);
    await waitGap();
    Haptics.play("holed");
    expect(rec.calls.length).toBe(1);
    expect(rec.calls[0]).toEqual([28, 60, 28, 60, 70]);
  });

  test("同一类别 30 毫秒内只振动一次", async () => {
    const rec = recorder();
    Haptics.setVibrate(rec.fn);
    await waitGap();
    Haptics.play("land", 1);
    Haptics.play("land", 1);
    Haptics.play("land", 1);
    expect(rec.calls.length).toBe(1);
    await waitGap();
    Haptics.play("land", 1);
    expect(rec.calls.length).toBe(2);
  });

  test("力度太轻的落地不振动", async () => {
    const rec = recorder();
    Haptics.setVibrate(rec.fn);
    await waitGap();
    Haptics.play("land", 0.2);
    expect(rec.calls.length).toBe(0);
  });

  test("设备不支持振动时不调用", async () => {
    const rec = recorder();
    const original = nav.vibrate;
    nav.vibrate = rec.fn;
    try {
      Haptics.setVibrate(null);
      expect(Haptics.supported).toBe(true);
      await waitGap();
      Haptics.play("tree");
      expect(rec.calls.length).toBe(1);

      // 模拟不支持：navigator 上没有可用的 vibrate
      nav.vibrate = undefined;
      Haptics.setVibrate(null); // 让能力探测重新做一次
      expect(Haptics.supported).toBe(false);
      await waitGap();
      Haptics.play("tree");
      expect(rec.calls.length).toBe(1); // 没有新的调用
    } finally {
      if (original === undefined) delete nav.vibrate;
      else nav.vibrate = original;
      Haptics.setVibrate(null);
    }
  });
});
