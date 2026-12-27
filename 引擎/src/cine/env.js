// Image-based lighting presets rendered from tiny light-box scenes. Neutral, no external HDR files.
import * as THREE from 'three';
import { PAL } from '../song.config.js';
const box = (s, x, y, z, w, h, d, c, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); s.add(m); };
const room = (s, c, i = 1) => s.add(new THREE.Mesh(new THREE.BoxGeometry(20, 14, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.BackSide })));
const PRESET = {
  soft(s) { room(s, '#d8d2c8', .55); box(s, 0, 6.6, 0, 9, .2, 7, '#fffaf0', 7); box(s, -9.4, 1.5, 1, .2, 7, 6, '#fff6ea', 3.2); box(s, 9.4, 0, -2, .2, 4, 4, '#e8eef4', 1.4); },
  studio(s) { room(s, '#8f8a84', .16); box(s, -3, 6.6, 3, 5, .2, 3, '#ffffff', 16); box(s, 9.4, 2, 2, .2, 6, 1.6, '#ffffff', 9); box(s, -9.4, 1, -3, .2, 5, 1, '#dfe8f2', 5); },
  window(s) { room(s, '#1c0a0c', .35); box(s, 9.2, 2, 3, .3, 5, 4, '#ff5a3c', 11); box(s, 0, -6.6, 0, 12, .2, 12, PAL.ACCENT, .5); },   // dark room, one hard window on the viewer's right
  red(s) { room(s, PAL.ACCENT, .8); box(s, 0, 6.6, 2, 7, .2, 4, '#fff1ea', 9); box(s, -9.4, 0, 0, .2, 8, 3, '#ffd8c8', 4); },
  furnace(s) { room(s, '#140a08', .3); box(s, 0, -6.6, 0, 13, .2, 13, '#ff5a1c', 6); box(s, 4, -4, 8, 3, 1, .2, '#ffb060', 12); box(s, -5, 5, -6, 2, .6, .2, '#6a7c94', 1.2); },
  bright(s) { room(s, '#efe9dc', .85); for (const z of [-5, 0, 5]) box(s, 0, 6.7, z, 15, .1, .8, '#ffffff', 14); box(s, 0, 0, 9.6, 14, 8, .1, '#fff8ee', 1.1); },
  void(s) { room(s, '#0b0710', .5); box(s, -3, 6.7, 2, 3.2, .1, 1.2, '#ffffff', 26); box(s, 9.5, 1.5, 1, .1, 6, .5, '#ff4a30', 16); box(s, -9.5, 0, -4, .1, 7, .35, '#e8eeff', 11); },      // black studio: one lamp above, a red strip right, a white strip left
  night(s) { room(s, '#1a1c26', .3); box(s, -9.4, 3, 2, .2, 3, 3, '#9fb6d8', 6); box(s, 9.4, -1, 0, .2, 2, 5, '#c04030', 2); },
};
export const ROOMS = Object.keys(PRESET);
function bake(engine, p, name) { const g = engine.gl, s = new THREE.Scene(); (PRESET[name] || PRESET.soft)(s); const keep = g.getRenderTarget(), t = p.fromScene(s, .035, .1, 60).texture; g.setRenderTarget(keep); engine.envs.set(name, t); return t; }
export function makeEnv(engine, name) { let t = engine.envs.get(name); if (t) return t; const p = new THREE.PMREMGenerator(engine.gl); t = bake(engine, p, name); p.dispose(); return t; }
/** several rooms ahead of time: 0.1 s each is too long for a running film */
export async function makeEnvs(engine, names, rest) { const p = new THREE.PMREMGenerator(engine.gl); for (const n of names) if (!engine.envs.has(n)) { bake(engine, p, n); await rest?.(); } p.dispose(); }
