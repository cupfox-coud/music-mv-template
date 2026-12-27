// GLSL shared by every shader of the film. Everything works in LINEAR light, scene-referred: 1.0 = paper white, above 1 glows.
import { PAL } from '../song.config.js';
const lin = h => [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).toFixed(5); }).join();
export const LIB = /* glsl */`
#define texture2DLod textureLod
#define TAU 6.28318530718
#define PI 3.14159265359
// colours of the film (song.config.js, palette), linear
${Object.entries(PAL).map(([k, h]) => `const vec3 ${k}=vec3(${lin(h)});`).join(' ')}
float sat1(float x){return clamp(x,0.,1.);} vec3 sat3(vec3 x){return clamp(x,0.,1.);}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 toLin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 toSrgb(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float remap(float x,float a,float b){return clamp((x-a)/(b-a),0.,1.);}
uint hu(uint x){x^=x>>16;x*=0x7feb352dU;x^=x>>15;x*=0x846ca68bU;x^=x>>16;return x;}
float h11(float p){return float(hu(floatBitsToUint(p+.5)))/4294967295.;}
float h21(vec2 p){return float(hu(floatBitsToUint(p.x+.5)+hu(floatBitsToUint(p.y+17.5))))/4294967295.;}
vec2 h22(vec2 p){float n=h21(p);return vec2(n,h21(p+vec2(37.,91.)*(n+1.)));}
float h31(vec3 p){return float(hu(floatBitsToUint(p.x+.5)+hu(floatBitsToUint(p.y+17.5)+hu(floatBitsToUint(p.z+5.5)))))/4294967295.;}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float vnoise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),b=mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y);return mix(a,b,f.z);}
const mat2 FR=mat2(.8,-.6,.6,.8);
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=FR*p*2.03+7.1;a*=.5;}return s/.96875;}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise3(p);p.xy=FR*p.xy;p=p*2.03+7.1;a*=.5;}return s/.96875;}
float ridge(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*(1.-abs(vnoise(p)*2.-1.));p=FR*p*2.03+7.1;a*=.5;}return s/.96875;}
vec2 curl(vec2 p,float z){float e=.02;float a=fbm3(vec3(p+vec2(0,e),z)),b=fbm3(vec3(p-vec2(0,e),z)),c=fbm3(vec3(p+vec2(e,0),z)),d=fbm3(vec3(p-vec2(e,0),z));return vec2(a-b,d-c)/(2.*e);}
vec3 worley(vec2 p){vec2 n=floor(p),f=fract(p);float a=9.,b=9.,id=0.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+h22(n+g)-f;float d=dot(r,r);if(d<a){b=a;a=d;id=h21(n+g+3.);}else if(d<b)b=d;}return vec3(sqrt(a),sqrt(b),id);}
mat2 rot2(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}      // counter-clockwise (y up)
float sdBox(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float sdRBox(vec2 p,vec2 b,float r){return sdBox(p,b-r)-r;}
float sdSeg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,r=b-a;return length(q-r*clamp(dot(q,r)/dot(r,r),0.,1.));}
float aa(float d){float w=max(fwidth(d),1e-6);return clamp(.5-d/w,0.,1.);}          // 1 inside an sdf (d<0), one pixel soft
float aaw(float d,float w){return clamp(.5-d/max(w,1e-6),0.,1.);}
vec3 ramp3(float l,vec3 a,vec3 b,vec3 c){return l<.5?mix(a,b,l*2.):mix(b,c,l*2.-1.);}
vec3 ramp4(float l,vec3 a,vec3 b,vec3 c,vec3 d){return l<.33?mix(a,b,l/.33):l<.72?mix(b,c,(l-.33)/.39):mix(c,d,(l-.72)/.28);}
float halftone(vec2 p,float cell,float ang,float v){p=rot2(ang)*p/cell;vec2 f=fract(p)-.5;float r=sqrt(clamp(v,0.,1.))*.72;float d=length(f)-r;return aaw(d*cell,1.2);}   // v = ink coverage 0..1, p in px
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;
/** the same without what only a fragment shader can do */
export const LIBV = LIB.replace(/float aa\(float d\)[^\n]*\n/, '');
/** full-screen pass: vUv 0..1 (y up), vPx = px from the centre of a 1920x1080 frame (y up) */
export const PASS_VS = /* glsl */`varying vec2 vUv; varying vec2 vPx; void main(){ vUv=position.xy*.5+.5; vPx=position.xy*vec2(960.,540.); gl_Position=vec4(position.xy,0.,1.); }`;

/* depth of field, half size: rgb + signed circle of confusion (px at full size, minus = in front of the focus) */
export const COC_FRAG = LIB + /* glsl */`
uniform sampler2D tC, tZ; uniform vec4 uLens; uniform vec2 uNF; uniform vec2 uTx; varying vec2 vUv;
float dist(float z){ float n=uNF.x,f=uNF.y; return 2.*n*f/(f+n-(z*2.-1.)*(f-n)); }
float coc(vec2 u){ float d=dist(texture2D(tZ,u).r); return clamp(uLens.y*(d-uLens.x)/max(d,1.),-uLens.z,uLens.z); }
void main(){ vec2 o=uTx*.5; vec3 s=vec3(0.); float w=0., c=0., near=0.; for(int i=0;i<4;i++){ vec2 u=vUv+vec2(i<2?-o.x:o.x,(i==0||i==2)?-o.y:o.y); vec3 k=texture2D(tC,u).rgb; float q=coc(u), g=1./(1.+max(k.r,max(k.g,k.b))*.15); s+=k*g; w+=g; c+=q*.25; near=min(near,q); } gl_FragColor=vec4(s/w,near<-1.?near:c); }`;
export const DOF_FRAG = LIB + /* glsl */`
uniform sampler2D tH; uniform vec2 uTx; uniform float uMax,uSeed; varying vec2 vUv; varying vec2 vPx;
void main(){ vec4 c0=texture2D(tH,vUv); float r0=abs(c0.a)*.5; vec3 acc=c0.rgb; float tot=1., cov=c0.a<-1.?1.:0., nw=1.; float a=ign(gl_FragCoord.xy+uSeed*7.31)*TAU, R=uMax*.5; 
  for(int i=1;i<64;i++){ float r=sqrt((float(i)-.5)/63.)*R; a+=2.39996323; vec4 s=texture2D(tH,vUv+vec2(cos(a),sin(a))*r*uTx); float q=abs(s.a)*.5; if(s.a>c0.a) q=min(q,r0*2.); float m=smoothstep(r-1.,r+1.,q); acc+=mix(acc/tot,s.rgb,m); tot+=1.; if(s.a<-1.){ cov+=smoothstep(r-1.,r+1.,abs(s.a)*.5); } nw+=1.; }
  gl_FragColor=vec4(acc/tot,clamp(cov/nw*2.4,0.,1.)); }`;

/* one picture of one set: defocus, blur of the moving camera, grade. Output stays HDR */
export const SHOT_FRAG = LIB + /* glsl */`
uniform sampler2D tC, tZ, tB, tH; uniform mat4 uRe; uniform float uMB, uDof, uSeed, uW, uHud; uniform vec4 uLens; uniform vec2 uNF;
uniform vec4 uGrade; uniform vec3 uLift, uGain; uniform vec4 uDuoA, uDuoB, uDuoC; uniform float uInv; uniform vec4 uZoomB; varying vec2 vUv; varying vec2 vPx;
float dist(float z){ float n=uNF.x,f=uNF.y; return 2.*n*f/(f+n-(z*2.-1.)*(f-n)); }
vec3 pic(vec2 u){ u=clamp(u,vec2(.0004),vec2(.9996)); vec3 c=texture2D(tC,u).rgb; if(uDof>0.){ float d=dist(texture2D(tZ,u).r), q=abs(uLens.y*(d-uLens.x)/max(d,1.)); vec4 b=texture2D(tB,u); c=mix(c,b.rgb,max(smoothstep(.6,2.2,q),b.a)); } return c; }
void main(){ vec2 v=vec2(0.); if(uMB>0.){ float z=texture2D(tZ,vUv).r; vec4 p=vec4(vUv*2.-1.,z*2.-1.,1.), q=uRe*p; v=(q.xy/q.w-p.xy)*.5*uMB; } if(uZoomB.x!=0.) v+=(vUv-uZoomB.yz)*uZoomB.x; 
  float L=length(v*vec2(1920.,1080.)); if(L>420.) v*=420./L; vec3 c; if(L>1.5){ int n=L>60.?20:L>20.?12:7; float j=ign(gl_FragCoord.xy+uSeed*5.17); c=vec3(0.); for(int i=0;i<n;i++) c+=pic(vUv-v*((float(i)+j)/float(n))); c/=float(n); } else c=pic(vUv);
  if(uHud>0.){ vec4 h=texture2D(tH,vUv); c=c*(1.-clamp(h.a,0.,1.))+h.rgb; }
  c*=uGrade.x; float l=luma(c); c=mix(vec3(l),c,uGrade.y); if(uGrade.z!=1.) c=max(c,0.)*pow(max(l,1e-4)/.18,uGrade.z-1.); c=c*uGain+uLift*(1.-sat1(l));
  if(uDuoA.a>0.){ float k=toSrgb(vec3(luma(c))).r; vec3 d=ramp3(sat1(k),uDuoA.rgb,uDuoB.rgb,uDuoC.rgb); d+=max(luma(c)-1.,0.)*uDuoC.rgb; c=mix(c,d,uDuoA.a); }
  if(uInv>0.){ vec3 s=toSrgb(sat3(c)); c=mix(c,toLin(1.-s),uInv); }
  gl_FragColor=vec4(min(max(c,0.),vec3(400.))*uW,uW); }`;

/* bloom chain */
export const BDOWN_FRAG = LIB + /* glsl */`
uniform sampler2D tP; uniform vec2 uTx; uniform vec2 uThr; varying vec2 vUv;
vec3 S(vec2 o){ return texture2D(tP,vUv+o*uTx).rgb; } float kw(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))*.25); }
void main(){ vec3 a=S(vec2(-2,2)),b=S(vec2(0,2)),c=S(vec2(2,2)),d=S(vec2(-2,0)),e=S(vec2(0)),f=S(vec2(2,0)),g=S(vec2(-2,-2)),h=S(vec2(0,-2)),i=S(vec2(2,-2)),j=S(vec2(-1,1)),k=S(vec2(1,1)),l=S(vec2(-1,-1)),m=S(vec2(1,-1)); vec3 r;
  if(uThr.x>=0.){ vec3 q0=(j+k+l+m)*.25,q1=(a+b+d+e)*.25,q2=(b+c+e+f)*.25,q3=(d+e+g+h)*.25,q4=(e+f+h+i)*.25; float w0=.5*kw(q0),w1=.125*kw(q1),w2=.125*kw(q2),w3=.125*kw(q3),w4=.125*kw(q4); r=(q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4); float x=max(r.r,max(r.g,r.b)), s=clamp(x-uThr.x+uThr.y,0.,2.*uThr.y); s=s*s/(4.*uThr.y+1e-4); r*=max(s,x-uThr.x)/max(x,1e-4); }
  else r=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125; gl_FragColor=vec4(max(r,0.),1.); }`;
export const BUP_FRAG = /* glsl */`
uniform sampler2D tP; uniform vec2 uTx; uniform float uW; varying vec2 vUv; vec3 S(float x,float y){ return texture2D(tP,vUv+vec2(x,y)*uTx).rgb; }
void main(){ vec3 r=S(0.,0.)*4.+(S(-1.,0.)+S(1.,0.)+S(0.,-1.)+S(0.,1.))*2.+S(-1.,-1.)+S(1.,-1.)+S(-1.,1.)+S(1.,1.); gl_FragColor=vec4(r/16.*uW,1.); }`;
export const STREAK_FRAG = /* glsl */`
uniform sampler2D tP; uniform vec2 uD; uniform float uThr; varying vec2 vUv; void main(){ vec3 s=vec3(0.); float w=0.; for(int i=-7;i<=7;i++){ float k=exp(-abs(float(i))*.32); vec3 c=texture2D(tP,vUv+uD*float(i)).rgb; if(uThr>0.) c*=smoothstep(uThr,uThr*2.5,max(c.r,max(c.g,c.b))); s+=c*k; w+=k; } gl_FragColor=vec4(s/w,1.); }`;

/* last pass: light bleed, lens, film, print. HDR in, sRGB out */
export const FINAL_FRAG = LIB + /* glsl */`
uniform sampler2D tA, tBl, tSt, tHa; uniform vec4 uBloom; uniform vec3 uBloomTint, uStreakTint; uniform float uChroma, uDist, uVig, uGrain, uFrame, uDither, uPrint; uniform vec3 uVigCol; uniform vec4 uFade, uBars, uMis; uniform vec3 uBarCol; varying vec2 vUv; varying vec2 vPx;
vec3 shoulder(vec3 c){ float a=.86, m=max(c.r,max(c.g,c.b)); if(m<=a) return c; float n=a+(1.-a)*(1.-exp(-(m-a)/(1.-a))); c*=n/m; float k=1.-1./(1.+.16*(m-n)); return mix(c,vec3(n),k); }
vec2 lens(vec2 u,float k){ vec2 p=(u-.5)*vec2(1.7778,1.); float r=dot(p,p); p*=1.+k*r; p/=1.+k*.25; return p/vec2(1.7778,1.)+.5; }
vec3 A(vec2 u){ return texture2D(tA,clamp(u,vec2(.0004),vec2(.9996))).rgb; }
void main(){ vec2 u=vUv; if(uDist!=0.) u=lens(u,uDist); vec3 c;
  if(uChroma>0.||uMis.z>0.){ vec2 q=(vUv-.5)*2., d=q*dot(q,q)*uChroma/vec2(1920.,1080.)+uMis.xy*uMis.z/vec2(1920.,1080.); c=vec3(A(u+d).r,A(u).g,A(u-d).b); } else c=A(u);
  if(uBloom.x>0.) c+=texture2D(tBl,u).rgb*uBloom.x*uBloomTint; if(uBloom.y>0.) c+=texture2D(tSt,u).rgb*uBloom.y*uStreakTint; if(uBloom.z>0.) c+=max(texture2D(tHa,u).rgb-A(u)*.5,0.)*vec3(1.,.22,.07)*uBloom.z;
  if(uVig>0.){ vec2 q=(vUv-.5)*vec2(1.,.92); float v=smoothstep(.30,.80,length(q)); c=mix(c,c*uVigCol,v*uVig); }
  c=shoulder(c); c=mix(c,uFade.rgb,uFade.a); vec3 s=toSrgb(sat3(c));
  if(uGrain>0.){ vec2 g=floor(gl_FragCoord.xy/1.5); float n=h31(vec3(g,uFrame))+h31(vec3(g+.5,uFrame+3.))-1.; float l=dot(s,vec3(.3,.59,.11)); s+=n*uGrain*(.30+.70*(1.-abs(l*2.-1.))); }
  vec2 e=vec2(gl_FragCoord.x-.5,1079.5-gl_FragCoord.y+.0); float b=min(min(e.y+.5-uBars.x,1079.5-uBars.y-e.y+.0),min(e.x+.5-uBars.z,1919.5-uBars.w-e.x)); if(uBars.x+uBars.y+uBars.z+uBars.w>0.) s=mix(uBarCol,s,clamp(b+.5,0.,1.));
  if(uDither>0.) s+=(h21(gl_FragCoord.xy+.5)+h21(gl_FragCoord.xy+91.7)-1.)/255.; gl_FragColor=vec4(sat3(s),1.); }`;
