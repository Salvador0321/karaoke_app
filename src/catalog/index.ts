import raw from '../../assets/catalog/catalog.json'; // Jest は '@/assets/...' を解決できないので相対パス
import type { Catalog, Tag } from '@/types/catalog';

// JSON から推論される型は source が string になるなど緩いので、宣言した Catalog 型として扱う
export const catalog = raw as Catalog;

const artistsById = new Map(catalog.artists.map((a) => [a.id, a]));
const tagsById = new Map(catalog.tags.map((t) => [t.id, t]));

export const genreTags: Tag[] = catalog.tags.filter((t) => t.kind === 'genre');

export function artistNames(artistIds: string[]): string {
  return artistIds.map((id) => artistsById.get(id)?.name ?? '不明').join('、');
}

/** その曲のジャンル名を重みの大きい順に返す */
export function genreNamesOf(trackId: string): string[] {
  return catalog.track_tags
    .filter((tt) => tt.track_id === trackId)
    .map((tt) => ({ tag: tagsById.get(tt.tag_id), weight: tt.weight }))
    .filter((x) => x.tag?.kind === 'genre')
    .sort((a, b) => b.weight - a.weight)
    .map((x) => x.tag!.name); // ! は「ここでは null ではない」と TypeScript に伝える（直前の filter で保証済み）
}
