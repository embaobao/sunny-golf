import { h } from "@sunny-golf/ui";
import type { Hot } from "../hot";
import type { UIStore } from "../store";
import { createClubBar } from "./club-bar";
import { createCoinPill } from "./coin-pill";
import { createHintPill } from "./hint-pill";
import { createHoleCard } from "./hole-card";
import { createHudActions } from "./hud-actions";
import { createItemBar } from "./item-bar";
import { createPowerCard } from "./power-card";
import { createWindPill } from "./wind-pill";

/** 游戏内 HUD：左上信息卡、右上操作按钮、底部提示 / 力度条 / 球杆 */
export function createHud(store: UIStore, hot: Hot): HTMLElement {
  const el = h(
    "div",
    {
      class:
        "pad-hud pointer-events-none fixed inset-0 z-10 flex flex-col justify-between opacity-0 transition-opacity duration-400 data-[on=true]:opacity-100",
      dataset: { slot: "hud", on: "false" },
    },
    h(
      "header",
      { class: "flex items-start justify-between gap-2.5 max-[350px]:flex-wrap" },
      // 信息卡、风向标与金币：窄屏上下叠放，宽屏并排（放不下时换行，不压到操作按钮）
      h(
        "div",
        {
          class:
            "flex flex-col items-start gap-1.5 min-[520px]:flex-row min-[520px]:flex-wrap " +
            "min-[520px]:items-start min-[520px]:gap-2.5",
        },
        createHoleCard(store, hot),
        createWindPill(hot),
        createCoinPill(store),
      ),
      createHudActions(store),
    ),
    // 底部一组：道具栏（能量格、超级击球、三个道具）在力度条上方。
    // 放在下面而不是顶部，是为了避开屏幕中上方的事件提示（提示与道具栏会重叠）。
    h(
      "div",
      { class: "flex w-full flex-col items-center gap-2 landscape:items-end" },
      createItemBar(store),
      h(
        "footer",
        {
          class:
            "flex w-full flex-col items-center gap-2 landscape:grid landscape:grid-cols-[auto_minmax(0,1fr)_auto] landscape:items-end landscape:gap-3 landscape:[grid-template-areas:'club_hint_power']",
        },
        createHintPill(store),
        createPowerCard(hot),
        createClubBar(store),
      ),
    ),
  );
  store.watch(
    (s) => s.hudVisible,
    (on) => {
      el.dataset.on = on ? "true" : "false";
    },
  );
  return el;
}
