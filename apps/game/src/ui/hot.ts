import type { AimOverlayData, ScopeData, WindPillData } from "./types";

/** 高频通道：每帧或每次拖动都会变的值。直接写 DOM，不进 store。 */
export interface HotState {
  /** 距洞距离（米）；-1 表示未知 */
  distance: number;
  strokes: number;
  total: number;
  /** 0..1 */
  power: number;
  aim: AimOverlayData | null;
  /** 风向标；null 表示没有风 */
  wind: WindPillData | null;
  /** 瞄准镜的建议力度；null 表示没有建议 */
  scope: ScopeData | null;
}

export type HotChannel = keyof HotState;

export interface Hot {
  /** 注册接收器，并立即用最近一次的值调用一次。返回注销函数。 */
  bind<K extends HotChannel>(channel: K, apply: (value: HotState[K]) => void): () => void;
  publish<K extends HotChannel>(channel: K, value: HotState[K]): void;
  read<K extends HotChannel>(channel: K): HotState[K];
}

type Sink = (value: never) => void;

export function createHot(): Hot {
  const latest: HotState = {
    distance: -1,
    strokes: 0,
    total: 0,
    power: 0,
    aim: null,
    wind: null,
    scope: null,
  };
  const sinks = new Map<HotChannel, Sink>();

  function bind<K extends HotChannel>(channel: K, apply: (value: HotState[K]) => void): () => void {
    const sink = apply as Sink;
    sinks.set(channel, sink);
    apply(latest[channel]);
    return () => {
      if (sinks.get(channel) === sink) sinks.delete(channel);
    };
  }

  function publish<K extends HotChannel>(channel: K, value: HotState[K]): void {
    latest[channel] = value;
    const sink = sinks.get(channel);
    if (sink) (sink as (value: HotState[K]) => void)(value);
  }

  function read<K extends HotChannel>(channel: K): HotState[K] {
    return latest[channel];
  }

  return { bind, publish, read };
}
