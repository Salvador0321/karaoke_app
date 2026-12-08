import type { Catalog, Track } from '@/types/catalog';

export const CARD_COUNT = 10;

/**
 * 最初の設定で「歌える／知ってる／知らない」を聞く曲を選ぶ。
 * 選んだアーティストの曲 → 選んだジャンルの曲 → 人気曲 の順に優先する。
 * 同じ優先度の中ではアーティストを順番に回す（各アーティストの1番人気 → 2番人気 → …）。
 * 人気順だけだと、人気の高いアーティスト1組の曲で埋まってしまうため。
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

  // 同じ優先度・同じアーティストの中で何番目に人気か
  const turn = new Map<Track, number>();
  const seen = new Map<string, number>();
  for (const t of [...catalog.tracks].sort((a, b) => b.popularity - a.popularity)) {
    const key = `${priority(t)}|${t.artist_ids[0]}`;
    turn.set(t, seen.get(key) ?? 0);
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }

  return [...catalog.tracks] // sort は元の配列を書き換えるのでコピーしてから並べる
    .sort((a, b) => priority(b) - priority(a) || turn.get(a)! - turn.get(b)! || b.popularity - a.popularity)
    .slice(0, count);
}
