import type { UserSignals } from '@/types/recommend';

import type { Db } from './types';
import { loadVocalProfile } from './vocal';

const toMap = (rows: { id: string; value: number }[]) => new Map(rows.map((r) => [r.id, r.value]));

/** 推薦エンジンに渡すユーザーのデータを DB から読み込む */
export async function loadUserSignals(db: Db): Promise<UserSignals> {
  const [artists, tags, familiarity, feedback, sung, vocal] = await Promise.all([
    db.getAllAsync<{ id: string; value: number }>('SELECT artist_id AS id, MAX(weight) AS value FROM artist_preferences GROUP BY artist_id'),
    db.getAllAsync<{ id: string; value: number }>('SELECT tag_id AS id, MAX(weight) AS value FROM tag_preferences GROUP BY tag_id'),
    db.getAllAsync<{ id: string; value: number }>('SELECT track_id AS id, familiarity AS value FROM user_track_states'),
    db.getAllAsync<{ id: string; value: number }>(
      'SELECT track_id AS id, feedback_score AS value FROM user_track_states WHERE feedback_score IS NOT NULL',
    ),
    // 歌った記録は sung_log と user_track_states.last_sung_at の新しいほうを使う
    db.getAllAsync<{ id: string; at: string }>(
      `SELECT id, MAX(at) AS at FROM (
         SELECT track_id AS id, created_at AS at FROM sung_log
         UNION ALL
         SELECT track_id AS id, last_sung_at AS at FROM user_track_states WHERE last_sung_at IS NOT NULL
       ) GROUP BY id`,
    ),
    loadVocalProfile(db),
  ]);

  return {
    artistWeights: toMap(artists),
    tagWeights: toMap(tags),
    familiarity: toMap(familiarity),
    feedback: toMap(feedback),
    lastSungAt: new Map(sung.map((r) => [r.id, new Date(r.at)])),
    vocal,
  };
}
