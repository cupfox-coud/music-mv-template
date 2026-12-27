# 怎么写场景

先读 [src/scenes/demo.js](src/scenes/demo.js)：六个场景，每个只讲一件事。再把这份当字典查。每个工具的选项写在它自己的第一行。

## 1. 场景文件

```js
import { A } from '../cine/anim.js';
import { clamp, lerp, ease, seg, kf, hash, smooth } from '../kit/util.js';
export default {
  N1: { art: ['F1'], pics: [], feeds: [], async build(S) {
    // 搭一次：字、人、灯、地面
    return { update(lt, t, p) { /* 摆好这一刻：lt 场景内秒数，t 歌曲秒数，p 0..1 */ } };
  } },
};
```

- `art`：用到的人物，自动加载 `ID.png` 和 `ID_n.png`；场景里写 `masks: true` 就连 `ID_m.png` `ID_s.png` 一起。`pics`：`assets/art` 里的其他图片。`feeds`：要在这个场景里实时播放的别的场景。
- 新文件的名字写进 `src/timeline.js` 的 `SCENES`，不用改 `index.js`。

**最重要的一条：`update` 只能由它的三个参数算出画面。** 不能累加、不能用 `Math.random`、不能用当前时间。同一时刻会被画很多遍（动态模糊），顺序也是乱的（拖动、导出）。随机用 `hash(i, 种子)`，或在搭建时用 `rng(种子)`。

- **每帧自动复原**：镜头、`S.post`、人物的 `.p`、文字和形状的每个字（`T.g[i]`）。所以在 `update` 里写 `g.y += 10` 是安全的。
- **不会复原**：普通 three.js 物体（位置、材质的数值、`visible`）和 `uni()` 设的数。每次都要设成绝对值，而且每个分支都要设。
- 转场时会问到开始之前、结束之后一点点的时间，用 `clamp` / `seg` 夹住。
- 场景里有硬切：`S.cuts = [歌曲秒数, …]`，并给每个机位不同的 `S.cam.id`，动态模糊就不会跨过切点。

**坐标**：默认镜头下，z = 0 的平面上 1 单位 = 1 像素；x −960..960，y −540..540，**y 向上**，z 朝向观众。
**颜色**：`'#hex'` 或线性 `[r,g,b]`。1.0 是纸白，大于 1 会发光。`song.config.js` 的 `palette` 在 JS 里是 `PAL.INK`，在着色器里直接写 `INK`。

## 2. 镜头 `S.cam` 和后期 `S.post`

- `S.cam.at(x, y, s, roll)` 平移和放大；`S.cam.orbit(tx, ty, tz, yaw, pitch, r)` 绕着一点转（r = 1483 时为原大）；`S.cam.set({x, y, z, tx, ty, tz, fov, roll})` 自由摆放。`S.cam.lens(fov)` 换焦距而主体大小不变，摆好之后再调用。
- `S.cam.hand = 4` 手持的呼吸感。震动：`const s = A.shake(t, [[时刻, 强度], …], 幅度)`，把 `s[0]` `s[1]` 加到 x、y，`s[2]` 加到 roll。
- 景深：`S.cam.ap`（0 关，4 轻，10 强），对焦 `S.cam.focus = z` 或 `S.cam.focusAt = [x, y, z]`，上限 `S.cam.apMax`。
- `S.post`：`exposure sat contrast`，`lift gain`（三个数），`duo: [暗, 中, 亮, 量]`，`invert`，`bloom`（默认 .55）`thr streak halation`，`chroma distort mis vignette vigColor grain`，`zoomBlur: [量, u, v]`，`fade: ['#hex', 0..1]`，`bars: [上, 下, 左, 右]` `barColor`，`shutter`（.9），`samples`（动得特别快时设 24..40，否则会看到一格格的重影）。
- `S.bgColor` 背景色。

## 3. 字

