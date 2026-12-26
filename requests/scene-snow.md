# 場景 `snow`：雪山隘口

分工、共同規則和做法見 `requests/scene-README.md`。

## 描述

- 主色是藍（205°）：天空中間調、岩石很深、雪淺藍。一眼看到的是大雪山。
- 遠景：五座高低不同、錯開的大山，雪蓋到半山，下緣是大鋸齒，接著很深的岩石。
- 中景：杉樹（樹頂和樹枝有雪）、四塊頂上有雪的岩台，站在一條很深的低丘上。身體中段後面主要是這一塊和岩石。
- 近景：前緣一條厚的雪，下面是踩過的暗色雪地。
- 特效：灰和淺藍的特效（手裡劍、斧光、蒸汽、星光、書頁）在雪前面會淡，所以雪集中在上半和地面邊緣。
- 敵人：`ogre`、`rock_troll` 是土褐色，分得開；`frost_witch` 的裙子是深藍紫，岩石偏青、更暗。

## 送出的提示詞

### 1 整張構圖（沒有用：在舞台上像陰天的山，雪太少，遠山和天空同色）

比例 4:1，x1，2K，沒有附圖。

```text
A very simple, flat, paper-cut style landscape for the background of a 2D side-scrolling game: a narrow mountain pass between high dark cliffs in winter, under a heavy overcast sky. Straight side view at eye level, a very wide panorama strip. Everything is built from big flat shapes with hard clean edges: no outlines, no gradients, no texture, no brush strokes, no grain, no glow, no blur, no transparency. Only 10 flat colours in the whole picture. The picture has four depth bands, and each band has its own colours that no other band uses. Band 1, the sky: flat muted grey blue, with two long thin flat cloud stripes in a slightly lighter tone, no sun. Band 2, far away: a jagged row of sharp steep mountain peaks in one single blue grey, each with a small flat angular snow cap in one single very light grey only on its uppermost tip; the highest peak stands at one third of the width and almost touches the top edge of the picture, the others are a little lower. Band 3, the middle distance: high steep cliffs of rock and ice with broad flat steps in one single dark slate blue, rising in several blocks up to one third of the height from the top, with narrow gaps between the blocks, and in front of them a loose row of narrow pointed fir trees of different heights in one single even darker blue, all standing on one continuous low bank whose upper edge is at two fifths of the height from the bottom. Band 4, close up: a flat strip of ground across the whole width, filling the lowest quarter of the picture, its upper edge perfectly level from the left side to the right side; the ground is trodden snow in one single dark grey blue, with one narrow uneven rim of fresh snow in one single light grey along its whole upper edge, and five small dark stones lying on it. Nothing in band 4 rises more than one tenth of the height of the picture above that edge. Calm, muted, low contrast between the bands. All shapes are bold and simple, no detail smaller than one thirtieth of the height of the picture. The objects are spread evenly over the whole width, and there is open space between them. No people, no animals, no skulls, no crosses, no religious signs, no emblems, no letters, no numbers, no text, no frame, no border.
```

結果：一次成功，4096×1024。原圖 `backgrounds/scenes/snow/raw/snow-t01.jpg`。

### 2 整張構圖（用這張）

比例 4:1，x1，2K，沒有附圖。

```text
A very simple, flat, paper-cut style landscape for the background of a 2D side-scrolling game: a mountain pass in deep winter, with big snow-covered mountains close by. Straight side view at eye level, a very wide panorama strip. Everything is built from big flat shapes with hard clean edges: no outlines, no gradients, no texture, no brush strokes, no grain, no glow, no blur, no transparency. Only 10 flat colours in the whole picture. The picture has four depth bands, and each band has its own colours that no other band uses. Band 1, the sky: one flat middle blue, with three long thin flat cloud stripes in a slightly lighter blue, no sun. Band 2, far away: five big steep mountains of different heights and widths, set at uneven distances over the whole width and overlapping each other a little; the two highest almost touch the top edge of the picture, the others end between one tenth and one quarter of the height from the top. The whole upper half of every mountain is covered by one large flat area of snow in one single light blue, with a few big jagged teeth along its lower edge that run down the slopes, and one flat shadow side of the snow in one single slightly darker blue. The lower half of every mountain is bare rock in one single dark blue, much darker than the sky, so that the outline of every mountain is easy to see. Band 3, the middle distance: a loose row of about sixteen narrow pointed fir trees of different heights in one single very dark blue, the highest reaching the middle of the height of the picture, every tree with two or three flat patches of snow in one single pale blue on its top and its branches, and between them four low blocky ice cliffs in one single dark steel blue with a flat layer of the same pale blue snow on top; all standing on one continuous low bank in the very dark blue whose upper edge is at one third of the height from the bottom. Band 4, close up: a flat strip of ground across the whole width, filling the lowest quarter of the picture, its upper edge perfectly level from the left side to the right side; along its whole upper edge lies a thick bank of fresh snow in one single light blue, one third as high as the strip, with a softly wavy lower edge; below it the ground is trodden snow in one single dark blue, with five small dark stones lying on it. Nothing in band 4 rises more than one tenth of the height of the picture above that edge. Calm and muted. All shapes are bold and simple, no detail smaller than one thirtieth of the height of the picture. The objects are spread evenly over the whole width, and there is open space between them. No people, no animals, no skulls, no crosses, no religious signs, no emblems, no letters, no numbers, no text, no frame, no border.
```

結果：一次成功，4096×1024。原圖 `backgrounds/scenes/snow/raw/snow-t02.jpg`。

## 做成四層

```bash
$PY -I tools/scene_layers.py requests/scene-snow.json
```

- 旁邊兩座山的岩石和天空是同一色：用多邊形改成另一類 `peak2`，給深一階的顏色。
- 第三座山的雪原來一路蓋到山腳，佔掉身體中段：畫一條鋸齒，以下改成岩石。
- 整層山抬高 6 格（`rise`），雪離開身體中段。
- 樹、岩台、地面的雪和山上的雪在原圖是同一色：用高度和多邊形分開。
- 暗面的雪不要太接近天空，不然每座山只剩半邊。
