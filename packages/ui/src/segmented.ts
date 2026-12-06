import { cn } from "./cn";
import { h } from "./dom";

/** 分段控件里的一个选项 */
export interface SegmentedOption {
  value: string;
  label: string;
  /** 无障碍名称（默认用显示的文字） */
  ariaLabel?: string;
}

export interface SegmentedOptions {
  options: SegmentedOption[];
  /** 初始选中的值 */
  value?: string;
  /** 分组的无障碍名称 */
  label?: string;
  onChange?: (value: string) => void;
  className?: string;
}

export interface SegmentedHandle {
  el: HTMLDivElement;
  setValue(value: string): void;
}

/**
 * 分段控件：原生 button + role="radio"。
 * 触控目标不小于 44px，选项等宽平分（flex-1）。
 */
export function createSegmented({
  options,
  value,
  label,
  onChange,
  className,
}: SegmentedOptions): SegmentedHandle {
  const buttons = new Map<string, HTMLButtonElement>();
  const el = h("div", {
    role: "radiogroup",
    "aria-label": label,
    class: cn(
      "inline-flex items-center gap-1 rounded-xl border border-glass-line bg-white/35 p-0.5",
      className,
    ),
    dataset: { slot: "segmented" },
  });

  for (const option of options) {
    const btn = h(
      "button",
      {
        type: "button",
        role: "radio",
        "aria-checked": "false",
        "aria-label": option.ariaLabel ?? option.label,
        class:
          "min-h-[44px] min-w-[44px] flex-1 cursor-pointer rounded-lg border-0 bg-transparent px-2 " +
          "text-[13px] leading-[1.2] font-extrabold text-ink-soft transition-[background-color,color] " +
          "outline-none hover:bg-white/30 focus-visible:ring-3 focus-visible:ring-white/80 " +
          "data-[state=active]:bg-ink data-[state=active]:text-cream data-[state=active]:shadow-ink",
        dataset: { slot: "segmented-option", value: option.value, state: "inactive" },
        on: {
          click: () => {
            setValue(option.value);
            onChange?.(option.value);
          },
        },
      },
      option.label,
    );
    buttons.set(option.value, btn);
    el.appendChild(btn);
  }

  function setValue(next: string): void {
    for (const [key, btn] of buttons) {
      const active = key === next;
      btn.setAttribute("aria-checked", String(active));
      btn.dataset.state = active ? "active" : "inactive";
    }
  }

  setValue(value ?? options[0]?.value ?? "");
  return { el, setValue };
}
