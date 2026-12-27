// 只读的音乐数据：src/data/audio.js 里的响度曲线（tools/audio/analyze.mjs 生成）和 song.config.js 里的曲速
import { clamp, lerp } from './util.js';
import { SONG } from '../song.config.js';
import { ENV } from '../data/audio.js';
import { BEAT, BAR, bar } from '../timeline.js';
const at = (arr, t) => { if (!arr?.length) return -60; const x = clamp(t / ENV.step, 0, arr.length - 1.001), i = Math.floor(x); return lerp(arr[i], arr[Math.min(i + 1, arr.length - 1)], x - i); };
export const M = {
  bpm: SONG.bpm, BEAT, BAR, T0: SONG.firstBar,
  /** 第 n 小节第 b 拍的时间（都从 1 数起，可以是小数） */
  bar,
  /** {i: 从头数第几拍, f: 这一拍走了多少 0..1, bar: 第几小节, b: 小节里第几拍} */
  beat(t) { const x = (t - SONG.firstBar) / BEAT + 1e-4, i = Math.floor(x), n = SONG.beatsPerBar; return { i, f: x - i, bar: Math.floor(i / n) + 1, b: ((i % n) + n) % n + 1 }; },
  /** 响度，分贝：整体 / 低频 / 高频 */
  loudDb: t => at(ENV.loud, t), lowDb: t => at(ENV.low, t), highDb: t => at(ENV.high, t),
  /** 响度，换成 0..1 */
  loud: (t, lo = -34, hi = -6) => clamp((at(ENV.loud, t) - lo) / (hi - lo)),
  low: (t, lo = -34, hi = -6) => clamp((at(ENV.low, t) - lo) / (hi - lo)),
  high: (t, lo = -44, hi = -14) => clamp((at(ENV.high, t) - lo) / (hi - lo)),
  /** 在 t0 时为 1，之后按指数落下（之前为 0） */
  hit: (t, t0, decay = 8) => t < t0 - 1e-6 ? 0 : Math.exp(-(t - t0) * decay),
  /** 每一拍跳一下：div=1 每拍，2 每两拍，.5 每半拍 */
  pulse(t, div = 1, decay = 9) { const d = BEAT * div, x = (t - SONG.firstBar + 1e-4) / d; return Math.exp(-(x - Math.floor(x)) * d * decay); },
};