| 写法 | 得到什么 |
|---|---|
| `S.type(str, o)` | 平面字，或带 `depth` 的厚字；每个字一个手柄 |
| `S.lyric('L1', {part: '夜', …})` | 同上，但每个手柄多一个 `.t` = 这个字开始唱的时间。**唱的词都用它**，自然就卡准了 |
| `S.type3(str, o)` | 真 3D 倒角字，每个字一个网格（`.g`，原位在 `userData.hx/hy`，大小在 `userData.w/h`），受光、投影、可反射 |
| `S.puff(str, o)` | 吹胀的气球字。慢，先 `await S.prepuff(str, o)` |
| `S.glyph(字体, 字)` | 字的轮廓 `{loops, w, h}`，单位是字号。拿来 `S.extrude` 成实体、挖洞、量尺寸 |

- **`S.type` 的选项**：`font size dir:'h'|'v' x y z ax ay`（锚点 0..1，默认居中；ay 从上往下）`color gain alpha track lead align lw stroke`（描边）`fill:false depth lit:{dir,color,amb} chips cells dash order hud parent frag vert uniforms`。`{漢|かん}` = 注音。
- **手柄** `T.g[i]`：`x y z`（离原位多远）`hx hy`（原位）`rx ry rz s sx sy sz skew a gain col w h`，`cut: [角度, 偏移, 哪侧]`（切掉一半），`e: [4 个数]`（送进着色器，叫 `vX`）。整体：`T.size`，`T.color` `T.alpha` `T.gain` `T.draw`（描边画到几成）`T.dash`。
- **`S.type3` 的选项**：`size depth bevel seg`（曲线精细度，大字要 24 以上）`mat font dir track cast receive`。
- **自己写字的外观** `frag`（GLSL）：可改 `c`（线性颜色）`a`；能读 `vB`（整段文字里的 0..1）`vP`（离字中心的像素）`vE vX vI`（第几个字）`vF`（1 正面，0 侧面，−1 背面）`uT uL uP`。必须保留 `a`，边缘才平滑。
- **入场动作** `A.`（作用在一组手柄上，按 `.t` 触发）：`slam` 砸入，`rise` 升起，`block` 色块揭开，`marker` 逐字高亮，`punch` 冲孔，`type` 打字，`show` 只管显隐，`stand` 立起，`drop` 掉落，`blow` 吹散，`gather` 聚拢，`spread` 拉开字距，`wave` 起伏，`jitter` 抖。数值型：`spring` `kick` `shake`。都在 `src/cine/anim.js`，很短。
  传什么要看清：`A.slam(T.g, t)` 这类传手柄；`A.block` `A.marker` `A.punch` 传整个 `T`，建字时要写 `chips`（`punch` 还要 `cells`）。`drop` 要自己给开始时刻，`blow` `gather` 给 0..1 的进度，`spread` 给拉开的像素。

## 4. 人物

`const f = S.actor('F1', {h, x, y, z, ax: .5, ay: 0, flip, crop, relief, cast, masks, sway, order, uniforms, frag})`

- 原点默认在脚下正中。`f.position` `f.rotation` `f.scale` 照常用。`f.at(u, v)` = 图上一点（从左上角算 0..1）在人物自己坐标里的位置。
- `cast: true`：按人的轮廓向真实灯光投影。`relief: 200..500`：按深度图鼓起来，镜头转动时有立体感。
- 每帧改 `f.p`：`a`（隐藏用它，不要改 `visible`）`gain sat con tint`；`lit`（0..1）`amb: [上, 下]` `lights: [{dir|pos, color, power, soft, shadow, radius}]`；`rim: [{color, power, dir, w}]` 轮廓光；`sil: [颜色, 量]` 剪影；`ramp: [暗, 低, 高, 亮, 量]` 换色调；`line` 线稿；`half` 网点；`dis` 烧掉；`cut` 切开；`glitch`；`sway: [像素, 速度]` 随风摆（要蒙版）。

## 5. 形状和自己写的画面

