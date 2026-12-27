// Renderer of the film: HDR in linear light, a real camera, many samples per frame (time, sub-pixel), one lens and film pass at the end.
import * as THREE from 'three';
import { W, H, rgb, clamp, lerp, noise1 } from '../kit/util.js';
import { LIB, LIBV, PASS_VS, COC_FRAG, DOF_FRAG, SHOT_FRAG, BDOWN_FRAG, BUP_FRAG, STREAK_FRAG, FINAL_FRAG } from './glsl.js';
import { Assets } from './assets.js';
import { PAL } from '../song.config.js';
const T = THREE, HALF = T.HalfFloatType;

/** '#E83322' -> linear [r,g,b]; arrays are taken as linear already */
export const lin = h => Array.isArray(h) ? h : rgb(h).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const vec = a => a.length === 2 ? new T.Vector2(...a) : a.length === 3 ? new T.Vector3(...a) : new T.Vector4(...a);
const conv = v => typeof v === 'string' && v[0] === '#' ? vec(lin(v)) : Array.isArray(v) && typeof v[0] === 'number' && v.length > 1 && v.length < 5 ? vec(v) : v;
/** {a:1, c:'#hex', p:[x,y], t:Texture} -> uniforms */
export const U = (o = {}) => { const u = {}; for (const k in o) u[k] = o[k] && o[k].isUniform ? o[k] : { value: conv(o[k]) }; return u; };
export function setU(u, v) { if (!u) return; if (typeof v === 'string') v = lin(v); if (Array.isArray(v) && u.value && u.value.set && !u.value.isTexture) u.value.set(...v); else u.value = v; }
const TRI = new T.BufferGeometry(); TRI.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
export const BLEND = {
  none: { blending: T.NoBlending },
  normal: { blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor },
  premul: { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor },
  add: { blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor },
  multiply: { blending: T.CustomBlending, blendSrc: T.DstColorFactor, blendDst: T.ZeroFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor },      // output a colour that multiplies what is behind
  screen: { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcColorFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor },
  acc: { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneFactor },
};
export const passMat = (frag, uniforms = {}, blend = 'none') => new T.ShaderMaterial({ vertexShader: PASS_VS, fragmentShader: frag, uniforms: U(uniforms), depthTest: false, depthWrite: false, side: T.DoubleSide, transparent: blend !== 'none', ...BLEND[blend] });

