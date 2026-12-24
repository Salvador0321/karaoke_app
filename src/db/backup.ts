// データの書き出し（バックアップ）と読み込み（復元）。Safari はしばらく開かないとデータを消すことがあるので、その備え。
// ファイルは本人の端末に保存されるだけで、どこにも送らない。
import { LATEST_VERSION, MIGRATIONS } from './migrations';
import { inTransaction, insertRows } from './tx';
import type { Db } from './types';

/** 書き出す表（端末内 SQLite の全部） */
const TABLES = [
  'profile',
  'artist_preferences',
  'tag_preferences',
  'user_track_states',
  'imported_track_stats',
  'vocal_profile',
  'recommendation_history',
  'sung_log',
  'listening_evidence',
  'spotify_plays',
  'app_settings',
  'local_artists',
  'similar_artists',
  'bookmarks',
] as const; // as const は「この中の文字列だけ」という型にする書き方

// Spotify のログイン情報は書き出さない（ファイルが人の手に渡ってもログインされないように）。復元しても今のログインはそのまま
const SECRET_SETTINGS = ['spotify_refresh_token'];
/** 表の形ではなく、中身を直すマイグレーションの版（v6：シングルを取り直させる）。足したらここにも足す */
const DATA_MIGRATIONS = [6];
const APP_ID = 'karaoke-backup';

type Row = Record<string, string | number | null>;

export interface Backup {
  app: typeof APP_ID;
  version: number; // DB のバージョン（違うと列が合わないので復元しない）
  createdAt: string;
  tables: Record<string, Row[]>;
}

export async function exportBackup(db: Db, now: Date): Promise<Backup> {
  const tables: Record<string, Row[]> = {};
  for (const t of TABLES) {
    const rows = await db.getAllAsync<Row>(`SELECT * FROM ${t}`);
    tables[t] = t === 'app_settings' ? rows.filter((r) => !SECRET_SETTINGS.includes(String(r.key))) : rows;
  }
  return { app: APP_ID, version: LATEST_VERSION, createdAt: now.toISOString(), tables };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
// v is ... は「true を返したら v はこの型」と TypeScript に教える書き方

/**
 * バックアップのファイルで今のデータを置き換える。中身がおかしければ何も変えずに例外を投げる。
 * 表と列の名前は SQL に直接入るので、実際の表の列と照らし合わせてから使う（変なファイルで壊されないように）。
 */
const parsesTo = (check: (x: unknown) => boolean) => (v: unknown) => {
  if (typeof v !== 'string') return false;
  try {
    return check(JSON.parse(v));
  } catch {
    return false;
  }
};
const isArray = parsesTo(Array.isArray);
/** JSON を入れている列と、その中身の確かめ方（null を許す列は null も通す） */
const JSON_COLUMNS: Record<string, (v: unknown) => boolean> = {
  'local_artists.genres_json': isArray,
  'local_artists.singles_json': (v) => v === null || isArray(v),
  'similar_artists.similar_json': isArray,
  'recommendation_history.reasons_json': isArray,
};

export async function restoreBackup(db: Db, json: unknown): Promise<number> {
  if (!isRecord(json) || json.app !== APP_ID || !isRecord(json.tables)) throw new Error('このアプリのバックアップファイルではありません');
  const version = json.version;
  // 古い版のファイルも受け付ける（マイグレーションは表と列を足すだけなので、今の表に入れられる）。新しい版は列が合わないので断る
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > LATEST_VERSION) {
    throw new Error(`バックアップのバージョン（${String(version)}）がアプリ（${LATEST_VERSION}）より新しいか、正しくないので読み込めません`);
  }
  const fileTables = json.tables;

  // 先に全部確かめる
  const plan: { table: string; rows: Row[] }[] = [];
  for (const table of TABLES) {
    // 同じ版なら全部の表があるはず。ない表があるファイルを受け付けると、その表が空で置き換わってデータが消える
    if (fileTables[table] === undefined) {
      if (version === LATEST_VERSION || table === 'profile') throw new Error(`${table} がないので、壊れたファイルのようです`);
      continue; // 古い版ではまだなかった表。今のデータを消さずに残す
    }
    const rows = fileTables[table];
    if (!Array.isArray(rows)) throw new Error(`${table} の形が正しくありません`);
    const known = new Set((await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name));
    for (const r of rows) {
      if (!isRecord(r)) throw new Error(`${table} の形が正しくありません`);
      for (const [k, v] of Object.entries(r)) {
        if (!known.has(k)) throw new Error(`${table} に知らない列（${k}）があります`);
        if (v !== null && typeof v !== 'string' && typeof v !== 'number') throw new Error(`${table}.${k} の値が正しくありません`);
        // JSON を入れる列は中身まで確かめる（壊れていると起動時の読み込みで落ちる）
        if (JSON_COLUMNS[`${table}.${k}`] && !JSON_COLUMNS[`${table}.${k}`](v)) throw new Error(`${table}.${k} の中身が壊れています`);
      }
    }
    const kept = table === 'app_settings' ? (rows as Row[]).filter((r) => !SECRET_SETTINGS.includes(String(r.key))) : (rows as Row[]);
    plan.push({ table, rows: kept });
  }
  if (plan.find((p) => p.table === 'profile')?.rows.length === 0) throw new Error('profile がないので、壊れたファイルのようです');

  // 1つのトランザクションで置き換える（途中で失敗したら元のまま）
  let count = 0;
  await inTransaction(db, async () => {
    for (const { table, rows } of plan) {
      if (table === 'app_settings') {
        await db.runAsync(`DELETE FROM app_settings WHERE key NOT IN (${SECRET_SETTINGS.map(() => '?').join(', ')})`, ...SECRET_SETTINGS);
      } else {
        await db.runAsync(`DELETE FROM ${table}`);
      }
      // 列の並びが同じ行どうしをまとめて入れる（ふつうは表ごとに1種類）
      const byColumns = new Map<string, Row[]>();
      for (const r of rows) {
        const key = Object.keys(r).join(', ');
        if (key === '') continue;
        const same = byColumns.get(key);
        if (same) same.push(r);
        else byColumns.set(key, [r]);
      }
      for (const [cols, group] of byColumns) {
        const names = cols.split(', ');
        await insertRows(db, `INSERT INTO ${table} (${cols})`, group.map((r) => names.map((c) => r[c])));
        count += group.length;
      }
    }
    // 古い版のファイルには、そのあとのマイグレーションで直したデータが戻ってくるので、データを直すマイグレーションだけやり直す
    for (const v of DATA_MIGRATIONS) if (version < v) await db.execAsync(MIGRATIONS[v - 1]);
  });
  return count;
}
