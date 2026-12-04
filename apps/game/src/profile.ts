import { defaultProfile, type Profile, sanitizeProfile } from "@sunny-golf/core";

/* =========================================================
 * 存档：玩家档案（金币、每洞最好成绩、统计）
 *     键 sunny-golf-3d.profile.v1。隐私模式下 localStorage 不可用，
 *     读写都包 try/catch，失败就用默认档案。
 *     读出来的内容一律经 sanitizeProfile 清洗：坏档不会让程序崩掉。
 *     档案只在模块级保存一份，主循环里不会分配对象。
 * ========================================================= */

/** localStorage 里的键 */
export const PROFILE_KEY = "sunny-golf-3d.profile.v1";

/** 当前档案：模块级单例，读写都围绕它进行 */
let current: Profile = defaultProfile();

/**
 * 读取档案；没有记录或记录损坏时返回清洗过的默认档案。
 * 只在启动时调用一次。
 */
export function loadProfile(): Profile {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) {
      current = defaultProfile();
      return current;
    }
    const parsed: unknown = JSON.parse(raw);
    current = sanitizeProfile(parsed);
    return current;
  } catch {
    /* 隐私模式等场景下 localStorage 不可用，用默认档案 */
    current = defaultProfile();
    return current;
  }
}

/** 保存档案；不传参数时保存当前档案 */
export function saveProfile(profile?: Profile): void {
  if (profile) current = profile;
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(current));
  } catch {
    /* 忽略 */
  }
}

/** 取当前档案（模块级单例，不分配对象） */
export function getProfile(): Profile {
  return current;
}
