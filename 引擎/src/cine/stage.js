// S: the toolbox handed to every scene's build(S). World units are pixels: with the camera in its default pose the plane z = 0 fills the frame (x -960..960, y -540..540, y UP, +z towards the viewer).
// update(lt, t, p) must be a pure function of its arguments: it is called many times per frame (sub-frames) and in any order (scrubbing, export).
import * as THREE from 'three';
import { W, H, clamp, lerp, rgb } from '../kit/util.js';
import { Rig, POST, U, setU, lin, BLEND, D } from './core.js';
import { LIB, LIBV } from './glsl.js';
import { makeType, Shapes, decl, glyphShape, quadShape, discShape, pathShape, loopShape } from './shapes.js';
import { layout } from '../kit/type.js';
import { Actor } from './actor.js';
import { makeEnv } from './env.js';
import { LINES } from '../data/lyrics.js';
import { KICK, SNARE } from '../data/audio.js';
import { STILLS } from '../data/stills.js';
import { BAKES } from '../data/bakes.js';
import { artURL, filesOf } from './assets.js';
import * as FX from './fx.js';
import { PAL } from '../song.config.js';
const T = THREE, SLICE = 3e6;
const PLANE_VS = `varying vec2 vUv,vL; varying vec3 vW,vN; uniform float uT,uL,uP; DECL
void main(){ vUv=uv; vec3 p=position, n=normal; vL=p.xy; VERTHOOK vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*n); gl_Position=projectionMatrix*viewMatrix*w; }`;
const PLANE_FS = `uniform float uT,uL,uP,uA,uGain; uniform vec3 uCol; uniform sampler2D map; uniform vec4 uFog; uniform vec3 uFogC; varying vec2 vUv,vL; varying vec3 vW,vN; DECL
void main(){ vec2 uv=vUv,px=vL; vec3 c=uCol; float a=1.; TEXHOOK FRAGHOOK
  c*=uGain; if(uFog.x>0.) c=mix(c,uFogC,smoothstep(uFog.y,uFog.z,length(vW-cameraPosition))*uFog.x); a*=uA; if(a<.003) discard; gl_FragColor=vec4(c,a); }`;
const NEUTRAL = p => { const { bloom, thr, bloomTint, streak, streakThr, streakTint, halation, chroma, distort, mis, vignette, vigColor, grain, fade, bars, barColor } = p; return { bloom, thr, bloomTint, streak, streakThr, streakTint, halation, chroma, distort, mis, vignette, vigColor, grain, fade, bars, barColor }; };
/** short check sum of a text */
const digest = s => { let h = 0x811C9DC5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };
const lastHit = (list, t) => { let a = 0, b = list.length - 1; if (!list.length || t < list[0][0]) return null; while (a < b) { const m = (a + b + 1) >> 1; if (list[m][0] <= t) a = m; else b = m - 1; } return list[a]; };

