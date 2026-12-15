import { loadLocalArtists } from '@/db/localArtists';
import { listRecommendationHistory } from '@/db/recommendationHistory';
import { loadSimilarArtists } from '@/db/similar';

import { openMigratedDb } from '../helpers/testDb';

test('JSON の列が壊れていても読み込みで落ちない', async () => {
  const { raw, db } = await openMigratedDb();
  raw.exec(`INSERT INTO local_artists (lookup_key, mbid, name, genres_json, looked_up_at, singles_json) VALUES ('k', 'm', 'n', '{壊れ', 'now', '"x"')`);
  raw.exec(`INSERT INTO similar_artists (reference_mbid, similar_json, fetched_at) VALUES ('r', 'null', '2026-12-01T00:00:00Z')`);
  raw.exec(`INSERT INTO recommendation_history (scene, track_id, role, score, reasons_json, created_at) VALUES (NULL, 't', 'main', 1, '{', '2026-12-01')`);

  expect(await loadLocalArtists(db)).toEqual([expect.objectContaining({ genres: [], singles: null })]);
  expect((await loadSimilarArtists(db)).get('r')).toEqual({ fetchedAt: new Date(0), similar: [] }); // 取り直させる
  expect((await listRecommendationHistory(db))[0].items[0].reasons).toEqual([]);
});
