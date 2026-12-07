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
  test('選んだジャンルの曲が多いアーティストが先頭', () => {
    // 固定カタログのロックは a02（ブルーサイダー）が3曲、a07（灰色ロケット）が2曲、a03 が1曲
    const ids = rankArtistsByGenres(catalog, ['genre:ロック']).map((a) => a.id);
    expect(ids.slice(0, 3)).toEqual(['a02', 'a07', 'a03']);
    expect(ids).toHaveLength(catalog.artists.length); // 合わない人も消さずに後ろに並べる
  });

  test('ジャンルを選んでいなければ名前順', () => {
    const names = rankArtistsByGenres(catalog, []).map((a) => a.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'ja')));
  });
});
