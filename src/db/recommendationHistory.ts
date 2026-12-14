import type { SceneId } from '@/recommend/scenes';
import type { Recommendation, Role } from '@/types/recommend';

import { inTransaction, insertRows } from './tx';
import { parseArray } from './json';
import type { Db } from './types';

/** これより古い履歴は保存するときに消す */
const KEEP_DAYS = 90;
/** 履歴の画面に出す回数（1回 = 一度に出した5曲） */
const LIST_BATCHES = 30;

/**
 * 出したおすすめを保存する。1回分の曲は同じ created_at でまとめる。
 * 直前に保存したものと場面も曲も同じなら（画面を開き直しただけなら）保存しない。保存したら true
 */
export async function saveRecommendations(db: Db, recs: readonly Recommendation[], scene: SceneId | null, now: Date): Promise<boolean> {
  if (recs.length === 0) return false;
  const last = await db.getAllAsync<{ track_id: string; scene: string | null }>(
    `SELECT track_id, scene FROM recommendation_history
     WHERE created_at = (SELECT created_at FROM recommendation_history ORDER BY id DESC LIMIT 1)
     ORDER BY id`,
  );
  const same =
    last.length === recs.length && last.every((r, i) => r.track_id === recs[i].track.id && r.scene === scene);
  if (same) return false;

  const at = now.toISOString();
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await inTransaction(db, async () => {
    await db.runAsync('DELETE FROM recommendation_history WHERE created_at < ?', cutoff);
    await insertRows(
      db,
      'INSERT INTO recommendation_history (scene, track_id, role, score, reasons_json, created_at)',
      recs.map((r) => [scene, r.track.id, r.role, r.score, JSON.stringify(r.reasons), at]),
    );
  });
  return true;
}

export interface HistoryBatch {
  createdAt: string;
  scene: SceneId | null;
  items: { trackId: string; role: Role; reasons: string[] }[];
}

/** 履歴の画面用：新しい順に LIST_BATCHES 回分 */
export async function listRecommendationHistory(db: Db): Promise<HistoryBatch[]> {
  const rows = await db.getAllAsync<{ created_at: string; scene: SceneId | null; track_id: string; role: Role; reasons_json: string }>(
    `SELECT created_at, scene, track_id, role, reasons_json FROM recommendation_history
     WHERE created_at IN (SELECT DISTINCT created_at FROM recommendation_history ORDER BY created_at DESC LIMIT ?)
     ORDER BY created_at DESC, id`,
    LIST_BATCHES,
  );
  const batches: HistoryBatch[] = [];
  for (const r of rows) {
    let batch = batches[batches.length - 1];
    if (!batch || batch.createdAt !== r.created_at) {
      batch = { createdAt: r.created_at, scene: r.scene, items: [] };
      batches.push(batch);
    }
    batch.items.push({ trackId: r.track_id, role: r.role, reasons: parseArray<string>(r.reasons_json) ?? [] });
  }
  return batches;
}
