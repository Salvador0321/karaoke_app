import type { Member } from '@/group/member';
import { recommendForGroup } from '@/group/recommend';
import { indexCatalog } from '@/recommend/score';
import type { Catalog } from '@/types/catalog';

// MBID の形をした ID。キー（先頭8文字）は 0000000n
const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const key = (n: number) => String(n).padStart(8, '0');
const track = (n: number, artist: number) => ({
  id: id(n), title: `曲${n}`, normalized_title: `曲${n}`, release_year: 2020, artist_ids: [id(artist)], popularity: 0.5,
});
const catalog: Catalog = {
  artists: [90, 91, 92].map((n) => ({ id: id(n), name: `歌手${n}`, normalized_name: `歌手${n}`, country: 'JP', debut_year: null })),
  tracks: [track(1, 90), track(2, 90), track(3, 91), track(4, 92), { ...track(5, 92), id: 'local:x:y' }],
  tags: [], track_tags: [], track_features: [],
};
const index = indexCatalog(catalog);
const member = (name: string, sing: number[], know: number[], artists: number[] = []): Member => ({
  name, sing: new Set(sing.map(key)), know: new Set(know.map(key)), artists: new Set(artists.map(key)),
});

test('全員が知っている曲が上。理由に人数と歌える人が出る', () => {
  const picks = recommendForGroup(index, [member('あなた', [1], [3]), member('たろう', [], [1, 4])]);
  expect(picks[0].track.id).toBe(id(1));
  expect(picks[0].reasons).toEqual(['2人中2人が知っている', 'あなたが歌える']);
  expect(picks.map((p) => p.track.id)).not.toContain('local:x:y');
});

test('誰も知らなくても、好きなアーティストの曲は候補に入る', () => {
  const picks = recommendForGroup(index, [member('あなた', [], [], [91]), member('たろう', [], [], [91])]);
  expect(picks.map((p) => [p.track.id, p.reasons[0]])).toEqual([[id(3), '2人中2人が好きなアーティスト']]);
});

test('同じアーティストは後回し、exclude の曲は後ろ（5曲に足りないときだけ埋める）', () => {
  const ms = [member('あなた', [1, 2], [3])];
  expect(recommendForGroup(index, ms).map((p) => p.track.id)).toEqual([id(1), id(3), id(2)]);
  expect(recommendForGroup(index, ms, new Set([id(1)])).map((p) => p.track.id)).toEqual([id(2), id(3), id(1)]);
});

test('メンバーがいなければ空', () => {
  expect(recommendForGroup(index, [])).toEqual([]);
});
