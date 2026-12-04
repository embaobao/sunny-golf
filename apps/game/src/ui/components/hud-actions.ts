import { createIconButton, h, icon } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 右上角操作按钮：切换视角、音效开关、暂停 */
export function createHudActions(store: UIStore): HTMLElement {
  const view = createIconButton({
    icon: icon("eye"),
    label: "俯视",
    ariaLabel: "切换视角",
    onClick: () => store.getState().handlers?.onToggleView(),
  });
  const sound = createIconButton({
    icon: icon("volumeOn"),
    label: "音效",
    ariaLabel: "音效开关",
    onClick: () => store.getState().handlers?.onToggleSound(),
  });
  const pause = createIconButton({
    icon: icon("pause"),
    label: "暂停",
    ariaLabel: "暂停",
    onClick: () => store.getState().handlers?.onPause(),
  });
  const el = h(
    "div",
    { class: "pointer-events-auto flex gap-[7px]", dataset: { slot: "hud-actions" } },
    view,
    sound,
    pause,
  );

  store.watch(
    (s) => s.viewMode,
    (mode) => {
      const label = view.querySelector("span");
      if (label) label.textContent = mode === "follow" ? "俯视" : "跟随";
    },
  );
  store.watch(
    (s) => s.muted,
    (muted) => {
      const previous = sound.firstElementChild;
      const next = icon(muted ? "volumeOff" : "volumeOn");
      if (previous) sound.replaceChild(next, previous);
      else sound.prepend(next);
      sound.setAttribute("aria-pressed", String(!muted));
    },
  );
  return el;
}
