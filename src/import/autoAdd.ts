import { Platform } from 'react-native';

import { fetchSimilarArtists } from '@/adapters/listenbrainz';
import { fetchSingles, type LocalArtist, type LookupOptions, lookupArtist, lookupArtistById, MB_CONTACT } from '@/adapters/musicbrainz';
import { artistAliases, bundledCatalog, mergeLocalCatalog } from '@/catalog';
import { normalizeForSearch } from '@/catalog/artistSearch';
import { getCatalogIndex } from '@/catalog/catalogIndex';
import { getSetting, loadEvidence, setSetting } from '@/db/history';
import { inTransaction } from '@/db/tx';
import { loadLocalArtists, saveLocalArtist, saveSingles } from '@/db/localArtists';
import { loadSimilarArtists, saveSimilarArtists } from '@/db/similar';
import type { Db } from '@/db/types';
import type { UserSignals } from '@/types/recommend';

import { deriveHistory } from './history';
import { buildLocalCatalog } from './localCatalog';
import { referenceArtists } from './similar';
import { loadRecommendUser } from './userSignals';
import { SIMILAR } from '@/recommend/weights';

/** 1回の取り込みで MusicBrainz に調べに行くアーティストの数（調べるのに2回・シングルに1回通信、1秒に1回なので10組で30秒ほど） */
export const MAX_LOOKUPS_PER_RUN = 10;

/** 端末に保存した自動追加の分を、カタログに合流させる。起動時と、取り込みのあとに呼ぶ */
export async function refreshLocalCatalog(db: Db): Promise<void> {
  const { extra, aliases, oldIds } = buildLocalCatalog(bundledCatalog, await loadLocalArtists(db), await loadEvidence(db));
  mergeLocalCatalog(extra, aliases);
  if (oldIds.size > 0 && (await getSetting(db, LOCAL_IDS_MOVED)) === null) await moveTrackRecords(db, oldIds);
}

/** 端末で足した曲の ID の付け方を変えた（2026-12）ので、前の ID で残っている記録を新しい ID に付け替える。1回だけ行う */
const LOCAL_IDS_MOVED = 'local_track_ids_v2';
const TRACK_TABLES = ['user_track_states', 'imported_track_stats', 'sung_log', 'recommendation_history'] as const;

async function moveTrackRecords(db: Db, oldIds: ReadonlyMap<string, string>): Promise<void> {
  await inTransaction(db, async () => {
    for (const [from, to] of oldIds) {
      // OR IGNORE：新しい ID の行がもうある表（曲ごとに1行の表）では古いほうを残す
      for (const t of TRACK_TABLES) await db.runAsync(`UPDATE OR IGNORE ${t} SET track_id = ? WHERE track_id = ?`, to, from);
    }
    await setSetting(db, LOCAL_IDS_MOVED, '1');
  });
}

/**
 * 再生履歴にいて、カタログにいないアーティストを MusicBrainz で調べて保存する（よく聴いている順に最大10組）。
 * 一度調べた名前は、見つからなかったものも含めて調べ直さない。通信に失敗したらそこで止め、残りは次回に回す。
 */
export async function addMissingArtists(db: Db, opts: LookupOptions = {}): Promise<{ added: number; errors: string[] }> {
  const history = deriveHistory(getCatalogIndex(), await loadEvidence(db), artistAliases);
  const looked = new Set((await loadLocalArtists(db)).map((a) => a.lookupKey));
  const targets = history.unmatchedArtists.filter((name) => !looked.has(normalizeForSearch(name))).slice(0, MAX_LOOKUPS_PER_RUN);

  let added = 0;
  try {
    for (const name of targets) {
      const artist = await lookupArtist(name, opts);
      await saveLocalArtist(db, artist);
      if (artist.mbid) added++;
    }
    // 似たアーティストのうち、カタログにもまだいない人（似ている順に数組）
    const { similar } = await loadRecommendUser(db);
    const locals = await loadLocalArtists(db);
    const localIds = new Set(locals.map((a) => a.mbid));
    const localKeys = new Set(locals.map((a) => a.lookupKey)); // 同じ表記の行を上書きすると、履歴の名前 → MBID の対応が変わってしまう
    const catalogIds = new Set(getCatalogIndex().catalog.artists.map((a) => a.id));
    const keyOfSimilar = (id: string) => normalizeForSearch(similar.names.get(id) ?? id);
    const newSimilar = [...similar.weights]
      .filter(([id]) => !catalogIds.has(id) && !localIds.has(id) && !localKeys.has(keyOfSimilar(id)))
      .sort((a, b) => b[1] - a[1])
      .slice(0, SIMILAR.addPerRun);
    for (const [id] of newSimilar) {
      await saveLocalArtist(db, await lookupArtistById(id, keyOfSimilar(id), opts));
      added++;
    }
    // シングル（代表曲）がまだの人。今回見つけた人と、この機能の前に追加した人
    const bundled = new Set(bundledCatalog.artists.map((a) => a.id));
    const needSingles = (await loadLocalArtists(db)).filter((a) => a.mbid && !bundled.has(a.mbid) && !a.singles);
    for (const a of needSingles.slice(0, MAX_LOOKUPS_PER_RUN)) await saveSingles(db, a.mbid!, await fetchSingles(a.mbid!, opts)); // ! は「null ではない」と TypeScript に伝える（上の filter で確認済み）
  } catch (e) {
    return { added, errors: [`MusicBrainz: ${(e as Error).message}（残りは次の読み込みで調べます）`] };
  }
  return { added, errors: [] };
}

