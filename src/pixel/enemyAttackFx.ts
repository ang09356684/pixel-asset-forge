/**
 * 每隻敵人的攻擊長什麼樣子（畫法＋色階），一隻一種、不共用。時間、位置、扣血的時刻都不在這裡：
 *   施法  SpellCast 的 look（展開 → 收成飛行物 → 飛行 → 命中），時鐘與接點和原本的符文陣一樣
 *   近戰  刀光（代替 slash）與打擊（代替 hitSpark），接觸點與接觸時刻一樣
 * goblin_archer（箭）、dark_lord（刀氣）本來就只有自己在用，不列。玩家不讀這張表。
 */
import type { EnemyType } from '../enemyDefs';
import type { RampName } from './fx/color';
import type { CastLook } from './fx/effects/castLook';
import { cleave, maul, ridingCut, rustyCut, scimitarCut, type CutParams } from './fx/effects/enemy/meleeCuts';
import { crack, groundBreak, pierce, shock, splinters, type BlowParams } from './fx/effects/enemy/meleeHits';
import { sawSickle, thornRip } from './fx/effects/enemy/sawTeeth';
import { capeCut, splitStar } from './fx/effects/enemy/capeStar';
import { rotDrops, rotPrint } from './fx/effects/enemy/rotGrip';
import { moonClaw, wolfBite } from './fx/effects/enemy/moonBite';
import { beastCut, beastMarks } from './fx/effects/enemy/threeBeasts';
import { dragonBreath } from './fx/effects/enemy/dragonBreath';
import { pentagram } from './fx/effects/enemy/pentagram';
import { snowflake } from './fx/effects/enemy/snowflake';
import { sunWheel } from './fx/effects/enemy/sunWheel';
import { thorns } from './fx/effects/enemy/thorns';
import { totem } from './fx/effects/enemy/totem';
import { wail } from './fx/effects/enemy/wail';
import { coilSlam, slither } from './fx/effects/enemy/coilSlam';
import { crustBrand, maneLunge } from './fx/effects/enemy/magmaCrust';
import { runThrough, thornStab } from './fx/effects/enemy/boneThorn';
import { sawKerf, sawSweep } from './fx/effects/enemy/sawKerf';
import { slabBreak, slabRow } from './fx/effects/enemy/stoneSlabs';
import { anchorWake, breaker } from './fx/effects/enemy/seaBreaker';
import type { FxEffect } from './fx/types';

export type EnemyAttackFx =
  | {
      kind: 'cast';
      look: CastLook;
      ramp: RampName;
      /** 打在身體從頭頂往下多少（chestOf）；沒寫＝胸口 0.4。打中的特效很高、會蓋住臉的往下打 */
      strikeAt?: number;
    }
  | {
      kind: 'melee';
      cut: FxEffect<CutParams>;
      cutRamp: RampName;
      blow: FxEffect<BlowParams>;
      blowRamp: RampName;
      /** 騎士的刀尖比玩家高時，打在身體從頭頂往下多少（strikePoint）；沒寫＝臉 */
      strikeAt?: number;
    };

/** 刀氣打在身體從頭頂往下多少（waveTarget）：刀氣比臉大很多，打到腰上面一點臉才看得到。沒寫＝刀尖的高度（身體的 20–60 % 內） */
export const WAVE_STRIKE_AT: Partial<Record<EnemyType, number>> = { dark_lord: 0.48 };

export const ENEMY_ATTACK_FX: Partial<Record<EnemyType, EnemyAttackFx>> = {
  // 施法敵人打中的特效很高，打在胸口（0.4）會蓋住臉：各自往下到每位玩家的臉最多蓋 12 %（face_cover_cast.test.ts）
  banshee: { kind: 'cast', look: wail, ramp: 'wail', strikeAt: 0.56 },
  frost_witch: { kind: 'cast', look: snowflake, ramp: 'frost', strikeAt: 0.55 },
  fire_mage: { kind: 'cast', look: sunWheel, ramp: 'fire', strikeAt: 0.52 },
  lich: { kind: 'cast', look: pentagram, ramp: 'blood', strikeAt: 0.48 },
  shaman: { kind: 'cast', look: totem, ramp: 'spirit', strikeAt: 0.55 },
  dark_nun: { kind: 'cast', look: thorns, ramp: 'arcane', strikeAt: 0.62 },
  abyssal_dragon: { kind: 'cast', look: dragonBreath, ramp: 'abyss', strikeAt: 0.45 },
  // 球打在胸口：打在臉的高度會整個蓋住臉
  ogre: { kind: 'melee', cut: maul, cutRamp: 'iron', blow: groundBreak, blowRamp: 'earth', strikeAt: 0.5 },
  // 三頭的爪、角、蛇打在胸口：打在臉的高度，爪痕和蛇頭會劃過臉
  chimera: { kind: 'melee', cut: beastCut, cutRamp: 'mane', blow: beastMarks, blowRamp: 'mane', strikeAt: 0.45 },
  goblin: { kind: 'melee', cut: scimitarCut, cutRamp: 'brass', blow: crack, blowRamp: 'brass' },
  zombie: { kind: 'melee', cut: rotDrops, cutRamp: 'rot', blow: rotPrint, blowRamp: 'rot' },
  goblin_2: { kind: 'melee', cut: sawSickle, cutRamp: 'bone', blow: thornRip, blowRamp: 'bone' },
  skeleton_soldier_1: { kind: 'melee', cut: capeCut, cutRamp: 'steel', blow: splitStar, blowRamp: 'blood' },
  werewolf: { kind: 'melee', cut: moonClaw, cutRamp: 'moon', blow: wolfBite, blowRamp: 'moon' },
  skeleton_soldier_2: { kind: 'melee', cut: rustyCut, cutRamp: 'rust', blow: splinters, blowRamp: 'bone' },
  // 兩個騎士都打胸口：打在臉上會把臉整個蓋掉；他們的下一張圖刀尖也是揮到胸口
  undead_knight: { kind: 'melee', cut: ridingCut, cutRamp: 'arcane', blow: pierce, blowRamp: 'arcane', strikeAt: 0.49 },
  death_knight: { kind: 'melee', cut: cleave, cutRamp: 'arcane', blow: shock, blowRamp: 'arcane', strikeAt: 0.47 },
  naga: { kind: 'melee', cut: slither, cutRamp: 'naga', blow: coilSlam, blowRamp: 'naga' },
  hellhound: { kind: 'melee', cut: maneLunge, cutRamp: 'fire', blow: crustBrand, blowRamp: 'fire' },
  skeleton_knight: { kind: 'melee', cut: thornStab, cutRamp: 'thorn', blow: runThrough, blowRamp: 'thorn' },
  boar: { kind: 'melee', cut: sawSweep, cutRamp: 'iron', blow: sawKerf, blowRamp: 'filings' },
  rock_troll: { kind: 'melee', cut: slabRow, cutRamp: 'boulder', blow: slabBreak, blowRamp: 'boulder' },
  tide_captain: { kind: 'melee', cut: anchorWake, cutRamp: 'tide', blow: breaker, blowRamp: 'tide' },
};
