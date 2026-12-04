import { h } from "./dom";

export interface SwitchOptions {
  label: string;
  checked?: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}

export interface SwitchHandle {
  el: HTMLButtonElement;
  setChecked(checked: boolean): void;
}

/** 开关：原生 button + role="switch" */
export function createSwitch({
  label,
  checked = false,
  disabled,
  onChange,
}: SwitchOptions): SwitchHandle {
  let state = checked;
  const thumb = h("span", {
    class:
      "block size-6 rounded-full bg-white shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-5",
    dataset: { state: state ? "checked" : "unchecked" },
  });
  const el = h(
    "button",
    {
      type: "button",
      role: "switch",
      class:
        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border border-glass-line bg-white/40 p-0.5 " +
        "transition-colors duration-150 outline-none data-[state=checked]:bg-accent focus-visible:ring-3 focus-visible:ring-white/80 disabled:opacity-45",
      "aria-label": label,
      "aria-checked": String(state),
      disabled,
      dataset: { slot: "switch", state: state ? "checked" : "unchecked" },
      on: {
        click: () => {
          setChecked(!state);
          onChange?.(state);
        },
      },
    },
    thumb,
  );

  function setChecked(next: boolean): void {
    state = next;
    const value = next ? "checked" : "unchecked";
    el.setAttribute("aria-checked", String(next));
    el.dataset.state = value;
    thumb.dataset.state = value;
  }

  return { el, setChecked };
}
