// Playback page: start tab, transport bar, keyboard, render loop, and a governor that spends what the graphics card has left on smoother motion.
import { Clock } from './audio.js';
import { layout } from './kit/type.js';
import { clamp } from './kit/util.js';
import { START, DURATION } from './timeline.js';
import { SONG } from './song.config.js';
import { makeEnvs, ROOMS } from './cine/env.js';
const POSTER = Math.min(Math.max(SONG.poster ?? START, START), DURATION - .05);
const $ = id => document.getElementById(id), fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** inline SVG of a text set in the film's own outlines */
export function svgText(str, opts, fill = 'currentColor') { const l = layout(str, opts), [a, b, c, d] = l.ink, p = 2; return `<svg viewBox="${a - p} ${b - p} ${c - a + p * 2} ${d - b + p * 2}" width="${c - a + p * 2}" height="${d - b + p * 2}" fill="${fill}" aria-hidden="true">${l.glyphs.map(g => `<path transform="translate(${g.x.toFixed(2)} ${g.y.toFixed(2)}) scale(${g.s})" d="${g.d}"/>`).join('')}</svg>`; }

/** Measures what each set costs (graphics card by timer queries, page thread by the clock) and chooses how many pictures one frame is mixed from: 1 on a slow machine, up to 6 on a fast one.
 *  A card with little to do runs at a fraction of its speed and looks slow, so the second picture is granted early: the load makes it wake up, the cost falls, more follow. */
class Governor {
  constructor(e) { this.e = e; const g = this.g = e.gl.getContext(); this.x = e.soft ? null : g.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = []; this.cost = new Map(); this.cpu = new Map(); this.n = new Map(); this.no = new Map(); this.max = 6; this.dt = 16.7; this.since = 0; }
  /** pictures for the next frame of a set */
  pick(id) {
    const c = Math.max(this.cost.get(id) ?? -1, (this.cpu.get(id) ?? 0) * 1.7); if (!this.x || !this.cost.has(id)) return 1; const T = Math.min(this.dt, 16.7), now = performance.now(); let n = this.n.get(id); if (n === undefined) n = Math.min(this.max, Math.max(1, Math.floor(T * .42 / c)));      // about half of each refresh stays free: the picture also has to get through the browser
    else if (n > 1 && c * n > T * .62) { n = Math.max(1, Math.floor(T * .48 / c)); if (n === 1) this.no.set(id, now); } else if (n < this.max && now - this.since > 250 && c * (n + 1) < T * (n === 1 ? .66 : .48) && !(now - (this.no.get(id) ?? -1e9) < 3000)) n++; else return n; this.since = now; this.n.set(id, n); return n;
  }
  begin(id) { this.e.live = this.pick(id); this.on = null; this.t0 = performance.now(); this.id = id; if (!this.x || this.q.length > 5) return; const q = this.g.createQuery(); this.g.beginQuery(this.x.TIME_ELAPSED_EXT, q); this.on = { q, id, n: this.e.live }; }
  end() { const ms = (performance.now() - this.t0) / this.e.live, o = this.cpu.get(this.id); this.cpu.set(this.id, o === undefined ? ms * .7 : o + (ms - o) * (ms > o ? .12 : .06)); if (!this.on) return; this.g.endQuery(this.x.TIME_ELAPSED_EXT); this.q.push(this.on); this.on = null; }
  poll() { const g = this.g; if (!this.x) return; if (this.e.lost) { this.q.length = 0; return; } while (this.q.length) { const o = this.q[0]; if (!g.getQueryParameter(o.q, g.QUERY_RESULT_AVAILABLE)) return; const bad = g.getParameter(this.x.GPU_DISJOINT_EXT), ms = g.getQueryParameter(o.q, g.QUERY_RESULT) / 1e6 / o.n; g.deleteQuery(o.q); this.q.shift(); if (bad) continue; const c = this.cost.get(o.id), jump = this.high && this.high[0] === o.id ? Math.min(ms, this.high[1]) : 0; this.high = ms > c * 1.5 ? [o.id, ms] : null;      // twice in a row far above what it was: something large has come in, believe it at once
    this.cost.set(o.id, c === undefined ? ms : jump > c * 1.5 ? jump : c + (ms - c) * (ms > c ? .3 : .1)); } }
}

