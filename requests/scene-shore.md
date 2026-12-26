# 場景 `shore`：沉船海岸

分工、共同規則和做法見 `requests/scene-README.md`。

## 描述

- 主色是黃昏：天空五條色帶，從紫紅到靠海平面的暗橘；深藍的海，暗沙地。
- 遠景：平的海面、兩座低的岩島。水平線在可見高度的一半，不會被當成地面。
- 中景：沉船的肋骨、兩支斜的斷桅、碼頭的木樁、礁石。
- 近景：平的濕沙、短草、漂流木。
- 暗影：沙地上長條的水光。
- 特效：藍綠系（量尺、手裡劍）要看得清楚，所以海壓低壓暗，天空用紅和橘。
- 敵人：`tide_captain` 的外套是灰綠（165°），天空是紅褐，分得開；`naga` 是亮的紫，天空要暗、偏紅；`shaman` 是褐色，沙地要暗。

## 送出的提示詞

### 1 整張構圖

比例 4:1，x1，2K，沒有附圖。

```text
A very simple, flat, paper-cut style landscape for the background of a 2D side-scrolling game: a lonely beach with an old shipwreck on a gloomy evening. Straight side view at eye level, a very wide panorama strip. Everything is built from big flat shapes with hard clean edges: no outlines, no gradients, no texture, no brush strokes, no grain, no glow, no blur, no transparency. Only 11 flat colours in the whole picture. The picture has four depth bands, and each band has its own colours that no other band uses. Band 1, the sky: flat dusty ochre grey, one level stripe in a slightly lighter ochre directly above the horizon, and three long thin flat clouds in one single grey violet, no sun. Band 2, far away: the sea, one flat very dark teal area across the whole width, its horizon perfectly level at the middle of the height of the picture, with a few short thin flat wave lines in one slightly lighter teal, and on the horizon two low distant rocky islands in one single dull violet grey. Band 3, the middle distance: silhouettes in one single dark brown: the curved wooden ribs of a broken ship hull lying on its side, a leaning broken mast with a torn sail, a second short broken mast, a few old posts of a jetty and two low rocks, all standing on one continuous low bank of sand in one single dull sand colour whose upper edge is at two fifths of the height from the bottom. Band 4, close up: a flat strip of ground across the whole width, filling the lowest quarter of the picture, its upper edge perfectly level from the left side to the right side; the ground is wet sand in one single dark sand brown, with a few short tufts of beach grass, two pieces of driftwood and three small stones in one slightly lighter tone. Nothing in band 4 rises more than one tenth of the height of the picture above that edge. Calm, muted, low contrast between the bands. All shapes are bold and simple, no detail smaller than one thirtieth of the height of the picture. The objects are spread evenly over the whole width, and there is open space between them. No people, no animals, no skulls, no crosses, no religious signs, no emblems, no letters, no numbers, no text, no frame, no border.
```

結果：一次成功，4096×1024。原圖 `backgrounds/scenes/shore/raw/shore-t01.jpg`。

## 做成四層

```bash
$PY -I tools/scene_layers.py requests/scene-shore.json
```

- 沉船有三種木色，和天空、沙的顏色接近，同樣用高度分開。
- 木頭第一版太暗，和深青的海分不開，提亮一階。
- 天空第一版是亮一點的土黃，和 `martial_artist` 的古銅鐘太接近（色差 28，佔四成面積）；壓暗之後變成土色，認不出是黃昏。
- 天空改成程式畫的五條水平色帶（`sky`），原圖不用重出。
- 中景右移 28 格（`roll`）：第一個停點中間是沉船，桅杆離開 `tide_captain` 的帽子。
- 礁石那段沒有代表物：把斷桅鏡像再放一次，立在礁石後面（`copy`）。
