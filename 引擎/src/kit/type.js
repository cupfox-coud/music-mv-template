// Vector typography. All text is drawn from outlines in vendor/type/*.json, never from system fonts,
// so Japanese glyph shapes are always right and every glyph can be cut, split, extruded or animated.
import { clamp, lerp } from './util.js';
import { SONG } from '../song.config.js';
const FONT = {}, warned = new Set();
export async function loadFonts() {
  await Promise.all(SONG.fonts.map(async k => { const r = await fetch(`vendor/type/${k}.json`); if (!r.ok) throw new Error(`vendor/type/${k}.json 不存在：先运行 node tools/glyphs.mjs`); FONT[k] = await r.json(); }));
}
/** fonts that lend a character the chosen one does not have */
const FALL = SONG.fallback;
/** raw glyph: {w: advance, b:[x0,y0,x1,y1], d: path string, path: Path2D}; units 1000/em, y down, baseline 0 */
export function glyph(font, ch, vert = false, quiet = false) {
  let f = FONT[font], e = f?.g[ch];
  if (!e) { for (const k of FALL) if (FONT[k]?.g[ch]) { f = FONT[k]; e = f.g[ch]; break; } const id = font + ch; if (!quiet && !warned.has(id)) { warned.add(id); console.warn(`[type] "${ch}" missing in ${font}` + (e ? `, using ${f.key}` : ' - run node tools/glyphs.mjs')); } if (!e) return { w: 500, b: [0, 0, 0, 0], d: '', path: new Path2D(), asc: 880 }; }
  const s = vert && e.v ? e.v : e;
  s.path ??= new Path2D(s.d);
  return { w: e.w, b: s.b, d: s.d, path: s.path, asc: f.asc, cap: f.cap };
}
const isKana = c => c >= '\u3041' && c <= '\u30ff', isPunct = c => '、。，．・「」『』（）〈〉《》【】！？：；…‥※“”'.includes(c), isLatin = c => c < '\u2000';
/**
 * Lay out text. Markup: "\n" new line, "{死|し}" ruby (furigana).
 * opts: font, size(px), dir 'h'|'v', track(em, extra spacing), tight 0..1 (optical kerning of kana/punctuation, default .75),
 *       lead (line pitch in em), align 'start'|'center'|'end', rubyFont, rubySize(.3 em), rubyGap(.06 em),
 *       upright (vertical: keep latin upright), sizes: {ch: scale} per-character scale, fonts: {ch: font}
 * returns {w,h, ink:[x0,y0,x1,y1], glyphs:[{ch,x,y,s,rot,path,b,i,line,cx,cy,ruby,font}]}; origin = top-left of the em box block.
 */
export function layout(text, opts = {}) {
  const o = { font: 'mincho', size: 100, dir: 'h', track: 0, tight: .75, lead: 1.5, align: 'start', rubySize: .3, rubyGap: .06, ...opts };
  const V = o.dir === 'v', lines = [];
  for (const raw of String(text).split('\n')) {
    const it = []; let k = 0;
    while (k < raw.length) {
      const m = raw[k] === '{' && raw.slice(k).match(/^\{([^|}]+)\|([^}]+)\}/);
      if (m) { [...m[1]].forEach((c, j) => it.push({ ch: c, ruby: j ? null : m[2], span: [...m[1]].length })); k += m[0].length; }
      else { const c = String.fromCodePoint(raw.codePointAt(k)); it.push({ ch: c }); k += c.length; }
    }
    lines.push(it);
  }
  const S = o.size / 1000, glyphs = [], ext = []; let n = 0;
  lines.forEach((it, li) => {
    let pen = 0; const row = [];
    for (const q of it) {
      if (q.ch === ' ' || q.ch === '　') { pen += o.size * (q.ch === ' ' ? .28 : 1) + o.track * o.size; continue; }
      const fk = o.fonts?.[q.ch] || o.font, sc = (o.sizes?.[q.ch] || 1), s = S * sc;
      const lat = isLatin(q.ch), rot = V && (lat && !o.upright) ? Math.PI / 2 : 0, g = glyph(fk, q.ch, V && !rot);
      const squeeze = (isKana(q.ch) || isPunct(q.ch)) ? o.tight : lat ? 0 : o.tight * .12, sb = 45;
      let adv, off;
      if (!V || rot) { const a = g.w, t = g.b[2] - g.b[0] + sb * 2; adv = lerp(a, Math.min(a, t), squeeze); off = lerp(0, Math.min(a, t) < a ? sb - g.b[0] : 0, squeeze); }
      else { const a = 1000, t = g.b[3] - g.b[1] + sb * 2; adv = lerp(a, Math.min(a, t), squeeze); off = lerp(0, t < a ? sb - (g.b[1] + g.asc) : 0, squeeze); }
      row.push({ ch: q.ch, g, s, rot, pen: pen + off * s, adv: adv * s, start: pen, sc, fk, q }); pen += adv * s + o.track * o.size;
    }
    ext.push(Math.max(0, pen - o.track * o.size)); lines[li] = row;
  });
  const long = Math.max(1, ...ext), pitch = o.size * o.lead, across = o.size + pitch * (lines.length - 1);
  const w = V ? across : long, h = V ? long : across;
  let ink = [1e9, 1e9, -1e9, -1e9];
  const push = (ch, g, x, y, s, rot, line, ruby, font) => {
    const [a, b, c, d] = g.b, q = rot ? [x - d * s, y + a * s, x - b * s, y + c * s] : [x + a * s, y + b * s, x + c * s, y + d * s];
    if (c > a) ink = [Math.min(ink[0], q[0]), Math.min(ink[1], q[1]), Math.max(ink[2], q[2]), Math.max(ink[3], q[3])];
    glyphs.push({ ch, x, y, s, rot, path: g.path, d: g.d, b: g.b, box: q, cx: (q[0] + q[2]) / 2, cy: (q[1] + q[3]) / 2, i: n++, line, ruby: !!ruby, font });
  };
  lines.forEach((row, li) => {
    const shift = (long - ext[li]) * ({ start: 0, center: .5, end: 1 })[o.align], asc = (r) => r.g.asc * r.s;
    for (const r of row) {
      if (V) { const cx = w - o.size / 2 - li * pitch;
        if (r.rot) push(r.ch, r.g, cx - (r.g.cap || 700) * r.s / 2, shift + r.pen, r.s, r.rot, li, false, r.fk);
        else push(r.ch, r.g, cx - r.g.w * r.s / 2, shift + r.pen + asc(r), r.s, 0, li, false, r.fk);
      } else push(r.ch, r.g, shift + r.pen, li * pitch + (glyph(o.font, 'あ', false, true).asc || 880) * S, r.s, 0, li, false, r.fk);
    }
    row.forEach((r, i) => {
      if (!r.q.ruby) return;
      const last = row[Math.min(row.length - 1, i + r.q.span - 1)], a = shift + r.start, b = shift + last.start + last.adv, rs = o.size * o.rubySize / 1000, cs = [...r.q.ruby], rf = o.rubyFont || o.font;
      const cell = Math.max(o.size * o.rubySize, Math.min((b - a) / cs.length, o.size * o.rubySize * 1.5)), start = (a + b) / 2 - cell * cs.length / 2;
      cs.forEach((c, j) => { const g = glyph(rf, c, V), m = start + cell * (j + .5);
        if (V) push(c, g, w - li * pitch + o.size * (o.rubyGap + o.rubySize / 2) - g.w * rs / 2, m + (g.asc - 500) * rs, rs, 0, li, true, rf);
        else push(c, g, m - g.w * rs / 2, li * pitch - o.size * (o.rubyGap + o.rubySize) + g.asc * rs, rs, 0, li, true, rf); });
    });
  });
  if (ink[0] > ink[2]) ink = [0, 0, w, h];
  return { w, h, ink, glyphs, opts: o };
}
/**
 * Draw a layout (or a string + opts) on a 2D canvas context.
 * style: x,y, ax,ay (anchor 0..1 of the block), fill, stroke, lw, alpha, each(g)-> false | {dx,dy,sc,rot,alpha,fill} (per-glyph transform about its centre)
 */
