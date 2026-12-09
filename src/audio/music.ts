/**
 * Two original procedural loops, gamelan-flavoured to match the village
 * setting (PRD 6: one loop for the menu, one for levels). Pure data:
 * steps are 16th notes; notes index a slendro-like 5-tone scale.
 */

/** Ratios of a slendro-like scale (roughly equal 240-cent steps). */
export const SCALE = [1, 1.149, 1.32, 1.516, 1.741];

export interface Track {
  bpm: number;
  steps: number;
  root: number;
  /** Plucked melody (saron-like): scale degree per step, −1 = rest; degrees ≥ 5 go up an octave. */
  melody: readonly number[];
  /** Low bonang/bass notes, same encoding, an octave below the root. */
  bass: readonly number[];
  /** 1 = low drum, 2 = high drum, 0 = rest. */
  drum: readonly number[];
  /** Steps where the gong sounds. */
  gong: readonly number[];
}

const _ = -1;

export const MENU_TRACK: Track = {
  bpm: 76,
  steps: 32,
  root: 220,
  melody: [2, _, 3, _, 4, _, 3, _, 2, _, 1, _, 0, _, _, _, 1, _, 2, _, 4, _, 5, _, 4, _, 2, _, 1, _, _, _],
  bass: [0, _, _, _, _, _, _, _, 3, _, _, _, _, _, _, _, 1, _, _, _, _, _, _, _, 2, _, _, _, _, _, _, _],
  drum: Array.from({ length: 32 }, () => 0),
  gong: [0],
};

export const LEVEL_TRACK: Track = {
  bpm: 132,
  steps: 32,
  root: 196,
  melody: [0, 2, 4, 2, 5, 4, 2, 4, 3, 2, 0, 2, 3, 4, 3, _, 0, 2, 4, 5, 7, 5, 4, 2, 3, 4, 2, 1, 0, _, 1, 2],
  bass: [0, _, _, _, 0, _, _, _, 3, _, _, _, 3, _, _, _, 2, _, _, _, 2, _, _, _, 1, _, _, _, 4, _, 1, _],
  drum: [1, 0, 2, 0, 1, 2, 2, 0, 1, 0, 2, 0, 1, 2, 0, 2, 1, 0, 2, 0, 1, 2, 2, 0, 1, 0, 2, 2, 1, 2, 2, 2],
  gong: [0, 16],
};

/** Frequency of a scale degree (degrees ≥ 5 wrap into higher octaves). */
export function degreeFrequency(root: number, degree: number): number {
  const octave = Math.floor(degree / SCALE.length);
  const ratio = SCALE[((degree % SCALE.length) + SCALE.length) % SCALE.length] ?? 1;
  return root * ratio * 2 ** octave;
}
