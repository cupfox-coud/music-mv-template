// 本地播放用的小服务器，不需要安装任何东西：node serve.mjs [端口] [--open] [--over 文件夹]
// --over 文件夹   放一份旧版本来对比：那个文件夹里有的文件优先，其余仍用这里的
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
const ROOT = import.meta.dirname, want = +(process.argv.slice(2).find(a => /^\d+$/.test(a)) || 8123), oi = process.argv.indexOf('--over'), OVER = oi > 0 && process.argv[oi + 1] ? path.resolve(ROOT, process.argv[oi + 1]) : null;
if (OVER && !fs.existsSync(path.join(OVER, 'index.html'))) { console.error(`${OVER} 里没有 index.html`); process.exit(1); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const server = http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return res.writeHead(400).end(); }
  const q = p.endsWith('/') ? p + 'index.html' : p; let file = path.join(ROOT, q); if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return res.writeHead(403).end();
  if (OVER && fs.existsSync(path.join(OVER, q))) file = path.join(OVER, q);
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) return res.writeHead(404).end('not found');
    const head = { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': OVER ? 'no-store' : 'no-cache', 'last-modified': st.mtime.toUTCString(), 'accept-ranges': 'bytes' };
    if (!OVER && req.headers['if-modified-since'] && Math.floor(st.mtimeMs / 1000) <= Math.floor(Date.parse(req.headers['if-modified-since']) / 1000)) return res.writeHead(304, head).end();
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) { const a = m[1] ? +m[1] : Math.max(0, st.size - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1; if (a > b) return res.writeHead(416, { 'content-range': `bytes */${st.size}` }).end(); res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 }); return fs.createReadStream(file, { start: a, end: b }).pipe(res); }
    res.writeHead(200, { ...head, 'content-length': st.size }); req.method === 'HEAD' ? res.end() : fs.createReadStream(file).pipe(res);
  });
});
let port = want; server.on('error', e => { if (e.code === 'EADDRINUSE' && port < want + 20) server.listen(++port, '127.0.0.1'); else { console.error(e.message); process.exit(1); } });
server.on('listening', () => { const url = `http://127.0.0.1:${port}/index.html`; console.log(`${url}\nPID ${process.pid}  (Ctrl+C 停止)`); if (process.argv.includes('--open')) spawn(...(process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]]), { detached: true, stdio: 'ignore' }).unref(); });
server.listen(port, '127.0.0.1');
