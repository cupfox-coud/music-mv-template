# python tools/art/prep.py [--src 文件夹] [--sheet] ID …    抠好的图 -> 引擎要的几张图（assets/art）。不写 ID 就处理 .work/art_cut 里的全部
#   ID.png 颜色（透明处填了邻近颜色）   ID_n.png 红绿 = 法线，蓝 = 深度   ID_m.png / ID_s.png 分区蒙版（有 ID_mask.png / ID_mask2.png 时才有）   --sheet 另存一张对照图 .work/prep_sheet.jpg
# 需要：pip install torch transformers opencv-python numpy。深度模型默认 Depth-Anything-V2-Small（Apache 2.0，约 100 MB，自动下载）；
# 想要更细的深度，把 DEPTH_MODEL 设成 depth-anything/Depth-Anything-V2-Large-hf 或本地文件夹（Large 是 CC BY-NC 4.0，不能商用）
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from pyconf import *
import glob, numpy as np, cv2, torch, time
from transformers import AutoModelForDepthEstimation
A = sys.argv[1:]; src = CUT
if '--src' in A: i = A.index('--src'); src = os.path.abspath(A[i + 1]); del A[i:i + 2]
sheet = '--sheet' in A; A = [a for a in A if a != '--sheet']; OUT = ART; os.makedirs(OUT, exist_ok=True); GPU = 'cuda' if torch.cuda.is_available() else 'cpu'; FT = torch.float16 if GPU == 'cuda' else torch.float32
rd = lambda p: cv2.imdecode(np.fromfile(p, np.uint8), cv2.IMREAD_UNCHANGED); wr = lambda p, im: cv2.imencode('.png', im, [cv2.IMWRITE_PNG_COMPRESSION, 6])[1].tofile(p)
ids = A or sorted(os.path.basename(p)[:-4] for p in glob.glob(os.path.join(src, '*.png')) if '_mask' not in p)
m = AutoModelForDepthEstimation.from_pretrained(conf('DEPTH_MODEL', 'depthModel', 'depth-anything/Depth-Anything-V2-Small-hf'), torch_dtype=FT).to(GPU).eval()
def pushpull(rgb, a):      # 透明处填上最近的颜色，缩小时边缘才不会发黑
    P = [(rgb * a[..., None], a)]
    while min(P[-1][1].shape) > 2: c, w = P[-1]; h, k = (c.shape[0] + 1) // 2, (c.shape[1] + 1) // 2; P.append((cv2.resize(c, (k, h), interpolation=cv2.INTER_AREA), cv2.resize(w, (k, h), interpolation=cv2.INTER_AREA)))
    f = P[-1][0] / np.maximum(P[-1][1], 1e-4)[..., None]
    for c, w in reversed(P[:-1]): up = cv2.resize(f, (c.shape[1], c.shape[0]), interpolation=cv2.INTER_LINEAR); k = np.clip(w * 1.02, 0, 1)[..., None]; f = np.where(w[..., None] > 1e-3, c / np.maximum(w, 1e-3)[..., None], 0) * k + up * (1 - k)
    return f
def depth(rgb, a):
    h, w = a.shape; bg = rgb * a[..., None] + .62 * (1 - a[..., None]); s = 896 / max(h, w); H, W = [int(round(q * s / 14)) * 14 for q in (h, w)]; x = cv2.resize(bg, (W, H), interpolation=cv2.INTER_AREA); x = (x - [.485, .456, .406]) / [.229, .224, .225]; x = torch.from_numpy(x.transpose(2, 0, 1)[None].astype(np.float32)).to(GPU, FT)
    with torch.no_grad(): d = (m(pixel_values=x).predicted_depth[0] + m(pixel_values=x.flip(3)).predicted_depth[0].flip(1)).float().cpu().numpy() / 2
    d = cv2.resize(d, (w, h), interpolation=cv2.INTER_CUBIC); k = a > .5; lo, hi = np.percentile(d[k], [1.5, 99.5]); return np.clip((d - lo) / (hi - lo + 1e-6), 0, 1)
