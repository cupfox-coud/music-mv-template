// The cue sheet. Every time in the source is SONG time. The recording is silent for its first 2.4 seconds, so the film begins at START (picture 0 = START = the first note) and ends at DURATION: film time = song time - START.
// Scenes [id, file, start, end] follow each other without a gap; a cut in TRANS is played out between two scenes by a small set of its own. A0 lies before START: it is the picture of the start screen and never part of the film.
export const START = 2.40, DURATION = 174.64;
const row = (end, ...a) => a.map(([id, file, start], i) => [id, file, start, a[i + 1]?.[2] ?? end]);
export const SCENES = row(174.64,
  ['A0', 'a', 0], ['A1', 'a', 2.40], ['A2', 'a', 7.25], ['A3', 'a', 9.65], ['A4', 'a', 12.05], ['A5', 'a', 14.45],
  ['B1', 'b', 16.85], ['B2', 'b', 19.40], ['B3', 'b', 21.80], ['B4', 'b', 24.15],
  ['C1', 'c', 26.35], ['C2', 'c', 28.50], ['C3', 'c', 31.15], ['C4', 'c', 33.30],
  ['D1', 'd', 36.05], ['D2', 'd', 38.45], ['D3', 'd', 40.85], ['D4', 'd', 43.05],
  ['E1', 'e1', 45.55], ['E2', 'e1', 47.45], ['E3', 'e1', 50.05], ['E4', 'e1', 52.25], ['E5', 'e2', 54.65], ['E6', 'e2', 59.45],
  ['F1', 'f', 64.82], ['F2', 'f', 69.65],
  ['G1', 'g1', 74.45], ['G2', 'g1', 76.95], ['G3', 'g1', 79.35], ['G4', 'g2', 81.75], ['G5', 'g2', 83.93], ['G6', 'g2', 86.02], ['G7', 'g3', 88.85], ['G8', 'g3', 90.80],
  ['H1', 'h', 93.65], ['H2', 'h', 98.45], ['H3', 'h', 103.25], ['H4', 'h', 108.05],
  ['I1', 'i1', 112.70], ['I2', 'i1', 114.65], ['I3', 'i1', 117.20], ['I4', 'i2', 119.45], ['I5', 'i2', 122.05], ['I6', 'i2', 126.85],
  ['J1', 'j1', 132.00], ['J2', 'j1', 133.85], ['J3', 'j1', 136.40], ['J4', 'j1', 138.65], ['J5', 'j2', 141.25], ['J6', 'j2', 146.05],
  ['K1', 'k1', 151.25], ['K2', 'k1', 153.65], ['K3', 'k1', 156.10], ['K4', 'k1', 158.15], ['K5', 'k2', 160.65], ['K6', 'k2', 165.45], ['K7', 'k3', 169.85], ['K8', 'k3', 172.42]);
/** [from, to, kind, seconds before the cut, seconds after it, options] */
export const TRANS = [
  ['B1', 'B2', 'tear', .14, .29, { ang: -.10, y: 40, rag: 54 }], ['B2', 'B3', 'curl', .16, .24, { ang: -.59, r: 150 }], ['B3', 'B4', 'iris', .11, .32, { x: 0, y: -90, colors: ['#E83322', '#F6EFE6', '#E07A95'] }],
  ['B4', 'C1', 'split', 0, .15, { ang: 1.50, x: -150, slide: 300, line: false, edge: '#F6EFE6', dim: 0 }], ['C2', 'C3', 'dive', .26, .04, { x: 0, y: 0, s0: .06, shape: 'soft', roll: .3 }],
  ['D2', 'D3', 'slash', .05, .12, { ang: -.05, n: 2, color: '#E83322' }],
  ['D4', 'E1', 'shatter', .10, .36, { x: 60, y: -20, n: 46, edge: '#F6EFE6' }], ['E3', 'E4', 'melt', .115, .14, { tint: '#F6EFE6' }],
  ['E4', 'E5', 'split', .10, .42, { ang: 1.547, x: 244, line: false, edge: '#A81E2B' }],
  ['I6', 'J1', 'shatter', .015, .34, { x: 20, y: -60, n: 64, edge: '#F6EFE6', out: 5600, g: 600, hold: .012 }],
  ['J3', 'J4', 'melt', .06, .11, { tint: '#F6EFE6' }],
  ['G3', 'G4', 'ink', .10, .12, { x: 40, y: 40, color: '#0B0710' }], ['G4', 'G5', 'crumple', .02, .26, { x: 1100, y: 420, back: '#EDE4D8', ease: p => p < .27 ? 0 : p < .52 ? (p - .27) * 2 : .5 + (p - .52) / .96 }], ['G5', 'G6', 'whip', .15, .12, { dy: -1, turns: 0 }], ['G8', 'H1', 'iris', .005, .24, { x: 0, y: -20, colors: ['#000000'], ease: p => p < .22 ? 0 : ((p - .22) / .78) ** 1.5 }],
  ['I1', 'I2', 'ink', .04, .30, { x: 0, y: -60, color: '#cbc3bb' }], ['I5', 'I6', 'cards', .14, .24, { cols: 6, rows: 4, x: -500, y: -200, edge: '#2a2627' }],
  ['E6', 'F1', 'iris', .07, .03, { x: 0, y: 0, colors: ['#C2202D'], ease: p => [.012, .035, .09, .20, .46, .82][Math.min(5, Math.floor(p * 6 + .01))] }],
  ['J4', 'J5', 'iris', .05, .24, { x: -325, y: -4, colors: ['#0B0710', '#F6EFE6', '#A81E2B'] }], ['J5', 'J6', 'shatter', .02, .30, { x: 10, y: -10, n: 110, edge: '#4a3f46', out: 2100, hold: .02 }], ['K5', 'K6', 'dive', .045, .125, { x: 368, y: -92, s0: .03 }],
  ['K2', 'K3', 'iris', .04, .15, { x: -80, y: -35, colors: ['#E83322'] }],
  ['G1', 'G2', 'dive', .17, .05, { x: 34, y: -170, s0: .05, shape: 'soft', roll: .25 }],
];
export const TIME = Object.fromEntries(SCENES.map(([id, file, start, end]) => [id, { start, end, file }]));
