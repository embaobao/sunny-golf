/* =========================================================
 * 界面高频数值的文本表
 *     距离每帧更新、杆数偶尔变化，两者都走高频通道。
 *     预先把 0..999 的整数与「N m」拼好，运行时直接取表，
 *     不再为每次刷新拼接字符串（主循环零分配的一部分）。
 * ========================================================= */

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
