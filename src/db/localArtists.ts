import type { LocalArtist } from '@/adapters/musicbrainz';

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

export async function loadLocalArtists(db: Db): Promise<LocalArtist[]> {
  const rows = await db.getAllAsync<{ lookup_key: string; mbid: string | null; name: string; country: string | null; genres_json: string }>(
    'SELECT lookup_key, mbid, name, country, genres_json FROM local_artists',
  );
  return rows.map((r) => ({
    lookupKey: r.lookup_key,
    mbid: r.mbid,
    name: r.name,
    country: r.country,
    genres: JSON.parse(r.genres_json) as LocalArtist['genres'],
  }));
}
