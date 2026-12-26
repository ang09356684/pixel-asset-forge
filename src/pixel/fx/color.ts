/**
 * Colours for the code-drawn effect layer.
 *
 * A colour is one packed 32-bit RGBA value laid out for a little-endian Uint32Array view of
 * ImageData bytes (0xAABBGGRR). Alpha is always 255: the effect layer has binary alpha only,
 * and `0` means "nothing drawn here". Glow and softness come from stepping along a ramp, never
 * from opacity.
 */

export type Packed = number;

/** Dark edge → hot core. Effects index it by level (0 = darkest, length-1 = hottest). */
export type Ramp = readonly Packed[];

const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x0a0b0c0d]).buffer)[0] === 0x0d;

export function packRgb(r: number, g: number, b: number): Packed {
  const R = r & 255;
  const G = g & 255;
  const B = b & 255;
  return LITTLE_ENDIAN
    ? ((255 << 24) | (B << 16) | (G << 8) | R) >>> 0
    : ((R << 24) | (G << 16) | (B << 8) | 255) >>> 0;
}

export function hex(h: string): Packed {
  const s = h.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) throw new Error(`fx colour must be #rrggbb, got ${h}`);
  return packRgb(parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16));
}

export function unpack(c: Packed): [number, number, number, number] {
  return LITTLE_ENDIAN
    ? [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, (c >>> 24) & 255]
    : [(c >>> 24) & 255, (c >>> 16) & 255, (c >>> 8) & 255, c & 255];
}

