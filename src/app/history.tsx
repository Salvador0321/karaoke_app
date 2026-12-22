import { useAuthRequest } from 'expo-auth-session';
import * as DocumentPicker from 'expo-document-picker';
import { File as ExpoFile } from 'expo-file-system'; // ブラウザの File と名前がぶつかるので別名にする
import { Stack, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text } from 'react-native';

import { SPOTIFY_CLIENT_ID, SPOTIFY_DISCOVERY, SPOTIFY_SCOPES } from '@/adapters/spotify';
import { PKCE_STORAGE_KEY, saveSpotifyLogin, spotifyRedirectUri } from '@/adapters/spotifyLogin';
import { artistAliases } from '@/catalog';
import { getCatalogIndex } from '@/catalog/catalogIndex';
import { Card } from '@/components/Card';
import { Details } from '@/components/Details';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { StatusText, useStatus } from '@/components/StatusText';
import { TextField } from '@/components/TextField';
import { getSetting, loadEvidence, setSetting } from '@/db/history';
import { runAutoAdd } from '@/import/autoAdd';
import { importHistoryFiles } from '@/import/fileImport';
import { deriveHistory } from '@/import/history';
import { syncHistory } from '@/import/sync';
import { colors, fontSize, radius, spacing, textStyles } from '@/theme';

