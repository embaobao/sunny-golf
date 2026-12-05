import { expect, test } from "bun:test";
import {
  applyHoleResult,
  applyRegionResult,
  defaultProfile,
  type HoleResult,
  holeReward,
  type Profile,
  sanitizeProfile,
  starsFor,
  totalStars,
} from "@sunny-golf/core";

/* ---------- 星级边界 ---------- */

test("星级：比标准杆少是 3 星，标准杆 2 星，柏忌 1 星，其余 0 星", () => {
  // 标准杆 3
  expect(starsFor(1, 3, true)).toBe(3);
  expect(starsFor(2, 3, true)).toBe(3);
  expect(starsFor(3, 3, true)).toBe(2);
  expect(starsFor(4, 3, true)).toBe(1);
  expect(starsFor(5, 3, true)).toBe(0);
  expect(starsFor(9, 3, true)).toBe(0);
  // 没进洞一律 0 星
  expect(starsFor(1, 3, false)).toBe(0);
  expect(starsFor(2, 3, false)).toBe(0);
  expect(starsFor(3, 3, false)).toBe(0);
});

test("星级：标准杆 4 与 5 的边界同样成立", () => {
  expect(starsFor(3, 4, true)).toBe(3);
  expect(starsFor(4, 4, true)).toBe(2);
  expect(starsFor(5, 4, true)).toBe(1);
  expect(starsFor(6, 4, true)).toBe(0);
  expect(starsFor(4, 5, true)).toBe(3);
  expect(starsFor(5, 5, true)).toBe(2);
  expect(starsFor(6, 5, true)).toBe(1);
  expect(starsFor(7, 5, true)).toBe(0);
});

/* ---------- 金币明细 ---------- */

test("金币明细：一杆进洞取最高的一档", () => {
  const r = holeReward(1, 3, true, 0);
  expect(r.stars).toBe(3);
  expect(r.base).toBe(10);
  expect(r.starCoins).toBe(24);
  expect(r.bonus).toBe(100);
  expect(r.streakCoins).toBe(5);
  expect(r.total).toBe(139);
  expect(r.nextStreak).toBe(1);
});

test("金币明细：小鸟 15、老鹰 40", () => {
  const birdie = holeReward(2, 3, true, 0);
  expect(birdie.bonus).toBe(15);
  expect(birdie.total).toBe(54);

  const eagle = holeReward(2, 4, true, 0);
  expect(eagle.bonus).toBe(40);
  expect(eagle.total).toBe(79);

  // 一杆进洞同时也是老鹰，但只按最高的一档算
  expect(holeReward(1, 4, true, 0).bonus).toBe(100);
});

test("金币明细：标准杆、柏忌与未进洞", () => {
  const par = holeReward(3, 3, true, 0);
  expect(par.stars).toBe(2);
  expect(par.base).toBe(10);
  expect(par.starCoins).toBe(16);
  expect(par.bonus).toBe(0);
  expect(par.total).toBe(31);

  const bogey = holeReward(4, 3, true, 0);
  expect(bogey.stars).toBe(1);
  expect(bogey.starCoins).toBe(8);
  expect(bogey.bonus).toBe(0);
  expect(bogey.nextStreak).toBe(0);
  expect(bogey.streakCoins).toBe(0);
  expect(bogey.total).toBe(18);

  const missed = holeReward(5, 3, false, 3);
  expect(missed.stars).toBe(0);
  expect(missed.base).toBe(2);
  expect(missed.starCoins).toBe(0);
  expect(missed.bonus).toBe(0);
  expect(missed.nextStreak).toBe(0);
  expect(missed.streakCoins).toBe(0);
  expect(missed.total).toBe(2);
});

/* ---------- 连击 ---------- */

test("连击：每级 5 金币，最多按 5 级计", () => {
  expect(holeReward(2, 3, true, 1).streakCoins).toBe(10);
  expect(holeReward(2, 3, true, 4).streakCoins).toBe(25);
  // 第 6 级开始封顶在 5 级
  expect(holeReward(2, 3, true, 5).streakCoins).toBe(25);
  expect(holeReward(2, 3, true, 10).streakCoins).toBe(25);
  expect(holeReward(2, 3, true, 10).nextStreak).toBe(11);
});

test("连击：进洞且不高于标准杆才累加，柏忌与未进洞清零", () => {
  const p = defaultProfile();

  const good: HoleResult = {
    courseId: "morning-bay",
    holeIndex: 0,
    par: 3,
    strokes: 2,
    holed: true,
    penalties: 0,
    waters: 0,
  };
  let out = applyHoleResult(p, good);
  expect(out.streak).toBe(1);
  expect(p.stats.streak).toBe(1);

  out = applyHoleResult(p, { ...good, holeIndex: 1 });
  expect(out.streak).toBe(2);
  expect(p.stats.streakBest).toBe(2);

  // 柏忌清零
  out = applyHoleResult(p, { ...good, holeIndex: 2, par: 3, strokes: 4 });
  expect(out.streak).toBe(0);
  expect(p.stats.streak).toBe(0);
  // 历史最长连击保留
  expect(p.stats.streakBest).toBe(2);

  // 未进洞也清零
  out = applyHoleResult(p, { ...good, holeIndex: 3, holed: false, strokes: 5 });
  expect(out.streak).toBe(0);
  expect(p.stats.streak).toBe(0);
});

