import { CLUBS } from "@sunny-golf/core";
import { createStore, type Store } from "@sunny-golf/ui";
import { Haptics } from "../haptics";
import type { QualityTier } from "../perf-core";
import type {
  HolePanelData,
  RegionCardData,
  RegionSummaryData,
  ScreenName,
  SummaryData,
  ToastData,
  UIHandlers,
  ViewMode,
} from "./types";

export interface ClubOption {
  id: string;
  name: string;
  code: string;
  hint: string;
}

/** 球杆按钮上的副标题：球杆数据里没有，放在界面层 */
const CLUB_HINTS: Record<string, string> = { driver: "远距", iron: "高抛", putter: "贴地" };

/** 低频界面状态：只在玩家操作或流程切换时变化 */
export interface UIState {
  handlers: UIHandlers | null;
  hudVisible: boolean;
  /** 当前洞：地区名、地区内的洞序号与标准杆 */
  hole: { index: number; par: number; region: string };
  clubs: ClubOption[];
  clubId: string;
  clubEnabled: boolean;
  hint: { text: string; visible: boolean };
  viewMode: ViewMode;
  muted: boolean;
  /** 振动反馈是否开启（玩家的设置） */
  vibration: boolean;
  /** 镜头震动是否开启（玩家的设置） */
  shake: boolean;
  /** 瞄准预览是否计入风（玩家的设置） */
  previewWind: boolean;
  /** 设备是否支持振动（与玩家的设置无关） */
  vibrationSupported: boolean;
  /** 画质档位：自动 / 高 / 中 / 低 */
  quality: QualityTier;
  /** 档案里的金币总数 */
  coins: number;
  /** 档案里的累计星数 */
  totalStars: number;
  /** 能量槽 0..5 */
  energy: number;
  /** 道具库存 */
  items: { mulligan: number; magnet: number; scope: number };
  /** 超级击球是否待发 */
  superArmed: boolean;
  /** 磁力进洞是否待发 */
  magnetArmed: boolean;
  /** 瞄准镜是否激活 */
  scopeActive: boolean;
  /** 重打是否可用 */
  mulliganReady: boolean;
  /** 道具栏是否可操作（球在动或本洞已结束时锁定） */
  gearEnabled: boolean;
  screens: Record<ScreenName, boolean>;
  holePanel: HolePanelData | null;
  summary: SummaryData | null;
  /** 地区选择屏的卡片数据 */
  regions: RegionCardData[];
  /** 旧版的全局最好成绩（只读） */
  legacyBest: number | null;
  regionSummary: RegionSummaryData | null;
  toast: ToastData | null;
  flash: { id: number; color: string } | null;
  fade: boolean;
}

export type UIStore = Store<UIState>;

export function createUIStore(): UIStore {
  return createStore<UIState>({
    handlers: null,
    hudVisible: false,
    hole: { index: 1, par: 3, region: "" },
    clubs: CLUBS.map((club) => ({
      id: club.id,
      name: club.name,
      code: club.code,
      hint: CLUB_HINTS[club.id] ?? "",
    })),
    clubId: CLUBS[0].id,
    clubEnabled: false,
    hint: { text: "上半屏拖动转视角 · 下半屏按住下拉蓄力", visible: false },
    viewMode: "follow",
    muted: false,
    vibration: true,
    shake: true,
    previewWind: true,
    vibrationSupported: Haptics.supported,
    quality: "auto",
    coins: 0,
    totalStars: 0,
    energy: 0,
    items: { mulligan: 0, magnet: 0, scope: 0 },
    superArmed: false,
    magnetArmed: false,
    scopeActive: false,
    mulliganReady: false,
    gearEnabled: false,
    screens: {
      start: false,
      pause: false,
      help: false,
      hole: false,
      summary: false,
      regionSelect: false,
      regionSummary: false,
    },
    holePanel: null,
    summary: null,
    regions: [],
    legacyBest: null,
    regionSummary: null,
    toast: null,
    flash: null,
    fade: false,
  });
}
