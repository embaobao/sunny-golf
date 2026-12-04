import { h } from "./dom";

export interface SliderOptions {
  label: string;
  min?: number;
  max?: number;
  step?: number;
  value?: number;
  onInput?: (value: number) => void;
}

export interface SliderHandle {
  el: HTMLInputElement;
  setValue(value: number): void;
}

/** 滑块：原生 range 输入 */
export function createSlider({
  label,
  min = 0,
  max = 100,
  step = 1,
  value = min,
  onInput,
}: SliderOptions): SliderHandle {
  const el = h("input", {
    type: "range",
    min,
    max,
    step,
    value,
    "aria-label": label,
    class: "h-7 w-full cursor-pointer accent-accent",
    dataset: { slot: "slider" },
  });
  el.addEventListener("input", () => onInput?.(el.valueAsNumber));
  return {
    el,
    setValue(next: number): void {
      el.value = String(next);
    },
  };
}
