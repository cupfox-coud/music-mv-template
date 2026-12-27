// Particles, threads, ribbons, gas, light: things that fill the air of a set. All motion is a function of the time uniforms (uT song time, uL local time, uP 0..1), so any frame can be drawn alone.
import * as THREE from 'three';
import { rng } from '../kit/util.js';
import { LIB, LIBV } from './glsl.js';
import { decl } from './shapes.js';
import { lin, U, setU, BLEND } from './core.js';
import { PAL } from '../song.config.js';
const T = THREE;
const wrap = (S, m, q, o) => { m.u = m.material.uniforms; m.frustumCulled = false; m.renderOrder = q.order || 0; m.uni = z => { for (const k in z) setU(m.u[k], z[k]); return m; }; Object.defineProperties(m, { alpha: { get: () => m.u.uA.value, set: v => { m.u.uA.value = v; m.visible = v > .002; } }, gain: { set: v => { m.u.uGain.value = v; } }, color: { set: v => { m.u.uCol.value.set(...lin(v)); } } }); return S._place(m, o); };
const FOGV = `if(uFog.x>0.) c=mix(c,uFogC,smoothstep(uFog.y,uFog.z,vD)*uFog.x);`;

/**
 * Particles in space, drawn as discs of the right defocus size. opts: n, seed, box [w,h,d] or place(i, r) => [x,y,z]; size (radius px), vary 0..1 (smallest share), color, color2, gain, alpha, blend ('add' for light, default normal)
 * move: GLSL that may change vec3 p, float s (radius), rot, al (alpha), vec2 st (stretch), vec3 cc (colour); it sees r (4 random numbers), uL uT uP, id. shape: disc soft flake petal spark ring quad star | tex + grid [cols,rows] for pictures or characters
 */
