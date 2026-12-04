import {
  createButton,
  createPanel,
  createPanelActions,
  createPanelKicker,
  createPanelTitle,
  createScreen,
  createSwitch,
  h,
} from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 设置区的一行：左边是标题，右边是开关；note 是开关下方的补充说明 */
function settingRow(label: string, sw: HTMLButtonElement, note?: HTMLElement): HTMLElement {
  const row = h(
    "div",
    { class: "flex items-center justify-between gap-3 py-[3px]" },
    h("span", { class: "text-[14px] font-bold text-ink" }, label),
    sw,
  );
  if (!note) return row;
  return h("div", {}, row, note);
}

/** 暂停面板 */
export function createPauseScreen(store: UIStore): HTMLElement {
  const resume = createButton({
    label: "继续比赛",
    onClick: () => store.getState().handlers?.onResume(),
  });
  const screen = createScreen({ titleId: "pause-title" });
  screen.setPrimaryButton(resume);

  /* ---------- 设置区：音效 / 振动 / 镜头震动 ---------- */
  const sound = createSwitch({
    label: "音效",
    checked: true,
    onChange: () => {
      store.getState().handlers?.onToggleSound();
    },
  });
  const vibration = createSwitch({
    label: "振动",
    checked: true,
    onChange: () => {
      store.getState().handlers?.onToggleVibration();
    },
  });
  const shake = createSwitch({
    label: "镜头震动",
    checked: true,
    onChange: () => {
      store.getState().handlers?.onToggleShake();
    },
  });
  const previewWind = createSwitch({
    label: "预览含风",
    checked: true,
    onChange: () => {
      store.getState().handlers?.onTogglePreviewWind();
    },
  });
  const vibrationNote = h(
    "p",
    { class: "text-[12px] font-semibold text-ink-soft" },
    "此设备不支持",
  );
  vibrationNote.hidden = true;

  const settings = h(
    "div",
    { class: "flex min-w-[150px] flex-col" },
    h("p", { class: "mb-1 text-[12px] font-extrabold tracking-[.14em] text-ink-soft" }, "设置"),
    settingRow("音效", sound.el),
    settingRow("振动", vibration.el, vibrationNote),
    settingRow("镜头震动", shake.el),
    settingRow("预览含风", previewWind.el),
  );

  // 开关状态跟着设置走：静音时音效开关是关的，设备不支持振动时振动开关禁用
  store.watch(
    (s) => !s.muted,
    (on) => sound.setChecked(on),
  );
  store.watch(
    (s) => s.vibration && s.vibrationSupported,
    (on) => vibration.setChecked(on),
  );
  store.watch(
    (s) => s.shake,
    (on) => shake.setChecked(on),
  );
  store.watch(
    (s) => s.previewWind,
    (on) => previewWind.setChecked(on),
  );
  store.watch(
    (s) => s.vibrationSupported,
    (supported) => {
      vibration.el.disabled = !supported;
      vibrationNote.hidden = supported;
    },
  );

  const main = h(
    "div",
    { class: "flex flex-col" },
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
  );

  // 矮横屏（手机横持）改成两列：左边标题与按钮，右边设置，避免面板出现滚动条
  const body = h(
    "div",
    {
      class:
        "grid grid-cols-1 gap-3 short-landscape:grid-cols-[minmax(0,1fr)_auto] short-landscape:gap-x-7 short-landscape:items-start",
    },
    main,
    settings,
  );

  screen.el.appendChild(createPanel({ children: [body] }));
  store.watch(
    (s) => s.screens.pause,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
