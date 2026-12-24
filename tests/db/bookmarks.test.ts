import { exportBackup, restoreBackup } from '@/db/backup';
import { addBookmark, bookmarkedTrackIds, listBookmarks, removeBookmark } from '@/db/bookmarks';
import { LATEST_VERSION, MIGRATIONS, migrate } from '@/db/migrations';
import { recordSung, undoLastSung } from '@/db/sungLog';

import { openMigratedDb, openTestDb } from '../helpers/testDb';

const day = (d: number) => new Date(`2026-12-${String(d).padStart(2, '0')}T12:00:00.000Z`);

describe('ブックマークの付け外し', () => {
  test('足した曲が新しい順に並び、外すと消える', async () => {
    const { db } = await openMigratedDb();
    await addBookmark(db, 't001', day(1));
    await addBookmark(db, 't002', day(2));
    expect(await listBookmarks(db)).toEqual([
      { trackId: 't002', createdAt: '2026-12-02T12:00:00.000Z' },
      { trackId: 't001', createdAt: '2026-12-01T12:00:00.000Z' },
    ]);
    expect(await bookmarkedTrackIds(db)).toEqual(new Set(['t001', 't002']));

    await removeBookmark(db, 't002');
    await removeBookmark(db, 'ない曲'); // なければ何もしない
    expect((await listBookmarks(db)).map((b) => b.trackId)).toEqual(['t001']);
  });

  test('同じ曲をもう一度足してもエラーにならず、登録日時も変えない', async () => {
    const { db } = await openMigratedDb();
    await addBookmark(db, 't001', day(1));
    await addBookmark(db, 't001', day(5));
    expect(await listBookmarks(db)).toEqual([{ trackId: 't001', createdAt: '2026-12-01T12:00:00.000Z' }]);
  });
});

describe('歌った記録との連動', () => {
  test('歌った記録を付けると、その曲だけブックマークから消える', async () => {
    const { db } = await openMigratedDb();
    await addBookmark(db, 't001', day(1));
    await addBookmark(db, 't002', day(1));
    await recordSung(db, { trackId: 't001', keyShift: 0, result: 'ok', now: day(2) });
    expect((await listBookmarks(db)).map((b) => b.trackId)).toEqual(['t002']);
  });

  test('記録に失敗したら（不正なキー）ブックマークは残る', async () => {
    const { db } = await openMigratedDb();
    await addBookmark(db, 't001', day(1));
    await expect(recordSung(db, { trackId: 't001', keyShift: 99, result: 'ok', now: day(2) })).rejects.toThrow();
    expect((await listBookmarks(db)).map((b) => b.trackId)).toEqual(['t001']);
  });

  test('記録を取り消すと、その記録で消えたブックマークが元の登録日時で戻る', async () => {
    const { db } = await openMigratedDb();
    await addBookmark(db, 't001', day(1));
    await recordSung(db, { trackId: 't001', keyShift: 0, result: 'great', now: day(2) });
    await undoLastSung(db, 't001');
    expect(await listBookmarks(db)).toEqual([{ trackId: 't001', createdAt: '2026-12-01T12:00:00.000Z' }]);
  });

  test('ブックマークしていなかった曲の記録を取り消しても、ブックマークは増えない', async () => {
    const { db } = await openMigratedDb();
    await addBookmark(db, 't001', day(1));
    await recordSung(db, { trackId: 't001', keyShift: 0, result: 'great', now: day(2) }); // ここで消える
    await recordSung(db, { trackId: 't001', keyShift: 0, result: 'great', now: day(3) }); // ブックマークなしで歌った
    await undoLastSung(db, 't001'); // 2回目を取り消す → 戻さない
    expect(await listBookmarks(db)).toEqual([]);
    await undoLastSung(db, 't001'); // 1回目を取り消す → 戻す
    expect((await listBookmarks(db)).map((b) => b.trackId)).toEqual(['t001']);
  });

  test('記録のあとにブックマークし直していたら、取り消してもそちらを残す', async () => {
    const { db } = await openMigratedDb();
    await addBookmark(db, 't001', day(1));
    await recordSung(db, { trackId: 't001', keyShift: 0, result: 'great', now: day(2) });
    await addBookmark(db, 't001', day(3));
    await undoLastSung(db, 't001');
    expect(await listBookmarks(db)).toEqual([{ trackId: 't001', createdAt: '2026-12-03T12:00:00.000Z' }]);
  });
});

test('v8 の DB を上げても歌った記録は残り、ブックマークは空から始まる', async () => {
  const { raw, db } = openTestDb();
  raw.exec(`${MIGRATIONS.slice(0, 8).join('\n')} PRAGMA user_version = 8;`);
  raw.exec("INSERT INTO sung_log (track_id, key_shift, result) VALUES ('t001', 0, 'great')");
  await migrate(db);
  expect(raw.prepare('SELECT track_id, prev_bookmarked_at FROM sung_log').all()).toEqual([{ track_id: 't001', prev_bookmarked_at: null }]);
  expect(await listBookmarks(db)).toEqual([]);
  await undoLastSung(db, 't001'); // v8 までの記録を取り消してもブックマークは増えない
  expect(await listBookmarks(db)).toEqual([]);
});

describe('バックアップ', () => {
  test('ブックマークも書き出して復元する', async () => {
    const src = await openMigratedDb();
    await addBookmark(src.db, 't001', day(1));
    const file = JSON.parse(JSON.stringify(await exportBackup(src.db, day(2))));
    expect(file.tables.bookmarks).toEqual([{ track_id: 't001', created_at: '2026-12-01T12:00:00.000Z' }]);

    const dst = await openMigratedDb();
    await addBookmark(dst.db, '消えるはずの曲', day(1));
    await restoreBackup(dst.db, file);
    expect((await listBookmarks(dst.db)).map((b) => b.trackId)).toEqual(['t001']);
  });

  test('ブックマークがない古い版（v8）のファイルでは、今のブックマークを残す', async () => {
    const src = await openMigratedDb();
    const good = await exportBackup(src.db, day(2));
    const { bookmarks: _dropped, ...v8 } = good.tables;
    v8.sung_log = []; // v8 の sung_log には prev_bookmarked_at がない（空なので列の違いは出ない）

    const dst = await openMigratedDb();
    await addBookmark(dst.db, 't009', day(1));
    await restoreBackup(dst.db, { ...good, version: LATEST_VERSION - 1, tables: v8 });
    expect((await listBookmarks(dst.db)).map((b) => b.trackId)).toEqual(['t009']);
  });
});