export function points(S, o = {}) {
  const n = o.n ?? 400, r = rng(o.seed ?? 1), P = new Float32Array(n * 3), R = new Float32Array(n * 4), B = o.box || [2600, 1500, 1800]; for (let i = 0; i < n; i++) { const q = o.place ? o.place(i, r) : [(r() - .5) * B[0], (r() - .5) * B[1], (r() - .5) * B[2]]; P.set(q, i * 3); R.set([r(), r(), r(), r()], i * 4); }
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new T.InstancedBufferAttribute(P, 3)); g.setAttribute('aR', new T.InstancedBufferAttribute(R, 4)); g.instanceCount = n;
  const D1 = (o.decl || '') + decl(o.uniforms), SH = { disc: 'a*=1.-smoothstep(1.-max(vS,vE),1.,d);', soft: 'a*=exp(-d*d*4.)-.018;', flake: 'float an=atan(q.y,q.x); float rr=.55+.45*vnoise(vec2(an*1.7+vR.z*40.,vR.w*9.)); a*=1.-smoothstep(rr-max(vS,vE),rr,d);', petal: 'vec2 z=vec2(abs(q.x),q.y); float rr=.62*sqrt(max(0.,1.-z.y*z.y))*(.75+.35*z.y)-.16*smoothstep(.75,1.,z.y)*(1.-z.x*3.); a*=1.-smoothstep(-vE*1.5-vS,0.,z.x-rr); c*=.82+.25*q.y;', spark: 'a*=exp(-abs(q.y)*7.)*(1.-smoothstep(.2,1.,abs(q.x)));', ring: 'a*=smoothstep(.74,.8,d)*(1.-smoothstep(.93,1.,d));', quad: 'a*=1.-smoothstep(1.-max(vS,vE),1.,max(abs(q.x),abs(q.y)));', star: 'a*=clamp(.05/(abs(q.x)*abs(q.y)*6.+.02)-.25,0.,1.)*(1.-smoothstep(.4,1.,d));' };
  const m = new T.ShaderMaterial({
    vertexShader: LIBV + `attribute vec3 aP; attribute vec4 aR; uniform float uSize,uVary,uT,uL,uP; uniform vec4 uLens; uniform vec3 uCol,uCol2; varying vec2 vQ; varying vec4 vR; varying vec3 vC; varying float vS,vE,vA,vD; ${D1}
      void main(){ vec3 p=aP; vec4 r=aR; float s=uSize*mix(uVary,1.,r.x), rot=r.y*TAU, al=1., id=float(gl_InstanceID); vec2 st=vec2(1.); vec3 cc=mix(uCol,uCol2,r.z); { ${o.move || ''} }
      vec4 v=viewMatrix*(modelMatrix*vec4(p,1.)); float d=max(-v.z,1.), px=uLens.w/d, coc=min(uLens.y*abs(d-uLens.x)/d,uLens.z), rp=max(s*px,.6), R=rp+coc; al*=min(1.,s*px/.6)*min(1.,s*px/.6)*(rp*rp)/(R*R); vS=coc/R; vE=min(1.2/R,1.); vA=al; vC=cc; vR=r; vD=d; vQ=position.xy; vec2 q=position.xy*(st*rp+coc)/px; float c=cos(rot),z=sin(rot); v.xy+=vec2(c*q.x-z*q.y,z*q.x+c*q.y); gl_Position=projectionMatrix*v; if(al<=0.) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: LIB + `uniform float uA,uGain,uT,uL,uP; uniform vec4 uFog; uniform vec3 uFogC; uniform sampler2D map; varying vec2 vQ; varying vec4 vR; varying vec3 vC; varying float vS,vE,vA,vD; ${D1} void main(){ vec2 q=vQ; float d=length(q), a=1.; vec3 c=vC; ${o.tex ? `vec2 gr=vec2(${(o.grid || [1, 1]).map(x => x.toFixed(1)).join()}); vec2 ce=vec2(floor(vR.z*gr.x),floor(vR.w*gr.y)); vec4 t=texture2D(map,(ce+q*.5+.5)/gr); a*=t.a; ${o.tint === false ? 'c=toLin(t.rgb/max(t.a,1e-4));' : ''}` : SH[o.shape || 'disc']} ${o.frag || ''} c*=uGain; ${FOGV} a*=vA*uA; if(a<.002) discard; gl_FragColor=vec4(c,a); }`,
    uniforms: U({ ...S.shared, uLens: S.lens, uSize: o.size ?? 6, uVary: o.vary ?? .35, uA: o.alpha ?? 1, uGain: o.gain ?? 1, uCol: o.color ?? PAL.PAPER, uCol2: o.color2 ?? o.color ?? PAL.PAPER, map: o.tex || null, ...(o.uniforms || {}) }), transparent: true, depthTest: o.depthTest ?? true, depthWrite: false, side: T.DoubleSide, ...BLEND[o.blend || 'normal'] });
  return wrap(S, new T.Mesh(g, m), o, o);
}

const STRIP = (seg, n) => { const g = new T.InstancedBufferGeometry(), p = [], ix = []; for (let i = 0; i <= seg; i++) p.push(-1, i / seg, 0, 1, i / seg, 0); for (let i = 0; i < seg; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.instanceCount = n; return g; };
/**
 * Many thin threads. path: GLSL body of `vec3 path(float s, vec4 r, float i)` (s 0..1 along the thread, r random, i index) returning a point. w: width in px at z=0, from / to: part of the length that is drawn (uniforms uFrom, uTo; also per thread through GLSL `span`),
 * color, color2 (random mix), gain, lit 0..1 (thread shine), seg, n, twist lines
 */
export function threads(S, o = {}) {
  const n = o.n ?? 60, g = STRIP(o.seg ?? 90, n), r = rng(o.seed ?? 3), R = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) R[i] = r(); g.setAttribute('aR', new T.InstancedBufferAttribute(R, 4)); const D1 = (o.decl || '') + decl(o.uniforms);
  const m = new T.ShaderMaterial({
    vertexShader: LIBV + `attribute vec4 aR; uniform float uT,uL,uP,uW,uFrom,uTo; uniform vec4 uLens; uniform vec3 uCol,uCol2; varying vec3 vC,vTg,vW; varying vec2 vQ; varying float vD,vA,vPx; ${D1}
      vec3 path(float s,vec4 r,float i){ ${o.path || 'return vec3((s-.5)*2000.,(i-10.)*20.,0.);'} }
      void main(){ vec4 r=aR; float i=float(gl_InstanceID), a0=uFrom, a1=uTo, w=uW, al=1.; vec3 cc=mix(uCol,uCol2,r.y); ${o.span || ''} float s=mix(a0,a1,position.y), e=.0015; vec3 p=path(s,r,i), q=path(s+e,r,i), o0=path(s-e,r,i); vec4 v=viewMatrix*(modelMatrix*vec4(p,1.)), v2=viewMatrix*(modelMatrix*vec4(q,1.)), v0=viewMatrix*(modelMatrix*vec4(o0,1.)); vTg=normalize(mat3(modelMatrix)*(q-o0)+1e-6);
      float d=max(-v.z,1.), px=uLens.w/d; vec2 k=v2.xy/max(-v2.z,1.)-v0.xy/max(-v0.z,1.); k=length(k)>1e-9?normalize(k):vec2(1.,0.); float hw=w*.5*px, mn=.75; al*=min(1.,hw/mn); hw=max(hw,mn); vPx=hw; v.xy+=vec2(-k.y,k.x)*position.x*(hw+.7)/px; vQ=vec2(position.x*(hw+.7)/hw,s); vC=cc; vD=d; vA=a1>a0?al:0.; vW=(modelMatrix*vec4(p,1.)).xyz; gl_Position=projectionMatrix*v; ${o.vert || ''} if(vA<=0.||v.z>-9.) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: LIB + `uniform float uA,uGain,uT,uL,uP,uLit,uPly; uniform vec3 uLd; uniform vec4 uFog; uniform vec3 uFogC; varying vec3 vC,vTg,vW; varying vec2 vQ; varying float vD,vA,vPx; ${D1} void main(){ vec3 c=vC; float x=vQ.x, a=clamp((1.-abs(x))*vPx+.5,0.,1.); if(uLit>0.){ vec3 V=normalize(cameraPosition-vW), L=normalize(uLd), tg=normalize(vTg); float tl=dot(tg,L), df=sqrt(max(0.,1.-tl*tl)), rf=max(0.,-tl*dot(tg,V)+df*sqrt(max(0.,1.-dot(tg,V)*dot(tg,V)))); float round=sqrt(max(0.,1.-x*x*.92)), ply=uPly>0.?.78+.22*sin(vQ.y*uPly+x*2.6):1.; vec3 k=(.16+.84*df)*(.35+.65*round)*ply*c+pow(rf,28.)*.35*round*mix(vec3(1.),c,.4); c=mix(c,k,uLit); } ${o.frag || ''} c*=uGain; ${FOGV} a*=vA*uA; if(a<.004) discard; gl_FragColor=vec4(c,a); }`,
    uniforms: U({ ...S.shared, uLens: S.lens, uW: o.w ?? 3, uFrom: o.from ?? 0, uTo: o.to ?? 1, uA: o.alpha ?? 1, uGain: o.gain ?? 1, uLit: o.lit ?? 0, uPly: o.ply ?? 0, uLd: o.light || [-.4, .8, .5], uCol: o.color ?? '#A81E2B', uCol2: o.color2 ?? o.color ?? '#A81E2B', ...(o.uniforms || {}) }), transparent: true, depthTest: o.depthTest ?? true, depthWrite: o.depthWrite ?? !(o.blend === 'add'), side: T.DoubleSide, ...BLEND[o.blend || 'normal'] });
  return wrap(S, new T.Mesh(g, m), o, o);
}
/**
 * Satin bands. path: GLSL body of `vec3 path(float s, float i)`; side: GLSL body of `vec3 side(float s, float i)` = direction of the width (default: world up turned by `twist` radians along the band). w: width px, from / to drawn part (uFrom, uTo), color, back (colour of the reverse), n bands
 */