const MAX_FILE_BYTES = 200 * 1024 * 1024;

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
  const [status, setMessage] = useStatus();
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
      refresh().catch((e: Error) => setMessage(`読み込めませんでした：${e.message}`, 'error'));
    }, [refresh, setMessage]),
  );

  // カタログにいないアーティストを調べて足す（1組3秒ほど、最大で1分近くかかる）。待たせないよう、結果を出したあと裏で続ける
  const background = useRef(0); // 何回目の裏の追加か。前の回の結果で新しいメッセージを上書きしないため
  const addInBackground = (lines: string[], kind: 'success' | 'warning') => {
    const id = ++background.current;
    const show = (text: string[], k: 'success' | 'warning') => id === background.current && setMessage(text.join('\n'), k);
    setMessage([...lines, 'カタログにいないアーティストを調べています…（画面を離れても続きます）'].join('\n'), kind);
    runAutoAdd(db)
      .then(async (auto) => {
        const extra = auto.added > 0 ? [`${auto.added} 組のアーティストをカタログに追加しました`] : [];
        show([...lines, ...extra, ...auto.errors], auto.errors.length > 0 ? 'warning' : kind);
        await refresh();
      })
      .catch((e: Error) => show([...lines, `アーティストの追加に失敗しました：${e.message}`], 'warning'));
  };

  const sync = async () => {
    background.current++; // 前の回の裏の追加が終わっても、これから出すメッセージを消さない
    setBusy(true);
    try {
      const r = await syncHistory(db, { spotifyClientId: SPOTIFY_CLIENT_ID, now: new Date(), force: true });
      await refresh();
      if (!r.synced) setMessage(r.errors.length > 0 ? r.errors.join('\n') : 'つないでいるサービスがありません', r.errors.length > 0 ? 'error' : 'info');
      else addInBackground(['取り込みました', ...r.errors], r.errors.length > 0 ? 'warning' : 'success'); // 一部でも取り込めたら注意
    } catch (e) {
      setMessage(`読み込みに失敗しました：${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const loginSpotify = async () => {
    if (Platform.OS !== 'web') {
      // iPhone：ログイン画面を開き、戻ってきたらもらったコードをトークンに換えて保存し、取り込む
      const result = await promptAsync();
      if (result.type === 'error') return setMessage(`Spotify: ${result.error?.message ?? 'ログインに失敗しました'}`, 'error');
      if (result.type !== 'success' || !request?.codeVerifier) return;
      try {
        await saveSpotifyLogin(db, result.params.code, request.codeVerifier);
        await sync();
      } catch (e) {
        setMessage(`Spotify: ${(e as Error).message}`, 'error');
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
    try {
      await setSetting(db, 'listenbrainz_user', lbUser.trim() || null);
    } catch (e) {
      return setMessage(`ユーザー名を保存できませんでした：${(e as Error).message}`, 'error');
    }
    await sync(); // sync の中の失敗は sync が画面に出す
  };

  // 再生履歴のファイル（Spotify・YouTube Music は JSON、Apple Music は CSV）を選んで取り込む。中身はこの端末の中だけで読む
  const importFiles = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      multiple: true,
      type: ['application/json', 'text/csv', 'text/comma-separated-values'],
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return;
    // 大きすぎるファイルは読むと画面が固まる・落ちるので断る（ふつうの再生履歴は数十 MB まで）
    const tooBig = picked.assets.filter((a) => (a.size ?? 0) > MAX_FILE_BYTES).map((a) => a.name);
    if (tooBig.length > 0) return setMessage(`大きすぎるので読めません（${MAX_FILE_BYTES / 1024 / 1024}MB まで）：${tooBig.join('、')}`, 'warning');
    background.current++;
    setBusy(true);
    try {
      // Web はブラウザの File、iPhone はキャッシュにコピーされたファイルから読む
      const files = await Promise.all(
        picked.assets.map(async (a) => ({ name: a.name, text: a.file ? await a.file.text() : new ExpoFile(a.uri).textSync() })),
      );
      const r = await importHistoryFiles(db, files, new Date());
      if (r.imported.length === 0) {
        setMessage('再生履歴が見つかりませんでした。下の「ファイルの取り出し方」にあるファイルを選んでください', 'warning');
        return;
      }
      const lines = r.imported.map((i) => `${i.service}：${i.plays} 回分の再生から ${i.songs} 曲を取り込みました`);
      if (r.skippedFiles.length > 0) lines.push(`再生履歴ではないので飛ばしたファイル：${r.skippedFiles.join('、')}`);
      await refresh();
      addInBackground(lines, r.skippedFiles.length > 0 ? 'warning' : 'success');
    } catch (e) {
      setMessage(`ファイルの読み込みに失敗しました：${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const disconnectSpotify = async () => {
    await setSetting(db, 'spotify_refresh_token', null);
    setMessage('Spotify との接続を解除しました（取り込んだ履歴は残ります）', 'success');
    await refresh();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: '聴いている曲' }} />
      <Text style={styles.hint}>
        ふだん聴いている曲をつなぐと、知っている曲と好みに合わせておすすめします。履歴はこの端末の中だけに保存します。
      </Text>
      <Details label="外に送る情報について">
        <Text style={styles.hint}>
          アーティストを調べるときに送るのは、名前（MusicBrainz へ）と好きなアーティストの ID（ListenBrainz へ）だけです。曲名や再生回数は送りません。
        </Text>
      </Details>

      <Card>
        <Text style={styles.heading} accessibilityRole="header">
          Spotify
        </Text>
        {SPOTIFY_CLIENT_ID === '' ? (
          <Text style={styles.hint}>
            {__DEV__
              ? 'Client ID が未設定です。プロジェクト直下の .env に EXPO_PUBLIC_SPOTIFY_CLIENT_ID=… を書いて、開発サーバーを起動し直してください。'
              : 'Spotify 連携は現在使えません。'}
          </Text>
        ) : spotifyConnected ? (
          <>
            <Text style={styles.hint}>接続中。アプリを開くたびに（1時間に1回まで）最近の再生とトップ曲を取り込みます。</Text>
            <PrimaryButton label="接続を解除" variant="outline" onPress={disconnectSpotify} disabled={busy} />
          </>
        ) : (
          <>
            {__DEV__ ? (
              <>
                <Text style={styles.hint}>Spotify の開発者ダッシュボードの Redirect URIs に、次の URI を登録してください：</Text>
                <Text selectable style={styles.code}>
                  {redirectUri}
                </Text>
              </>
            ) : (
              <Text style={styles.hint}>ログインすると、最近の再生とトップ曲を取り込みます。</Text>
            )}
            <PrimaryButton label="Spotify でログイン" onPress={loginSpotify} disabled={!request || busy} />
          </>
        )}
      </Card>

      <Card>
        <Text style={styles.heading} accessibilityRole="header">
          再生履歴のファイル
        </Text>
        <Text style={styles.hint}>過去の履歴全部から「よく聴いている曲」を決めます。届いたファイルは全部まとめて選んでください。</Text>
        <PrimaryButton label="ファイルを選んで取り込む" variant="outline" onPress={importFiles} disabled={busy} />
        <Details label="ファイルの取り出し方">
          <Text style={styles.hint}>
            各サービスから届いた ZIP を解凍し、次のファイルを選びます。サービスごとに前回の取り込み分を置き換えるので、1つずつではなく全部を一度に選んでください。
          </Text>
          <Text style={styles.hint}>
            ・Spotify：<ExportLink url="https://www.spotify.com/account/privacy/" label="プライバシー設定" />の「データをダウンロード」→ StreamingHistory_music_*.json（拡張版なら Streaming_History_Audio_*.json）
          </Text>
          <Text style={styles.hint}>
            ・Apple Music：<ExportLink url="https://privacy.apple.com/" label="Apple のデータとプライバシー" />でデータを請求 → Apple Media Services の中の「Apple Music - Play History Daily Tracks.csv」
          </Text>
          <Text style={styles.hint}>
            ・YouTube Music：<ExportLink url="https://takeout.google.com/" label="Google テイクアウト" />で「YouTube と YouTube Music」の履歴を「JSON」形式で書き出す（初期設定の HTML は読めません）→ watch-history.json
          </Text>
        </Details>
      </Card>

      <Card>
        <Text style={styles.heading} accessibilityRole="header">
          ListenBrainz
        </Text>
        <Text style={styles.hint}>
          聴いた曲を記録してくれる無料サービスです。ユーザー名だけで読み込めます（記録は ListenBrainz 上で公開されます）。
        </Text>
        <TextField
          value={lbUser}
          onChangeText={setLbUser}
          placeholder="ListenBrainz のユーザー名"
          accessibilityLabel="ListenBrainz のユーザー名"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <PrimaryButton label="保存して読み込む" variant="outline" onPress={saveLbUser} disabled={busy} />
        <Details label="ListenBrainz の使い方">
          <Text style={styles.hint}>ListenBrainz の設定で Spotify などをつないでおくと、聴いた曲をずっと記録してくれます。</Text>
        </Details>
      </Card>

      <PrimaryButton label={busy ? '読み込み中…' : '今すぐ読み込む'} onPress={sync} disabled={busy} />
      <StatusText {...status} style={styles.hint} />

      {summary && (
        <Card>
          <Text style={styles.heading} accessibilityRole="header">
            カタログとの突き合わせ
          </Text>
          <Text style={styles.hint}>カタログにある曲のうち {summary.matched} 曲を「聴いている曲」として使っています。</Text>
          {summary.unmatched.length > 0 && (
            <Text style={styles.hint}>カタログにいないアーティスト（全 {summary.unmatchedTotal} 組、よく聴いている順に10組）：{summary.unmatched.join('、')}</Text>
          )}
        </Card>
      )}
    </Screen>
  );
}

/** 文章の途中に置く外部リンク（Text の中に Text を入れると、同じ行に続けて表示される） */
function ExportLink({ url, label }: { url: string; label: string }) {
  return (
    <Text style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(url)}>
      {label}
    </Text>
  );
}

const styles = StyleSheet.create({
  heading: textStyles.heading,
  hint: textStyles.note,
  code: {
    fontSize: fontSize.xs,
    fontFamily: 'Courier',
    color: colors.text,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  link: { color: colors.primary, textDecorationLine: 'underline' },
});
