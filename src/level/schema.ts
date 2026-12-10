import { z } from 'zod';

/** Level JSON schema (PRD 5 & 7). `z` is meters from the start of the level. */

const lane = z.union([z.literal(-1), z.literal(0), z.literal(1)]);

const gate = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('squad'), op: z.enum(['add', 'mul', 'div']), value: z.number() }),
  z.strictObject({ kind: z.literal('power'), op: z.enum(['dmg', 'rate']), value: z.number() }),
]);

const reward = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('weapon'), id: z.enum(['pistol', 'smg', 'rifle', 'shotgun', 'minigun']) }),
  z.strictObject({ type: z.literal('soldiers'), value: z.number().int().positive() }),
  z.strictObject({ type: z.literal('power'), op: z.enum(['dmg', 'rate']), value: z.number().positive() }),
]);

const enemy = z.enum(['pocong', 'kuntilanak', 'genderuwo', 'tuyul', 'banaspati', 'babi']);
const hp = z.number().positive();
const at = { z: z.number().nonnegative() };

const horde = z.strictObject({
  ...at,
  type: z.literal('horde'),
  enemy,
  count: z.number().int().positive(),
  lane,
  /** Zombies per row; wide rows make a Horde Block (PRD 4.5). */
  perRow: z.number().int().min(1).max(9).default(4),
  /** HP multiplier on top of the level scaling, so late hordes keep up with the squad. */
  toughness: z.number().positive().default(1),
});
const singleGate = z.strictObject({ ...at, type: z.literal('singleGate'), lane, gate });
const barrel = z.strictObject({ ...at, type: z.literal('barrel'), lane, hp, reward });
const rewardStack = z.strictObject({
  ...at,
  type: z.literal('rewardStack'),
  lane,
  hp,
  rewards: z.array(reward).min(2).max(3),
});
const obstacle = z.strictObject({ ...at, type: z.literal('obstacle'), lane, hp });
const gatePair = z.strictObject({ ...at, type: z.literal('gatePair'), left: gate, right: gate });
const bossArena = z.strictObject({ ...at, type: z.literal('bossArena'), hp, enrage: z.boolean().default(false) });

export const segmentSchema = z.discriminatedUnion('type', [
  horde,
  singleGate,
  barrel,
  rewardStack,
  obstacle,
  gatePair,
  bossArena,
]);

export const levelSchema = z
  .strictObject({
    id: z.number().int().positive(),
    scrollSpeed: z.number().positive(),
    startSoldiers: z.number().int().positive(),
    segments: z.array(segmentSchema).min(1),
  })
  .refine((l) => l.segments.filter((s) => s.type === 'bossArena').length === 1, 'needs exactly one bossArena')
  .refine((l) => l.segments.at(-1)?.type === 'bossArena', 'bossArena must be the last segment')
  .refine((l) => l.segments.every((s, i) => i === 0 || s.z >= (l.segments[i - 1]?.z ?? 0)), 'segments must be sorted by z');

export type Segment = z.infer<typeof segmentSchema>;
export type LevelDef = z.infer<typeof levelSchema>;
