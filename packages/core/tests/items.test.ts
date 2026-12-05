import { expect, test } from "bun:test";
import {
  addEnergy,
  buyItem,
  defaultProfile,
  ENERGY,
  holeEnergy,
  ITEMS,
  type Profile,
  rechargeItem,
  shotEnergy,
  useItem,
} from "@sunny-golf/core";

/* =========================================================
 * 能量槽与道具的记账规则
 *     能量怎么来、封顶在哪里、兑换与充能各扣多少，都在这里固化。
 * ========================================================= */

test("能量：上果岭 +1，停在洞边 +1，两条可以同时成立", () => {
  expect(shotEnergy(true, 20)).toBe(1);
  expect(shotEnergy(false, 20)).toBe(0);
  expect(shotEnergy(false, 1)).toBe(1);
  expect(shotEnergy(true, 1)).toBe(2);
  // 刚好 1.5 m 也算靠近洞
  expect(shotEnergy(false, ENERGY.nearHoleDist)).toBe(1);
  expect(shotEnergy(false, ENERGY.nearHoleDist + 0.001)).toBe(0);
});

test("能量：小鸟 +2、老鹰 +3、一杆进洞直接充满", () => {
  // 标准杆 3：两杆是小鸟
  expect(holeEnergy(2, 3, true)).toBe(ENERGY.birdie);
  // 标准杆 4：两杆是老鹰
  expect(holeEnergy(2, 4, true)).toBe(ENERGY.eagle);
  // 一杆进洞：直接充满
  expect(holeEnergy(1, 4, true)).toBe(ENERGY.max);
  // 标准杆与更差没有成绩奖励
  expect(holeEnergy(3, 3, true)).toBe(0);
  expect(holeEnergy(4, 3, true)).toBe(0);
  // 没进洞没有奖励
  expect(holeEnergy(1, 3, false)).toBe(0);
  expect(holeEnergy(2, 3, false)).toBe(0);
});

test("能量：加能量时封顶在 5 格，返回实际增加的格数", () => {
  const p: Profile = defaultProfile();
  expect(addEnergy(p, 2)).toBe(2);
  expect(p.energy).toBe(2);
  expect(addEnergy(p, 3)).toBe(3);
  expect(p.energy).toBe(5);
  // 已经满了就不再加
  expect(addEnergy(p, 2)).toBe(0);
  expect(p.energy).toBe(ENERGY.max);
  // 负数不加；小数只取整数部分，不足 1 格不算
  expect(addEnergy(p, -5)).toBe(0);
  expect(p.energy).toBe(ENERGY.max);
  const q: Profile = defaultProfile();
  expect(addEnergy(q, 0.5)).toBe(0);
  expect(q.energy).toBe(0);
  expect(addEnergy(q, 2.5)).toBe(2);
  expect(q.energy).toBe(2);
});

test("道具：用金币兑换会扣金币、加库存", () => {
  const p = defaultProfile();
  p.coins = 200;
  expect(buyItem(p, "mulligan")).toBe(true);
  expect(p.coins).toBe(200 - ITEMS.mulligan.cost);
  expect(p.items.mulligan).toBe(1);
  expect(buyItem(p, "magnet")).toBe(true);
  expect(p.coins).toBe(200 - ITEMS.mulligan.cost - ITEMS.magnet.cost);
  expect(p.items.magnet).toBe(1);
});

test("道具：金币不够时兑换失败，库存与金币都不动", () => {
  const p = defaultProfile();
  p.coins = 10;
  expect(buyItem(p, "scope")).toBe(false);
  expect(p.items.scope).toBe(0);
  expect(p.coins).toBe(10);
});

test("道具：库存上限是 3，满了以后不能再兑换", () => {
  const p = defaultProfile();
  p.coins = 1000;
  for (let i = 0; i < 3; i++) expect(buyItem(p, "magnet")).toBe(true);
  expect(p.items.magnet).toBe(ITEMS.magnet.max);
  expect(buyItem(p, "magnet")).toBe(false);
  expect(p.items.magnet).toBe(ITEMS.magnet.max);
  // 库存满了就不该扣金币
  expect(p.coins).toBe(1000 - ITEMS.magnet.cost * 3);
});

test("充能：消耗 2 格能量换 1 个库存", () => {
  const p = defaultProfile();
  p.energy = 4;
  expect(rechargeItem(p, "scope")).toBe(true);
  expect(p.energy).toBe(4 - ENERGY.rechargeCost);
  expect(p.items.scope).toBe(1);
  expect(rechargeItem(p, "scope")).toBe(true);
  expect(p.energy).toBe(0);
  expect(p.items.scope).toBe(2);
  // 能量不够时充不了
  expect(rechargeItem(p, "scope")).toBe(false);
  expect(p.items.scope).toBe(2);
  expect(p.energy).toBe(0);
});

test("充能：库存已满时既不扣能量也不加库存", () => {
  const p = defaultProfile();
  p.energy = 5;
  p.items.scope = ITEMS.scope.max;
  expect(rechargeItem(p, "scope")).toBe(false);
  expect(p.energy).toBe(5);
  expect(p.items.scope).toBe(ITEMS.scope.max);
});

test("使用道具：库存减 1，并计入道具使用次数", () => {
  const p = defaultProfile();
  expect(useItem(p, "magnet")).toBe(false);
  p.items.magnet = 2;
  expect(useItem(p, "magnet")).toBe(true);
  expect(p.items.magnet).toBe(1);
  expect(p.stats.itemsUsed).toBe(1);
  expect(useItem(p, "magnet")).toBe(true);
  expect(p.items.magnet).toBe(0);
  expect(p.stats.itemsUsed).toBe(2);
});
