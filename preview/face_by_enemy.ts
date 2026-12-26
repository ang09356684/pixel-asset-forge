// how much of the faces of the three new players each enemy's attack hides: every 4 ms from 300 ms before the hit to 440 ms after the impact, three seeds, both phones
import { players, worstOn } from './face_measure'; import { PIXEL_ENEMIES } from '../src/pixel/registry';
const all = [...players];
for (const who of ['arcanist', 'sniper', 'hacker']) { players.splice(0, players.length, ...all.filter((p) => p.slug === who));
  const r = Object.keys(PIXEL_ENEMIES).filter((e) => e !== 'goblin_archer').map((e) => ({ e, ...worstOn(e, [1, 2, 3], (i) => Array.from({ length: Math.ceil((300 + i + 440) / 4) }, (_, n) => n * 4 - 300)) })).sort((a, b) => b.share - a.share);
  console.log(who, 'box', players[0].box.join(','), r.length, 'enemies; worst:', r.slice(0, 5).map((x) => `${x.e} ${(x.share * 100).toFixed(1)} % (${x.at.split(', ').slice(1, 3).join(', ')})`).join('; ')); }
