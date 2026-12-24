// Web で DB を開けなかったときに、待って開き直すかどうか・どれだけ待つかを決める。
// Web の expo-sqlite は OPFS の AccessHandlePoolVFS を使い、プールの中の全ファイルを1つのページだけがつかむ（排他ロック）。
// 別のタブ・ウィンドウ・ホーム画面のアプリ・アプリ内ブラウザで開いていると、2つ目は createSyncAccessHandle で失敗する。
// タブを閉じても、前のページの worker がファイルを放すまで（bfcache に残っているときも）少しかかることがある

/**
 * ほかのページが DB のファイルをつかんでいるせいで開けなかったか（Web のときだけ）。
 * Chrome / Firefox は NoModificationAllowedError、Safari は InvalidStateError（The object is in an invalid state.）になる。
 * worker から届くエラーは名前が落ちて文だけになることがあるので、名前と文の両方を見る
 */
export function isDbLocked(e: Error, isWeb: boolean): boolean {
  return isWeb && /Access Handle|createSyncAccessHandle|NoModificationAllowed|InvalidStateError|invalid state/i.test(`${e.name} ${e.message}`);
}

const FIRST_DELAY_MS = 250;
const MAX_DELAY_MS = 3000;

/** retries 回目（0 から）の開き直しまで待つ時間。250ms から 1.5 倍ずつ、最大 3 秒 */
export const retryDelayMs = (retries: number): number => Math.min(FIRST_DELAY_MS * 1.5 ** retries, MAX_DELAY_MS);

/** 開き直す回数。待ち時間だけで合計約29秒（開く時間も入れるともう少し）。これを使い切ったら説明とボタンを出す */
export const MAX_DB_RETRIES = 14;
