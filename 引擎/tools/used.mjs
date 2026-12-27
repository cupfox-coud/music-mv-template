// node tools/used.mjs    成片真正读了哪些文件？把全片走一遍（每秒 6 个时刻），列出 assets/art 里没人用的图和要了却不存在的文件
import fs from 'node:fs'; import path from 'node:path'; import { page, ROOT, START, DURATION, SONG } from './lib.mjs';
const DIR = SONG.art.replace(/\/$/, '');
const p = await page({ query: 'debug=1', wait: false }), seen = new Set(); let code = 0;
p.b.on((m, q) => { if (m === 'Network.requestWillBeSent') seen.add(decodeURIComponent(new URL(q.request.url, p.url).pathname).slice(1)); });
try {
  await p.cdp('Network.enable'); await p.cdp('Page.navigate', { url: p.url + 'index.html?debug=1' }); const t0 = Date.now(); while (!(await p.ev('!!window.videoExport&&!!window.__film').catch(() => false))) { if (Date.now() - t0 > 60000) throw new Error('page did not start'); await new Promise(r => setTimeout(r, 50)); }
  await p.ev(`(async()=>{ await videoExport.begin('film',{fps:6,samples:1}); for(let i=0;i<${Math.floor((DURATION - START) * 6)};i++) await videoExport.frame(i); videoExport.end(); return 1; })()`, 1800000);
  const walk = d => !fs.existsSync(path.join(ROOT, d)) ? [] : fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]), all = walk(DIR), no = all.filter(f => !seen.has(f)), mb = l => (l.reduce((n, f) => n + fs.statSync(path.join(ROOT, f)).size, 0) / 1048576).toFixed(0) + ' MB';
  console.log(`一共读了 ${seen.size} 个文件；美术以外：${[...new Set([...seen].filter(f => !f.startsWith(DIR + '/') && !/^(src|vendor)\//.test(f)))].join(', ')}`); console.log(`${DIR}: ${all.length} 个文件，${mb(all)}；用到 ${all.length - no.length}, ${mb(all.filter(f => seen.has(f)))}；没用到 ${no.length}, ${mb(no)}`); console.log(no.join('\n')); console.log('要了却不存在：' + ([...seen].filter(f => !fs.existsSync(path.join(ROOT, f || 'index.html'))).join(', ') || '无'));
} catch (e) { console.log('没跑成：' + e.stack); code = 1; } console.log(p.problems().join('\n')); await p.close(); process.exit(code);