export function toHex(c: Packed): string {
  const [r, g, b] = unpack(c);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function makeRamp(hexes: readonly string[]): Ramp {
  if (hexes.length < 2) throw new Error('a ramp needs at least two colours');
  return Object.freeze(hexes.map(hex));
}

/**
 * Resample a ramp of any length to exactly n steps, keeping both ends. Effects are written
 * against 7 steps (`RAMP_STEPS`); a character may supply 5 to 8 of its own colours.
 * No interpolation: pixel art picks a colour, it never blends two.
 */
export function fitRamp(ramp: Ramp, n: number = RAMP_STEPS): Ramp {
  if (ramp.length === n) return ramp;
  const out: Packed[] = [];
  for (let i = 0; i < n; i++) out.push(ramp[Math.round((i * (ramp.length - 1)) / (n - 1))]);
  return Object.freeze(out);
}

/** Level (clamped, rounded down) → colour. */
export function at(ramp: Ramp, level: number): Packed {
  const i = Math.max(0, Math.min(ramp.length - 1, Math.floor(level)));
  return ramp[i];
}

export const RAMP_STEPS = 7;

/** Semantic levels on a 7-step ramp. */
export const L = {
  shadow: 0,
  dark: 1,
  dim: 2,
  body: 3,
  bright: 4,
  hot: 5,
  white: 6,
} as const;

/**
 * Preset ramps (7 steps, hue-shifted: shadows lean cool/deep, highlights lean warm/white).
 * A character can pass its own 5–7 colours through `makeRamp` + `fitRamp` instead.
 */
export const RAMPS = {
  arcane: makeRamp(['#1b0c33', '#3a1670', '#5f25b0', '#8c48e3', '#b884f7', '#e4c9ff', '#fff6ff']),
  /** 深淵火（abyssal_dragon）：外緣靛紫、裡面是牠眼睛的粉洋紅；arcane 是一路淡紫，不像火 */
  abyss: makeRamp(['#0d0726', '#2a0f66', '#5218b0', '#8a2ce0', '#d24cf2', '#ff9df0', '#fff0fa']),
  fire: makeRamp(['#2e0b07', '#6e1c0c', '#b93a10', '#e8681b', '#ffa335', '#ffd96e', '#fffbe3']),
  frost: makeRamp(['#0b1733', '#173c6e', '#2369ab', '#3ba2de', '#80d4f3', '#c8f2ff', '#ffffff']),
  holy: makeRamp(['#2d1b06', '#6c4612', '#a9761e', '#dcaa34', '#f5d660', '#fff1a1', '#fffff2']),
  nature: makeRamp(['#0c210f', '#1b4c1e', '#2d7c2b', '#50b03c', '#8bd656', '#caf18c', '#f6ffe2']),
  steel: makeRamp(['#151b26', '#2f3b4f', '#56667f', '#8697ae', '#b9c5d6', '#e3e9f1', '#ffffff']),
  /** 暗紅（血、詛咒類的敵方法術） */
  blood: makeRamp(['#1a0507', '#3f0a10', '#6e1018', '#9e1b24', '#cf3a3a', '#f08070', '#ffe2d6']),
  /** 焦黑 → 灰（被燒掉的身體與飄落的灰） */
  ash: makeRamp(['#0b0809', '#1a1314', '#2f2526', '#4e4342', '#756a67', '#a1968f', '#cfc6bc']),
  /** 幽魂的淡紫藍（banshee 的尖叫：舊素材是紫色，和 frost_witch 的冰藍分開） */
  wail: makeRamp(['#15122f', '#2e2a63', '#514b9c', '#7f78cf', '#aeb0f0', '#dcdfff', '#ffffff']),
  /** 青綠（shaman 的靈獸：舊飛行物與杖頭寶石的顏色） */
  spirit: makeRamp(['#051c1a', '#0c3f3a', '#15716a', '#25a593', '#5cd8ba', '#b2f6de', '#f4fffb']),
  /** 藍綠玻璃與黃銅（scholar 的折尺與直光，取自舊圖：藍綠色相 183°、金 39°；夾在 frost 的藍和 spirit 的綠中間，最亮兩階是黃銅） */
  gauge: makeRamp(['#04151c', '#0a3844', '#0d6474', '#149aa9', '#58d3d6', '#f4c55c', '#fff8da']),
  /** 紅布條（ninja，舊圖的圍巾：色相 345–357°；比 blood 亮、偏橘） */
  scarlet: makeRamp(['#1a0508', '#4f0a12', '#86121b', '#c0212a', '#e84a35', '#ff9166', '#ffe6d4']),
  /** 森林的葉子（huntress，舊圖的箭與披風：色相 76–79° 的深橄欖綠；比 bard 的 nature 深、比藥水暗） */
  leaf: makeRamp(['#0e170b', '#22371a', '#416024', '#6d9433', '#a3c653', '#dfe88c', '#fbffe0']),
  /** 藥水（alchemist 瓶裡的黃綠色液體，取自他自己的圖；比 nature 偏黃、比 spirit 遠離青色） */
  potion: makeRamp(['#191c05', '#424d0a', '#75961a', '#a2d42c', '#ccf03f', '#eaff5e', '#fdffe2']),
  /** 玻璃（alchemist 的燒瓶，取自他自己的圖） */
  glass: makeRamp(['#160e0b', '#465a66', '#7498a3', '#9fbeb8', '#c2e3e3', '#e3f5f2', '#f7f9f3']),
  /** 骨頭 */
  bone: makeRamp(['#1d140f', '#46362a', '#7b674e', '#ae9977', '#d8c8a2', '#f2e8cc', '#fffdf3']),
  /** 黃銅（goblin 的彎刀：舊素材是橘黃色的刀光） */
  brass: makeRamp(['#2a1407', '#64300f', '#a9581a', '#dd8a2f', '#f7bd5a', '#ffe7a6', '#fffbea']),
  /** 古銅（martial_artist 的大鐘）：暗處是銅綠、亮處是黃褐；brass、cog、mane、holy 的暗處都是紅褐 */
  bronze: makeRamp(['#07191a', '#143a36', '#3d5a42', '#83713f', '#b8965a', '#e3cb96', '#fff8e4']),
  /** 雷（valkyrie）：白芯、金邊，最暗處是紫；holy 的暗處是褐 */
  thunder: makeRamp(['#1b1236', '#8a5418', '#d68f1f', '#f7bf3a', '#ffe079', '#fff6c4', '#ffffff']),
  /** 獅毛的金褐（chimera）：比 brass 暗、不偏橘 */
  mane: makeRamp(['#1f1006', '#4d2b10', '#7f4f1f', '#b37a36', '#dcac62', '#f6dc9f', '#fffaea']),
  /** 羊角的灰白（chimera）：bone 偏黃，這個偏灰 */
  horn: makeRamp(['#15120f', '#39332c', '#665d51', '#978d7f', '#c4bcad', '#e6e0d4', '#fdfaf3']),
  /** 腐肉（zombie）：近黑的褐到灰肉色、骨白；不用黃綠，那是 alchemist 的藥水 */
  rot: makeRamp(['#0e0a0b', '#2c2022', '#523f3f', '#806862', '#b19a8c', '#dccdb9', '#fbf7ec']),
  /** 月光的銀灰（werewolf）：比 steel 更中性、更亮 */
  moon: makeRamp(['#0d0f15', '#262a35', '#4b505e', '#7e8593', '#b6bdc8', '#e2e8ef', '#ffffff']),
  /** 鏽紅（skeleton_soldier_2 的鏽刀：舊素材的紅刀光偏向鐵鏽，不像血） */
  rust: makeRamp(['#1f0a08', '#4a1a14', '#7c2b22', '#a93f2e', '#cf6349', '#efa289', '#ffe8de']),
  /** 粗鐵（ogre 的釘頭錘：母圖上鐵的顏色，偏暖、不發亮，和 steel 的藍白刀光分開） */
  iron: makeRamp(['#16110d', '#302d2b', '#5a4f49', '#80736a', '#a89b91', '#cfc4bb', '#fff8f0']),
  /** 泥土（ogre 砸地的土塊與沙塵：和牠的膚色同一系） */
  earth: makeRamp(['#1c1511', '#402e20', '#6a4a30', '#9d744d', '#cfa573', '#efd19c', '#fff6e2']),
  /** 海水與白沫（tide_captain 的浪，取自她大衣的藍綠；比 frost 綠、比 spirit 藍，最亮兩階是偏暖的白沫，不像 frost 的冰） */
  tide: makeRamp(['#06202e', '#0b3f55', '#11667a', '#1f93a0', '#5cc4c4', '#c4eee0', '#fffdf2']),
  /** 洋紅紫水晶（sorceress 杖頭寶石的顏色；和 arcane 的藍紫分開） */
  amethyst: makeRamp(['#26082f', '#54155f', '#8f2a9c', '#cb4fd0', '#ee8cec', '#fcc9fa', '#fff6ff']),
  /** 岩石（rock_troll 的石塊，取自牠自己的圖：米灰、暗處偏橄欖） */
  boulder: makeRamp(['#12100b', '#2d281b', '#5a5040', '#8b7f69', '#b9ae97', '#dfd7c4', '#fffcf2']),
  /** 青苔（rock_troll 身上那幾塊的暗橄欖色；只點幾格，比 potion 暗、灰得多） */
  moss: makeRamp(['#14150a', '#353510', '#525325', '#858453', '#aaab6a', '#d5d3b0', '#f6f5e4']),
  /** 荊棘（skeleton_knight 的刺擊：暗紅的邊、骨白的心，取自他自己的圖；比 blood 暗，亮處是骨白、不帶粉紅） */
  thorn: makeRamp(['#120507', '#360a10', '#5c1018', '#861c1f', '#b5533f', '#e8d6b4', '#fffaf0']),
  /** 鐵屑火花（boar 的鋸齒刀：比 brass 紅、比 rust 亮，像鋸鐵噴出來的） */
  filings: makeRamp(['#1a0c09', '#47190f', '#853016', '#c14d1d', '#ee7c33', '#ffbe7c', '#fff3e0']),
  /** 硬鬃毛（boar 的深棕色毛，取自舊圖；比 earth 暗） */
  bristle: makeRamp(['#140c09', '#2c1c14', '#4a3122', '#6e4b33', '#977050', '#c9a27a', '#f0dcbc']),
  /** 火山岩（hellhound 的岩板：帶一點紫的深灰，比 iron 暗、比 ash 冷；縫裡的火用 fire） */
  basalt: makeRamp(['#0f0b0e', '#221c21', '#382f36', '#51464d', '#73666c', '#a2959a', '#d6ccce']),
  /** 蛇腹（naga：偏暖的啞光紫，最亮兩階轉成金色；不發光，和 arcane 的藍紫、abyss 的洋紅紫焰分開） */
  naga: makeRamp(['#160d1a', '#301b38', '#533061', '#7d4a87', '#a972ad', '#dcae52', '#ffeebc']),
  /** 黑鱗（naga 的背：偏藍的黑；亮的三階是蛻下來的皮，偏淡紫的米白） */
  scales: makeRamp(['#0b0a11', '#1b1a25', '#2f2d3e', '#4c4860', '#877b92', '#c4b5c6', '#f3e9e4']),
  /** 影子（assassin 的雙刃與殘影：色相取自舊圖的紫，但黑的部分是主角；最亮的一邊是帶灰的淡紫，和 arcane 的亮紫、amethyst 的洋紅分開） */
  umbra: makeRamp(['#08060d', '#171028', '#2c2048', '#4c3c7c', '#8a74c4', '#cdbdf2', '#f8f3ff']),
  /** 飛刀（rogue）：鋼色帶一點她頭髮的紫；steel 偏藍、umbra 和 wail 紫得多、arcane 是發光的亮紫 */
  dirk: makeRamp(['#180f22', '#3d2b4e', '#695680', '#9686ab', '#c4b9d3', '#e9e3f1', '#ffffff']),
  /** 影子之手（shadowmancer：幾乎全黑，亮邊取自他衣服的紫紅；umbra 的邊偏灰藍，在暗的敵人身上看不見） */
  gloom: makeRamp(['#09050d', '#1d0f2a', '#3a1a4c', '#6b2a80', '#b04ac0', '#ea9af0', '#fff0ff']),
  /** 螢幕的綠（hacker 的視窗與方塊：取自舊圖的亮綠；nature、potion 偏黃，spirit 偏青） */
  matrix: makeRamp(['#041a0c', '#0a3d1d', '#0f6b31', '#1aa548', '#3fdc6c', '#a4f7a8', '#f2fff0']),
  /** 絲帶的桃紅（dancer：她的衣服是紫的，用 arcane 會和衣服混在一起；blood 是暗紅，不像絲） */
  silk: makeRamp(['#2b0618', '#6a1140', '#a81f63', '#e03a86', '#ff74ae', '#ffb6d2', '#fff2f6']),
  /** 櫻花（samurai 的花瓣和刀痕的邊）：很淡的粉，花瓣根部才深；silk 是飽和的桃紅、amethyst 偏紫，都不要靠過去 */
  sakura: makeRamp(['#2a1420', '#6a3450', '#b5647f', '#e896ae', '#f8bccd', '#ffdde7', '#fffafb']),
  /** 鎖定的紅（sniper 的準星和彈道）：正紅，比 blood 亮得多、比 fire 少橘色；玩家裡只有這一個紅 */
  laser: makeRamp(['#1f0408', '#5c0c14', '#a3141c', '#ea2a2c', '#ff6250', '#ffc0a8', '#fffaf2']),
  /** 拉緊的弦（ballista_engineer 的弓臂和氣浪）：比 frost 深、偏正藍 */
  tension: makeRamp(['#0a1230', '#1a3478', '#2f63cc', '#549cff', '#98ccff', '#d6eeff', '#ffffff']),
  /** 魔力（spellblade 的光刃、刀光、劍影）：她鎧甲的寶藍，亮處轉青白；frost、tension 的暗處是灰藍，這個是很飽和的藍 */
  mana: makeRamp(['#070a2e', '#13237e', '#2145d2', '#2f7ff5', '#62d4ff', '#c2f8ff', '#ffffff']),
  /** 齒輪的黃銅（steamwright）：比 brass 黃、不偏橘 */
  cog: makeRamp(['#24120a', '#5e3114', '#9c5a20', '#d18c33', '#f0c25c', '#ffebae', '#fffcf0']),
  /** 水蒸汽（steamwright 的砲、sniper 槍口的煙）：近白，暗處偏藍灰；steel 是金屬，對比大得多 */
  steam: makeRamp(['#2b313a', '#56606c', '#87929e', '#b4bec8', '#d6dee5', '#eef3f6', '#ffffff']),
} as const;

export type RampName = keyof typeof RAMPS;
