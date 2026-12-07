import type { Db } from './types';

// 回答ごとの familiarity（CLAUDE.md の定義）。as const で値を書き換えられない定数にする
export const FAMILIARITY = { canSing: 1.0, know: 0.75, unknown: 0 } as const;
export type Answer = keyof typeof FAMILIARITY; // 'canSing' | 'know' | 'unknown'

const SOURCE = 'onboarding';

async function replacePreferences(db: Db, table: 'artist_preferences' | 'tag_preferences', column: string, ids: readonly string[]) {
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM ${table} WHERE source = ?`, SOURCE);
    for (const id of ids) {
      await db.runAsync(`INSERT OR REPLACE INTO ${table} (${column}, weight, source) VALUES (?, 1, ?)`, id, SOURCE);
    }
  });
}

async function selectedIds(db: Db, table: 'artist_preferences' | 'tag_preferences', column: string) {
  const rows = await db.getAllAsync<{ id: string }>(`SELECT ${column} AS id FROM ${table} WHERE source = ?`, SOURCE);
  return rows.map((r) => r.id);
}

/** 最初の設定で選んだアーティストを保存する（前回の選択は置き換える） */
export const saveArtistSelection = (db: Db, artistIds: readonly string[]) =>
  replacePreferences(db, 'artist_preferences', 'artist_id', artistIds);

export const loadArtistSelection = (db: Db) => selectedIds(db, 'artist_preferences', 'artist_id');

/** 最初の設定で選んだジャンル（tag_id）を保存する（前回の選択は置き換える） */
export const saveGenreSelection = (db: Db, tagIds: readonly string[]) =>
  replacePreferences(db, 'tag_preferences', 'tag_id', tagIds);

export const loadGenreSelection = (db: Db) => selectedIds(db, 'tag_preferences', 'tag_id');

/** 曲カードの回答を保存する。同じ曲に答え直したら上書きする */
export async function saveTrackAnswer(db: Db, trackId: string, answer: Answer): Promise<void> {
  await db.runAsync(
    `INSERT INTO user_track_states (track_id, familiarity) VALUES (?, ?)
     ON CONFLICT (track_id) DO UPDATE SET familiarity = excluded.familiarity`,
    trackId,
    FAMILIARITY[answer],
  );
}

export async function completeOnboarding(db: Db): Promise<void> {
  await db.runAsync(`UPDATE profile SET onboarded_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = 1`);
}

export async function isOnboarded(db: Db): Promise<boolean> {
  const row = await db.getFirstAsync<{ onboarded_at: string | null }>('SELECT onboarded_at FROM profile WHERE id = 1');
  return row?.onboarded_at != null; // != null は null と undefined の両方を弾く
}

/** familiarity ごとの曲数（ホーム画面の表示用） */
export async function countAnswers(db: Db): Promise<{ canSing: number; know: number }> {
  const row = await db.getFirstAsync<{ canSing: number; know: number }>(
    `SELECT COALESCE(SUM(familiarity = ?), 0) AS canSing, COALESCE(SUM(familiarity = ?), 0) AS know FROM user_track_states`,
    FAMILIARITY.canSing,
    FAMILIARITY.know,
  );
  return row ?? { canSing: 0, know: 0 };
}
