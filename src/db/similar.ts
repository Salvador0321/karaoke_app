import type { SimilarArtist } from '@/adapters/listenbrainz';

import { parseArray } from './json';
import type { Db } from './types';

export interface SimilarEntry {
  fetchedAt: Date;
  similar: SimilarArtist[];
}

export async function saveSimilarArtists(db: Db, referenceMbid: string, similar: SimilarArtist[], now: Date): Promise<void> {
  await db.runAsync(
    'INSERT OR REPLACE INTO similar_artists (reference_mbid, similar_json, fetched_at) VALUES (?, ?, ?)',
    referenceMbid,
    JSON.stringify(similar),
    now.toISOString(),
  );
}

/** 元のアーティストの MBID → 似た人の一覧 */
export async function loadSimilarArtists(db: Db): Promise<Map<string, SimilarEntry>> {
  const rows = await db.getAllAsync<{ reference_mbid: string; similar_json: string; fetched_at: string }>(
    'SELECT reference_mbid, similar_json, fetched_at FROM similar_artists',
  );
  return new Map(
    rows.map((r) => {
      const similar = parseArray<SimilarArtist>(r.similar_json);
      // 壊れていたら、ずっと前に取ったことにして取り直させる
      return [r.reference_mbid, similar ? { fetchedAt: new Date(r.fetched_at), similar } : { fetchedAt: new Date(0), similar: [] }];
    }),
  );
}
