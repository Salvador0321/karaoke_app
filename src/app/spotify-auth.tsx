import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet } from 'react-native';

import { SPOTIFY_CLIENT_ID } from '@/adapters/spotify';
import { PKCE_STORAGE_KEY, saveSpotifyLogin } from '@/adapters/spotifyLogin';
import { PrimaryButton } from '@/components/PrimaryButton';
import { CenteredScreen } from '@/components/Screen';
import { StatusText } from '@/components/StatusText';
import { syncHistory } from '@/import/sync';
import { colors, fontSize, lineHeight } from '@/theme';

/**
 * Spotify のログイン後の戻り先（リダイレクト URI）。
 * Web：URL の ?code= をトークンに換えて保存し、取り込んでから履歴画面へ。
 * iPhone：結果は expo-auth-session が受け取るので、履歴画面へ送るだけ。
 */
export default function SpotifyAuthRedirect() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { code, state, error } = useLocalSearchParams<{ code?: string; state?: string; error?: string }>();
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (Platform.OS === 'web') {
        const saved = sessionStorage.getItem(PKCE_STORAGE_KEY);
        sessionStorage.removeItem(PKCE_STORAGE_KEY); // 合言葉は1回きり
        if (error) throw new Error(error === 'access_denied' ? 'ログインがキャンセルされました' : 'ログインできませんでした。もう一度お試しください');
        if (code && saved) {
          const pkce = JSON.parse(saved) as { verifier: string; state: string };
          if (state !== pkce.state) throw new Error('ログインの確認に失敗しました。もう一度試してください'); // 別のページから来た戻りは受け付けない
          await saveSpotifyLogin(db, code, pkce.verifier);
          await syncHistory(db, { spotifyClientId: SPOTIFY_CLIENT_ID, now: new Date(), force: true });
        }
      }
      setDone(true);
    })().catch((e: Error) => setMessage(`Spotify: ${e.message}`));
    // 開いたときに1回だけ動かす
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (message) {
    return (
      <CenteredScreen style={styles.error}>
        <StatusText text={message} style={styles.message} />
        <PrimaryButton label="戻る" onPress={() => router.replace('/history')} />
      </CenteredScreen>
    );
  }
  return done ? <Redirect href="/history" /> : <ActivityIndicator style={styles.loading} size="large" accessibilityLabel="読み込み中" />;
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  error: { alignItems: 'center' },
  message: { fontSize: fontSize.md, lineHeight: lineHeight.md, color: colors.text },
});
