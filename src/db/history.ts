import type { SpotifyPlay } from '@/adapters/spotify';
import type { Evidence } from '@/import/history';

import { inTransaction, insertRows } from './tx';
import type { Db } from './types';

export type EvidenceSource = 'spotify_top' | 'spotify_recent' | 'listenbrainz' | 'spotify_file' | 'apple_file' | 'youtube_file';
export type SettingKey = 'spotify_refresh_token' | 'listenbrainz_user' | 'history_synced_at' | 'nickname' | 'group_members' | 'group_member_id' | 'local_track_ids_v2' | 'swipe_hint_seen' | 'home_screen_guide_closed';

/** そのサービスの証拠を丸ごと入れ替える（同じ曲が複数の期間に出たら大きいほうの点） */
export async function replaceEvidence(db: Db, source: EvidenceSource, evidence: readonly Evidence[]): Promise<void> {
  await inTransaction(db, async () => {
    await db.runAsync('DELETE FROM listening_evidence WHERE source = ?', source);
    await insertRows(
      db,
      'INSERT INTO listening_evidence (source, kind, artist_name, title, artist_mbid, recording_mbid, score)',
      evidence.map((e) => [
        source,
        e.kind,
        e.artistName,
        e.title,
        e.artistMbid,
        e.recordingMbid,
        Number.isFinite(e.score) ? Math.min(1, Math.max(0, e.score)) : 0, // 応答が欠けて NaN になっても取り込み全体を止めない
      ]),
      'ON CONFLICT (source, kind, artist_name, title) DO UPDATE SET score = MAX(score, excluded.score)',
    );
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

/**
 * 貯めた Spotify の再生を残す日数。これより古い再生は貯めるときに消す（消さないと取り込むたびに増え続ける）。
 * 集計への影響：古い再生は回数に入らなくなり、この期間に1回も聴いていない曲は spotify_recent の証拠から消える。
 * ただし再生の点は最後に聴いてから HISTORY.halfLifeDays（180日）で半分になるので、1年前の曲はもともと 1/4 以下しか効いていない。
 * 昔よく聴いた曲は、トップ曲（spotify_top）やファイルの取り込みのほうで拾う
 */
export const SPOTIFY_PLAYS_KEEP_DAYS = 365;

/** Spotify の最近の再生を貯める。同じ再生（同じ時刻）は二重に数えない。残す期間より古い再生は消す */
export async function addSpotifyPlays(db: Db, plays: readonly SpotifyPlay[], now: Date): Promise<void> {
  // played_at は ISO 8601（UTC）なので、文字列のまま比べられる
  const cutoff = new Date(now.getTime() - SPOTIFY_PLAYS_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await inTransaction(db, async () => {
    await db.runAsync('DELETE FROM spotify_plays WHERE played_at < ?', cutoff);
    await insertRows(
      db,
      'INSERT OR IGNORE INTO spotify_plays (played_at, artist_name, title)',
      plays.filter((p) => p.playedAt >= cutoff).map((p) => [p.playedAt, p.artistName, p.title]),
    );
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
