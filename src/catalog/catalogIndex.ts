import { indexCatalog } from '@/recommend/score';

import { catalog } from './index';

/** 同梱カタログの索引。カタログは変わらないので起動時に1回だけ作り、画面どうしで共有する */
export const CATALOG_INDEX = indexCatalog(catalog);
