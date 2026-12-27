// Vector shapes in 3-D space. A Shapes batch is one mesh (fill, optional outline, optional thickness) whose parts all have their own handle:
// position, rotation, scale, colour, glow, cut line, four free numbers. Text is a batch with one handle per character, plus one chip and one cell per character if wanted.
import * as THREE from 'three';
import { glyph, layout } from '../kit/type.js';
import { LIB, LIBV } from './glsl.js';
import { lin, U, setU, BLEND } from './core.js';
import { PAL } from '../song.config.js';
const T = THREE, V2 = (x, y) => new T.Vector2(x, y);

/** 'M x y L … Q … C … Z' (y down, absolute) -> closed loops of points, y down */
export function flatten(d, seg = 8) {
  const out = []; let c = null, x = 0, y = 0; const put = (a, b) => { const l = c[c.length - 1]; if (!l || Math.abs(l[0] - a) + Math.abs(l[1] - b) > 1e-4) c.push([a, b]); };
  for (const m of d.matchAll(/([MLHVQCZ])([^MLHVQCZ]*)/g)) {
    const a = m[2].trim() ? m[2].trim().split(/[\s,]+/).map(Number) : [];
    if (m[1] === 'M') { c = []; out.push(c); put(a[0], a[1]); x = a[0]; y = a[1]; for (let i = 2; i < a.length; i += 2) { put(a[i], a[i + 1]); x = a[i]; y = a[i + 1]; } }
    else if (m[1] === 'L') for (let i = 0; i < a.length; i += 2) { put(a[i], a[i + 1]); x = a[i]; y = a[i + 1]; }
    else if (m[1] === 'H') { x = a[0]; put(x, y); } else if (m[1] === 'V') { y = a[0]; put(x, y); }
    else if (m[1] === 'Q') for (let j = 0; j < a.length; j += 4) { const [x1, y1, x2, y2] = a.slice(j, j + 4); for (let i = 1; i <= seg; i++) { const k = i / seg, u = 1 - k; put(u * u * x + 2 * u * k * x1 + k * k * x2, u * u * y + 2 * u * k * y1 + k * k * y2); } x = x2; y = y2; }
    else if (m[1] === 'C') for (let j = 0; j < a.length; j += 6) { const [x1, y1, x2, y2, x3, y3] = a.slice(j, j + 6); for (let i = 1; i <= seg; i++) { const k = i / seg, u = 1 - k; put(u ** 3 * x + 3 * u * u * k * x1 + 3 * u * k * k * x2 + k ** 3 * x3, u ** 3 * y + 3 * u * u * k * y1 + 3 * u * k * k * y2 + k ** 3 * y3); } x = x3; y = y3; }
  }
  for (const l of out) { const a = l[0], b = l[l.length - 1]; if (l.length > 1 && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-3) l.pop(); } return out.filter(l => l.length > 2);
}
export const area = l => { let A = 0; for (let i = 0, n = l.length; i < n; i++) { const p = l[i], q = l[(i + 1) % n]; A += p[0] * q[1] - q[0] * p[1]; } return A / 2; };
export const inside = (p, l) => { let k = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) k = !k; return k; };
/** loops (y up) -> {pos:[x,y…], idx:[…], loops} ; loops turning the same way as the biggest one are solid, the others are holes */
export function tess(loops) {
  const A = loops.map(area); let big = 0; A.forEach((a, i) => { if (Math.abs(a) > Math.abs(A[big])) big = i; }); const sg = Math.sign(A[big]) || 1, solid = [], pos = [], idx = [];
  loops.forEach((l, i) => { if (A[i] * sg > 0) solid.push({ l, a: Math.abs(A[i]), h: [] }); });
  loops.forEach((l, i) => { if (A[i] * sg > 0) return; let best = null; for (const s of solid) if (s.a > Math.abs(A[i]) && inside(l[0], s.l) && (!best || s.a < best.a)) best = s; best?.h.push(l); });
  for (const s of solid) { const o = pos.length / 2, all = [s.l, ...s.h].flat(); for (const p of all) pos.push(p[0], p[1]); for (const f of T.ShapeUtils.triangulateShape(s.l.map(p => V2(...p)), s.h.map(h => h.map(p => V2(...p))))) idx.push(o + f[0], o + f[1], o + f[2]); }
  return { pos, idx, loops, sg };
}
const GEO = new Map();
/** outline of a character in em units, y up, origin = centre of its ink */
export function glyphShape(font, ch, vert = false, seg = 8) {
  const k = font + ch + (vert ? '|' : '-') + seg; let g = GEO.get(k); if (g) return g; const q = glyph(font, ch, vert), cx = (q.b[0] + q.b[2]) / 2, cy = (q.b[1] + q.b[3]) / 2;
  g = tess(flatten(q.d, seg).map(l => l.map(p => [(p[0] - cx) / 1000, -(p[1] - cy) / 1000]))); g.w = (q.b[2] - q.b[0]) / 1000; g.h = (q.b[3] - q.b[1]) / 1000; GEO.set(k, g); return g;
}

