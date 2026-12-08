import { fetchListenBrainz } from '@/adapters/listenbrainz';
import { fetchSpotify, refreshSpotifyToken, SpotifyAuthError } from '@/adapters/spotify';
import { addSpotifyPlays, getSetting, loadSpotifyPlayCounts, replaceEvidence, setSetting } from '@/db/history';
import type { Db } from '@/db/types';

import { playsToEvidence } from './history';

const MIN_INTERVAL_MS = 60 * 60 * 1000; // 開くたびに取りに行かないよう、1時間に1回まで

export interface SyncResult {
  synced: boolean; // 何か取り込んだか
  errors: string[];
}

/**
 * つないであるサービス（Spotify / ListenBrainz）から再生履歴を取り込む。つないでいなければ何もしない。
 * 片方が失敗しても、もう片方は取り込む。
 */
export async function syncHistory(
  db: Db,
  opts: { spotifyClientId: string; now: Date; force?: boolean; fetchFn?: typeof fetch },
): Promise<SyncResult> {
  const { spotifyClientId, now, force = false, fetchFn = fetch } = opts;
  const last = await getSetting(db, 'history_synced_at');
  if (!force && last && now.getTime() - new Date(last).getTime() < MIN_INTERVAL_MS) return { synced: false, errors: [] };

  const errors: string[] = [];
  let synced = false;

  const refreshToken = await getSetting(db, 'spotify_refresh_token');
  if (refreshToken && spotifyClientId) {
    try {
      const tokens = await refreshSpotifyToken(spotifyClientId, refreshToken, fetchFn);
      await setSetting(db, 'spotify_refresh_token', tokens.refreshToken); // Spotify は更新のたびに新しい refresh token を返すことがある
      const { top, recent } = await fetchSpotify(tokens.accessToken, fetchFn);
      await replaceEvidence(db, 'spotify_top', top);
      await addSpotifyPlays(db, recent);
      await replaceEvidence(db, 'spotify_recent', playsToEvidence(await loadSpotifyPlayCounts(db), now));
      synced = true;
    } catch (e) {
      if (e instanceof SpotifyAuthError) await setSetting(db, 'spotify_refresh_token', null); // 次はログインし直してもらう
      errors.push(`Spotify: ${(e as Error).message}`);
    }
  }

  const lbUser = await getSetting(db, 'listenbrainz_user');
  if (lbUser) {
    try {
      await replaceEvidence(db, 'listenbrainz', await fetchListenBrainz(lbUser, now, fetchFn));
      synced = true;
    } catch (e) {
      errors.push(`ListenBrainz: ${(e as Error).message}`);
    }
  }

  if (synced) await setSetting(db, 'history_synced_at', now.toISOString());
  return { synced, errors };
}