small = lambda x: cv2.resize(x, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA) if max(x.shape[:2]) > 1800 else x      # 大图的法线和蒙版存一半尺寸
t = time.time(); cells = []
for q in ids:
    p = os.path.join(src, q + '.png'); im = rd(p); h, w = im.shape[:2]; im = im if im.shape[2] == 4 else np.dstack([im, np.full((h, w), 255, np.uint8)]); f = im.astype(np.float32) / 255; rgb = f[..., 2::-1].copy(); a = f[..., 3]; full = a.min() > .98
    fill = rgb if full else pushpull(rgb, a); col = rgb if full else np.where(a[..., None] > .6, rgb, fill); g = cv2.cvtColor(col.astype(np.float32), cv2.COLOR_RGB2GRAY)
    d = depth(rgb, a); d = guided(col.astype(np.float32), d.astype(np.float32), 9, 4e-4); d0 = d if full else pushpull(d[..., None].repeat(3, 2), (a > .9).astype(np.float32))[..., 0]
    U = min(h, w); rel = .34 * U; big = cv2.GaussianBlur(d0, (0, 0), U / 260); det = cv2.GaussianBlur(g, (0, 0), U / 700) - cv2.GaussianBlur(g, (0, 0), U / 60); det = np.clip(det, -.12, .12); hgt = big * rel + det * U * .012
    gx = cv2.Sobel(hgt, cv2.CV_32F, 1, 0, ksize=5, scale=1 / 128); gy = cv2.Sobel(hgt, cv2.CV_32F, 0, 1, ksize=5, scale=1 / 128); lim = 2.2; r = np.hypot(gx, gy); k = np.where(r > 1e-6, lim * np.tanh(r / lim) / np.maximum(r, 1e-6), 1); gx *= k; gy *= k; n = 1 / np.sqrt(gx * gx + gy * gy + 1); nx, ny = -gx * n, gy * n
    N = np.dstack([d0, ny * .5 + .5, nx * .5 + .5]); wr(os.path.join(OUT, q + '_n.png'), (small(np.clip(N, 0, 1).astype(np.float32)) * 255 + .5).astype(np.uint8))
    wr(os.path.join(OUT, q + '.png'), np.dstack([(np.clip(col[..., ::-1], 0, 1) * 255 + .5).astype(np.uint8), (a * 255 + .5).astype(np.uint8)]))
    for x_, y_ in (('_mask', '_m'), ('_mask2', '_s')):
        mp = os.path.join(src, q + x_ + '.png')
        if os.path.exists(mp): M = rd(mp)[..., :3].astype(np.float32) / 255; M = np.dstack([np.clip((guided(col.astype(np.float32), M[..., i].copy(), 5, 2e-4) - .12) / .76, 0, 1) for i in range(3)]); wr(os.path.join(OUT, q + y_ + '.png'), (small(M.astype(np.float32)) * 255 + .5).astype(np.uint8))
    if sheet: s = 300 / h; c = cv2.resize(np.dstack([rgb[..., ::-1] * a[..., None] + .45 * (1 - a[..., None])]), None, fx=s, fy=s, interpolation=cv2.INTER_AREA); e = cv2.resize(N, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) * cv2.resize(a, None, fx=s, fy=s)[..., None]; cells.append(np.hstack([c, e]))
    print(q, w, 'x', h, 'full' if full else '', flush=True)
if sheet:
    rows = []; row = []; x = 0
    for c in cells:
        if x + c.shape[1] > 2300: rows.append(np.hstack(row)); row = []; x = 0
        row.append(c); x += c.shape[1]
    rows.append(np.hstack(row)); W = max(r.shape[1] for r in rows); im = np.vstack([np.pad(r, ((0, 4), (0, W - r.shape[1]), (0, 0))) for r in rows]); cv2.imencode('.jpg', (np.clip(im, 0, 1) * 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 72])[1].tofile(os.path.join(WORK, 'prep_sheet.jpg'))
print('用了', round(time.time() - t, 1), '秒')
