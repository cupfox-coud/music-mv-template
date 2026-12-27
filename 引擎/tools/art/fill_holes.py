# python tools/art/fill_holes.py <抠好的.png> <原图.png> [x,y …] [small=面积 box=x0,y0,x1,y1]    补洞：人物身上和背景同色的地方会被一起抠掉，这里从原图补回来。x,y = 每个洞里的一点（抠好的图上的像素）；small = 框内小于这个面积的封闭洞全补；发丝间真正的空隙会留着。结果存成 <抠好的>.new.png
# 需要：pip install numpy pillow scipy
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
cut, raw = sys.argv[1:3]; A = np.array(Image.open(cut).convert('RGBA')).astype(np.float32); h, w = A.shape[:2]; R = np.array(Image.open(raw).convert('RGB').resize((w, h), Image.LANCZOS)).astype(np.float32)
a = A[..., 3] / 255; lab, n = nd.label(a < .62); out = set(np.unique(np.concatenate([lab[0], lab[:, 0], lab[:, -1]])).tolist()); pick = set(); o = dict(p.split('=') for p in sys.argv[3:] if '=' in p)
for p in sys.argv[3:]:
    if '=' in p: continue
    x, y = map(int, p.split(',')); q = lab[max(0, y - 14):y + 15, max(0, x - 14):x + 15]; pick |= {int(k) for k in np.unique(q) if k and int(k) not in out}
if 'small' in o:
    x0, y0, x1, y1 = map(int, o.get('box', f'0,0,{w},{h}').split(',')); ar = np.bincount(lab.ravel(), minlength=n + 1); c = nd.center_of_mass(np.ones_like(lab), lab, range(1, n + 1)); pick |= {i for i, (y, x) in enumerate(c, 1) if i not in out and ar[i] < float(o['small']) and x0 <= x <= x1 and y0 <= y <= y1}
hole = np.isin(lab, list(pick)); k = nd.binary_dilation(hole, iterations=3).astype(np.float32); g = np.maximum(nd.gaussian_filter(k, 1.0), k); A[..., :3] = np.where((g > a)[..., None], R, A[..., :3]); A[..., 3] = np.maximum(a, g) * 255
Image.fromarray(A.clip(0, 255).astype(np.uint8)).save(cut + '.new.png'); print(f'补了 {len(pick)} 个洞，{int(hole.sum())} 个像素')
