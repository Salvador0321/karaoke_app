import type { Artist, Catalog } from '@/types/catalog';

/**
 * 検索用の正規化：全角→半角、大文字→小文字、ひらがな→カタカナ、空白と記号を除く。
 * 「ぶるーさいだー」でも「ブルーサイダー」が、「kaito rain」でも「Kaito Rain」が見つかるようにする。
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)) // ひらがなをカタカナに
    .replace(/[\s・･\-_.,!?'"‘’“”&()（）「」『』【】]/g, ''); // ‘’ は「B’z」のような表記用
}

/** 名前に検索語を含むアーティストだけ返す。検索語が空なら全員 */
export function filterArtists<T extends Pick<Artist, 'name'>>(artists: readonly T[], query: string): T[] {
  // <T extends ...> は「name を持つ型ならどんな型でも受け取り、同じ型で返す」という書き方
  const q = normalizeForSearch(query);
  return q === '' ? [...artists] : artists.filter((a) => normalizeForSearch(a.name).includes(q));
}

/**
 * 選んだジャンルの曲が多いアーティストほど前に並べる（同じなら名前順）。
 * ジャンルを先に選んでもらうのは、この並びで探しやすくするため。
 */
export function rankArtistsByGenres(catalog: Pick<Catalog, 'artists' | 'tracks' | 'track_tags'>, genreTagIds: readonly string[]): Artist[] {
  const genres = new Set(genreTagIds);
  const genreTracks = new Set(catalog.track_tags.filter((tt) => genres.has(tt.tag_id)).map((tt) => tt.track_id));

  const hits = new Map<string, number>();
  for (const t of catalog.tracks) {
    if (!genreTracks.has(t.id)) continue;
    for (const id of t.artist_ids) hits.set(id, (hits.get(id) ?? 0) + 1);
  }

  return [...catalog.artists].sort((a, b) => (hits.get(b.id) ?? 0) - (hits.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'ja'));
}
