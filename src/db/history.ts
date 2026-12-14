import type { SpotifyPlay } from '@/adapters/spotify';
import type { Evidence } from '@/import/history';

import type { Db } from './types';

export type EvidenceSource = 'spotify_top' | 'spotify_recent' | 'listenbrainz' | 'spotify_file' | 'apple_file' | 'youtube_file';
export type SettingKey = 'spotify_refresh_token' | 'listenbrainz_user' | 'history_synced_at' | 'nickname' | 'group_members';

/** そのサービスの証拠を丸ごと入れ替える（同じ曲が複数の期間に出たら大きいほうの点） */
export async function replaceEvidence(db: Db, source: EvidenceSource, evidence: readonly Evidence[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM listening_evidence WHERE source = ?', source);
    for (const e of evidence) {
      await db.runAsync(
        `INSERT INTO listening_evidence (source, kind, artist_name, title, artist_mbid, recording_mbid, score)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (source, kind, artist_name, title) DO UPDATE SET score = MAX(score, excluded.score)`,
        source,
        e.kind,
        e.artistName,
        e.title,
        e.artistMbid,
        e.recordingMbid,
        Math.min(1, Math.max(0, e.score)),
      );
    }
  });
}

export async function loadEvidence(db: Db): Promise<Evidence[]> {
  const rows = await db.getAllAsync<{
    kind: 'track' | 'artist';
    artist_name: string;
    title: string;
    artist_mbid: string | null;
    recording_mbid: string | null;
    score: number;
  }>('SELECT kind, artist_name, title, artist_mbid, recording_mbid, score FROM listening_evidence');
  return rows.map((r) => ({
    kind: r.kind,
    artistName: r.artist_name,
    title: r.title,
    artistMbid: r.artist_mbid,
    recordingMbid: r.recording_mbid,
    score: r.score,
  }));
}

/** Spotify の最近の再生を貯める。同じ再生（同じ時刻）は二重に数えない */
export async function addSpotifyPlays(db: Db, plays: readonly SpotifyPlay[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const p of plays) {
      await db.runAsync('INSERT OR IGNORE INTO spotify_plays (played_at, artist_name, title) VALUES (?, ?, ?)', p.playedAt, p.artistName, p.title);
    }
  });
}

/** 貯めた再生を曲ごとにまとめる（回数と最後に聴いた日時） */
export async function loadSpotifyPlayCounts(db: Db) {
  const rows = await db.getAllAsync<{ artist_name: string; title: string; count: number; last: string }>(
    'SELECT artist_name, title, COUNT(*) AS count, MAX(played_at) AS last FROM spotify_plays GROUP BY artist_name, title',
  );
  return rows.map((r) => ({ artistName: r.artist_name, title: r.title, count: r.count, lastPlayedAt: new Date(r.last) }));
}

export async function getSetting(db: Db, key: SettingKey): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', key);
  return row?.value ?? null;
}

/** null を渡すと消す */
export async function setSetting(db: Db, key: SettingKey, value: string | null): Promise<void> {
  if (value === null) await db.runAsync('DELETE FROM app_settings WHERE key = ?', key);
  else await db.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', key, value);
}
