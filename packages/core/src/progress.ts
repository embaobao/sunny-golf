import { ENERGY, ITEMS, REWARD } from "./config";
import type { ItemId } from "./types";

/* =========================================================
 * 奖励与存档的纯规则
 *     星级、金币、连击与档案的读写规则都在这里，
 *     界面只负责显示，算账的事不掺和。
 *     不依赖 DOM 与 three.js，Bun 里可以直接测。
 * ========================================================= */

/** 某一洞的最好成绩 */
export interface HoleRecord {
  /** 最少杆数 */
  best: number;
  /** 该洞拿到的最高星级 0..3 */
  stars: number;
}

/** 累计统计 */
export interface ProfileStats {
  /** 打过的洞数 */
  holes: number;
  /** 完成的轮数 */
  rounds: number;
  birdies: number;
  eagles: number;
  aces: number;
  /** 罚杆次数 */
  penalties: number;
  /** 落水次数 */
  waters: number;
  /** 历史最长连击 */
  streakBest: number;
  /** 当前连击 */
  streak: number;
  animals: number;
  supers: number;
  itemsUsed: number;
  windyHoles: number;
  longDrive: number;
  longPutts: number;
  dailyDays: number;
  cleanRounds: number;
  comebacks: number;
  skins: number;
}

/** 道具库存 */
export interface ProfileItems {
  mulligan: number;
  magnet: number;
  scope: number;
}

/** 球皮 */
export interface ProfileSkins {
  unlocked: string[];
  active: string;
}

/** 每日挑战 */
export interface ProfileDaily {
  /** 日期 YYYYMMDD */
  date: string;
  /** 当天的杆数；没打是 null */
  strokes: number | null;
}

/**
 * 玩家档案：金币、能量、道具、每洞最好成绩、统计、成就与球皮。
 * 形状一次定全，后面的里程碑只扩展字段，不必返工。
 */
export interface Profile {
  version: 1;
  /** 金币总数 */
  coins: number;
  /** 能量槽 0..5 */
  energy: number;
  items: ProfileItems;
  /** 键是 `${courseId}:${holeIndex}` */
  holes: Record<string, HoleRecord>;
  /**
   * 各地区的最好成绩：键是球场包 id（地区 id），值是该地区三洞的总杆数。
   * 旧档没有这个字段，读档时补一张空表，旧成绩照旧能用。
   */
  bestByRegion?: Record<string, number>;
  stats: ProfileStats;
  /** 成就 id → 已达到的最高等级 0..3 */
  badges: Record<string, number>;
  skins: ProfileSkins;
  daily: ProfileDaily;
}

/** 一洞的结果：算账需要的全部输入 */
export interface HoleResult {
  /** 球场包 id */
  courseId: string;
  /** 洞序号（球场内，从 0 开始） */
  holeIndex: number;
  /** 标准杆 */
  par: number;
  /** 本洞杆数（含罚杆） */
  strokes: number;
  /** 是否进洞 */
  holed: boolean;
  /** 本洞罚杆次数 */
  penalties: number;
  /** 本洞落水次数 */
  waters: number;
}

/** 一洞的奖励明细 */
export interface HoleReward {
  /** 星级 0..3 */
  stars: number;
  /** 基础金币 */
  base: number;
  /** 星级金币 */
  starCoins: number;
  /** 成绩奖励金币（小鸟 / 老鹰 / 一杆进洞，取最高的一档） */
  bonus: number;
  /** 连击金币 */
  streakCoins: number;
  /** 本洞金币合计 */
  total: number;
  /** 本洞之后的连击数 */
  nextStreak: number;
}

/** 一洞结算的结果：本次的增量与档案的现值 */
export interface HoleOutcome {
  /** 金币明细 */
  reward: HoleReward;
  /** 本洞拿到的星数 */
  stars: number;
  /** 本洞拿到的金币 */
  coins: number;
  /** 是否刷新了该洞的最好成绩 */
  newRecord: boolean;
  /** 本洞之后的连击 */
  streak: number;
  /** 档案里的累计星数 */
  totalStars: number;
  /** 档案里的金币总数 */
  totalCoins: number;
}

/* =========================================================
 * 地区巡回的纯规则
 * ========================================================= */

/** 一次地区成绩的结果 */
export interface RegionOutcome {
  /** 本次成绩（总杆数） */
  strokes: number;
  /** 是否刷新了该地区的最好成绩 */
  newRecord: boolean;
  /** 该地区现在的最好成绩 */
  best: number;
}

