import { exportBackup, restoreBackup } from '@/db/backup';
import { setSetting } from '@/db/history';
import { LATEST_VERSION } from '@/db/migrations';

import { openMigratedDb } from '../helpers/testDb';

const NOW = new Date('2026-12-08T00:00:00Z');

async function dbWithData() {
  const t = await openMigratedDb();
  t.raw.exec("INSERT INTO sung_log (track_id, key_shift, result) VALUES ('t001', -2, 'great')");
  t.raw.exec("INSERT INTO artist_preferences (artist_id, weight, source) VALUES ('a01', 1, 'onboarding')");
  await setSetting(t.db, 'listenbrainz_user', 'someone');
  await setSetting(t.db, 'spotify_refresh_token', 'secret-token');
  return t;
}

test('exportBackup：全部の表を書き出し、Spotify のログイン情報は入れない', async () => {
  const { raw, db } = await dbWithData();
  const b = await exportBackup(db, NOW);
  const allTables = raw
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((r) => (r as { name: string }).name);
  expect(Object.keys(b.tables).sort()).toEqual(allTables.sort()); // 表を足したらバックアップにも足すこと
  expect(b.version).toBe(LATEST_VERSION);
  expect(JSON.stringify(b)).not.toContain('secret-token');
  expect(b.tables.sung_log).toHaveLength(1);
});

test('restoreBackup：書き出した中身で置き換える。今の Spotify のログインはそのまま', async () => {
  const src = await dbWithData();
  const file = JSON.parse(JSON.stringify(await exportBackup(src.db, NOW))); // ファイルに保存して読み直したのと同じ

  const dst = await openMigratedDb();
  dst.raw.exec("INSERT INTO sung_log (track_id, key_shift) VALUES ('消えるはずの記録', 0)");
  await setSetting(dst.db, 'spotify_refresh_token', 'dst-token');

  const rowsInFile = Object.values(file.tables as Record<string, unknown[]>).flat().length;
  expect(await restoreBackup(dst.db, file)).toBe(rowsInFile);
  expect(dst.raw.prepare('SELECT track_id, key_shift, result FROM sung_log').all()).toEqual([{ track_id: 't001', key_shift: -2, result: 'great' }]);
  const settings = dst.raw.prepare('SELECT key, value FROM app_settings ORDER BY key').all();
  expect(settings).toEqual([
    { key: 'listenbrainz_user', value: 'someone' },
    { key: 'spotify_refresh_token', value: 'dst-token' },
  ]);
});

test('restoreBackup：おかしなファイルでは何も変えずにエラー', async () => {
  const { raw, db } = await dbWithData();
  const good = await exportBackup(db, NOW);
  const bad: unknown[] = [
    { foo: 1 },
    { ...good, version: LATEST_VERSION + 1 },
    { ...good, tables: { ...good.tables, sung_log: [{ 'track_id) VALUES (1); DROP TABLE profile; --': 'x' }] } }, // 列名に SQL
    { ...good, tables: { ...good.tables, sung_log: [{ track_id: { nested: true } }] } },
    { ...good, tables: { ...good.tables, sung_log: 'not array' } },
  ];
  for (const b of bad) await expect(restoreBackup(db, b)).rejects.toThrow();
  expect(raw.prepare('SELECT COUNT(*) AS n FROM sung_log').get()).toEqual({ n: 1 });
  expect(raw.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'profile'").get()).toEqual({ n: 1 });
});

test('restoreBackup：表が空のファイル・壊れた JSON 列・空の profile は断り、今のデータを残す', async () => {
  const { raw, db } = await dbWithData();
  const good = await exportBackup(db, NOW);
  const bad: unknown[] = [
    { ...good, tables: {} },
    { ...good, tables: { ...good.tables, profile: [] } },
    { ...good, tables: { ...good.tables, similar_artists: [{ reference_mbid: 'x', similar_json: '{壊れ', fetched_at: 'now' }] } },
    { ...good, tables: { ...good.tables, local_artists: [{ lookup_key: 'k', mbid: null, name: 'n', genres_json: '"文字列"', looked_up_at: 'now' }] } },
  ];
  for (const b of bad) await expect(restoreBackup(db, b)).rejects.toThrow();
  expect(raw.prepare('SELECT COUNT(*) AS n FROM sung_log').get()).toEqual({ n: 1 });
});

test('restoreBackup：途中の行で失敗したら全部元に戻す', async () => {
  const { raw, db } = await dbWithData();
  const good = await exportBackup(db, NOW);
  // 1つ目の表は入るが、sung_log の key_shift が範囲外（CHECK 違反）で失敗する
  const file = { ...good, tables: { ...good.tables, sung_log: [{ track_id: 't002', key_shift: 99 }] } };
  await expect(restoreBackup(db, file)).rejects.toThrow();
  expect(raw.prepare('SELECT track_id FROM sung_log').all()).toEqual([{ track_id: 't001' }]);
  expect(raw.prepare('SELECT COUNT(*) AS n FROM artist_preferences').get()).toEqual({ n: 1 });
});

test('restoreBackup：古い版のファイル（後から足した表がない）も読める', async () => {
  const src = await dbWithData();
  const good = await exportBackup(src.db, NOW);
  const { similar_artists: _dropped, recommendation_history: _dropped2, ...older } = good.tables;
  const dst = await openMigratedDb();
  await restoreBackup(dst.db, { ...good, version: LATEST_VERSION - 1, tables: older });
  expect(dst.raw.prepare('SELECT track_id FROM sung_log').all()).toEqual([{ track_id: 't001' }]);
});
