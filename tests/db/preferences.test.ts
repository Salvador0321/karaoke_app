import {
  completeOnboarding,
  countAnswers,
  isOnboarded,
  loadArtistSelection,
  loadGenreSelection,
  saveArtistSelection,
  saveGenreSelection,
  saveTrackAnswer,
} from '@/db/preferences';

import { openMigratedDb } from '../helpers/testDb';

describe('preferences', () => {
  test('アーティストの選択は保存し直すと置き換わる', async () => {
    const { db } = await openMigratedDb();
    await saveArtistSelection(db, ['a01', 'a02']);
    await saveArtistSelection(db, ['a03']);
    expect(await loadArtistSelection(db)).toEqual(['a03']);
  });

  test('ジャンルの選択を保存して読み出せる', async () => {
    const { db } = await openMigratedDb();
    await saveGenreSelection(db, ['genre:J-POP', 'genre:ロック']);
    expect((await loadGenreSelection(db)).sort()).toEqual(['genre:J-POP', 'genre:ロック']);
  });

  test('曲の回答を familiarity に変換して保存し、答え直すと上書きする', async () => {
    const { raw, db } = await openMigratedDb();
    await saveTrackAnswer(db, 't001', 'canSing');
    await saveTrackAnswer(db, 't002', 'know');
    await saveTrackAnswer(db, 't003', 'unknown');
    await saveTrackAnswer(db, 't003', 'know'); // 答え直し

    const rows = raw.prepare('SELECT track_id, familiarity FROM user_track_states ORDER BY track_id').all();
    expect(rows).toEqual([
      { track_id: 't001', familiarity: 1 },
      { track_id: 't002', familiarity: 0.75 },
      { track_id: 't003', familiarity: 0.75 },
    ]);
    expect(await countAnswers(db)).toEqual({ canSing: 1, know: 2 });
  });

  test('回答がなければ件数は0', async () => {
    const { db } = await openMigratedDb();
    expect(await countAnswers(db)).toEqual({ canSing: 0, know: 0 });
  });

  test('completeOnboarding で設定完了になる', async () => {
    const { db } = await openMigratedDb();
    expect(await isOnboarded(db)).toBe(false);
    await completeOnboarding(db);
    expect(await isOnboarded(db)).toBe(true);
  });
});