const ROW = 6, VERT = /* glsl */`
precision highp sampler2D; uniform sampler2D uG; uniform float uT,uL,uP,uLw,uDepth; attribute float aI; attribute vec2 aUV; attribute vec3 aNrm;
varying vec2 vB,vP; varying vec4 vC,vE,vX; varying vec3 vW,vN; varying float vA,vGain,vF; flat varying float vI;
#ifdef STROKE
attribute vec4 aS; varying vec3 vS;
#endif
DECL
vec4 gt(int k){ return texelFetch(uG,ivec2(k,int(aI+.5)),0); }
vec3 turn(vec3 p,vec3 r){ float c=cos(r.z),s=sin(r.z); p.xy=vec2(c*p.x-s*p.y,s*p.x+c*p.y); c=cos(r.x); s=sin(r.x); p.yz=vec2(c*p.y-s*p.z,s*p.y+c*p.z); c=cos(r.y); s=sin(r.y); p.xz=vec2(c*p.x+s*p.z,-s*p.x+c*p.z); return p; }
void main(){ vec4 a=gt(0),b=gt(1),s=gt(2),c=gt(3); vE=gt(4); vX=gt(5); vec3 p=position; float I=aI;
#ifdef STROKE
  p.xy+=aS.xy*uLw*.5; vS=vec3(aS.zw,sign(aS.x+aS.y));
#endif
  vP=p.xy; vB=aUV; vC=c; vA=a.w; vGain=s.w; vI=aI; vF=aNrm.z; vec3 n=aNrm; VPRE
  p.x+=p.y*b.w; p*=s.xyz; p=turn(p,b.xyz); n=turn(n/max(abs(s.xyz),1e-4),b.xyz); p+=a.xyz; VERTHOOK
  vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*n); gl_Position=projectionMatrix*viewMatrix*w; if(a.w<=0.) gl_Position=vec4(2.,2.,2.,1.); }`;
const FRAG = LIB + /* glsl */`
uniform float uT,uL,uP,uA,uGain,uLw; uniform vec3 uCol; uniform vec2 uDash; uniform float uDraw; uniform vec4 uFog; uniform vec3 uFogC; uniform vec4 uLitD; uniform vec3 uLitC,uLitA; varying vec2 vB,vP; varying vec4 vC,vE,vX; varying vec3 vW,vN; varying float vA,vGain,vF; flat varying float vI;
#ifdef STROKE
varying vec3 vS;
#endif
DECL
void main(){ vec3 c=mix(uCol,vC.rgb,vC.a); float a=vA*uA; vec2 scr=gl_FragCoord.xy/vec2(1920.,1080.);
  if(vE.z!=0.){ float d=(dot(vP,vec2(cos(vE.x),sin(vE.x)))-vE.y)*vE.z; a*=aa(d); }
#ifdef STROKE
  float arc=vS.x, tot=vS.y; if(uDash.x>0.){ float f=mod(arc+uDash.y,uDash.x)-uDash.x*.3; a*=aa(abs(f)-uDash.x*.3); } a*=step(arc,tot*(uDraw+vX.w));
#endif
  FRAGHOOK
  if(uLitD.w>0.){ vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.); float k=dot(n,normalize(uLitD.xyz)); c*=mix(vec3(1.),uLitA+uLitC*max(k,0.),uLitD.w); }
  c*=vGain*uGain; if(uFog.x>0.){ float f=smoothstep(uFog.y,uFog.z,length(vW-cameraPosition))*uFog.x; c=mix(c,uFogC,f); }
  if(a<.004) discard; gl_FragColor=vec4(c,a); }`;
