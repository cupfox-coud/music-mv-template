// Streaming picture loader. An id is a file in SONG.art ("P01" = P01.png, "wall.jpg" = that file). Colour pictures are sRGB with straight alpha and bled edges;
// ids ending in _n (normal xy + depth) and _m, _s (optional region masks: red/green/blue = hair, skin, cloth / skirt, ribbon) are plain data. All textures are y-up: uv (0,0) = bottom left.
import * as THREE from 'three';
import { SONG } from '../song.config.js';
/** the files of a scene definition: colour + normals for every figure in `art`, region masks too when it says `masks: true`, plus `pics` */
export const filesOf = def => [...(def.art || []).flatMap(i => def.masks ? [i, i + '_n', i + '_m', i + '_s'] : [i, i + '_n']), ...(def.pics || [])];
export const artURL = id => encodeURI(`${SONG.art}${/\.\w+$/.test(id) ? id : id + '.png'}`);
const isData = id => /_[nms](\.\w+)?$|_data/.test(id);
function blank(id) {                                            // only ever visible while a file is missing
  const c = new OffscreenCanvas(isData(id) ? 8 : 768, isData(id) ? 8 : 1024), x = c.getContext('2d');
  if (isData(id)) { x.fillStyle = /_n/.test(id) ? 'rgb(128,128,128)' : '#000'; x.fillRect(0, 0, 8, 8); return c; }
  x.translate(0, 1024); x.scale(1, -1); x.fillStyle = '#d9d3cf'; x.beginPath(); x.arc(384, 290, 160, 0, 7); x.roundRect(170, 500, 430, 540, [170, 170, 0, 0]); x.fill(); x.fillStyle = '#6b5a5a'; x.font = 'bold 90px sans-serif'; x.textAlign = 'center'; x.fillText(id, 384, 330); return c;
}
export class Assets {
  constructor(engine) { this.e = engine; this.map = new Map(); this.missing = new Set(); }
  load(id) { let a = this.map.get(id); if (!a) { a = { id, tex: null, w: 0, h: 0, users: new Set(), ready: false }; a.promise = this._fetch(a); this.map.set(id, a); } return a.promise; }
  async _fetch(a) {
    let img; const data = isData(a.id), opt = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' };
    try { const r = await fetch(artURL(a.id)); if (!r.ok) throw new Error(r.status); img = await createImageBitmap(await r.blob(), opt); }
    catch (e) { if (!this.missing.has(a.id)) { this.missing.add(a.id); if (!data) console.warn(`[art] missing ${a.id} (${e.message})`); } img = await createImageBitmap(blank(a.id), { premultiplyAlpha: 'none' }); a.placeholder = true; }
    if (a.dead) { img.close?.(); return a; } a.w = img.width; a.h = img.height; a.img = img;
    const t = a.tex = new THREE.Texture(img); Object.assign(t, { flipY: false, premultiplyAlpha: false, colorSpace: data ? THREE.NoColorSpace : THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8, needsUpdate: true }); a.ready = true; return a;
  }
  get(id) { return this.map.get(id); }
  retain(keep) { for (const [id, a] of this.map) if (!keep.has(id) && a.users.size === 0) { a.dead = true; a.tex?.dispose(); a.img?.close?.(); this.map.delete(id); } }
}
