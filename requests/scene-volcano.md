# 場景 `volcano`：火山

分工、共同規則和做法見 `requests/scene-README.md`。

## 描述

- 主色：山和地面幾乎是黑的，熔岩亮橘，天空從暗紫到靠近山的暗橘紅。
- 遠景：兩座又高又陡的火山，各有一道煙；每座兩條彎曲的熔岩從火山口流到山腳，越往下越細（3 格到 1 格）。火山口上方一片不規則的光。兩座之間有一條遠處的熔岩河。每四分之一寬就有一個代表物。
- 中景：很矮的岩石和燒焦的樹樁，站在一條平的低丘上。
- 近景：黑褐色的平地，一排短的發光裂縫。
- 特效：橘色系（古銅鐘、齒輪）只會撞到熔岩那幾格。
- 敵人：`hellhound` 有亮橘的裂紋和尖刺，火山的熔岩比牠暗、不分岔，不然像多長了角。

## 送出的提示詞

### 1 整張構圖（沒有用：一輪只有一座火山，又常被敵人擋住，山形和天空同色）

比例 4:1，x1，2K，沒有附圖。

```text
A very simple, flat, paper-cut style landscape for the background of a 2D side-scrolling game: a wasteland of dark rock below a volcano, under a sky full of smoke. Straight side view at eye level, a very wide panorama strip. Everything is built from big flat shapes with hard clean edges: no outlines, no gradients, no texture, no brush strokes, no grain, no glow, no blur, no transparency. Only 10 flat colours in the whole picture. The picture has four depth bands, and each band has its own colours that no other band uses. Band 1, the sky: flat dark plum brown, with three broad flat slanting bands of smoke in a slightly lighter tone, no sun. Band 2, far away: one large volcano with a wide broken crater, its centre at three fifths of the width, its top at one eighth of the height from the top, and a row of low ridges on both sides, all in one single dark reddish brown; one narrow flat rim of lava in one single muted orange along the edge of the crater, and three short narrow flat streams of the same orange that end high up on the volcano, on its upper third. Band 3, the middle distance: silhouettes in one single very dark violet brown: tall jagged pointed rocks of different heights, one natural arch of rock and two broken stumps of burnt trees, all standing on one continuous low bank whose upper edge is at two fifths of the height from the bottom. Band 4, close up: a flat strip of ground across the whole width, filling the lowest quarter of the picture, its upper edge perfectly level from the left side to the right side; the ground is ash in one single dark warm grey, with a few short narrow flat cracks in one single dull orange close to its upper edge, and five small stones in one slightly lighter grey. Nothing in band 4 rises more than one tenth of the height of the picture above that edge. Calm, muted, low contrast between the bands. All shapes are bold and simple, no detail smaller than one thirtieth of the height of the picture. The objects are spread evenly over the whole width, and there is open space between them. No people, no animals, no skulls, no crosses, no religious signs, no emblems, no letters, no numbers, no text, no frame, no border.
```

結果：一次成功，4096×1024。原圖 `backgrounds/scenes/volcano/raw/volcano-t01.jpg`。

### 2 整張構圖（沒有用：瀑布像橘色的磚塊，熔岩沒有從火山口流下來）

比例 4:1，x1，2K，沒有附圖。

```text
A very simple, flat, paper-cut style landscape for the background of a 2D side-scrolling game: a wasteland of dark rock with volcanoes and falls of lava, under a sky full of smoke. Straight side view at eye level, a very wide panorama strip. Everything is built from big flat shapes with hard clean edges: no outlines, no gradients, no texture, no brush strokes, no grain, no glow, no blur, no transparency. Only 12 flat colours in the whole picture. The picture has four depth bands, and each band has its own colours that no other band uses. Band 1, the sky: flat dark plum, with two broad flat slanting bands of smoke in a slightly lighter plum. Behind the top of each volcano the sky is lit: one flat half disc in one single dark orange red close around the crater, and a wider flat half disc behind it in one single dark red. Band 2, far away: dark mountains, all in one single very dark brown violet, much darker than the sky, so that their outline is easy to see: one large volcano with a wide broken crater, its centre at one fifth of the width and its top at one seventh of the height from the top; one smaller steeper volcano, its centre at seven tenths of the width and its top at one quarter of the height from the top; between them and beside them a long high plateau with a level top at two fifths of the height from the top, and over the edge of this plateau fall two broad straight flat falls of lava in one single orange, one at the middle of the width and one near the right end at nine tenths of the width, each ending in a small flat pool. Both craters have one flat rim of the same orange and two short broad straight streams of it without any branches. Band 3, the middle distance: silhouettes in one single dark reddish grey, a little lighter than the mountains: low jagged pointed rocks of different heights, one natural arch of rock and two broken stumps of burnt trees, none of them higher than the middle of the height of the picture, all standing on one continuous low bank whose upper edge is at one third of the height from the bottom. Band 4, close up: a flat strip of ground across the whole width, filling the lowest quarter of the picture, its upper edge perfectly level from the left side to the right side; the ground is ash in one single dark warm grey, with nine short flat cracks in one single bright orange close to its upper edge, spread evenly over the whole width, and five small stones in one slightly lighter grey. Nothing in band 4 rises more than one tenth of the height of the picture above that edge. Calm and muted. All shapes are bold and simple, no detail smaller than one thirtieth of the height of the picture. The objects are spread evenly over the whole width, and there is open space between them. No people, no animals, no skulls, no crosses, no religious signs, no emblems, no letters, no numbers, no text, no frame, no border.
```

