# 別人的作品

| 什麼 | 在哪裡 | 授權 |
|---|---|---|
| [agent-sprite-forge](https://github.com/0x0funky/agent-sprite-forge) 1.0.0（0x0funky） | 不在這個 repo；`setup.sh` 下載到 `vendor/`。把圖讀成格子、打包動作 | MIT |
| pixelfx（Patch、Hugo Duprez） | 改寫成 `src/pixel/fx/effects/burn.ts`、`disintegrate.ts`（燒成灰、從頭剝離兩種擊倒） | MIT，全文在下面 |
| [Parallax Forest](https://macrune12.itch.io/parallax-forest)（Macrune12） | `game-ready/scenes/forest/` | CC0。作者希望拿去商業使用前先告訴他 |

其他五個場景和所有角色的原圖用 Google Flow 產生，再在本機逐格修改。
Python 和 Node 的套件列在 `requirements.txt`、`package.json`，各有自己的授權。

---

# Third-party notices

## pixelfx

`effects/disintegrate.ts` and `effects/burn.ts` are adapted from pixelfx (`src/fx/spawn/disintegrate.js` and
`src/fx/spawn/dissolve-burn.js`), rewritten for this effect layer. Its sources in turn credit Sprite Fusion's
open-source pixel-art effects (Hugo Duprez). License of the original:

```
MIT License

Copyright (c) 2026 Patch
Copyright (c) 2026 Hugo Duprez

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