/* ------------------------------------------------ camera ------------------------------------------------ */
const EPSV = new T.Vector3();
/** distance at which one world unit on the target plane is exactly one pixel */
export const D = (fov = 40) => H / 2 / Math.tan(fov * Math.PI / 360);
export class Rig {
  constructor(near = 8, far = 60000) { this.c = new T.PerspectiveCamera(40, W / H, near, far); this.vp = new T.Matrix4(); this.base = {}; this.reset(); }
  /** default pose: the plane z = 0 fills the frame, x -960..960, y -540..540 */
  reset() { Object.assign(this, { x: 0, y: 0, z: D(40), tx: 0, ty: 0, tz: 0, look: true, rx: 0, ry: 0, rz: 0, roll: 0, fov: 40, zoom: 1, sx: 0, sy: 0, focus: 0, focusAt: null, ap: 0, apMax: 0, hand: 0, id: 0, up: 1 }, this.base); return this; }
  set(o) { Object.assign(this, o); return this; }
  /** 2-D style move that is still a real dolly (depth gives parallax): centre (x,y) of the plane z, magnified s times */
  at(x, y, s = 1, roll = 0, z = 0) { this.look = true; this.x = this.tx = x; this.y = this.ty = y; this.tz = z; this.z = z + D(this.fov) / s; this.roll = roll; return this; }
  /** orbit round (tx,ty,tz): yaw, pitch in radians, distance r (default: 1 unit = 1 px at the target) */
  orbit(tx, ty, tz, yaw, pitch, r = D(this.fov)) { this.look = true; this.tx = tx; this.ty = ty; this.tz = tz; this.x = tx + Math.sin(yaw) * Math.cos(pitch) * r; this.y = ty + Math.sin(pitch) * r; this.z = tz + Math.cos(yaw) * Math.cos(pitch) * r; return this; }
  /** change the lens without changing the size of what is at the target (dolly zoom) */
  lens(fov) { const d = Math.hypot(this.x - this.tx, this.y - this.ty, this.z - this.tz), k = D(fov) / D(this.fov); this.x = this.tx + (this.x - this.tx) * k; this.y = this.ty + (this.y - this.ty) * k; this.z = this.tz + (this.z - this.tz) * k; this.fov = fov; return d * k; }
  apply(t = 0, jx = 0, jy = 0) {
    const c = this.c, h = this.hand; let x = this.x, y = this.y, z = this.z, roll = this.roll;
    if (h) { x += (noise1(t * .9, 11) + noise1(t * 2.3, 12) * .35) * h; y += (noise1(t * .8, 13) + noise1(t * 2.1, 14) * .35) * h; roll += noise1(t * .7, 15) * h * .00022; }
    c.position.set(x, y, z); c.fov = this.fov; c.zoom = this.zoom; c.up.set(0, this.up, 0);
    if (this.look) { c.lookAt(this.tx, this.ty, this.tz); if (roll) c.rotateZ(roll); } else { c.rotation.set(this.rx, this.ry, this.rz + roll, 'YXZ'); }
    c.view = null; c.updateProjectionMatrix(); c.updateMatrixWorld(true); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    if (jx || jy || this.sx || this.sy) { c.setViewOffset(W, H, jx - this.sx, jy + this.sy, W, H); if (this.sx || this.sy) { const m = c.projectionMatrix.clone(); if (jx || jy) { c.setViewOffset(W, H, -this.sx, this.sy, W, H); } this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); if (jx || jy) c.projectionMatrix.copy(m); } c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); }
    this.dist = this.focusAt ? EPSV.set(...this.focusAt).applyMatrix4(c.matrixWorldInverse).z * -1 : z - this.focus; return c;
  }
}
/** default look of a set; a scene changes what it needs. After build() the values are the base every frame starts from */
export const POST = () => ({
  exposure: 1, sat: 1, contrast: 1, lift: [0, 0, 0], gain: [1, 1, 1], duo: null, invert: 0, zoomBlur: null,       // per set. duo: [dark, mid, light, amount]; zoomBlur: [amount, u, v]
  bloom: .55, thr: 1, bloomTint: [1, 1, 1], streak: 0, streakThr: 2.5, streakTint: [1, .55, .45], halation: .25,
  chroma: 0, distort: 0, mis: null, vignette: 0, vigColor: [0, 0, 0], grain: .028, fade: null, bars: null, barColor: PAL.INK,      // bars: [top,bottom,left,right] px
  shutter: .9, samples: 0,                                       // shutter: part of the frame time the shutter is open; samples: at least so many pictures per frame (fast moves)
});
const NUM = ['exposure', 'bloom', 'thr', 'streak', 'streakThr', 'halation', 'chroma', 'distort', 'vignette', 'grain'];

