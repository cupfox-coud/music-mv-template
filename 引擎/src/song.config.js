// 换一首歌，先改这个文件。引擎、播放页、tools/ 下所有工具都从这里读，别处不要再写曲速、时长、路径。
// 时间一律用「歌曲时间」：音频文件的第几秒。成片时间 = 歌曲时间 - start。
export const SONG = {
  title: '夜行（演示）',                       // 浏览器标签页上的片名
  audio: 'assets/audio/demo.wav',              // mp3 / wav / m4a 都行，路径相对本目录
  shift: 0,                                    // 解码后的音频比分析用的晚多少秒（tools/avcheck.mjs 量出偏差再填，一般是 0）

  start: 0,                                    // 成片从歌的第几秒开始：歌头有静音就跳过。必须是 1/60 秒的整数倍（例如 2.4）
  end: 19,                                     // 成片到歌的第几秒结束

  bpm: 120, beatsPerBar: 4, firstBar: 0,       // firstBar = 第 1 小节第 1 拍在第几秒（tools/audio/analyze.mjs 会给出建议值）

  poster: 3.4,                                 // 开始画面停在哪一刻（歌曲时间），挑一张最像海报的
  startLabel: '開始',                          // 开始按钮上的字，用片中字体画出来；改了要重跑 tools/glyphs.mjs
  labels: { start: '开始播放', play: '播放', pause: '暂停', seek: '播放位置' },   // 给读屏软件的说明，不显示

  // 全片颜色。这三个名字引擎自己要用，不能删；可以再加。JS 里写 PAL.INK，着色器（frag）里直接写 INK
  palette: { INK: '#070A12', PAPER: '#F1EBDD', ACCENT: '#E5391C', LAMP: '#FF9A2E', DUSK: '#22385C' },

  // 用到的字体（vendor/type/<名字>.json）。可选的名字见 tools/fonts.config.mjs；加了先跑 tools/fonts.mjs，再跑 tools/glyphs.mjs
  fonts: ['mincho', 'minchoL', 'sans', 'sansM', 'dela', 'yuji'],
  fallback: ['mincho', 'sansM'],               // 某个字体缺字时，依次向谁借

  art: 'assets/art/',                          // 人物和图片放这里：ID.png 颜色，ID_n.png 法线+深度，ID_m.png / ID_s.png 可选分区蒙版
};
export const PAL = SONG.palette;
