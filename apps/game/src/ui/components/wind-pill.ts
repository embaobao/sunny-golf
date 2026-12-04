import { h, svg } from "@sunny-golf/ui";
import { Config } from "../../config";
import type { Hot } from "../hot";
import { windText } from "../text";

/* =========================================================
 * 风向标：左上信息卡旁的胶囊
 *     · 箭头指向下风方向，相对当前视角旋转（风向角 − 相机朝向）；
 *     · 风速固定用墨色，风力分档另给文字（静风 / 微风 / 强风 / 大风），箭头按分档着色；
 *     · 底色用近乎不透明的浅色：俯视时背景是深绿色球场，半透明玻璃上的彩色小字看不清；
 *     · 走高频通道 wind：风或相机朝向变化超过阈值才发布；菜单状态不显示。
 * ========================================================= */

/** 风力分档：0 静风 / 1 微风 / 2 强风 / 3 大风 */
function windTier(speed: number): number {
  const W = Config.WIND;
  if (speed < W.calmSpeed) return 0;
  if (speed < W.breezeSpeed) return 1;
  if (speed < W.strongSpeed) return 2;
  return 3;
}

/** 分档文字：预生成，运行时只查表 */
const TIER_LABELS = ["静风", "微风", "强风", "大风"];

export function createWindPill(hot: Hot): HTMLElement {
  const arrow = svg("svg", {
    viewBox: "0 0 24 24",
    class:
      "size-[15px] shrink-0 text-ink-soft data-[tier=1]:text-accent-deep " +
      "data-[tier=2]:text-flag-deep data-[tier=3]:text-flag-deep",
    "aria-hidden": "true",
    dataset: { slot: "wind-arrow", tier: "0" },
  });
  arrow.appendChild(
    svg("path", { d: "M12 3.2 18.6 20.2 12 15.6 5.4 20.2Z", fill: "currentColor" }),
  );

  const speed = h(
    "span",
    {
      class: "text-[12px] font-extrabold text-ink tabular-nums",
      dataset: { slot: "wind-speed" },
    },
    "0.0 m/s",
  );
  const tier = h(
    "span",
    { class: "text-[11px] font-bold text-ink-soft", dataset: { slot: "wind-tier" } },
    TIER_LABELS[0],
  );
  const el = h(
    "div",
    {
      class:
        "flex items-center gap-1.5 rounded-full border border-glass-line bg-white/88 py-[4px] pl-[7px] pr-[10px] " +
        "shadow-glass backdrop-blur-[14px] backdrop-saturate-[1.6] data-[tier=3]:ring-2 data-[tier=3]:ring-flag",
      dataset: { slot: "wind-pill", tier: "0" },
    },
    arrow,
    speed,
    tier,
  );
  // 初始隐藏：只有通道里明确说「显示」时才出现（菜单状态不显示风标）
  el.style.display = "none";

  // 只在值真的变了才碰 DOM：箭头角度、风速文本与风力分档
  let shownAngle = Number.NaN;
  let shownSpeed = Number.NaN;
  let shownTier = -1;
  let shown = false;

  hot.bind("wind", (data) => {
    const want = !!(data && data.visible);
    if (want !== shown) {
      shown = want;
      el.style.display = want ? "" : "none";
    }
    if (!want || !data) return;
    const deg = (data.angle * 180) / Math.PI;
    if (deg !== shownAngle) {
      shownAngle = deg;
      arrow.style.transform = "rotate(" + deg + "deg)";
    }
    if (data.speed !== shownSpeed) {
      shownSpeed = data.speed;
      speed.textContent = windText(data.speed);
    }
    const t = windTier(data.speed);
    if (t !== shownTier) {
      shownTier = t;
      el.dataset.tier = String(t);
      arrow.dataset.tier = String(t);
      tier.textContent = TIER_LABELS[t];
    }
  });
  return el;
}
