import { artistAliases } from '@/catalog';
import { getCatalogIndex } from '@/catalog/catalogIndex';
import { loadEvidence } from '@/db/history';
import { loadUserSignals } from '@/db/recommendInputs';
import { loadSimilarArtists } from '@/db/similar';
import type { Db } from '@/db/types';

import { deriveHistory, withHistory } from './history';
import { similarArtistSignals, withSimilar } from './similar';

/**
 * 推薦に使うユーザーのデータを全部まとめて読む：回答・好み ＋ 再生履歴 ＋ 似たアーティスト。
 * base は似たアーティストを足す前（似た人を調べる元を決めるのに使う）
 */
export async function loadRecommendUser(db: Db) {
  const index = getCatalogIndex();
  const history = deriveHistory(index, await loadEvidence(db), artistAliases);
  const base = withHistory(await loadUserSignals(db), history);
  const similar = similarArtistSignals(await loadSimilarArtists(db), base.artistWeights, index.artistNameById);
  return { index, base, similar, user: withSimilar(base, similar) };
}
