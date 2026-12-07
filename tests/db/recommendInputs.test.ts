import { saveArtistSelection, saveGenreSelection, saveTrackAnswer } from '@/db/preferences';
import { loadUserSignals } from '@/db/recommendInputs';

import { openMigratedDb } from '../helpers/testDb';

describe('loadUserSignals', () => {
  test('設定と回答を Map にして返す', async () => {
    const { db } = await openMigratedDb();
    await saveArtistSelection(db, ['a01']);
    await saveGenreSelection(db, ['genre:ロック']);
    await saveTrackAnswer(db, 't001', 'canSing');

    const u = await loadUserSignals(db);
    expect(u.artistWeights).toEqual(new Map([['a01', 1]]));
    expect(u.tagWeights).toEqual(new Map([['genre:ロック', 1]]));
    expect(u.familiarity).toEqual(new Map([['t001', 1]]));
    expect(u.feedback.size).toBe(0);
    expect(u.vocal).toBeNull();
  });

  test('歌った日時は sung_log と last_sung_at の新しいほう', async () => {
    const { raw, db } = await openMigratedDb();
    raw.exec(`
      INSERT INTO sung_log (track_id, created_at) VALUES ('t001', '2026-12-01T00:00:00.000Z'), ('t001', '2026-12-05T00:00:00.000Z');
      INSERT INTO user_track_states (track_id, familiarity, last_sung_at) VALUES ('t001', 1, '2026-12-03T00:00:00.000Z');
      INSERT INTO user_track_states (track_id, familiarity, last_sung_at) VALUES ('t002', 1, '2026-11-01T00:00:00.000Z');
    `);
    const u = await loadUserSignals(db);
    expect(u.lastSungAt.get('t001')?.toISOString()).toBe('2026-12-05T00:00:00.000Z');
    expect(u.lastSungAt.get('t002')?.toISOString()).toBe('2026-11-01T00:00:00.000Z');
  });
});