export class Stage {
  constructor(engine, film, def) {
    this.e = engine; this.film = film; this.def = def; this.id = def.id; this.start = def.start; this.end = def.end; this.dur = def.end - def.start; this.lo = -(def.head || 0); this.hi = this.dur + (def.tail || 0) - 1e-5; /** hard cuts inside the set (song times): a frame never mixes the two sides */ this.cuts = []; this.W = W; this.H = H; this.THREE = T; this.D = D;
    this.scene = new T.Scene(); this.hud = new T.Scene(); this.cam = new Rig(); this.hudCam = new Rig(); this.post = POST(); this.bgColor = PAL.INK;
    this.owned = new Set(); this.pending = []; this.pre = []; this.ticks = []; this.arts = new Set(); this.actors = []; this.batches = []; this.pace = false; this.boss = null; this.sent = 0; this.smp = { i: 0, n: 1 };
    const g = v => ({ isUniform: true, value: v }); this.shared = { uT: g(0), uL: g(0), uP: g(0), uFog: g(new T.Vector4(0, 0, 1, 0)), uFogC: g(new T.Vector3()) }; this.lens = g(new T.Vector4(1000, 0, 0, 1483));
  }
  get paced() { return this.boss ? this.boss.paced : this.pace; }
  /** latest local time a picture of the frame that began at t may show */
  cap(t) { let c = this.hi; for (const x of this.cuts) if (x > t + 1e-4 && x - this.start - 1e-5 < c) c = x - this.start - 1e-5; return c; }
  own(x) { this.owned.add(x); return x; }
  add(o, p) { (p || this.scene).add(o); return o; }
  on(f) { this.ticks.push(f); return this; }
  breathe() { return this.paced && this.e.spent ? this.e.nextFrame() : new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); }); }
  /** a long calculation written as a generator that pauses now and then (see field.js): while the film is running it is done in the gaps between the frames */
  async run(g) { let r; while (!(r = g.next()).done) if (this.paced && this.e.spent) await this.e.nextFrame(); return r.value; }
  _place(o, q) { o.position.set(q.x || 0, q.y || 0, q.z || 0); if (q.rot) Array.isArray(q.rot) ? o.rotation.set(...q.rot) : o.rotation.z = q.rot; if (q.scale) o.scale.setScalar(q.scale); this.add(o, q.hud ? this.hud : q.parent); return o; }

  /* ---- pictures ---- */
  _art(id) { const A = this.e.assets, p = A.load(id), a = A.get(id); a.users.add(this); this.arts.add(id); this.pending.push(p); return a; }
  /** texture of a picture (await S.loaded(id) first when a build needs its size). colour: sRGB decoded by the card, straight alpha */
  tex(id) { return this._art(id).tex; }
  async loaded(...ids) { ids.forEach(i => this._art(i)); await Promise.all(this.pending); if (this.paced) await this._arts(); return ids.map(i => this.e.assets.get(i)); }
  /** painted figure; see actor.js for everything opts and A.p can hold. masks: true loads ID_m / ID_s as well (needed for sway) */
  actor(id, o = {}) { const get = i => this._art(i), art = { color: get(id), n: get(id + '_n'), m: o.masks ? get(id + '_m') : null, s: o.masks ? get(id + '_s') : null }, a = new Actor(art, { ...o, shared: this.shared }); this.actors.push(a); this.add(a, o.hud ? this.hud : o.parent); return a; }

  /* ---- text and shapes ---- */
  type(str, o = {}) { const t = makeType(str, { ...o, shared: this.shared }); this.batches.push(t); return this._place(t, o); }
  shapes(parts, o = {}) { const s = new Shapes(parts, { ...o, shared: this.shared }); s.rest(); this.batches.push(s); return this._place(s, o); }
  /** a sung line, or a part of it: S.lyric('L1', {part: '夜', size: 300, …}). Every handle gets .t = the moment its syllable starts (song time). ruby characters follow their base */
  lyric(id, o = {}) {
    const L = LINES[id], full = L.s.replace(/ /g, ''), part = (o.part ?? L.s).replace(/\{([^|}]+)\|[^}]+\}/g, '$1').replace(/[\s\n]/g, ''); const k = full.indexOf(part, o.from ?? 0); if (k < 0) throw new Error(`lyric ${id}: "${part}" is not in "${L.s}"`);
    const T1 = this.type(o.text ?? o.part ?? L.s, o); let j = k, last = L.t[k]; for (const g of T1.g) { if (g.ruby) { g.t = last; continue; } g.t = L.t[Math.min(j++, L.t.length - 1)]; last = g.t; }
    T1.t0 = L.t[k]; T1.t1 = L.t[Math.min(k + part.length, L.t.length) - 1]; T1.end = L.e; return T1;
  }
  line(id) { return LINES[id]; }
  /** solid letters with bevels as separate meshes: opts size, depth, bevel, mat (three material), seg, font, dir, track, lead, align, ax, ay. result: Group with .g = meshes (userData.hx, hy = home) */
  type3(str, o = {}) {
    const lay = layout(str, { font: 'mincho', size: 300, ...o }), I = lay.ink, ox = I[0] + (o.ax ?? .5) * (I[2] - I[0]), oy = I[1] + (o.ay ?? .5) * (I[3] - I[1]), grp = new T.Group(); grp.g = []; grp.size = [I[2] - I[0], I[3] - I[1]];
    lay.glyphs.forEach((g, i) => { const s = glyphShape(g.font, g.ch, lay.opts.dir === 'v' && !g.rot, o.seg || 9), k = g.s * 1000, geo = this.extrude(s, k, o); const m = new T.Mesh(geo, o.mat || (o.mat = this.std({ color: PAL.PAPER, roughness: .4 }))); m.position.set(g.cx - ox, -(g.cy - oy), 0); if (g.rot) m.rotation.z = -g.rot; m.userData = { hx: m.position.x, hy: m.position.y, ch: g.ch, i, w: s.w * k, h: s.h * k }; m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false; grp.add(m); grp.g.push(m); }); return this._place(grp, o);
  }
  /** bevelled solid of a shape (tess result with .loops), k = scale, centred in depth */
  extrude(s, k = 1, o = {}) { const sg = s.sg || 1, A = l => { let a = 0; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }, V = l => l.map(p => new T.Vector2(p[0] * k, p[1] * k)), sh = []; for (const l of s.loops) if (A(l) * sg > 0) sh.push({ l, a: Math.abs(A(l)), s: new T.Shape(V(l)) }); const inP = (p, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; }; for (const l of s.loops) if (A(l) * sg <= 0) { let b = null; for (const q of sh) if (q.a > Math.abs(A(l)) && inP(l[0], q.l) && (!b || q.a < b.a)) b = q; b?.s.holes.push(new T.Path(V(l))); } const d = o.depth ?? 60, bv = o.bevel ?? 5, geo = new T.ExtrudeGeometry(sh.map(q => q.s), { depth: Math.max(.01, d - bv * 2), bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: o.bevelSize ?? bv * .8, bevelOffset: o.bevelOffset ?? -(o.bevelSize ?? bv * .8) * .6, bevelSegments: o.bevelSeg ?? 3, curveSegments: 1, steps: o.steps ?? 1 }); geo.translate(0, 0, -(d - bv * 2) / 2); return geo; }
  shape(kind, ...a) { return { quad: quadShape, disc: discShape, path: pathShape, loops: loopShape }[kind](...a); }
  glyph(font, ch, seg = 10, vert = false) { return glyphShape(font, ch, vert, seg); }

  /* ---- planes with your own shader ---- */
  /** frag sees: uv 0..1 (y up), px = pixels from the centre, vW world, vN normal, uL local time, uT song time; writes vec3 c (linear, >1 glows), float a. vert may move vec3 p / change n. uniforms: numbers, [x,y], '#hex', textures — declared by themselves */
  plane(o = {}) {
    const { w = W, h = H, seg = [1, 1] } = o, tx = o.tex; const geo = o.geo || new T.PlaneGeometry(w, h, ...seg); const fetch = !tx ? '' : `vec4 tt=texture2D(map,uv); ${tx.premul ? 'tt.rgb=toLin(tt.rgb/max(tt.a,1e-4));' : tx.isRenderTargetTexture ? 'tt.rgb/=max(tt.a,1e-4);' : ''} c*=tt.rgb; a*=tt.a;`; const D1 = (o.decl || '') + decl(o.uniforms) + (o.fn || '');
    const m = new T.ShaderMaterial({ vertexShader: LIBV + PLANE_VS.replace('DECL', D1).replace('VERTHOOK', o.vert || ''), fragmentShader: LIB + PLANE_FS.replace('DECL', D1).replace('TEXHOOK', fetch).replace('FRAGHOOK', o.frag || ''), uniforms: U({ uA: o.alpha ?? 1, uGain: o.gain ?? 1, uCol: o.color ?? '#ffffff', map: tx || null, ...this.shared, ...(o.uniforms || {}) }), transparent: true, depthTest: o.depthTest ?? true, depthWrite: o.depthWrite ?? true, side: o.side ?? T.DoubleSide, ...BLEND[o.blend || 'normal'], ...(o.mat || {}) });
    const q = new T.Mesh(geo, m); q.u = m.uniforms; q.frustumCulled = false; q.renderOrder = o.order || 0; q.uni = z => { for (const k in z) setU(q.u[k], z[k]); return q; }; Object.defineProperties(q, { alpha: { get: () => q.u.uA.value, set: v => { q.u.uA.value = v; q.visible = v > .002; } }, gain: { set: v => { q.u.uGain.value = v; } }, color: { set: v => { q.u.uCol.value.set(...lin(v)); } } }); return this._place(q, o);
  }
  /** whole-frame picture behind everything (never moves with the camera). frag as in plane(), px = -960..960, -540..540; vDir = view ray in the world */
  back(o = {}) { return this._full(o, this.scene, -1000); }
  /** whole-frame layer in front of everything (hud) */
  front(o = {}) { return this._full(o, this.hud, o.order ?? 1000); }
  _full(o, where, order) {
    const D1 = (o.decl || '') + decl(o.uniforms) + (o.fn || ''), m = new T.ShaderMaterial({ vertexShader: `varying vec2 vUv,vL; varying vec3 vDir; void main(){ vUv=position.xy*.5+.5; vL=position.xy*vec2(960.,540.); vec4 f=inverse(projectionMatrix*viewMatrix)*vec4(position.xy,1.,1.); vDir=f.xyz/f.w-cameraPosition; gl_Position=vec4(position.xy,.99999,1.); }`, fragmentShader: LIB + `uniform float uT,uL,uP,uA,uGain; varying vec2 vUv,vL; varying vec3 vDir; ${D1} void main(){ vec2 uv=vUv,px=vL; vec3 c=vec3(0.); float a=1.; ${o.frag || ''} c*=uGain; a*=uA; gl_FragColor=vec4(c,a); }`, uniforms: U({ uA: o.alpha ?? 1, uGain: o.gain ?? 1, ...this.shared, ...(o.uniforms || {}) }), transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide, ...BLEND[o.blend || 'normal'] });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const q = new T.Mesh(g, m); q.u = m.uniforms; q.frustumCulled = false; q.renderOrder = order; q.uni = z => { for (const k in z) setU(q.u[k], z[k]); return q; }; Object.defineProperty(q, 'alpha', { get: () => q.u.uA.value, set: v => { q.u.uA.value = v; q.visible = v > .002; } }); where.add(q); return q;
  }
  /** canvas 2D as a texture: draw(ctx, w, h) with the origin top left. flat colours keep their exact value. A drawing that takes long is kept as a file (tools/bake.mjs) and only drawn on the spot when there is none or its code has changed. o.read: always drawn, t.canvas can be read */
  canvas(w, h, draw, o = {}) {
    const r = Math.min(o.res ?? 1, 4096 / Math.max(w, h)), cw = Math.ceil(w * r), ch = Math.ceil(h * r), key = `${this.id}#${this.drawings = (this.drawings || 0) + 1}`, sum = `${cw}x${ch}.${digest(String(draw))}`, list = !o.read && this.film.bake === 'canvas' && (this.film.baked ||= []), kept = !o.read && !list && BAKES[key], t = this.own(new T.Texture());
    Object.assign(t, o.pbr ? { colorSpace: o.data ? T.NoColorSpace : T.SRGBColorSpace } : { premultiplyAlpha: true, colorSpace: T.NoColorSpace, premul: true }, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: this.e.aniso }); if (o.repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    const flip = src => createImageBitmap(src, { imageOrientation: 'flipY', premultiplyAlpha: t.premultiplyAlpha ? 'premultiply' : 'none', colorSpaceConversion: 'none' }).then(b => { if (this.dead) return b.close(); this.own({ dispose: () => b.close() }); t.image = b; t.flipY = false; t.needsUpdate = true; });      // a big one goes to the card in strips, which needs a picture that is upside down already
    const live = () => { const c = new OffscreenCanvas(cw, ch), x = c.getContext('2d', { willReadFrequently: true }), t0 = performance.now(); x.scale(cw / w, ch / h); draw(x, w, h); if (list) { x.getImageData(0, 0, 1, 1); list.push({ key, sum, c, ms: performance.now() - t0 }); } t.canvas = t.image = c; t.needsUpdate = true; return cw * ch * 4 > SLICE ? flip(c) : null; };
    if (kept && kept[0] === sum) { t.image = { width: cw, height: ch }; this.pending.push(fetch(artURL(kept[1])).then(q => { if (!q.ok) throw q.status; return q.blob(); }).then(flip).catch(live)); } else { const p = live(); if (p) this.pending.push(p); }
    return t;
  }

  /* ---- real materials and light ---- */
  std(o = {}) { return new T.MeshStandardMaterial(o); } phys(o = {}) { return new T.MeshPhysicalMaterial(o); }
  mesh(geo, mat, o = {}) { const m = new T.Mesh(geo, mat); m.castShadow = !!o.cast; m.receiveShadow = !!o.receive; m.renderOrder = o.order || 0; return this._place(m, o); }
  /** image-based light: soft studio window red furnace bright night void */
  env(name = 'studio', k = 1) { this.scene.environment = makeEnv(this.e, name); this.scene.environmentIntensity = k; return this.scene.environment; }
  /** directional light with a soft shadow covering `size` px round the target; in the export its position wanders over `wide` px for a true penumbra */
  sun(o = {}) { const l = new T.DirectionalLight(new T.Color().setRGB(...lin(o.color || '#ffffff')), o.power ?? 3), d = o.dir || [.5, .8, .7], R = o.dist ?? 3000, s = o.size ?? 1400, w = o.wide ?? 0; l.target.position.set(...(o.at || [0, 0, 0])); const put = (a, b) => l.position.set(l.target.position.x + d[0] * R + a * w, l.target.position.y + d[1] * R + b * w, l.target.position.z + d[2] * R); put(0, 0); if (o.shadow !== false) { l.castShadow = true; l.shadow.mapSize.set(o.map ?? 2048, o.map ?? 2048); const c = l.shadow.camera; c.left = -s; c.right = s; c.top = s; c.bottom = -s; c.near = 10; c.far = R * 2.4; l.shadow.bias = o.bias ?? -.0004; l.shadow.normalBias = o.nbias ?? 2; l.shadow.radius = o.blur ?? 4; } this.add(l); this.add(l.target); if (w) this.on(() => { const { i, n } = this.smp, a = i * 2.39996, r = n > 1 ? Math.sqrt((i + .5) / n) : 0; put(Math.cos(a) * r, Math.sin(a) * r); }); l.aim = (x, y, z) => { d[0] = x; d[1] = y; d[2] = z; put(0, 0); }; return l; }
  spot(o = {}) { const l = new T.SpotLight(new T.Color().setRGB(...lin(o.color || '#ffffff')), o.power ?? 3, 0, o.angle ?? .5, o.edge ?? .5, 0); l.position.set(...(o.pos || [0, 1200, 800])); l.target.position.set(...(o.at || [0, 0, 0])); if (o.shadow !== false) { l.castShadow = true; l.shadow.mapSize.set(o.map ?? 2048, o.map ?? 2048); l.shadow.camera.near = 50; l.shadow.camera.far = o.far ?? 6000; l.shadow.bias = o.bias ?? -.0004; l.shadow.normalBias = o.nbias ?? 2; l.shadow.radius = o.blur ?? 5; } this.add(l); this.add(l.target); return l; }
  glow(o = {}) { const l = new T.PointLight(new T.Color().setRGB(...lin(o.color || '#ffffff')), (o.power ?? 1) * (o.reach ?? 600) ** 2, 0, 2); l.position.set(...(o.pos || [0, 0, 300])); return this.add(l, o.parent); }
  /** distance haze on everything made here */
  haze(color, near, far, k = 1) { this.shared.uFog.value.set(k, near, far, 0); this.shared.uFogC.value.set(...lin(color)); this.scene.fog = new T.Fog(new T.Color().setRGB(...lin(color)), near, far); return this; }
  /** second picture with its own scene and camera, as a texture (.tex). Use it for windows, pictures inside letters, split screens */
  sub(o = {}) { const S = this, w = o.w ?? W, h = o.h ?? H, scene = new T.Scene(), cam = new Rig(); cam.c.aspect = w / h; const rt = this.own(this.e.rt(w, h, { samples: 4, depth: true, mips: !!o.mips })); rt.shared = true; const q = { scene, cam, tex: rt.texture, rt, on: true, bg: o.bg ?? null, isSub: true, _render(e, t) { if (!q.on) return; const g = e.gl; g.setRenderTarget(rt); if (q.bg) { q._c ||= new T.Color(); q._c.setRGB(...lin(q.bg)); g.setClearColor(q._c, 1); } else g.setClearColor(0, 0); g.clear(true, true, true); g.render(scene, cam.apply(t)); } }; if (o.w || o.h) cam.base = { fov: 40 }; this.pre.push(q); return q; }
  /** live picture of another set as a texture (HDR, linear, opaque). The id must be in `feeds` of this set's definition; a transition gets S.A and S.B by itself. at: t => song time to show */
  feed(id, o = {}) { const S = this, k = this.feeds_ = (this.feeds_ || 0) + 1, tag = 'feed' + k + (this.def.trans ? 't' : 's'), rt = () => this.e.pool(W, H, { mips: !!o.mips, tag }); const q = { id, on: true, isFeed: true, get kit() { return S.film.kits.get(id)?.kit; }, get tex() { return rt().texture; }, _render(e, t, ms, i, n, len) { const K = q.kit; if (!q.on || !K || !K.api) return; const keep = e.frameT, tt = o.at ? o.at(t) : t; if (o.at) e.frameT = o.at(keep); e.shoot(K, tt, i, n, len, 1, rt()); if (K.post.fade) e.veil(rt(), K.post.fade); e.frameT = keep; } }; this.pre.push(q); return q; }
  /** finished picture of another scene at its local time (await inside build). Kept as a file (tools/stills.mjs), drawn on the spot when there is none */
  async still(id, lt, o = {}) { const n = this.film.bake !== 'stills' && STILLS[`${id}@${lt}`]; if (n) { const p = this._art(n); await p.promise; if (p.tex && !p.placeholder) return p.tex; } const rt = await this.film.still(id, lt, { ...o, boss: this }); this.own(rt); return rt.texture; }

  /* ---- the song ---- */
  /** 1 at a drum hit, falling with `decay` per second; 0..1.5 by strength */
  kick(t, decay = 9) { const h = lastHit(KICK, t); return h ? h[1] * Math.exp(-(t - h[0]) * decay) : 0; }
  snare(t, decay = 9) { const h = lastHit(SNARE, t); return h ? h[1] * Math.exp(-(t - h[0]) * decay) : 0; }
  hits(kind, a, b, min = 0) { return (kind === 'kick' ? KICK : SNARE).filter(h => h[0] >= a && h[0] < b && h[1] >= min); }

  /* ---- internals ---- */
  /** transitions: lens and film values between those of the two sets, both posed at exactly this moment (never as they were left by the last drawing) */
  mix(t) { const a = this.A?.kit, b = this.B?.kit; if (!a?.api || !b?.api) return; for (const k of [a, b]) k._pose(clamp(t - k.start, k.lo, k.hi), t); const x = a.post, y = b.post; this._ab = { ...NEUTRAL(this.e.mixPost(x, y, clamp((t - this.start) / this.dur))), fade: null, samples: Math.max(x.samples || 0, y.samples || 0) }; }
  _pose(lt, t, i = 0, n = 1) {
    this.smp.i = i; this.smp.n = n; const p = clamp(lt / this.dur), s = this.shared, P = this.post, B = this._postBase; s.uT.value = t; s.uL.value = lt; s.uP.value = p; this.cam.reset(); if (B) { for (const k in P) if (!(k in B)) delete P[k]; Object.assign(P, B); } for (const a of this.actors) a.reset(); for (const b of this.batches) b.reset();
    if (this.def.trans) { if (!this._ab) this.mix(t); if (this._ab) Object.assign(P, this._ab, { samples: Math.max(P.samples || 0, this._ab.samples) }); } this.api?.update?.(lt, t, p); for (const f of this.ticks) f(lt, t, p); for (const a of this.actors) a.commit(); for (const b of this.batches) if (b.visible) b.commit();
    const c = this.cam; this.lens.value.set(Math.abs(c.z - c.focus), c.ap, Math.min(Math.max(c.apMax || c.ap * 1.6, 2), 64), D(c.fov) * c.zoom);
  }
  async _prepare() {
    { const pre = filesOf(this.def); if (pre.length) await Promise.all(pre.map(i => this.e.assets.load(i))); if (this.dead) return; }      // pictures first: a build may ask a figure for its size or a point on it
    if (this.def.trans) { this.A = this.feed(this.def.from); this.B = this.feed(this.def.to); this.post.samples = this.def.opts?.samples ?? 40; } /* two pictures that fly apart need more steps in the export than 16 */ this.api = await this.def.build(this, this.def.opts || {}) || {}; await Promise.all(this.pending); if (this.dead) return; this._postBase = { ...this.post }; { const b = {}, c = this.cam; for (const k of ['x', 'y', 'z', 'tx', 'ty', 'tz', 'look', 'rx', 'ry', 'rz', 'roll', 'fov', 'zoom', 'sx', 'sy', 'focus', 'focusAt', 'ap', 'apMax', 'hand', 'id', 'up']) b[k] = c[k]; c.base = b; } for (const a of this.actors) { a.fit(); a.rest(); } for (const b of this.batches) if (!b.keepBase) b.rest();
    this._pose(0, this.start); this.cam.apply(this.start); this.hudCam.apply(0); const jobs = this._jobs(), ready = await this._compile(jobs); await this._upload(jobs); await ready(); await this.api.ready; if (this.paced && !this.dead) await this._warm();
  }
  _jobs() { const j = [[this.scene, this.cam.c]]; if (this.hud.children.length) j.push([this.hud, this.hudCam.c]); for (const q of this.pre) if (q.isSub) j.push([q.scene, q.cam.c]); return j; }
  async settle() { await this._upload(this._jobs()); await this._warm(true, 4); }
  /** Compiles every material before its first drawing; returns what has to be waited for. A lit shader is written for the number of lights that are on, and a set may switch them (a group that comes and goes takes its lights along):
   *  so the set is posed at many moments, and whatever is seen there for the first time, or for the first time in this light, is compiled just as it stands. `when` = the moments that brought something new (for _warm) */
  async _compile(jobs) {
    const R = this.e.gl, P = R.properties, mats = new Set(), done = new Set(), n = this.def.trans ? 8 : 24, on = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; }, lit = m => m.lights === true || m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial || m.isShadowMaterial;
    const J = jobs.map(([s, c]) => { const all = [], lights = []; s.traverse(o => { if (o.isLight) lights.push(o); if (o.material && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) all.push([o, [o.material].flat(), (o.isInstancedMesh ? 'i' : '') + (o.receiveShadow ? 'r' : '')]); }); return { s, c, all, lights }; }); this.when = [];
    const look = async (lt, rest = false) => { const pose = () => this._pose(lt, this.start + lt); pose(); let some = false; for (const { s, c, all, lights } of J) { const sig = lights.map(l => on(l) ? l.castShadow ? 2 : 1 : 0).join(''); for (const [o, ms, kind] of all) { if (!rest && !on(o)) continue; const k = ms.map(m => m.uuid + kind + (lit(m) ? sig : '')), k0 = ms.map(m => m.uuid + kind); if (k.every(x => done.has(x)) || rest && k0.every(x => done.has(x))) continue; k.concat(k0).forEach(x => done.add(x)); some = true;
      try { R.setRenderTarget(this.e.pool(W, H, { samples: 4, depth: true, tag: 'main' })); for (const m of R.compile({ traverse(f) { f(o); }, traverseVisible() {} }, c, s)) mats.add(m); } catch (e) { console.warn('[compile]', this.id, e); } if (this.paced && this.e.spent) { await this.breathe(); if (this.dead) return; pose(); } } } if (some && !rest) this.when.push(lt); };
    for (const lt of this.at !== undefined ? [this.at] : [...Array.from({ length: n + 1 }, (_, i) => Math.min(i / n * this.dur, this.hi)), ...this.cuts.map(x => x - this.start + .004).filter(x => x > 0 && x < this.dur)].sort((a, b) => a - b)) { await look(lt); if (this.dead) return () => {}; if (this.paced && this.e.spent) await this.breathe(); } await look(this.at ?? 0, true);
    return async () => { for (const m of mats) for (const p of [...(P.get(m).programs?.values() || [])]) {      /* every variant of a material (with shadow, without, as instances …): the first use of one that is not linked yet would hold everything up */ while (!this.dead && !p.isReady()) await (this.paced ? this.e.nextFrame() : new Promise(r => setTimeout(r, 6))); if (this.paced && !this.dead) { p.getUniforms(); if (this.e.spent) await this.breathe(); } } };
  }
  /** one picture to the graphics card; behind a running film in strips of a few megabytes per frame. A big one always goes in more than one piece: the browser makes the small versions of a texture
   *  in another way (some values one step apart) when its very first upload fills it, and a picture must not depend on whether the film was running when it arrived */
  async send(t) {
    const e = this.e, R = e.gl, i = t?.image; if (this.dead || !t?.isTexture || t.isRenderTargetTexture || t.isVideoTexture || !t.version || !i || !(i.width || i.data) || Array.isArray(i) || R.properties.get(t).__version === t.version) return;
    const w = i.width, h = i.height, row = w * 4, turn = async n => { if ((this.sent += n) >= SLICE) { this.sent = 0; await (this.paced ? e.nextFrame() : this.breathe()); } }; if (i.data || t.flipY || h * row <= SLICE) { R.initTexture(t); return turn(i.data?.byteLength ?? h * row); }
    const mips = t.generateMipmaps, src = new T.Texture(i), box = new T.Box2(), to = new T.Vector2(), copy = (x, y, X, Y) => { box.min.set(x, y); box.max.set(X, Y); to.set(x, y); R.copyTextureToTexture(src, t, box, to); }; src.colorSpace = t.colorSpace; src.flipY = false;
    t.mipmaps = [i]; t.source.dataReady = false; try { R.initTexture(t); } finally { t.source.dataReady = true; t.mipmaps = []; t.generateMipmaps = mips; } t.mipmapsAutoUpdate = false; try { for (let y = 0, k; y < h && !this.dead; y += k) { k = Math.min(h - y, this.paced ? Math.max(8, Math.ceil((SLICE - this.sent) / row)) : y ? h : 8, y ? h : h - 1); copy(0, y, w, y + k); await turn(k * row); } } finally { t.mipmapsAutoUpdate = true; } if (mips && !this.dead) { copy(0, 0, 1, 1); await turn(SLICE); }
  }
  async _arts() { for (const id of this.arts) { if (this.dead) return; const a = this.e.assets.get(id); if (a?.tex) await (a.up ||= this.send(a.tex)); } }
  async _upload(jobs) { await this._arts(); const all = new Set(this.owned); for (const [s] of jobs) s.traverse(o => { if (o.material) for (const m of [o.material].flat()) { for (const k in m.uniforms || {}) { const v = m.uniforms[k]?.value; if (v?.isTexture) all.add(v); } if (!m.isShaderMaterial) for (const k in m) if (m[k]?.isTexture) all.add(m[k]); } }); for (const x of all) await this.send(x); }
  /** rehearsal: every program is drawn once before it is needed, a few per frame. What it draws is incomplete: a picture that is made once and then kept must not be taken from it (engine.rehearsal) */
  async _warm(all = false, few = 1) {
    const R = this.e.gl, g = R.getContext(), DR = this.e.drawn, dst = this.e.pool(64, 36, { tag: 'warm' }), names = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']; let left = 0, more = false;
    const hold = f => (...a) => { const rt = R.getRenderTarget(), p = g.getParameter(g.CURRENT_PROGRAM), k = 1; let d = DR.get(p); if (!d) DR.set(p, d = new Set()); if (rt && !rt.shared) { d.add(k); f.apply(g, a); return; } if (d.has(k)) return; if (left <= 0) { more = true; return; } left--; d.add(k); f.apply(g, a); }; const own = {}; for (const n of names) own[n] = hold(g[n]);
    for (const lt of this.at !== undefined ? [this.at] : [...new Set([...this.when, .3 * this.dur, .62 * this.dur, .97 * this.dur])].sort((a, b) => a - b)) for (let i = 0; i < 60; i++) { if (this.dead || !(this.paced || all)) break; left = few; more = false; Object.assign(g, own); this.e.rehearsal = true; try { this.e.shoot(this, this.start + lt, 0, 1, 0, 1, dst); } finally { for (const n of names) delete g[n]; this.e.rehearsal = false; } const f = left === few ? null : g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); g.flush(); for (let j = 0; j < 12; j++) { await this.e.nextFrame(); if (!f || g.getSyncParameter(f, g.SYNC_STATUS) === g.SIGNALED) break; } if (f) g.deleteSync(f); if (!more) break; }
  }
  dispose() { this.dead = true; this.api?.dispose?.(); const mats = new Set(), geos = new Set(); for (const s of [this.scene, this.hud, ...this.pre.filter(q => q.isSub).map(q => q.scene)]) s.traverse(o => { if (o.material) [o.material].flat().forEach(m => mats.add(m)); if (o.geometry && !o.geometry._shared) geos.add(o.geometry); if (o.isLight || o.isInstancedMesh) o.dispose?.(); }); this.batches.forEach(b => b.tex.dispose()); mats.forEach(m => m.dispose()); geos.forEach(g => g.dispose()); this.owned.forEach(x => x.dispose?.()); this.arts.forEach(i => this.e.assets.get(i)?.users.delete(this)); }
}
for (const k in FX) if (typeof FX[k] === 'function') Stage.prototype[k] = function (...a) { return FX[k](this, ...a); };