/** fresh state of a part. x y z: offset from home (px), rx ry rz, s (all) sx sy sz, skew, a, gain (glow), col (hex or linear, null = batch colour), cut: [angle, offset, side] keeps the side where the text is behind the line, e: 4 free numbers for hooks */
const fresh = () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, sx: 1, sy: 1, sz: 1, skew: 0, a: 1, gain: 1, col: null, cut: null, e: null });
const KEYS = Object.keys(fresh());
export class Shapes extends T.Group {
  /** parts: [{g: tess result, k: scale, x, y, z (home), uv?: [x0,y0,x1,y1] box for vB, line?: true (outline only), fillOnly?}] */
  constructor(parts, o = {}) {
    super(); this.o = o; this.isShapes = true; const n = this.n = parts.length, B = o.box || [-960, -540, 960, 540], dep = o.depth || 0; this.items = parts.map((p, i) => Object.assign(fresh(), { i, hx: p.x || 0, hy: p.y || 0, hz: p.z || 0, w: (p.g.w || 0) * (p.k || 1), h: (p.g.h || 0) * (p.k || 1) }, p.data)); this.base = null;
    this.data = new Float32Array(ROW * 4 * Math.max(1, n)); this.tex = new T.DataTexture(this.data, ROW, Math.max(1, n), T.RGBAFormat, T.FloatType); this.tex.needsUpdate = true;
    const pos = [], nrm = [], uv = [], id = [], idx = [], sp = [], ss = [], sid = [], suv = [], sidx = []; const UV = (x, y) => [(x - B[0]) / (B[2] - B[0] || 1), (y - B[1]) / (B[3] - B[1] || 1)];
    parts.forEach((p, i) => {
      const k = p.k || 1, hx = p.x || 0, hy = p.y || 0, P = p.g.pos, box = p.uv, U0 = box ? (x, y) => [(x - box[0]) / (box[2] - box[0]), (y - box[1]) / (box[3] - box[1])] : (x, y) => UV(hx + x, hy + y);
      const dp = p.flat ? 0 : dep; if (!p.line) for (const side of dp ? [1, -1] : [0]) { const o0 = pos.length / 3; for (let j = 0; j < P.length; j += 2) { const x = P[j] * k, y = P[j + 1] * k; pos.push(x, y, side * dp / 2); nrm.push(0, 0, side < 0 ? -1 : 1); uv.push(...U0(x, y)); id.push(i); } for (const q of p.g.idx) idx.push(o0 + q); }
      if (dp && !p.line) for (const l of p.g.loops) { const m = l.length; for (let j = 0; j < m; j++) { const a = l[j], b = l[(j + 1) % m], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, sg = p.g.sg || 1, nx = dy / L * sg, ny = -dx / L * sg, o0 = pos.length / 3; for (const [q, z] of [[a, 1], [b, 1], [a, -1], [b, -1]]) { pos.push(q[0] * k, q[1] * k, z * dep / 2); nrm.push(nx, ny, 0); uv.push(...U0(q[0] * k, q[1] * k)); id.push(i); } idx.push(o0, o0 + 1, o0 + 2, o0 + 1, o0 + 3, o0 + 2); } }
      if ((o.lw || p.line) && !p.fillOnly) for (const l of p.g.loops) {
        const m = l.length, open = p.open, len = []; let tot = 0; for (let j = 0; j < m; j++) { len.push(tot); const a = l[j], b = l[(j + 1) % m]; if (!(open && j === m - 1)) tot += Math.hypot(b[0] - a[0], b[1] - a[1]) * k; }
        const cnt = open ? m : m + 1, o0 = sp.length / 3; for (let j = 0; j < cnt; j++) { const q = l[j % m], a = open && j === 0 ? q : l[(j - 1 + m) % m], b = open && j === m - 1 ? q : l[(j + 1) % m]; let ax = q[0] - a[0], ay = q[1] - a[1], bx = b[0] - q[0], by = b[1] - q[1]; const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by); if (la > 0) { ax /= la; ay /= la; } else { ax = bx / (lb || 1); ay = by / (lb || 1); } if (lb > 0) { bx /= lb; by /= lb; } else { bx = ax; by = ay; } let nx = -(ay + by), ny = ax + bx; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl; const mt = 1 / Math.max(.5, nx * -by + ny * bx); const arc = j === m ? tot : len[j]; for (const sd of [1, -1]) { sp.push(q[0] * k, q[1] * k, dp ? dp / 2 + .2 : 0); ss.push(nx * mt * sd, ny * mt * sd, arc, tot); sid.push(i); suv.push(...U0(q[0] * k, q[1] * k)); } }
        for (let j = 0; j < cnt - 1; j++) { const a = o0 + j * 2; sidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
    });
    this.u = U({ uT: 0, uL: 0, uP: 0, uLw: o.lw || 2, uA: o.alpha ?? 1, uGain: o.gain ?? 1, uCol: o.color ?? PAL.PAPER, uDash: [o.dash || 0, 0], uDraw: 1, uDepth: dep, uFog: [0, 0, 1, 0], uFogC: [0, 0, 0], uLitD: o.lit ? [...(o.lit.dir || [.4, .7, .6]), o.lit.amount ?? 1] : [0, 0, 1, 0], uLitC: o.lit?.color ?? [.9, .9, .9], uLitA: o.lit?.amb ?? [.25, .25, .25], ...(o.shared || {}), ...(o.uniforms || {}) }); this.u.uG = { value: this.tex };
    const sub = (s, st) => s.replaceAll('DECL', (o.decl || '') + decl(o.uniforms) + (o.fn || '')).replace('VPRE', o.vpre || '').replace('VERTHOOK', o.vert || '').replace('FRAGHOOK', (st ? o.strokeFrag : o.frag) || '');
    const mk = (st, u) => new T.ShaderMaterial({ vertexShader: LIBV + sub(VERT, st), fragmentShader: sub(FRAG, st), uniforms: u, defines: st ? { STROKE: 1 } : {}, transparent: true, depthTest: o.depthTest ?? true, depthWrite: o.depthWrite ?? true, side: T.DoubleSide, ...BLEND[o.blend || 'normal'], ...(o.stencil || {}) });
    const add = (g, m, name) => { const q = new T.Mesh(g, m); q.frustumCulled = false; q.renderOrder = o.order || 0; q.name = name; this.add(q); return q; };
    if (idx.length && o.fill !== false) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('aNrm', new T.Float32BufferAttribute(nrm, 3)); g.setAttribute('aUV', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('aI', new T.Float32BufferAttribute(id, 1)); g.setIndex(idx); this.fill = add(g, mk(false, this.u), 'fill'); }
    if (sidx.length) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(sp, 3)); g.setAttribute('aS', new T.Float32BufferAttribute(ss, 4)); g.setAttribute('aUV', new T.Float32BufferAttribute(suv, 2)); g.setAttribute('aI', new T.Float32BufferAttribute(sid, 1)); g.setAttribute('aNrm', new T.Float32BufferAttribute(new Float32Array(sp.length).map((_, i) => i % 3 === 2 ? 1 : 0), 3)); g.setIndex(sidx); this.su = { ...this.u, uCol: { value: new T.Vector3(...lin(o.stroke ?? o.color ?? PAL.PAPER)) }, uGain: { value: o.strokeGain ?? o.gain ?? 1 }, uA: { value: o.strokeAlpha ?? o.alpha ?? 1 } }; this.line = add(g, mk(true, this.su), 'line'); }
    this.commit();
  }
  /** the present state of the handles becomes what every frame starts from */
  rest() { this.base = this.items.map(g => { const b = {}; for (const k of KEYS) b[k] = Array.isArray(g[k]) ? [...g[k]] : g[k]; return b; }); return this; }
  reset() { const f = fresh(); this.items.forEach((g, i) => { const b = this.base?.[i] || f; for (const k of KEYS) g[k] = b[k]; }); }
  each(f) { this.items.forEach(f); return this; }
  uni(o) { for (const k in o) { setU(this.u[k], o[k]); if (this.su && this.su[k] && this.su[k] !== this.u[k] && !['uCol', 'uGain', 'uA'].includes(k)) setU(this.su[k], o[k]); } return this; }
  set color(c) { this.u.uCol.value.set(...lin(c)); } set stroke(c) { this.su?.uCol.value.set(...lin(c)); } set alpha(a) { this.u.uA.value = a; } set strokeAlpha(a) { if (this.su) this.su.uA.value = a; } set gain(a) { this.u.uGain.value = a; } set strokeGain(a) { if (this.su) this.su.uGain.value = a; }
  set lw(v) { this.u.uLw.value = v; } set draw(v) { this.u.uDraw.value = v; } set dash(v) { this.u.uDash.value.set(...(Array.isArray(v) ? v : [v, 0])); }
  commit() {
    const d = this.data; let j = 0; for (const g of this.items) { const c = g.col ? lin(g.col) : null, q = g.cut, e = g.e; d[j] = g.hx + g.x; d[j + 1] = g.hy + g.y; d[j + 2] = g.hz + g.z; d[j + 3] = g.a; d[j + 4] = g.rx; d[j + 5] = g.ry; d[j + 6] = g.rz; d[j + 7] = g.skew; d[j + 8] = g.s * g.sx; d[j + 9] = g.s * g.sy; d[j + 10] = g.s * g.sz; d[j + 11] = g.gain; if (c) { d[j + 12] = c[0]; d[j + 13] = c[1]; d[j + 14] = c[2]; d[j + 15] = 1; } else d[j + 15] = 0; if (q) { d[j + 16] = q[0]; d[j + 17] = q[1]; d[j + 18] = q[2] ?? 1; } else d[j + 18] = 0; if (e) { d[j + 20] = e[0] || 0; d[j + 21] = e[1] || 0; d[j + 22] = e[2] || 0; d[j + 23] = e[3] || 0; } else d[j + 20] = d[j + 21] = d[j + 22] = d[j + 23] = 0; j += ROW * 4; } this.tex.needsUpdate = true;
  }
  dispose() { this.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); this.tex.dispose(); }
}
/** GLSL declarations for a uniforms object */
export function decl(u) { if (!u) return ''; let s = ''; for (const k in u) { let v = u[k]; if (v && v.isUniform) v = v.value; else if (v && typeof v === 'object' && 'value' in v && !v.isTexture) v = v.value; const t = typeof v === 'number' ? 'float' : typeof v === 'string' ? 'vec3' : v === null || v?.isTexture ? 'sampler2D' : Array.isArray(v) ? (typeof v[0] === 'number' ? (v.length > 4 ? `float ${k}[${v.length}]` : 'vec' + v.length) : `vec${v[0].isVector4 ? 4 : v[0].isVector3 ? 3 : 2} ${k}[${v.length}]`) : v.isVector2 ? 'vec2' : v.isVector3 ? 'vec3' : v.isVector4 ? 'vec4' : v.isMatrix3 ? 'mat3' : v.isMatrix4 ? 'mat4' : 'float'; s += t.includes('[') ? `uniform ${t};\n` : `uniform ${t} ${k};\n`; } for (const [k, f] of [['tA', 'A'], ['tB', 'B']]) if (k in u) s += `vec3 ${f}(vec2 u){ return texture2D(${k},clamp(u,vec2(.0005),vec2(.9995))).rgb; } vec3 ${f}m(vec2 u){ return texture2D(${k},1.-abs(1.-mod(u,2.))).rgb; }\n`; return s; }
export const quadShape = (w, h, r = 0) => { if (!r) return Object.assign(tess([[[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]]), { w, h }); const l = [], c = [[w / 2 - r, -h / 2 + r, -90], [w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180]]; for (const [x, y, a] of c) for (let i = 0; i <= 6; i++) { const q = (a + i * 15) * Math.PI / 180; l.push([x + Math.cos(q) * r, y + Math.sin(q) * r]); } return Object.assign(tess([l]), { w, h }); };
export const discShape = (r, n = 64, r2 = 0) => { const ring = (q, s) => Array.from({ length: n }, (_, i) => { const a = s * i / n * Math.PI * 2; return [Math.cos(a) * q, Math.sin(a) * q]; }); return Object.assign(tess(r2 ? [ring(r, 1), ring(r2, -1)] : [ring(r, 1)]), { w: r * 2, h: r * 2 }); };
/** a path string (y down, own units) as a shape, centred on its box; k = scale */
export const pathShape = (d, k = 1, seg = 10) => { const L = flatten(d, seg); let b = [1e9, 1e9, -1e9, -1e9]; for (const l of L) for (const p of l) b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]; const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; return Object.assign(tess(L.map(l => l.map(p => [(p[0] - cx) * k, -(p[1] - cy) * k]))), { w: (b[2] - b[0]) * k, h: (b[3] - b[1]) * k }); };
/** loops of points (y up) as a shape */
export const loopShape = loops => { let b = [1e9, 1e9, -1e9, -1e9]; for (const l of loops) for (const p of l) b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]; return Object.assign(tess(loops), { w: b[2] - b[0], h: b[3] - b[1] }); };

