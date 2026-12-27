// node tools/fonts.mjs [名字 …]    下载字体原文件到 tools/fonts-src（不进仓库），许可证放进 vendor/type/licenses。不写名字就下载 src/song.config.js 里 fonts 列出的那些。已有的不重复下载
// 需要代理时：设环境变量 HTTPS_PROXY，并用 node --use-env-proxy tools/fonts.mjs
import fs from 'node:fs'; import path from 'node:path'; import { FONTS } from './fonts.config.mjs'; import { SONG } from '../src/song.config.js';
const ROOT = path.resolve(import.meta.dirname, '..'), SRC = path.join(import.meta.dirname, 'fonts-src'), LIC = path.join(ROOT, 'vendor/type/licenses'); fs.mkdirSync(SRC, { recursive: true }); fs.mkdirSync(LIC, { recursive: true });
const get = async (url, file) => { if (fs.existsSync(file)) return '已有'; const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); const b = Buffer.from(await r.arrayBuffer()); fs.writeFileSync(file + '.part', b); fs.renameSync(file + '.part', file); return `${(b.length / 1e6).toFixed(1)} MB`; };
let bad = 0; for (const k of process.argv.slice(2).length ? process.argv.slice(2) : SONG.fonts) {
  const F = FONTS[k]; if (!F) { bad++; console.log(`没有叫 ${k} 的字体，可选：${Object.keys(FONTS).join(' ')}`); continue; }
  try { console.log(k.padEnd(9), F[0], await get(F[2], path.join(SRC, F[0]))); await get(F[3], path.join(LIC, `OFL-${F[0].replace(/[-[].*$/, '')}.txt`)); } catch (e) { bad++; console.log(k.padEnd(9), '下载失败', e.message, e.cause?.message || ''); }
} process.exitCode = bad ? 1 : 0;
