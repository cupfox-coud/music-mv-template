// Printed marks, used at any scale: bar codes, cut lines, register marks, warning stripes, stickers, bursts; text on circles; the sound as a line.
import { rng, TAU } from '../kit/util.js';
import { quadShape, tess, loopShape } from './shapes.js';
import { M } from '../kit/music.js';
import { PAL } from '../song.config.js';
/** bar code w × h; handles = bars (each has w). opts: seed, unit, color … (Shapes opts) */
export function barcode(S, o = {}) { const w = o.w ?? 600, h = o.h ?? 260, r = rng(o.seed ?? 4), u = o.unit ?? w / 95, parts = []; let x = -w / 2; while (x < w / 2 - u) { const a = u * r.pick([1, 1, 1, 2, 2, 3, 4]), b = u * r.pick([1, 1, 2, 2, 3]), k = Math.min(a, w / 2 - x); parts.push({ g: quadShape(k, h), x: x + k / 2 }); x += a + b; } return S.shapes(parts, { color: PAL.INK, ...o }); }
/** dashed cutting line through points [[x,y],…]; .draw = 0..1 draws it on; closed: true for a loop */
export function cutline(S, pts, o = {}) { const g = { pos: [], idx: [], loops: [pts] }; return S.shapes([{ g, line: true, open: !o.closed }], { lw: o.lw ?? 5, dash: o.dash ?? 34, stroke: o.color ?? PAL.INK, fill: false, ...o }); }
/** printer's register marks in the four corners of a w × h sheet */
export function tombo(S, o = {}) { const w = (o.w ?? 1760) / 2, h = (o.h ?? 920) / 2, L = o.len ?? 60, t = o.lw ?? 3, parts = []; for (const sx of [-1, 1]) for (const sy of [-1, 1]) { parts.push({ g: quadShape(L, t), x: sx * (w + L * .5), y: sy * h }, { g: quadShape(t, L), x: sx * w, y: sy * (h + L * .5) }, { g: quadShape(L * 1.5, t), x: sx * (w + L * .25), y: sy * (h + L * .42) }, { g: quadShape(t, L * 1.5), x: sx * (w + L * .42), y: sy * (h + L * .25) }); } return S.shapes(parts, { color: PAL.INK, ...o }); }
/** diagonal warning stripes on a plane; .uni({uShift}) moves them */
export function stripes(S, o = {}) { return S.plane({ w: 2400, h: 120, ...o, uniforms: { uCa: o.a ?? PAL.ACCENT, uCb: o.b ?? PAL.INK, uPitch: o.pitch ?? 90, uAng: o.ang ?? .78, uShift: 0, ...(o.uniforms || {}) }, frag: `float q=fract((px.x*cos(uAng)+px.y*sin(uAng)+uShift)/uPitch); float w=fwidth(q*1.)+1e-4; float k=smoothstep(.5-w,.5+w,q)*(1.-smoothstep(1.-w,1.,q)); c=mix(uCa,uCb,k); ${o.frag || ''}` }); }
/** star-shaped price flash */
export function starburst(S, o = {}) { const n = o.n ?? 22, r = o.r ?? 200, q = o.inner ?? .8, l = []; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU, k = i % 2 ? r * q : r; l.push([Math.cos(a) * k, Math.sin(a) * k]); } return S.shapes([{ g: loopShape([l]) }], { color: PAL.ACCENT, ...o }); }
/** small printed label: a frame with lines of text. text: 'line\nline'; returns {box, text} */
export function label(S, text, o = {}) { const t = S.type(text, { font: 'sans', size: 24, lead: 1.55, track: .04, color: o.color ?? PAL.INK, by: 'box', ax: 0, ay: 0, ...o, x: 0, y: 0, z: 0 }), w = t.size[0] + (o.pad ?? 26) * 2, h = t.size[1] + (o.pad ?? 26) * 2; const b = S.shapes([{ g: quadShape(w, h), line: true }], { lw: o.lw ?? 3, stroke: o.color ?? PAL.INK, fill: false, order: o.order, hud: o.hud }); b.position.set(o.x || 0, o.y || 0, o.z || 0); t.position.set((o.x || 0) - w / 2 + (o.pad ?? 26), (o.y || 0) + h / 2 - (o.pad ?? 26), o.z || 0); return { box: b, text: t, w, h }; }
/**
 * Text on a circle or a cylinder. kind 'wall': characters stand on a drum of radius r (axis y), readable from outside (from inside with inner: true); 'disc': characters run round a flat circle facing the camera.
 * Repeats the string until the ring is full. .turn(phase, k) sets angles for this frame (k: 0..1 how far the ring has closed)
 */
export function ringText(S, str, o = {}) {
  const r = o.r ?? 600, size = o.size ?? 120, kind = o.kind || 'wall'; let s = str, t = null; const one = S.type(str, { ...o, size, track: o.track ?? .1, x: 0, y: 0, z: 0, by: 'box' }), w1 = one.lay.w + size * (o.gap ?? .5); S.batches.splice(S.batches.indexOf(one), 1); one.parent.remove(one); one.dispose(); const n = o.once ? 1 : Math.max(1, Math.round(TAU * r / w1)); s = Array(n).fill(str).join(' '.repeat(1)); t = S.type(s, { ...o, size, track: o.track ?? .1, by: 'box', ax: 0, ay: .5 }); const span = o.once ? TAU * r : t.lay.w + size * .28; t.r = r;
  t.turn = (ph = 0, k = 1, R = r) => { t.g.forEach(g => { const a = g.hx / span * TAU * (o.once ? r / R : 1) * k + ph; if (kind === 'disc') { g.x = Math.sin(a) * (R + g.hy) - g.hx; g.y = Math.cos(a) * (R + g.hy) - g.hy; g.rz = -a; } else { const q = o.inner ? -a : a; g.x = Math.sin(q) * R - g.hx; g.z = Math.cos(q) * R; g.ry = o.inner ? q + Math.PI : q; } }); }; t.turn(0); return t;
}
/** the loudness of the song as an outline: points for time window [t - span, t] over width w, height h */
export function wave(S, o = {}) { const n = o.n ?? 160, w = o.w ?? 1700, bar = w / n * (o.fillRatio ?? .55), t = S.shapes(Array.from({ length: n }, (_, i) => ({ g: quadShape(bar, 1), x: (i + .5 - n / 2) * w / n })), { color: PAL.ACCENT, ...o }); t.play = (time, h = 200, span = 1.6) => t.items.forEach((g, i) => { const k = 1 - i / n, q = time - k * span; g.sy = 4 + h * (q < 0 ? 0 : M.loud(q, -30, -4) * (.35 + .65 * Math.abs(Math.sin(i * 12.9898 + Math.floor(q * 30) * 78.233)))); }); return t; }
