import { isSungResult, nextFamiliarity, nextFeedbackScore, type SungResult } from '@/recommend/feedback';

import { inTransaction } from './tx';
import type { Db } from './types';

/** 歌ったキーとして記録できる幅（原キーから ±この半音数） */
export const MAX_SHIFT = 6;

export interface SungEntry {
  trackId: string;
  keyShift: number;
  scene?: string | null; // 歌ったときに選んでいた場面（? は省略してよい）
  result: SungResult;
  now: Date;
}

type TrackState = { familiarity: number; last_sung_at: string | null; feedback_score: number | null };

/** 記録を取り消すのに必要な情報 */
export interface SungUndo {
  logId: number; // 足した sung_log の行
  trackId: string;
  prev: TrackState | null; // 記録する前の曲の状態。null は行がなかった
}

/** 歌った記録を sung_log に足し、その曲の状態（最後に歌った日時・評価・知っている度）を更新する */
export async function recordSung(db: Db, entry: SungEntry): Promise<SungUndo> {
  if (!isSungResult(entry.result)) throw new Error(`結果が不正です: ${entry.result}`);
  if (!Number.isInteger(entry.keyShift) || Math.abs(entry.keyShift) > MAX_SHIFT) {
    throw new Error(`キーが不正です: ${entry.keyShift}`);
  }
  const at = entry.now.toISOString();

  let undo!: SungUndo; // トランザクションの中で必ず入る（! は「あとで代入する」の印）

  await inTransaction(db, async () => {
    const prev = await db.getFirstAsync<TrackState>(
      'SELECT familiarity, last_sung_at, feedback_score FROM user_track_states WHERE track_id = ?',
      entry.trackId,
    );
    const inserted = await db.runAsync(
      'INSERT INTO sung_log (track_id, key_shift, result, scene, created_at, prev_familiarity) VALUES (?, ?, ?, ?, ?, ?)',
      entry.trackId,
      entry.keyShift,
      entry.result,
      entry.scene ?? null,
      at,
      prev?.familiarity ?? 0,
    );
    await db.runAsync(
      `INSERT INTO user_track_states (track_id, familiarity, last_sung_at, feedback_score) VALUES (?, ?, ?, ?)
       ON CONFLICT (track_id) DO UPDATE SET
         familiarity = excluded.familiarity, last_sung_at = excluded.last_sung_at, feedback_score = excluded.feedback_score`,
      entry.trackId,
      nextFamiliarity(prev?.familiarity ?? null, entry.result),
      at,
      nextFeedbackScore(prev?.feedback_score ?? null, entry.result),
    );
    undo = { logId: inserted.lastInsertRowId, trackId: entry.trackId, prev: prev ?? null };
  });
  return undo;
}

/** 記録した直後の取り消し：足した行を消し、曲の状態を記録前に戻す */
export async function undoSung(db: Db, { logId, trackId, prev }: SungUndo): Promise<void> {
  await inTransaction(db, async () => {
    const deleted = await db.runAsync('DELETE FROM sung_log WHERE id = ? AND track_id = ?', logId, trackId);
    if (deleted.changes === 0) return; // もう取り消してある
    if (!prev) {
      await db.runAsync('DELETE FROM user_track_states WHERE track_id = ?', trackId);
      return;
    }
    await db.runAsync(
      'UPDATE user_track_states SET familiarity = ?, last_sung_at = ?, feedback_score = ? WHERE track_id = ?',
      prev.familiarity,
      prev.last_sung_at,
      prev.feedback_score,
      trackId,
    );
  });
}

/** 十八番からの取り消し：その曲の最後の記録を1件消し、曲の状態を残りの記録から計算し直す */
export async function undoLastSung(db: Db, trackId: string): Promise<void> {
  await inTransaction(db, async () => {
    const logs = await db.getAllAsync<{ id: number; result: string | null; created_at: string; prev_familiarity: number | null }>(
      'SELECT id, result, created_at, prev_familiarity FROM sung_log WHERE track_id = ? ORDER BY created_at, id',
      trackId,
    );
    const last = logs.pop(); // pop は最後の1件を配列から取り出す
    if (!last) return;
    await db.runAsync('DELETE FROM sung_log WHERE id = ?', last.id);

    const score = logs.reduce<number | null>((prev, l) => (isSungResult(l.result) ? nextFeedbackScore(prev, l.result) : prev), null);
    await db.runAsync(
      'UPDATE user_track_states SET last_sung_at = ?, feedback_score = ? WHERE track_id = ?',
      logs.at(-1)?.created_at ?? null, // at(-1) は最後の要素
      score,
      trackId,
    );
    // 知っている度は、この記録で決まった値のままのときだけ戻す（あとで曲カードに答え直していたら、その回答を残す）
    if (last.prev_familiarity !== null && isSungResult(last.result)) {
      await db.runAsync(
        'UPDATE user_track_states SET familiarity = ? WHERE track_id = ? AND familiarity = ?',
        last.prev_familiarity,
        trackId,
        nextFamiliarity(last.prev_familiarity, last.result),
      );
    }
  });
}

export interface RepertoireItem {
  trackId: string;
  timesSung: number;
  greatCount: number;
  lastSungAt: string;
  usualKey: number; // うまく歌えた中で一番新しいキー。なければ最後に歌ったキー
  feedbackScore: number;
}

/** 十八番リスト：一度でも歌った曲を、評価の高い順（同じなら歌った回数の多い順）に返す */
export async function listRepertoire(db: Db): Promise<RepertoireItem[]> {
  return db.getAllAsync<RepertoireItem>(
    `SELECT
       s.track_id AS trackId,
       COUNT(*) AS timesSung,
       SUM(s.result = 'great') AS greatCount,
       MAX(s.created_at) AS lastSungAt,
       (SELECT k.key_shift FROM sung_log k WHERE k.track_id = s.track_id
         ORDER BY (k.result = 'great') DESC, k.created_at DESC, k.id DESC LIMIT 1) AS usualKey,
       COALESCE(u.feedback_score, 0) AS feedbackScore
     FROM sung_log s
     LEFT JOIN user_track_states u ON u.track_id = s.track_id
     GROUP BY s.track_id
     ORDER BY feedbackScore DESC, timesSung DESC, lastSungAt DESC`,
  );
}
