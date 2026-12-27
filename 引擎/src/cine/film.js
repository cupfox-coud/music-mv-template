// Which set is on screen when. Scenes follow each other without a gap; a transition is a small set of its own laid over a cut, and sees the two scenes as live pictures (S.A, S.B).
// Builds sets ahead of the playhead, renders any time t the same way every time, frees what is far away.
import { Stage } from './stage.js';
import { W, H } from '../kit/util.js';
import { filesOf } from './assets.js';
export const EPS = 1e-4;                                       // guards exact 60 fps cut frames against float rounding
const files = s => s._files ||= filesOf(s);
export class Film {
  constructor(engine, cues, { ahead = 9, behind = 1.5 } = {}) {
    this.e = engine; this.shots = [...cues].sort((a, b) => a.start - b.start || (a.trans ? 1 : -1)); this.byId = new Map(this.shots.map(s => [s.id, s])); this.sets = this.shots.filter(s => !s.trans); this.trans = this.shots.filter(s => s.trans); this.kits = new Map(); this.ahead = ahead; this.behind = behind; this.last = null; this.duration = 0;
    for (const x of this.trans) { const a = this.byId.get(x.from), b = this.byId.get(x.to); x.feeds = [x.from, x.to]; if (a) a.tail = Math.max(a.tail || 0, x.end - a.end); if (b) b.head = Math.max(b.head || 0, b.start - x.start); } engine.onrestore = () => { this.gen = (this.gen || 0) + 1; this.clear(); };
  }
  at(t) { t += EPS; const x = this.trans.find(c => c.start <= t && t < c.end); if (x) return x; const s = this.sets; let a = 0, b = s.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (s[m].start <= t) a = m; else b = m - 1; } return s[a]; }
  /** resolves when the set can be rendered. paced: build it in the gaps between frames; asking again without it hurries a build that is under way */
  ensure(s, paced = false) {
    let k = this.kits.get(s.id); const feeds = (s.feeds || []).map(i => this.byId.get(i)).filter(Boolean); if (k) { if (!paced) { if (k.kit) k.kit.pace = false; k.hurry = true; feeds.forEach(f => this.ensure(f)); } return k.promise; } k = { kit: null, ok: false }; this.kits.set(s.id, k);
    k.promise = (async () => { for (const f of feeds) await this.ensure(f, paced && !k.hurry); const S = new Stage(this.e, this, s); k.kit = S; S.pace = paced && !k.hurry; try { if (S.pace) await this.e.nextFrame(); await S._prepare(); if (S.dead) return; this.frame(S, s.start, this.e.pool(64, 36, { tag: 'warm' }), { n: 1 }); k.ok = true; } catch (e) { k.error = e; console.error(`[set ${s.id}]`, e); this.onerror?.(s, e); } })();
    return k.promise;
  }
  window(t) { return this.shots.filter(s => s.end > t - this.behind && s.start < t + this.ahead); }
  free(t) {
    const near = this.shots.filter(s => s.end > t - this.behind - 1 && s.start < t + this.ahead + 3), use = new Set(near.flatMap(s => [s.id, ...(s.feeds || [])])); for (const [id, k] of this.kits) if (!use.has(id) && (k.ok || k.error)) { k.kit?.dispose(); this.kits.delete(id); }
    const seg = this.shots.filter(s => s.end > t - 2 && s.start < t + 26); this.e.assets.retain(new Set(seg.flatMap(files)));
  }
  /** background work while playing: two pictures loading, one set building, once a second a clean-up */
  pump(t) {
    if (Math.abs(t - (this._freed ?? -9)) > 1) { this._freed = t; this.free(t); }
    while ((this.loading || 0) < 2) { const id = this._next(t); if (!id) break; this.loading = (this.loading || 0) + 1; this.e.assets.load(id).finally(() => { this.loading--; }); }
    if (this.busy) return; const n = this.shots.find(s => s.end > t && s.start < t + this.ahead && !this.kits.has(s.id)); if (!n) return; this.busy = true; this.ensure(n, n.start - t > 1).finally(() => { this.busy = false; });
  }
  _next(t) { for (const s of this.shots) if (s.end > t && s.start < t + 24) for (const id of files(s)) if (!this.e.assets.get(id)) return id; return null; }
  /** one finished frame of set S for the time t: several pictures while the shutter is open, then lens and film */
  frame(S, t, dst = null, o = {}) {
    const e = this.e, step = e.step || 1 / 60; e.frameT = t; if (S.def.trans) S.mix(t); S._pose(Math.min(Math.max(t - S.start, S.lo), S.hi), t, 0, 1); const P = S.post, n = o.n || (e.best ? Math.max(e.best, P.samples || 0) : Math.max(1, e.live)), len = step * P.shutter / n, acc = e.pool(W, H, { tag: 'acc' });
    if (n === 1) e.shoot(S, t, 0, 1, len, 1, acc); else { e.gl.setRenderTarget(acc); e.gl.setClearColor(0, 0); e.gl.clear(true, false, false); for (let i = 0; i < n; i++) e.shoot(S, t + i * len, i, n, len, 1 / n, null, acc); S._pose(Math.min(Math.max(t - S.start, S.lo), S.hi), t, 0, 1); }
    e.finish(acc, S.post, t, dst, o.raw);
  }
  /** draw immediately; false when the set is not ready yet */
  draw(t, dst = null, o) { if (this.e.lost) return false; const s = this.at(t), k = this.kits.get(s.id); if (!k?.ok) return false; try { this.frame(k.kit, t, dst, o); } catch (e) { if (!k.warned) { k.warned = true; console.error(`[set ${s.id}] frame`, e); this.onerror?.(s, e); } } this.last = s; return true; }
  async render(t, dst = null, o) { const s = this.at(t); for (let i = 0; i < 4; i++) { await this.e.lost; const g = this.gen; await this.ensure(s); if (this.gen !== g || this.e.lost) continue; const ok = this.draw(t, dst, o); if (!this.e.gl.getContext().isContextLost()) { if (ok) return true; break; } await new Promise(r => setTimeout(r, 30)); } if (!this.draw(t, dst, o)) { const g = this.e.gl; g.setRenderTarget(dst); g.setClearColor(0x000000, 1); g.clear(); return false; } return true; }
  /** finished picture of a set at local time lt in a target of its own (sRGB values). o.raw drops grain and lens (default), o.w/o.h size */
  async still(id, lt, o = {}) { let s = this.byId.get(id); if (!s && this.resolve) s = await this.resolve(id); if (!s) throw new Error('still: unknown set ' + id); const S = new Stage(this.e, this, s), rt = this.e.rt(o.w || W, o.h || H, { type: 1009, mips: o.mips ?? true }); S.boss = o.boss || null; S.at = lt; const keep = this.e.frameT; try { for (const f of s.feeds || []) await this.ensure(this.byId.get(f)); await S._prepare(); this.frame(S, s.start + lt, rt, { raw: o.raw ?? true, n: o.n ?? 4 }); } finally { S.dispose(); this.e.frameT = keep; } return rt; }
  clear() { for (const k of this.kits.values()) k.kit?.dispose(); this.kits.clear(); }
}
