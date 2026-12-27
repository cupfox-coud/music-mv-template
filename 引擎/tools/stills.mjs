// node tools/stills.mjs    有的场景会展示别的场景的成品画面（S.still）。为此现搭一遍那个场景太慢，所以先在这里画好存下来（assets/art/bake/still_*），清单写进 src/data/stills.js。被引用的场景改了要重跑
import fs from 'node:fs'; import path from 'node:path'; import { page, sharp, ART, SITE } from './lib.mjs';
const p = await page({ probe: true, slots: 6 }), dir = path.join(ART, 'bake'); fs.mkdirSync(dir, { recursive: true }); let code = 0;
try {
  const L = await p.ev(`(async()=>{ const f=__film,R=__engine.gl,L=window.__st=[],o=f.still.bind(f); f.bake='stills'; f.onerror=(s,e)=>{throw e}; f.still=async(id,lt,q={})=>{ const rt=await o(id,lt,{...q,n:16}),w=rt.width,h=rt.height,px=new Uint8Array(w*h*4); R.readRenderTargetPixels(rt,0,0,w,h,px); if(!L.some(x=>x.id===id&&x.lt===lt)) L.push({id,lt,w,h,px}); return rt; };
    for(const s of f.sets) if(/\\.still\\(/.test(String(s.build))) { await f.ensure(s); const k=f.kits.get(s.id); if(k.error) throw k.error; } return L.map(({id,lt,w,h})=>({id,lt,w,h})); })()`, 600000);
  if (!L.length) { console.log('没有场景用到 S.still，不用跑'); await p.close(); process.exit(0); }; const M = {}, keep = new Set();
  for (const [i, q] of L.entries()) {
    const raw = Buffer.from(await p.ev(`(()=>{const u=__st[${i}].px;let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)})()`, 120000), 'base64'), n = `still_${q.id}_${q.lt}_data.jpg`;
    const b = await sharp(raw, { raw: { width: q.w, height: q.h, channels: 4 } }).flip().removeAlpha().jpeg({ quality: 93, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer(); fs.writeFileSync(path.join(dir, n), b); M[`${q.id}@${q.lt}`] = 'bake/' + n; keep.add(n); console.log(`${n}  ${q.w}x${q.h}  ${(b.length / 1024).toFixed(0)} KB`);
  }
  for (const f of fs.readdirSync(dir)) if (/^still_.*_data\.jpg$/.test(f) && !keep.has(f)) { fs.unlinkSync(path.join(dir, f)); console.log('删掉 ' + f); }
  fs.writeFileSync(path.join(SITE, 'src/data/stills.js'), `// 由 tools/stills.mjs 生成：场景里引用的别的场景的成品画面（S.still），存在 assets/art/bake\nexport const STILLS = ${JSON.stringify(M, null, 1).replace(/\n ?/g, m => m)};\n`);
} catch (e) { console.log('没跑成：' + (e.stack || e)); code = 1; } console.log(p.problems().join('\n')); await p.close(); process.exit(code);
