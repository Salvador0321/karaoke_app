import { completeOnboarding } from '@/db/preferences';
import type { Db } from '@/db/types';

import { runAutoAdd } from './autoAdd';
import { syncHistory } from './sync';

type Options = {
  spotifyClientId: string;
  now: Date;
  fetchFn?: typeof fetch;
  autoAdd?: (db: Db) => Promise<unknown>; // テストで差し替える（ふつうは runAutoAdd）
};

/**
 * 初回起動で Spotify とつないだあと：再生履歴を取り込み、うまくいったら最初の設定（ジャンル→アーティスト→曲カード）を飛ばして終える。
 * 1つでも失敗があれば終えずに errors を返す（呼ぶ側は従来の最初の設定へ進めてもらう）。
 * カタログにいないアーティストの追加（runAutoAdd）は数十秒かかるので待たずに裏で進める。失敗しても設定の完了は止めない
 * （ホームを開いたときの runAutoAdd は、動いている最中ならその結果を待ってからおすすめを出し直す）
 */
export async function onboardWithSpotify(db: Db, opts: Options): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  const { autoAdd = runAutoAdd, ...syncOpts } = opts;
  const r = await syncHistory(db, { ...syncOpts, force: true });
  if (!r.synced || r.errors.length > 0) {
    return { ok: false, errors: r.errors.length > 0 ? r.errors : ['Spotify から再生履歴を取り込めませんでした'] };
  }
  await completeOnboarding(db);
  autoAdd(db).catch((e: Error) => console.warn('アーティストの自動追加に失敗', e));
  return { ok: true };
}
