// node tools/audio/make_lyrics.mjs --lrc 歌词.lrc            每句只有开头时间：句内的字按长短均匀排开（先看效果够用；要逐字卡准就用下面那种）。增强 LRC（<mm:ss.xx>字）按里面的时间
// node tools/audio/make_lyrics.mjs --align .work/audio/align.json   用 align.py 逐字对齐的结果
// 写进 src/data/lyrics.js；旧文件存一份到 .work。--per 0.28 = 没有结束时间的句子里每个字最多占多少秒
import fs from 'node:fs'; import path from 'node:path'; import { ROOT, WORK } from '../config.mjs'; import { SONG } from '../../src/song.config.js';
const opt = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; }, r3 = x => +x.toFixed(3), out = [], sec = m => +m[1] * 60 + +m[2], clean = s => s.replace(/\s+/g, ' ').trim();
/** 把 s 里的字（空格不算）均匀排在 a..b */
const even = (s, a, b) => { const c = [...s.replace(/ /g, '')]; return c.map((_, i) => r3(a + (b - a) * i / c.length)); };
if (opt('--lrc')) {
  const L = []; for (const l of fs.readFileSync(opt('--lrc'), 'utf8').split(/\r?\n/)) { const tags = [...l.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)], text = l.replace(/\[[^\]]*\]/g, ''); for (const m of tags) L.push([sec(m), text]); } L.sort((a, b) => a[0] - b[0]);
  L.forEach(([a, text], i) => { const next = L[i + 1]?.[0] ?? SONG.end, w = [...text.matchAll(/<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g)]; if (w.some(m => m[3].trim())) { let s = '', t = []; const ws = w.filter(m => m[3].trim()), tail = w.at(-1)[3].trim() ? null : sec(w.at(-1)); ws.forEach((m, k) => { const b = ws[k + 1] ? sec(ws[k + 1]) : tail ?? Math.min(next, sec(m) + .4); t.push(...even(clean(m[3]), sec(m), b)); s += m[3]; }); out.push({ s: clean(s), t, e: r3(tail ?? Math.min(next, t.at(-1) + .4)) }); return; } const s = clean(text); if (!s) return; const n = [...s.replace(/ /g, '')].length, e = Math.min(next - .05, a + n * +(opt('--per') || .28)); out.push({ s, t: even(s, a, e), e: r3(e) }); });
} else if (opt('--align')) {
  for (const l of JSON.parse(fs.readFileSync(opt('--align'), 'utf8'))) { let s = ''; const t = []; for (const u of l.units) { if (u.c === '/') { s += ' '; continue; } s += u.c; t.push(...([...u.c].length > 1 ? even(u.c, u.t, u.e) : [u.t])); } out.push({ s: clean(s), t, e: l.units.filter(u => u.c !== '/').at(-1).e }); }
} else { console.log('用法：--lrc 歌词.lrc 或 --align align.json'); process.exit(1); }
for (const l of out) if ([...l.s.replace(/ /g, '')].length !== l.t.length) throw new Error(`字数和时间个数对不上：${l.s}`);
const file = path.resolve(opt('--out') || path.join(ROOT, 'src/data/lyrics.js')); if (fs.existsSync(file)) { fs.mkdirSync(WORK, { recursive: true }); fs.copyFileSync(file, path.join(WORK, 'lyrics.before.js')); }
fs.writeFileSync(file, `// 歌词和每个字开始唱的时间（歌曲时间，秒）。s = 歌词，空格不算字；t = 每个字一个时间；e = 最后一个字唱完。由 tools/audio/make_lyrics.mjs 生成，可以手改\nexport const LINES = {\n${out.map((l, i) => `  L${i + 1}: { s: ${JSON.stringify(l.s)}, e: ${l.e}, t: [${l.t.join(', ')}] },`).join('\n')}\n};\n`); console.log(`${out.length} 句，${out.reduce((n, l) => n + l.t.length, 0)} 个字 -> ${file}`);
