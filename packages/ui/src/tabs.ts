import { type Child, h } from "./dom";

export interface TabItem {
  value: string;
  label: string;
  /** 面板内容；首次切换到该标签时才创建 */
  content: () => Child;
}

export interface TabsOptions {
  items: TabItem[];
  value?: string;
  onChange?: (value: string) => void;
}

export interface TabsHandle {
  el: HTMLDivElement;
  setValue(value: string): void;
}

let sequence = 0;

/** 标签页：原生 button + role="tab" */
export function createTabs({
  items,
  value = items[0]?.value ?? "",
  onChange,
}: TabsOptions): TabsHandle {
  const id = ++sequence;
  const triggers = new Map<string, HTMLButtonElement>();
  const panels = new Map<string, HTMLElement>();
  const list = h("div", {
    role: "tablist",
    class: "glass inline-flex gap-1 rounded-2xl p-1",
    dataset: { slot: "tabs-list" },
  });
  const body = h("div", { class: "mt-3" });
  const el = h("div", { dataset: { slot: "tabs" } }, list, body);

  for (const item of items) {
    const trigger = h(
      "button",
      {
        type: "button",
        role: "tab",
        id: "tab-" + id + "-" + item.value,
        "aria-controls": "panel-" + id + "-" + item.value,
        "aria-selected": "false",
        class:
          "min-h-[40px] cursor-pointer rounded-xl border-0 bg-transparent px-4 py-1.5 text-[14px] font-extrabold text-ink-soft " +
          "transition-[background-color,color] outline-none hover:bg-white/30 focus-visible:ring-3 focus-visible:ring-white/80 " +
          "data-[state=active]:bg-ink data-[state=active]:text-cream data-[state=active]:shadow-ink",
        dataset: { slot: "tabs-trigger", state: "inactive" },
        on: {
          click: () => {
            setValue(item.value);
            onChange?.(item.value);
          },
        },
      },
      item.label,
    );
    const panel = h("div", {
      role: "tabpanel",
      id: "panel-" + id + "-" + item.value,
      "aria-labelledby": "tab-" + id + "-" + item.value,
      class: "outline-none",
      dataset: { slot: "tabs-content" },
      hidden: true,
    });
    triggers.set(item.value, trigger);
    panels.set(item.value, panel);
    list.appendChild(trigger);
    body.appendChild(panel);
  }

  function setValue(next: string): void {
    for (const [key, trigger] of triggers) {
      const active = key === next;
      trigger.setAttribute("aria-selected", String(active));
      trigger.dataset.state = active ? "active" : "inactive";
    }
    for (const [key, panel] of panels) {
      const active = key === next;
      const content = items.find((item) => item.value === key)?.content();
      if (
        active &&
        !panel.firstChild &&
        content !== null &&
        content !== undefined &&
        content !== false
      ) {
        panel.appendChild(
          typeof content === "object" ? content : document.createTextNode(String(content)),
        );
      }
      panel.hidden = !active;
    }
  }

  setValue(value);
  return { el, setValue };
}
