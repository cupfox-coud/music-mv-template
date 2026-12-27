# Python 工具共用的本机设置：环境变量 > tools/local.json > 默认值。模型可以写本地文件夹，也可以写 HuggingFace 上的名字（会自动下载）
import json, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_f = os.path.join(ROOT, 'tools', 'local.json'); _l = json.load(open(_f, encoding='utf8')) if os.path.exists(_f) else {}
def conf(env, key, default=None): return os.environ.get(env) or _l.get(key) or default
WORK = os.path.join(ROOT, conf('MV_WORK', 'work', '.work')); FFMPEG = conf('FFMPEG', 'ffmpeg', 'ffmpeg')
_s = open(os.path.join(ROOT, 'src', 'song.config.js'), encoding='utf8').read()
def song(key): return re.search(r"^\s*%s:\s*'([^']*)'" % key, _s, re.M).group(1)
SONG = os.path.join(ROOT, song('audio')); ART = os.path.join(ROOT, song('art')); AUDIO = os.path.join(WORK, 'audio')
RAW, CUT = os.path.join(WORK, 'art_raw'), os.path.join(WORK, 'art_cut')      # 生图原图 / 抠好的图
def guided(guide, src, r, eps):
    """导向滤波：让 src 的边贴着 guide（彩色，0..1）里的线"""
    import cv2, numpy as np
    g = cv2.cvtColor(guide.astype(np.float32), cv2.COLOR_BGR2GRAY); g = g if src.ndim == 2 else np.dstack([g] * src.shape[2]); src = src.astype(np.float32); b = lambda x: cv2.blur(x, (2 * r + 1, 2 * r + 1)); mg, ms = b(g), b(src); k = (b(g * src) - mg * ms) / (b(g * g) - mg * mg + eps); return b(k) * g + b(ms - k * mg)
