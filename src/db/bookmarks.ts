// 歌いたい曲のブックマーク（bookmarks）。十八番（歌った記録）より軽い「あとで歌いたい」の保存。
// 歌った記録を付けると、その曲のブックマークは recordSung が同じトランザクションで消す（sungLog.ts）
import type { Db } from './types';

export interface BookmarkItem {
  trackId: string;
  createdAt: string;
}

/** ブックマークする。すでにしてあれば何もしない（登録日時も変えない） */
export async function addBookmark(db: Db, trackId: string, now: Date): Promise<void> {
  await db.runAsync('INSERT INTO bookmarks (track_id, created_at) VALUES (?, ?) ON CONFLICT (track_id) DO NOTHING', trackId, now.toISOString());
}

/** ブックマークを外す。なければ何もしない */
export async function removeBookmark(db: Db, trackId: string): Promise<void> {
  await db.runAsync('DELETE FROM bookmarks WHERE track_id = ?', trackId);
}

/** 一覧：新しく足した順 */
export async function listBookmarks(db: Db): Promise<BookmarkItem[]> {
  return db.getAllAsync<BookmarkItem>('SELECT track_id AS trackId, created_at AS createdAt FROM bookmarks ORDER BY created_at DESC, track_id');
}

/** カードや一覧でアイコンの状態を出すための、ブックマーク済みの曲 ID */
export async function bookmarkedTrackIds(db: Db): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ track_id: string }>('SELECT track_id FROM bookmarks');
  return new Set(rows.map((r) => r.track_id));
}
