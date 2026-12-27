// 工具共用的部分。给工具的时间都是歌曲时间（和 timeline.js 一样）；只有读成片文件的工具（overview、scanfile、avcheck、render 的 --from/--to）用成片时间 = 歌曲时间 - start
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { FFMPEG, WORK } from './config.mjs';
export { FFMPEG, WORK };
export const { ROOT, serve, slot, browser, logs } = await import('./lib-chrome.mjs'), sharp = (() => { try { return createRequire(import.meta.url)('sharp'); } catch { throw new Error('先安装工具依赖：cd tools && npm install'); } })(), SITE = path.join(ROOT, process.env.ALT || '');
export const { TIME, TRANS, SCENES, START, DURATION } = await import('file:///' + path.join(SITE, 'src/timeline.js').replace(/\\/g, '/'));
export const args = () => { const A = { _: [] }; const v = process.argv.slice(2); for (let i = 0; i < v.length; i++) if (v[i].startsWith('--')) { const n = v[i + 1]; if (n === undefined || n.startsWith('--')) A[v[i].slice(2)] = true; else { A[v[i].slice(2)] = n; i++; } } else A._.push(v[i]); return A; };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const at = t => Object.keys(TIME).find(k => t + 1e-4 >= TIME[k].start && t + 1e-4 < TIME[k].end) || Object.keys(TIME).pop();
/** 打开影片页面。probe: true = 只有画面没有播放器 */
export async function page({ query = '', probe = false, seg = null, slots = 5, extra = [], fresh = false, wait = true } = {}) {
  const sl = await slot(+(process.env.SLOTS || slots)), sv = await serve(), b = await browser(sl.i, { extra, fresh }), lg = logs(b), q = [probe ? 'probe=1' : '', 'mute=1', seg ? 'seg=' + encodeURIComponent(seg) : '', query].filter(Boolean).join('&');
  const close = async () => { await b.close(); sv.close(); sl.free(); }, problems = () => lg.list().filter(s => !/Failed to load|X3595|X4000|X4122/.test(s));
  try { await b.cdp('Page.navigate', { url: `http://127.0.0.1:${sv.port}/index.html?${q}` }); const t0 = Date.now(); while (wait && !(await b.ev('!!window.__ready').catch(() => false))) { if (Date.now() - t0 > 90000 || lg.list().some(x => /^exception/.test(x))) throw new Error('page did not become ready\n' + lg.list().join('\n')); await sleep(60); } } catch (e) { await close(); throw e; }
  return { b, ev: b.ev, cdp: b.cdp, lg, problems, close, url: `http://127.0.0.1:${sv.port}/` };
}
export const out = (...p) => { const f = path.join(WORK, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
export const SONG = (await import('file:///' + path.join(SITE, 'src/song.config.js').replace(/\\/g, '/'))).SONG, ART = path.join(ROOT, SONG.art);
