// データの書き出し（バックアップ）と読み込み（復元）。Safari はしばらく開かないとデータを消すことがあるので、その備え。
// ファイルは本人の端末に保存されるだけで、どこにも送らない。
import { LATEST_VERSION } from './migrations';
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
] as const; // as const は「この中の文字列だけ」という型にする書き方

// Spotify のログイン情報は書き出さない（ファイルが人の手に渡ってもログインされないように）。復元しても今のログインはそのまま
const SECRET_SETTINGS = ['spotify_refresh_token'];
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
export async function restoreBackup(db: Db, json: unknown): Promise<number> {
  if (!isRecord(json) || json.app !== APP_ID || !isRecord(json.tables)) throw new Error('このアプリのバックアップファイルではありません');
  if (json.version !== LATEST_VERSION) throw new Error(`バックアップのバージョン（${String(json.version)}）がアプリ（${LATEST_VERSION}）と違うので読み込めません`);
  const fileTables = json.tables;

  // 先に全部確かめる
  const plan: { table: string; rows: Row[] }[] = [];
  for (const table of TABLES) {
    const rows = fileTables[table] ?? [];
    if (!Array.isArray(rows)) throw new Error(`${table} の形が正しくありません`);
    const known = new Set((await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name));
    for (const r of rows) {
      if (!isRecord(r)) throw new Error(`${table} の形が正しくありません`);
      for (const [k, v] of Object.entries(r)) {
        if (!known.has(k)) throw new Error(`${table} に知らない列（${k}）があります`);
        if (v !== null && typeof v !== 'string' && typeof v !== 'number') throw new Error(`${table}.${k} の値が正しくありません`);
      }
    }
    const kept = table === 'app_settings' ? (rows as Row[]).filter((r) => !SECRET_SETTINGS.includes(String(r.key))) : (rows as Row[]);
    plan.push({ table, rows: kept });
  }

  // 1つのトランザクションで置き換える（途中で失敗したら元のまま）
  let count = 0;
  await db.withTransactionAsync(async () => {
    for (const { table, rows } of plan) {
      if (table === 'app_settings') {
        await db.runAsync(`DELETE FROM app_settings WHERE key NOT IN (${SECRET_SETTINGS.map(() => '?').join(', ')})`, ...SECRET_SETTINGS);
      } else {
        await db.runAsync(`DELETE FROM ${table}`);
      }
      for (const r of rows) {
        const cols = Object.keys(r);
        if (cols.length === 0) continue;
        await db.runAsync(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map((c) => r[c]));
        count++;
      }
    }
  });
  return count;
}