/* =========================================================
 * 能量槽与道具的纯规则
 *     能量怎么来、能不能兑换、能不能充能，都在这里算；
 *     界面只负责显示与调用。
 * ========================================================= */

/**
 * 一杆停球后能拿到的能量。
 *   · 上果岭：这一杆是从果岭外击出、停在果岭上的；
 *   · 靠近洞：停球离洞不超过 ENERGY.nearHoleDist 米。
 * 两条可以同时成立（比如直接切上果岭又停在洞边），所以这里是相加。
 */
export function shotEnergy(onGreen: boolean, distToHole: number): number {
  let n = 0;
  if (onGreen) n += ENERGY.onGreen;
  if (distToHole <= ENERGY.nearHoleDist) n += ENERGY.nearHole;
  return n;
}

/**
 * 一洞结束时按成绩拿到的能量。
 *   · 一杆进洞：直接充满；
 *   · 老鹰：+3；小鸟：+2；标准杆与更差：0。
 */
export function holeEnergy(strokes: number, par: number, holed: boolean): number {
  if (!holed) return 0;
  if (strokes === 1) return ENERGY.max;
  if (strokes <= par - 2) return ENERGY.eagle;
  if (strokes === par - 1) return ENERGY.birdie;
  return 0;
}

/** 把能量加进档案（封顶 ENERGY.max），返回实际增加的格数 */
export function addEnergy(p: Profile, amount: number): number {
  const before = p.energy;
  const add = Math.max(0, Math.floor(amount));
  p.energy = Math.min(ENERGY.max, p.energy + add);
  return p.energy - before;
}

/** 兑换一件道具：扣金币、加库存。金币不够或库存已满时返回 false */
export function buyItem(p: Profile, id: ItemId): boolean {
  const def = ITEMS[id];
  if (p.items[id] >= def.max) return false;
  if (p.coins < def.cost) return false;
  p.coins -= def.cost;
  p.items[id] += 1;
  return true;
}

/**
 * 给一件道具充能：消耗 ENERGY.rechargeCost 格能量换 1 个库存。
 * 能量不够或库存已满时返回 false。
 */
export function rechargeItem(p: Profile, id: ItemId): boolean {
  const def = ITEMS[id];
  if (p.items[id] >= def.max) return false;
  if (p.energy < ENERGY.rechargeCost) return false;
  p.energy -= ENERGY.rechargeCost;
  p.items[id] += 1;
  return true;
}

/** 用掉一个道具：库存 -1，并计入使用次数。没有库存时返回 false */
export function useItem(p: Profile, id: ItemId): boolean {
  if (p.items[id] <= 0) return false;
  p.items[id] -= 1;
  p.stats.itemsUsed += 1;
  return true;
}

/** 档案里每个洞的记录键 */
export function holeKey(courseId: string, holeIndex: number): string {
  return courseId + ":" + holeIndex;
}

/**
 * 星级：进洞且比标准杆少 → 3 星；标准杆 → 2 星；柏忌 → 1 星；其余 0 星。
 * 没进洞一律 0 星。
 */
export function starsFor(strokes: number, par: number, holed: boolean): number {
  if (!holed) return 0;
  if (strokes <= par - 1) return 3;
  if (strokes === par) return 2;
  if (strokes === par + 1) return 1;
  return 0;
}

/** 成绩奖励金币：只取最高的一档 */
function bonusFor(strokes: number, par: number, holed: boolean): number {
  if (!holed) return 0;
  if (strokes === 1) return REWARD.ace;
  if (strokes <= par - 2) return REWARD.eagle;
  if (strokes === par - 1) return REWARD.birdie;
  return 0;
}

/**
 * 一洞的奖励明细。
 *   · 连击：连续「进洞且不高于标准杆」的洞数，每级加 5 金币，最多按 5 级计；
 *   · 柏忌或没进洞都把连击清零。
 * @param streak 本洞之前的连击数
 */
export function holeReward(
  strokes: number,
  par: number,
  holed: boolean,
  streak: number,
): HoleReward {
  const stars = starsFor(strokes, par, holed);
  const base = holed ? REWARD.baseHoled : REWARD.baseMissed;
  const starCoins = stars * REWARD.perStar;
  const bonus = bonusFor(strokes, par, holed);
  const prev = Math.max(streak, 0);
  const good = holed && strokes <= par;
  const nextStreak = good ? prev + 1 : 0;
  const streakCoins = Math.min(nextStreak, REWARD.streakCap) * REWARD.streakPerLevel;
  return {
    stars,
    base,
    starCoins,
    bonus,
    streakCoins,
    total: base + starCoins + bonus + streakCoins,
    nextStreak,
  };
}

