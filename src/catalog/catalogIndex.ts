import { type CatalogIndex, indexCatalog } from '@/recommend/score';

import { catalog, catalogVersion } from './index';

let cached: { version: number; index: CatalogIndex } | null = null;

/** カタログの索引。自動追加で中身が変わったときだけ作り直し、それ以外は前に作ったものを使い回す */
export function getCatalogIndex(): CatalogIndex {
  if (cached?.version !== catalogVersion()) cached = { version: catalogVersion(), index: indexCatalog(catalog) };
  return cached.index;
}
