import type { DatabaseSync } from 'node:sqlite';

import { LATEST_VERSION, MIGRATIONS, migrate } from '@/db/migrations';

import { openTestDb } from '../helpers/testDb';

const version = (raw: DatabaseSync) => (raw.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

const EXPECTED_TABLES = [
  'app_settings',
  'artist_preferences',
  'bookmarks',
  'imported_track_stats',
  'listening_evidence',
  'local_artists',
  'profile',
  'recommendation_history',
  'similar_artists',
  'spotify_plays',
  'sung_log',
  'tag_preferences',
  'user_track_states',
  'vocal_profile',
];

describe('migrate', () => {
  test('空の DB に全テーブルを作り、最新バージョンにする', async () => {
    const { raw, db } = openTestDb();
    await migrate(db);

    const tables = raw
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((r) => (r as { name: string }).name);
    expect(tables).toEqual(EXPECTED_TABLES);
    expect(version(raw)).toBe(LATEST_VERSION);
  });

  test('2回呼んでもエラーにならず、データも消えない', async () => {
    const { raw, db } = openTestDb();
    await migrate(db);
    raw.exec("INSERT INTO sung_log (track_id, key_shift) VALUES ('t001', -2)");
    await migrate(db);
    expect(raw.prepare('SELECT COUNT(*) AS n FROM sung_log').get()).toEqual({ n: 1 });
  });

  test('v1 の DB を最新に上げても既存データが残る', async () => {
    const { raw, db } = openTestDb();
    raw.exec(`${MIGRATIONS[0]} PRAGMA user_version = 1;`); // v1 時点のアプリで作られた DB を再現
    raw.exec("INSERT INTO user_track_states (track_id, familiarity) VALUES ('t001', 1)");
    await migrate(db);
    expect(version(raw)).toBe(LATEST_VERSION);
    expect(raw.prepare('SELECT onboarded_at FROM profile').get()).toEqual({ onboarded_at: null });
    expect(raw.prepare('SELECT COUNT(*) AS n FROM user_track_states').get()).toEqual({ n: 1 });
  });

  test('途中で失敗したら、その版の変更は丸ごと取り消し、前の版のまま', async () => {
    const { raw, db } = openTestDb();
    // 表を作る版のうち最後のものを選び、その表を先に置いて失敗させる（あとから ALTER だけの版が増えても使える）
    const before = MIGRATIONS.findLastIndex((m) => /CREATE TABLE \w+/.test(m));
    raw.exec(`${MIGRATIONS.slice(0, before).join('\n')} PRAGMA user_version = ${before};`);
    const lastTable = MIGRATIONS[before].match(/CREATE TABLE (\w+)/)![1];
    raw.exec(`CREATE TABLE ${lastTable} (x INTEGER)`);
    await expect(migrate(db)).rejects.toThrow();
    expect(version(raw)).toBe(before);
    expect(raw.prepare(`PRAGMA table_info(${lastTable})`).all()).toHaveLength(1); // 作りかけの列が残っていない
  });

  test('profile は1行だけ', async () => {
    const { raw, db } = openTestDb();
    await migrate(db);
    expect(() => raw.exec('INSERT INTO profile (id) VALUES (2)')).toThrow();
  });

  test('CHECK 制約で不正な値を弾く', async () => {
    const { raw, db } = openTestDb();
    await migrate(db);
    const bad = [
      "INSERT INTO user_track_states (track_id, familiarity) VALUES ('t001', 1.5)",
      "INSERT INTO recommendation_history (track_id, role, score) VALUES ('t001', 'other', 0.5)",
      'INSERT INTO vocal_profile (id, comfort_low_midi, comfort_high_midi) VALUES (1, 70, 60)',
      "INSERT INTO sung_log (track_id, key_shift) VALUES ('t001', 20)",
    ];
    for (const sql of bad) expect(() => raw.exec(sql)).toThrow();
  });

  test('アプリより新しい DB はエラーにする', async () => {
    const { raw, db } = openTestDb();
    raw.exec(`PRAGMA user_version = ${LATEST_VERSION + 1}`);
    await expect(migrate(db)).rejects.toThrow();
  });
});
