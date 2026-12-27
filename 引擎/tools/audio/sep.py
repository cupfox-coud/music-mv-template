# python tools/audio/sep.py [歌曲文件]    把歌分成人声和伴奏（两个 MDX-Net 模型取平均）-> .work/audio/mix.wav vocals.wav inst.wav。不写文件就用 song.config.js 里的 audio
# 需要：pip install torch numpy soundfile onnxruntime（有 N 卡装 onnxruntime-gpu）。两个模型各约 67 MB，下载到 .work/models：
#   https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR-MDX-NET-Voc_FT.onnx
#   https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/Kim_Vocal_2.onnx
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from pyconf import *
import subprocess, time, numpy as np, torch, onnxruntime as ort, soundfile as sf
src = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else SONG; out = AUDIO; os.makedirs(out, exist_ok=True); wav = os.path.join(out, 'mix.wav'); M = conf('MDX_MODELS', 'mdxModels', os.path.join(WORK, 'models'))
subprocess.run([FFMPEG, '-v', 'error', '-y', '-i', src, '-ac', '2', '-ar', '44100', wav], check=True)
x, sr = sf.read(wav, dtype='float32'); x = torch.from_numpy(x.T.copy()); assert sr == 44100
def run(path, nfft, comp, dimf=3072, hop=1024, dimt=256, ov=0.5):
    s = ort.InferenceSession(path, providers=['CUDAExecutionProvider', 'CPUExecutionProvider']); print(os.path.basename(path), s.get_providers()[0], s.get_inputs()[0].shape, flush=True); nm = s.get_inputs()[0].name; dimf = s.get_inputs()[0].shape[2] if isinstance(s.get_inputs()[0].shape[2], int) else dimf
    win = torch.hann_window(nfft); chunk = hop * (dimt - 1); trim = nfft // 2; gen = chunk - 2 * trim; n = x.shape[1]; step = int(gen * (1 - ov)); nb = nfft // 2 + 1
    pad = torch.zeros(2, n + 2 * trim + 2 * chunk); pad[:, trim + gen:trim + gen + n] = x; acc = torch.zeros_like(pad); wt = torch.zeros(pad.shape[1]); w = torch.hann_window(gen + 2)[1:-1]; pos = 0
    while pos + chunk <= pad.shape[1]:
        c = pad[:, pos:pos + chunk]; z = torch.stft(c, nfft, hop, window=win, center=True, return_complex=True); z = torch.view_as_real(z).permute(0, 3, 1, 2).reshape(1, 4, nb, dimt)[:, :, :dimf]
        y = 0
        for sg in (1, -1): y = y + sg * torch.from_numpy(s.run(None, {nm: (z * sg).numpy()})[0])
        y = y / 2; f = torch.zeros(1, 4, nb, dimt); f[:, :, :dimf] = y; f = f.reshape(2, 2, nb, dimt).permute(0, 2, 3, 1).contiguous(); r = torch.istft(torch.view_as_complex(f), nfft, hop, window=win, center=True, length=chunk)[:, trim:-trim]
        acc[:, pos + trim:pos + trim + gen] += r * w; wt[pos + trim:pos + trim + gen] += w; pos += step
    return (acc / wt.clamp(min=1e-4))[:, trim + gen:trim + gen + n] * comp
t = time.time(); a = run(os.path.join(M, 'UVR-MDX-NET-Voc_FT.onnx'), 7680, 1.021); b = run(os.path.join(M, 'Kim_Vocal_2.onnx'), 7680, 1.009); v = (a + b) / 2; sf.write(os.path.join(out, 'vocals.wav'), v.T.numpy(), sr); sf.write(os.path.join(out, 'inst.wav'), (x - v).T.numpy(), sr)
print('rms mix %.4f voc %.4f inst %.4f' % tuple(float(q.pow(2).mean().sqrt()) for q in (x, v, x - v)), 'took', round(time.time() - t, 1), 's')
