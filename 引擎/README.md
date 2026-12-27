# 歌词 MV 引擎：空白工程

换一首歌就能用的网页 MV 工程。画面由 three.js（WebGL2）实时画出，每一帧只由时间决定，所以网页播放、拖进度条、逐帧导出 mp4 得到的是同一幅画面。

自带 19 秒的演示片《夜行》：六个场景、两个立体转场、一段用算式合成的节拍。人物是程序画的占位剪影。没有用到任何现成的歌、图、角色。

![演示总览](docs/demo.jpg)

- 写场景用到的全部函数：[API.md](API.md)
- 照着学的例子：[src/scenes/demo.js](src/scenes/demo.js)

## 启动

双击 `start.bat`，或者：

```
node serve.mjs --open
```

浏览器打开后点中间的按钮。空格暂停，左右键跳 3 秒，F 全屏。网址后面可以加：

| 参数 | 作用 |
|---|---|
| `?t=7.5` | 从成片第 7.5 秒开始 |
| `?seg=N2,N3` | 只放这几个场景 |
| `?mute` | 静音 |

不能直接双击 `index.html`：浏览器不允许本地文件互相读取，必须经过这个小服务器。

## 系统要求

- **播放**：Chrome 或 Edge 新版，带独立显卡更稳。只需要 Node.js 来开服务器，不用安装别的。
- **截图、检查、导出**：Node.js 22 以上；ffmpeg 在 PATH 里；Chrome。先装一次依赖：`cd tools && npm install`
- **处理图片、分离人声、逐字对齐（可选）**：Python 3.10 以上，`pip install -r tools/requirements.txt`，最好有 N 卡。

只在 Windows 11 + RTX 4070 Ti SUPER 上实际跑过。macOS、Linux 没有测。

工具需要知道的本机路径写在 `tools/local.json`（不进仓库），或用同名环境变量：

```json
{ "chrome": "D:/你的文件夹/chrome.exe", "ffmpeg": "ffmpeg", "python": "D:/你的文件夹/python.exe", "depthModel": "", "alignModel": "", "mdxModels": "", "upscaleModel": "", "work": ".work" }
```

对应的环境变量：`CHROME` `FFMPEG` `PYTHON` `DEPTH_MODEL` `ALIGN_MODEL` `MDX_MODELS` `UPSCALE_MODEL` `MV_WORK`。都可以不写。

## 换一首歌

先把整个 `引擎/` 复制到仓库外的工作文件夹，只改那一份。不然下一首会盖掉这一首，歌和歌词也会传进仓库。

**最少四步**，做完就能播放：

1. **放歌**：把音频放进 `assets/audio/`。
2. **改配置**：`src/song.config.js` 里的 `title` `audio` `start` `end` `bpm` `firstBar`。曲速和第一拍不知道的话，先改好 `audio`，再跑 `node tools/audio/analyze.mjs`，它会给建议值，并把响度和鼓点写进 `src/data/audio.js`。这一步换歌必跑。
3. **放歌词**：`node tools/audio/make_lyrics.mjs --lrc 歌词.lrc`，写进 `src/data/lyrics.js`。
4. **排场景**：在 `src/scenes/` 新建文件写自己的场景，在 `src/timeline.js` 里排时间和转场，然后跑 `node tools/glyphs.mjs` 把新出现的字取出来。

演示场景里的词写死了，换了歌词就不能直接用，要照着改。

**要做得细，再加这些：**

- **逐字卡准**：`python tools/audio/sep.py` 分出人声 → 按 `tools/audio/align.py` 开头的格式写 `assets/lyrics.txt` → `python tools/audio/align.py` → `node tools/audio/make_lyrics.mjs --align .work/audio/align.json`。有了伴奏，鼓点也用它重新分析：`analyze.mjs --drums .work/audio/inst.wav`。
- **人物图**：纯蓝底（#0000FF）生图，放进 `.work/art_raw/ID.png` → `python tools/art/key.py ID` → `python tools/art/prep.py ID`，结果在 `assets/art/`。场景里写 `art: ['ID']` 和 `S.actor('ID', …)`。
- **字体**：看 `tools/fonts.config.mjs` 里有哪些，把名字写进 `song.config.js` 的 `fonts`，跑 `node tools/fonts.mjs` 下载，再跑 `node tools/glyphs.mjs`。**歌词是简体中文时要换成 `songSC` `heiSC` 这几款**：日文字体缺很多简体字。
- **颜色**：`song.config.js` 的 `palette`。

## 目录