/** 默认档案：全新的玩家 */
export function defaultProfile(): Profile {
  return {
    version: 1,
    coins: 0,
    energy: 0,
    items: { mulligan: 0, magnet: 0, scope: 0 },
    holes: {},
    bestByRegion: {},
    stats: {
      holes: 0,
      rounds: 0,
      birdies: 0,
      eagles: 0,
      aces: 0,
      penalties: 0,
      waters: 0,
      streakBest: 0,
      streak: 0,
      animals: 0,
      supers: 0,
      itemsUsed: 0,
      windyHoles: 0,
      longDrive: 0,
      longPutts: 0,
      dailyDays: 0,
      cleanRounds: 0,
      comebacks: 0,
      skins: 0,
    },
    badges: {},
    skins: { unlocked: [], active: "" },
    daily: { date: "", strokes: null },
  };
}

/* ---------- 读档容错 ---------- */

/** 取一个夹在范围内的整数；类型不对或不是有限数就用默认值 */
function intValue(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const n = Math.floor(value);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

/** 取一个字符串 */
function textValue(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

/** 取一个普通对象；数组与 null 都当损坏处理 */
function objectValue(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** 每洞最好成绩：没有成绩（best 不为正）的洞不记 */
function sanitizeHoles(raw: unknown): Record<string, HoleRecord> {
  const out: Record<string, HoleRecord> = {};
  const source = objectValue(raw);
  if (!source) return out;
  for (const key of Object.keys(source)) {
    const entry = objectValue(source[key]);
    if (!entry) continue;
    const best = intValue(entry.best, 0, 0, 99);
    const stars = intValue(entry.stars, 0, 0, 3);
    if (best <= 0) continue;
    out[key] = { best, stars };
  }
  return out;
}

/**
 * 各地区的最好成绩：总杆数必须是正整数，
 * 键是地区 id（球场包 id），坏值一律丢掉。
 */
function sanitizeBestByRegion(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const source = objectValue(raw);
  if (!source) return out;
  for (const key of Object.keys(source)) {
    const best = intValue(source[key], 0, 0, 999);
    if (best <= 0) continue;
    out[key] = best;
  }
  return out;
}

/** 成就等级：0 表示没拿到，不入档 */
function sanitizeBadges(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const source = objectValue(raw);
  if (!source) return out;
  for (const key of Object.keys(source)) {
    const level = intValue(source[key], 0, 0, 3);
    if (level > 0) out[key] = level;
  }
  return out;
}

/** 球皮：解锁列表只收字符串并去重 */
function sanitizeSkins(raw: unknown): ProfileSkins {
  const out: ProfileSkins = { unlocked: [], active: "" };
  const source = objectValue(raw);
  if (!source) return out;
  const list = source.unlocked;
  if (Array.isArray(list)) {
    for (const item of list) {
      if (typeof item !== "string") continue;
      if (out.unlocked.indexOf(item) < 0) out.unlocked.push(item);
    }
  }
  out.active = textValue(source.active, "");
  return out;
}

/** 每日挑战：日期是字符串，杆数是 null 或非负整数 */
function sanitizeDaily(raw: unknown): ProfileDaily {
  const out: ProfileDaily = { date: "", strokes: null };
  const source = objectValue(raw);
  if (!source) return out;
  out.date = textValue(source.date, "");
  const strokes = source.strokes;
  out.strokes =
    typeof strokes === "number" && Number.isFinite(strokes) && strokes >= 0
      ? Math.floor(strokes)
      : null;
  return out;
}

/**
 * 清洗读出来的档案：缺字段、类型不对、负数、非法值都不会让程序崩掉，
 * 一律退回默认值或夹到合法范围。
 */
export function sanitizeProfile(raw: unknown): Profile {
  const p = defaultProfile();
  const source = objectValue(raw);
  if (!source) return p;

  p.coins = intValue(source.coins, 0, 0, 1000000);
  p.energy = intValue(source.energy, 0, 0, 5);

  const items = objectValue(source.items);
  if (items) {
    p.items.mulligan = intValue(items.mulligan, 0, 0, 99);
    p.items.magnet = intValue(items.magnet, 0, 0, 99);
    p.items.scope = intValue(items.scope, 0, 0, 99);
  }

  p.holes = sanitizeHoles(source.holes);
  p.bestByRegion = sanitizeBestByRegion(source.bestByRegion);

  const stats = objectValue(source.stats);
  if (stats) {
    const s = p.stats;
    s.holes = intValue(stats.holes, 0, 0, 1000000);
    s.rounds = intValue(stats.rounds, 0, 0, 1000000);
    s.birdies = intValue(stats.birdies, 0, 0, 1000000);
    s.eagles = intValue(stats.eagles, 0, 0, 1000000);
    s.aces = intValue(stats.aces, 0, 0, 1000000);
    s.penalties = intValue(stats.penalties, 0, 0, 1000000);
    s.waters = intValue(stats.waters, 0, 0, 1000000);
    s.streakBest = intValue(stats.streakBest, 0, 0, 100000);
    s.streak = intValue(stats.streak, 0, 0, 100000);
    s.animals = intValue(stats.animals, 0, 0, 1000000);
    s.supers = intValue(stats.supers, 0, 0, 1000000);
    s.itemsUsed = intValue(stats.itemsUsed, 0, 0, 1000000);
    s.windyHoles = intValue(stats.windyHoles, 0, 0, 1000000);
    s.longDrive = intValue(stats.longDrive, 0, 0, 1000000);
    s.longPutts = intValue(stats.longPutts, 0, 0, 1000000);
    s.dailyDays = intValue(stats.dailyDays, 0, 0, 1000000);
    s.cleanRounds = intValue(stats.cleanRounds, 0, 0, 1000000);
    s.comebacks = intValue(stats.comebacks, 0, 0, 1000000);
    s.skins = intValue(stats.skins, 0, 0, 1000000);
  }

  p.badges = sanitizeBadges(source.badges);
  p.skins = sanitizeSkins(source.skins);
  p.daily = sanitizeDaily(source.daily);
  return p;
}

/** 档案里的累计星数：每洞取最好成绩对应的星数 */
export function totalStars(p: Profile): number {
  let sum = 0;
  for (const key of Object.keys(p.holes)) sum += p.holes[key].stars;
  return sum;
}

/**
 * 把一洞的结果算进档案，并返回本次的增量。
 * 档案是就地更新的：调用方拿到增量后直接存盘即可，不必再复制一份。
 */
export function applyHoleResult(p: Profile, r: HoleResult): HoleOutcome {
  const reward = holeReward(r.strokes, r.par, r.holed, p.stats.streak);
  const key = holeKey(r.courseId, r.holeIndex);
  const prev = p.holes[key];
  const newRecord = r.holed && (!prev || r.strokes < prev.best);

  p.coins += reward.total;
  p.stats.holes += 1;
  p.stats.streak = reward.nextStreak;
  if (reward.nextStreak > p.stats.streakBest) p.stats.streakBest = reward.nextStreak;
  p.stats.penalties += r.penalties;
  p.stats.waters += r.waters;

  // 成绩分类只记最高的一档：一杆进洞不再重复算进老鹰与小鸟
  if (r.holed) {
    if (r.strokes === 1) p.stats.aces += 1;
    else if (r.strokes <= r.par - 2) p.stats.eagles += 1;
    else if (r.strokes === r.par - 1) p.stats.birdies += 1;
    // 洞记录：只记进洞的成绩，最好杆数与最好星级取历史更好的
    p.holes[key] = {
      best: prev ? Math.min(prev.best, r.strokes) : r.strokes,
      stars: Math.max(prev ? prev.stars : 0, reward.stars),
    };
  }

  return {
    reward,
    stars: reward.stars,
    coins: reward.total,
    newRecord,
    streak: reward.nextStreak,
    totalStars: totalStars(p),
    totalCoins: p.coins,
  };
}

/**
 * 把一个地区的总杆数算进档案：只有比历史最好成绩更低时才覆盖，
 * 成绩更高时保留原来的最好成绩。返回这次是不是刷新了最好成绩。
 *
 * 与 applyHoleResult 一样就地更新档案（调用方拿到结果直接存盘即可），
 * 但不碰金币、统计与连击：地区成绩只是最好成绩，不参与奖励计算。
 * 杆数不是正整数（地区没打完或数据损坏）时不记录。
 */
export function applyRegionResult(p: Profile, regionId: string, strokes: number): RegionOutcome {
  const score = intValue(strokes, 0, 0, 999);
  if (!p.bestByRegion) p.bestByRegion = {};
  const table = p.bestByRegion;
  const prev = table[regionId];
  if (score <= 0) {
    return { strokes: score, newRecord: false, best: typeof prev === "number" ? prev : 0 };
  }
  if (prev === undefined || score < prev) {
    table[regionId] = score;
    return { strokes: score, newRecord: true, best: score };
  }
  return { strokes: score, newRecord: false, best: prev };
}
