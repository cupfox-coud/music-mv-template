// 演示片《夜行》的六个场景，每个只讲一件事，照着学、照着改。换自己的歌时：另建一个文件写自己的场景，把名字填进 src/timeline.js，这个文件就可以删。
//   N1 字做布景：人站在巨大的字的笔画之间     N2 挖字透光：墙上挖出字形，光从字里照进来     N3 真 3D 厚字：砸下来，有厚度、有影子
//   N4 安静的一场：字从雪地里浮起，只有光在动   N5 跟着人走：字像一道道门从身边立起来           N6 逐字点亮，收尾
// 每个场景 = 一个 build(S)：搭好东西，返回 update(lt, t, p)。lt = 场景内秒数，t = 歌曲秒数，p = 0..1。
// update 只能由这三个数算出画面，不能累加、不能用随机数：导出和拖进度条时会乱序调用它。
import * as THREE from 'three';
import { A } from '../cine/anim.js';
import { PAL } from '../song.config.js';
import { LINES } from '../data/lyrics.js';
import { drawText, layout } from '../kit/type.js';
import { clamp, lerp, ease, seg, smooth, kf, hash, TAU } from '../kit/util.js';

const at = id => LINES[id].t;                                                  // 这句歌词每个字的时间
const color = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);          // 给真实材质用的颜色

/** 天空：很远的一块大板子，不受雾影响。frag 里的 y = 屏幕上大约的像素高度（0 = 平视时的地平线） */
const sky = (S, frag, uniforms) => { const q = S.plane({ w: 60000, h: 30000, z: -9000, order: -900, depthWrite: false, uniforms, frag: `float x=px.x/7.07, y=px.y/7.07; ${frag}` }); q.u.uFog = { value: new THREE.Vector4(0, 0, 1, 0) }; return q; };
/** 雨 */
const rain = (S, o) => S.points({ n: 1500, box: [4200, 2000, 3200], size: 1.3, shape: 'spark', blend: 'add', move: 'p.y=mod(p.y-uL*(2100.+900.*r.x),2000.)-700.; p.x+=p.y*.05; st=vec2(34.,1.); rot=1.52; al=.25+.75*r.w;', ...o });

