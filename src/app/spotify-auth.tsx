import { type Href, Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet } from 'react-native';

import { SPOTIFY_CLIENT_ID } from '@/adapters/spotify';
import { saveSpotifyLogin } from '@/adapters/spotifyLogin';
import { parseStoredPkce, PKCE_STORAGE_KEY, type SpotifyLoginNext } from '@/adapters/spotifyPkce';
import { PrimaryButton } from '@/components/PrimaryButton';
import { CenteredScreen } from '@/components/Screen';
import { StatusText } from '@/components/StatusText';
import { isOnboarded } from '@/db/preferences';
import { onboardWithSpotify } from '@/import/spotifyOnboarding';
import { syncHistory } from '@/import/sync';
import { fontSize, lineHeight } from '@/theme';

/**
 * Spotify のログイン後の戻り先（リダイレクト URI）。
 * Web：URL の ?code= をトークンに換えて保存し、取り込んでから元の画面へ。
 *   履歴画面から来たときは履歴画面へ。初回起動の「Spotify とつなぐ」画面から来て取り込めたときは、最初の設定を飛ばしてホームへ。
 * iPhone：結果は expo-auth-session が受け取るので、履歴画面へ送るだけ。
 */
export default function SpotifyAuthRedirect() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { code, state, error } = useLocalSearchParams<{ code?: string; state?: string; error?: string }>();
  const [doneHref, setDoneHref] = useState<Href | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [next, setNext] = useState<SpotifyLoginNext>('history'); // 失敗したときのボタンの行き先も、これで決める

  useEffect(() => {
    (async () => {
      if (Platform.OS === 'web') {
        // 失敗したときもどの画面から来たかが分かるよう、エラーを調べる前に預けたものを読む
        const saved = parseStoredPkce(sessionStorage.getItem(PKCE_STORAGE_KEY));
        sessionStorage.removeItem(PKCE_STORAGE_KEY); // 合言葉は1回きり
        // 預けたものが読めないときは、最初の設定がまだなら初回起動の画面から来たとみなす（履歴画面へ戻しても、ホームでまた初回の画面に戻されるだけ）
        const from: SpotifyLoginNext =
          saved.kind === 'ok' ? saved.pkce.next : (await isOnboarded(db).catch(() => true)) ? 'history' : 'onboarding';
        setNext(from);
        if (error) throw new Error(error === 'access_denied' ? 'ログインがキャンセルされました' : 'ログインできませんでした。もう一度お試しください');
        if (!code) throw new Error('Spotify から結果が届きませんでした。もう一度ログインしてください');
        // 合言葉がない：別のタブ・ホーム画面のアプリで戻ってきた、または戻り先を開き直した（sessionStorage はタブごと・1回きり）
        if (saved.kind === 'missing') throw new Error('ログインの途中の情報が見つかりませんでした。ログインを始めた画面（同じタブ）からもう一度試してください');
        if (saved.kind === 'broken') throw new Error('ログインの途中の情報が壊れていました。もう一度試してください');
        if (state !== saved.pkce.state) throw new Error('ログインの確認に失敗しました。もう一度試してください'); // 別のページから来た戻りは受け付けない
        await saveSpotifyLogin(db, code, saved.pkce.verifier);
        if (from === 'onboarding') {
          // 取り込めたら最初の設定を終えたことにしてホームへ。だめなら何が起きたかを見せて、最初の設定へ進んでもらう
          const r = await onboardWithSpotify(db, { spotifyClientId: SPOTIFY_CLIENT_ID, now: new Date() });
          if (!r.ok) {
            setMessage(`ログインしましたが、取り込みで問題がありました：\n${r.errors.join('\n')}`);
            return;
          }
          setDoneHref('/');
          return;
        }
        const r = await syncHistory(db, { spotifyClientId: SPOTIFY_CLIENT_ID, now: new Date(), force: true });
        // ログインはできたが取り込みに失敗した。履歴画面へ黙って進まず、何が起きたかを見せる
        if (r.errors.length > 0) {
          setMessage(`ログインしましたが、取り込みで問題がありました：\n${r.errors.join('\n')}`);
          return;
        }
      }
      setDoneHref('/history');
    })().catch((e: Error) => setMessage(`Spotify: ${e.message}`));
    // 開いたときに1回だけ動かす
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (message) {
    return (
      <CenteredScreen style={styles.error}>
        <StatusText text={message} kind="error" style={styles.message} />
        {next === 'onboarding' ? (
          <>
            <PrimaryButton label="最初の設定へ進む" onPress={() => router.replace('/onboarding/genres')} />
            <PrimaryButton label="Spotify の連携をやり直す" variant="text" onPress={() => router.replace('/onboarding/spotify')} />
          </>
        ) : (
          <PrimaryButton label="戻る" onPress={() => router.replace('/history')} />
        )}
      </CenteredScreen>
    );
  }
  return doneHref ? <Redirect href={doneHref} /> : <ActivityIndicator style={styles.loading} size="large" accessibilityLabel="読み込み中" />;
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  error: { alignItems: 'center' },
  message: { fontSize: fontSize.md, lineHeight: lineHeight.md },
});
