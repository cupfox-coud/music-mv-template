import { Cine } from './cine/core.js';
import { Film } from './cine/film.js';
import { loadFonts } from './kit/type.js';
import { loadSets } from './scenes/index.js';
import { START, DURATION } from './timeline.js';
import { SONG } from './song.config.js';
document.title = SONG.title; document.getElementById('film').setAttribute('aria-label', SONG.title);
const Q = new URLSearchParams(location.search), PROBE = Q.has('probe');
const canvas = document.getElementById('film'), engine = new Cine(canvas, { debug: PROBE });
await loadFonts();
const film = new Film(engine, await loadSets(Q.get('seg')?.split(',')), PROBE ? { ahead: 0, behind: 0 } : {}); film.duration = DURATION; film.resolve = async id => (await loadSets([id]))[0];

/* ---- video export interface (deterministic: every frame is a pure function of i / fps; frame 0 and the first sample of the sound = START of the song) ---- */
const SAMPLES = 16; let ex = null, player = null;
const present = () => new Promise(r => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 60); });
window.videoExport = {
  runs: ['film'],
  async begin(run = 'film', { fps = 60, samples = SAMPLES } = {}) { if (run !== 'film') throw new Error(`unknown run: ${run}`); ex = { fps }; player?.suspend(); engine.best = engine.soft ? 1 : samples; engine.step = 1 / fps; document.documentElement.classList.add('exporting'); await film.render(START); await present(); return { frames: Math.ceil((DURATION - START) * fps - 1e-6) }; },
  async frame(i) { if (!ex) throw new Error('call begin() first'); const t = Math.min((i + START * ex.fps) / ex.fps, DURATION - 1e-3), s = film.at(t); await film.render(t); film.free(t); const n = film.shots[film.shots.indexOf(s) + 1]; if (n && n.start - t < 2 && !film.kits.has(n.id)) film.ensure(n); await present(); },
  async audio() { const { songBuffer, wavBlob } = await import('./audio.js'); return wavBlob(await songBuffer(), START, DURATION); },
  end() { ex = null; engine.best = 0; engine.step = 1 / 60; document.documentElement.classList.remove('exporting'); player?.resume(); },
};
if (PROBE) { document.documentElement.classList.add('exporting'); window.__film = film; window.__engine = engine; window.__ready = true; }
else { const { Player } = await import('./player.js'); player = new Player(film, { mute: Q.has('mute'), at: START + (parseFloat(Q.get('t')) || 0) }); if (ex) player.suspend();      // an exporter was quicker than the player
  if (Q.has('debug')) Object.assign(window, { __film: film, __engine: engine, __player: player }); await player.boot(); window.__ready = true; }