/**
 * Text. opts = layout opts (font, size, dir 'h'|'v', track, tight, lead, align, rubySize …) and
 *   ax, ay      anchor 0..1 of the ink box (default .5,.5; ay counts from the top), by: 'ink' | 'box'
 *   color, gain, alpha, lw + stroke (outline), fill:false (outline only), depth (thickness), dash, seg (curve quality)
 *   chips: '#hex' | true   one square per character behind it (T.chips[i]);  cells: true   one thin frame per character (T.cells[i])
 * result: Shapes with .g (handles of the characters: ch, i, line, ruby, hx, hy …), .chips, .cells, .size [w,h] of the ink, .lay
 */
export function makeType(str, o = {}) {
  const lay = typeof str === 'string' ? layout(str, { font: 'mincho', size: 200, ...o }) : str, size = lay.opts.size, V = lay.opts.dir === 'v', I = o.by === 'box' ? [0, 0, lay.w, lay.h] : lay.ink, ox = I[0] + (o.ax ?? .5) * (I[2] - I[0]), oy = I[1] + (o.ay ?? .5) * (I[3] - I[1]), seg = o.seg || (size > 700 ? 14 : size > 300 ? 10 : size > 120 ? 6 : 4);
  const gs = lay.glyphs, n = gs.length, parts = [], cell = o.cell ?? 1.06, body = [];
  gs.forEach((g, i) => { const shp = glyphShape(g.font, g.ch, V && !g.rot, seg), k = g.s * 1000; body.push({ g: shp, k, x: g.cx - ox, y: -(g.cy - oy), data: { ch: g.ch, line: g.line, ruby: g.ruby, k, turn: g.rot || 0 } }); });
  const chips = [], cells = [], box = [I[0] - ox, -(I[3] - oy), I[2] - ox, -(I[1] - oy)];
  const sq = (g, q) => { const e = g.s * 1000 * cell, w = Math.max(e, q.w * q.k * 1.12), h = Math.max(e, q.h * q.k * 1.12); return V ? [e, Math.max(e * .62, q.h * q.k * 1.16)] : [Math.max(e * .62, Math.min(w, Math.max(q.w * q.k * 1.16, e * .7))), e]; };
  if (o.chips) gs.forEach((g, i) => { const b = body[i], [w, h] = sq(g, { ...b.g, w: b.g.w, h: b.g.h, k: b.k }); chips.push({ g: quadShape(w, h), x: b.x, y: V ? b.y : -(g.line * size * (lay.opts.lead || 1.5) + size * .5 - oy), z: -(o.depth || 0) / 2 - .6, flat: true, fillOnly: true, data: { col: typeof o.chips === 'string' ? o.chips : PAL.ACCENT, a: 0 } }); });
  if (o.cells) gs.forEach((g, i) => { const b = body[i], [w, h] = sq(g, { ...b.g, w: b.g.w, h: b.g.h, k: b.k }); cells.push({ g: quadShape(w, h), x: b.x, y: V ? b.y : -(g.line * size * (lay.opts.lead || 1.5) + size * .5 - oy), z: -(o.depth || 0) / 2 - .3, flat: true, line: true, data: { a: 0 } }); });
  parts.push(...chips, ...body, ...cells); const T3 = new Shapes(parts, { ...o, box }); T3.chips = T3.items.slice(0, chips.length); T3.g = T3.items.slice(chips.length, chips.length + n); T3.cells = T3.items.slice(chips.length + n); T3.g.forEach((g, i) => { g.i = i; g.rz0 = g.turn; }); if (gs.some(g => g.rot)) { T3.g.forEach(g => { g.rz = -g.turn; }); } T3.lay = lay; T3.size = [I[2] - I[0], I[3] - I[1]]; T3.rest(); return T3;
}
