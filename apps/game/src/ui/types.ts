import type { HoleReward, ItemId } from "@sunny-golf/core";

export type ScreenName = "start" | "pause" | "help" | "hole" | "summary";
export type ToastTone = "info" | "good" | "bad";
export type ViewMode = "follow" | "top";

/** 按钮回调：由 Game 提供 */
export interface UIHandlers {
  onStart(): void;
  onNext(): void;
  onRestart(): void;
  onResume(): void;
  onPause(): void;
  onHelp(): void;
  onHelpClose(): void;
  onToggleView(): void;
  onToggleSound(): void;
  onToggleVibration(): void;
  onToggleShake(): void;
  onTogglePreviewWind(): void;
  onClub(id: string): void;
  /** 超级击球：待发 / 取消 */
  onToggleSuper(): void;
  /** 使用道具（重打 / 磁力进洞 / 瞄准镜） */
  onUseItem(id: ItemId): void;
  /** 暂停面板里用金币兑换道具 */
  onBuyItem(id: ItemId): void;
  /** 暂停面板里用能量给道具充能 */
  onRechargeItem(id: ItemId): void;
}

/** 单洞成绩面板的数据 */
export interface HolePanelData {
  index: number;
  name: string;
  par: number;
  strokes: number;
  title: string;
  total: number;
  isLast: boolean;
  /** 本洞的星级 0..3 */
  stars?: number;
  /** 本洞的金币明细 */
  coins?: HoleReward;
  /** 是否刷新了该洞的最好成绩 */
  newRecord?: boolean;
  /** 本洞之后的连击 */
  streak?: number;
}

export interface SummaryRow {
  name: string;
  par: number;
  strokes: number;
  diff: number;
  tag: string;
}

/** 总结算面板的数据 */
export interface SummaryData {
  rows: SummaryRow[];
  total: number;
  parTotal: number;
  diff: number;
  bestText: string;
  /** 本轮的星级合计 */
  stars?: number;
  /** 本轮获得的金币 */
  coins?: number;
  /** 当前连击 */
  streak?: number;
}

export interface ToastData {
  id: number;
  title: string;
  sub: string;
  tone: ToastTone;
  duration: number;
  /** 是否正在显示；隐藏时保留数据，退场过渡里文字不消失 */
  on: boolean;
}

/** HUD 风标的数据（高频通道） */
export interface WindPillData {
  /** 风向相对相机朝向的偏角（弧度，正值向右） */
  angle: number;
  /** 风速 (m/s) */
  speed: number;
  /** 是否显示（菜单状态不显示风标） */
  visible: boolean;
}

/** 瞄准镜的建议力度（高频通道） */
export interface ScopeData {
  /** 建议力度 0..1；-1 表示没有建议 */
  power: number;
  /** 是否显示 */
  on: boolean;
}

/** 蓄力橡皮筋：起点 (sx, sy)、当前点 (cx, cy) 与力度 */
export interface AimOverlayData {
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  power: number;
}
