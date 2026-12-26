# 場景 `graveyard`：月夜墓園

分工和共同規則見 `requests/scene-README.md`。

## 描述

- 主色深藍（偏靛），比森林冷、比 `castle` 藍。唯一亮的東西是一個大滿月，淺黃灰，不發光。
- 遠景：夜空、兩條長薄雲、滿月、一排矮丘，丘上一座小教堂塔的廢墟。
- 中景：兩三棵彎的枯樹、圓頭墓碑、一座方尖碑、一段鐵欄。只有剪影。
- 近景：平的地面、短草邊、幾塊很矮的碎碑。
- 暗影：貼地的長條霧，平塗，沒有半透明。
- 不要：十字架和任何宗教符號、文字、人、動物、骷髏、發光。

## 送出的提示詞

### 1 整張構圖（決定造型和顏色，三層的共同參考）

比例 4:1（舞台看得到的是 3.44:1，多的左右拿來做接縫），x1，2K，沒有附圖。

```text
A very simple, flat, paper-cut style landscape for the background of a 2D side-scrolling game: a graveyard at night under a full moon. Straight side view at eye level, a very wide panorama strip. Everything is built from big flat shapes with hard clean edges: no outlines, no gradients, no texture, no brush strokes, no grain, no glow, no blur, no transparency. Only 9 flat colours in the whole picture. The picture has four depth bands, and each band has its own colours that no other band uses. Band 1, the sky: flat dark indigo blue, a slightly lighter blue stripe along the horizon, two long thin flat clouds, and one large round full moon in pale grey yellow, its height one quarter of the height of the picture, its centre at two fifths of the width and one third of the height from the top, no other light. Band 2, far away: a row of low rolling hills in one single muted blue, their tops at the middle of the height of the picture, and on one of the hills the small ruin of a chapel tower with a broken top. Band 3, the middle distance: silhouettes in one single darker blue: four bare crooked trees with few thick branches, a loose row of round-topped gravestones of different heights, one obelisk, a short piece of iron fence, all standing on one continuous low bank of ground whose upper edge is at two fifths of the height from the bottom. Band 4, close up: a flat strip of ground across the whole width, filling the lowest quarter of the picture, in very dark navy, its upper edge perfectly level from the left side to the right side with short tufts of grass in one slightly lighter tone, and four small broken stones lying low on it. Calm, muted, low contrast between the bands, only the moon is light. All shapes are bold and simple, no detail smaller than one thirtieth of the height of the picture. The objects are spread evenly over the whole width, and some of the sky is open between them. No people, no animals, no skulls, no crosses, no religious signs, no letters, no numbers, no text, no frame, no border.
```

結果：一次成功，4096×1024。原圖 `backgrounds/scenes/graveyard/raw/graveyard-t01.jpg`。四個深度各有自己的顏色，直接照顏色拆層，不用另外出每一層。

## 做成四層

`requests/scene-graveyard.json` 是設定，`tools/scene_layers.py` 一次做完四張、接縫和檢查：

```bash
$PY -I tools/scene_layers.py requests/scene-graveyard.json
```

- 左邊最大的樹和它前面的東西在近景色裡，會比角色高：左邊那棵不要，右邊那棵改放中景。
- 方尖碑亮的一面和山丘同色，用多邊形整座算成近景。
- 第一版用偏藍的底色，`banshee` 的裙子和背景同一種藍；改成藍紫色、暗一點就分得開。
- 霧放在地面上（可見範圍第 74–80 列），不放在墓碑前面：放前面會把墓碑切成一條一條。
- 月亮前面的雲只伸進一半，縮小後像一根棍子插在月亮上：讓雲停在月亮外面。月亮、太陽要就整個露出來，要就讓雲整條穿過去。
- 墓碑、方尖碑、鐵欄要比地面亮一階才看得出是墓園；地面和遠山用偏灰的紫，`banshee` 的裙子下緣才讀得出來。
- 月亮加兩階陰影和三個斑點，斑點斜著排，不要排成兩眼一嘴。月亮往上移 12 格，離開飛行物的高度。
