import { inTransaction, insertRows } from '@/db/tx';

import { openMigratedDb } from '../helpers/testDb';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('inTransaction：同時に始めても1つずつ動き、両方とも残る', async () => {
  const { raw, db } = await openMigratedDb();
  // キューがなければ、2つ目の BEGIN が「トランザクションの中で BEGIN」で失敗する
  await Promise.all([
    inTransaction(db, async () => {
      await db.runAsync("INSERT INTO app_settings (key, value) VALUES ('a', '1')");
      await tick();
    }),
    inTransaction(db, async () => {
      await db.runAsync("INSERT INTO app_settings (key, value) VALUES ('b', '2')");
    }),
  ]);
  expect(raw.prepare('SELECT key FROM app_settings ORDER BY key').all()).toEqual([{ key: 'a' }, { key: 'b' }]);
});

test('inTransaction：前が失敗しても（その分は取り消され）次は動く', async () => {
  const { raw, db } = await openMigratedDb();
  const first = inTransaction(db, async () => {
    await db.runAsync("INSERT INTO app_settings (key, value) VALUES ('a', '1')");
    throw new Error('わざと');
  });
  const second = inTransaction(db, async () => {
    await db.runAsync("INSERT INTO app_settings (key, value) VALUES ('b', '2')");
  });
  await expect(first).rejects.toThrow('わざと');
  await second;
  expect(raw.prepare('SELECT key FROM app_settings').all()).toEqual([{ key: 'b' }]);
});

test('insertRows：パラメータの上限を超える行数は分けて全部入れる', async () => {
  const { raw, db } = await openMigratedDb();
  // 7列 × 1000行 = 7000 個。1文 900 個までなので 128 行ずつに分かれる
  const rows = Array.from({ length: 1000 }, (_, i) => ['listenbrainz', 'track', 'A', `曲${i}`, null, null, 0.5]);
  await insertRows(db, 'INSERT INTO listening_evidence (source, kind, artist_name, title, artist_mbid, recording_mbid, score)', rows);
  expect(raw.prepare('SELECT COUNT(*) AS n FROM listening_evidence').get()).toEqual({ n: 1000 });
});
