// テスト用の固定カタログ（架空の8組・20曲。元は tools/fixtures/*.csv）。
// 同梱カタログは MusicBrainz から作り直すたびに中身が変わるので、曲 ID に頼るテストはこちらを使う。
import type { Catalog } from '@/types/catalog';

import raw from './dummy-catalog.json';

export const DUMMY_CATALOG = raw as Catalog;
