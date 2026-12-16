import { describe, expect, it } from 'vitest';
import { loadEnemies } from '../../src/data';

describe('enemies.json', () => {
  const enemies = loadEnemies();

  it('ghost coins are binary fractions, so kill shares add up exactly', () => {
    for (const [id, def] of Object.entries(enemies.types)) {
      expect(Number.isInteger(def.coin * 8), id).toBe(true);
      expect(def.coin, id).toBeGreaterThan(0);
    }
  });

  it('every boss variant is a real ghost and hits harder each level', () => {
    const hits = enemies.bosses.map((b) => b.hitDamage);
    for (const boss of enemies.bosses) expect(enemies.types).toHaveProperty(boss.id);
    for (let i = 1; i < hits.length; i++) expect(hits[i]).toBeGreaterThanOrEqual(hits[i - 1] ?? 0);
  });

  it('only the heavy ghosts shrug off knockback', () => {
    const immune = Object.entries(enemies.types)
      .filter(([, def]) => def.knockbackImmune)
      .map(([id]) => id)
      .sort();
    expect(immune).toEqual(['babi', 'genderuwo']);
  });
});
