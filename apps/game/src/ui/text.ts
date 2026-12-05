/* =========================================================
 * 界面高频数值的文本表
 *     距离每帧更新、杆数偶尔变化，两者都走高频通道。
 *     预先把 0..999 的整数与「N m」拼好，运行时直接取表，
 *     不再为每次刷新拼接字符串（主循环零分配的一部分）。
 * ========================================================= */

import { HOLES } from "@sunny-golf/levels";
import { REGION_COUNT } from "../regions";

const RANGE = 1000;
const INT_TEXT: string[] = [];
const DIST_TEXT: string[] = [];
for (let i = 0; i < RANGE; i++) {
  INT_TEXT.push(String(i));
  DIST_TEXT.push(i + " m");
}

/** 整数文本 */
export function intText(n: number): string {
  return n >= 0 && n < RANGE ? INT_TEXT[n] : String(n);
}

/** 距离文本；负数表示未知 */
export function distText(n: number): string {
  return n < 0 ? "—" : n < RANGE ? DIST_TEXT[n] : n + " m";
}

/* 风速文本：0.0–9.9 m/s 预生成，运行时只查表 */
const WIND_RANGE = 100;
const WIND_TEXT: string[] = [];
for (let i = 0; i < WIND_RANGE; i++) {
  WIND_TEXT.push((i / 10).toFixed(1) + " m/s");
}

/** 风速文本；超出 0.0–9.9 m/s 的范围才现场拼一次 */
export function windText(speed: number): string {
  const i = Math.round(speed * 10);
  return i >= 0 && i < WIND_RANGE ? WIND_TEXT[i] : speed.toFixed(1) + " m/s";
}

/* 中文数字：巡回文案要写「九洞」而不是「9 洞」 */
const CN_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

/** 1–99 的中文数字；超出范围就按原样返回 */
export function cnNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const v = Math.floor(n);
  if (v < 1 || v > 99) return String(n);
  if (v < 10) return CN_DIGITS[v];
  const tens = Math.floor(v / 10);
  const ones = v % 10;
  return (tens === 1 ? "十" : CN_DIGITS[tens] + "十") + (ones === 0 ? "" : CN_DIGITS[ones]);
}

/** 本轮巡回的洞数文案：九洞。加洞时这里不用改 */
export function holeCountText(): string {
  return cnNumber(HOLES.length) + "洞";
}

/** 巡回文案：六地区十八洞。加地区或加洞时这里不用改 */
export function tourCountText(): string {
  return cnNumber(REGION_COUNT) + "地区" + cnNumber(HOLES.length) + "洞";
}