- `S.shapes([{g, x, y, z}, …], o)`：很多形状一次画完，手柄在 `.items`。形状：`S.shape('quad', w, h, 圆角)` `S.shape('disc', r)` `S.shape('path', 'M…')` `S.shape('loops', [[[x, y], …], …])`。
- `S.extrude(形状, 缩放, {depth, bevel})` 变成实体几何。**挖洞**：把字的轮廓和外框一起放进 `loops`，两者绕向相反就是洞（演示 N2）。
- `S.plane({w, h, x, y, z, rot, frag, vert, uniforms, tex, blend: 'normal'|'add'|'multiply'|'screen', alpha, order, depthWrite, seg})`：自己写着色器的板子。`frag` 里能读 `uv px vW vN uL uT uP`，写 `c` 和 `a`。改数用 `q.uni({uX: 1})`、`q.alpha`、`q.gain`。
- `S.back({frag})` 全屏背景，`S.front({frag})` 全屏前景。它们只有 `.alpha` 和 `.uni()`，要变亮用 `uni({uGain})`。
- 着色器里现成的函数（`src/cine/glsl.js`）：`fbm vnoise ridge worley curl halftone sdBox sdSeg aa ign luma` 等。
- `S.canvas(w, h, (ctx, w, h) => {…})`：二维画布当贴图。写字用 `drawText(ctx, layout(…), …)`（`kit/type.js`），不要用 `ctx.fillText`，那会用到电脑里的字体。
- `S.tex('图片名')` 图片贴图。`S.sub({w, h})`：另一个带自己镜头的小场景当贴图。`S.feed('N2')`：另一个场景的实时画面。`await S.still('N2', 秒)`：另一个场景的定格。

## 6. 真实材质和灯光

- 材质：`S.std({color, roughness, metalness})`，`S.phys({…})`，`S.soft({color, grain, powder})` 粉、雪、石膏。颜色用 `new S.THREE.Color('#hex')`。
- 物体：`S.mesh(几何, 材质, {x, y, z, rot, cast, receive, parent})`。`S.instances(几何, 材质, n, {tint: true})`：`.put(i, x, y, z, rx, ry, rz, s)` `.tint(i, '#hex')` `.done()`。`S.boxes(w, h, d)`。
- 灯：`S.env('soft|studio|window|red|furnace|bright|void|night', 强度)` 环境光；`S.sun({dir, power, color, size, wide})` 平行光，`wide` 让导出的影子有软边；`S.spot({pos, at, color, power, angle})`；`S.glow({pos, color, power, reach})` 点光。
- `S.mirror({y, color, power, blur, wet})` 会反光的地面。`S.haze(颜色, 近, 远, 量)` 雾，也作用于板子和文字。
- `patch(材质, {head, color, bump, rough, glow, uniforms})`（`cine/fx_solid.js`）往真实材质里塞 GLSL，能读 `vObj`（物体坐标）`vWp`（世界坐标）。

## 7. 空气里的东西和印刷元素

- `S.points({n, size, box, shape: 'disc|soft|flake|petal|spark|ring|quad|star', color, color2, gain, blend: 'add', move})`：粒子。`move` 是 GLSL，可改 `p s rot al st cc`，能读 `r`（4 个随机数）和 `uL`。
- `S.gas({z0, z1, color, dark, density, scale, mask})` 烟，`S.beam({pos, at, r0, r1, color, power})` 光柱，`S.bolt({a, b})` 闪电，`S.fire({y, z, w, h})` 火。
- `S.threads({n, w, path})` 线，`S.ribbon({n, w, path})` 缎带；`path` 是返回 `vec3` 的 GLSL。`S.shards({n, cx, cy})` 碎片。
- `S.barcode` `S.cutline` `S.tombo` `S.stripes` `S.label` `S.ringText` `S.starburst` `S.wave`：条码、裁切线、角标、斜纹、标签、环形字、爆炸贴、波形。选项见 `src/cine/fx_print.js`。

## 8. 音乐