export function ribbon(S, o = {}) {
  const n = o.n ?? 1, g = STRIP(o.seg ?? 160, n), D1 = (o.decl || '') + decl(o.uniforms);
  const m = new T.ShaderMaterial({
    vertexShader: LIBV + `uniform float uT,uL,uP,uW,uFrom,uTo,uTwist; varying vec3 vN,vTg,vW; varying vec2 vQ; varying float vD,vI; ${D1}
      vec3 path(float s,float i){ ${o.path || 'return vec3((s-.5)*2400.,sin(s*9.+uL*2.)*120.,cos(s*7.)*120.);'} } vec3 side(float s,float i){ ${o.side || 'float a=s*uTwist; vec3 t=normalize(path(s+.004,i)-path(s-.004,i)); vec3 u=normalize(cross(t,vec3(0.,0.,1.))+vec3(1e-5,0.,0.)); return u*cos(a)+cross(t,u)*sin(a);'} }
      void main(){ float i=float(gl_InstanceID), a0=uFrom, a1=uTo, w=uW; ${o.span || ''} float s=mix(a0,a1,position.y); vec3 p=path(s,i), t=normalize(path(s+.002,i)-path(s-.002,i)+1e-6), b=normalize(side(s,i)); p+=b*position.x*w*.5; vTg=normalize(mat3(modelMatrix)*t); vN=normalize(mat3(modelMatrix)*cross(t,b)); vec4 q=modelMatrix*vec4(p,1.); vW=q.xyz; vQ=vec2(position.x,s); vI=i; vec4 v=viewMatrix*q; vD=-v.z; gl_Position=projectionMatrix*v; if(a1<=a0) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: LIB + `uniform float uA,uGain,uT,uL,uP,uW,uLit; uniform vec3 uCol,uCol2,uLd; uniform vec4 uFog; uniform vec3 uFogC; varying vec3 vN,vTg,vW; varying vec2 vQ; varying float vD,vI; ${D1} void main(){ bool fr=gl_FrontFacing; vec3 c=fr?uCol:uCol2, V=normalize(cameraPosition-vW), N=normalize(vN)*(dot(vN,V)<0.?-1.:1.), L=normalize(uLd), tg=normalize(vTg), H=normalize(L+V); float a=clamp((1.-abs(vQ.x))/max(fwidth(vQ.x),1e-5),0.,1.);
      float df=max(dot(N,L),0.)*.75+.25*max(-dot(N,L),0.)+.10, th=dot(tg,H), an=pow(max(0.,1.-th*th),40.)*(.4+.6*max(dot(N,L),0.)), fl=pow(1.-abs(dot(N,V)),3.); float fib=.94+.06*vnoise(vec2(vQ.x*uW*.55,vQ.y*3.)); vec3 k=c*(df*1.15+.05)*fib+mix(vec3(1.),c,.8)*an*(.10+.55*luma(c))*fib+c*fl*.35; k*=1.-.35*smoothstep(.9,.93,abs(vQ.x))*(1.-smoothstep(.95,.97,abs(vQ.x))); c=mix(c,k,uLit); ${o.frag || ''} c*=uGain; ${FOGV} a*=uA; if(a<.004) discard; gl_FragColor=vec4(c,a); }`,
    uniforms: U({ ...S.shared, uW: o.w ?? 120, uFrom: o.from ?? 0, uTo: o.to ?? 1, uTwist: o.twist ?? 0, uA: o.alpha ?? 1, uGain: o.gain ?? 1, uLit: o.lit ?? 1, uLd: o.light || [-.4, .7, .6], uCol: o.color ?? '#A81E2B', uCol2: o.back ?? o.color ?? '#6d1420', ...(o.uniforms || {}) }), transparent: true, depthTest: o.depthTest ?? true, depthWrite: true, side: T.DoubleSide, ...BLEND[o.blend || 'normal'] });
  return wrap(S, new T.Mesh(g, m), o, o);
}

/**
 * Smoke or gas standing in the set: slices of a moving noise volume between z0 (near) and z1 (far); figures and letters stand inside it. The slices wander over the samples of a frame, so the export shows a smooth volume.
 * opts: n slices, x, y centre, w, h, z0, z1, scale (size of the billows px), density, color (lit), dark (shadow), flow [x,y,z] px/s, turn (curl), mask: GLSL float factor using px, wp (world point), light: [x,y,z] of a lamp in the gas with lampCol, lampR
 */
export function gas(S, o = {}) {
  const n = o.n ?? 12, z0 = o.z0 ?? 500, z1 = o.z1 ?? -1200, w = o.w ?? 5200, h = o.h ?? 3000, g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; const D1 = (o.decl || '') + decl(o.uniforms);
  const m = new T.ShaderMaterial({
    vertexShader: `uniform float uJ,uN; uniform vec2 uZ; uniform vec4 uBox; varying vec3 vP; varying float vK,vD; void main(){ float i=float(gl_InstanceID); vK=(i+uJ)/uN; float z=mix(uZ.y,uZ.x,vK); vP=vec3(uBox.xy+position.xy*uBox.zw,z); vec4 v=viewMatrix*(modelMatrix*vec4(vP,1.)); vD=-v.z; gl_Position=projectionMatrix*v; }`,
    fragmentShader: LIB + `uniform float uT,uL,uP,uA,uGain,uN,uSc,uDen,uTurn,uLampR; uniform vec2 uZ; uniform vec3 uCol,uDark,uFlow,uLamp,uLampC,uSun; uniform vec4 uFog; uniform vec3 uFogC; varying vec3 vP; varying float vK,vD; ${D1}
      float den(vec3 q){ vec3 b=q; q.xy+=uTurn*vec2(sin(q.y*1.3+q.z+uL*.31),cos(q.x*1.1-q.z*.8-uL*.23)); float f=fbm3(q); f+=.35*(vnoise3(q*3.7+f*2.)-.5); return f; }
      void main(){ vec3 wp=vP; vec2 px=vP.xy; vec3 q=(wp-uFlow*uL)/uSc; float m=1.; ${o.mask || ''} if(m<.0005) discard; float f=den(q); float a=smoothstep(.36,.82,f-.10*(1.-m))*m*uDen*(uZ.x-uZ.y)/uN*.001; a=1.-exp(-a*6.); ${o.frag ? '' : 'if(a*uA<.002) discard;'}      /* nothing here: the noise for its shading can be saved */ float s=den(q+uSun*.22), sh=clamp((f-s)*3.2+.5,0.,1.); vec3 c=mix(uDark,uCol,sh); vec3 ld=uLamp-wp; float lr=length(ld)/max(uLampR,1.); c+=uLampC/(1.+lr*lr*lr*3.)*(.35+.65*sh); ${o.frag || ''} c*=uGain; ${FOGV} float nr=smoothstep(20.,260.,vD); a*=uA*nr; if(a<.002) discard; gl_FragColor=vec4(c,a); }`,
    uniforms: U({ ...S.shared, uJ: 0, uN: n, uZ: [z0, z1], uBox: [o.x || 0, o.y || 0, w, h], uA: o.alpha ?? 1, uGain: o.gain ?? 1, uSc: o.scale ?? 620, uDen: o.density ?? 1, uTurn: o.turn ?? .6, uCol: o.color ?? '#3CF5B0', uDark: o.dark ?? '#07251c', uFlow: o.flow || [60, 25, 0], uSun: o.sun || [-.4, .8, .4], uLamp: o.lamp || [0, 0, 1e6], uLampC: o.lampCol ?? [0, 0, 0], uLampR: o.lampR ?? 500, ...(o.uniforms || {}) }), transparent: true, depthTest: true, depthWrite: false, side: T.DoubleSide, ...BLEND[o.blend || 'normal'] });
  const q = wrap(S, new T.Mesh(g, m), { order: 40, ...o }, { ...o, x: 0, y: 0, scale: 0 }); S.on(() => { m.uniforms.uJ.value = S.smp.n > 1 ? ((S.smp.i * .61803398 + .5) % 1) : .5; }); return q;
}

/** visible cone of light from `pos` along `dir` (or to `at`). len, r0, r1 radii; color, power, dust 0..1. Set .aim(x,y,z) per frame */
export function beam(S, o = {}) {
  const len = o.len ?? 2600, g = new T.CylinderGeometry(1, 1, 1, 72, 24, true); g.translate(0, -.5, 0); g.rotateX(-Math.PI / 2);      // from the origin along +z… turned by lookAt
  const m = new T.ShaderMaterial({
    vertexShader: `uniform float uR0,uR1,uLen; varying vec3 vW,vN,vL; varying float vS; void main(){ float s=position.z; vS=s; float r=mix(uR0,uR1,s); vec3 p=vec3(position.xy*r,s*uLen); vL=p; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*vec3(position.xy,-(uR1-uR0)/uLen)); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: LIB + `uniform float uT,uL,uA,uGain,uDust,uFall; uniform vec3 uCol; varying vec3 vW,vN,vL; varying float vS; void main(){ vec3 V=normalize(cameraPosition-vW); float f=abs(dot(normalize(vN),V)); f=pow(f,2.2); float n=mix(1.,.45+1.1*fbm3(vec3(vL.xy*.004,vL.z*.0016-uL*.12)),uDust); float a=f*n*pow(max(0.,1.-vS),uFall)*smoothstep(0.,.015,vS)*uA; gl_FragColor=vec4(uCol*uGain,a*.5); }`,
    uniforms: U({ ...S.shared, uR0: o.r0 ?? 14, uR1: o.r1 ?? 420, uLen: len, uA: o.alpha ?? 1, uGain: o.power ?? 1, uDust: o.dust ?? .6, uFall: o.fall ?? 1.3, uCol: o.color ?? '#ffffff' }), transparent: true, depthTest: true, depthWrite: false, side: T.DoubleSide, ...BLEND.add });
  const q = wrap(S, new T.Mesh(g, m), { order: 50, ...o }, {}); q.position.set(...(o.pos || [0, 900, 0])); q.aim = (x, y, z) => { q.up.set(0, 1, .001); q.lookAt(x, y, z); return q; }; q.aim(...(o.at || [0, -540, 0])); return q;
}

