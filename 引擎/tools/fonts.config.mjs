// 能用的字体。左边的名字就是场景里 font: 'mincho' 用的名字；要用哪几款写在 src/song.config.js 的 fonts 里。
// 每行：[下载后的文件名, 可变字体的取值或 null, 下载地址, 许可证地址]。全部是 SIL OFL 1.1，可以商用、可以随片发布，字体文件本身不能单独卖。
// 想加字体：抄一行，换名字和地址。优先用固定字重的文件（可变字体的笔画常常互相重叠，做描边、挖字、立体字会露出接缝）。
const G = 'https://raw.githubusercontent.com/google/fonts/main/ofl/', N = 'https://raw.githubusercontent.com/notofonts/noto-cjk/main/';
const google = (dir, file, vars = null) => [file, vars, G + dir + '/' + encodeURIComponent(file), G + dir + '/OFL.txt'];
const noto = (kind, lang, w) => [`Noto${kind}${lang}-${w}.otf`, null, `${N}${kind}/SubsetOTF/${lang}/Noto${kind}${lang}-${w}.otf`, `${N}${kind}/LICENSE`];
export const FONTS = {
  // 日文（汉字是日本写法）
  mincho: noto('Serif', 'JP', 'Black'), minchoM: noto('Serif', 'JP', 'Medium'), minchoL: noto('Serif', 'JP', 'ExtraLight'),     // 宋体：特粗 / 中 / 极细
  sans: noto('Sans', 'JP', 'Black'), sansM: noto('Sans', 'JP', 'Medium'),                                                          // 黑体：特粗 / 中
  dela: google('delagothicone', 'DelaGothicOne-Regular.ttf'), yuji: google('yujisyuku', 'YujiSyuku-Regular.ttf'),                  // 超粗标题体；毛笔
  old: google('zenoldmincho', 'ZenOldMincho-Black.ttf'), shippori: google('shipporiminchob1', 'ShipporiMinchoB1-ExtraBold.ttf'), antique: google('zenantique', 'ZenAntique-Regular.ttf'),
  decol: google('kaiseidecol', 'KaiseiDecol-Bold.ttf'), maru: google('zenmarugothic', 'ZenMaruGothic-Black.ttf'), maruM: google('zenmarugothic', 'ZenMaruGothic-Medium.ttf'), mochiy: google('mochiypopone', 'MochiyPopOne-Regular.ttf'),
  ud: google('bizudgothic', 'BIZUDGothic-Regular.ttf'), dot: google('dotgothic16', 'DotGothic16-Regular.ttf'),
  // 简体中文（歌词是中文时用这些，日文字体缺很多简体字）
  songSC: noto('Serif', 'SC', 'Black'), songSCL: noto('Serif', 'SC', 'ExtraLight'), heiSC: noto('Sans', 'SC', 'Black'), heiSCM: noto('Sans', 'SC', 'Medium'), brushSC: google('mashanzheng', 'MaShanZheng-Regular.ttf'),
  // 西文
  bodoni: google('bodonimoda', 'BodoniModa-Italic[opsz,wght].ttf', { wght: 600, opsz: 28 }), playfair: google('playfairdisplay', 'PlayfairDisplay-Italic[wght].ttf', { wght: 700 }),
};
