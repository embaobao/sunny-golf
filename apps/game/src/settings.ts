import { AudioManager } from "./audio";
import { CameraController } from "./camera";
import { Haptics } from "./haptics";
import { parseTier, type QualityTier } from "./perf-core";
import { UIManager } from "./ui";

/* =========================================================
 * 15. Settings —— 玩家设置
 *     暂停面板里的音效 / 振动 / 镜头震动三个开关，存到 localStorage。
 *     隐私模式下 localStorage 不可用，读写都包 try/catch，失败就用默认值。
 * ========================================================= */

/** 设置项 */
export interface GameSettings {
  /** 音效静音 */
  muted: boolean;
  /** 振动反馈 */
  vibration: boolean;
  /** 镜头震动 */
  shake: boolean;
  /** 瞄准预览是否计入风 */
  previewWind: boolean;
  /** 画质档位：自动 / 高 / 中 / 低 */
  quality: QualityTier;
}

/** localStorage 里的键 */
export const SETTINGS_KEY = "sunny-golf-3d.settings.v1";

/** 默认值：音效开、振动开、镜头震动开、预览含风 */
export const DEFAULT_SETTINGS: GameSettings = {
  muted: false,
  vibration: true,
  shake: true,
  previewWind: true,
  quality: "auto",
};

/** 读取设置；没有记录或记录损坏时返回默认值 */
export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      muted: typeof parsed.muted === "boolean" ? parsed.muted : DEFAULT_SETTINGS.muted,
      vibration:
        typeof parsed.vibration === "boolean" ? parsed.vibration : DEFAULT_SETTINGS.vibration,
      shake: typeof parsed.shake === "boolean" ? parsed.shake : DEFAULT_SETTINGS.shake,
      previewWind:
        typeof parsed.previewWind === "boolean" ? parsed.previewWind : DEFAULT_SETTINGS.previewWind,
      // 旧档没有这个字段：用默认值（自动）
      quality: parseTier(parsed.quality) ?? DEFAULT_SETTINGS.quality,
    };
  } catch {
    /* 隐私模式等场景下 localStorage 不可用，用默认值 */
    return { ...DEFAULT_SETTINGS };
  }
}

/** 保存设置 */
export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* 忽略 */
  }
}

/** 把设置应用到各个模块：音效、振动、镜头震动 */
export function applySettings(settings: GameSettings): void {
  AudioManager.setMuted(settings.muted);
  Haptics.setEnabled(settings.vibration);
  CameraController.setShakeEnabled(settings.shake);
  UIManager.setMuted(settings.muted);
  UIManager.setVibration(settings.vibration);
  UIManager.setShake(settings.shake);
}
