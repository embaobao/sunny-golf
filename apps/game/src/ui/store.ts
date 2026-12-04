import { CLUBS } from "@sunny-golf/core";
import { createStore, type Store } from "@sunny-golf/ui";
import type {
  HolePanelData,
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
  hole: { index: number; par: number };
  clubs: ClubOption[];
  clubId: string;
  clubEnabled: boolean;
  hint: { text: string; visible: boolean };
  viewMode: ViewMode;
  muted: boolean;
  screens: Record<ScreenName, boolean>;
  holePanel: HolePanelData | null;
  summary: SummaryData | null;
  toast: ToastData | null;
  flash: { id: number; color: string } | null;
  fade: boolean;
}

export type UIStore = Store<UIState>;

export function createUIStore(): UIStore {
  return createStore<UIState>({
    handlers: null,
    hudVisible: false,
    hole: { index: 1, par: 3 },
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
    screens: { start: false, pause: false, help: false, hole: false, summary: false },
    holePanel: null,
    summary: null,
    toast: null,
    flash: null,
    fade: false,
  });
}
