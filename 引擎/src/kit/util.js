// Pure helpers. Everything here is a function of its arguments only (deterministic).
export const W = 1920, H = 1080, TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, k) => a + (b - a) * k;
export const mix = lerp;
/** normalised progress of t inside [a,b], clamped 0..1 */
export const seg = (t, a, b) => b === a ? (t >= a ? 1 : 0) : clamp((t - a) / (b - a));
export const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const F = n => n / 60;                       // n frames at 60fps in seconds
export const deg = d => d * Math.PI / 180;

const c1 = 1.70158, c3 = c1 + 1;
export const ease = {
  linear: x => clamp(x),
  inQuad: x => (x = clamp(x)) * x, outQuad: x => 1 - (1 - (x = clamp(x))) ** 2, inOutQuad: x => (x = clamp(x)) < .5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2,
  inCubic: x => clamp(x) ** 3, outCubic: x => 1 - (1 - clamp(x)) ** 3, inOutCubic: x => (x = clamp(x)) < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2,
  inQuart: x => clamp(x) ** 4, outQuart: x => 1 - (1 - clamp(x)) ** 4, inOutQuart: x => (x = clamp(x)) < .5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2,
  inExpo: x => (x = clamp(x)) === 0 ? 0 : 2 ** (10 * x - 10), outExpo: x => (x = clamp(x)) === 1 ? 1 : 1 - 2 ** (-10 * x),
  inOutExpo: x => (x = clamp(x)) === 0 ? 0 : x === 1 ? 1 : x < .5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2,
  inSine: x => 1 - Math.cos(clamp(x) * Math.PI / 2), outSine: x => Math.sin(clamp(x) * Math.PI / 2), inOutSine: x => -(Math.cos(Math.PI * clamp(x)) - 1) / 2,
  inBack: x => c3 * (x = clamp(x)) ** 3 - c1 * x * x, outBack: (x, s = c1) => 1 + (s + 1) * (clamp(x) - 1) ** 3 + s * (clamp(x) - 1) ** 2,
  outElastic: x => (x = clamp(x)) === 0 ? 0 : x === 1 ? 1 : 2 ** (-10 * x) * Math.sin((x * 10 - .75) * TAU / 3) + 1,
  outBounce: x => { x = clamp(x); const n = 7.5625, d = 2.75; return x < 1 / d ? n * x * x : x < 2 / d ? n * (x -= 1.5 / d) * x + .75 : x < 2.5 / d ? n * (x -= 2.25 / d) * x + .9375 : n * (x -= 2.625 / d) * x + .984375; },
};
/** eased value from a to b while t goes t0 -> t1 */
export const tween = (t, t0, t1, a, b, e = ease.outCubic) => a + (b - a) * e(seg(t, t0, t1));
/** piecewise keyframes: kf(t, [[t0,v0],[t1,v1,ease],...]) ; v may be number or array */
export function kf(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) {
    const [a, va] = keys[i - 1], [b, vb, e = ease.inOutCubic] = keys[i], k = e(seg(t, a, b));
    return Array.isArray(va) ? va.map((v, j) => lerp(v, vb[j], k)) : lerp(va, vb, k);
  }
  return keys[keys.length - 1][1];
}
/** damped oscillation after t0, returns -1..1 */
export const ring = (t, t0, freq = 6, decay = 6) => t < t0 ? 0 : Math.exp(-(t - t0) * decay) * Math.cos((t - t0) * freq * TAU);

/** screen shake offset [dx,dy] for K.post.shake: `frames` frames at 60 fps after t0, then exactly 0 */
export const shake = (t, t0, amp = 24, frames = 3, ang = 1.25) => { const k = Math.floor((t - t0) * 60 + .01); if (k < 0 || k >= frames) return [0, 0]; const a = [1, -.62, .34, -.18][k] * amp; return [Math.cos(ang) * a, Math.sin(ang) * a]; };

export const hash = (n, s = 0) => { let x = Math.imul((n | 0) ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul((s | 0) + 0x7F4A7C15, 0xC2B2AE35); x ^= x >>> 15; x = Math.imul(x, 0x2C1B3C6D); x ^= x >>> 12; x = Math.imul(x, 0x297A2D39); x ^= x >>> 15; return (x >>> 0) / 4294967296; };
/** seeded generator for build-time randomness: const r = rng(7); r(), r.range(a,b), r.pick(arr) */
export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0;
  const r = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  r.range = (x, y) => x + (y - x) * r(); r.int = (x, y) => Math.floor(x + (y - x + 1) * r()); r.pick = q => q[Math.floor(r() * q.length)]; r.sign = () => r() < .5 ? -1 : 1;
  r.gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());
  return r;
}
/** smooth 1-D value noise, -1..1 */
export function noise1(x, seed = 0) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i, seed), hash(i + 1, seed), u) * 2 - 1; }
export function noise2(x, y, seed = 0) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h = (a, b) => hash(a * 73856093 ^ b * 19349663, seed); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v) * 2 - 1; }

/** '#RRGGBB' -> [r,g,b] 0..1, raw sRGB (what the 2D pipeline works in) */
export const rgb = h => { if (Array.isArray(h)) return h; h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
export const hex = c => '#' + c.map(v => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('');
export const mixHex = (a, b, k) => { a = rgb(a); b = rgb(b); return hex(a.map((v, i) => lerp(v, b[i], k))); };
export const rgba = (h, a = 1) => { const c = rgb(h); return `rgba(${c.map(v => Math.round(v * 255)).join(',')},${a})`; };