export function drawText(ctx, lay, style = {}) {
  if (typeof lay === 'string') lay = layout(lay, style);
  const { x = 0, y = 0, ax = 0, ay = 0, fill = '#000', stroke, lw = 0, alpha = 1, each } = style, ox = x - ax * lay.w, oy = y - ay * lay.h;
  for (const g of lay.glyphs) {
    const e = each ? each(g) : null; if (e === false) continue;
    ctx.save(); ctx.globalAlpha *= alpha * (e?.alpha ?? 1); ctx.translate(ox + (e?.dx || 0), oy + (e?.dy || 0));
    if (e?.sc !== undefined || e?.rot) { ctx.translate(g.cx, g.cy); ctx.rotate(e.rot || 0); ctx.scale(e.sc ?? 1, e.sc ?? 1); ctx.translate(-g.cx, -g.cy); }
    ctx.translate(g.x, g.y); if (g.rot) ctx.rotate(g.rot); ctx.scale(g.s, g.s);
    if (stroke && lw) { ctx.lineJoin = 'round'; ctx.lineWidth = lw / g.s; ctx.strokeStyle = e?.stroke || stroke; ctx.stroke(g.path); }
    const f = e?.fill || fill; if (f && f !== 'none') { ctx.fillStyle = f; ctx.fill(g.path); }
    ctx.restore();
  }
  return lay;
}
/** parse a glyph's outline into contours: [{pts:[[x,y]..] (flattened), cmds, b:[x0,y0,x1,y1], area}] in 1000/em units */
export function contours(font, ch, steps = 10) {
  const { d } = glyph(font, ch), out = []; let cur = null, x = 0, y = 0;
  for (const m of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const a = m[2].trim() ? m[2].trim().split(/\s+/).map(Number) : [];
    if (m[1] === 'M') { cur = { pts: [[a[0], a[1]]], d: `M${a.join(' ')}` }; out.push(cur); }
    else if (m[1] === 'L') { cur.pts.push([a[0], a[1]]); cur.d += `L${a.join(' ')}`; }
    else if (m[1] === 'Q') { for (let i = 1; i <= steps; i++) { const k = i / steps, u = 1 - k; cur.pts.push([u * u * x + 2 * u * k * a[0] + k * k * a[2], u * u * y + 2 * u * k * a[1] + k * k * a[3]]); } cur.d += `Q${a.join(' ')}`; }
    else if (m[1] === 'C') { for (let i = 1; i <= steps; i++) { const k = i / steps, u = 1 - k; cur.pts.push([u ** 3 * x + 3 * u * u * k * a[0] + 3 * u * k * k * a[2] + k ** 3 * a[4], u ** 3 * y + 3 * u * u * k * a[1] + 3 * u * k * k * a[3] + k ** 3 * a[5]]); } cur.d += `C${a.join(' ')}`; }
    else cur.d += 'Z';
    if (a.length) { x = a[a.length - 2]; y = a[a.length - 1]; }
  }
  for (const c of out) { let A = 0, b = [1e9, 1e9, -1e9, -1e9]; c.pts.forEach((p, i) => { const q = c.pts[(i + 1) % c.pts.length]; A += p[0] * q[1] - q[0] * p[1]; b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]; }); c.area = A / 2; c.b = b; c.path = new Path2D(c.d); }
  return out;
}
