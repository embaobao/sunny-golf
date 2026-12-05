import { createAimOverlay } from "./components/aim-overlay";
import { createFade, createFlash } from "./components/flash-fade";
import { createHelpScreen } from "./components/help-screen";
import { createHoleScreen } from "./components/hole-screen";
import { createHud } from "./components/hud";
import { createPauseScreen } from "./components/pause-screen";
import { createRegionSelectScreen } from "./components/region-select";
import { createRegionSummaryScreen } from "./components/region-summary";
import { createStartScreen } from "./components/start-screen";
import { createSummaryScreen } from "./components/summary-screen";
import { createToast } from "./components/toast";
import type { Hot } from "./hot";
import type { UIStore } from "./store";

/** 组装全部界面节点。顺序决定叠放顺序：HUD → 提示 → 橡皮筋 → 闪光 → 转场 → 五个面板。 */
export function createApp(root: HTMLElement, store: UIStore, hot: Hot): void {
  root.append(
    createHud(store, hot),
    createToast(store),
    createAimOverlay(hot),
    createFlash(store),
    createFade(store),
    createStartScreen(store),
    createPauseScreen(store),
    createHelpScreen(store),
    createHoleScreen(store),
    createSummaryScreen(store),
    createRegionSelectScreen(store),
    createRegionSummaryScreen(store),
  );
}
