import { defineConfig } from 'vitest/config';

/** `npm run levels:calibrate` (optionally LEVELS=1,2): rewrites level toughness and boss HP. */
export default defineConfig({
  test: { include: ['tests/tools/calibrate.levels.ts'] },
});
