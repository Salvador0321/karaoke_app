import { getSetting, loadEvidence, setSetting } from '@/db/history';
import { syncHistory } from '@/import/sync';

import { openMigratedDb } from '../helpers/testDb';

const NOW = new Date('2026-12-01T00:00:00Z');

/** URL ごとに返す JSON を決めた偽の fetch。呼ばれた URL も記録する */
function fakeFetch(routes: Record<string, { status?: number; body?: unknown }>) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    const key = Object.keys(routes).find((k) => url.includes(k));
    const r = key ? routes[key] : { status: 500 };
    return { ok: (r.status ?? 200) < 300, status: r.status ?? 200, json: async () => r.body } as Response;
  }) as unknown as typeof fetch;
  return { f, calls };
}

const spTrack = (name: string, artist: string) => ({ name, artists: [{ name: artist }] });

const SPOTIFY_ROUTES = {
  'accounts.spotify.com/api/token': { body: { access_token: 'AT', refresh_token: 'RT2' } },
  '/me/top/tracks': { body: { items: [spTrack('曲1', 'A'), spTrack('曲2', 'B')] } },
  '/me/top/artists': { body: { items: [{ name: 'A' }] } },
  '/me/player/recently-played': {
    body: {
      items: [
        { played_at: '2026-11-30T10:00:00Z', track: spTrack('曲3', 'C') },
        { played_at: '2026-11-30T09:00:00Z', track: spTrack('曲3', 'C') },
      ],
    },
  },
};

test('つないでいなければ何もしない', async () => {
  const { db } = await openMigratedDb();
  const { f, calls } = fakeFetch({});
  expect(await syncHistory(db, { spotifyClientId: 'cid', now: NOW, fetchFn: f })).toEqual({ synced: false, errors: [] });
  expect(calls).toEqual([]);
});

test('Spotify：トップと最近の再生を取り込み、refresh token を差し替え、同じ再生は二重に数えない', async () => {
  const { db } = await openMigratedDb();
  await setSetting(db, 'spotify_refresh_token', 'RT1');
  const { f } = fakeFetch(SPOTIFY_ROUTES);

  expect((await syncHistory(db, { spotifyClientId: 'cid', now: NOW, fetchFn: f })).synced).toBe(true);
  await syncHistory(db, { spotifyClientId: 'cid', now: NOW, fetchFn: f, force: true }); // 同じ50曲をもう一度

  expect(await getSetting(db, 'spotify_refresh_token')).toBe('RT2');
  const ev = await loadEvidence(db);
  expect(ev.find((e) => e.title === '曲1')?.score).toBe(1); // 3つの期間で同じ1位 → 1件にまとまる
  expect(ev.filter((e) => e.title === '曲1')).toHaveLength(1);
  expect(ev.find((e) => e.kind === 'artist')?.artistName).toBe('A');
  const recent = await db.getAllAsync<{ n: number }>('SELECT COUNT(*) AS n FROM spotify_plays');
  expect(recent[0].n).toBe(2);
});

test('1時間以内はもう一度取りに行かない（force なら行く）', async () => {
  const { db } = await openMigratedDb();
  await setSetting(db, 'spotify_refresh_token', 'RT1');
  const { f, calls } = fakeFetch(SPOTIFY_ROUTES);
  await syncHistory(db, { spotifyClientId: 'cid', now: NOW, fetchFn: f });
  const n = calls.length;
  await syncHistory(db, { spotifyClientId: 'cid', now: new Date(NOW.getTime() + 30 * 60 * 1000), fetchFn: f });
  expect(calls.length).toBe(n);
});

test('Spotify のログインが切れていたら refresh token を消し、ListenBrainz は取り込む', async () => {
  const { db } = await openMigratedDb();
  await setSetting(db, 'spotify_refresh_token', 'RT1');
  await setSetting(db, 'listenbrainz_user', 'me');
  const { f } = fakeFetch({
    'accounts.spotify.com/api/token': { status: 400, body: { error: 'invalid_grant' } },
    'recordings?range=all_time&count=100&offset=0': {
      body: { payload: { recordings: [{ artist_name: 'X', track_name: '曲X', listen_count: 10, recording_mbid: 'r1', artist_mbids: ['ax'] }] } },
    },
    'recordings?range=all_time': { status: 204 }, // 2ページ目以降はない
    'recordings?range=month': { status: 204 },
    '/artists?range=all_time': { body: { payload: { artists: [{ artist_name: 'X', artist_mbid: 'ax', listen_count: 10 }] } } },
  });

  const result = await syncHistory(db, { spotifyClientId: 'cid', now: NOW, fetchFn: f });

  expect(result.synced).toBe(true);
  expect(result.errors).toHaveLength(1);
  expect(result.errors[0]).toMatch(/^Spotify/);
  expect(await getSetting(db, 'spotify_refresh_token')).toBeNull();
  const ev = await loadEvidence(db);
  expect(ev.find((e) => e.kind === 'track')).toMatchObject({ recordingMbid: 'r1', artistMbid: 'ax', score: 0.9 }); // 全期間は ×0.9
});

test('同時に呼ぶと1回だけ取りに行く。force は動いている同期のあとにもう一度取りに行く', async () => {
  const { db } = await openMigratedDb();
  await setSetting(db, 'spotify_refresh_token', 'RT1');
  const { f, calls } = fakeFetch(SPOTIFY_ROUTES);
  const opts = { spotifyClientId: 'cid', now: NOW, fetchFn: f };
  const [a, b] = await Promise.all([syncHistory(db, opts), syncHistory(db, opts)]);
  expect(a).toBe(b); // 2つ目は1つ目の結果を待っただけ
  const once = calls.length;

  calls.length = 0;
  const [, forced] = await Promise.all([syncHistory(db, { ...opts, now: new Date(NOW.getTime() + 1000) }), syncHistory(db, { ...opts, force: true })]);
  expect(forced.synced).toBe(true); // 間隔の中でも、force は取り込む
  expect(calls.length).toBe(once);
});
