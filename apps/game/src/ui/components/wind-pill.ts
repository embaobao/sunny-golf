import { h, svg } from "@sunny-golf/ui";
import { Config } from "../../config";
import type { Hot } from "../hot";
import { windText } from "../text";

/* =========================================================
 * 风向标：左上信息卡旁的胶囊
 *     · 箭头指向下风方向，相对当前视角旋转（风向角 − 相机朝向）；
 *     · 旁边是风速文本（走 text.ts 的预生成表）；
 *     · 风力分档着色：静风 / 微风 / 强风 / 大风；
 *     · 走高频通道 wind：风或相机朝向变化超过阈值才发布，菜单状态不显示。
 * ========================================================= */

/** 风力分档：0 静风 / 1 微风 / 2 强风 / 3 大风 */
function windTier(speed: number): number {
  const W = Config.WIND;
  if (speed < W.calmSpeed) return 0;
  if (speed < W.breezeSpeed) return 1;
  if (speed < W.strongSpeed) return 2;
  return 3;
}

export function createWindPill(hot: Hot): HTMLElement {
  const arrow = svg("svg", {
    viewBox: "0 0 24 24",
    class: "size-[15px] shrink-0",
    "aria-hidden": "true",
    dataset: { slot: "wind-arrow" },
  });
  arrow.appendChild(
    svg("path", { d: "M12 3.2 18.6 20.2 12 15.6 5.4 20.2Z", fill: "currentColor" }),
  );

  const speed = h("span", { class: "text-[12px] font-extrabold tabular-nums" }, "0.0 m/s");
  const el = h(
    "div",
    {
      class:
        "glass flex items-center gap-1.5 rounded-full py-[4px] pl-[7px] pr-[10px] text-ink-soft " +
        "data-[tier=1]:text-accent-deep data-[tier=2]:text-flag-deep data-[tier=3]:text-flag",
      dataset: { slot: "wind-pill", tier: "0" },
    },
    arrow,
    speed,
  );

  // 只在值真的变了才碰 DOM：箭头角度、风速文本与风力分档
  let shownAngle = Number.NaN;
  let shownSpeed = Number.NaN;
  let shownTier = -1;
  let shown = false;

  hot.bind("wind", (data) => {
    if (!data || !data.visible) {
      if (shown) {
        shown = false;
        el.style.display = "none";
      }
      return;
    }
    if (!shown) {
      shown = true;
      el.style.display = "";
    }
    const deg = (data.angle * 180) / Math.PI;
    if (deg !== shownAngle) {
      shownAngle = deg;
      arrow.style.transform = "rotate(" + deg + "deg)";
    }
    if (data.speed !== shownSpeed) {
      shownSpeed = data.speed;
      speed.textContent = windText(data.speed);
    }
    const tier = windTier(data.speed);
    if (tier !== shownTier) {
      shownTier = tier;
      el.dataset.tier = String(tier);
    }
  });
  return el;
}
