import { Platform } from 'react-native';

import { fetchSingles, type LocalArtist, type LookupOptions, lookupArtist, MB_CONTACT } from '@/adapters/musicbrainz';
import { artistAliases, bundledCatalog, mergeLocalCatalog } from '@/catalog';
import { normalizeForSearch } from '@/catalog/artistSearch';
import { getCatalogIndex } from '@/catalog/catalogIndex';
import { loadEvidence } from '@/db/history';
import { loadLocalArtists, saveLocalArtist, saveSingles } from '@/db/localArtists';
import type { Db } from '@/db/types';

import { deriveHistory } from './history';
import { buildLocalCatalog } from './localCatalog';

/** 1回の取り込みで MusicBrainz に調べに行くアーティストの数（調べるのに2回・シングルに1回通信、1秒に1回なので10組で30秒ほど） */
export const MAX_LOOKUPS_PER_RUN = 10;

/** 端末に保存した自動追加の分を、カタログに合流させる。起動時と、取り込みのあとに呼ぶ */
export async function refreshLocalCatalog(db: Db): Promise<void> {
  const { extra, aliases } = buildLocalCatalog(bundledCatalog, await loadLocalArtists(db), await loadEvidence(db));
  mergeLocalCatalog(extra, aliases);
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

export const NO_CONTACT_MESSAGE = '.env に EXPO_PUBLIC_MB_CONTACT（連絡先）を書いてください';

/** 画面から呼ぶ：自動追加して、カタログに合流させる */
export async function runAutoAdd(db: Db): Promise<{ added: number; errors: string[] }> {
  const opts = musicBrainzOptions();
  if (!opts) return { added: 0, errors: [`自動追加：${NO_CONTACT_MESSAGE}`] };
  const result = await addMissingArtists(db, opts);
  await refreshLocalCatalog(db);
  return result;
}
