import { levelSchema, type LevelDef } from './schema';

const files = import.meta.glob<unknown>('../data/levels/*.json', { eager: true, import: 'default' });

/** Every level, validated against the schema and sorted by id. Throws on bad data. */
export function loadLevels(): LevelDef[] {
  return Object.entries(files)
    .map(([path, json]) => {
      const result = levelSchema.safeParse(json);
      if (!result.success) throw new Error(`Invalid level ${path}: ${result.error.message}`);
      return result.data;
    })
    .sort((a, b) => a.id - b.id);
}
