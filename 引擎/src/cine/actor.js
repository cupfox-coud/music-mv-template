// Painted figure as a relief that can be lit: colour + normal + depth + region masks. Real lights, cast shadows inside the relief, rim light, gradient looks, burn, halftone, line art.
import * as THREE from 'three';
import { LIB, LIBV } from './glsl.js';
import { decl } from './shapes.js';
import { lin, U, setU, BLEND } from './core.js';
import { PAL } from '../song.config.js';
const T = THREE, V4 = (n) => Array.from({ length: n }, () => new T.Vector4());
const VERT = /* glsl */`
uniform sampler2D tN; uniform vec4 uCrop; uniform vec2 uSize,uAnc; uniform float uRelief,uT,uL,uP; uniform vec3 uRS; varying vec2 vUv,vQ,vL; varying vec3 vW,vNx,vNy,vNz; DECL
// depth for the mesh: near things spread one cell outwards, so the stretched strip at a depth step lies behind them
float depthAt(vec2 u){ float s=0.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ float q=texture2DLod(tN,u+vec2(float(i),float(j))*uRS.xy,uRS.z).b; q*=q; q*=q; s+=q*q; } return pow(s/9.+1e-12,.125); }
void main(){ vQ=uv; vUv=mix(uCrop.xy,uCrop.zw,uv); float d=uRelief>0.?depthAt(vUv):.5; vec3 p=vec3((uv-uAnc)*uSize,(d-.5)*uRelief); vL=(uv-.5)*uSize; VERTHOOK
  vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; mat3 m=mat3(modelMatrix); vNx=normalize(m*vec3(1.,0.,0.)); vNy=normalize(m*vec3(0.,1.,0.)); vNz=normalize(m*vec3(0.,0.,1.)); gl_Position=projectionMatrix*viewMatrix*w; }`;
