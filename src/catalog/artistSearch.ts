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
 * 選んだジャンルに多く当てはまるアーティストほど前に並べる。同じなら人気（いちばん人気の曲）の高い順、その次は名前順。
 * ジャンルを先に選んでもらうのは、この並びで探しやすくするため。
 * 曲の数で数えると、どの人も曲数がほぼ同じなので同点になり、名前順と変わらなくなる。
 */
export function rankArtistsByGenres(catalog: Pick<Catalog, 'artists' | 'tracks' | 'track_tags'>, genreTagIds: readonly string[]): Artist[] {
  const genres = new Set(genreTagIds);
  const tagsOfTrack = new Map<string, string[]>();
  for (const tt of catalog.track_tags) {
    if (genres.has(tt.tag_id)) tagsOfTrack.set(tt.track_id, [...(tagsOfTrack.get(tt.track_id) ?? []), tt.tag_id]);
  }

  const matched = new Map<string, Set<string>>(); // アーティスト → 当てはまったジャンル
  const popularity = new Map<string, number>();
  for (const t of catalog.tracks) {
    for (const id of t.artist_ids) {
      popularity.set(id, Math.max(popularity.get(id) ?? 0, t.popularity));
      for (const tag of tagsOfTrack.get(t.id) ?? []) matched.set(id, (matched.get(id) ?? new Set()).add(tag));
    }
  }

  const score = (id: string) => matched.get(id)?.size ?? 0;
  const pop = (id: string) => (score(id) > 0 ? popularity.get(id) ?? 0 : 0); // 合わない人は名前順のまま
  return [...catalog.artists].sort((a, b) => score(b.id) - score(a.id) || pop(b.id) - pop(a.id) || a.name.localeCompare(b.name, 'ja'));
}
