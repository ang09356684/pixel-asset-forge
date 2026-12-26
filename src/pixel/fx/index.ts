export { PixelBuffer, PixelRecorder, masked, recoloured, type PixelTarget } from './buffer';
export { RAMPS, RAMP_STEPS, L, at, fitRamp, hex, makeRamp, packRgb, toHex, unpack, type Packed, type Ramp, type RampName } from './color';
export * from './ease';
export * from './raster';
export { hash32, mulberry32, noise2, rand01, randRange } from './rng';
export { fitPhases, phaseAt, sequence, track, trackTime, type Phase, type PhaseHit, type PhaseSpec } from './timeline';
export { fxInstance, pointAt, snap, type FxDrawable, type FxEffect, type Point, type PointSource, type Struck } from './types';
export { FREE_BEHIND, alignedLayerOrigin, emitterFromFeet, stageToFx, type FxLayerFrame } from './geometry';
export {
  CHARGE_MS,
  POP_MS,
  circleSpec,
  drawCircleUnfold,
  structureCompleteAt,
  unfoldPhases,
  type CircleSpec,
  type CircleVariant,
} from './effects/magicCircle';
export { kickCells, muzzleAt, shotFlightMs, shotPath, type GunShot } from './effects/gun';
export { drawOrb, flightPixel, flightPoint, type FlightPath } from './effects/orb';
export { IMPACT_MS, drawImpact, impactDurationMs, type ImpactParams, type ImpactVariant } from './effects/impact';
export { SpellCast, castWindowMs, RELEASE_MS, type ReleaseOptions, type SpellCastOptions, type SpellCastState, type SpellPhase } from './effects/spellCast';
export { BladeWave, WAVE_FIZZLE_MS, WAVE_GROW_MS, type BladeWaveOptions, type BladeWaveState, type WavePhase } from './effects/bladeWave';
export { slash, slashPoint, SLASH_CONTACT_MS, SLASH_HOLD_MS, SLASH_MS, SLASH_SWEEP_MS, type SlashParams } from './effects/slash';
export { hitSpark, HIT_SPARK_MS, type HitSparkParams } from './effects/hitSpark';
export { dust, DUST_MS, DUST_RAMP, type DustParams } from './effects/dust';
export { arrowTrail, type ArrowTrailParams } from './effects/arrowTrail';
export { renderFx } from './render';
