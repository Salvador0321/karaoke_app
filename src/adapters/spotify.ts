// Spotify Web API（開発モード：アプリの持ち主が Premium、使えるのは許可した5人まで）。
// ログインは PKCE（サーバーなしで安全にログインする方式）。トークンはこの端末の外に出さない。
import { HISTORY } from '@/recommend/weights';
import { type Evidence, rankScore } from '@/import/history';

export const SPOTIFY_DISCOVERY = {
  authorizationEndpoint: 'https://accounts.spotify.com/authorize',
  tokenEndpoint: 'https://accounts.spotify.com/api/token',
};
export const SPOTIFY_SCOPES = ['user-top-read', 'user-read-recently-played'];

// Spotify の開発者ダッシュボードで作ったアプリの Client ID。秘密の値ではないが、コードには書かず .env に置く。
// EXPO_PUBLIC_ で始まる環境変数は、Expo がビルド時にコードへ埋め込む
export const SPOTIFY_CLIENT_ID = process.env.EXPO_PUBLIC_SPOTIFY_CLIENT_ID ?? '';

const API = 'https://api.spotify.com/v1';
const RANGES = ['short_term', 'medium_term', 'long_term'] as const; // 約4週間・約6か月・約1年

type Fetch = typeof fetch; // typeof は「この値の型」。テストでは偽の fetch を渡す

interface SpotifyTrack {
  name: string;
  artists: { name: string }[];
}

export interface SpotifyPlay {
  playedAt: string; // ISO 8601（UTC）
  artistName: string;
  title: string;
}

/** アクセストークンが切れた・取り消された（もう一度ログインが要る） */
export class SpotifyAuthError extends Error {}

async function getJson<T>(f: Fetch, token: string, path: string): Promise<T> {
  const res = await f(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new SpotifyAuthError('Spotify のログインが切れました');
  if (res.status === 403) throw new Error('Spotify に断られました。開発者ダッシュボードの User Management に自分のアカウントを追加してください');
  if (!res.ok) throw new Error(`Spotify ${path}: ${res.status}`);
  return (await res.json()) as T;
}

/** トップ曲・トップアーティスト（3つの期間）と、最近再生した50曲を取る */
export async function fetchSpotify(token: string, f: Fetch = fetch): Promise<{ top: Evidence[]; recent: SpotifyPlay[] }> {
  const [trackLists, artistLists, recent] = await Promise.all([
    Promise.all(RANGES.map((r) => getJson<{ items: SpotifyTrack[] }>(f, token, `/me/top/tracks?time_range=${r}&limit=50`))),
    Promise.all(RANGES.map((r) => getJson<{ items: { name: string }[] }>(f, token, `/me/top/artists?time_range=${r}&limit=50`))),
    getJson<{ items: { played_at: string; track: SpotifyTrack }[] }>(f, token, '/me/player/recently-played?limit=50'),
  ]);

  const top: Evidence[] = [];
  for (const { items } of trackLists) {
    items.forEach((t, i) =>
      top.push({ kind: 'track', artistName: t.artists[0]?.name ?? '', title: t.name, artistMbid: null, recordingMbid: null, score: rankScore(i, items.length) }),
    );
  }
  for (const { items } of artistLists) {
    items.forEach((a, i) =>
      top.push({ kind: 'artist', artistName: a.name, title: '', artistMbid: null, recordingMbid: null, score: rankScore(i, items.length, HISTORY.artistRankBottom) }),
    );
  }
  return {
    top,
    recent: recent.items
      .filter((p) => p.track) // 消された曲などは track が null で来る
      .map((p) => ({ playedAt: p.played_at, artistName: p.track.artists[0]?.name ?? '', title: p.track.name })),
  };
}

/** 保存しておいた refresh token で新しいアクセストークンをもらう。refresh token が新しく返ってきたらそれに差し替える */
export async function refreshSpotifyToken(
  clientId: string,
  refreshToken: string,
  f: Fetch = fetch,
): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await f(SPOTIFY_DISCOVERY.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId }).toString(),
  });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; error?: string };
  if (json.error === 'invalid_grant') throw new SpotifyAuthError('Spotify のログインが切れました');
  if (!res.ok || !json.access_token) throw new Error(`Spotify のトークン更新に失敗しました: ${json.error ?? res.status}`);
  return { accessToken: json.access_token, refreshToken: json.refresh_token ?? refreshToken };
}
