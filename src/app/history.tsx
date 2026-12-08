import { useAuthRequest } from 'expo-auth-session';
import { Stack, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { SPOTIFY_CLIENT_ID, SPOTIFY_DISCOVERY, SPOTIFY_SCOPES } from '@/adapters/spotify';
import { PKCE_STORAGE_KEY, saveSpotifyLogin, spotifyRedirectUri } from '@/adapters/spotifyLogin';
import { artistAliases } from '@/catalog';
import { getCatalogIndex } from '@/catalog/catalogIndex';
import { PrimaryButton } from '@/components/PrimaryButton';
import { getSetting, loadEvidence, setSetting } from '@/db/history';
import { runAutoAdd } from '@/import/autoAdd';
import { deriveHistory } from '@/import/history';
import { syncHistory } from '@/import/sync';

export default function HistoryScreen() {
  const db = useSQLiteContext();
  const redirectUri = spotifyRedirectUri();
  // useAuthRequest はログイン画面を開く準備をするフック。PKCE の合言葉（codeVerifier）もここで作られる
  const [request, , promptAsync] = useAuthRequest( // 2つ目（response）は使わないので飛ばす
    { clientId: SPOTIFY_CLIENT_ID, scopes: SPOTIFY_SCOPES, redirectUri, usePKCE: true },
    SPOTIFY_DISCOVERY,
  );

  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [lbUser, setLbUser] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ matched: number; unmatched: string[]; unmatchedTotal: number } | null>(null);

  const refresh = useCallback(async () => {
    setSpotifyConnected((await getSetting(db, 'spotify_refresh_token')) !== null);
    setLbUser((await getSetting(db, 'listenbrainz_user')) ?? '');
    const h = deriveHistory(getCatalogIndex(), await loadEvidence(db), artistAliases);
    setSummary({ matched: h.familiarity.size, unmatched: h.unmatchedArtists.slice(0, 10), unmatchedTotal: h.unmatchedArtists.length });
  }, [db]);

  // 画面を開いたとき（戻ってきたときも）に読み直す
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const sync = async () => {
    setBusy(true);
    try {
      const r = await syncHistory(db, { spotifyClientId: SPOTIFY_CLIENT_ID, now: new Date(), force: true });
      // カタログにいないアーティストを調べて足す（1組2秒ほどかかる）
      const auto = r.synced ? await runAutoAdd(db) : { added: 0, errors: [] };
      const errors = [...r.errors, ...auto.errors];
      const done = auto.added > 0 ? `取り込みました（${auto.added} 組のアーティストをカタログに追加）` : '取り込みました';
      setMessage(errors.length > 0 ? errors.join('\n') : r.synced ? done : 'つないでいるサービスがありません');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const loginSpotify = async () => {
    if (Platform.OS !== 'web') {
      // iPhone：ログイン画面を開き、戻ってきたらもらったコードをトークンに換えて保存し、取り込む
      const result = await promptAsync();
      if (result.type === 'error') return setMessage(`Spotify: ${result.error?.message ?? 'ログインに失敗しました'}`);
      if (result.type !== 'success' || !request?.codeVerifier) return;
      try {
        await saveSpotifyLogin(db, result.params.code, request.codeVerifier);
        await sync();
      } catch (e) {
        setMessage(`Spotify: ${(e as Error).message}`);
      }
      return;
    }
    // Web：小窓は SQLite に必要なヘッダー（COOP）のせいで元の画面に結果を返せないので、ページごと移動する。
    // 戻り先の /spotify-auth（src/app/spotify-auth.tsx）でトークンに換える
    if (!request?.url || !request.codeVerifier) return;
    sessionStorage.setItem(PKCE_STORAGE_KEY, JSON.stringify({ verifier: request.codeVerifier, state: request.state }));
    window.location.assign(request.url);
  };

  const saveLbUser = async () => {
    await setSetting(db, 'listenbrainz_user', lbUser.trim() || null);
    await sync();
  };

  const disconnectSpotify = async () => {
    await setSetting(db, 'spotify_refresh_token', null);
    setMessage('Spotify との接続を解除しました（取り込んだ履歴は残ります）');
    await refresh();
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: '聴いている曲' }} />
      <Text style={styles.hint}>
        普段聴いている曲から、知っている曲と好きなアーティスト・ジャンルを推薦に使います。履歴はこの端末の中だけに保存します。
      </Text>

      <View style={styles.card}>
        <Text style={styles.heading}>Spotify</Text>
        {SPOTIFY_CLIENT_ID === '' ? (
          <Text style={styles.hint}>
            Client ID が未設定です。プロジェクト直下の .env に EXPO_PUBLIC_SPOTIFY_CLIENT_ID=… を書いて、開発サーバーを起動し直してください。
          </Text>
        ) : spotifyConnected ? (
          <>
            <Text style={styles.hint}>接続中。アプリを開くたびに（1時間に1回まで）最近の再生とトップ曲を取り込みます。</Text>
            <PrimaryButton label="接続を解除" variant="secondary" onPress={disconnectSpotify} disabled={busy} />
          </>
        ) : (
          <>
            <Text style={styles.hint}>Spotify の開発者ダッシュボードの Redirect URIs に、次の URI を登録してください：</Text>
            <Text selectable style={styles.code}>
              {redirectUri}
            </Text>
            <PrimaryButton label="Spotify でログイン" onPress={loginSpotify} disabled={!request || busy} />
          </>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>ListenBrainz</Text>
        <Text style={styles.hint}>
          ListenBrainz の設定で Spotify などをつないでおくと、聴いた曲をずっと記録してくれます。ユーザー名だけで読み込めます（記録は ListenBrainz 上で公開されます）。
        </Text>
        <TextInput
          value={lbUser}
          onChangeText={setLbUser}
          placeholder="ListenBrainz のユーザー名"
          placeholderTextColor="#767680"
          accessibilityLabel="ListenBrainz のユーザー名"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <PrimaryButton label="保存して読み込む" variant="secondary" onPress={saveLbUser} disabled={busy} />
      </View>

      <PrimaryButton label={busy ? '読み込み中…' : '今すぐ読み込む'} onPress={sync} disabled={busy} />
      {message && <Text style={styles.message}>{message}</Text>}

      {summary && (
        <View style={styles.card}>
          <Text style={styles.heading}>カタログとの突き合わせ</Text>
          <Text style={styles.hint}>カタログにある曲のうち {summary.matched} 曲を「聴いている曲」として使っています。</Text>
          {summary.unmatched.length > 0 && (
            <Text style={styles.hint}>カタログにいないアーティスト（全 {summary.unmatchedTotal} 組、よく聴いている順に10組）：{summary.unmatched.join('、')}</Text>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#F6F6F9' },
  content: { padding: 20, gap: 16 },
  card: { gap: 10, padding: 16, borderRadius: 16, backgroundColor: '#FFFFFF' },
  heading: { fontSize: 18, fontWeight: 'bold', color: '#222222' },
  hint: { fontSize: 14, lineHeight: 21, color: '#555555' },
  code: { fontSize: 13, fontFamily: 'Courier', color: '#222222', padding: 8, borderRadius: 8, backgroundColor: '#F0F0F4' },
  input: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#F0F0F4', fontSize: 16, color: '#222222' },
  message: { fontSize: 14, lineHeight: 21, color: '#333333' },
});
