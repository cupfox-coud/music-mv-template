# python tools/art/mask.py ID --hair '#2a2c38:14' [--skin …] [--cloth …] [--skirt …] [--ribbon …] [--box hair=u0,v0,u1,v1]    可选：按颜色做分区蒙版，让头发、衣摆、飘带能随风摆（S.actor 的 sway）
# 每个区写一到几个「颜色:容差」，逗号隔开；--box 限定范围（0..1，从左上角算，可以写多次）。读 .work/art_cut/ID.png，写 ID_mask.png（红绿蓝 = 头发 皮肤 布料）和 ID_mask2.png（红绿 = 裙摆 飘带），再跑一遍 prep.py ID；场景里写 masks: true
# 颜色相近的区会互相串，看一眼 .work/mask_ID.jpg 再用。需要：pip install numpy opencv-python
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from pyconf import *
import argparse, numpy as np, cv2
P = argparse.ArgumentParser(); P.add_argument('id'); K = ['hair', 'skin', 'cloth', 'skirt', 'ribbon']; [P.add_argument('--' + k) for k in K]; P.add_argument('--box', action='append', default=[]); A = P.parse_args()
im = cv2.imdecode(np.fromfile(os.path.join(CUT, A.id + '.png'), np.uint8), cv2.IMREAD_UNCHANGED).astype(np.float32) / 255; a = im[..., 3]; rgb = im[..., :3].copy(); h, w = a.shape; lab = cv2.cvtColor(cv2.GaussianBlur(rgb, (0, 0), 1.5), cv2.COLOR_BGR2LAB); box = dict(b.split('=') for b in A.box); M = []
for k in K:
    m = np.zeros((h, w), np.float32)
    for q in (getattr(A, k) or '').split(','):
        if not q: continue
        c, _, tol = q.partition(':'); tol = float(tol or 14); v = np.array([[[int(c[i:i + 2], 16) / 255 for i in (5, 3, 1)]]], np.float32); d = np.linalg.norm(lab - cv2.cvtColor(v, cv2.COLOR_BGR2LAB), axis=2); m = np.maximum(m, np.clip(1.5 - d / tol, 0, 1))
    if k in box: x0, y0, x1, y1 = [float(v) for v in box[k].split(',')]; b = np.zeros_like(m); b[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)] = 1; m *= cv2.GaussianBlur(b, (0, 0), max(h, w) / 90)
    M.append(guided(rgb, cv2.medianBlur((m * 255).astype(np.uint8), 7).astype(np.float32) / 255, 7, 3e-4).clip(0, 1) * a)
s = np.maximum(sum(M), 1); M = [m / s for m in M]; wr = lambda n, c: cv2.imencode('.png', (np.dstack(c) * 255 + .5).astype(np.uint8))[1].tofile(os.path.join(CUT, A.id + n)); wr('_mask.png', M[2::-1]); wr('_mask2.png', [np.zeros_like(a), M[4], M[3]])
z = 900 / h; pic = np.hstack([rgb * a[..., None] + .5 * (1 - a[..., None]), np.dstack(M[2::-1]), np.dstack([np.zeros_like(a), M[4], M[3]])]); cv2.imencode('.jpg', (cv2.resize(pic, None, fx=z, fy=z, interpolation=cv2.INTER_AREA) * 255).astype(np.uint8))[1].tofile(os.path.join(WORK, f'mask_{A.id}.jpg')); print(' '.join(f'{k} {float(m.mean()):.3f}' for k, m in zip(K, M)))
