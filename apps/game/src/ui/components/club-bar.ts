import { h } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 球杆选择 */
export function createClubBar(store: UIStore): HTMLElement {
  const buttons = new Map<string, HTMLButtonElement>();
  const el = h("div", {
    class:
      "glass pointer-events-auto flex gap-1.5 rounded-2xl p-1.5 landscape:[grid-area:club] landscape:flex-col",
    role: "radiogroup",
    "aria-label": "球杆选择",
    dataset: { slot: "club-bar" },
  });

  for (const club of store.getState().clubs) {
    const button = h(
      "button",
      {
        type: "button",
        role: "radio",
        class:
          "flex min-h-[54px] min-w-[92px] cursor-pointer flex-col items-center justify-center gap-px rounded-lg border-0 bg-transparent px-3 py-1.5 " +
          "transition-[background-color,color,transform,box-shadow] duration-200 outline-none hover:bg-white/25 active:scale-95 " +
          "focus-visible:ring-3 focus-visible:ring-white/80 disabled:cursor-default disabled:opacity-45 " +
          "short-landscape:min-h-[44px] short-landscape:min-w-[84px] short-landscape:px-2.5 short-landscape:py-1 max-[350px]:min-w-0 max-[350px]:flex-1",
        "aria-checked": "false",
        dataset: { slot: "club-button", club: club.id },
        on: { click: () => store.getState().handlers?.onClub(club.id) },
      },
      h(
        "b",
        { class: "text-[15.5px] font-black tracking-[.06em] short-landscape:text-[14px]" },
        club.name,
      ),
      h(
        "small",
        { class: "text-[10.5px] font-bold whitespace-nowrap opacity-72" },
        `${club.code} · ${club.hint}`,
      ),
    );
    buttons.set(club.id, button);
    el.appendChild(button);
  }

  store.watch(
    (s) => s.clubId,
    (clubId) => {
      for (const [id, button] of buttons) {
        const selected = id === clubId;
        button.setAttribute("aria-checked", String(selected));
        button.classList.toggle("bg-ink", selected);
        button.classList.toggle("text-cream", selected);
        button.classList.toggle("shadow-ink", selected);
      }
    },
  );
  store.watch(
    (s) => s.clubEnabled,
    (enabled) => {
      for (const button of buttons.values()) button.disabled = !enabled;
    },
  );
  return el;
}
