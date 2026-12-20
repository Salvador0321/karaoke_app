import { DUMMY_CATALOG as catalog } from '../fixtures/dummyCatalog';
import { saveArtistSelection, saveTrackAnswer } from '@/db/preferences';
import { loadUserSignals } from '@/db/recommendInputs';
import { listRepertoire, recordSung, undoLastSung, undoSung } from '@/db/sungLog';
import type { SungResult } from '@/recommend/feedback';
import { recommend } from '@/recommend/recommend';
import { indexCatalog } from '@/recommend/score';

import { openMigratedDb } from '../helpers/testDb';

const day = (d: number) => new Date(`2026-12-${String(d).padStart(2, '0')}T12:00:00.000Z`);

describe('recordSung', () => {
  test('sung_log に記録し、曲の状態を更新する', async () => {
    const { raw, db } = await openMigratedDb();
    await saveTrackAnswer(db, 't001', 'unknown');
    await recordSung(db, { trackId: 't001', keyShift: -2, result: 'great', scene: 'friends', now: day(1) });

    expect(raw.prepare('SELECT track_id, key_shift, result, scene, created_at FROM sung_log').all()).toEqual([
      { track_id: 't001', key_shift: -2, result: 'great', scene: 'friends', created_at: '2026-12-01T12:00:00.000Z' },
    ]);
    expect(raw.prepare('SELECT familiarity, last_sung_at, feedback_score FROM user_track_states').get()).toEqual({
      familiarity: 1,
      last_sung_at: '2026-12-01T12:00:00.000Z',
      feedback_score: 1,
    });
  });

  test('2回目は feedback_score を前回と混ぜる', async () => {
    const { raw, db } = await openMigratedDb();
    await recordSung(db, { trackId: 't001', keyShift: 0, result: 'great', now: day(1) });
    await recordSung(db, { trackId: 't001', keyShift: 0, result: 'hard', now: day(2) });
    const row = raw.prepare('SELECT feedback_score FROM user_track_states').get() as { feedback_score: number };
    expect(row.feedback_score).toBeCloseTo(0.6);
  });

  test('不正なキー・結果は何も書き込まずにエラー', async () => {
    const { raw, db } = await openMigratedDb();
    await expect(recordSung(db, { trackId: 't001', keyShift: 7, result: 'great', now: day(1) })).rejects.toThrow();
    await expect(recordSung(db, { trackId: 't001', keyShift: 0, result: 'perfect' as SungResult, now: day(1) })).rejects.toThrow();
    expect(raw.prepare('SELECT COUNT(*) AS n FROM sung_log').get()).toEqual({ n: 0 });
  });
});

describe('undoSung', () => {
  const states = 'SELECT familiarity, last_sung_at, feedback_score FROM user_track_states';

  test('記録を消し、曲の状態を記録前に戻す。2回押しても変わらない', async () => {
    const { raw, db } = await openMigratedDb();
    await recordSung(db, { trackId: 't001', keyShift: 0, result: 'great', now: day(1) });
    const before = raw.prepare(states).all();
    const undo = await recordSung(db, { trackId: 't001', keyShift: 0, result: 'hard', now: day(2) });
    expect(raw.prepare(states).all()).not.toEqual(before);

    await undoSung(db, undo);
    await undoSung(db, undo);
    expect(raw.prepare(states).all()).toEqual(before);
    expect(raw.prepare('SELECT result FROM sung_log').all()).toEqual([{ result: 'great' }]);
  });

  test('初めての曲なら、曲の状態ごと消える', async () => {
    const { raw, db } = await openMigratedDb();
    await undoSung(db, await recordSung(db, { trackId: 't001', keyShift: 0, result: 'great', now: day(1) }));
    expect(raw.prepare(states).all()).toEqual([]);
    expect(await listRepertoire(db)).toEqual([]);
  });
});

