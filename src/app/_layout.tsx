import { enableLegacyHeaderAppearance, Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { PrimaryButton } from '@/components/PrimaryButton';
import { CenteredScreen } from '@/components/Screen';
import { migrate } from '@/db/migrations';
import { isDbLocked, MAX_DB_RETRIES, retryDelayMs } from '@/db/openRetry';
import type { Db } from '@/db/types';
import { refreshLocalCatalog } from '@/import/autoAdd';
import { colors, fontSize, lineHeight, spacing } from '@/theme';

// /history などを URL から直接開いたとき（Spotify のログイン後も）に、下にタブの画面を敷いて「戻る」で行けるようにする
export const unstable_settings = { anchor: '(tabs)' };

// DB の準備：マイグレーションのあと、自動追加したアーティスト・曲をカタログに合流させる
async function init(db: Db) {
  await migrate(db);
  await refreshLocalCatalog(db);
}

// iOS 26 以降の標準は「半透明ヘッダーの下に画面が潜り込む」形で、画面の上が隠れてしまう。
// 不透明なヘッダーの下に中身を置く従来の見た目に戻す（他の iOS / Android は元からこの見た目）
enableLegacyHeaderAppearance();

const isWeb = Platform.OS === 'web';

/** Web で DB のファイルをほかのページがつかんでいるか（別のタブ・ウィンドウ・ホーム画面のアプリか、片付け中の前のページ） */
const isLocked = (e: Error) => isDbLocked(e, isWeb);

/** DB を開けなかったときの説明。Web では同じアプリをほかのページで開いていると、DB のファイルをつかめずに失敗する */
function dbErrorText(e: Error): string {
  if (isLocked(e)) {
    return [
      'うたなびがほかの場所で開いているため、データを開けませんでした。',
      '・ほかのタブやウィンドウ、ホーム画面に追加したうたなびを閉じてください。',
      '・LINE などのアプリの中で開いているときは、Safari や Chrome で開き直してください。',
      '・閉じたあとも少しのあいだ開けないことがあります。少し待ってから「もう一度試す」を押してください。',
    ].join('\n');
  }
  return `データを開けませんでした。もう一度試すか、アプリを開き直してください。\n（${e.message}）`;
}

export default function RootLayout() {
  const [dbError, setDbError] = useState<Error | null>(null);
  const [retries, setRetries] = useState(0);
  const retrying = dbError !== null && isLocked(dbError) && retries < MAX_DB_RETRIES;

  // ページを開き直した直後は、前のページがまだファイルを放していないことがあるので、間を伸ばしながら待って開き直す。
  // dbError を null に戻すと SQLiteProvider が作り直され、もう一度 DB を開く
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => {
      setRetries((n) => n + 1);
      setDbError(null);
    }, retryDelayMs(retries));
    return () => clearTimeout(timer);
  }, [retrying, dbError, retries]);

  // 「もう一度試す」：数え直して、また待ちながら開き直す（データは消さない）
  const retry = () => {
    setRetries(0);
    setDbError(null);
  };

  if (dbError) {
    return (
      <CenteredScreen>
        {retrying ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" accessibilityLabel="読み込み中" />
            <Text style={styles.loadingText}>データを読み込んでいます…</Text>
          </View>
        ) : (
          <>
            <Text style={styles.errorText}>{dbErrorText(dbError)}</Text>
            <PrimaryButton label="もう一度試す" onPress={retry} />
            {isWeb && <PrimaryButton label="ページを再読み込み" variant="outline" onPress={() => window.location.reload()} />}
          </>
        )}
      </CenteredScreen>
    );
  }
  // GestureHandlerRootView は、おすすめカードのスワイプを受け取るのに必要（アプリ全体を1回だけ包む）
  // SQLiteProvider は DB を開き、onInit（マイグレーション）が終わってから子の画面を表示する
  return (
    <GestureHandlerRootView style={styles.root}>
      <SQLiteProvider databaseName="karaoke.db" onInit={init} onError={setDbError}>
        <Stack>
          {/* 下部タブの画面はまとめて1画面として扱う。ヘッダーはタブ側で出すので、ここでは消す。
              title は、上に重ねた画面の「戻る」ボタンの文字になる（iOS） */}
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'うたなび' }} />
        </Stack>
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loading: { alignItems: 'center', gap: spacing.md },
  loadingText: { fontSize: fontSize.md, lineHeight: lineHeight.md, color: colors.textMuted },
  errorText: { fontSize: fontSize.md, lineHeight: lineHeight.md, color: colors.text },
});