const COMMON = LIB + /* glsl */`
uniform sampler2D map,tN,tM,tS; uniform vec4 uTx; uniform float uT,uL,uP,uA,uGain,uMasks,uFlip,uPx; uniform vec3 uSway,uRS; uniform vec4 uCut; varying vec2 vUv,vQ,vL; varying vec3 vW,vNx,vNy,vNz;
float Al(vec2 u,float l){ return (u.x<0.||u.x>1.||u.y>1.)?0.:texture2DLod(map,vec2(u.x,max(u.y,.004)),l).a; }
float sliver(vec2 u){ if(uRS.x<=0.) return 1.; float s=abs(dot(normalize(cross(dFdx(vW),dFdy(vW))),vNz)); return mix(smoothstep(.10,.30,s),1.,smoothstep(.80,.985,Al(u,4.5))); }
vec2 sway(vec2 u){ if(uSway.x<=0.||uMasks<.5) return u; vec3 a=texture2DLod(tM,u,4.).rgb, b=texture2DLod(tS,u,4.).rgb; float e=1.-texture2DLod(map,u,6.).a, w=a.r*(.22+1.3*e)+b.g*(.45+1.7*e)+(a.b*.3+b.r*.2)*(.2+e), ph=u.y*9.+u.x*5.+uSway.z; vec2 o=vec2(sin(uL*uSway.y+ph)+.5*sin(uL*uSway.y*1.7+ph*1.9),.4*cos(uL*uSway.y*.9+ph*1.3)); return u+o*w*uSway.x*uPx*uTx.xy; }
`;
const FRAG = COMMON + /* glsl */`
uniform vec4 uLp[4],uLc[4],uLk[4]; uniform vec3 uAmbA,uAmbB; uniform float uLit,uSat,uCon; uniform vec3 uTint; uniform vec4 uRimC[2],uRimD[2]; uniform vec4 uR0,uR1,uR2,uR3; uniform vec4 uSil,uLine,uLineF,uHalf,uHalfI,uHalfP,uDis,uDisC,uDisD,uFog; uniform vec3 uFogC; uniform float uLod,uGl;
DECL
void main(){ vec2 uv=sway(vUv); if(uGl>0.){ float b=floor(vL.y/22.), r=h21(vec2(b,floor(uL*24.))); uv.x+=(r-.5)*step(.62,h21(vec2(b*3.1,floor(uL*24.)+9.)))*uGl*.35; }
  vec4 t=uLod>0.?texture2DLod(map,uv,uLod):texture2D(map,uv); float a=t.a; a*=sliver(uv); if(uv.x<0.||uv.x>1.||uv.y>1.||uv.y<0.) a=0.; vec3 base=t.rgb, b=toSrgb(base); float l=dot(b,vec3(.299,.587,.114));
  vec3 m1=vec3(0.),m2=vec3(0.); if(uMasks>.5){ m1=texture2D(tM,uv).rgb; m2=texture2D(tS,uv).rgb; } vec4 nd=texture2D(tN,uv);
  float hair=m1.r,skin=m1.g,coat=m1.b,pink=m2.r,crim=m2.g; vec3 c=base;
  c=mix(vec3(luma(c)),c,uSat); if(uCon!=1.) c=pow(max(c,0.)/.35,vec3(uCon))*.35; c*=uTint;
  if(uR0.a>0.) c=mix(c,ramp4(clamp(l,0.,1.),uR0.rgb,uR1.rgb,uR2.rgb,uR3.rgb),uR0.a);
  vec2 nx=(nd.rg*2.-1.)*vec2(uFlip,1.); vec3 n=normalize(vNx*nx.x+vNy*nx.y+vNz*sqrt(max(.02,1.-dot(nx,nx)))); float d0=nd.b;
  if(uLit>0.){ vec3 lt=mix(uAmbB,uAmbA,n.y*.5+.5); float R=.34*min(uTx.z,uTx.w); for(int i=0;i<4;i++){ if(uLp[i].w<.5) continue; vec3 L=uLp[i].xyz; float at=1.; if(uLp[i].w>1.5){ L-=vW; float r=length(L)/max(uLk[i].w,1.); at=1./(1.+r*r); } L=normalize(L); float k=dot(n,L), s=uLc[i].w; k=smoothstep(uLk[i].x-s,uLk[i].x+s,k);
      if(uLk[i].y>0.){ vec2 sd=vec2(dot(L,vNx)*uFlip,dot(L,vNy)); float sl=length(sd), rise=dot(L,vNz)/max(sl,.05); sd/=max(sl,1e-3); float j=ign(gl_FragCoord.xy+floor(uT*60.)*3.7), o=0.; for(int q=1;q<=12;q++){ float x=(float(q)-j)/12.; x=x*x*uLk[i].z; float h=texture2DLod(tN,uv+sd*x*uTx.xy,1.5).b; o=max(o,smoothstep(0.,14.,(h-d0)*R-x*max(rise,0.)-2.)*(1.-x/uLk[i].z*.5)); } k*=1.-o*uLk[i].y; }
      lt+=uLc[i].rgb*k*at; } c*=mix(vec3(1.),lt,uLit); }
  if(uLine.a>0.){ float b1=dot(toSrgb(texture2DLod(map,uv,3.2).rgb),vec3(.299,.587,.114)), ink=clamp(max(smoothstep(.035,.20,b1-l)*.9+smoothstep(.42,.22,l)*.9,smoothstep(.92,.45,Al(uv,1.))*step(.02,a)),0.,1.); c=mix(c,mix(uLineF.rgb,uLine.rgb,ink),uLine.a); a=mix(a,a*mix(ink,1.,uLineF.a),uLine.a); }
  if(uHalf.x>0.){ float v=1.-smoothstep(uHalf.w-.38,uHalf.w+.38,luma(toSrgb(c))); c=mix(c,mix(uHalfP.rgb,uHalfI.rgb,halftone(vL,uHalf.y,uHalf.z,v)),uHalf.x); }
  for(int i=0;i<2;i++) if(uRimC[i].a>0.){ vec2 dir=vec2(cos(uRimD[i].x)*uFlip,sin(uRimD[i].x)), st=dir*uTx.xy*uRimD[i].y*uPx; float s=0.; for(int k=1;k<=6;k++){ float q=float(k)/6.; s+=(1.-Al(uv+st*q,1.+q*1.5))*(1.-q*.75); } s=clamp(s/2.4,0.,1.); s=s*s*(3.-2.*s); if(uRimD[i].z>0.) s=max(s,uRimD[i].z*smoothstep(.02,.09,d0-texture2DLod(tN,uv+st*.8,1.).b)); c+=uRimC[i].rgb*uRimC[i].a*s*(.35+.65*sat1(luma(base)*1.6)); }
  c=mix(c,uSil.rgb,uSil.a); HOOK
  if(uCut.z!=0.) a*=aa((dot(vL,vec2(cos(uCut.x),sin(uCut.x)))-uCut.y)*uCut.z);
  if(uDis.x>0.){ float f=fbm(vL*uDis.y+uDisD.w)*.62+vnoise(vL*uDis.y*6.)*.12; f=mix(f,sat1(dot(vQ-.5,uDisD.xy)+.5),uDisD.z); float k=uDis.x*1.25-.12, g=f-k; a*=smoothstep(-.004,.004,g); c=mix(c,vec3(.004,.002,.002),smoothstep(uDis.z*2.2,0.,g)*uDis.w); c+=uDisC.rgb*uDisC.a*smoothstep(uDis.z,0.,g); }
  c*=uGain; if(uFog.x>0.) c=mix(c,uFogC,smoothstep(uFog.y,uFog.z,length(vW-cameraPosition))*uFog.x); a*=uA; if(a<.003) discard; gl_FragColor=vec4(max(c,0.),a); }`;
