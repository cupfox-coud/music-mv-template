// Letters as distance fields on a grid: how far every point is from the outline (em, minus = inside). Exact. Everything here is a generator that pauses often, so that a set
// can calculate it in the gaps between two frames (await S.run(…)); run(…) does it in one go.
export const run = g => { let r; do r = g.next(); while (!r.done); return r.value; };
/** loops: closed outlines [[x, y], …], nonzero winding. grid nx × ny from (x0, y0), step st. far: distances are only wanted up to there */
export function* fieldRows(loops, nx, ny, x0, y0, st, far = 1e9) {
  let n = 0; for (const l of loops) n += l.length; const F = () => new Float64Array(n), ax = F(), ay = F(), by = F(), dx = F(), dy = F(), il = F(), xl = F(), xh = F(), yl = F(), yh = F(), v = F(), cx = F(), cw = F(), ord = new Int32Array(n), d = new Float32Array(nx * ny), F2 = far * far; let k = 0;
  for (const l of loops) for (let i = 0; i < l.length; i++, k++) { const a = l[i], b = l[(i + 1) % l.length], X = b[0] - a[0], Y = b[1] - a[1]; ax[k] = a[0]; ay[k] = a[1]; by[k] = b[1]; dx[k] = X; dy[k] = Y; il[k] = 1 / (X * X + Y * Y || 1); xl[k] = Math.min(a[0], b[0]); xh[k] = Math.max(a[0], b[0]); yl[k] = Math.min(a[1], b[1]); yh[k] = Math.max(a[1], b[1]); ord[k] = k; }
  for (let j = 0; j < ny; j++) {
    const y = y0 + j * st; let c = 0; for (let i = 0; i < n; i++) { v[i] = y < yl[i] ? yl[i] - y : y > yh[i] ? y - yh[i] : 0; if ((ay[i] > y) !== (by[i] > y)) { const x = ax[i] + (y - ay[i]) / (by[i] - ay[i]) * dx[i]; let q = c++; while (q > 0 && cx[q - 1] > x) { cx[q] = cx[q - 1]; cw[q] = cw[q - 1]; q--; } cx[q] = x; cw[q] = by[i] > ay[i] ? 1 : -1; } }
    for (let i = 1; i < n; i++) { const o = ord[i], w = v[o]; let q = i; while (q > 0 && v[ord[q - 1]] > w) { ord[q] = ord[q - 1]; q--; } ord[q] = o; }      // nearest in height first; hardly changes from row to row
    let near = j ? Math.abs(d[(j - 1) * nx]) : 1e9, wn = 0; k = 0;
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * st; while (k < c && cx[k] <= x) wn += cw[k++]; let m = (near + st) * 1.000001 + 1e-9; m = Math.min(m * m, F2);      // a neighbour can only be one step nearer or farther
      for (let q = 0; q < n; q++) { const s = ord[q], b = v[s], bb = b * b; if (bb >= m) break; const h = x < xl[s] ? xl[s] - x : x > xh[s] ? x - xh[s] : 0; if (h * h + bb >= m) continue; const px = x - ax[s], py = y - ay[s]; let e = (px * dx[s] + py * dy[s]) * il[s]; e = e < 0 ? 0 : e > 1 ? 1 : e; const ex = px - dx[s] * e, ey = py - dy[s] * e, D = ex * ex + ey * ey; if (D < m) m = D; }
      near = Math.sqrt(m); d[j * nx + i] = wn !== 0 ? -near : near;
    }
    yield;
  } return d;
}
/** 1 where the point lies inside the loops */
export function insideGrid(loops, nx, ny, x0, y0, st) {
  const g = new Uint8Array(nx * ny); for (let j = 0; j < ny; j++) { const y = y0 + j * st, xs = []; for (const l of loops) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if ((a[1] > y) !== (b[1] > y)) xs.push([a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]), b[1] > a[1] ? 1 : -1]); } xs.sort((a, b) => a[0] - b[0]); let k = 0, w = 0; for (let i = 0; i < nx; i++) { const x = x0 + i * st; while (k < xs.length && xs[k][0] <= x) w += xs[k++][1]; g[j * nx + i] = w !== 0 ? 1 : 0; } } return g;
}
/** the skin of something blown up inside the outline: u with Δu = -1, height = sqrt(2u) (em) */
export function* swell(d, nx, ny, st, steps = 130) {
  const u = new Float32Array(nx * ny), c = st * st; let n = 0; for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) if (d[j * nx + i] < 0) n++; const L = new Int32Array(n); n = 0; for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const p = j * nx + i; if (d[p] < 0) { L[n++] = p; u[p] = d[p] * d[p] * .5; } }
  for (let it = 0; it < steps; it++) { for (let i = 0; i < n; i++) { const p = L[i]; u[p] += 1.85 * ((u[p - 1] + u[p + 1] + u[p - nx] + u[p + nx] + c) / 4 - u[p]); } if (it % 5 === 4) yield; } return u;
}
/** middle and radius of the widest gap between the strokes of a character: [x, y, r] */
export function widestGap(loops, R = .34, st = .008) { const n = Math.round(R * 2 / st) + 1, d = run(fieldRows(loops, n, n, -R, -R, st)); let b = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[b]) b = i; return [-R + (b % n) * st, -R + Math.floor(b / n) * st, d[b]]; }
