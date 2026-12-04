import {
  createButton,
  createPanel,
  createPanelActions,
  createPanelKicker,
  createPanelTitle,
  createScreen,
} from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 暂停面板 */
export function createPauseScreen(store: UIStore): HTMLElement {
  const resume = createButton({
    label: "继续比赛",
    onClick: () => store.getState().handlers?.onResume(),
  });
  const screen = createScreen({ titleId: "pause-title" });
  screen.setPrimaryButton(resume);
  screen.el.appendChild(
    createPanel({
      children: [
        createPanelKicker("PAUSED"),
        createPanelTitle("pause-title", "已暂停"),
        createPanelActions(
          resume,
          createButton({
            label: "玩法说明",
            variant: "ghost",
            onClick: () => store.getState().handlers?.onHelp(),
          }),
          createButton({
            label: "重新开始",
            variant: "ghost",
            onClick: () => store.getState().handlers?.onRestart(),
          }),
        ),
      ],
    }),
  );
  store.watch(
    (s) => s.screens.pause,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
