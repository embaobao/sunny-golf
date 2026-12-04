import {
  createButton,
  createKbd,
  createPanel,
  createPanelActions,
  createPanelKicker,
  createPanelTitle,
  createScreen,
  h,
} from "@sunny-golf/ui";
import type { UIStore } from "../store";

const ITEMS: ReadonlyArray<readonly [string, string]> = [
  ["视角", "在上半屏拖动可转动视角，瞄准线会跟着转；右上角可切换「俯视 / 跟随」。"],
  [
    "击球",
    "在下半屏按住并向后拉：拉的方向决定击球方向（反向），拉的长度决定力度。松手击球，拉回起点取消。虚线会实时预览弹道与落点。",
  ],
  ["球杆", "木杆打得远、铁杆弧度高、推杆贴地滚。果岭上推杆时，预览线就是滚动路线。"],
  ["规则", "落水或出界罚 1 杆并回到上一杆位置；沙坑、长草会拖慢球速。每洞最多 10 杆。"],
];

/** 玩法说明面板 */
export function createHelpScreen(store: UIStore): HTMLElement {
  const close = createButton({
    label: "知道了",
    onClick: () => store.getState().handlers?.onHelpClose(),
  });
  const screen = createScreen({ titleId: "help-title" });
  screen.setPrimaryButton(close);
  screen.el.appendChild(
    createPanel({
      children: [
        createPanelKicker("HOW TO PLAY"),
        createPanelTitle("help-title", "玩法说明"),
        h(
          "ul",
          { class: "m-0 grid list-none gap-2.5 p-0" },
          ...ITEMS.map(([title, text]) =>
            h(
              "li",
              {
                class: "grid grid-cols-[52px_1fr] gap-2.5 text-[14px] leading-[1.55] font-semibold",
              },
              h("b", { class: "font-black" }, title),
              h("span", null, text),
            ),
          ),
        ),
        h(
          "p",
          {
            class:
              "mt-[14px] rounded-md bg-white/42 px-3 py-2.5 text-[12.5px] leading-[1.7] font-bold text-ink-soft",
          },
          "桌面端：",
          createKbd("←"),
          " ",
          createKbd("→"),
          " 转动视角 · ",
          createKbd("1"),
          " ",
          createKbd("2"),
          " ",
          createKbd("3"),
          " 换杆 · ",
          createKbd("V"),
          " 切换视角 · ",
          createKbd("M"),
          " 静音 · ",
          createKbd("Esc"),
          " 暂停",
        ),
        createPanelActions(close),
      ],
    }),
  );
  store.watch(
    (s) => s.screens.help,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
