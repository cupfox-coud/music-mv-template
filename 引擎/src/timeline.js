// 时间表：每个场景从哪一秒到哪一秒，哪两个场景之间用什么转场。全部是歌曲时间。
import { SONG } from './song.config.js';
export const START = SONG.start, DURATION = SONG.end, BEAT = 60 / SONG.bpm, BAR = BEAT * SONG.beatsPerBar;
/** 第 n 小节第 b 拍是第几秒（都从 1 数起，b 可以是 2.5 这样的小数） */
export const bar = (n, b = 1) => +(SONG.firstBar + (n - 1) * BAR + (b - 1) * BEAT).toFixed(4);
const row = (end, ...a) => a.map(([id, file, start], i) => [id, file, start, a[i + 1]?.[2] ?? end]);

/** [场景名, 所在文件 src/scenes/<文件>.js, 开始]。结束时间就是下一个的开始，所以中间不会有空隙。第一个的开始要等于 START */
export const SCENES = row(DURATION,
  ['N1', 'demo', START],
  ['N2', 'demo', bar(3)],
  ['N3', 'demo', bar(4, 3)],
  ['N4', 'demo', bar(6)],
  ['N5', 'demo', bar(7, 3)],
  ['N6', 'demo', bar(9)]);

/** [从, 到, 种类, 切点前几秒开始, 切点后几秒结束, 选项]。没有写的地方就是硬切。种类和选项见 API.md 第 9 节；切点永远落在音乐上，不会因为转场而移动 */
export const TRANS = [
  ['N3', 'N4', 'shatter', .10, .55, { x: 40, y: -30, n: 90, edge: '#ffb8a6', out: 2300, g: 1500, hold: .12 }],      // 立体转场：画面像玻璃一样碎开飞向镜头
  ['N4', 'N5', 'flaps', .16, .34, { vert: true, edge: '#c9c2b4', inner: '#F1EBDD', light: '#ffb45e' }],             // 立体转场：画面从中间切开，像两扇门朝我们打开
];
export const TIME = Object.fromEntries(SCENES.map(([id, file, start, end]) => [id, { start, end, file }]));
