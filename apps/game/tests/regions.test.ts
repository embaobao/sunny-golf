import { describe, expect, test } from "bun:test";
import { HOLES } from "@sunny-golf/levels";
import {
  nextRegion,
  REGION_COUNT,
  REGIONS,
  regionAt,
  regionById,
  TOTAL_HOLES,
} from "../src/regions";

/* =========================================================
 * 地区清单的纯函数单测
 *     · 地区从关卡包展开：六个地区各三洞，起始下标首尾相接
 *     · 地区卡的色块取自主题调色板：色值只在主题里写一份
 * ========================================================= */

describe("地区清单", () => {
  test("地区数与洞数从关卡数据来", () => {
    expect(REGION_COUNT).toBe(6);
    expect(TOTAL_HOLES).toBe(18);
    expect(REGIONS.map((r) => r.holeCount)).toEqual([3, 3, 3, 3, 3, 3]);
  });

  test("起始下标首尾相接，最后一个地区正好到最后一洞", () => {
    expect(REGIONS.map((r) => r.startHole)).toEqual([0, 3, 6, 9, 12, 15]);
    const last = REGIONS[REGIONS.length - 1];
    expect(last.startHole + last.holeCount).toBe(HOLES.length);
  });

  test("按巡回下标取地区", () => {
    expect(regionAt(0).id).toBe("morning-bay");
    expect(regionAt(2).id).toBe("morning-bay");
    expect(regionAt(3).id).toBe("pine-bend");
    expect(regionAt(9).id).toBe("desert-canyon");
    expect(regionAt(17).id).toBe("snow-peak");
  });

  test("按 id 取地区与下一个地区", () => {
    expect(regionById("sakura-court")?.name).toBe("樱花庭院");
    expect(regionById("没有这个地区")).toBeUndefined();
    expect(nextRegion("morning-bay")?.id).toBe("pine-bend");
    expect(nextRegion("snow-peak")).toBeUndefined();
  });

  test("地区卡的色块与主题调色板一致", () => {
    expect(REGIONS.map((r) => r.color)).toEqual([
      "#63c44b",
      "#63c44b",
      "#63c44b",
      "#d6b06a",
      "#ff5f8f",
      "#c2d9f2",
    ]);
  });
});
