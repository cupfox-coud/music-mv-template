// Ways for characters to arrive, move and leave. Every function sets handles for the present time (call it from update); g = handles (T.g), each has .t = its syllable when made with S.lyric.
import { clamp, lerp, ease, seg, smooth, hash, noise1, TAU } from '../kit/util.js';
import { PAL } from '../song.config.js';
const has = (g, t, lead) => t >= (g.t ?? 0) - lead;
export const A = {
  /** 1 at t0, then a damped swing; good for scale and rotation after a hit */
  spring: (t, t0, f = 5, d = 9) => t < t0 ? 0 : Math.exp(-(t - t0) * d) * Math.cos((t - t0) * f * TAU),
  /** decaying random push for the camera: [x, y, roll] at the hits (times) */
  shake(t, hits, amp = 26, decay = 11, rate = 34) { let k = 0; for (const h of hits) { const T0 = Array.isArray(h) ? h[0] : h, a = Array.isArray(h) ? h[1] : 1; if (t >= T0 && t < T0 + 1) k = Math.max(k, a * Math.exp(-(t - T0) * decay)); } return k < .004 ? [0, 0, 0] : [noise1(t * rate, 3) * amp * k, noise1(t * rate, 7) * amp * k, noise1(t * rate, 13) * amp * k * .0009]; },
  /** short, dry push in one direction with 3 to 5 frames, for hits that must feel hard */
  kick(t, t0, amp = 1, d = 16) { return t < t0 ? 0 : amp * Math.exp(-(t - t0) * d); },

  /** character by character, hard: big → size in about 5 frames, a flash of light, a tiny overshoot. o: from (scale), dur, lead, gain, rot, z (starts nearer to the camera by z px) */
  slam(g, t, o = {}) { const { from = 2.6, dur = .11, lead = .02, gain = 3, rot = 0, z = 0, dim = 1 } = o; g.forEach((q, i) => { const t0 = q.t - lead; if (t < t0) { q.a = 0; return; } const k = clamp((t - t0) / dur), e = ease.outCubic(k), sp = A.spring(t, t0 + dur, 6, 14) * .05 * (from > 1 ? -1 : 1); q.a *= Math.min(1, k * 4); q.s *= lerp(from, 1, e) * (1 + sp); q.rz += rot * (hash(i, 5) - .5) * 2 * (1 - e); q.z += z * (1 - e); q.gain *= lerp(gain, dim, ease.outQuad(clamp((t - t0) / (dur * 2.2)))); }); },
  /** characters come up out of nothing from below (or above: dy < 0) with a turn; soft */
  rise(g, t, o = {}) { const { dy = -90, dur = .34, lead = .06, rx = -1.1, e = ease.outExpo } = o; g.forEach(q => { const k = clamp((t - q.t + lead) / dur), v = e(k); q.a *= Math.min(1, k * 3); q.y += dy * (1 - v); q.rx += rx * (1 - v); }); },
  /** printed: appear at once with a coloured block behind that shuts from one side. needs chips; o: col of the block */
  block(T, t, o = {}) { const { dur = .22, lead = .03, col = null, dir = 1 } = o; T.g.forEach((q, i) => { const t0 = q.t - lead, k = clamp((t - t0) / dur), c = T.chips[i]; if (t < t0) { q.a = 0; if (c) c.a = 0; return; } const inn = ease.outQuart(clamp(k * 2.2)), out = ease.inOutCubic(clamp(k * 2.2 - 1.1)); q.a *= k > .45 ? 1 : 0; if (c) { c.a = out < 1 ? 1 : 0; if (col) c.col = col; const w = inn * (1 - out); c.sx = Math.max(.001, w); c.x += dir * c.w * .5 * (inn < 1 ? -(1 - w) : 1 - w); } }); },
  /** the reader's marker: the block sits on the character being sung (it is inverted), the ones before are plain, the ones to come hidden (or outlined with ghost alpha) */
  marker(T, t, o = {}) { const { col = PAL.PAPER, on = PAL.INK, lead = .02, ghost = 0, hold = .5 } = o; const G = T.g; let cur = -1; G.forEach((q, i) => { if (t >= q.t - lead) cur = i; }); G.forEach((q, i) => { const c = T.chips[i], act = i === cur && t < q.t + hold; if (i > cur) q.a *= ghost; if (c) { c.a = act ? 1 : 0; if (act) { c.col = col; q.col = on; const k = clamp((t - q.t + lead) / .07); c.s = lerp(1.25, 1, ease.outCubic(k)); } } }); return cur; },
  /** the film's own way: the cell is outlined first (dashed, drawn by `pre` seconds before), then the character is punched out of it as a chip that falls away; what stays is a hole in the shape of … the character. needs cells + chips. o: chip colour, fall */
  punch(T, t, o = {}) { const { pre = .3, chip = PAL.ACCENT, fall = 1, rest = null, lead = .01 } = o; T.g.forEach((q, i) => { const t0 = q.t - lead, c = T.chips[i], f = T.cells[i], a = clamp((t - t0 + pre) / pre); if (f) { f.a = a > 0 && t < t0 + .5 ? 1 : 0; f.gain = 1; } if (t < t0) { q.a = 0; if (c) c.a = 0; return; } const d = t - t0; if (c) { c.a = d < .75 ? 1 : 0; c.col = chip; const k = d * fall; c.z += -40 * k - 900 * k * k; c.y += 60 * k - 1500 * k * k; c.rx = (2.2 + hash(i, 3) * 3) * k * 1.6; c.ry = (hash(i, 4) - .5) * 7 * k; c.rz = (hash(i, 6) - .5) * 3 * k; } if (rest) q.col = rest; q.s *= 1 + .12 * Math.exp(-d * 20); }); },
  /** one hard typewriter step per character with a cursor-like jump in size */
  type(g, t, o = {}) { const { lead = .01, pop = .35 } = o; g.forEach(q => { const d = t - q.t + lead; if (d < 0) { q.a = 0; return; } q.s *= 1 + pop * Math.exp(-d * 30); }); },
  /** plain visibility by syllable */
  show(g, t, lead = .01) { g.forEach(q => { if (!has(q, t, lead)) q.a = 0; }); },
  /** pulse with the music: characters breathe in size one after the other */
  wave(g, t, o = {}) { const { amp = 20, k = .45, sp = 6, rot = 0 } = o; g.forEach((q, i) => { q.y += Math.sin(t * sp - i * k) * amp; q.rz += Math.sin(t * sp - i * k + 1) * rot; }); },
  /** nervous: small random offsets that change `rate` times per second */
  jitter(g, t, amp = 4, rate = 12, rot = .01) { const n = Math.floor(t * rate); g.forEach((q, i) => { q.x += (hash(i * 7 + n * 131, 1) - .5) * 2 * amp; q.y += (hash(i * 7 + n * 131, 2) - .5) * 2 * amp; q.rz += (hash(i * 7 + n * 131, 3) - .5) * 2 * rot; }); },
  /** leave: thrown away from (x,y) in space. k 0..1 */
  blow(g, k, o = {}) { if (k <= 0) return; const { x = 0, y = 0, d = 1500, z = 900, spin = 3, seed = 1 } = o, e = ease.inCubic(k); g.forEach((q, i) => { const X = q.hx - x, Y = q.hy - y, L = Math.hypot(X, Y) || 1; q.x += X / L * d * e * (.6 + hash(i, seed) * .8); q.y += Y / L * d * e * (.6 + hash(i, seed + 1) * .8); q.z += z * e * (.3 + hash(i, seed + 2)); q.rx += (hash(i, seed + 3) - .5) * spin * e * 2; q.ry += (hash(i, seed + 4) - .5) * spin * e * 2; q.rz += (hash(i, seed + 5) - .5) * spin * e; }); },
  /** fall down like cut-out letters. t0: when the first one lets go */
  drop(g, t, t0, o = {}) { const { gap = .03, gy = 3200, spin = 4, seed = 2 } = o; g.forEach((q, i) => { const d = t - t0 - gap * (o.random ? hash(i, 9) * g.length : i); if (d <= 0) return; q.y -= gy * .5 * d * d; q.rz += (hash(i, seed) - .5) * spin * d; q.rx += (hash(i, seed + 1) - .5) * spin * d; q.x += (hash(i, seed + 2) - .5) * 260 * d; }); },
  /** gather from a cloud. k 0 (scattered) .. 1 (in place) */
  gather(g, k, o = {}) { const { d = 1300, z = 1600, seed = 4, spin = 2, e = ease.inOutCubic, lag = .4 } = o; g.forEach((q, i) => { const v = 1 - e(clamp((k * (1 + lag) - hash(i, seed + 9) * lag))); if (v <= 0) return; q.x += (hash(i, seed) - .5) * 2 * d * v; q.y += (hash(i, seed + 1) - .5) * 2 * d * .7 * v; q.z += (hash(i, seed + 2) - .5) * 2 * z * v; q.rx += (hash(i, seed + 3) - .5) * spin * 2 * v; q.ry += (hash(i, seed + 4) - .5) * spin * 2 * v; q.rz += (hash(i, seed + 5) - .5) * spin * v; q.a *= 1 - v * .4; }); },
  /** letters stand up like cards from lying flat (or fall over: k from 1 to 0) */
  stand(g, t, o = {}) { const { dur = .28, lead = .05, from = -1.55, over = 1.6 } = o; g.forEach(q => { const k = clamp((t - q.t + lead) / dur); if (k <= 0) { q.a = 0; return; } const v = ease.outBack(k, over); q.rx += from * (1 - v); q.y -= q.h * .5 * (1 - Math.cos(from * (1 - v))); }); },
  /** column or line opens its spacing: k = extra distance in px between neighbours */
  spread(g, k, vert = false) { const n = g.length; g.forEach((q, i) => { const d = (i - (n - 1) / 2) * k; if (vert) q.y -= d; else q.x += d; }); },
};
export { hash, noise1, clamp, lerp, ease, seg, smooth, TAU };