export default {
  // ------------------------------------------------------------------ N1 字做布景 ------------------------------------------------------------------
  N1: { art: ['F2'], build(S) {
    const [t1, t2, t3] = at('L1'); S.cuts = [t2, t3];                          // 场景里的硬切要先报出来：动态模糊不会跨过切点
    S.env('void', .55);
    const back = sky(S, 'float d=length(vec2(x-60.,y-150.)); c=mix(DUSK*.10,INK*.6,smoothstep(-100.,700.,y)); c+=LAMP*uOn*(2.6*smoothstep(424.,418.,d)+.42*exp(-max(d-420.,0.)/170.)+.05*exp(-max(d-420.,0.)/900.));', { uOn: 0 });
    S.mirror({ y: -500, color: '#04060b', power: .5, blur: 1.4, wet: 1 }); rain(S, { color: PAL.LAMP, color2: '#8fb0e0', gain: .8 });
    const lamp = S.sun({ dir: [.25, .35, -.9], color: PAL.LAMP, power: 0, shadow: false }), key = S.sun({ dir: [-.7, .6, .6], color: '#7f9fd6', power: 1.1, shadow: false });
    // 机位一：一个字就是一座楼。1150 像素高、260 像素厚的黑漆字，立在积水上
    const wide = S.add(new THREE.Group()), lacquer = S.phys({ color: color('#0a0d15'), roughness: .42 });
    const ye = S.type3('夜', { size: 1180, depth: 260, bevel: 9, seg: 30, mat: lacquer, y: 40, parent: wide });
    const man = S.actor('F2', { h: 400, x: -70, y: -500, z: 60, parent: wide, lit: .85, amb: ['#26324a', '#1a1d2a'], rim: [{ color: PAL.LAMP, power: 2.2, dir: 1.2, w: 9 }] });
    const rest = S.lyric('L1', { part: '深了', font: 'mincho', dir: 'v', size: 300, track: .04, x: 700, y: 190, z: -260, color: PAL.INK, parent: wide });
    // 机位二：同一个字一层套一层，往深处走
    const well = S.add(new THREE.Group()), n = 9, geo = S.extrude(S.glyph('mincho', '深', 24), 1050, { depth: 150, bevel: 7 }), many = S.instances(geo, lacquer, n, { parent: well }); many.userData = { ch: '深', w: 1000, h: 1000 };
    for (let i = 0; i < n; i++) many.put(i, i * 90, 10 + i * 12, -i * 900); many.done();
    const small = S.actor('F2', { h: 400, x: 40, y: -500, z: 120, parent: well, lit: .85, amb: ['#26324a', '#1a1d2a'], rim: [{ color: PAL.LAMP, power: 1.6, dir: 1.3, w: 8 }] });
    return { update(lt, t) {
      const on = smooth(seg(t, t1 - .06, t1 + .22)) * (1 - .25 * Math.exp(-(t - t1) * 9) * (t > t1 + .22)), deep = t >= t2 && t < t3; wide.visible = !deep; well.visible = deep;      // 唱到“夜”，字后面的灯亮起，字才现形
      back.uni({ uOn: on }); lamp.intensity = on * 5; key.intensity = lerp(.5, 1.1, on); rest.visible = t >= t3;
      deep ? S.haze('#7d3d14', 1500, 6200) : S.haze('#120c0c', 2600, 9000);      // 往深处走的那一段雾更浓更亮，一层层才分得开
      if (deep) { const k = seg(t, t2, t3); S.cam.id = 2; S.cam.set({ x: lerp(-620, -420, k), y: -60, z: lerp(1900, 1500, ease.outQuad(k)), tx: 120, ty: 20, tz: -900 }); }
      else if (t < t3) { S.cam.id = 1; S.cam.orbit(0, 20, 0, lerp(-.34, -.16, lt / 2), -.06, lerp(1820, 1640, lt / 2)); }
      else { const k = lt - t3; S.cam.id = 3; S.cam.orbit(230, 30, 0, .13 - k * .05, -.055, 1790 - k * 50); rest.g[1].s = 1 + .35 * Math.exp(-k * 14); }
      Object.assign(S.post, { bloom: .7, vignette: .5, exposure: 1.05 }); S.cam.hand = 3;
    } };
  } },

  // ------------------------------------------------------------------ N2 挖字透光 ------------------------------------------------------------------
  N2: { art: ['F1'], build(S) {
    const T = at('L2'), size = 640, X = [-690, 0, 690], Y = 150; S.env('night', .10);
    // 墙 = 一个大方块挖掉三个字。字的外圈和方块的外圈方向相反，就会被当成洞；字里面的小块自动留下来
    const holes = [...LINES.L2.s].flatMap((ch, i) => { const g = S.glyph('sans', ch), f = g.sg > 0 ? 1 : -1; return g.loops.map(l => (f > 0 ? l : [...l].reverse()).map(p => [p[0] * size + X[i], p[1] * size + Y])); });
    const wall = S.shape('loops', [[[-3200, -640], [-3200, 2200], [3200, 2200], [3200, -640]], ...holes]), stone = S.std({ color: color('#23262e'), roughness: .85, shadowSide: THREE.FrontSide });
    S.mesh(S.extrude(wall, 1, { depth: 90, bevel: 4 }), stone, { cast: true, receive: true });
    S.mesh(new THREE.PlaneGeometry(9000, 9000), S.std({ color: color('#5b5a5c'), roughness: .62 }), { y: -520, rot: [-Math.PI / 2, 0, 0], receive: true });
    // 每个字里有一扇推拉门，和墙一样平；唱到哪个字，哪扇门就滑进墙里，光才进来。真的灯、真的影子，所以地上的光斑就是字的形状
    const doors = X.map(x => S.mesh(new THREE.BoxGeometry(690, 760, 90), stone, { x, z: -2, cast: true }));
    // userData.ch：告诉 tools/lyrics.mjs 这块东西代表哪个字
    const panes = X.map((x, i) => { const q = S.mesh(new THREE.PlaneGeometry(i === 1 ? 1000 : 3000, 1600), new THREE.MeshBasicMaterial({ color: color('#ffc27a', 3.2) }), { x: (i - 1) * 1000, y: Y, z: -900 }); q.geometry.translate((i - 1) * 1000, 0, 0); q.userData = { ch: LINES.L2.s[i], w: 360, h: 360 }; return q; });
    S.spot({ pos: [0, 3600, -2700], at: [0, -420, 400], color: '#ffb163', power: 24, angle: .8, edge: .3, map: 4096, far: 8000, blur: 3 });
    const man = S.actor('F1', { h: 330, x: 170, y: -520, z: 420, cast: true, lit: .9, amb: ['#2a2422', '#3a2a1c'], rim: [{ color: PAL.LAMP, power: 2.4, dir: 1.6, w: 9 }] });
    // 空气里的光：从画面上每一点往光源方向走，看一路上经过多少字形
    const mask = S.canvas(1600, 800, (c, w, h) => { c.fillStyle = '#fff'; [...'一道光'].forEach((ch, i) => { c.save(); c.translate(w / 2 + [-690, 0, 690][i] / 2, h / 2); drawText(c, layout(ch, { font: 'sans', size: 320 }), { x: 0, y: 0, ax: .5, ay: .5, fill: '#fff' }); c.restore(); }); });
    const rays = S.plane({ w: 3200, h: 1600, y: Y, z: 70, blend: 'add', depthWrite: false, order: 5, uniforms: { tM: mask, uOpen: [0, 0, 0] }, frag: 'float s=0., j=ign(gl_FragCoord.xy); for(int i=0;i<40;i++){ float k=(float(i)+j)/40.; vec2 q=mix(uv,vec2(.5,1.9),k*.42); float o=q.x<.39?uOpen.x:q.x<.61?uOpen.y:uOpen.z; s+=texture2D(tM,q).a*o*(1.-k); } c=LAMP*1.5; a=s/40.*smoothstep(0.,.25,uv.y);' });
    S.points({ n: 260, box: [2600, 1100, 1500], size: 3, shape: 'soft', color: PAL.LAMP, gain: 2, blend: 'add', move: 'p+=vec3(sin(uL*.5+r.x*9.),cos(uL*.4+r.y*9.),0.)*30.; p.z+=700.;' });
    return { update(lt, t) {
      const open = T.map(x => ease.outQuart(seg(t, x - .03, x + .22))); doors.forEach((d, i) => { d.position.y = Y + open[i] * 860; panes[i].visible = open[i] > 0; });
      rays.uni({ uOpen: open.map((v, i) => v * (1 + 1.2 * M(t, T[i]))) }); S.cam.set({ x: lerp(-330, 120, ease.inOutSine(lt / S.dur)), y: 250, z: lerp(2250, 2060, lt / S.dur), tx: lerp(-60, 30, lt / S.dur), ty: -150, tz: 0 });
      const s = A.shake(t, T.map(x => [x, 1]), 7); S.cam.x += s[0]; S.cam.y += s[1]; S.cam.hand = 3; Object.assign(S.post, { bloom: .8, vignette: .6, streak: .12 });
    } };
  } },

  // ------------------------------------------------------------------ N3 真 3D 厚字 ------------------------------------------------------------------
  N3: { art: ['F1'], build(S) {
    const [t1, t2, t3, t4] = at('L3'); S.cuts = [t3]; S.env('soft', .42); S.bgColor = PAL.ACCENT;
    S.sun({ dir: [-.62, .78, .55], power: 3, color: '#fff3e6', size: 2000, wide: 50, map: 4096 });
    const red = S.std({ color: color(PAL.ACCENT), roughness: .75 }), paper = S.std({ color: color(PAL.PAPER), roughness: .42 }), ink = S.std({ color: color(PAL.INK), roughness: .35 });
    // 机位一：两个字从上面砸下来。人站在“回”字中间的框里
    const room = S.add(new THREE.Group()); S.mesh(new THREE.PlaneGeometry(12000, 9000), red, { y: -500, rot: [-Math.PI / 2, 0, 0], receive: true, parent: room }); S.mesh(new THREE.PlaneGeometry(12000, 6000), red, { z: -900, receive: true, parent: room });
    const word = S.type3('回声', { font: 'sans', size: 960, depth: 300, bevel: 12, track: .02, mat: paper, parent: room }), home = word.g.map(m => -500 + m.userData.h / 2);
    const g = S.glyph('sans', '回'), box = l => [Math.min(...l.map(p => p[0])), Math.min(...l.map(p => p[1])), Math.max(...l.map(p => p[0])), Math.max(...l.map(p => p[1]))].map(v => v * 960), inner = g.loops.map(box).sort((a, b) => (a[2] - a[0]) - (b[2] - b[0]))[0];      // 最里面那个洞的框
    const man = S.actor('F1', { h: (inner[3] - inner[1]) * .9, z: 40, cast: true, parent: room, lit: .8, amb: ['#ffd9cc', '#c9573f'], lights: [{ dir: [-.6, .7, .5], color: '#fff3e6', power: .9 }] });
    // 机位二：同一个“回”排成隧道，一层层迎面冲来，尽头是“声”
    const tube = S.add(new THREE.Group()), n = 16, hoop = S.extrude(g, 3400, { depth: 220, bevel: 14 }); hoop.translate(-(inner[0] + inner[2]) / 2 * 3400 / 960, -(inner[1] + inner[3]) / 2 * 3400 / 960, 0);      // 以洞的中心为原点，镜头才穿得过去
    const ring = S.instances(hoop, S.std({ color: '#ffffff', roughness: .5 }), n, { tint: true, parent: tube }); for (let i = 0; i < n; i++) ring.tint(i, i ? [PAL.INK, PAL.ACCENT][i % 2] : PAL.PAPER);      // 后面只用黑和红，白色的“声”压上去才清楚
    ring.userData = { ch: '回', w: 3000, h: 3000 };
    const end = S.type3('声', { font: 'sans', size: 470, depth: 130, bevel: 7, mat: S.std({ color: color(PAL.PAPER), roughness: .5, emissive: color(PAL.PAPER, .4) }), parent: tube });
    return { update(lt, t) {
      const a = t < t3; room.visible = a; tube.visible = !a; S.cam.id = a ? 1 : 2;
      if (a) {
        word.g.forEach((m, i) => { const t0 = [t1, t2][i], k = clamp((t - t0 + .10) / .10); m.position.y = home[i] + 1500 * (1 - k ** 2); m.position.z = 0; m.rotation.z = (i ? -.10 : .08) * (1 - k); m.scale.set(1, 1 - .05 * A.spring(t, t0, 5, 12), 1); m.visible = k > 0; });      // 加速落下，落地一颤
        const w = word.g[0]; man.position.set(w.position.x + (inner[0] + inner[2]) / 2, w.position.y + inner[1], 40); man.p.a = t > t1 - .02 ? 1 : 0;
        const s = A.shake(t, [[t1, 1], [t2, .8]], 34); const far = ease.outExpo(seg(t, t2 - .10, t2 + .30));      // 先看清框里的人，第二个字落下时一下子拉远
        S.cam.orbit(lerp(man.position.x, 40, far) + s[0], lerp(man.position.y + 90, -20, far) + s[1], 0, lerp(-.42, -.28, lt / 1.5), .06, lerp(860 - lt * 90, 2050 - lt * 60, far)); S.cam.roll = s[2];
      } else {
        const q = t - t3, z = kf(t, [[t3, 6200], [t4 - .02, 900, ease.inOutCubic], [S.end + .6, -3600, ease.linear]]), turn = Math.floor(q / .25 + 1e-4), k = ease.outCubic(clamp((q - turn * .25) / .12)); tube.rotation.z = (turn + k - 1) * .10 - .15;
        for (let i = 0; i < n; i++) ring.put(i, 0, 0, -i * 1100, 0, 0, i * .05); ring.done(); S.cam.set({ x: 0, y: 0, z, tx: 0, ty: 0, tz: -30000 });
        const e = ease.outCubic(clamp((t - t4 + .02) / .12)); end.visible = t >= t4 - .02; end.position.set(0, 0, z - lerp(500, 1500, e)); end.rotation.z = -tube.rotation.z + .06 * (1 - e); S.post.samples = 24;
      }
      Object.assign(S.post, { bloom: .35, vignette: .25 });
    } };
  } },

  // ------------------------------------------------------------------ N4 安静的一场 ------------------------------------------------------------------
  N4: { art: ['F1'], build(S) {
    const T = at('L4'); S.env('soft', .10); S.bgColor = '#d9d6d2'; S.add(new THREE.HemisphereLight('#8fa9dc', '#b9a99a', 1.1));
    // 只有一种白：雪地和字是同一种材料，全靠一盏很低的斜光和影子把字读出来
    const snow = S.soft({ color: '#ece8e1', grain: .02, powder: .5, sss: '#ffb090' }); S.sun({ dir: [-.80, .40, -.50], power: 4.2, color: '#ffe6c8', size: 1500, wide: 90, map: 4096, blur: 6 });
    S.mesh(new THREE.PlaneGeometry(9000, 9000), snow, { rot: [-Math.PI / 2, 0, 0], receive: true });
    const lying = S.type3('安静', { font: 'mincho', size: 760, depth: 240, bevel: 16, track: .05, mat: snow, x: -40, z: -60 }); lying.rotation.x = -Math.PI / 2;
    const man = S.actor('F1', { h: 200, x: -60, y: 0, z: 470, cast: true, lit: .75, amb: ['#d6dcea', '#c9bdb0'], lights: [{ dir: [-.9, .4, .1], color: '#ffe2bd', power: .8 }] }); man.rotation.x = -.6;      // 俯拍时把立牌向后仰一点，人就不会被压扁
    S.points({ n: 420, box: [2600, 1500, 2200], size: 5, shape: 'soft', color: '#ffffff', gain: 1.25, move: 'p.y=mod(p.y-uL*(46.+30.*r.x),1500.); p.x+=sin(uL*.6+r.y*6.3)*40.;' });
    return { update(lt, t) {
      lying.g.forEach((m, i) => { const k = ease.inOutSine(seg(t, T[i] - .30, T[i] + .55)); m.position.z = lerp(-126, 42, k); });      // 字从雪里慢慢浮上来，影子跟着变长
      S.cam.orbit(10, 0, lerp(70, 40, lt / S.dur), lerp(.10, .20, smooth(lt / S.dur)), lerp(.98, .86, smooth(lt / S.dur)), lerp(1640, 1740, lt / S.dur)); Object.assign(S.post, { bloom: .3, vignette: .35, vigColor: [.10, .10, .16], contrast: 1.04 });
    } };
  } },

  // ------------------------------------------------------------------ N5 跟着人走 ------------------------------------------------------------------
  N5: { build(S) {
    const T = at('L5'), speed = 352, floor = -430; S.env('furnace', .5);      // 走路的人：身高 430，每拍迈一步，正好每秒 352 像素，脚不打滑
    sky(S, 'c=mix(vec3(1.25,.62,.13),vec3(1.0,.30,.05),smoothstep(100.,1000.,length(vec2(x*.7,y)))); c=mix(c,PAPER*1.9,smoothstep(332.,326.,length(vec2(x,y-60.)))); c*=1.-.35*smoothstep(-60.,-700.,y);', {});
    S.mirror({ y: floor, color: '#8a3208', power: .55, blur: 2.2, wet: .5 }); S.haze('#ff8a30', 1700, 9000, .8);
    // 三个字是三道门，前后错开；唱到哪个，哪个就从地上立起来。S.lyric 的每个字自带 .t = 它开始唱的时间
    const gates = [['向', -860, -160], ['前', 60, -420], ['走', 900, -160]].map(([part, x, z]) => S.lyric('L5', { part, font: 'mincho', size: 900, depth: 170, color: PAL.ACCENT, lit: { dir: [-.7, .5, .35], color: [.75, .7, .7], amb: [.42, .34, .34] }, x, y: floor, z, ay: 1 }));
    const man = walker(S, 430, { x: 0, y: floor, z: 260 });
    return { update(lt, t) {
      const x = -560 + lt * speed; man.walk(lt * TAU / 1); man.position.x = x;
      gates.forEach(q => q.g.forEach(c => { const k = ease.outBack(seg(t, c.t - .12, c.t + .20), 1.1), a = -1.5 * (1 - k); c.a = t > c.t - .12 ? 1 : 0; c.rx = a; c.y = -c.h / 2 * (1 - Math.cos(a)); c.z = c.h / 2 * Math.sin(a); }));      // 以下边为轴立起来
      S.cam.set({ x: x + 210, y: -250, z: lerp(1650, 1900, smooth(lt / S.dur)), tx: x + 230, ty: -30, tz: 0 }); const s = A.shake(t, T.map(v => [v + .1, 1]), 12); S.cam.y += s[1]; Object.assign(S.post, { bloom: .5, vignette: .3 });
    } };
  } },

  // ------------------------------------------------------------------ N6 逐字点亮，收尾 ------------------------------------------------------------------
  N6: { art: ['F1'], build(S) {
    const [t1, t2] = at('L6'), sea = -300; S.env('soft', .3); S.haze('#e8a184', 3500, 14000, .5);
    const back = sky(S, 'float h=(y-20.)/560.; vec3 n=mix(DUSK*.55,INK,smoothstep(.0,1.1,h)), d=mix(vec3(1.0,.34,.12),mix(vec3(.52,.20,.24),vec3(.07,.13,.30),smoothstep(.25,1.05,h)),smoothstep(-.05,.45,h)); c=mix(n,d,uDay); float r=length(vec2(x-uSun.x,y-uSun.y)); c+=(vec3(2.6,1.7,.9)*smoothstep(232.,226.,r)+vec3(1.1,.42,.12)*exp(-r/260.))*uDay; c+=vec3(1.,.4,.15)*.5*exp(-abs(y-20.)/60.)*(1.-uDay);', { uDay: 0, uSun: [0, 0] });
    S.mirror({ y: sea, color: '#0b1524', power: .5, blur: 2.6, wet: .4 });
    // 每个字的 e[0] 送进着色器（vX.x）：0 = 夜里的剪影，1 = 从下往上被点亮
    const word = S.lyric('L6', { font: 'mincho', size: 540, depth: 110, track: .04, x: 390, y: sea + 6, z: -380, ay: 1, color: '#0a1020', lit: { dir: [0, .3, 1], color: [.5, .5, .5], amb: [.7, .7, .7] }, frag: 'float k=smoothstep(0.,.25,vX.x*1.4-(vP.y/560.+.5)); c=mix(c,mix(vec3(2.8,1.5,.6),vec3(1.9,1.7,1.5),clamp(vP.y/560.+.5,0.,1.)),k*(vF>.5?1.:.35));' });
    const man = S.actor('F1', { h: 460, x: -520, y: sea, z: 300, sil: ['#0a0e18', .85], rim: [{ color: '#ffb070', power: 1.8, dir: 1.5, w: 8 }] });
    S.points({ n: 260, box: [3000, 900, 1800], size: 3.2, shape: 'soft', color: '#ffd9a0', gain: 3, blend: 'add', move: 'p.y+=uL*40.*r.x; p.x+=sin(uL*.7+r.y*6.3)*50.;' }).position.y = 150;
    return { update(lt, t) {
      const day = ease.outCubic(seg(t, t2 - .04, t2 + 1.1)), low = ease.outCubic(seg(t, t1, t2)); back.uni({ uDay: day, uSun: [-560, lerp(-250, 60, ease.outCubic(seg(t, t2 - .2, S.end)))] }); man.p.rim[0].power = .8 + 1.6 * day;
      word.g.forEach((c, i) => { const k = ease.outExpo(seg(t, c.t - .05, c.t + .5)); c.a = t > c.t - .05 ? 1 : 0; c.y = -(1 - k) * 700; c.e = [i ? smooth(seg(t, c.t, c.t + .45)) : smooth(seg(t, t2, t2 + .5)), 0, 0, 0]; });      // 从海里升起来；“亮”响起时一起亮
      S.cam.set({ x: lerp(-160, 0, smooth(p01(lt, S.dur))), y: lerp(-190, 40, ease.inOutSine(p01(lt, S.dur))), z: lerp(1500, 1720, p01(lt, S.dur)), tx: 0, ty: lerp(-60, 10, low), tz: -300 });
      Object.assign(S.post, { bloom: lerp(.4, .55, day), vignette: .3 }); const out = seg(t, S.end - .55, S.end - .05); if (out) S.post.fade = [PAL.PAPER, smooth(out)];
    } };
  } },
};

