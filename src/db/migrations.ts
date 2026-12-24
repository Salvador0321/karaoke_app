import type { SQLiteDatabase } from 'expo-sqlite';

// Pick<型, 'キー'> は「その型のうち指定したメソッドだけを持つ型」を作る。
// 必要な2つだけに絞っておくと、テストでは本物の expo-sqlite の代わりに Node の SQLite を渡せる。
export type MigratableDb = Pick<SQLiteDatabase, 'execAsync' | 'getFirstAsync'>;

const NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`; // ISO 8601 の UTC 時刻

/**
 * マイグレーションの一覧。配列の i 番目を実行すると DB のバージョンが i+1 になる。
 * 一度リリースしたものは書き換えず、変更は末尾に新しい要素として足す。
 * 曲・アーティスト・タグの ID は同梱の catalog.json を指す（カタログは SQLite に入れないので外部キーは張らない）。
 */
export const MIGRATIONS: readonly string[] = [
  // v1: 最初のスキーマ
  `
  CREATE TABLE profile (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  INSERT INTO profile (id) VALUES (1);

  CREATE TABLE artist_preferences (
    artist_id TEXT PRIMARY KEY,
    weight    REAL NOT NULL CHECK (weight BETWEEN 0 AND 1),
    source    TEXT NOT NULL
  );

  CREATE TABLE tag_preferences (
    tag_id TEXT PRIMARY KEY,
    weight REAL NOT NULL CHECK (weight BETWEEN 0 AND 1),
    source TEXT NOT NULL
  );

  CREATE TABLE user_track_states (
    track_id       TEXT PRIMARY KEY,
    familiarity    REAL NOT NULL DEFAULT 0 CHECK (familiarity BETWEEN 0 AND 1),
    last_sung_at   TEXT,
    feedback_score REAL
  );

  CREATE TABLE imported_track_stats (
    track_id       TEXT NOT NULL,
    source         TEXT NOT NULL,
    play_count     INTEGER NOT NULL DEFAULT 0 CHECK (play_count >= 0),
    total_ms       INTEGER NOT NULL DEFAULT 0 CHECK (total_ms >= 0),
    skip_count     INTEGER NOT NULL DEFAULT 0 CHECK (skip_count >= 0),
    last_played_at TEXT,
    PRIMARY KEY (track_id, source)
  );

  CREATE TABLE vocal_profile (
    id                 INTEGER PRIMARY KEY CHECK (id = 1),
    comfort_low_midi   INTEGER NOT NULL,
    comfort_high_midi  INTEGER NOT NULL,
    absolute_low_midi  INTEGER,
    absolute_high_midi INTEGER,
    falsetto_ok        INTEGER NOT NULL DEFAULT 0 CHECK (falsetto_ok IN (0, 1)),
    CHECK (comfort_low_midi <= comfort_high_midi)
  );

  CREATE TABLE recommendation_history (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    scene        TEXT,
    track_id     TEXT NOT NULL,
    role         TEXT NOT NULL CHECK (role IN ('main', 'safe', 'discovery')),
    score        REAL NOT NULL,
    reasons_json TEXT NOT NULL DEFAULT '[]',
    created_at   TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX idx_recommendation_history_created_at ON recommendation_history (created_at);

  CREATE TABLE sung_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id   TEXT NOT NULL,
    key_shift  INTEGER NOT NULL DEFAULT 0 CHECK (key_shift BETWEEN -12 AND 12),
    result     TEXT,
    scene      TEXT,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX idx_sung_log_track_id ON sung_log (track_id);
  CREATE INDEX idx_sung_log_created_at ON sung_log (created_at);
  `,

  // v2: 最初の設定が終わった時刻（null なら未設定）
  `ALTER TABLE profile ADD COLUMN onboarded_at TEXT;`,

  // v3: 再生履歴（Spotify / ListenBrainz）。カタログとの突き合わせは読み込むたびに行うので、ここには元の名前を持つ
  `
  CREATE TABLE listening_evidence (
    source         TEXT NOT NULL,
    kind           TEXT NOT NULL CHECK (kind IN ('track', 'artist')),
    artist_name    TEXT NOT NULL,
    title          TEXT NOT NULL DEFAULT '',
    artist_mbid    TEXT,
    recording_mbid TEXT,
    score          REAL NOT NULL CHECK (score BETWEEN 0 AND 1),
    PRIMARY KEY (source, kind, artist_name, title)
  );

  CREATE TABLE spotify_plays (
    played_at   TEXT PRIMARY KEY,
    artist_name TEXT NOT NULL,
    title       TEXT NOT NULL
  );

  CREATE TABLE app_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,

  // v4: 自動追加で MusicBrainz に調べたアーティスト。mbid が null なら「見つからなかった」（同じ名前を何度も調べない）
  `
  CREATE TABLE local_artists (
    lookup_key   TEXT PRIMARY KEY,
    mbid         TEXT,
    name         TEXT NOT NULL,
    country      TEXT,
    genres_json  TEXT NOT NULL DEFAULT '[]',
    looked_up_at TEXT NOT NULL DEFAULT ${NOW}
  );
  `,

  // v5: 自動追加したアーティストのシングルの題名（JSON の配列）。NULL は「まだ取っていない」
  `ALTER TABLE local_artists ADD COLUMN singles_json TEXT;`,

  // v6: ローマ字版の重複を除くようにしたので、保存済みのシングルを取り直させる
  `UPDATE local_artists SET singles_json = NULL;`,

  // v7: 似たアーティスト（ListenBrainz）。元のアーティスト1組につき1行、似た人の一覧は JSON
  `
  CREATE TABLE similar_artists (
    reference_mbid TEXT PRIMARY KEY,
    similar_json   TEXT NOT NULL,
    fetched_at     TEXT NOT NULL
  );
  `,

  // v8: 歌った記録を取り消すとき、「知っている度」を記録前に戻すための値。NULL は v7 までの記録（元の値が分からない）
  `ALTER TABLE sung_log ADD COLUMN prev_familiarity REAL;`,

  // v9: 歌いたい曲のブックマーク（十八番より軽い保存）。歌った記録を付けると消える。
  // sung_log.prev_bookmarked_at は、その記録で消したブックマークの登録日時（取り消しで戻すため）。NULL はブックマークしていなかった
  `
  CREATE TABLE bookmarks (
    track_id   TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX idx_bookmarks_created_at ON bookmarks (created_at);
  ALTER TABLE sung_log ADD COLUMN prev_bookmarked_at TEXT;
  `,
];

export const LATEST_VERSION = MIGRATIONS.length;

/** まだ実行していないマイグレーションを順に実行する。何度呼んでも安全。 */
export async function migrate(db: MigratableDb): Promise<void> {
  // <{ user_version: number }> は「返ってくる行はこの形」と TypeScript に教える書き方（ジェネリクス）
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0; // ?. と ?? : row が null なら 0 にする

  if (current > LATEST_VERSION) {
    throw new Error(`DB のバージョン ${current} はアプリ（${LATEST_VERSION}）より新しいです`);
  }

  for (let version = current + 1; version <= LATEST_VERSION; version++) {
    // バージョン更新まで1つのトランザクションに入れ、途中で失敗したら丸ごと取り消す
    try {
      await db.execAsync(`BEGIN; ${MIGRATIONS[version - 1]} PRAGMA user_version = ${version}; COMMIT;`);
    } catch (e) {
      await db.execAsync('ROLLBACK').catch(() => {}); // BEGIN 前に失敗していれば ROLLBACK も失敗するので無視
      throw e;
    }
  }
}
