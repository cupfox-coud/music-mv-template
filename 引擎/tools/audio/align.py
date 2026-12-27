# python tools/audio/align.py [歌词文件] [--audio .work/audio/vocals.wav] [--out .work/audio/align.json]    逐字强制对齐：每个字从第几秒开始唱。先跑 sep.py 得到人声
# 歌词文件默认 assets/lyrics.txt，一行一句：  开始秒 结束秒 字:读音 字:读音 …    假名不用写读音；汉字写成 夜:よる（日文）或 夜:ye（中文拼音，不带声调）；英文 Call:コール 或 hello:hello；/ = 显示时空一格；# 后面是注释
# 开始/结束只要大概对（前后多留 0.3 秒没关系，别把上一句的尾巴包进来）。每行第二个数是把握：0 最好，越负越没底，低于 -2.5 的要自己听一遍
# 需要：pip install torch torchaudio transformers soundfile。模型约 1.2 GB，第一次运行自动下载；它的许可是 CC BY-NC 4.0（不能商用），商用请换别的对齐办法
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from pyconf import *
import argparse, json, re, numpy as np, torch, torchaudio, soundfile as sf
from transformers import Wav2Vec2ForCTC
sys.stdout.reconfigure(encoding='utf8')
P = argparse.ArgumentParser(); P.add_argument('lyrics', nargs='?', default=os.path.join(ROOT, 'assets', 'lyrics.txt')); P.add_argument('--audio', default=os.path.join(AUDIO, 'vocals.wav')); P.add_argument('--out', default=os.path.join(AUDIO, 'align.json')); A = P.parse_args()
M = conf('ALIGN_MODEL', 'alignModel', 'MahmoudAshraf/mms-300m-1130-forced-aligner'); GPU = 'cuda' if torch.cuda.is_available() else 'cpu'
L = []
for n, l in enumerate(open(A.lyrics, encoding='utf-8-sig'), 1):
    l = l.split('#')[0].strip()
    if not l: continue
    m = re.match(r'([\d.]+)\s+([\d.]+)\s+(.+)$', l)
    if not m: raise SystemExit(f'{A.lyrics} 第 {n} 行看不懂：{l}')
    L.append((float(m[1]), float(m[2]), re.sub(r'\s+', ' ', m[3].strip())))
B = dict(zip('あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉ', 'a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa o n ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po a i u e o'.split()))
Y = {'きゃ':'kya','きゅ':'kyu','きょ':'kyo','しゃ':'sha','しゅ':'shu','しょ':'sho','ちゃ':'cha','ちゅ':'chu','ちょ':'cho','じゃ':'ja','じゅ':'ju','じょ':'jo','ふぇ':'fe','ゔぃ':'vi','うぉ':'wo'}
hira = lambda s: ''.join(chr(ord(c) - 96) if 'ァ' <= c <= 'ヴ' else c for c in s)
def morae(r):
    if re.fullmatch(r"[a-z']+", r): return [r]
    r = hira(r); o = []; i = 0
    if any(c not in B and c not in 'っー' and r[k:k+2] not in Y and r[k-1:k+1] not in Y for k, c in enumerate(r)): raise SystemExit(f'「{r}」没有读音：汉字要写成 字:よみ（日文）或 字:pinyin（中文，不带声调）')
    while i < len(r):
        if r[i:i+2] in Y: o.append(Y[r[i:i+2]]); i += 2; continue
        c = r[i]; o.append({'っ': '*q', 'ー': '*-'}.get(c) or B[c]); i += 1
    return o
from huggingface_hub import hf_hub_download
V = json.load(open(os.path.join(M, 'vocab.json') if os.path.isdir(M) else hf_hub_download(M, 'vocab.json'))); m = Wav2Vec2ForCTC.from_pretrained(M, torch_dtype=torch.float32).to(GPU).eval(); x, sr = sf.read(A.audio, dtype='float32', always_2d=True); w = torchaudio.functional.resample(torch.from_numpy(x.mean(1).copy())[None], sr, 16000)[0]
STAR = 31; out = []; txt = []
def emis(a, b):
    s = w[int(a * 16000):int(b * 16000)]; s = (s - s.mean()) / (s.std() + 1e-6)
    with torch.no_grad(): e = torch.log_softmax(m(s[None].to(GPU)).logits[0].float(), -1).cpu()
    return torch.cat([e, torch.zeros(len(e), 1)], 1), (b - a) / len(e)
for (t0, t1, s) in L:
    a, b = max(0, t0 - .30), t1 + .12; e, dt = emis(a, b); units = []; seq = [STAR]; own = [None]
    for q in s.split(' '):
        if q == '/': units.append({'c': '/', 'm': []}); continue      # 显示时的空格，不唱
        d, _, r = q.partition(':'); ms = morae(r.lower() or d.lower()); u = {'c': d, 'm': []}; units.append(u)
        for x_ in ms:
            k = {'r': x_, 't': None, 'e': None}; u['m'].append(k)
            if x_[0] != '*': 
                for c in x_: seq.append(V[c]); own.append(k)
    seq.append(STAR); own.append(None)
    al, sc = torchaudio.functional.forced_align(e[None], torch.tensor([seq]), blank=0); sp = torchaudio.functional.merge_tokens(al[0], sc[0], blank=0)
    assert len(sp) == len(seq), (len(sp), len(seq)); score = []
    for k, q in zip(own, sp):
        if k is None: continue
        if k['t'] is None: k['t'] = a + q.start * dt
        k['e'] = a + q.end * dt; score.append(q.score)
    flat = [k for u in units for k in u['m']]
    for i, k in enumerate(flat):
        if k['t'] is None: p = flat[i - 1]; n = next((z for z in flat[i + 1:] if z['t'] is not None), None); k['t'] = (p['e'] + (n['t'] if n else p['e'] + .15)) / 2 if n else p['e']; k['e'] = n['t'] if n else k['t'] + .1
    sung = [u for u in units if u['m']]
    for u in sung: u['t'] = round(u['m'][0]['t'], 3); u['e'] = round(u['m'][-1]['e'], 3)
    out.append({'t0': t0, 't1': t1, 'score': round(float(np.mean(score)), 3), 'units': [{'c': u['c'], 't': u['t'], 'e': u['e'], 'm': [[k['r'], round(k['t'], 3)] for k in u['m']]} if u['m'] else {'c': '/'} for u in units]})
    txt.append(f"{t0:7.2f} {np.mean(score):.2f}  " + ' '.join(f"{u['c']}{u['t']:.2f}" for u in sung) + ('' if np.mean(score) > -2.5 else '   <- 把握不大，听一遍再用'))
os.makedirs(os.path.dirname(os.path.abspath(A.out)), exist_ok=True); json.dump(out, open(A.out, 'w', encoding='utf8'), ensure_ascii=False); print('\n'.join(txt)); print('->', A.out, '\n下一步：node tools/audio/make_lyrics.mjs --align', A.out)
