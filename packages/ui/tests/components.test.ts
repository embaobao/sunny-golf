import "./setup";
import { describe, expect, test } from "bun:test";
import {
  createBadge,
  createButton,
  createDialog,
  createGlassCard,
  createIconButton,
  createKbd,
  createPanel,
  createPanelActions,
  createPanelKicker,
  createPanelTitle,
  createProgress,
  createScreen,
  createSlider,
  createSwitch,
  createTabs,
  icon,
} from "../src/index";

describe("Button", () => {
  test("默认是 primary 大号按钮", () => {
    const el = createButton({ label: "开始挥杆" });
    expect(el.tagName).toBe("BUTTON");
    expect(el.type).toBe("button");
    expect(el.textContent).toBe("开始挥杆");
    expect(el.dataset.slot).toBe("button");
    expect(el.dataset.variant).toBe("primary");
    expect(el.className).toContain("shadow-cta");
  });

  test("变体、尺寸与附加类名", () => {
    const ghost = createButton({ label: "x", variant: "ghost", size: "md", className: "w-full" });
    expect(ghost.dataset.variant).toBe("ghost");
    expect(ghost.className).toContain("w-full");
    expect(ghost.className).not.toContain("shadow-cta");
  });

  test("点击回调与禁用属性", () => {
    let clicks = 0;
    const el = createButton({
      label: "x",
      onClick: () => {
        clicks++;
      },
    });
    el.click();
    expect(clicks).toBe(1);
    expect(createButton({ label: "x", disabled: true }).hasAttribute("disabled")).toBe(true);
  });
});

describe("IconButton", () => {
  test("图标、小字与无障碍名称", () => {
    const el = createIconButton({ icon: icon("pause"), label: "暂停" });
    expect(el.getAttribute("aria-label")).toBe("暂停");
    expect(el.querySelector("svg")).not.toBeNull();
    expect(el.querySelector("span")?.textContent).toBe("暂停");
    expect(el.className).toContain("glass");
  });
});

describe("Screen", () => {
  test("默认关闭：不可见、inert、aria-hidden", () => {
    const screen = createScreen({ titleId: "t" });
    expect(screen.el.dataset.open).toBe("false");
    expect(screen.el.getAttribute("aria-hidden")).toBe("true");
    expect(screen.el.className).toContain("invisible");
    expect(screen.el.inert).toBe(true);
  });

  test("打开与关闭切换状态", () => {
    const screen = createScreen({ titleId: "t", tone: "clear" });
    screen.setOpen(true);
    expect(screen.el.dataset.open).toBe("true");
    expect(screen.el.className).toContain("visible");
    expect(screen.el.className).toContain("opacity-100");
    expect(screen.el.hasAttribute("aria-hidden")).toBe(false);
    expect(screen.el.getAttribute("aria-modal")).toBe("true");
    expect(screen.el.inert).toBe(false);
    screen.setOpen(false);
    expect(screen.el.dataset.open).toBe("false");
    expect(screen.el.className).toContain("invisible");
    expect(screen.el.getAttribute("aria-hidden")).toBe("true");
  });

  test("打开时聚焦主按钮", () => {
    const button = createButton({ label: "确定" });
    const screen = createScreen({ titleId: "t" });
    screen.el.appendChild(button);
    // 焦点只能落在已连接（挂到文档里）的元素上
    document.body.appendChild(screen.el);
    screen.setPrimaryButton(button);
    screen.setOpen(true);
    expect(document.activeElement).toBe(button);
  });
});

describe("Panel", () => {
  test("面板与文字部件", () => {
    const panel = createPanel({
      children: [
        createPanelKicker("PAUSED"),
        createPanelTitle("pause-title", "已暂停"),
        createPanelActions(createButton({ label: "继续比赛" })),
      ],
    });
    expect(panel.dataset.slot).toBe("panel");
    expect(panel.className).toContain("rounded-3xl");
    expect(panel.querySelector("p")?.textContent).toBe("PAUSED");
    expect(panel.querySelector("h2")?.id).toBe("pause-title");
    expect(panel.querySelectorAll("button").length).toBe(1);
  });
});

