import { type CatalogIndex, indexCatalog } from '@/recommend/score';

import { catalog, catalogVersion } from './index';

let cached: { version: number; index: CatalogIndex } | null = null;

/** カタログの索引。自動追加で中身が変わったときだけ作り直し、それ以外は前に作ったものを使い回す */
// 合流で catalog の配列は後から伸びるので、索引を作ったときの中身を写しておく（古い索引が途中まで新しい中身を見ないように）
const snapshot = () => ({
  ...catalog,
  artists: [...catalog.artists],
  tracks: [...catalog.tracks],
  tags: [...catalog.tags],
  track_tags: [...catalog.track_tags],
  track_features: [...catalog.track_features],
});

export function getCatalogIndex(): CatalogIndex {
  if (cached?.version !== catalogVersion()) cached = { version: catalogVersion(), index: indexCatalog(snapshot()) };
  return cached.index;
}
