import "./setup";
import { describe, expect, test } from "bun:test";
import { clear, h, setText, svg } from "../src/dom";

describe("h", () => {
  test("创建元素、类名与子节点", () => {
    const el = h("div", { class: "a b" }, "文本", 1, null, false, h("span", null, "子"));
    expect(el.tagName).toBe("DIV");
    expect(el.className).toBe("a b");
    expect(el.childNodes.length).toBe(3);
    expect(el.textContent).toBe("文本1子");
  });

  test("布尔属性与假值", () => {
    const el = h("button", {
      type: "button",
      disabled: true,
      hidden: false,
      "aria-label": undefined,
    });
    expect(el.getAttribute("type")).toBe("button");
    expect(el.hasAttribute("disabled")).toBe(true);
    expect(el.hasAttribute("hidden")).toBe(false);
    expect(el.hasAttribute("aria-label")).toBe(false);
  });

  test("dataset 与 style", () => {
    const el = h("div", {
      dataset: { slot: "card", open: false, tone: undefined },
      style: { color: "red" },
    });
    expect(el.dataset.slot).toBe("card");
    expect(el.hasAttribute("data-open")).toBe(false);
    expect(el.hasAttribute("data-tone")).toBe(false);
    expect(el.style.color).toBe("red");
  });

  test("事件监听", () => {
    let count = 0;
    const el = h("button", {
      on: {
        click: () => {
          count++;
        },
      },
    });
    el.click();
    el.click();
    expect(count).toBe(2);
  });
});

describe("svg", () => {
  test("创建 SVG 命名空间元素", () => {
    const el = svg("svg", { viewBox: "0 0 24 24" }, svg("path", { d: "M0 0" }));
    expect(el.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(el.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(el.firstElementChild?.tagName).toBe("path");
  });
});

describe("clear / setText", () => {
  test("clear 清空子节点但保留元素", () => {
    const el = h("div", null, h("span"), "x");
    clear(el);
    expect(el.childNodes.length).toBe(0);
  });

  test("setText 写入文本", () => {
    const el = h("p");
    setText(el, "你好");
    expect(el.textContent).toBe("你好");
  });
});
