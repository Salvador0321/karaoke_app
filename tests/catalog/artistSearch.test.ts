import { DUMMY_CATALOG as catalog } from '../fixtures/dummyCatalog';
import { filterArtists, normalizeForSearch, rankArtistsByGenres } from '@/catalog/artistSearch';

describe('normalizeForSearch', () => {
  test('全角・大文字・ひらがな・空白・記号の違いを吸収する', () => {
    expect(normalizeForSearch('Ｋａｉｔｏ Rain')).toBe('kaitorain');
    expect(normalizeForSearch('ぶるーさいだー')).toBe(normalizeForSearch('ブルーサイダー'));
    expect(normalizeForSearch('パレード・ナイト')).toBe('パレードナイト');
    expect(normalizeForSearch('B’z')).toBe(normalizeForSearch("B'z"));
  });
});

describe('filterArtists', () => {
  const artists = [{ name: 'ブルーサイダー' }, { name: 'Kaito Rain' }, { name: '星野ミライ' }];

  test('部分一致で、ひらがな・小文字でも見つかる', () => {
    expect(filterArtists(artists, 'さいだ')).toEqual([{ name: 'ブルーサイダー' }]);
    expect(filterArtists(artists, 'kaito')).toEqual([{ name: 'Kaito Rain' }]);
    expect(filterArtists(artists, '星野')).toEqual([{ name: '星野ミライ' }]);
  });

  test('空白だけの検索語なら全員', () => {
    expect(filterArtists(artists, '  ')).toHaveLength(3);
  });

  test('見つからなければ空', () => {
    expect(filterArtists(artists, 'xyz')).toEqual([]);
  });
});

describe('rankArtistsByGenres', () => {
  // 小さな手作りカタログ：x1 は J-POP とロック両方、x2・x3 は J-POP だけ（x3 のほうが人気）、x4 はどちらもなし
  const mini = {
    artists: ['x1', 'x2', 'x3', 'x4'].map((id) => ({ id, name: id, normalized_name: id, country: 'JP', debut_year: null })),
    tracks: [
      { id: 't1', title: '', normalized_title: '', release_year: null, artist_ids: ['x1'], popularity: 0.1 },
      { id: 't2', title: '', normalized_title: '', release_year: null, artist_ids: ['x1'], popularity: 0.1 },
      { id: 't3', title: '', normalized_title: '', release_year: null, artist_ids: ['x2'], popularity: 0.3 },
      { id: 't4', title: '', normalized_title: '', release_year: null, artist_ids: ['x3'], popularity: 0.9 },
      { id: 't5', title: '', normalized_title: '', release_year: null, artist_ids: ['x4'], popularity: 1 },
    ],
    track_tags: [
      { track_id: 't1', tag_id: 'jpop', weight: 1 },
      { track_id: 't1', tag_id: 'rock', weight: 1 },
      { track_id: 't2', tag_id: 'jpop', weight: 1 },
      { track_id: 't3', tag_id: 'jpop', weight: 1 },
      { track_id: 't4', tag_id: 'jpop', weight: 1 },
      { track_id: 't5', tag_id: 'enka', weight: 1 },
    ],
  };

  test('選んだジャンルに多く当てはまる人が先、同じなら人気の高い人が先', () => {
    // 前は「当てはまる曲の数」で数えていたので、どの人もほぼ同点になり名前順と変わらなかった
    expect(rankArtistsByGenres(mini, ['jpop', 'rock']).map((a) => a.id)).toEqual(['x1', 'x3', 'x2', 'x4']);
  });

  test('選んだジャンルの人が先頭', () => {
    // 固定カタログのロックは a02（ブルーサイダー）・a07（灰色ロケット）・a03
    const ids = rankArtistsByGenres(catalog, ['genre:ロック']).map((a) => a.id);
    expect(new Set(ids.slice(0, 3))).toEqual(new Set(['a02', 'a07', 'a03']));
    expect(ids).toHaveLength(catalog.artists.length); // 合わない人も消さずに後ろに並べる
  });

  test('ジャンルを選んでいなければ名前順', () => {
    const names = rankArtistsByGenres(catalog, []).map((a) => a.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'ja')));
  });
});