const ZF = COMMON + `DECL
void main(){ vec2 uv=sway(vUv); float a=texture2D(map,uv).a*sliver(uv); if(uCut.z!=0.&&(dot(vL,vec2(cos(uCut.x),sin(uCut.x)))-uCut.y)*uCut.z>0.) discard; if(a*uA<.5) discard; gl_FragColor=vec4(0.); }`;
/** everything a figure can do; set in opts or per frame on A.p (the values given at build are restored before every frame) */
const P0 = () => ({
  a: 1, gain: 1, sat: 1, con: 1, tint: '#ffffff', lod: 0,       // con: contrast round mid grey
  lit: 0, amb: ['#ffffff', '#ffffff'], lights: null,             // lit 0..1; lights: [{dir:[x,y,z] towards the light | pos:[x,y,z], radius, color, power, soft (.05 hard … .8 round), bias, shadow 0..1, reach px}]
  rim: null,                                                      // [{color, power, dir: angle in radians the light comes from (y up), w: px, inner 0..1}] (one or two)
  ramp: null,                                                     // [dark, low, high, light, amount] gradient map over luminance
  sil: null, line: null, half: null,                              // sil: [color, amount]; line: {a, color, fill, fillA}; half: {a, cell, ang, ink, paper, mid}
  dis: null, cut: null, glitch: 0, sway: [0, 2.4],                 // dis: {k 0..1, scale, edge, char, color, glow, dir:[x,y], mix, seed}; cut: [angle, offset px from the centre, side]; sway: [px, speed]
});
export class Actor extends T.Group {
  constructor(art, o) {
    super(); this.art = art; this.o = o; this.isActor = true; this.base = { ...P0() }; for (const k in this.base) if (o[k] !== undefined) this.base[k] = o[k]; this.p = { ...this.base };
    const sh = o.shared || {}; this.u = U({ map: null, tN: null, tM: null, tS: null, uTx: [1, 1, 1, 1], uT: 0, uL: 0, uP: 0, uA: 1, uGain: 1, uMasks: 0, uFlip: 1, uPx: 1, uSway: [0, 2, 0], uCut: [0, 0, 0, 0], uCrop: [0, 0, 1, 1], uSize: [1, 1], uAnc: [.5, 0], uRelief: o.relief ?? 0, uRS: [0, 0, 3], uLp: { isUniform: true, value: V4(4) }, uLc: { isUniform: true, value: V4(4) }, uLk: { isUniform: true, value: V4(4) }, uAmbA: [1, 1, 1], uAmbB: [1, 1, 1], uLit: 0, uSat: 1, uCon: 1, uTint: [1, 1, 1], uRimC: { isUniform: true, value: V4(2) }, uRimD: { isUniform: true, value: V4(2) }, uR0: [0, 0, 0, 0], uR1: [0, 0, 0, 0], uR2: [0, 0, 0, 0], uR3: [0, 0, 0, 0], uSil: [0, 0, 0, 0], uLine: [0, 0, 0, 0], uLineF: [1, 1, 1, 1], uHalf: [0, 6, .4, .5], uHalfI: [0, 0, 0, 0], uHalfP: [1, 1, 1, 0], uDis: [0, .004, .05, 1], uDisC: [0, 0, 0, 0], uDisD: [0, 1, 0, 0], uFog: [0, 0, 1, 0], uFogC: [0, 0, 0], uLod: 0, uGl: 0, ...sh, ...(o.uniforms || {}) });
    const D = (o.decl || '') + decl(o.uniforms), vs = VERT.replace('DECL', D).replace('VERTHOOK', o.vert || ''), sx = o.relief ? o.seg || (o.relief > 400 ? 150 : 84) : 1, g = new T.PlaneGeometry(1, 1, sx, sx); this.seg = sx;
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({ vertexShader: LIBV + vs, fragmentShader: FRAG.replace('DECL', D).replace('HOOK', o.frag || ''), uniforms: this.u, transparent: true, depthTest: o.depthTest ?? true, depthWrite: false, side: T.DoubleSide, ...BLEND[o.blend || 'normal'] })); this.mesh.frustumCulled = false; this.mesh.renderOrder = o.order || 0; this.add(this.mesh);
    if (o.depthWrite !== false) { this.zm = new T.Mesh(g, new T.ShaderMaterial({ vertexShader: LIBV + vs, fragmentShader: ZF.replace('DECL', D), uniforms: this.u, transparent: true, depthWrite: true, colorWrite: false, side: T.DoubleSide })); this.zm.frustumCulled = false; this.zm.renderOrder = o.order || 0; this.add(this.zm); }
    if (o.cast) { this.shade = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ alphaTest: .5, colorWrite: false, depthWrite: false, side: T.DoubleSide })); this.shade.castShadow = true; this.shade.frustumCulled = false; this.add(this.shade); }      // the figure's outline throws a real shadow from S.sun / S.spot
    this.flip = !!o.flip; this.crop = o.crop || [0, 0, 1, 1]; this.position.set(o.x || 0, o.y || 0, o.z || 0); if (o.rot) this.rotation.z = o.rot; if (o.scale) this.scale.setScalar(o.scale); this.ax = o.ax ?? .5; this.ay = o.ay ?? 0; this.fit();
  }
  /** size in px once the picture is there; h or w given in opts */
  fit() { const a = this.art.color, c = this.crop, r = a.w ? a.w * (c[2] - c[0]) / (a.h * (c[3] - c[1])) : .75, o = this.o; if (o.w && !o.h) { this.w = o.w; this.h = o.w / r; } else { this.h = o.h || 1080; this.w = this.h * r; } const u = this.u; u.uSize.value.set(this.w, this.h); u.uAnc.value.set(this.ax, this.ay); const f = this.flip, v0 = 1 - c[3], v1 = 1 - c[1]; u.uCrop.value.set(f ? c[2] : c[0], v0, f ? c[0] : c[2], v1); if (this.shade) { const s = this.shade, q = s.geometry.attributes.uv, x0 = f ? c[2] : c[0], x1 = f ? c[0] : c[2]; q.setXY(0, x0, v1); q.setXY(1, x1, v1); q.setXY(2, x0, v0); q.setXY(3, x1, v0); q.needsUpdate = true; s.scale.set(this.w, this.h, 1); s.position.set((.5 - this.ax) * this.w, (.5 - this.ay) * this.h, 0); s.material.map = a.tex; } u.uFlip.value = f ? -1 : 1; if (a.w) { u.uTx.value.set(1 / a.w, 1 / a.h, a.w, a.h); u.uPx.value = a.h * (c[3] - c[1]) / this.h; const cw = Math.abs(c[2] - c[0]) / this.seg, ch = (c[3] - c[1]) / this.seg, nw = this.art.n?.w || a.w / 2, nh = this.art.n?.h || a.h / 2; u.uRS.value.set(this.o.relief ? cw * 1.5 : 0, ch * 1.5, Math.max(0, Math.log2(Math.max(cw * nw, ch * nh)) + .6)); } return this; }
  /** where an image point (u from the left, v from the top, 0..1 of the whole picture) is inside the actor's own space */
  at(u, v) { const c = this.crop, x = (u - c[0]) / (c[2] - c[0]), y = 1 - (v - c[1]) / (c[3] - c[1]); return [((this.flip ? 1 - x : x) - this.ax) * this.w, (y - this.ay) * this.h]; }
  rest() { this.base = { ...this.p }; return this; } reset() { this.p = { ...this.base }; }
  uni(o) { for (const k in o) setU(this.u[k], o[k]); return this; }
  commit() {
    const u = this.u, p = this.p, a = this.art, s4 = (x, c, w) => { const q = lin(c); x.value.set(q[0], q[1], q[2], w); }; u.map.value = a.color.tex; u.tN.value = a.n?.tex || null; u.tM.value = a.m?.tex || null; u.tS.value = a.s?.tex || null; u.uMasks.value = a.m?.tex && !a.m.placeholder ? 1 : 0; if (this._fw !== a.color.w) { this._fw = a.color.w; this.fit(); }
    u.uA.value = p.a; u.uGain.value = p.gain; u.uSat.value = p.sat; u.uCon.value = p.con; setU(u.uTint, p.tint); u.uLod.value = p.lod; u.uGl.value = p.glitch; u.uSway.value.set(p.sway[0], p.sway[1] ?? 2.4, p.sway[2] ?? 0); this.visible = p.a > .002;
    u.uLit.value = p.lit; setU(u.uAmbA, p.amb[0]); setU(u.uAmbB, p.amb[1]); for (let i = 0; i < 4; i++) { const L = p.lights?.[i]; if (!L || !(L.power ?? 1)) { u.uLp.value[i].w = 0; continue; } const q = L.pos || L.dir || [0, 0, 1], c = lin(L.color || '#ffffff'), k = L.power ?? 1; u.uLp.value[i].set(q[0], q[1], q[2], L.pos ? 2 : 1); u.uLc.value[i].set(c[0] * k, c[1] * k, c[2] * k, L.soft ?? .35); u.uLk.value[i].set(L.bias ?? .15, L.shadow ?? 0, (L.reach ?? 90) * u.uPx.value, L.radius ?? 600); }
    for (let i = 0; i < 2; i++) { const r = p.rim?.[i]; if (!r) { u.uRimC.value[i].w = 0; continue; } const c = lin(r.color || '#ffffff'); u.uRimC.value[i].set(c[0], c[1], c[2], r.power ?? 1); u.uRimD.value[i].set(r.dir ?? 0, r.w ?? 10, r.inner ?? 0, 0); }
    if (p.ramp) { s4(u.uR0, p.ramp[0], p.ramp[4] ?? 1); s4(u.uR1, p.ramp[1], 0); s4(u.uR2, p.ramp[2], 0); s4(u.uR3, p.ramp[3], 0); } else u.uR0.value.w = 0;
    if (p.sil) s4(u.uSil, p.sil[0], p.sil[1] ?? 1); else u.uSil.value.w = 0; const l = p.line; if (l && l.a) { s4(u.uLine, l.color || PAL.PAPER, l.a); s4(u.uLineF, l.fill || PAL.INK, l.fillA ?? 1); } else u.uLine.value.w = 0; const h = p.half; if (h && h.a) { u.uHalf.value.set(h.a, h.cell ?? 7, h.ang ?? .5, h.mid ?? .5); s4(u.uHalfI, h.ink || PAL.INK, 0); s4(u.uHalfP, h.paper || PAL.PAPER, 0); } else u.uHalf.value.x = 0;
    const d = p.dis; if (d && d.k > 0) { u.uDis.value.set(d.k, d.scale ?? .006, d.edge ?? .05, d.char ?? 1); s4(u.uDisC, d.color || '#ff5a24', d.glow ?? 6); u.uDisD.value.set(...(d.dir || [0, 1]), d.mix ?? 0, d.seed ?? 0); } else u.uDis.value.x = 0; if (p.cut) u.uCut.value.set(p.cut[0], p.cut[1], p.cut[2] ?? 1, 0); else u.uCut.value.z = 0;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.zm?.material.dispose(); if (this.shade) { this.shade.geometry.dispose(); this.shade.material.dispose(); } }
}
