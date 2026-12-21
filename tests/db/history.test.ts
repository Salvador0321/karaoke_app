import { addSpotifyPlays, loadSpotifyPlayCounts, SPOTIFY_PLAYS_KEEP_DAYS } from '@/db/history';

import { openMigratedDb } from '../helpers/testDb';

const NOW = new Date('2026-12-01T00:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 24 * 60 * 60 * 1000).toISOString();
const play = (playedAt: string, title = '曲1') => ({ playedAt, artistName: 'A', title });

test('Spotify の再生：残す期間より古い再生は貯めるときに消し、新しく来た古い再生も入れない', async () => {
  const { db } = await openMigratedDb();
  await addSpotifyPlays(db, [play(daysAgo(SPOTIFY_PLAYS_KEEP_DAYS - 10)), play(daysAgo(SPOTIFY_PLAYS_KEEP_DAYS + 10), '曲2')], new Date(daysAgo(20)));
  expect(await loadSpotifyPlayCounts(db)).toHaveLength(2); // 20日前の時点ではどちらも期間内

  await addSpotifyPlays(db, [play(daysAgo(1)), play(daysAgo(SPOTIFY_PLAYS_KEEP_DAYS + 5), '曲3')], NOW);
  const counts = await loadSpotifyPlayCounts(db);
  // 曲1：355日前と昨日の2回が残る。曲2（375日前 → 今は期間外になった）と曲3（届いた時点で期間外）は消える
  expect(counts.map((c) => [c.title, c.count])).toEqual([['曲1', 2]]);
  expect(counts[0].lastPlayedAt.toISOString()).toBe(daysAgo(1));
});

test('Spotify の再生：同じ再生（同じ時刻）は二重に数えない', async () => {
  const { db } = await openMigratedDb();
  await addSpotifyPlays(db, [play(daysAgo(1))], NOW);
  await addSpotifyPlays(db, [play(daysAgo(1))], NOW);
  expect((await loadSpotifyPlayCounts(db))[0].count).toBe(1);
});
