// Audio decode, playback clock and WAV export. All positions are song time; the film uses the song from START to DURATION.
import { SONG } from './song.config.js';
import { START, DURATION } from './timeline.js';
/** the decoded file lies this much later than the analysed timeline (s) */
export const SHIFT = SONG.shift || 0;
export async function decode(ctx) { const r = await fetch(encodeURI(SONG.audio)); if (!r.ok) throw new Error(`${SONG.audio}: ${r.status}`); return ctx.decodeAudioData(await r.arrayBuffer()); }
/** the whole song as an AudioBuffer (44.1 kHz) without an audio device */
export const songBuffer = () => decode(new OfflineAudioContext(2, 44100, 44100));
export function wavBlob(buf, from = START, to = DURATION) {
  const sr = buf.sampleRate, n = Math.round((to - from) * sr), L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, off = Math.round((from + SHIFT) * sr), out = new DataView(new ArrayBuffer(44 + n * 4)), str = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true); out.setUint32(24, sr, true); out.setUint32(28, sr * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, n * 4, true);
  const q = x => Math.max(-32768, Math.min(32767, Math.round((x || 0) * 32767))); for (let i = 0; i < n; i++) { out.setInt16(44 + i * 4, q(L[i + off]), true); out.setInt16(46 + i * 4, q(R[i + off]), true); }
  return new Blob([out.buffer], { type: 'audio/wav' });
}
export class Clock {                                             // audio-locked playhead
  constructor({ mute }) { this.mute = mute; this.pos = START; this.playing = false; this.src = null; }
  async load() { this.ctx = new AudioContext({ latencyHint: 'interactive' }); this.gain = this.ctx.createGain(); this.gain.gain.value = this.mute ? 0 : 1; this.gain.connect(this.ctx.destination); this.buf = await decode(this.ctx); }
  get allowed() { return this.ctx.state === 'running'; }
  async unlock() { if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 400))]); return this.allowed; }
  /** calling it again while the audio device is still waking up does nothing (else the song would run twice); pause() calls the waiting one off */
  async play() { if (this.playing || this.due) return; const due = this.due = {}; await this.ctx.resume(); if (this.due !== due) return; this.due = null; if (this.pos >= DURATION - .02) this.pos = START; const s = this.src = this.ctx.createBufferSource(); s.buffer = this.buf; s.connect(this.gain); const at = this.ctx.currentTime + .03; s.start(at, Math.max(0, this.pos + SHIFT)); this.t0 = at - this.pos; this.playing = true; this.sm = null; }
  pause() { this.due = null; if (!this.playing) return; this.pos = this.time(); this.playing = false; try { this.src.stop(); } catch { } this.src = null; }
  async seek(t) { const p = this.playing; if (p) this.pause(); this.pos = Math.max(START, Math.min(DURATION - .001, t)); if (p) await this.play(); }
  /** position heard right now; smoothed on the display clock so motion stays even */
  time() {
    if (!this.playing) return this.pos; const now = performance.now() / 1000, o = this.ctx.getOutputTimestamp?.(); let c = o && o.contextTime > 0 && o.performanceTime > 0 ? o.contextTime + now - o.performanceTime / 1000 : this.ctx.currentTime - (this.ctx.outputLatency || 0);
    const raw = c - this.t0; if (this.sm === null || Math.abs(now + this.sm - raw) > .08) this.sm = raw - now; else this.sm += (raw - now - this.sm) * .04; return Math.max(START, Math.min(DURATION - .001, now + this.sm));
  }
}