```
index.html  serve.mjs  start.bat     播放页、本地服务器、双击启动
src/song.config.js                   这首歌的一切：文件、起止、曲速、颜色、字体
src/timeline.js                      哪个场景几秒到几秒，用什么转场
src/scenes/                          场景。index.js 不用改
src/data/                            lyrics.js 歌词；其余由工具生成，不要手改
src/cine/                            引擎：core 渲染和镜头  stage 工具箱 S  film 换场  trans 转场  actor 人物  shapes 字和形状  fx_* 特效
src/kit/                             小工具：缓动、随机数、排字、音乐数据
src/player.js  src/audio.js          播放控制
assets/                              歌、人物图
vendor/three  vendor/type            three.js 0.188（MIT）；字形轮廓和字体许可证
tools/                               下面这些
.work/                               过程文件。shots、qa 随时可删；art_raw（插画原图）、art_cut、audio、models 和成片不要删
```

## 工具

每个工具的第一行注释写着全部选项。给工具的时间都是歌曲时间；只有读成片的工具用成片时间（歌曲时间减 `start`）。

| 工具 | 做什么 |
|---|---|
| `shot.mjs` | 截图拼成一张。`--t 7.3,7.5` 或 `--id N3 --n 6`；`--best 12` 带动态模糊 |
| `render.mjs` | 导出 mp4，默认 1920×1080、60 帧、每帧混合 16 张 |
| `checks.mjs` | 交片前把下面的检查全跑一遍，可以带上成片 |
| `order.mjs` | 乱序跳到同一时刻，画面是否一样 |
| `soak.mjs` | 反复播放、显卡掉线恢复后是否一样，有没有内存泄漏 |
| `paced.mjs` | 边播边搭的场景和一次搭好的是否一样 |
| `lyrics.mjs` | 每个字唱到时，画面上有没有它 |
| `scan.mjs` | 逐帧查闪光、黑帧、卡住、显卡错误 |
| `scanfile.mjs` | 对成片文件查闪光和黑帧 |
| `avcheck.mjs` | 成片的声音和原曲差多少毫秒 |
| `overview.mjs` | 成片总览拼图 |
| `player_test.mjs` | 播放页的按钮、拖动、导出接口逐项试一遍 |
| `used.mjs` | 哪些图没人用，哪些缺 |
| `fonts.mjs` `glyphs.mjs` | 下载字体；把用到的字取成轮廓 |
| `bake.mjs` `stills.mjs` | 把画得慢的画布、别的场景的定格画面预先存成图 |
| `audio/analyze.mjs` | 曲速、第一拍、鼓点、响度 |
| `audio/make_lyrics.mjs` | LRC 或对齐结果 → `src/data/lyrics.js` |
| `audio/sep.py` | 分离人声和伴奏（要先按文件开头的地址下载两个模型） |
| `audio/align.py` | 歌词逐字对齐到人声 |
| `audio/demo_beat.mjs` | 合成演示用的节拍 |
| `art/key.py` | 蓝底图 → 透明底，放大两倍、去蓝边 |
| `art/fill_holes.py` | 补回被误抠的地方 |
| `art/mask.py` | 可选：按颜色分出头发、裙摆、飘带，让它们能随风摆 |
| `art/prep.py` | 算出深度和法线，写进 `assets/art/` |
| `art/grid.mjs` `art/sheet.mjs` | 给图画坐标格；把一堆图拼成一张挑选 |
| `art/placeholder.mjs` | 画演示用的占位人物 |

## 已知的坑

- **Chrome 被组策略锁住时**：有些电脑的策略（`UserDataDir`）会让已安装的 Chrome 忽略测试用的资料夹，直接打开你日常用的那个。工具发现这种情况会停下来报错。装一个独立的：`npx @puppeteer/browsers install chrome@stable`，把路径写进 `tools/local.json` 的 `chrome`。
- **`start` 必须是 1/60 秒的整数倍**，否则导出的画面和声音会差一点点。
- **第一拍的建议值会差十几毫秒，小节也可能猜错**，而且只按四拍子猜；三拍子要自己听出第一小节，再填 `beatsPerBar` 和 `firstBar`。它按底鼓最重的一拍猜，自己听着调。
- **没跑 `glyphs.mjs` 就用新字**，画面上会缺字，截图工具会报 `missing`。它报“这款没有”时，`S.type` 和 `S.lyric` 会自动向 `fallback` 里的字体借。名单里有些字只出现在代码的报错文字里，不用管。
- **`lyrics.mjs` 只认识 `S.lyric` / `S.type` / `S.type3` 排的字**。挖空的字、实例化的字要自己在物体上写 `userData.ch`（演示 N1、N2、N3 有例子），否则会误报缺字。
- **HuggingFace 连不上**：设环境变量 `HF_ENDPOINT=https://hf-mirror.com`，或手动下载后把文件夹写进 `local.json`。
- **模型的许可证**：深度默认用 Depth-Anything-V2-Small（Apache 2.0）；Large 更细，但和对齐模型 mms-300m-1130-forced-aligner 一样是 CC BY-NC 4.0，不能商用。

## 许可证

three.js：MIT（`vendor/three/LICENSE`）。字体：全部 SIL OFL 1.1（`vendor/type/licenses/`），片子可以商用，字体文件本身不能单独出售。
