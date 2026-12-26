/**
 * Timeline helpers. Phases are laid back to back (each one starts exactly where the previous one
 * ends), so a sequence built here cannot have a gap or an overlap. `fitPhases` stretches the
 * stretchable phases so the whole sequence fills a given window exactly.
 */
import { clamp01 } from './ease';

export interface PhaseSpec<N extends string = string> {
  name: N;
  /** nominal length in ms */
  ms: number;
  /** may be scaled to fit a window (default false: keeps its length unless the window is too short) */
  stretch?: boolean;
}

export interface Phase<N extends string = string> {
  name: N;
  start: number;
  end: number;
}

/** Back-to-back phases with their nominal lengths, starting at `startMs`. */
export function sequence<N extends string>(specs: readonly PhaseSpec<N>[], startMs = 0): Phase<N>[] {
  const out: Phase<N>[] = [];
  let t = startMs;
  for (const s of specs) {
    const ms = Math.max(0, s.ms);
    out.push({ name: s.name, start: t, end: t + ms });
    t += ms;
  }
  return out;
}

/**
 * Back-to-back phases that fill exactly [startMs, startMs + windowMs]. Fixed phases keep their
 * length; stretchable ones share what is left in proportion to their nominal lengths. If the fixed
 * phases alone do not fit, every phase is scaled down proportionally. The last phase always ends
 * exactly at startMs + windowMs (no rounding drift).
 */
export function fitPhases<N extends string>(specs: readonly PhaseSpec<N>[], windowMs: number, startMs = 0): Phase<N>[] {
  const win = Math.max(0, windowMs);
  const fixed = specs.filter((s) => !s.stretch).reduce((a, s) => a + Math.max(0, s.ms), 0);
  const flex = specs.filter((s) => s.stretch).reduce((a, s) => a + Math.max(0, s.ms), 0);
  let lengths: number[];
  if (fixed <= win && flex > 0) {
    const k = (win - fixed) / flex;
    lengths = specs.map((s) => (s.stretch ? Math.max(0, s.ms) * k : Math.max(0, s.ms)));
  } else {
    const total = fixed + flex;
    const k = total > 0 ? win / total : 0;
    lengths = specs.map((s) => Math.max(0, s.ms) * k);
  }
  const out: Phase<N>[] = [];
  let t = startMs;
  specs.forEach((s, i) => {
    const end = i === specs.length - 1 ? startMs + win : t + lengths[i];
    out.push({ name: s.name, start: t, end });
    t = end;
  });
  return out;
}

export interface PhaseHit<N extends string = string> {
  phase: Phase<N>;
  index: number;
  /** ms since the phase started */
  local: number;
  /** 0..1 through the phase */
  u: number;
}

/** The phase containing t (start inclusive, end exclusive), or null outside the sequence. */
export function phaseAt<N extends string>(phases: readonly Phase<N>[], t: number): PhaseHit<N> | null {
  for (let i = 0; i < phases.length; i++) {
    const p = phases[i];
    if (t >= p.start && t < p.end) {
      const len = p.end - p.start;
      return { phase: p, index: i, local: t - p.start, u: len > 0 ? (t - p.start) / len : 1 };
    }
  }
  return null;
}

/**
 * Progress of a sub-track that runs over the fraction [f0, f1] of a parent span [start, end].
 * Use it to lay overlapping layers inside a phase whose length is not fixed: the layers keep
 * their proportions when the phase is stretched.
 */
export function track(t: number, start: number, end: number, f0: number, f1: number): number {
  const a = start + (end - start) * f0;
  const b = start + (end - start) * f1;
  if (b <= a) return t >= b ? 1 : 0;
  return clamp01((t - a) / (b - a));
}

/** Absolute time at which a sub-track [f0, f1] of [start, end] reaches progress p. */
export function trackTime(start: number, end: number, f0: number, f1: number, p: number): number {
  const a = start + (end - start) * f0;
  const b = start + (end - start) * f1;
  return a + (b - a) * p;
}
