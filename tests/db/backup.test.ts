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

test('restoreBackup：断るファイルはそれぞれの理由で断り、今のデータを残す', async () => {
  const { raw, db } = await dbWithData();
  const good = await exportBackup(db, NOW);
  const cases: [unknown, string][] = [
    [{ ...good, tables: {} }, 'がないので'],
    [{ ...good, tables: { ...good.tables, profile: [] } }, 'profile がない'],
    [{ ...good, tables: { ...good.tables, similar_artists: [{ reference_mbid: 'x', similar_json: '{壊れ', fetched_at: 'now' }] } }, '中身が壊れています'],
    [{ ...good, tables: { ...good.tables, local_artists: [{ lookup_key: 'k', mbid: null, name: 'n', genres_json: '"文字列"', looked_up_at: 'now' }] } }, '中身が壊れています'],
    [{ ...good, version: 0 }, 'バージョン'],
    [{ ...good, version: '7' }, 'バージョン'],
    [{ ...good, version: 1.5 }, 'バージョン'],
  ];
  for (const [b, message] of cases) await expect(restoreBackup(db, b)).rejects.toThrow(message);
  expect(raw.prepare('SELECT COUNT(*) AS n FROM sung_log').get()).toEqual({ n: 1 });
});

test('restoreBackup：途中の行で失敗したら全部元に戻す', async () => {
  const { raw, db } = await dbWithData();
  const good = await exportBackup(db, NOW);
  // artist_preferences は別の人に入れ替わるはずだが、sung_log の key_shift が範囲外（CHECK 違反）で失敗する
  const file = {
    ...good,
    tables: { ...good.tables, artist_preferences: [{ artist_id: 'b99', weight: 1, source: 'onboarding' }], sung_log: [{ track_id: 't002', key_shift: 99 }] },
  };
  await expect(restoreBackup(db, file)).rejects.toThrow();
  expect(raw.prepare('SELECT track_id FROM sung_log').all()).toEqual([{ track_id: 't001' }]);
  expect(raw.prepare('SELECT artist_id FROM artist_preferences').all()).toEqual([{ artist_id: 'a01' }]);
});

test('restoreBackup：列の並びが違う行が混ざっていても全部入る', async () => {
  const { raw, db } = await dbWithData();
  const good = await exportBackup(db, NOW);
  const sung = [
    { track_id: 't1', key_shift: 0 },
    { key_shift: 1, track_id: 't2' },
  ];
  await restoreBackup(db, { ...good, tables: { ...good.tables, sung_log: sung } });
  expect(raw.prepare('SELECT track_id, key_shift FROM sung_log ORDER BY track_id').all()).toEqual([
    { track_id: 't1', key_shift: 0 },
    { track_id: 't2', key_shift: 1 },
  ]);
});

test('restoreBackup：古い版のファイルも読める。ファイルにない表（後から足した表）は今のデータを残す', async () => {
  const src = await dbWithData();
  const good = await exportBackup(src.db, NOW);
  const { similar_artists: _dropped, ...older } = good.tables; // similar_artists は v7 で足した表
  const dst = await openMigratedDb();
  dst.raw.exec("INSERT INTO similar_artists (reference_mbid, similar_json, fetched_at) VALUES ('r', '[]', 'now')");
  await restoreBackup(dst.db, { ...good, version: LATEST_VERSION - 1, tables: older });
  expect(dst.raw.prepare('SELECT track_id FROM sung_log').all()).toEqual([{ track_id: 't001' }]);
  expect(dst.raw.prepare('SELECT reference_mbid FROM similar_artists').all()).toEqual([{ reference_mbid: 'r' }]);
});

test('restoreBackup：v6 より前のファイルでは、保存済みのシングルを取り直させる（v6 のデータ直しをやり直す）', async () => {
  const src = await dbWithData();
  src.raw.exec(`INSERT INTO local_artists (lookup_key, mbid, name, genres_json, looked_up_at, singles_json) VALUES ('k', 'm', 'n', '[]', 'now', '["odoriko"]')`);
  const good = await exportBackup(src.db, NOW);
  const { similar_artists: _dropped, ...v5 } = good.tables;
  const dst = await openMigratedDb();
  await restoreBackup(dst.db, { ...good, version: 5, tables: v5 });
  expect(dst.raw.prepare('SELECT singles_json FROM local_artists').get()).toEqual({ singles_json: null });
});