describe("Progress", () => {
  test("设置进度并夹在 0..1", () => {
    const bar = createProgress({ label: "力度" });
    bar.set(0.7);
    expect(bar.el.getAttribute("aria-valuenow")).toBe("70");
    expect(bar.el.firstElementChild?.getAttribute("style")).toContain("scaleX(0.7)");
    bar.set(2);
    expect(bar.el.getAttribute("aria-valuenow")).toBe("100");
    bar.set(-1);
    expect(bar.el.getAttribute("aria-valuenow")).toBe("0");
  });
});

describe("Badge / Kbd / GlassCard", () => {
  test("徽标色调", () => {
    expect(createBadge("under", "小鸟").className).toContain("bg-sun");
    expect(createBadge("over", "+2").className).toContain("bg-flag/16");
    expect(createBadge("neutral", "标准杆").className).toContain("bg-ink/12");
  });

  test("按键与毛玻璃卡片", () => {
    expect(createKbd("Esc").tagName).toBe("KBD");
    const card = createGlassCard({ className: "p-4", children: ["内容"] });
    expect(card.className).toContain("glass");
    expect(card.className).toContain("p-4");
    expect(card.textContent).toBe("内容");
  });
});

describe("Switch", () => {
  test("点击切换并回调", () => {
    const seen: boolean[] = [];
    const item = createSwitch({ label: "音效", onChange: (value) => seen.push(value) });
    expect(item.el.getAttribute("aria-checked")).toBe("false");
    item.el.click();
    expect(item.el.getAttribute("aria-checked")).toBe("true");
    expect(item.el.dataset.state).toBe("checked");
    item.setChecked(false);
    expect(item.el.getAttribute("aria-checked")).toBe("false");
    expect(seen).toEqual([true]);
  });
});

describe("Slider", () => {
  test("范围输入与回调", () => {
    const seen: number[] = [];
    const slider = createSlider({
      label: "音量",
      min: 0,
      max: 10,
      step: 1,
      value: 3,
      onInput: (value) => seen.push(value),
    });
    expect(slider.el.type).toBe("range");
    slider.el.value = "7";
    slider.el.dispatchEvent(new Event("input"));
    expect(seen).toEqual([7]);
    slider.setValue(2);
    expect(slider.el.value).toBe("2");
  });
});

describe("Tabs", () => {
  test("切换标签页", () => {
    const tabs = createTabs({
      items: [
        { value: "a", label: "甲", content: () => "A" },
        { value: "b", label: "乙", content: () => "B" },
      ],
    });
    const triggers = tabs.el.querySelectorAll('[role="tab"]');
    const panels = tabs.el.querySelectorAll('[role="tabpanel"]');
    expect(triggers.length).toBe(2);
    expect(panels[0]?.hasAttribute("hidden")).toBe(false);
    expect(panels[1]?.hasAttribute("hidden")).toBe(true);
    (triggers[1] as HTMLElement).click();
    expect(panels[0]?.hasAttribute("hidden")).toBe(true);
    expect(panels[1]?.hasAttribute("hidden")).toBe(false);
    expect(triggers[1]?.getAttribute("aria-selected")).toBe("true");
  });
});

describe("Dialog", () => {
  test("创建对话框节点", () => {
    const dialog = createDialog({
      title: "设置",
      description: "说明",
      content: createButton({ label: "确定" }),
    });
    const heading = dialog.el.querySelector("h2");
    expect(dialog.el.tagName).toBe("DIALOG");
    expect(heading?.textContent).toBe("设置");
    expect(dialog.el.getAttribute("aria-labelledby")).toBe(heading?.id ?? "");
  });
});

describe("icon", () => {
  test("生成内联 SVG", () => {
    const el = icon("eye", "size-5");
    expect(el.tagName.toLowerCase()).toBe("svg");
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.getAttribute("class")).toBe("size-5");
    expect(el.querySelectorAll("path").length).toBe(2);
  });
});