結果：一次成功，4096×1024。原圖 `backgrounds/scenes/volcano/raw/volcano-t02.jpg`。

### 3 整張構圖（用這張）

比例 4:1，x1，2K，沒有附圖。

```text
A very simple, flat, paper-cut style landscape for the background of a 2D side-scrolling game: two tall volcanoes with rivers of lava running down their slopes, in a wasteland of dark rock at night. Straight side view at eye level, a very wide panorama strip. Everything is built from big flat shapes with hard clean edges: no outlines, no gradients, no texture, no brush strokes, no grain, no glow, no blur, no transparency. Only 11 flat colours in the whole picture. The picture has four depth bands, and each band has its own colours that no other band uses. Band 1, the sky: flat dark red, with one wide flat cloud of smoke in one single dark plum above each volcano, rising out of its crater and drifting to the right along the top edge of the picture. Band 2, far away: two big steep cone-shaped volcanoes in one single almost black brown, much darker than the sky, so that their outline is easy to see; each one is a quarter of the picture wide at its foot and has a broad jagged crater; the centre of the first is at one quarter of the width and its top at one eighth of the height from the top, the centre of the second is at three quarters of the width and its top at one fifth of the height from the top. Out of each crater one river of lava in one single bright orange runs down the front of the slope to the foot of the volcano in two or three wide bends, with uneven edges, broad at the crater, narrow halfway down and broad again at the foot, without any side branches, and with one thin core line in one single light yellow orange along its middle. Between the volcanoes and at both ends of the picture lies a low range of far hills in the same almost black brown, its top at the middle of the height of the picture; in the gap at the middle of the width, and again at the left and right ends, a far river of the same bright orange lava with the same light core winds between these hills towards the viewer, narrow far away and broad in front. Band 3, the middle distance: low silhouettes in one single dark reddish grey, a little lighter than the volcanoes: jagged rocks and two broken stumps of burnt trees, none of them higher than two fifths of the height of the picture from the bottom, all standing on one continuous low bank whose upper edge is at three tenths of the height from the bottom. Band 4, close up: a flat strip of ground across the whole width, filling the lowest quarter of the picture, its upper edge perfectly level from the left side to the right side; the ground is black brown cooled lava in one single colour, with nine short flat glowing cracks in the same bright orange close to its upper edge, spread evenly over the whole width, and five small stones in one slightly lighter brown. Nothing in band 4 rises more than one tenth of the height of the picture above that edge. All shapes are bold and simple, no detail smaller than one thirtieth of the height of the picture. The objects are spread evenly over the whole width, and there is open space between them. No people, no animals, no skulls, no crosses, no religious signs, no emblems, no letters, no numbers, no text, no frame, no border.
```

結果：一次成功，4096×1024。原圖 `backgrounds/scenes/volcano/raw/volcano-t03.jpg`。

## 做成四層

```bash
$PY -I tools/scene_layers.py requests/scene-volcano.json
```

- 原圖每 160 格重複一次，剛好是 320 的一半，接縫不用處理。
- 天空原來是整片正紅，太搶眼：換成五條色帶（`sky`），暗紫到暗橘紅。
- 原圖山坡上的熔岩很寬、越往下越寬：改成山的顏色，再畫兩條往下變細的（`streams`）。遠處的熔岩河留著，兩邊各削窄 12 px（`thinner`）。
- 火山口上方的光（`glow`）分兩階，最亮的貼著山頂，邊緣用棋盤格，輪廓不是圓的。前一版的兩圈光環像彩虹。
- 畫的熔岩要停在低丘上緣之前，不然補底時會往兩旁散開。
- 岩石的暗面和遠山同色、熔岩邊緣的過渡色又像岩石：岩石和焦樹用多邊形圈出來（`boulder`），其他的歸回山。
- 站在低丘上的東西會把低丘的邊抬高：用 `highest` 固定上緣。
- 整層右移 54 格：第一個停點中間就是火山。
