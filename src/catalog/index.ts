import raw from '../../assets/catalog/catalog.json'; // Jest は '@/assets/...' を解決できないので相対パス
import type { Catalog, Tag } from '@/types/catalog';

// JSON から推論される型は source が string になるなど緩いので、宣言した Catalog 型として扱う
export const catalog = raw as Catalog;

/** 自動追加を合流させる前の同梱カタログ（catalog は合流で中身が増えるので、元の中身を別に持っておく） */
export const bundledCatalog: Catalog = {
  artists: [...catalog.artists], // [...配列] は配列の浅いコピー
  tracks: [...catalog.tracks],
  tags: [...catalog.tags],
  track_tags: [...catalog.track_tags],
  track_features: [...catalog.track_features],
};

const artistsById = new Map(catalog.artists.map((a) => [a.id, a]));
const tagsById = new Map(catalog.tags.map((t) => [t.id, t]));

export const genreTags: Tag[] = catalog.tags.filter((t) => t.kind === 'genre');

let version = 0;
/** 自動追加で中身が変わるたびに増える番号（索引を作り直すかどうかの判断に使う） */
export const catalogVersion = () => version;

/** 履歴での表記（正規化済み）→ アーティスト ID。カタログの名前と違う表記（Aimyon など）をつなぐ */
export const artistAliases = new Map<string, string>();

/**
 * 自動追加したアーティスト・曲を同梱カタログに合流させる（すでにある ID は足さない）。
 * どの画面も同じ catalog を見ているので、合流させれば推薦・十八番・歌った記録にもそのまま出る
 */
export function mergeLocalCatalog(extra: Catalog, aliases: ReadonlyMap<string, string>): void {
  const before = catalog.artists.length + catalog.tags.length + catalog.tracks.length;
  for (const a of extra.artists) {
    if (artistsById.has(a.id)) continue;
    catalog.artists.push(a);
    artistsById.set(a.id, a);
  }
  for (const t of extra.tags) {
    if (tagsById.has(t.id)) continue;
    catalog.tags.push(t);
    tagsById.set(t.id, t);
    if (t.kind === 'genre') genreTags.push(t);
  }
  const trackIds = new Set(catalog.tracks.map((t) => t.id));
  const added = new Set(extra.tracks.filter((t) => !trackIds.has(t.id)).map((t) => t.id));
  catalog.tracks.push(...extra.tracks.filter((t) => added.has(t.id)));
  catalog.track_tags.push(...extra.track_tags.filter((tt) => added.has(tt.track_id)));
  catalog.track_features.push(...extra.track_features.filter((f) => added.has(f.track_id)));
  let aliasChanged = false;
  for (const [k, v] of aliases) {
    if (artistAliases.get(k) !== v) aliasChanged = true;
    artistAliases.set(k, v);
  }
  // 何も変わらなければ番号を変えない（索引の作り直しを省く）
  if (aliasChanged || catalog.artists.length + catalog.tags.length + catalog.tracks.length !== before) version++;
}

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
