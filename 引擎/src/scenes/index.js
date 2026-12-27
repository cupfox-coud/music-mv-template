import { SCENES, TRANS, TIME } from '../timeline.js';
import { KINDS } from '../cine/trans.js';
/** 把时间表和场景文件合起来：全片，或只要 ids 里的场景和它们之间的转场（页面地址里的 ?seg=N1,N2）。平时不用改这个文件 */
export async function loadSets(ids) {
  const want = SCENES.filter(s => !ids || ids.includes(s[0])), mods = new Map();
  await Promise.all([...new Set(want.map(s => s[1]))].map(async f => mods.set(f, (await import(`./${f}.js`)).default)));
  const out = want.map(([id, file, start, end]) => { const d = mods.get(file)[id]; if (!d) throw new Error(`src/scenes/${file}.js 里没有场景 ${id}`); return { ...(typeof d === 'function' ? { build: d } : d), id, start, end }; }), has = new Set(out.map(s => s.id));
  for (const [from, to, kind, before, after, opts = {}] of TRANS) if (has.has(from) && has.has(to)) {
    const k = KINDS[kind]; if (!k) throw new Error(`没有这种转场：${kind}`); const cut = TIME[to].start;
    out.push({ ...(typeof k === 'function' ? { build: k } : k), id: `${from}>${to}`, trans: true, from, to, start: cut - before, end: cut + after, cut, opts });
  }
  return out;
}
