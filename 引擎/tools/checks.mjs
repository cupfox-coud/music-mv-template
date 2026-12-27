// node tools/checks.mjs [成片.mp4]    交片前的全套检查，一个接一个跑，最后列出哪些通过：乱序一致、掉线恢复、边播边搭、逐字到位、闪光黑帧、多余文件、播放页；给了成片再查成片的闪光和音画同步。每项的全文在 .work/qa
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { WORK, ROOT } from './config.mjs';
const film = process.argv[2], dir = path.join(WORK, 'qa'), list = [['order'], ['soak'], ['paced'], ['lyrics'], ['scan'], ['bake', '--check'], ['used'], ['player_test'], ...(film ? [['scanfile', film], ['avcheck', film]] : [])], sum = []; fs.mkdirSync(dir, { recursive: true });
for (const [name, ...a] of list) {
  const t0 = Date.now(), text = []; console.log(`\n===== ${name} ${a.join(' ')}`);
  const code = await new Promise(r => { const c = spawn(process.execPath, [path.join(import.meta.dirname, name + '.mjs'), ...a], { cwd: ROOT, windowsHide: true }); for (const s of [c.stdout, c.stderr]) s.on('data', d => { text.push(d); process.stdout.write(d); }); c.on('close', r); });
  fs.writeFileSync(path.join(dir, name + '.txt'), Buffer.concat(text)); sum.push(`${code ? '不过' : '通过'}  ${name.padEnd(12)} ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
}
console.log('\n' + sum.join('\n')); process.exit(sum.some(s => s.startsWith('不过')) ? 1 : 0);
