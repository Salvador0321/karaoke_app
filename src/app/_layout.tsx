import { enableLegacyHeaderAppearance, Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { CenteredScreen } from '@/components/Screen';
import { migrate } from '@/db/migrations';
import type { Db } from '@/db/types';
import { refreshLocalCatalog } from '@/import/autoAdd';
import { colors, fontSize, lineHeight } from '@/theme';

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

/** DB を開けなかったときの説明。Web では同じアプリを2つのタブで開くと、2つ目は DB のファイルをつかめずに失敗する */
function dbErrorText(e: Error): string {
  if (Platform.OS === 'web' && /Access Handle|createSyncAccessHandle/i.test(e.message)) {
    return 'うたなびが別のタブ（またはウィンドウ）で開いています。ほかのタブを閉じてから、このページを再読み込みしてください。';
  }
  return `データを開けませんでした。アプリを開き直してください。\n（${e.message}）`;
}

export default function RootLayout() {
  const [dbError, setDbError] = useState<string | null>(null);
  if (dbError) {
    return (
      <CenteredScreen>
        <Text style={styles.errorText}>{dbError}</Text>
      </CenteredScreen>
    );
  }
  // GestureHandlerRootView は、おすすめカードのスワイプを受け取るのに必要（アプリ全体を1回だけ包む）
  // SQLiteProvider は DB を開き、onInit（マイグレーション）が終わってから子の画面を表示する
  return (
    <GestureHandlerRootView style={styles.root}>
      <SQLiteProvider databaseName="karaoke.db" onInit={init} onError={(e) => setDbError(dbErrorText(e))}>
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
  errorText: { fontSize: fontSize.md, lineHeight: lineHeight.md, color: colors.text },
});
