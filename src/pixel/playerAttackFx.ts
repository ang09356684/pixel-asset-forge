/**
 * 每個玩家角色的攻擊長什麼樣子（畫法＋色階），一人一種、不共用；和敵人的 enemyAttackFx.ts 同一套：
 *   施法  SpellCast 的 look，時間、接點、扣血的時刻和原本的符文陣一樣
 *   近戰  刀光（代替 slash）與打擊（代替 hitSpark），接觸點與接觸時刻一樣
 * 特效畫好、圖還沒完成的角色，那一列先放在 fx/preview/waitingPlayers.ts，圖進來時搬過來。
 * archer（箭）本來就只有自己在用，不列。新的施法／近戰角色一定要在這裡有自己的一列（playerAttackFx.test.ts 會擋）。
 */
import type { PlayerType } from '../playerDefs';
import type { EnemyAttackFx } from './enemyAttackFx';
import type { RampName } from './fx/color';
import type { BlowParams } from './fx/effects/enemy/meleeHits';
import { boilingFlask } from './fx/effects/player/boilingFlask';
import { STRIKES_LEAD_MS, bronzeBell, threeStrikes } from './fx/effects/player/bronzeBell';
import { codeWindow } from './fx/effects/player/codeWindow';
import { crystalGate } from './fx/effects/player/crystalGate';
import { cutpurse } from './fx/effects/player/cutpurse';
import { silkRibbon } from './fx/effects/player/silkRibbon';
import { heavyBolt } from './fx/effects/player/heavyBolt';
import { steamGear } from './fx/effects/player/steamGear';
import { foldingRule } from './fx/effects/player/foldingRule';
import { RUSH_MS, dragonBite, dragonRush } from './fx/effects/player/lanceDragon';
import { leafArrow } from './fx/effects/player/leafArrow';
import { petalBlow, petalDraw, petalSeam } from './fx/effects/player/petalCut';
import { ploughLook } from './fx/effects/player/plough';
import { ringSight } from './fx/effects/player/ringSight';
import { shadowArm } from './fx/effects/player/shadowArm';
import { shadowCut, shadowPuff } from './fx/effects/player/shadowBlades';
import { shadowClones } from './fx/effects/player/shadowClones';
import { axeFall, skyWings } from './fx/effects/player/skyWings';
import { signPage } from './fx/effects/player/signPage';
import { song } from './fx/effects/player/song';
import { soulFire } from './fx/effects/player/soulFire';
import { CHARGE_LEAD_MS, spellCharge, spellSwords } from './fx/effects/player/spellSwords';
import { spiritWolf } from './fx/effects/player/spiritWolf';
import { sunrise } from './fx/effects/player/sunrise';

type Melee = Extract<EnemyAttackFx, { kind: 'melee' }>;
/**
 * shades：衝刺時留下自己的殘影，用這個色階（shades.ts）；沒寫就沒有
 * cutLeadMs：cut 在 hit 前幾 ms 開始（連打的前幾下、舉劍時劍上的光）；沒寫就是 SLASH_CONTACT_MS
 * onBody：特效要罩住敵人整個身體（不只是打中的那一點）：cut、blow 每一格都問得到他現在的位置和身高（struck.ts）；沒寫就不給
 * lingers：打倒敵人的那一擊，特效不提早打散（killingBlow.ts），自己演完；blow（施法是 look）問得到敵人倒下的時刻（`fell`），好提早收場；沒寫就照舊
 * seam：打倒敵人的那一擊，他的身體先從這條線裂開再散（defeat.ts）：給 blow 的參數，回答特效層上一點離線幾格；沒寫就照舊
 * inHim：blow 是插在敵人身體裡的東西，劍尖那一段不畫；選角確認畫面沒有敵人，就不播。戰鬥不看這個
 * inFront：出手時整個人畫在敵人前面（自己的特效還是在他前面），大型敵人的身體才不會蓋住他的臉；沒寫就照舊畫在敵人後面。新的近戰玩家都要寫
 */
export type PlayerAttackFx = (Exclude<EnemyAttackFx, Melee> & { lingers?: true }) | (Melee & { shades?: RampName; cutLeadMs?: number; onBody?: true; lingers?: true; inHim?: true; seam?: (p: BlowParams) => (x: number, y: number) => number; inFront?: true });

export const PLAYER_ATTACK_FX: Partial<Record<PlayerType, PlayerAttackFx>> = {
  alchemist: { kind: 'cast', look: boilingFlask, ramp: 'potion' },
  arcanist: { kind: 'cast', look: signPage, ramp: 'bone' },
  assassin: { kind: 'melee', cut: shadowCut, cutRamp: 'umbra', blow: shadowPuff, blowRamp: 'umbra', shades: 'umbra' },
  astronomer: { kind: 'cast', look: ploughLook, ramp: 'frost' },
  rogue: { kind: 'cast', look: cutpurse, ramp: 'dirk', lingers: true },
  dancer: { kind: 'cast', look: silkRibbon, ramp: 'silk' },
  ballista_engineer: { kind: 'cast', look: heavyBolt, ramp: 'tension' },
  steamwright: { kind: 'cast', look: steamGear, ramp: 'cog' },
  bard: { kind: 'cast', look: song, ramp: 'nature' },
  dragoon: { kind: 'melee', cut: dragonRush, cutRamp: 'scarlet', blow: dragonBite, blowRamp: 'scarlet', cutLeadMs: RUSH_MS, onBody: true, lingers: true, inFront: true },
  hacker: { kind: 'cast', look: codeWindow, ramp: 'matrix' },
  huntress: { kind: 'cast', look: leafArrow, ramp: 'leaf' },
  necromancer: { kind: 'cast', look: soulFire, ramp: 'arcane' },
  martial_artist: { kind: 'melee', cut: threeStrikes, cutRamp: 'bronze', blow: bronzeBell, blowRamp: 'bronze', cutLeadMs: STRIKES_LEAD_MS, onBody: true, lingers: true, inFront: true },
  ninja: { kind: 'cast', look: shadowClones, ramp: 'steel', lingers: true },
  priestess: { kind: 'cast', look: sunrise, ramp: 'holy' },
  samurai: { kind: 'melee', cut: petalDraw, cutRamp: 'sakura', blow: petalBlow, blowRamp: 'sakura', onBody: true, lingers: true, seam: petalSeam, inFront: true },
  scholar: { kind: 'cast', look: foldingRule, ramp: 'gauge' },
  shadowmancer: { kind: 'cast', look: shadowArm, ramp: 'gloom' },
  sniper: { kind: 'cast', look: ringSight, ramp: 'laser' },
  sorceress: { kind: 'cast', look: crystalGate, ramp: 'amethyst' },
  spellblade: { kind: 'melee', cut: spellCharge, cutRamp: 'mana', blow: spellSwords, blowRamp: 'mana', cutLeadMs: CHARGE_LEAD_MS, onBody: true, lingers: true, inHim: true, inFront: true },
  summoner: { kind: 'cast', look: spiritWolf, ramp: 'arcane' },
  valkyrie: { kind: 'melee', cut: axeFall, cutRamp: 'steel', blow: skyWings, blowRamp: 'thunder', onBody: true, lingers: true, inFront: true },
};