/* ---------- 档案记账 ---------- */

test("档案：金币累加、每洞最好成绩与新纪录", () => {
  const p = defaultProfile();
  const first: HoleResult = {
    courseId: "morning-bay",
    holeIndex: 0,
    par: 3,
    strokes: 2,
    holed: true,
    penalties: 0,
    waters: 0,
  };
  const out = applyHoleResult(p, first);
  expect(p.coins).toBe(out.coins);
  expect(out.newRecord).toBe(true);
  expect(p.holes["morning-bay:0"].best).toBe(2);
  expect(p.holes["morning-bay:0"].stars).toBe(3);

  // 同样的杆数再来一次：不是新纪录
  const again = applyHoleResult(p, first);
  expect(again.newRecord).toBe(false);
  expect(p.holes["morning-bay:0"].best).toBe(2);

  // 更好的成绩：新纪录
  const better = applyHoleResult(p, { ...first, strokes: 1 });
  expect(better.newRecord).toBe(true);
  expect(p.holes["morning-bay:0"].best).toBe(1);
  expect(p.holes["morning-bay:0"].stars).toBe(3);

  // 没进洞不记最好成绩
  const missed = applyHoleResult(p, { ...first, holeIndex: 1, holed: false, strokes: 6 });
  expect(missed.newRecord).toBe(false);
  expect(p.holes["morning-bay:1"]).toBeUndefined();

  expect(p.stats.holes).toBe(4);
  expect(totalStars(p)).toBe(3);
});

test("档案：罚杆与落水计入统计，成绩分类只记最高的一档", () => {
  const p = defaultProfile();
  applyHoleResult(p, {
    courseId: "pine-bend",
    holeIndex: 0,
    par: 4,
    strokes: 3,
    holed: true,
    penalties: 1,
    waters: 1,
  });
  expect(p.stats.penalties).toBe(1);
  expect(p.stats.waters).toBe(1);
  // 3 杆对标准杆 4 是小鸟
  expect(p.stats.birdies).toBe(1);
  expect(p.stats.eagles).toBe(0);
  expect(p.stats.aces).toBe(0);

  applyHoleResult(p, {
    courseId: "pine-bend",
    holeIndex: 1,
    par: 4,
    strokes: 2,
    holed: true,
    penalties: 0,
    waters: 0,
  });
  expect(p.stats.eagles).toBe(1);
  expect(p.stats.birdies).toBe(1);

  applyHoleResult(p, {
    courseId: "pine-bend",
    holeIndex: 2,
    par: 4,
    strokes: 1,
    holed: true,
    penalties: 0,
    waters: 0,
  });
  // 一杆进洞只记在 aces 里，不重复算老鹰与小鸟
  expect(p.stats.aces).toBe(1);
  expect(p.stats.eagles).toBe(1);
  expect(p.stats.birdies).toBe(1);
});

/* ---------- 读档容错 ---------- */

test("读档：不是对象的存档退回默认档案", () => {
  for (const raw of [null, undefined, 42, "档案", true, []]) {
    const p = sanitizeProfile(raw);
    expect(p.version).toBe(1);
    expect(p.coins).toBe(0);
    expect(p.stats.holes).toBe(0);
    expect(p.holes).toEqual({});
    expect(p.badges).toEqual({});
    expect(p.skins.unlocked).toEqual([]);
    expect(p.skins.active).toBe("");
    expect(p.daily.strokes).toBeNull();
  }
});

test("读档：缺字段的存档补上默认值", () => {
  const p = sanitizeProfile({ coins: 120 });
  expect(p.coins).toBe(120);
  expect(p.energy).toBe(0);
  expect(p.items).toEqual({ mulligan: 0, magnet: 0, scope: 0 });
  expect(p.stats.streakBest).toBe(0);
  expect(p.stats.rounds).toBe(0);
  expect(p.daily.date).toBe("");
});

test("读档：类型错误、负数与非法值都不会进档", () => {
  const p = sanitizeProfile({
    coins: "很多",
    energy: -3,
    items: { mulligan: 1.9, magnet: null, scope: 999 },
    stats: { holes: NaN, rounds: Infinity, streak: -5, birdies: "x" },
    holes: { "a:0": { best: 4, stars: 2 }, "b:0": { best: 0, stars: 3 }, "c:0": "坏" },
    badges: { first: 9, second: 0, third: "两" },
    skins: { unlocked: "经典白", active: 5 },
    daily: { date: 20261205, strokes: -1 },
  });
  expect(p.coins).toBe(0);
  expect(p.energy).toBe(0);
  expect(p.items.mulligan).toBe(1);
  expect(p.items.magnet).toBe(0);
  expect(p.items.scope).toBe(99);
  expect(p.stats.holes).toBe(0);
  expect(p.stats.rounds).toBe(0);
  expect(p.stats.streak).toBe(0);
  expect(p.stats.birdies).toBe(0);
  // 没有成绩的洞与坏数据都不入档
  expect(p.holes).toEqual({ "a:0": { best: 4, stars: 2 } });
  // 徽章等级夹在 0..3，0 级不入档
  expect(p.badges).toEqual({ first: 3 });
  expect(p.skins.unlocked).toEqual([]);
  expect(p.skins.active).toBe("");
  expect(p.daily.date).toBe("");
  expect(p.daily.strokes).toBeNull();
});