const p01 = (x, d) => clamp(x / d), M = (t, t0) => t < t0 ? 0 : Math.exp(-(t - t0) * 7);      // 响一下再落下

/** 走路的小人：十来块形状拼成，关节角度由相位算出（一圈 2π = 两步）。返回一个组，原点在脚下。walk(相位) 摆好姿势 */
function walker(S, h, o = {}) {
  const bone = (L, a, b) => { const l = []; for (let i = 0; i <= 10; i++) { const q = Math.PI * i / 10; l.push([Math.cos(q) * a, Math.sin(q) * a]); } for (let i = 0; i <= 10; i++) { const q = Math.PI + Math.PI * i / 10; l.push([Math.cos(q) * b, -L + Math.sin(q) * b]); } return S.shape('loops', [l]); };      // 一头粗一头细的圆棒，原点在上端
  const poly = d => S.shape('loops', [d.map(p => [p[0] * h, p[1] * h])]), leg = h * .235, g = S.add(new THREE.Group()), red = PAL.ACCENT;
  const parts = { armB: bone(h * .30, h * .032, h * .022), thighB: bone(leg, h * .045, h * .034), shinB: bone(leg, h * .034, h * .022), shoeB: poly([[-.03, .012], [.028, .02], [.085, -.012], [.088, -.028], [-.036, -.028]]), tail: poly([[0, .02], [-.10, .045], [-.20, .02], [-.30, .05], [-.31, .005], [-.20, -.03], [-.10, -.005], [0, -.03]]),
    thighF: bone(leg, h * .048, h * .036), shinF: bone(leg, h * .036, h * .024), shoeF: poly([[-.03, .012], [.028, .02], [.085, -.012], [.088, -.028], [-.036, -.028]]), coat: poly([[-.055, .355], [.03, .365], [.07, .30], [.062, .16], [.075, 0], [.115, -.17], [.02, -.185], [-.10, -.19], [-.155, -.165], [-.085, 0], [-.075, .16], [-.085, .28]]), head: poly([[-.055, .385], [-.02, .372], [.022, .375], [.05, .39], [.064, .42], [.058, .47], [.03, .505], [-.02, .512], [-.062, .49], [-.082, .44], [-.09, .395]]), scarf: poly([[-.068, .34], [.05, .345], [.062, .372], [.04, .39], [-.06, .385], [-.075, .365]]), armF: bone(h * .30, h * .036, h * .024) };
  const key = Object.keys(parts), body = S.shapes(key.map((k, i) => ({ g: parts[k], z: (i - 6) * .6 })), { color: PAL.INK, parent: g, order: 2 }), q = Object.fromEntries(key.map((k, i) => [k, body.items[i]])); q.scarf.col = q.tail.col = red; body.rest(); S._place(g, o);
  const limb = (a, b, c, hip, ph) => { const th = .40 * Math.cos(ph), kn = .08 + 1.0 * Math.max(0, -Math.sin(ph)) ** 1.4, kx = Math.sin(th) * leg, ky = hip - Math.cos(th) * leg, s = th - kn, fx = kx + Math.sin(s) * leg, fy = ky - Math.cos(s) * leg; Object.assign(a, { x: 0, y: hip, rz: th }); Object.assign(b, { x: kx, y: ky, rz: s }); Object.assign(c, { x: fx, y: fy, rz: Math.max(-.7, s * .8 + .1) }); return fy; };
  g.walk = ph => { const low = Math.min(limb(q.thighF, q.shinF, q.shoeF, 0, ph), limb(q.thighB, q.shinB, q.shoeB, 0, ph + Math.PI)), hip = -low + h * .028; limb(q.thighF, q.shinF, q.shoeF, hip, ph); limb(q.thighB, q.shinB, q.shoeB, hip, ph + Math.PI);
    for (const k of ['coat', 'head', 'scarf']) Object.assign(q[k], { x: 0, y: hip, rz: -.04 }); q.coat.skew = .05 * Math.cos(ph * 2); Object.assign(q.armF, { x: 0, y: hip + h * .325, rz: -.38 * Math.cos(ph) }); Object.assign(q.armB, { x: 0, y: hip + h * .325, rz: .38 * Math.cos(ph) }); Object.assign(q.tail, { x: -h * .05, y: hip + h * .36, rz: .10 * Math.sin(ph * 2 + .6), sx: 1 + .08 * Math.sin(ph) }); };      // 站着的那只脚永远贴地，身体因此自然起伏
  return g;
}
