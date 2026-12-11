import { fetchSimilarArtists } from '@/adapters/listenbrainz';
import { loadLocalArtists } from '@/db/localArtists';
import { loadSimilarArtists, saveSimilarArtists } from '@/db/similar';
import { addMissingArtists, refreshSimilarArtists, staleSimilarReferences } from '@/import/autoAdd';
import { referenceArtists, similarArtistSignals, withSimilar } from '@/import/similar';
import { indexCatalog, scoreTrack } from '@/recommend/score';

import { openMigratedDb } from '../helpers/testDb';
import { CATALOG, user } from '../recommend/fixtures';

// MBID の形をした架空の ID
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const REF = id(1);
const NOW = new Date('2026-12-11T00:00:00Z');
const noWait = async () => {};

function jsonFetch(routes: [string, unknown][]) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    const hit = routes.find(([k]) => url.includes(k));
    return { ok: !!hit, status: hit ? 200 : 500, json: async () => hit?.[1] } as Response;
  }) as unknown as typeof fetch;
  return { f, calls };
}

test('referenceArtists：重みの大きい順、MBID の人だけ', () => {
  expect(referenceArtists(new Map([['a01', 1], [id(2), 0.5], [id(3), 0.9], [id(4), 0]]))).toEqual([id(3), id(2)]);
});

test('similarArtistSignals：元の重み×係数×似ている度合いの比。好きな人本人は対象外、いちばん効いた元の名前を残す', () => {
  const s = similarArtistSignals(
    new Map([
      [REF, { similar: [{ mbid: id(10), name: '似てる人', score: 200 }, { mbid: id(11), name: '少し似てる人', score: 100 }, { mbid: id(2), name: '好きな人2', score: 150 }] }],
      [id(2), { similar: [{ mbid: id(11), name: '少し似てる人', score: 50 }] }],
    ]),
    new Map([[REF, 1], [id(2), 0.5]]),
    new Map([[REF, '元の人'], [id(2), '好きな人2']]),
  );
  expect(s.weights.get(id(10))).toBeCloseTo(0.6);
  expect(s.weights.get(id(11))).toBeCloseTo(0.3); // 元の人経由 0.3 と 好きな人2経由 0.3 の大きいほう
  expect(s.weights.has(id(2))).toBe(false);
  expect(s.via.get(id(10))).toBe('元の人');
  expect(s.names.get(id(10))).toBe('似てる人');
});

test('withSimilar：似た人の曲が候補に入り、理由は「○○が好きなら」', () => {
  const index = indexCatalog(CATALOG);
  const u = withSimilar(user({ artistWeights: new Map([['a1', 1]]), tagWeights: new Map() }), {
    weights: new Map([['a3', 0.6]]),
    via: new Map([['a3', 'アーティスト1']]),
    names: new Map(),
  });
  const u1 = CATALOG.tracks.find((t) => t.id === 'u1')!;
  expect(u.artistWeights.get('a3')).toBe(0.6);
  expect(scoreTrack(index, u1, u, { sceneTagId: null, now: NOW }).reasons).toContain('アーティスト1が好きなら');
});

test('fetchSimilarArtists：形のおかしい行は捨てて、上位 limit 組', async () => {
  const { f, calls } = jsonFetch([
    ['similar-artists', [{ artist_mbid: id(10), name: 'A', score: 3 }, { name: '壊れた行' }, { artist_mbid: id(11), name: 'B', score: 2 }, { artist_mbid: id(12), name: 'C', score: 1 }]],
  ]);
  expect(await fetchSimilarArtists(REF, 2, f)).toEqual([
    { mbid: id(10), name: 'A', score: 3 },
    { mbid: id(11), name: 'B', score: 2 },
  ]);
  expect(calls[0]).toContain(`artist_mbids=${REF}`);
});

describe('DB と通信', () => {
  async function dbLikingRef() {
    const t = await openMigratedDb();
    t.raw.exec(`INSERT INTO artist_preferences (artist_id, weight, source) VALUES ('${REF}', 1, 'onboarding')`);
    return t;
  }

  test('refreshSimilarArtists：取って保存し、30日以内は取り直さない', async () => {
    const { db } = await dbLikingRef();
    const { f, calls } = jsonFetch([['similar-artists', [{ artist_mbid: id(10), name: '似てる人', score: 5 }]]]);
    expect(await staleSimilarReferences(db, NOW)).toEqual([REF]); // 最初の設定で選んだ人も対象
    expect(await refreshSimilarArtists(db, NOW, f)).toEqual([]);
    expect(await staleSimilarReferences(db, NOW)).toEqual([]);
    expect((await loadSimilarArtists(db)).get(REF)?.similar).toEqual([{ mbid: id(10), name: '似てる人', score: 5 }]);
    await refreshSimilarArtists(db, new Date('2026-12-20T00:00:00Z'), f);
    expect(calls).toHaveLength(1);
    await refreshSimilarArtists(db, new Date('2027-01-20T00:00:00Z'), f);
    expect(calls).toHaveLength(2);
  });

  test('addMissingArtists：カタログにいない似た人を MBID で調べて追加する', async () => {
    const { db } = await dbLikingRef();
    await saveSimilarArtists(db, REF, [{ mbid: id(10), name: 'テスト似てる人', score: 5 }], NOW);
    const { f } = jsonFetch([
      [`/artist/${id(10)}?inc=genres`, { id: id(10), name: 'テスト似てる人', country: 'JP', genres: [] }],
      [`artist=${id(10)}`, { 'release-groups': [{ title: '似てる人のシングル' }] }],
    ]);
    expect(await addMissingArtists(db, { fetchFn: f, sleep: noWait })).toEqual({ added: 1, errors: [] });
    expect((await loadLocalArtists(db)).map((a) => [a.mbid, a.name, a.singles])).toEqual([[id(10), 'テスト似てる人', ['似てる人のシングル']]]);
  });
});