export class Player {
  constructor(film, { mute, at }) { this.film = film; this.clock = new Clock({ mute }); this.clock.pos = at; this.on = true; this.gov = new Governor(film.e); this.bar = $('bar'); this.seal = $('seal'); this.line = $('line'); this.fill = $('fill'); this.knob = $('knob'); this.time = $('time'); this.btn = $('play'); this.drag = false; }
  async boot() {
    const f = this.film; this.audio = this.clock.load().catch(e => console.error('[audio]', e)); $('label').innerHTML = svgText(SONG.startLabel, { font: SONG.fonts[0], size: 30, track: .22 }); this.seal.setAttribute('aria-label', SONG.labels.start); this.line.setAttribute('aria-label', SONG.labels.seek); this._wire(); this._loop = n => this._tick(n);
    if (this.on) { this._wait(); await f.render(f.idle ? POSTER : this.clock.pos); } document.documentElement.classList.add('ready'); this._run();
    this.ready = this._prepare(this.clock.pos); this.ready.then(async () => { this.seal.classList.add('open'); this.warm = true; if (this.on && !this.started && await this.clock.unlock() && this.on) this.start(); });
  }
  /** what has to be there before the tab can be pulled: the first sets and all light rooms. The dot on the tab fills up meanwhile */
  async _prepare(at) {
    const f = this.film, e = f.e, pre = f.shots.filter(s => s.end > at && s.start < at + f.ahead + 1), rooms = ROOMS, n = pre.length * 2 + rooms.length; let k = 0; const step = () => this.seal.style.setProperty('--p', ++k / n);
    for (const s of pre) { await f.ensure(s); step(); } for (const s of pre) { await f.kits.get(s.id)?.kit?.settle(); step(); } await makeEnvs(e, rooms, async () => { step(); await e.nextFrame(); }); await this.audio;
  }
  async start() { if (this.started) return; this.started = true; this.born = performance.now(); await this.ready; this.seal.classList.add('gone'); await this.film.e.rouse(); await this.clock.play(); this.film.idle = 0; this._ui(); this._poke(); }
  async toggle() { if (!this.started) return this.start(); if (this.clock.playing) this.clock.pause(); else { if (this.over) await this._again(); await this.clock.play(); } this._still = 0; this._ui(); this._poke(); }
  /** the film has run out. Its last picture stays on the canvas while the first sets are built once more behind it */
  get over() { return !this.clock.playing && this.clock.pos >= DURATION - .02; }
  async _again() { const f = this.film; this.clock.pos = START; for (const s of f.window(START)) if (s.start < START + 3) await f.ensure(s); await f.e.rouse(); }
  /** the start screen: the film stands still at SONG.poster until the button is pressed */
  _wait() { this.film.idle = !this.started && this.clock.pos === START ? 1 : 0; }
  _run() { if (this.on && this._loop && !this.running) { this.running = true; requestAnimationFrame(this._loop); } }
  suspend() { this.clock.pause(); this.on = false; this.film.idle = 0; }
  resume() { this.on = this._dirty = true; this._wait(); this._ui(); this._run(); }
  async _seek(t) { this.film.idle = 0; await this.clock.seek(t); this._dirty = true; this._ui(); }
  _wire() {
    this.seal.addEventListener('click', () => this.start()); this.btn.addEventListener('click', e => { e.stopPropagation(); this.toggle(); });
    const pos = e => { const r = this.line.getBoundingClientRect(); return START + clamp((e.clientX - r.left) / r.width) * (DURATION - START); };
    this.line.addEventListener('pointerdown', e => { this.line.setPointerCapture(e.pointerId); this.drag = true; this.resumeAfter = this.clock.playing; this.clock.pause(); this.started = true; this.seal.classList.add('gone'); this._seek(pos(e)); });
    this.line.addEventListener('pointermove', e => { if (this.drag) this._seek(pos(e)); });
    const up = async () => { if (!this.drag) return; this.drag = false; if (this.resumeAfter) { await this.film.ensure(this.film.at(this.clock.pos)); await this.clock.play(); } this._ui(); }; this.line.addEventListener('pointerup', up); this.line.addEventListener('pointercancel', up);
    addEventListener('keydown', e => { if (!this.on || e.ctrlKey || e.metaKey) return; if (e.code === 'Space') { e.preventDefault(); this.toggle(); } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') { e.preventDefault(); this._seek(this.clock.time() + (e.code === 'ArrowRight' ? 3 : -3)); this._poke(); } else if (e.code === 'KeyF') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); });
    $('film').addEventListener('click', () => { if (this.started && !(performance.now() - this.born < 700)) this.toggle(); }); addEventListener('pointermove', () => this._poke()); document.documentElement.addEventListener('mouseleave', () => this._hide());      // born: the second half of a double click on the tab lands on the film and must not pause it
  }
  _poke() { document.documentElement.classList.add('ui'); clearTimeout(this.hid); this.hid = setTimeout(() => this._hide(), 1800); }
  _hide() { if (!this.drag) document.documentElement.classList.remove('ui'); }
  _ui() { this.btn.classList.toggle('playing', this.clock.playing); this.btn.setAttribute('aria-label', this.clock.playing ? SONG.labels.pause : SONG.labels.play); }
  _tick(now) {
    if (!this.on) { this.running = false; return; } const f = this.film, c = this.clock, d = now - (this._now ?? now); this._now = now; if (d > 3 && d < 40) this.gov.dt += (d - this.gov.dt) * .05; let t = c.time(); this.gov.poll();
    if (c.playing && t >= DURATION - .012) { c.pause(); c.pos = DURATION - .001; t = c.pos; this._ui(); this._dirty = true; document.documentElement.classList.add('ui'); }
    const idle = f.idle > 0; if (idle) t = POSTER; const due = !c.playing || !(now - this._drawn < 9.5);      // on screens faster than 100 Hz every second refresh is enough
    if (due && (c.playing || this._dirty || this._t !== t)) { const s = f.at(t); this.gov.begin(s.id); const ok = f.draw(t); this.gov.end(); if (ok) { this._dirty = false; this._t = t; this._drawn = now; this._still = now; } else f.ensure(s).then(() => { this._dirty = true; }); }
    else if (!c.playing && !this.drag && this._still && now - this._still > 160) { this._still = 0; f.draw(t, null, { n: f.e.soft ? 1 : 12 }); }      // the picture stands still: once more in full quality
    const q = Math.max(0, t - START), k = q / (DURATION - START); this.fill.style.transform = `scaleX(${k})`; this.knob.style.left = `${k * 100}%`; const x = `${fmt(q)} / ${fmt(DURATION - START)}`; if (x !== this._x) { this.time.textContent = this._x = x; this.line.setAttribute('aria-valuenow', q.toFixed(1)); this.line.setAttribute('aria-valuemax', (DURATION - START).toFixed(1)); }
    if (this.warm) f.pump(this.over || idle ? START : t); f.e.tick(); requestAnimationFrame(this._loop);
  }
}