/** lightning from a to b (px, world). n: 1 trunk + branches, amp: how far it jumps, w: width; set .seed (any number) to get another shape, .grow 0..1 */
export function bolt(S, o = {}) {
  const q = threads(S, { n: o.n ?? 9, seg: o.seg ?? 110, w: o.w ?? 7, color: o.color ?? '#eaf4ff', gain: o.gain ?? 9, blend: 'add', seed: o.seedPlace ?? 5, order: o.order ?? 60, depthTest: o.depthTest ?? true, uniforms: { uAa: o.a || [-900, 500, 0], uBb: o.b || [500, -500, 0], uAmp: o.amp ?? 150, uSd: 0, uGrow: 1 },
    decl: `float nz(float x,float k){ float i=floor(x),f=x-i; return mix(h21(vec2(i,k)),h21(vec2(i+1.,k)),f)*2.-1.; } vec3 jag(float s,float k){ vec3 d=vec3(0.); float a=1.,f=5.; for(int j=0;j<5;j++){ d+=a*vec3(nz(s*f,k+float(j)*3.1),nz(s*f,k+float(j)*5.7+40.),nz(s*f,k+float(j)*9.3+80.)); a*=.52; f*=2.1; } return d; } uniform vec3 uAa2; `.replace('uniform vec3 uAa2;', ''),
    path: `float env=smoothstep(0.,.06,s)*(1.-smoothstep(.94,1.,s)); if(i<.5) return mix(uAa,uBb,s)+jag(s,uSd)*uAmp*env; float s0=fract(r.x+uSd*.37)*.75+.05; vec3 o0=mix(uAa,uBb,s0)+jag(s0,uSd)*uAmp*smoothstep(0.,.06,s0); vec3 dr=normalize(uBb-uAa+(vec3(h21(vec2(i,uSd)),h21(vec2(i,uSd+3.)),h21(vec2(i,uSd+7.)))*2.-1.)*length(uBb-uAa)*.9); return o0+dr*s*length(uBb-uAa)*(.12+.3*r.z)+jag(s*(.4+r.z),uSd+i*7.)*uAmp*.7*s;`,
    span: `a1=min(1.,uGrow); if(i>.5){ float s0=fract(r.x+uSd*.37)*.75+.05; a1=clamp((uGrow-s0)*3.,0.,1.); w*=.34; al*=.7; }`, vert: `` , frag: `a*=pow(max(0.,1.-abs(x)),.7); ` });
  Object.defineProperties(q, { seed: { set: v => { q.u.uSd.value = v; } }, grow: { set: v => { q.u.uGrow.value = v; } } }); q.ends = (a, b) => { q.u.uAa.value.set(...a); q.u.uBb.value.set(...b); return q; }; return q;
}

