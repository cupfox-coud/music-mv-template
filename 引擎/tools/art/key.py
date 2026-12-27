# python tools/art/key.py [--sheet] [--full ID,ID] [--src 文件夹] [--upscale 模型文件] ID …    纯蓝底的生图 -> 放大两倍、抠干净、去掉边缘的蓝：.work/art_raw/ID.png -> .work/art_cut/ID.png
# 生图时要求：背景是平涂的纯蓝 #0000FF，人物身上不要出现纯蓝，四边留空。--full 列出的是不抠的整幅画面。名字写成 P01-3（第 3 张候选）会存成 P01，加 --keep 保留原名
# 需要：pip install numpy opencv-python。放大默认用普通插值；线条画想更锐利，另装 torch spandrel，用 --upscale 或环境变量 UPSCALE_MODEL 指定放大模型（例如 2x-AnimeSharpV4_RCAN.safetensors）
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from pyconf import *
import numpy as np, cv2, time
A = sys.argv[1:]; sheet = '--sheet' in A; keep_name = '--keep' in A; A = [a for a in A if a not in ('--sheet', '--keep')]; full = set()
def opt(k, d=None):
    if k not in A: return d
    i = A.index(k); v = A[i + 1]; del A[i:i + 2]; return v
full = set((opt('--full') or '').split(',')) - {''}; IN, OUT = os.path.abspath(opt('--src', RAW)), CUT; os.makedirs(OUT, exist_ok=True); MD = opt('--upscale', conf('UPSCALE_MODEL', 'upscaleModel'))
rd = lambda p: cv2.imdecode(np.fromfile(p, np.uint8), cv2.IMREAD_COLOR); wr = lambda p, im: cv2.imencode('.png', im, [cv2.IMWRITE_PNG_COMPRESSION, 4])[1].tofile(p)
net = None
if MD:
    import torch; from spandrel import ModelLoader; GPU = 'cuda' if torch.cuda.is_available() else 'cpu'; net = ModelLoader().load_from_file(MD).to(GPU).eval()
def up(im, tile=512, pad=24):
    if net is None: return (cv2.resize(im, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC) / 255.).clip(0, 1).astype(np.float32)
    x = torch.from_numpy(im[..., ::-1].copy()).permute(2, 0, 1)[None].float().div(255).to(GPU); h, w = x.shape[2:]; out = torch.zeros(1, 3, h * 2, w * 2)
    for y in range(0, h, tile):
        for z in range(0, w, tile):
            a, b, c, d = max(0, y - pad), min(h, y + tile + pad), max(0, z - pad), min(w, z + tile + pad)
            with torch.no_grad(): q = net(x[:, :, a:b, c:d]).float().cpu()
            y1, z1 = min(h, y + tile), min(w, z + tile); out[:, :, y * 2:y1 * 2, z * 2:z1 * 2] = q[:, :, (y - a) * 2:(y1 - a) * 2, (z - c) * 2:(z1 - c) * 2]
    return (out[0].permute(1, 2, 0).numpy()[..., ::-1].clip(0, 1)).astype(np.float32)
t = time.time(); cells = []
for q in A:
    im = rd(os.path.join(IN, q + '.png')); big = up(im); b, g, r = big[..., 0], big[..., 1], big[..., 2]; name = q.split('-')[0] if '-' in q and not keep_name else q
    if q in full: rgb, a = big, np.ones(b.shape, np.float32)
    else:
        k = b - np.maximum(r, g); edge = np.concatenate([k[:6].ravel(), k[-6:].ravel(), k[:, :6].ravel(), k[:, -6:].ravel()]); bg = float(np.median(edge[edge > .6])) if (edge > .6).any() else 1.
        lo = .30; a = 1 - np.clip((k - lo) / (bg * .93 - lo), 0, 1)                     # 比人物身上任何地方都多出来的蓝 = 背景的份量
        # 去掉边缘沾上的蓝
        BG = np.median(big[k > bg * .9].reshape(-1, 3), axis=0) if (k > bg * .9).any() else np.array([1, 0, 0], np.float32); F = (big - (1 - a[..., None]) * BG) / np.maximum(a[..., None], .08); F = np.clip(F, 0, 1)
        near = (cv2.dilate((a < .97).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0) | ((k > .14) & (cv2.dilate((k > .6).astype(np.uint8), np.ones((45, 45), np.uint8)) > 0)); lim = np.maximum(F[..., 1], F[..., 2]) + .05; F[..., 0] = np.where(near, np.minimum(F[..., 0], lim), F[..., 0])
        a = np.clip((a - .04) / .92, 0, 1); n, lab, st, _ = cv2.connectedComponentsWithStats((a > .25).astype(np.uint8), connectivity=8); keep = np.zeros(n, bool)      # 去掉零星的碎点
        for i in range(1, n): keep[i] = st[i, cv2.CC_STAT_AREA] > 260
        a = np.where(keep[lab] | (cv2.dilate(keep[lab].astype(np.uint8), np.ones((3, 3), np.uint8)) > 0), a, 0); rgb = F
        ys, xs = np.where(a > .02); m = 6; H, W = a.shape; y0, y1, x0, x1 = max(0, ys.min() - m), min(H, ys.max() + m), max(0, xs.min() - m), min(W, xs.max() + m)
        if y1 > H - 14: y1 = H - 2
        rgb, a = rgb[y0:y1, x0:x1], a[y0:y1, x0:x1]
    h, w = a.shape; s = min(1, 2600 / w, 2300 / h) if q not in full else min(1, 2880 / w)
    if s < 1: p = cv2.resize(np.dstack([rgb * a[..., None], a]), (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA); a = p[..., 3]; rgb = np.where(a[..., None] > 1e-3, p[..., :3] / np.maximum(a[..., None], 1e-3), 0)
    wr(os.path.join(OUT, name + '.png'), (np.dstack([rgb, a]).clip(0, 1) * 255 + .5).astype(np.uint8)); print(q, '->', name, a.shape[1], 'x', a.shape[0], 'solid %.2f' % float((a > .98).mean()), flush=True)
    if sheet: z = 420 / a.shape[0]; c = [cv2.resize((rgb * a[..., None] + np.array(B, np.float32) * (1 - a[..., None])).astype(np.float32), None, fx=z, fy=z, interpolation=cv2.INTER_AREA) for B in ([.9, .94, .97], [.13, .2, .91])]; cells += c
if sheet:
    rows, row, x = [], [], 0
    for c in cells:
        if x + c.shape[1] > 2200: rows.append(np.hstack(row)); row, x = [], 0
        row.append(c); x += c.shape[1]
    rows.append(np.hstack(row)); W = max(r.shape[1] for r in rows); im = np.vstack([np.pad(r, ((0, 4), (0, W - r.shape[1]), (0, 0))) for r in rows]); cv2.imencode('.jpg', (im * 255).clip(0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 78])[1].tofile(os.path.join(WORK, 'key_sheet.jpg'))
print('用了', round(time.time() - t, 1), '秒')
