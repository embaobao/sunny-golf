import { clamp } from "@sunny-golf/core";

/* =========================================================
 * 12. AudioManager —— Web Audio 合成音效（不加载任何音频文件）
 *     浏览器要求用户手势后才能发声，因此首次触摸 / 点击时调用 unlock()。
 * ========================================================= */

/** 振荡器音的参数 */
interface ToneOptions {
  type?: OscillatorType;
  freq: number;
  to?: number;
  dur: number;
  gain?: number;
  attack?: number;
  delay?: number;
}

/** 滤波噪声的参数 */
interface NoiseOptions {
  type?: BiquadFilterType;
  freq?: number;
  to?: number;
  dur: number;
  gain?: number;
  attack?: number;
  q?: number;
  delay?: number;
}

/** 旧版 Safari 的 webkit 前缀 */
type AudioContextCtor = typeof AudioContext;

export const AudioManager = (() => {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let muted = false;

  function ensure(): boolean {
    if (ctx) return true;
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    if (!AC) return false;
    let ac: AudioContext;
    try {
      ac = new AC();
    } catch {
      ctx = null;
      return false;
    }
    ctx = ac;
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ac.destination);

    // 1 秒白噪声，供挥杆 / 沙坑 / 水花等音效复用
    noiseBuffer = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return true;
  }

  /** 在用户手势（touchstart / click）中调用：创建并恢复 AudioContext */
  function unlock(): void {
    if (!ensure()) return;
    const ac = ctx;
    if (!ac) return;
    if (ac.state === "suspended") ac.resume().catch(() => {});
  }

  /** 一个带包络的振荡器音 */
  function tone(o: ToneOptions): void {
    const ac = ctx;
    const out = master;
    if (!ac || !out) return;
    const t0 = ac.currentTime + (o.delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + o.dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(o.gain || 0.3, t0 + (o.attack || 0.008));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.03);
  }

  /** 一段经过滤波的噪声 */
  function noise(o: NoiseOptions): void {
    const ac = ctx;
    const out = master;
    if (!ac || !out) return;
    const t0 = ac.currentTime + (o.delay || 0);
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ac.createBiquadFilter();
    filter.type = o.type || "lowpass";
    filter.frequency.setValueAtTime(o.freq || 1200, t0);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, t0 + o.dur);
    filter.Q.value = o.q || 0.8;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(o.gain || 0.3, t0 + (o.attack || 0.005));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + o.dur + 0.03);
  }

  const SOUNDS: Record<string, (p?: number) => void> = {
    swing(p) {
      noise({
        type: "bandpass",
        freq: 500,
        to: 2200,
        dur: 0.2,
        gain: 0.1 + 0.14 * (p || 0.5),
        q: 1.2,
      });
    },
    hit(p) {
      const k = 0.5 + 0.5 * (p || 0.5);
      tone({ type: "triangle", freq: 210, to: 70, dur: 0.14, gain: 0.5 * k });
      noise({ type: "highpass", freq: 1800, dur: 0.05, gain: 0.25 * k });
    },
    putt() {
      tone({ type: "sine", freq: 340, to: 170, dur: 0.08, gain: 0.3 });
      noise({ type: "highpass", freq: 2500, dur: 0.03, gain: 0.12 });
    },
    bounce(p) {
      tone({
        type: "sine",
        freq: 150,
        to: 70,
        dur: 0.09,
        gain: 0.35 * clamp((p || 2) / 12, 0.08, 1),
      });
    },
    sand() {
      noise({ type: "lowpass", freq: 1400, to: 400, dur: 0.28, gain: 0.4 });
    },
    tree() {
      noise({ type: "bandpass", freq: 2600, to: 900, dur: 0.16, gain: 0.22, q: 0.9 });
      tone({ type: "sine", freq: 180, to: 110, dur: 0.08, gain: 0.2 });
    },
    water() {
      tone({ type: "sine", freq: 620, to: 110, dur: 0.32, gain: 0.4 });
      noise({ type: "bandpass", freq: 1500, to: 500, dur: 0.45, gain: 0.3, q: 0.7 });
    },
    ob() {
      tone({ type: "square", freq: 330, dur: 0.16, gain: 0.12 });
      tone({ type: "square", freq: 247, dur: 0.26, gain: 0.12, delay: 0.17 });
    },
    // 小动物被惊扰时的四种反应音
    duck() {
      // 鸭子：两声沙哑的低鸣
      tone({ type: "sawtooth", freq: 330, to: 190, dur: 0.14, gain: 0.2 });
      tone({ type: "sawtooth", freq: 300, to: 170, dur: 0.12, gain: 0.16, delay: 0.17 });
      noise({ type: "bandpass", freq: 1100, to: 520, dur: 0.16, gain: 0.1, q: 1.4 });
    },
    rabbit() {
      // 兔子：短促的高音吱声
      tone({ type: "triangle", freq: 880, to: 1480, dur: 0.07, gain: 0.15 });
      tone({ type: "triangle", freq: 760, to: 1220, dur: 0.06, gain: 0.11, delay: 0.09 });
    },
    squirrel() {
      // 松鼠：连串的碎碎叫
      tone({ type: "square", freq: 1500, to: 2100, dur: 0.045, gain: 0.09 });
      tone({ type: "square", freq: 1700, to: 2300, dur: 0.04, gain: 0.08, delay: 0.06 });
      tone({ type: "square", freq: 1600, to: 2000, dur: 0.05, gain: 0.07, delay: 0.12 });
    },
    bird() {
      // 鸟：两声清脆的啁啾
      tone({ type: "sine", freq: 2100, to: 2900, dur: 0.09, gain: 0.15 });
      tone({ type: "sine", freq: 2600, to: 1900, dur: 0.1, gain: 0.13, delay: 0.12 });
    },
    super() {
      // 超级击球：一声上扬的号角
      tone({ type: "sawtooth", freq: 220, to: 880, dur: 0.34, gain: 0.22 });
      tone({ type: "triangle", freq: 440, to: 1320, dur: 0.3, gain: 0.16, delay: 0.05 });
    },
    item() {
      // 道具：两声清脆的点击
      tone({ type: "sine", freq: 880, to: 1320, dur: 0.07, gain: 0.15 });
      tone({ type: "sine", freq: 1320, to: 1760, dur: 0.08, gain: 0.12, delay: 0.08 });
    },
    energy() {
      // 能量：柔和的上行三音
      tone({ type: "triangle", freq: 520, to: 780, dur: 0.1, gain: 0.13 });
      tone({ type: "triangle", freq: 780, to: 1040, dur: 0.12, gain: 0.11, delay: 0.08 });
    },
    hole() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone({ type: "triangle", freq: f, dur: 0.32, gain: 0.3, delay: i * 0.09 });
      });
      noise({ type: "highpass", freq: 5000, dur: 0.25, gain: 0.08, delay: 0.3 });
    },
    ui() {
      tone({ type: "sine", freq: 880, to: 1180, dur: 0.06, gain: 0.14 });
    },
    fanfare() {
      [523.25, 659.25, 783.99, 659.25, 1046.5].forEach((f, i) => {
        tone({ type: "triangle", freq: f, dur: i === 4 ? 0.6 : 0.18, gain: 0.28, delay: i * 0.14 });
      });
    },
  };

  /** 播放一个音效；intensity 为 0~1 的强度参数（可选） */
  function play(name: string, intensity?: number): void {
    if (muted || !ensure()) return;
    const ac = ctx;
    if (!ac || ac.state !== "running") return;
    const fn = SOUNDS[name];
    if (!fn) return;
    try {
      fn(intensity);
    } catch {
      /* 音效失败不应影响游戏 */
    }
  }

  function setMuted(next: boolean): void {
    muted = !!next;
    if (master) master.gain.value = muted ? 0 : 0.55;
  }

  return {
    unlock: unlock,
    play: play,
    setMuted: setMuted,
    get muted(): boolean {
      return muted;
    },
  };
})();
