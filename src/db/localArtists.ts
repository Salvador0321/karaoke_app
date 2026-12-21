import type { LocalArtist } from '@/adapters/musicbrainz';

import { parseArray } from './json';
import type { Db } from './types';

export async function saveLocalArtist(db: Db, a: LocalArtist): Promise<void> {
  await db.runAsync(
    'INSERT OR REPLACE INTO local_artists (lookup_key, mbid, name, country, genres_json) VALUES (?, ?, ?, ?, ?)',
    a.lookupKey,
    a.mbid,
    a.name,
    a.country,
    JSON.stringify(a.genres),
  );
}

export async function saveSingles(db: Db, mbid: string, titles: string[]): Promise<void> {
  await db.runAsync('UPDATE local_artists SET singles_json = ? WHERE mbid = ?', JSON.stringify(titles), mbid);
}

export async function loadLocalArtists(db: Db): Promise<LocalArtist[]> {
  const rows = await db.getAllAsync<{ lookup_key: string; mbid: string | null; name: string; country: string | null; genres_json: string; singles_json: string | null }>(
    'SELECT lookup_key, mbid, name, country, genres_json, singles_json FROM local_artists',
  );
  return rows.map((r) => ({
    lookupKey: r.lookup_key,
    mbid: r.mbid,
    name: r.name,
    country: r.country,
    genres: parseArray<LocalArtist['genres'][number]>(r.genres_json) ?? [],
    singles: parseArray<string>(r.singles_json), // 壊れていたら null（＝まだ取っていない）にして取り直す
  }));
}