test("读档：合法的档案原样保留", () => {
  const raw = {
    version: 1,
    coins: 980,
    energy: 3,
    items: { mulligan: 1, magnet: 2, scope: 0 },
    holes: { "morning-bay:0": { best: 2, stars: 3 } },
    stats: { holes: 12, streak: 4, streakBest: 9 },
    badges: { birdie: 2 },
    skins: { unlocked: ["经典白", "晨曦金", "经典白"], active: "晨曦金" },
    daily: { date: "20261205", strokes: 42 },
  };
  const p = sanitizeProfile(raw);
  expect(p.coins).toBe(980);
  expect(p.energy).toBe(3);
  expect(p.items.magnet).toBe(2);
  expect(p.holes["morning-bay:0"]).toEqual({ best: 2, stars: 3 });
  expect(p.stats.holes).toBe(12);
  expect(p.stats.streak).toBe(4);
  expect(p.stats.streakBest).toBe(9);
  expect(p.badges.birdie).toBe(2);
  // 解锁列表去重
  expect(p.skins.unlocked).toEqual(["经典白", "晨曦金"]);
  expect(p.skins.active).toBe("晨曦金");
  expect(p.daily.strokes).toBe(42);
});

test("默认档案：各项都是零", () => {
  const p: Profile = defaultProfile();
  expect(p.version).toBe(1);
  expect(p.coins).toBe(0);
  expect(p.stats.streak).toBe(0);
  expect(p.stats.streakBest).toBe(0);
  expect(totalStars(p)).toBe(0);
  expect(p.bestByRegion).toEqual({});
});

/* ---------- 地区最好成绩 ---------- */

test("地区成绩：第一次记档，之后只有更低的杆数才刷新最好成绩", () => {
  const p = defaultProfile();
  const first = applyRegionResult(p, "desert-canyon", 12);
  expect(first.newRecord).toBe(true);
  expect(first.best).toBe(12);
  expect(p.bestByRegion?.["desert-canyon"]).toBe(12);

  // 成绩更高：保留原来的最好成绩
  const worse = applyRegionResult(p, "desert-canyon", 15);
  expect(worse.newRecord).toBe(false);
  expect(worse.best).toBe(12);
  expect(p.bestByRegion?.["desert-canyon"]).toBe(12);

  // 同样的杆数也不算刷新
  const same = applyRegionResult(p, "desert-canyon", 12);
  expect(same.newRecord).toBe(false);
  expect(same.best).toBe(12);

  // 更低：刷新
  const better = applyRegionResult(p, "desert-canyon", 10);
  expect(better.newRecord).toBe(true);
  expect(better.best).toBe(10);
  expect(p.bestByRegion?.["desert-canyon"]).toBe(10);

  // 别的地区互不影响
  const other = applyRegionResult(p, "sakura-court", 14);
  expect(other.newRecord).toBe(true);
  expect(other.best).toBe(14);
  expect(p.bestByRegion?.["sakura-court"]).toBe(14);
  expect(p.bestByRegion?.["desert-canyon"]).toBe(10);
});

test("地区成绩：不改金币、统计与连击", () => {
  const p = defaultProfile();
  applyRegionResult(p, "morning-bay", 11);
  expect(p.coins).toBe(0);
  expect(p.stats.holes).toBe(0);
  expect(p.stats.streak).toBe(0);
  expect(p.stats.rounds).toBe(0);
});

test("地区成绩：非法杆数不记录", () => {
  const p = defaultProfile();
  const zero = applyRegionResult(p, "morning-bay", 0);
  expect(zero.newRecord).toBe(false);
  expect(zero.best).toBe(0);
  expect(p.bestByRegion?.["morning-bay"]).toBeUndefined();

  const bad = applyRegionResult(p, "morning-bay", Number.NaN);
  expect(bad.newRecord).toBe(false);
  expect(p.bestByRegion?.["morning-bay"]).toBeUndefined();
});

test("读档：旧档没有地区最好成绩时补一张空表，旧成绩照旧能用", () => {
  const p = sanitizeProfile({ coins: 10, holes: { "morning-bay:0": { best: 2, stars: 3 } } });
  expect(p.bestByRegion).toEqual({});
  expect(p.holes["morning-bay:0"].best).toBe(2);
});

test("读档：地区最好成绩的坏值被丢掉", () => {
  const p = sanitizeProfile({
    bestByRegion: {
      "morning-bay": 12,
      "pine-bend": 0,
      "mirror-lake": -3,
      "desert-canyon": "十",
      "sakura-court": 11.8,
    },
  });
  expect(p.bestByRegion).toEqual({ "morning-bay": 12, "sakura-court": 11 });
});
