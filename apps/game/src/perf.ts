import { h } from "@sunny-golf/ui";
import { SceneManager } from "./scene";

/* =========================================================
 * Perf —— 帧率浮层（地址栏加 ?fps=1 打开）
 *     每 30 帧刷新一次文字；其余帧只累加两个数字，不分配对象。
 * ========================================================= */

export const Perf = (() => {
  let text: HTMLElement | null = null;
  let frames = 0;
  let sum = 0;

  function init(show: boolean): void {
    if (!show) return;
    text = h("span", { class: "tabular-nums" }, "…");
    const el = h(
      "div",
      {
        class:
          "pointer-events-none fixed left-2 top-2 z-50 rounded-md bg-black/60 px-2 py-1 font-mono text-[11px] leading-tight text-white",
        dataset: { slot: "perf" },
      },
      text,
    );
    document.body.appendChild(el);
  }

  /** 每帧调用 */
  function frame(frameMs: number): void {
    if (!text) return;
    frames++;
    sum += frameMs;
    if (frames < 30) return;
    const ms = sum / frames;
    const fps = ms > 0 ? 1000 / ms : 0;
    frames = 0;
    sum = 0;
    const renderer = SceneManager.renderer;
    text.textContent =
      fps.toFixed(0) +
      " fps · " +
      ms.toFixed(1) +
      " ms · " +
      SceneManager.postMode +
      " · ×" +
      renderer.getPixelRatio().toFixed(2) +
      " · " +
      renderer.info.render.calls +
      " calls";
  }

  return {
    init: init,
    frame: frame,
    get visible(): boolean {
      return text !== null;
    },
  };
})();