describe('undoLastSung', () => {
  const states = 'SELECT familiarity, last_sung_at, feedback_score FROM user_track_states';

  test('最後の記録だけを1件ずつ消し、曲の状態を1つ前に戻す', async () => {
    const { raw, db } = await openMigratedDb();
    await saveTrackAnswer(db, 't001', 'know');
    const snapshots = [raw.prepare(states).all()];
    for (const [i, result] of (['ok', 'hard', 'great'] as const).entries()) {
      await recordSung(db, { trackId: 't001', keyShift: 0, result, now: day(i + 1) });
      snapshots.push(raw.prepare(states).all());
    }
    for (const before of snapshots.slice(0, -1).reverse()) {
      await undoLastSung(db, 't001');
      expect(raw.prepare(states).all()).toEqual(before);
    }
    expect(await listRepertoire(db)).toEqual([]);
    await undoLastSung(db, 't001'); // 記録がなければ何もしない
    expect(raw.prepare(states).all()).toEqual(snapshots[0]);
  });

  test('ほかの曲の記録は変えない', async () => {
    const { db } = await openMigratedDb();
    for (const trackId of ['t001', 't002']) await recordSung(db, { trackId, keyShift: 0, result: 'great', now: day(1) });
    await undoLastSung(db, 't001');
    expect(await listRepertoire(db)).toMatchObject([{ trackId: 't002', timesSung: 1, feedbackScore: 1 }]);
  });

  test('知っている度は、記録のあとに答え直した曲と、元の値が分からない古い記録では変えない', async () => {
    const { raw, db } = await openMigratedDb();
    await recordSung(db, { trackId: 't001', keyShift: 0, result: 'great', now: day(1) });
    await saveTrackAnswer(db, 't001', 'know');
    await recordSung(db, { trackId: 't002', keyShift: 0, result: 'great', now: day(1) });
    raw.exec("UPDATE sung_log SET prev_familiarity = NULL WHERE track_id = 't002'");
    await undoLastSung(db, 't001');
    await undoLastSung(db, 't002');
    expect(raw.prepare('SELECT familiarity, last_sung_at FROM user_track_states ORDER BY track_id').all()).toEqual([
      { familiarity: 0.75, last_sung_at: null },
      { familiarity: 1, last_sung_at: null },
    ]);
  });
});

describe('listRepertoire', () => {
  test('記録がなければ空', async () => {
    const { db } = await openMigratedDb();
    expect(await listRepertoire(db)).toEqual([]);
  });

  test('評価の高い順に並び、いつものキーは「うまく歌えた中で一番新しいキー」', async () => {
    const { db } = await openMigratedDb();
    await recordSung(db, { trackId: 't001', keyShift: -2, result: 'great', now: day(1) });
    await recordSung(db, { trackId: 't001', keyShift: -3, result: 'hard', now: day(3) }); // 最後はうまくいかなかった
    await recordSung(db, { trackId: 't002', keyShift: 1, result: 'great', now: day(2) });

    const list = await listRepertoire(db);
    expect(list.map((r) => r.trackId)).toEqual(['t002', 't001']); // t002 は 1.0、t001 は 0.6
    expect(list[1]).toMatchObject({ timesSung: 2, greatCount: 1, usualKey: -2, lastSungAt: '2026-12-03T12:00:00.000Z' });
  });

  test('うまく歌えたことがなければ、最後に歌ったキー', async () => {
    const { db } = await openMigratedDb();
    await recordSung(db, { trackId: 't001', keyShift: 1, result: 'ok', now: day(1) });
    await recordSung(db, { trackId: 't001', keyShift: 2, result: 'hard', now: day(2) });
    expect((await listRepertoire(db))[0].usualKey).toBe(2);
  });
});

test('歌った直後は、その曲が本命から外れる（記録が推薦に反映される）', async () => {
  const { db } = await openMigratedDb();
  await saveArtistSelection(db, ['a02']);
  for (const id of ['t002', 't010', 't019']) await saveTrackAnswer(db, id, 'canSing');
  const index = indexCatalog(catalog);

  const before = recommend(index, await loadUserSignals(db), { scene: null, now: day(5) })[0].track.id;
  await recordSung(db, { trackId: before, keyShift: 0, result: 'great', now: day(5) });
  const after = recommend(index, await loadUserSignals(db), { scene: null, now: day(5) })[0].track.id;

  expect(after).not.toBe(before);
});
