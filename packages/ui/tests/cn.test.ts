import { describe, expect, test } from "bun:test";
import { cn } from "../src/cn";

describe("cn", () => {
  test("忽略假值并拼接", () => {
    expect(cn("a", false && "b", null, undefined, "c")).toBe("a c");
  });
  test("同组后者覆盖前者", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
    expect(cn("rounded-lg", "rounded-3xl")).toBe("rounded-3xl");
  });
  test("自定义阴影名参与互斥", () => {
    expect(cn("shadow-cta", "shadow-none")).toBe("shadow-none");
  });
  test("不同组互不影响", () => {
    expect(cn("px-2", "py-4")).toBe("px-2 py-4");
  });
  test("条件类名", () => {
    expect(cn("btn", { "is-on": true, "is-off": false })).toBe("btn is-on");
  });
});
