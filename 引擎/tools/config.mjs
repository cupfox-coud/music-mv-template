// 工具用的本机设置。优先级：环境变量 > tools/local.json > 自动查找。
// tools/local.json 不进仓库，例如 { "chrome": "D:/你的文件夹/chrome.exe", "python": "D:/你的文件夹/python.exe", "depthModel": "D:/你的文件夹/depth" }
import fs from 'node:fs'; import path from 'node:path';
export const ROOT = path.resolve(import.meta.dirname, '..');
const file = path.join(import.meta.dirname, 'local.json'), L = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, E = process.env, first = (...a) => a.find(f => f && fs.existsSync(f));
/** 截图、检查结果、测试浏览器的资料夹都放在这里。shots、qa 随时可删；art_raw（插画原图）、audio、models 和成片不要删 */
export const WORK = path.resolve(ROOT, E.MV_WORK || L.work || '.work');
/** 无窗口测试用的浏览器。电脑上若用组策略锁定了 Chrome 的用户目录，这里必须填 Chrome for Testing，否则会打开你日常用的那个 */
export const CHROME = () => E.CHROME || L.chrome || first('C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', E.LOCALAPPDATA && path.join(E.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium') || (() => { throw new Error('没找到 Chrome：用环境变量 CHROME 或 tools/local.json 的 chrome 指定'); })();
export const FFMPEG = E.FFMPEG || L.ffmpeg || 'ffmpeg';
export const PYTHON = E.PYTHON || L.python || 'python';