/**
 * 名前を指定して1組追加する（最初の設定の検索で見つからなかったとき）。見つかればシングルも取って保存する。
 * 返り値の mbid が null なら見つからなかった。同梱カタログの人の別表記だった場合は、その人の ID が返る。
 */
export async function addArtistByName(db: Db, name: string, opts: LookupOptions): Promise<LocalArtist> {
  const artist = await lookupArtist(name, opts);
  if (!artist.mbid) return artist; // 見つからなかった記録は残さない（自分で打った名前なので、綴りを直して何度でも試せるように）
  await saveLocalArtist(db, artist);
  if (!bundledCatalog.artists.some((a) => a.id === artist.mbid)) {
    await saveSingles(db, artist.mbid, await fetchSingles(artist.mbid, opts));
  }
  return artist;
}

/** MusicBrainz に送る設定。iPhone では連絡先入りの User-Agent が必須なので、未設定なら null */
export function musicBrainzOptions(): LookupOptions | null {
  const isWeb = Platform.OS === 'web'; // ブラウザは User-Agent を付けられない（ブラウザのものが送られる）
  if (!isWeb && MB_CONTACT === '') return null;
  return { userAgent: isWeb ? undefined : `KaraokeApp/0.1 ( ${MB_CONTACT} )` };
}

export const NO_CONTACT_MESSAGE = __DEV__
  ? '.env に EXPO_PUBLIC_MB_CONTACT（連絡先）を書いてください'
  : 'アーティストの追加検索は現在使えません';

/** 似たアーティストの取得に失敗した時刻。通信できないあいだ、画面を開くたびに取りに行かないため */
let similarFailedAt = 0;
const SIMILAR_RETRY_MS = 60 * 60 * 1000;

/**
 * 似たアーティストをまだ取っていない（か古くなった）好きな人の MBID。
 * base（回答＋履歴の好み）を読んであれば渡す（全部読み直すと重いので）
 */
export async function staleSimilarReferences(db: Db, now: Date, base?: UserSignals): Promise<string[]> {
  if (now.getTime() - similarFailedAt < SIMILAR_RETRY_MS) return []; // 少し前に失敗したので、しばらく待つ
  base ??= (await loadRecommendUser(db)).base;
  const saved = await loadSimilarArtists(db);
  const maxAgeMs = SIMILAR.refreshDays * 24 * 60 * 60 * 1000;
  return referenceArtists(base.artistWeights).filter((id) => {
    const e = saved.get(id);
    return !e || now.getTime() - e.fetchedAt.getTime() > maxAgeMs;
  });
}

/**
 * 好きな人の上位数組について、似たアーティストを ListenBrainz から取って保存する（一度取った人は SIMILAR.refreshDays 日は取り直さない）。
 * 失敗したらそこで止め、エラー文を返す（残りは次回）
 */
export async function refreshSimilarArtists(db: Db, now: Date, fetchFn: typeof fetch = fetch, base?: UserSignals): Promise<string[]> {
  for (const id of await staleSimilarReferences(db, now, base)) {
    try {
      await saveSimilarArtists(db, id, await fetchSimilarArtists(id, SIMILAR.similarPerArtist, fetchFn), now);
    } catch (e) {
      similarFailedAt = now.getTime();
      return [`${(e as Error).message}（残りは次の読み込みで取ります）`];
    }
  }
  return [];
}

let running: Promise<{ added: number; errors: string[] }> | null = null;

/** 画面から呼ぶ：似たアーティストを取り、自動追加して、カタログに合流させる。動いている最中に呼ばれたら、その結果を待つ */
export function runAutoAdd(db: Db, base?: UserSignals): Promise<{ added: number; errors: string[] }> {
  running ??= autoAddOnce(db, base).finally(() => {
    running = null;
  });
  return running;
}

async function autoAddOnce(db: Db, base?: UserSignals): Promise<{ added: number; errors: string[] }> {
  const similarErrors = await refreshSimilarArtists(db, new Date(), fetch, base);
  const opts = musicBrainzOptions();
  if (!opts) return { added: 0, errors: [...similarErrors, `自動追加：${NO_CONTACT_MESSAGE}`] };
  const result = await addMissingArtists(db, opts);
  await refreshLocalCatalog(db);
  return { added: result.added, errors: [...similarErrors, ...result.errors] };
}
