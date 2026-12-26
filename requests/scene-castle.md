# 場景 `castle`：魔王城

分工、共同規則和做法見 `requests/scene-README.md`。

## 描述

- 主色暖灰的石牆（25°，低飽和）＋暗紅旗＋火把。不用黑和紫，和墓園分開。
- 遠景：平的牆，一排一樣大、一樣間隔的尖拱窗（接縫好接），窗外是夜；牆高處四支火把。
- 中景：粗石柱從上到下、垂旗（沒有圖案）。
- 近景：平的石板地、幾段矮的斷欄杆。
- 暗影：火光照在地上的一塊一塊。
- 特效：黑紫系要看得清楚，所以牆不能太黑、不能紫。
- 敵人：八隻大多很暗（`dark_lord`、`skeleton_knight` 的中位亮度只有 23），牆要比牠們亮；`abyssal_dragon` 是藍紫（260°），和暖灰分得開；`lich` 是紅和金，旗子要暗、低飽和。

## 送出的提示詞

### 1 整張構圖

比例 4:1，x1，2K，沒有附圖。

```text
A very simple, flat, paper-cut style landscape for the background of a 2D side-scrolling game: the great empty hall inside an old stone castle at night, lit by torches. Straight side view at eye level, a very wide panorama strip. Everything is built from big flat shapes with hard clean edges: no outlines, no gradients, no texture, no brush strokes, no grain, no glow, no blur, no transparency. Only 11 flat colours in the whole picture. The picture has four depth bands, and each band has its own colours that no other band uses. Band 1, far away: one flat back wall in warm grey stone across the whole width, with a regular row of eight tall narrow windows with pointed arches, all the same size and the same distance apart, their tops at one eighth of the height from the top and their lower ends at the middle of the height of the picture; every window is one flat area of dark slate blue night, divided by one single thin vertical bar in the colour of the wall. Between the windows, high up on the wall, four plain iron torch holders, each with one small flat flame in one single muted orange and one flat round patch of slightly lighter warm grey on the wall behind it. Band 2, a little nearer: one low flat wall base in a slightly darker warm grey below the windows. Band 3, the middle distance: four thick round stone columns in one single dark warm grey, evenly spaced, running from the top edge of the picture down to one continuous low stone step whose upper edge is at two fifths of the height from the bottom, and between the columns three long plain hanging banners in one single dull dark red with a pointed lower end and no sign on them. Band 4, close up: a flat strip of ground across the whole width, filling the lowest quarter of the picture, its upper edge perfectly level from the left side to the right side; the ground is a floor of large stone slabs in one single dark brown grey, with a few thin flat joints in one slightly darker tone, and near the upper edge four low pieces of a broken stone railing in one slightly lighter tone. Nothing in band 4 rises more than one tenth of the height of the picture above that edge. Calm, muted, low contrast between the bands. All shapes are bold and simple, no detail smaller than one thirtieth of the height of the picture. The objects are spread evenly over the whole width, and there is open space between them. No people, no animals, no skulls, no crosses, no religious signs, no emblems, no letters, no numbers, no text, no frame, no border.
```

結果：一次成功，4096×1024。原圖 `backgrounds/scenes/castle/raw/castle-t01.jpg`。

## 做成四層

```bash
$PY -I tools/scene_layers.py requests/scene-castle.json
```

- 柱子剛好四等分：橫的一格 12.74 px、直的 11 px，320 格就是完整四段，不用做接縫。
- 柱子上火把的光圈跨到牆上，捲動速度不同會分開：牆上的光圈拿掉，只留柱子上的。
- 地板原圖是透視線，接不起來：用程式畫斜的石板縫（`slabs`）。
- 提示詞第一版的窗戶是一直一橫，會像十字，送出前改成只有直的。
- 柱子上的光圈有幾格和牆腳同色，被拆到遠牆那層，柱子因此有小洞、牆上留下像符號的短線：柱身範圍內一律算光圈（`lit`），只把柱子兩旁改回牆。