- `S.kick(t, 衰减)` `S.snare(t, 衰减)`：鼓点那一刻最大（到 1.5），随后落下。`S.hits('kick', 从, 到)` 列出时刻。
- `M`（`kit/music.js`）：`M.loud(t)` `M.low(t)` `M.high(t)` 响度 0..1；`M.beat(t)` 第几拍；`M.bar(小节, 拍)` 换成秒；`M.pulse(t)` 每拍跳一下；`M.hit(t, t0)`。
- 排时间用 `timeline.js` 的 `bar(小节, 拍)`。

## 9. 转场

`timeline.js` 的 `TRANS`：`[从, 到, 种类, 切点前几秒, 切点后几秒, 选项]`。切点永远落在后一个场景的开始时间上。典型长度：前 0.15，后 0.35。不写就是硬切，落在鼓点上往往最好。

| 立体 | 平面 |
|---|---|
| `shatter` 玻璃碎开 `{x, y, n, g, out, edge, hold}` | `slash` 斜切滑走 `{ang, n, color}` |
| `flaps` 对开门 `{vert, y, inner, edge, rev}` | `whip` 甩镜头 `{dx, dy, turns}` |
| `lid` 盒盖掀开 `{side}` | `smash` 猛推 `{x, y, in, out, roll, flash}` |
| `curl` 翻页 `{ang, r}` | `dip` 过白或过黑 `{color}` |
| `cards` 卡片翻面 `{cols, rows, x, y}` | `iris` 圈开 `{x, y, shape, colors}` |
| `punch` 从字里钻过去 `{ch, font, size, tx, ty}` | `ink` 墨晕开 `{x, y, color}` |
| `crumple` 揉成团 `{x, y}` | `bars` 条码 `{a, b, n}` |
| `tear` 撕开 `{ang, y}` | `melt` 融化 `{tint}`、`burn` 烧掉 `{dir}` |
| `split` 一刀两半 `{ang, x, y}` | `suck` 吸走 `{x, y}`、`ribbons` 缎带扫过 `{colors, ang}` |
| `dive` 无限推进 `{x, y, s0, shape, roll}` | |

每种的完整说明在 `src/cine/trans.js` 里它自己的上一行。

## 10. 看和检查

```
node tools/shot.mjs --id N1 --n 6                       均匀取 6 张
node tools/shot.mjs --t 3.4,3.6 --best 12 --full        指定时刻，带动态模糊
node tools/order.mjs --seg N1                           乱序是否一致
node tools/checks.mjs                                   全套
```

页面报告里的着色器错误、`missing`、显卡错误都要清零。`--perf` 的“播放时一张”最好在 9 毫秒以内。

## 11. 踩过的坑

- **白上写白、红上写红，什么都看不见。** 先定明暗，再定颜色。叠加光（`add`）打在白底上也看不见。
- 辉光和雾太多，黑会变灰。每一幅都留一块真正的黑，除非本来就要全白。
- 字要在唱到的那一刻就能读，唱完后至少再留 0.35 秒。不要压在眼睛和嘴上。
- `S.back` 会盖住不透明的实体：实体材质要加 `transparent: true`。更省事的是用一块很远的板子当天空（演示里的 `sky`）。
- 逆光的亮面、清漆高光很容易过曝成一团白：用平行光从背后打，粗糙度 0.4 左右。
- 墙后漏光、墙脚有亮线：材质加 `shadowSide: THREE.FrontSide`，或让挡板插进墙里，不要只贴着。
- 立牌人物在俯拍时会被压扁：`f.rotation.x = -.6` 向后仰一点（演示 N4）。
- 边播边搭时，场景会先不完整地画几遍（`S.e.rehearsal` 为 true）：不要在 `update` 里存任何东西。
- `S.sub` 不要用 `on = false` 停住：它会留着上一次的画面，跳着看就不一样。
- 统一变量名 `uFog` 引擎已经用了。`plane` 的 `fn` 也会编进顶点着色器，里面不能用 `gl_FragCoord` `fwidth`。
- 模板字符串里塞负数会出现 `--`：`${x}` 外面加括号。
