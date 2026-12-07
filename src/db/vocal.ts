import type { ComfortRange } from '@/vocal/keySuggestion';

import type { Db } from './types';

export async function loadVocalProfile(db: Db): Promise<ComfortRange | null> {
  const row = await db.getFirstAsync<{ low: number; high: number }>(
    'SELECT comfort_low_midi AS low, comfort_high_midi AS high FROM vocal_profile WHERE id = 1',
  );
  return row ?? null;
}

/** 快適音域を保存する（1人分なので id = 1 の行を上書き） */
export async function saveVocalProfile(db: Db, range: ComfortRange): Promise<void> {
  if (!Number.isInteger(range.low) || !Number.isInteger(range.high) || range.low > range.high) {
    throw new Error(`音域が不正です: ${range.low}〜${range.high}`);
  }
  await db.runAsync(
    `INSERT INTO vocal_profile (id, comfort_low_midi, comfort_high_midi) VALUES (1, ?, ?)
     ON CONFLICT (id) DO UPDATE SET comfort_low_midi = excluded.comfort_low_midi, comfort_high_midi = excluded.comfort_high_midi`,
    range.low,
    range.high,
  );
}
