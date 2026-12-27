// 几个声音工具共用：用 ffmpeg 解码，快速傅里叶变换
import { spawnSync } from 'node:child_process'; import { FFMPEG } from '../config.mjs';
/** 文件 -> 单声道浮点采样 */
export function pcm(file, sr) { const r = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 }); if (r.error) throw new Error(`ffmpeg 没有运行起来：${r.error.message}`); if (r.status) throw new Error(String(r.stderr)); const b = r.stdout; return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))); }
/** 原地 FFT，长度必须是 2 的幂；inv 为反变换 */
export function fft(re, im, inv = false) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = (inv ? 2 : -2) * Math.PI / len, h = len >> 1, C = new Float64Array(h), S = new Float64Array(h); for (let k = 0; k < h; k++) { C[k] = Math.cos(a * k); S[k] = Math.sin(a * k); } for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) { const p = i + k, q = p + h, x = re[q] * C[k] - im[q] * S[k], y = re[q] * S[k] + im[q] * C[k]; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** b 比 a 早多少个采样最像，以及相似度 0..1（互相关的最高点） */
export function lag(a, b) { let n = 1; while (n < a.length + b.length) n <<= 1; const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n); ar.set(a); br.set(b); fft(ar, ai); fft(br, bi); for (let i = 0; i < n; i++) { const x = ar[i] * br[i] + ai[i] * bi[i], y = ai[i] * br[i] - ar[i] * bi[i]; ar[i] = x; ai[i] = y; } fft(ar, ai, true); let k = 0; for (let i = 0; i < n; i++) if (ar[i] > ar[k]) k = i; const e = v => v.reduce((s, x) => s + x * x, 0); return [k > n / 2 ? k - n : k, ar[k] / Math.sqrt(e(a) * e(b) || 1)]; }
