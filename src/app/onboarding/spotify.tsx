import { useAuthRequest } from 'expo-auth-session';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text } from 'react-native';

import { SPOTIFY_CLIENT_ID, SPOTIFY_DISCOVERY, SPOTIFY_SCOPES } from '@/adapters/spotify';
import { saveSpotifyLogin, spotifyRedirectUri } from '@/adapters/spotifyLogin';
import { PKCE_STORAGE_KEY, storedPkceText } from '@/adapters/spotifyPkce';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { StatusText, useStatus } from '@/components/StatusText';
import { getSetting } from '@/db/history';
import { onboardWithSpotify } from '@/import/spotifyOnboarding';
import { colors, fontSize, lineHeight, textStyles } from '@/theme';

/**
 * 初回起動で最初に出す画面。Spotify とつなぐと、最近の再生とトップ曲からおすすめを作れるので、最初の設定（ジャンル→アーティスト→曲カード）を飛ばす。
 * つながない・キャンセルした・取り込めなかったときは、従来の最初の設定へ進んでもらう。
 * ログインは履歴画面（history.tsx）と同じやり方：iPhone はこの画面で受け取り、Web はページごと移動して /spotify-auth で受け取る
 */
export default function SpotifyStep() {
  const db = useSQLiteContext();
  const router = useRouter();
  // useAuthRequest はログイン画面を開く準備をするフック。PKCE の合言葉（codeVerifier）もここで作られる
  const [request, , promptAsync] = useAuthRequest( // 2つ目（response）は使わないので飛ばす
    { clientId: SPOTIFY_CLIENT_ID, scopes: SPOTIFY_SCOPES, redirectUri: spotifyRedirectUri(), usePKCE: true },
    SPOTIFY_DISCOVERY,
  );
  const [connected, setConnected] = useState<boolean | null>(null); // null = 読み込み中
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false); // つなげなかった・取り込めなかった（最初の設定へ進むボタンを目立たせる）
  const [status, setMessage] = useStatus();
  const triedImport = useRef(false); // つないである人の自動の取り込みは、開いたときに1回だけ

  const showError = useCallback(
    (text: string) => {
      setMessage(text, 'error');
      setFailed(true);
    },
    [setMessage],
  );

  const goSetup = () => router.push('/onboarding/genres');

  // 取り込んで、うまくいったら最初の設定を終えてホームへ。だめなら何が起きたかを出す
  const importAndFinish = useCallback(async () => {
    setBusy(true);
    try {
      const r = await onboardWithSpotify(db, { spotifyClientId: SPOTIFY_CLIENT_ID, now: new Date() });
      if (r.ok) {
        // 設定画面の履歴をすべて閉じ、残った最初の画面をホームに置き換える（戻るボタンでこの画面に戻らないように）
        if (router.canDismiss()) router.dismissAll();
        router.replace('/');
        return;
      }
      showError(`取り込みで問題がありました：\n${r.errors.join('\n')}`);
    } catch (e) {
      showError(`取り込みに失敗しました：${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
    // ログインが切れていたときは取り込みの中で接続が外れるので、読み直して「ログイン」ボタンを出す
    setConnected((await getSetting(db, 'spotify_refresh_token').catch(() => null)) !== null);
  }, [db, router, showError]);

  // 前に Spotify とつないだことがある（最初の設定の途中でアプリを閉じたなど）なら、ログインし直さずに取り込んでみる
  useEffect(() => {
    if (SPOTIFY_CLIENT_ID === '') return;
    getSetting(db, 'spotify_refresh_token')
      .then((token) => {
        setConnected(token !== null);
        if (token !== null && !triedImport.current) {
          triedImport.current = true;
          return importAndFinish();
        }
      })
      .catch(() => setConnected(false)); // 読めなければログインから
  }, [db, importAndFinish]);

  const loginSpotify = async () => {
    if (Platform.OS !== 'web') {
      // iPhone：ログイン画面を開き、戻ってきたらもらったコードをトークンに換えて保存し、取り込む
      const result = await promptAsync();
      if (result.type === 'error') return showError(`Spotify: ${result.error?.message ?? 'ログインに失敗しました'}`);
      if (result.type !== 'success' || !request?.codeVerifier) return; // キャンセル：この画面のまま（下のボタンで最初の設定へ進める）
      try {
        setBusy(true);
        await saveSpotifyLogin(db, result.params.code, request.codeVerifier);
      } catch (e) {
        setBusy(false);
        return showError(`Spotify: ${(e as Error).message}`);
      }
      await importAndFinish();
      return;
    }
    // Web：小窓は SQLite に必要なヘッダー（COOP）のせいで元の画面に結果を返せないので、ページごと移動する。
    // 戻り先の /spotify-auth（src/app/spotify-auth.tsx）でトークンに換え、next を見て取り込んだあとホームへ進める
    if (!request?.url || !request.codeVerifier) return;
    sessionStorage.setItem(PKCE_STORAGE_KEY, storedPkceText({ verifier: request.codeVerifier, state: request.state, next: 'onboarding' }));
    window.location.assign(request.url);
  };

  const available = SPOTIFY_CLIENT_ID !== '';

  return (
    <Screen safeBottom>
      <Stack.Screen options={{ title: 'はじめに' }} />
      <Text style={styles.heading} accessibilityRole="header">
        ふだん聴いている曲から、おすすめを作りませんか？
      </Text>
      <Text style={styles.body}>
        Spotify とつなぐと、最近の再生とトップ曲から、知っている曲・好みに合いそうな曲をおすすめします。ジャンルやアーティストを選ぶ最初の設定は飛ばせます。
      </Text>
      <Text style={styles.hint}>再生履歴はこの端末の中だけに保存します。</Text>

      {!available ? (
        <Text style={styles.hint}>
          {__DEV__
            ? 'Client ID が未設定のため Spotify とつなげません。プロジェクト直下の .env に EXPO_PUBLIC_SPOTIFY_CLIENT_ID=… を書いて、開発サーバーを起動し直してください。'
            : 'Spotify 連携は現在使えません。最初の設定から始めてください。'}
        </Text>
      ) : connected === null ? (
        <ActivityIndicator size="large" accessibilityLabel="読み込み中" />
      ) : connected ? (
        <>
          <Text style={styles.hint}>Spotify とつながっています。</Text>
          <PrimaryButton label={busy ? '取り込み中…' : '再生履歴を取り込んで始める'} onPress={importAndFinish} disabled={busy} />
        </>
      ) : (
        <PrimaryButton label={busy ? '取り込み中…' : 'Spotify でログイン'} onPress={loginSpotify} disabled={!request || busy} />
      )}
      <StatusText {...status} style={styles.hint} />

      {available && !failed ? (
        <PrimaryButton label="連携せずに最初の設定へ" variant="outline" onPress={goSetup} disabled={busy} />
      ) : (
        // 連携できない・失敗したときは、こちらを主なボタンにする
        <PrimaryButton label="最初の設定へ進む" onPress={goSetup} disabled={busy} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: fontSize.xl, fontWeight: 'bold', color: colors.text },
  body: { fontSize: fontSize.md, lineHeight: lineHeight.md, color: colors.text },
  hint: textStyles.note,
});
