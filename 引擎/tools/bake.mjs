// node tools/bake.mjs [--check] [--min 8]    把画起来超过 --min 毫秒、或大于 3 MB 的 S.canvas 存成图片（assets/art/bake，无损 webp），清单写进 src/data/bakes.js，播放时就不用现画。改了场景里的画布要重跑。--check 只比对不改
import fs from 'node:fs'; import path from 'node:path'; import { args, page, sharp, ART, SITE } from './lib.mjs';
const A = args(), min = +(A.min || 8), dir = path.join(ART, 'bake'), list = path.join(SITE, 'src/data/bakes.js'), old = (await import('file:///' + list.replace(/\\/g, '/'))).BAKES, p = await page({ probe: true, slots: 6 }); fs.mkdirSync(dir, { recursive: true }); let code = 0;
const px = async b => (await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
try {
  const ids = await p.ev('__film.shots.map(s=>s.id)'), M = {}; let bytes = 0, ms = 0, all = 0;
  for (const id of ids) {
    const L = await p.ev(`(async()=>{ const f=__film; f.bake='canvas'; f.baked=[]; let bad=null; f.onerror=(s,e)=>{ bad=e; }; const s=f.byId.get(${JSON.stringify(id)}); await f.ensure(s); if(bad) throw bad; window.__b=f.baked.filter(q=>q.key.startsWith(s.id+'#')); f.free(s.start+30); return __b.map(q=>({key:q.key,sum:q.sum,ms:q.ms,w:q.c.width,h:q.c.height})); })()`, 120000);
    for (const [i, q] of L.entries()) {
      all++; if (q.w * q.h < 786432 && q.ms < (old[q.key] ? min * .5 : min)) continue; ms += q.ms; const file = `${q.key.replace(/>/g, '-').replace('#', '_')}.webp`, png = Buffer.from(await p.ev(`(async()=>{ const u=new Uint8Array(await (await __b[${i}].c.convertToBlob({type:'image/png'})).arrayBuffer()); let s=''; for(let i=0;i<u.length;i+=32768) s+=String.fromCharCode.apply(null,u.subarray(i,i+32768)); return btoa(s); })()`, 120000), 'base64'), full = path.join(dir, file);
      const was = fs.existsSync(full) ? await px(fs.readFileSync(full)) : null, now = await px(png); let same = was?.length === now.length; if (same) for (let k = 0; k < now.length; k++) if (Math.abs(now[k] - was[k]) > 1) { same = false; break; }
      if (A.check) { const ok = same && old[q.key]?.[0] === q.sum; if (!ok) code = 1; console.log(`${ok ? '没变' : '要重跑'} ${q.key}`); M[q.key] = old[q.key]; continue; }
      let size = same ? fs.statSync(full).size : 0; if (!same) { const b = await sharp(png).webp({ lossless: true, effort: 5, exact: true }).toBuffer(); fs.writeFileSync(full, b); size = b.length; } bytes += size; M[q.key] = [q.sum, 'bake/' + file]; console.log(`${q.key.padEnd(10)} ${q.ms.toFixed(0).padStart(5)} ms  ${q.w}x${q.h}  png ${(png.length / 1024).toFixed(0)} KB  存成 ${(size / 1024).toFixed(0)} KB${same ? '  （没变）' : ''}`);
    }
  }
  if (!A.check) { const keep = new Set(Object.values(M).map(q => q[1].slice(5))); for (const f of fs.readdirSync(dir)) if (f.endsWith('.webp') && !keep.has(f)) { fs.unlinkSync(path.join(dir, f)); console.log('删掉 ' + f); } fs.writeFileSync(list, `// 由 tools/bake.mjs 生成：画起来慢的 S.canvas 存成图片，放在 assets/art/bake。'<场景>#<第几个 S.canvas>': [尺寸和代码校验值, 文件]\nexport const BAKES = ${JSON.stringify(M, null, 1)};\n`); }
  else for (const k in old) if (!M[k]) { console.log('不再使用：' + k); code = 1; }
  console.log(`${all} 张画布里 ${Object.keys(M).length} 张存成了文件，省 ${ms.toFixed(0)} 毫秒，共 ${(bytes / 1048576).toFixed(1)} MB`);
} catch (e) { console.log('没跑成：' + (e.stack || e)); code = 1; } console.log(p.problems().join('\n').slice(0, 1500)); await p.close(); process.exit(code);
