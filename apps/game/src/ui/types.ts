import type { HoleReward, ItemId } from "@sunny-golf/core";
import type { QualityTier } from "../perf-core";

export type ScreenName =
  | "start"
  | "pause"
  | "help"
  | "hole"
  | "summary"
  | "regionSelect"
  | "regionSummary";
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
  /** 切换画质档位（自动 / 高 / 中 / 低） */
  onSetQuality(tier: QualityTier): void;
  onClub(id: string): void;
  /** 超级击球：待发 / 取消 */
  onToggleSuper(): void;
  /** 使用道具（重打 / 磁力进洞 / 瞄准镜） */
  onUseItem(id: ItemId): void;
  /** 暂停面板里用金币兑换道具 */
  onBuyItem(id: ItemId): void;
  /** 暂停面板里用能量给道具充能 */
  onRechargeItem(id: ItemId): void;
  /** 地区选择屏：选一个地区开始打 */
  onRegionPick(id: string): void;
  /** 地区结算的主按钮：下一个地区（或查看总成绩） */
  onRegionNext(): void;
  /** 回到地区选择屏 */
  onRegionSelect(): void;
  /** 回到开始界面 */
  onStartMenu(): void;
  /** 总成绩页：重新开一轮 */
  onRestartTour(): void;
}

/** 单洞成绩面板的数据 */
export interface HolePanelData {
  /** 地区内的洞序号 1..3 */
  index: number;
  /** 地区名 */
  regionName: string;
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

/** 地区选择屏的一张卡片 */
export interface RegionCardData {
  /** 地区 id（球场包 id） */
  id: string;
  /** 地区名 */
  name: string;
  /** 地区里的洞数 */
  holeCount: number;
  /** 该地区累计拿到的星数 */
  stars: number;
  /** 该地区的最好总杆数；还没打过时是 null */
  best: number | null;
  /** 主题色：卡片上的色块 */
  color: string;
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

/** 地区总结算面板的数据 */
export interface RegionSummaryData {
  /** 地区名 */
  regionName: string;
  /** 地区里的洞数 */
  holeCount: number;
  rows: SummaryRow[];
  total: number;
  parTotal: number;
  diff: number;
  /** 地区最好成绩的文案 */
  bestText: string;
  /** 本地区的星级合计 */
  stars: number;
  /** 本地区获得的金币 */
  coins: number;
  /** 当前连击 */
  streak: number;
  /** 主按钮文案：「下一地区」或「查看总成绩」 */
  nextLabel: string;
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
