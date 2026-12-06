import { clamp } from "@sunny-golf/core";
import type { QualityTier } from "../perf-core";
import { createApp } from "./app";
import { bootDone, bootError, initBoot, setBootStatus } from "./boot";
import { byId } from "./dom";
import { createHot } from "./hot";
import { createUIStore } from "./store";
import type {
  AimOverlayData,
  HolePanelData,
  RegionCardData,
  RegionSummaryData,
  ScopeData,
  ScreenName,
  SummaryData,
  ToastTone,
  UIHandlers,
  ViewMode,
  WindPillData,
} from "./types";

export { byId } from "./dom";
export type * from "./types";

/* =========================================================
 * UIManager —— HUD 与面板
 *     对外接口与 1.0 完全一致：Game 只调用这里，不关心界面怎么实现。
 *     低频状态（面板、球杆、提示、成绩）写进 store，由组件订阅；
 *     高频数值（距离、力度、蓄力橡皮筋、杆数）走 hot 通道，直接写节点。
 * ========================================================= */
export const UIManager = (() => {
  const store = createUIStore();
  const hot = createHot();
  let mounted = false;
  let toastSeq = 0;
  let flashSeq = 0;

  function init() {
    if (mounted) return;
    mounted = true;
    initBoot();
    createApp(byId("ui-root"), store, hot);
  }

  function bind(handlers: UIHandlers) {
    store.setState({ handlers });
  }

  /* ---------- HUD ---------- */
  function setHudVisible(visible: boolean) {
    store.setState({ hudVisible: visible });
  }

  function setHoleInfo(region: string, index: number, par: number) {
    store.setState({ hole: { index, par, region } });
  }

  function setStrokes(strokes: number, total: number) {
    hot.publish("strokes", strokes);
    hot.publish("total", total);
  }

  function setDistance(meters: number) {
    hot.publish("distance", meters);
  }

  function setClub(clubId: string) {
    store.setState({ clubId });
  }

  /** 球杆按钮是否可点（球在运动时锁定） */
  function setClubEnabled(enabled: boolean) {
    store.setState({ clubEnabled: enabled });
  }

  function setPower(power: number) {
    hot.publish("power", clamp(power, 0, 1));
  }

  function setHint(text: string, visible: boolean) {
    store.setState((s) => ({ hint: { text: text || s.hint.text, visible } }));
  }

  /** 屏幕中上方的事件提示 */
  function toast(title: string, sub = "", tone: ToastTone = "info", duration = 2200) {
    store.setState({ toast: { id: ++toastSeq, title, sub, tone, duration, on: true } });
  }

  function hideToast() {
    store.setState((s) => (s.toast ? { toast: { ...s.toast, on: false } } : s));
  }

  /** 全屏闪光 */
  function flash(color: string) {
    store.setState({ flash: { id: ++flashSeq, color } });
  }

  function fade(on: boolean) {
    store.setState({ fade: on });
  }

  /** 蓄力橡皮筋；传 null 隐藏 */
  function setAimOverlay(data: AimOverlayData | null) {
    hot.publish("aim", data);
  }

  function setViewMode(mode: ViewMode) {
    store.setState({ viewMode: mode });
  }

  function setMuted(muted: boolean) {
    store.setState({ muted });
  }

  /** 振动反馈开关 */
  function setVibration(on: boolean) {
    store.setState({ vibration: on });
  }

  /** 镜头震动开关 */
  function setShake(on: boolean) {
    store.setState({ shake: on });
  }

  /** 瞄准预览是否计入风 */
  function setPreviewWind(on: boolean) {
    store.setState({ previewWind: on });
  }

  /** 画质档位 */
  function setQualityTier(tier: QualityTier) {
    store.setState({ quality: tier });
  }

  /** 风向标（高频通道） */
  function setWind(data: WindPillData | null) {
    hot.publish("wind", data);
  }

  /** 档案里的金币总数（低频：只在结算时变） */
  function setCoins(coins: number) {
    store.setState({ coins });
  }

  /** 档案里的累计星数（低频：只在结算时变） */
  function setTotalStars(stars: number) {
    store.setState({ totalStars: stars });
  }

  /** 能量槽（低频：停球与结算时变） */
  function setEnergy(energy: number) {
    store.setState({ energy });
  }

  /** 道具库存（低频：兑换、充能与使用时变） */
  function setItems(mulligan: number, magnet: number, scope: number) {
    store.setState({ items: { mulligan: mulligan, magnet: magnet, scope: scope } });
  }

  /** 超级击球是否待发 */
  function setSuperArmed(on: boolean) {
    store.setState({ superArmed: on });
  }

  /** 磁力进洞是否待发 */
  function setMagnetArmed(on: boolean) {
    store.setState({ magnetArmed: on });
  }

  /** 瞄准镜是否激活 */
  function setScopeActive(on: boolean) {
    store.setState({ scopeActive: on });
  }

  /** 重打是否可用 */
  function setMulliganReady(on: boolean) {
    store.setState({ mulliganReady: on });
  }

  /** 道具栏是否可操作 */
  function setGearEnabled(on: boolean) {
    store.setState({ gearEnabled: on });
  }

  /** 瞄准镜的建议力度（高频通道） */
  function setScope(data: ScopeData | null) {
    hot.publish("scope", data);
  }

  /* ---------- 面板 ---------- */
  function setScreen(name: ScreenName, open: boolean) {
    store.setState((s) => ({ screens: { ...s.screens, [name]: open } }));
  }

  /** 单洞成绩面板 */
  function showHolePanel(d: HolePanelData) {
    store.setState((s) => ({ holePanel: d, screens: { ...s.screens, hole: true } }));
  }

  /** 总结算面板 */
  function showSummary(d: SummaryData) {
    store.setState((s) => ({ summary: d, screens: { ...s.screens, summary: true } }));
  }

  /** 地区选择屏的卡片数据 */
  function setRegions(regions: RegionCardData[]) {
    store.setState({ regions });
  }

  /** 旧版的全局最好成绩（只读，不再写入） */
  function setLegacyBest(best: number | null) {
    store.setState({ legacyBest: best });
  }

  /** 地区总结算面板 */
  function showRegionSummary(d: RegionSummaryData) {
    store.setState((s) => ({
      regionSummary: d,
      screens: { ...s.screens, regionSummary: true },
    }));
  }

  return {
    init,
    bind,
    setHudVisible,
    setHoleInfo,
    setStrokes,
    setDistance,
    setClub,
    setClubEnabled,
    setPower,
    setHint,
    toast,
    hideToast,
    flash,
    fade,
    setAimOverlay,
    setViewMode,
    setMuted,
    setVibration,
    setShake,
    setPreviewWind,
    setQualityTier,
    setWind,
    setCoins,
    setTotalStars,
    setEnergy,
    setItems,
    setSuperArmed,
    setMagnetArmed,
    setScopeActive,
    setMulliganReady,
    setGearEnabled,
    setScope,
    setScreen,
    showHolePanel,
    showSummary,
    setRegions,
    setLegacyBest,
    showRegionSummary,
    setBootStatus,
    bootDone,
    bootError,
  };
})();
