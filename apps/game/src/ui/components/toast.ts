import { clear, h } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 屏幕中上方的事件提示 */
export function createToast(store: UIStore): HTMLElement {
  const body = h("div");
  const el = h(
    "div",
    {
      class:
        "pointer-events-none fixed top-[23%] left-1/2 z-[12] -translate-x-1/2 -translate-y-1/2 scale-70 text-center font-black whitespace-nowrap text-white " +
        "text-[clamp(28px,8vw,46px)] tracking-[.04em] text-shadow-toast opacity-0 transition-[opacity,transform] duration-500 ease-out " +
        "data-[on=true]:scale-100 data-[on=true]:opacity-100 data-[tone=good]:text-toast-good data-[tone=bad]:text-toast-bad",
      role: "status",
      "aria-live": "polite",
      dataset: { slot: "toast", on: "false", tone: "info" },
    },
    body,
  );

  let timer = 0;
  /** 已经写进正文的提示 id：同一条提示只重建一次正文 */
  let shownId = -1;
  store.watch(
    (s) => s.toast,
    (toast) => {
      window.clearTimeout(timer);
      if (!toast) {
        el.dataset.on = "false";
        return;
      }
      // 换了一条提示才重建正文；隐藏（定时器到点）只改 data-on，不再动节点
      if (toast.id !== shownId) {
        shownId = toast.id;
        clear(body);
        body.appendChild(document.createTextNode(toast.title));
        if (toast.sub)
          body.appendChild(
            h(
              "small",
              { class: "mt-0.5 block text-[.4em] font-extrabold tracking-[.06em]" },
              toast.sub,
            ),
          );
      }
      el.dataset.tone = toast.tone;
      el.dataset.on = toast.on ? "true" : "false";
      if (toast.on) {
        timer = window.setTimeout(() => {
          store.setState((s) =>
            s.toast && s.toast.id === toast.id ? { toast: { ...s.toast, on: false } } : s,
          );
        }, toast.duration);
      }
    },
  );
  return el;
}
