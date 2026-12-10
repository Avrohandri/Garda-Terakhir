/**
 * Random pick of `count` different items, leaving out `exclude` (Fisher–Yates on a copy).
 * The lobby uses it for the ghosts lurking around the guard: never the boss on the poster,
 * never the same ghost twice. `random` is injectable so tests can make it repeatable.
 */
export function pickLineup<T>(items: readonly T[], count: number, exclude?: T, random: () => number = Math.random): T[] {
  const pool = items.filter((item) => item !== exclude);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j] as T, pool[i] as T];
  }
  return pool.slice(0, Math.max(0, count));
}