/** sheet of flames, standing on its lower edge. h: height the tongues reach, power, color ramp dark -> hot; use two or three behind each other at different z and seed */
export function fire(S, o = {}) {
  return S.plane({ w: o.w ?? 2600, h: o.h ?? 1300, blend: 'add', depthWrite: false, order: o.order ?? 30, ...o, uniforms: { uSeed: o.seed ?? 0, uSpeed: o.speed ?? 1, uTall: o.tall ?? 1, uHotA: o.cold ?? '#7a0a02', uHotB: o.mid ?? '#ff3a08', uHotC: o.hot ?? '#ffc860', ...(o.uniforms || {}) },
    frag: `float t=uL*uSpeed; vec2 q=vec2(px.x*.0030+uSeed*7.3,uv.y*2.6); vec2 w=vec2(fbm(q*1.2+vec2(0.,-t*1.5)),fbm(q*1.4+vec2(5.2,-t*2.0)))-.5; float hgt=uTall*(.42+.75*vnoise(vec2(q.x*.9,t*.55))+.35*vnoise(vec2(q.x*2.7,t*1.1+9.))); float y=uv.y/max(hgt,.05); float f=fbm(vec2(q.x*2.3+w.x*2.4*(.4+y),q.y*.85-t*2.3+w.y*1.6)); float k=f*1.55-y*.92-.12+.35*(1.-smoothstep(0.,.35,y)); float body=smoothstep(.02,.30,k); a=body*(1.-smoothstep(.75,1.,uv.y)); float hot=clamp(k*1.25,0.,1.); vec3 e=mix(uHotA*.9,uHotB*1.6,smoothstep(.05,.42,hot)); e=mix(e,uHotC*2.6,smoothstep(.45,.95,hot)); float vein=ridge(vec2(q.x*3.1+w.x*3.,q.y*1.3-t*2.9)); c=e*(.45+.95*vein*vein); c.g+=.24*max(0.,c.r-.45); c.b+=.035*max(0.,c.r-1.6); ${o.frag || ''}` });
}