/* ------------------------------------------------ engine ------------------------------------------------ */
const HAL = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export class Cine {
  constructor(canvas, { debug = false } = {}) {
    this.canvas = canvas; canvas.width = W; canvas.height = H;
    const g = this.gl = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    { const c = g.getContext(), x = c.getExtension('WEBGL_debug_renderer_info'); this.soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''); }
    g.setPixelRatio(1); g.setSize(W, H, false); g.autoClear = false; g.toneMapping = T.NoToneMapping; g.outputColorSpace = T.LinearSRGBColorSpace; g.shadowMap.enabled = true; g.shadowMap.type = T.PCFShadowMap; g.debug.checkShaderErrors = debug; g.info.autoReset = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!this.lost) this.lost = new Promise(r => { this._back = r; }); });
    canvas.addEventListener('webglcontextrestored', () => { this.pools.clear(); this.envs.clear(); this.drawn = new WeakMap(); this.assets.map.forEach(a => { a.up = null; }); this.onrestore?.(); const b = this._back; this.lost = null; b?.(); });
    this.waiting = []; this.slotAt = 0; this.mc = new MessageChannel(); this.mc.port1.onmessage = () => { this.slotAt = performance.now(); for (const f of this.waiting.splice(0)) f(); }; this.drawn = new WeakMap();
    this.assets = new Assets(this); this.pools = new Map(); this.envs = new Map(); this.aniso = Math.min(16, g.capabilities.getMaxAnisotropy());
    /** pictures per frame: export uses `best`, playback `live` (set by the player after measuring the card) */
    this.best = 0; this.live = 1;
    this.fsCam = new T.Camera(); this.fsMesh = new T.Mesh(TRI); this.fsMesh.frustumCulled = false; this.fsScene = new T.Scene(); this.fsScene.add(this.fsMesh);
    const tx = [1, 1];
    this.mCoc = passMat(COC_FRAG, { tC: null, tZ: null, uLens: [0, 0, 0, 0], uNF: [1, 2], uTx: [1 / W, 1 / H] });
    this.mDof = passMat(DOF_FRAG, { tH: null, uTx: [2 / W, 2 / H], uMax: 24, uSeed: 0 });
    const shot = { tC: null, tZ: null, tB: null, tH: null, uHud: 0, uRe: new T.Matrix4(), uMB: 0, uDof: 0, uSeed: 0, uW: 1, uLens: [0, 0, 0, 0], uNF: [1, 2], uGrade: [1, 1, 1, 0], uLift: [0, 0, 0], uGain: [1, 1, 1], uDuoA: [0, 0, 0, 0], uDuoB: [0, 0, 0, 0], uDuoC: [0, 0, 0, 0], uInv: 0, uZoomB: [0, .5, .5, 0] };
    this.mShot = passMat(SHOT_FRAG, shot, 'acc'); this.mShot1 = passMat(SHOT_FRAG, shot);
    this.mDown = passMat(BDOWN_FRAG, { tP: null, uTx: tx, uThr: [-1, .5] }); this.mUp = passMat(BUP_FRAG, { tP: null, uTx: tx, uW: 1 }, 'acc'); this.mStreak = passMat(STREAK_FRAG, { tP: null, uD: tx, uThr: 0 });
    this.mFinal = passMat(FINAL_FRAG, { tA: null, tBl: null, tSt: null, tHa: null, uBloom: [0, 0, 0, 0], uBloomTint: [1, 1, 1], uStreakTint: [1, 1, 1], uChroma: 0, uDist: 0, uVig: 0, uGrain: 0, uFrame: 0, uDither: 1, uPrint: 0, uVigCol: [0, 0, 0], uFade: [0, 0, 0, 0], uBars: [0, 0, 0, 0], uMis: [0, 0, 0, 0], uBarCol: [0, 0, 0] });
    this.mVeil = passMat('uniform vec4 uC; void main(){ gl_FragColor=uC; }', { uC: [0, 0, 0, 0] }); Object.assign(this.mVeil, { transparent: true, ...BLEND.normal });
    this.load = passMat(LIB + 'varying vec2 vPx; void main(){ float s=0.; for(int i=0;i<9;i++) s+=fbm(vPx/float(20+i*9)+s); gl_FragColor=vec4(vec3(s/9.),1.); }');
    this.black = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true; this.white = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
  }
  /** readZ: a later pass reads the depth. Copying depth and stencil out of a multisampled target costs several ms each time, so only then */
  rt(w, h, { samples = 0, depth = false, readZ = false, type = HALF, mips = false, wrap = T.ClampToEdgeWrapping, filter = T.LinearFilter } = {}) {
    const r = new T.WebGLRenderTarget(w, h, { type, format: T.RGBAFormat, samples, depthBuffer: depth, stencilBuffer: depth, generateMipmaps: mips, minFilter: mips ? T.LinearMipmapLinearFilter : filter, magFilter: filter, wrapS: wrap, wrapT: wrap, colorSpace: T.NoColorSpace });
    if (depth) { const z = r.depthTexture = new T.DepthTexture(w, h, T.UnsignedInt248Type); z.format = T.DepthStencilFormat; z.minFilter = z.magFilter = T.NearestFilter; r.resolveStencilBuffer = false; r.resolveDepthBuffer = readZ; } return r;
  }
  /** shared scratch targets: contents are only valid inside the current picture */
  pool(w, h, o = {}) { const k = [w, h, o.samples || 0, o.depth ? 1 : 0, o.mips ? 1 : 0, o.type || HALF, o.tag || ''].join(); let r = this.pools.get(k); if (!r) { this.pools.set(k, r = this.rt(w, h, o)); r.shared = true; } return r; }
  tick() { if (this.waiting.length) this.mc.port2.postMessage(0); }
  nextFrame() { return new Promise(r => { this.waiting.push(r); setTimeout(r, 50); }); }
  get spent() { return performance.now() - this.slotAt > 6; }
  blit(mat, dst, clear = false) { const g = this.gl; this.fsMesh.material = mat; g.setRenderTarget(dst); if (clear) { g.setClearColor(0, 0); g.clear(true, false, false); } g.render(this.fsScene, this.fsCam); }
  stir(n = 1) { const rt = this.pool(W, H, { tag: 'stir' }); for (let i = 0; i < n; i++) this.blit(this.load, rt); }
  async rouse(n = 12) { for (let i = 0; i < n; i++) { this.stir(1 + Math.floor(i * 3 / n)); await this.nextFrame(); } }

  /** One picture of set S. i of n inside the frame, len = time each of them stands for. dst null: add to `acc` with weight w; else overwrite dst */
  shoot(S, t, i, n, len, w, dst = null, acc = null) {
    const g = this.gl, d = S.cap(this.frameT ?? t), lt = clamp(t - S.start, S.lo, d), cam = S.cam, mb = len > 0; let next = null, id = 0; t = S.start + lt;
    if (mb) { const l2 = Math.min(lt + len, d), t2 = S.start + l2; S._pose(l2, t2, i, n); cam.apply(t2); next = S._nextVP ||= new T.Matrix4(); next.copy(cam.vp); id = cam.id; }
    S._pose(lt, t, i, n); const jx = n > 1 ? HAL(i + 1, 2) - .5 : 0, jy = n > 1 ? HAL(i + 1, 3) - .5 : 0, c = cam.apply(t, jx, jy), p = S.post, ms = n >= 6 ? 0 : 4;
    for (const s of S.pre) s._render(this, t, ms, i, n, len); S._before?.(c, t);
    const main = this.pool(W, H, { samples: ms, depth: true, tag: 'main' }); main.resolveDepthBuffer = cam.ap > .3 || !!(next && id === cam.id); g.setRenderTarget(main); g.setClearColor(S._bg ||= new T.Color(0, 0, 0), 1); if (S.bgColor) S._bg.setRGB(...lin(S.bgColor)); g.setClearColor(S._bg, 1); g.clear(true, true, true); g.shadowMap.needsUpdate = true; g.render(S.scene, c);
    let hud = null; if (S.hud.children.length) { hud = this.pool(W, H, { samples: ms, depth: true, tag: 'hud' }); g.setRenderTarget(hud); g.setClearColor(0, 0); g.clear(true, true, true); g.render(S.hud, S.hudCam.apply(0, jx, jy)); }
    const m = dst ? this.mShot1 : this.mShot, u = m.uniforms, dof = cam.ap > .3, seed = (i * 13 + Math.floor(t * 60) * 7) % 97;
    if (dof) {
      const a = this.pool(W / 2, H / 2, { tag: 'coc' }), b = this.pool(W / 2, H / 2, { tag: 'dof' }), q = this.mCoc.uniforms; q.tC.value = main.texture; q.tZ.value = main.depthTexture; const mx = Math.min(Math.max(cam.apMax || cam.ap * 1.6, 2), 64); q.uLens.value.set(cam.dist, cam.ap, mx, 0); q.uNF.value.set(c.near, c.far); this.blit(this.mCoc, a);
      this.mDof.uniforms.tH.value = a.texture; this.mDof.uniforms.uMax.value = mx; this.mDof.uniforms.uSeed.value = seed; this.blit(this.mDof, b); u.tB.value = b.texture; u.uLens.value.set(cam.dist, cam.ap, mx, 0); u.uNF.value.set(c.near, c.far);
    } else u.tB.value = this.black;
    u.tC.value = main.texture; u.tZ.value = main.depthTexture; u.tH.value = hud ? hud.texture : this.black; u.uHud.value = hud ? 1 : 0; u.uDof.value = dof ? 1 : 0; u.uSeed.value = seed; u.uW.value = dst ? 1 : w;
    u.uMB.value = mb && next && id === cam.id ? 1 : 0; if (u.uMB.value) u.uRe.value.copy(cam.vp).invert().premultiply(next);
    u.uGrade.value.set(p.exposure, p.sat, p.contrast, 0); u.uLift.value.set(...lin(p.lift)); u.uGain.value.set(...lin(p.gain)); const du = p.duo; if (du && du[3]) { u.uDuoA.value.set(...lin(du[0]), du[3]); u.uDuoB.value.set(...lin(du[1]), 0); u.uDuoC.value.set(...lin(du[2]), 0); } else u.uDuoA.value.w = 0; u.uInv.value = p.invert; const zb = p.zoomBlur; if (zb) u.uZoomB.value.set(zb[0] / n, zb[1] ?? .5, zb[2] ?? .5, 0); else u.uZoomB.value.x = 0;
    this.blit(m, dst || acc);
  }
  /** lays a set's own fade over its picture: a transition shows two sets, each with its own */
  veil(rt, [color, k]) { if (!(k > 0)) return; this.mVeil.uniforms.uC.value.set(...lin(color), Math.min(k, 1)); this.blit(this.mVeil, rt); }
  /** settings of the last pass, mixed while two sets are on screen */
  mixPost(a, b, k) { if (!b || k <= 0) return a; if (k >= 1) return b; const o = { ...(k < .5 ? a : b) }; for (const n of NUM) o[n] = lerp(a[n], b[n], k); for (const n of ['bloomTint', 'streakTint', 'vigColor']) { const x = lin(a[n]), y = lin(b[n]); o[n] = x.map((v, i) => lerp(v, y[i], k)); } if (a.bars || b.bars) { const x = a.bars || [0, 0, 0, 0], y = b.bars || [0, 0, 0, 0]; o.bars = x.map((v, i) => lerp(v, y[i], k)); } return o; }
  _bloom(src, p) {
    const lv = [], u = this.mDown.uniforms; let from = src, w = W, h = H;
    for (let i = 0; i < 7; i++) { const w2 = Math.max(2, Math.round(w / 2)), h2 = Math.max(2, Math.round(h / 2)), r = this.pool(w2, h2, { tag: 'bl' }); u.tP.value = from; u.uTx.value.set(1 / w, 1 / h); u.uThr.value.set(i ? -1 : p.thr, .45); this.blit(this.mDown, r); lv.push(r); from = r.texture; w = w2; h = h2; }
    const ha = this.pool(lv[2].width, lv[2].height, { tag: 'halo' }); { const q = this.mStreak.uniforms; q.tP.value = lv[2].texture; q.uD.value.set(0, 1 / lv[2].height); q.uThr.value = 0; this.blit(this.mStreak, ha); }
    let st = null; if (p.streak > 0) { const s = lv[2], a = this.pool(s.width, s.height, { tag: 'st0' }), b = this.pool(s.width, s.height, { tag: 'st1' }), q = this.mStreak.uniforms; let f = lv[1].texture, o = a; [1, 5, 14].forEach((k, i) => { q.tP.value = f; q.uD.value.set(k / s.width, 0); q.uThr.value = i ? 0 : p.streakThr; this.blit(this.mStreak, o); f = o.texture; o = o === a ? b : a; }); st = f; }
    const v = this.mUp.uniforms, sp = [1, .95, .9, .85, .8, .75]; for (let i = 5; i >= 0; i--) { v.tP.value = lv[i + 1].texture; v.uTx.value.set(1 / lv[i + 1].width, 1 / lv[i + 1].height); v.uW.value = sp[i]; this.blit(this.mUp, lv[i]); }
    return { bl: lv[0].texture, st, ha: ha.texture };
  }
  finish(acc, p, t, dst = null, raw = false) {
    const u = this.mFinal.uniforms, on = !raw && (p.bloom > 0 || p.streak > 0 || p.halation > 0), b = on ? this._bloom(acc.texture, p) : null; u.tA.value = acc.texture; u.tBl.value = b?.bl || this.black; u.tSt.value = b?.st || this.black; u.tHa.value = b?.ha || this.black;
    u.uBloom.value.set(b ? p.bloom * .24 : 0, b && b.st ? p.streak : 0, b ? p.halation : 0, 0); u.uBloomTint.value.set(...lin(p.bloomTint)); u.uStreakTint.value.set(...lin(p.streakTint)); u.uChroma.value = raw ? 0 : p.chroma; u.uDist.value = raw ? 0 : p.distort; u.uVig.value = raw ? 0 : p.vignette; u.uVigCol.value.set(...lin(p.vigColor)); u.uGrain.value = raw ? 0 : p.grain; u.uDither.value = raw ? 0 : 1; u.uFrame.value = Math.floor(t * 30 + 1e-3) % 997;
    if (p.fade && !raw) u.uFade.value.set(...lin(p.fade[0]), p.fade[1]); else u.uFade.value.w = 0; if (p.bars && !raw) u.uBars.value.set(...p.bars); else u.uBars.value.set(0, 0, 0, 0); u.uBarCol.value.set(...rgb(p.barColor)); if (p.mis && !raw) u.uMis.value.set(p.mis[0], p.mis[1], 1, 0); else u.uMis.value.z = 0;
    this.blit(this.mFinal, dst);
  }
}
export { THREE, TRI };
