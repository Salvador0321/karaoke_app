import { setSetting } from '@/db/history';
import { isOnboarded } from '@/db/preferences';
import { onboardWithSpotify } from '@/import/spotifyOnboarding';

import { openMigratedDb } from '../helpers/testDb';

// 本物の autoAdd は同梱カタログ（assets/catalog/genre-map.json）を読み込む。テストでは autoAdd を差し替えて渡すので、中身は要らない
jest.mock('@/import/autoAdd', () => ({ runAutoAdd: jest.fn(async () => ({ added: 0, errors: [] })) }));
// sync 経由で listenbrainz → musicbrainz（同梱カタログの genre-map.json）も読み込むので、そちらも差し替える
jest.mock('@/adapters/listenbrainz', () => ({ fetchListenBrainz: jest.fn(async () => []) }));

const NOW = new Date('2026-12-01T00:00:00Z');

/** URL ごとに返す JSON を決めた偽の fetch（ないものは 500） */
function fakeFetch(routes: Record<string, { status?: number; body?: unknown }>) {
  return (async (url: string) => {
    const key = Object.keys(routes).find((k) => url.includes(k));
    const r = key ? routes[key] : { status: 500 };
    return { ok: (r.status ?? 200) < 300, status: r.status ?? 200, json: async () => r.body } as Response;
  }) as unknown as typeof fetch;
}

const SPOTIFY_ROUTES = {
  'accounts.spotify.com/api/token': { body: { access_token: 'AT', refresh_token: 'RT2' } },
  '/me/top/tracks': { body: { items: [{ name: '曲1', artists: [{ name: 'A' }] }] } },
  '/me/top/artists': { body: { items: [{ name: 'A' }] } },
  '/me/player/recently-played': { body: { items: [] } },
};

test('取り込めたら最初の設定を終え、アーティストの自動追加も始める', async () => {
  const { db } = await openMigratedDb();
  await setSetting(db, 'spotify_refresh_token', 'RT1');
  const autoAdd = jest.fn(async () => ({ added: 0, errors: [] }));
  const r = await onboardWithSpotify(db, { spotifyClientId: 'cid', now: NOW, fetchFn: fakeFetch(SPOTIFY_ROUTES), autoAdd });
  expect(r).toEqual({ ok: true });
  expect(await isOnboarded(db)).toBe(true);
  expect(autoAdd).toHaveBeenCalledTimes(1);
});

test('自動追加が失敗しても、最初の設定は終える', async () => {
  const { db } = await openMigratedDb();
  await setSetting(db, 'spotify_refresh_token', 'RT1');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const autoAdd = jest.fn(() => Promise.reject(new Error('MusicBrainz に届きません')));
  const r = await onboardWithSpotify(db, { spotifyClientId: 'cid', now: NOW, fetchFn: fakeFetch(SPOTIFY_ROUTES), autoAdd });
  await Promise.resolve(); // 裏で動く自動追加の失敗が拾われるまで待つ
  expect(r).toEqual({ ok: true });
  expect(await isOnboarded(db)).toBe(true);
  warn.mockRestore();
});

test('取り込みに失敗したら最初の設定は終えず、理由を返す', async () => {
  const { db } = await openMigratedDb();
  await setSetting(db, 'spotify_refresh_token', 'RT1');
  const autoAdd = jest.fn(async () => ({ added: 0, errors: [] }));
  const r = await onboardWithSpotify(db, {
    spotifyClientId: 'cid',
    now: NOW,
    fetchFn: fakeFetch({ ...SPOTIFY_ROUTES, '/me/top/tracks': { status: 500 } }),
    autoAdd,
  });
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.errors[0]).toMatch(/^Spotify: /);
  expect(await isOnboarded(db)).toBe(false);
  expect(autoAdd).not.toHaveBeenCalled();
});

test('つないでいなければ（何も取り込めなければ）失敗として返す', async () => {
  const { db } = await openMigratedDb();
  const r = await onboardWithSpotify(db, { spotifyClientId: 'cid', now: NOW, fetchFn: fakeFetch({}), autoAdd: jest.fn() });
  expect(r).toEqual({ ok: false, errors: ['Spotify から再生履歴を取り込めませんでした'] });
  expect(await isOnboarded(db)).toBe(false);
});
