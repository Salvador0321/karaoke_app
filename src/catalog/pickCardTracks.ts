import type { Catalog, Track } from '@/types/catalog';

export const CARD_COUNT = 10;

/**
 * 最初の設定で「歌える／知ってる／知らない」を聞く曲を選ぶ。
 * 選んだアーティストの曲 → 選んだジャンルの曲 → 人気曲 の順に優先し、同じ優先度なら人気順。
 */
export function pickCardTracks(
  catalog: Pick<Catalog, 'tracks' | 'track_tags'>,
  artistIds: readonly string[],
  genreTagIds: readonly string[],
  count: number = CARD_COUNT, // 引数を省略したときの値
): Track[] {
  const artists = new Set(artistIds);
  const genres = new Set(genreTagIds);
  const genreTracks = new Set(catalog.track_tags.filter((tt) => genres.has(tt.tag_id)).map((tt) => tt.track_id));

  const priority = (t: Track) =>
    (t.artist_ids.some((id) => artists.has(id)) ? 2 : 0) + (genreTracks.has(t.id) ? 1 : 0);

  return [...catalog.tracks] // sort は元の配列を書き換えるのでコピーしてから並べる
    .sort((a, b) => priority(b) - priority(a) || b.popularity - a.popularity)
    .slice(0, count);
}
