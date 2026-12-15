// ListenBrainz の公開統計（ユーザー名だけで読める。ログイン不要）。
// ListenBrainz 側で Spotify などをつないでおくと、聴いた曲をずっと記録してくれる。
import { HISTORY } from '@/recommend/weights';
import { type Evidence, playScore } from '@/import/history';

import { isMbid } from './musicbrainz';

const API = 'https://api.listenbrainz.org/1';
const PAGE = 100;
const ALL_TIME_PAGES = 5; // shortcut: 全期間は上位500曲まで。カタログが大きくなって取りこぼしが目立ったら増やす

type Fetch = typeof fetch;

interface LbRecording {
  artist_name: string;
  track_name: string;
  listen_count: number;
  recording_mbid?: string;
  artist_mbids?: string[];
}
interface LbArtist {
  artist_name: string;
  artist_mbid?: string;
  listen_count: number;
}

async function getPayload<T>(f: Fetch, path: string): Promise<T | null> {
  const res = await f(`${API}${path}`);
  if (res.status === 204) return null; // まだ集計されていない（つないだ直後など）
  if (res.status === 404) throw new Error('ListenBrainz にそのユーザー名が見つかりません');
  if (!res.ok) throw new Error(`ListenBrainz ${path}: ${res.status}`);
  return ((await res.json()) as { payload: T }).payload;
}

/** 全期間と先月の再生回数ランキング（曲）と、全期間のアーティストランキングを証拠にする */
export async function fetchListenBrainz(user: string, now: Date, f: Fetch = fetch): Promise<Evidence[]> {
  const u = encodeURIComponent(user.trim());
  const recordings = (range: string, offset: number) =>
    getPayload<{ recordings: LbRecording[] }>(f, `/stats/user/${u}/recordings?range=${range}&count=${PAGE}&offset=${offset}`).then(
      (p) => p?.recordings ?? [],
    );
  const [allTimePages, month, artists] = await Promise.all([
    Promise.all(Array.from({ length: ALL_TIME_PAGES }, (_, i) => recordings('all_time', i * PAGE))),
    recordings('month', 0),
    getPayload<{ artists: LbArtist[] }>(f, `/stats/user/${u}/artists?range=all_time&count=${PAGE}`).then((p) => p?.artists ?? []),
  ]);
  const allTime = allTimePages.flat();

  // 回数が欠けていても NaN にしない（外から来るデータなので）
  const count = (x: { listen_count?: number }) => (Number.isFinite(x.listen_count) ? (x.listen_count as number) : 0);
  const max = (xs: { listen_count?: number }[]) => xs.reduce((m, x) => Math.max(m, count(x)), 0);
  const [maxAll, maxMonth, maxArtists] = [max(allTime), max(month), max(artists)];
  const track = (r: LbRecording, score: number): Evidence => ({
    kind: 'track',
    artistName: r.artist_name,
    title: r.track_name,
    artistMbid: r.artist_mbids?.[0] ?? null,
    recordingMbid: r.recording_mbid ?? null,
    score,
  });
  return [
    ...allTime.map((r) => track(r, playScore(count(r), maxAll, null, now) * HISTORY.allTimeFactor)),
    ...month.map((r) => track(r, playScore(count(r), maxMonth, null, now))), // 先月聴いた曲は減衰なし
    ...artists.map((a) => ({
      kind: 'artist' as const, // as const で 'artist' という文字列そのものの型にする
      artistName: a.artist_name,
      title: '',
      artistMbid: a.artist_mbid ?? null,
      recordingMbid: null,
      score: playScore(count(a), maxArtists, null, now) * HISTORY.allTimeFactor,
    })),
  ];
}

export interface SimilarArtist {
  mbid: string;
  name: string;
  score: number; // 似ている度合い（大きいほど似ている。単位はなく、同じ一覧の中で比べる）
}

// ListenBrainz のサイトが使っているのと同じ計算方法。labs（実験中）の API なので、変わったらここを直す
const SIMILAR_API = 'https://labs.api.listenbrainz.org/similar-artists/json';
const SIMILAR_ALGORITHM = 'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30';

/** 似たアーティスト（似ている順に limit 組）。トークン不要。1回に1組しか聞けない */
export async function fetchSimilarArtists(mbid: string, limit: number, f: Fetch = fetch): Promise<SimilarArtist[]> {
  const params = new URLSearchParams({ artist_mbids: mbid, algorithm: SIMILAR_ALGORITHM });
  const res = await f(`${SIMILAR_API}?${params}`);
  if (!res.ok) throw new Error(`ListenBrainz（似たアーティスト）: ${res.status}`);
  const rows = (await res.json()) as { artist_mbid?: string; name?: string; score?: number }[];
  return rows
    .filter((r) => typeof r.artist_mbid === 'string' && isMbid(r.artist_mbid) && typeof r.name === 'string' && typeof r.score === 'number')
    .slice(0, limit)
    .map((r) => ({ mbid: r.artist_mbid!, name: r.name!, score: r.score! })); // ! は「上の filter で確かめたので undefined ではない」
}
