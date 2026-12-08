import { catalog as bundled, genreNamesOf } from '@/catalog';
import { pickCardTracks } from '@/catalog/pickCardTracks';
import type { Track, TrackTag } from '@/types/catalog';

import { DUMMY_CATALOG as catalog } from '../fixtures/dummyCatalog';

const track = (id: string, artist: string, popularity: number): Track => ({
  id,
  title: id,
  normalized_title: id,
  release_year: null,
  artist_ids: [artist],
  popularity,
});

const tracks = [
  track('popular', 'x', 0.99),
  track('genreOnly', 'x', 0.5),
  track('artistOnly', 'a1', 0.3),
  track('both', 'a1', 0.1),
  track('artistPopular', 'a1', 0.8),
];
const track_tags: TrackTag[] = [
  { track_id: 'genreOnly', tag_id: 'genre:rock', weight: 1 },
  { track_id: 'both', tag_id: 'genre:rock', weight: 1 },
];

describe('pickCardTracks', () => {
  test('アーティスト一致＋ジャンル一致 → アーティスト一致 → ジャンル一致 → 人気 の順', () => {
    const ids = pickCardTracks({ tracks, track_tags }, ['a1'], ['genre:rock'], 10).map((t) => t.id);
    expect(ids).toEqual(['both', 'artistPopular', 'artistOnly', 'genreOnly', 'popular']);
  });

  test('同じ優先度ならアーティストを順番に回す（人気の高い1組で埋めない）', () => {
    const many = [
      track('big1', 'big', 0.99),
      track('big2', 'big', 0.98),
      track('big3', 'big', 0.97),
      track('small1', 'small', 0.2),
      track('small2', 'small', 0.1),
    ];
    const ids = pickCardTracks({ tracks: many, track_tags: [] }, ['big', 'small'], [], 4).map((t) => t.id);
    expect(ids).toEqual(['big1', 'small1', 'big2', 'small2']);
  });

  test('何も選んでいなければ人気順', () => {
    const ids = pickCardTracks({ tracks, track_tags }, [], [], 2).map((t) => t.id);
    expect(ids).toEqual(['popular', 'artistPopular']);
  });

  test('元の配列は並べ替えない', () => {
    const before = tracks.map((t) => t.id);
    pickCardTracks({ tracks, track_tags }, ['a1'], [], 3);
    expect(tracks.map((t) => t.id)).toEqual(before);
  });

  test('固定カタログから10曲選べる', () => {
    expect(pickCardTracks(catalog, ['a01'], ['genre:ロック'])).toHaveLength(10);
  });
});

describe('genreNamesOf', () => {
  // genreNamesOf は同梱カタログを読むので、中身に頼らない形で確かめる
  test('同梱カタログのどの曲でも、ジャンルだけを重みの大きい順に返す', () => {
    const genreNames = new Set(bundled.tags.filter((t) => t.kind === 'genre').map((t) => t.name));
    const tagWeight = new Map(bundled.track_tags.map((tt) => [`${tt.track_id}|${tt.tag_id}`, tt.weight]));
    for (const t of bundled.tracks) {
      const names = genreNamesOf(t.id);
      expect(names.every((n) => genreNames.has(n))).toBe(true);
      const weights = names.map((n) => tagWeight.get(`${t.id}|genre:${n}`) ?? 0);
      expect(weights).toEqual([...weights].sort((a, b) => b - a));
    }
  });
});
