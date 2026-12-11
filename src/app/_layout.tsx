import { enableLegacyHeaderAppearance, Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { HeaderMenu } from '@/components/HeaderMenu';
import { migrate } from '@/db/migrations';
import type { Db } from '@/db/types';
import { refreshLocalCatalog } from '@/import/autoAdd';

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
      <View style={styles.errorScreen}>
        <Text style={styles.errorText}>{dbError}</Text>
      </View>
    );
  }
  // SQLiteProvider は DB を開き、onInit（マイグレーション）が終わってから子の画面を表示する
  return (
    <SQLiteProvider databaseName="karaoke.db" onInit={init} onError={(e) => setDbError(dbErrorText(e))}>
      <Stack
        // 最初の設定以外の画面には、右上に「☰」メニューを出す（route.name は 'index' や 'onboarding/genres' のような画面の名前）
        screenOptions={({ route }) => ({
          headerRight: route.name.startsWith('onboarding/') ? undefined : () => <HeaderMenu />,
        })}
      />
    </SQLiteProvider>
  );
}

const styles = StyleSheet.create({
  errorScreen: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#F6F6F9' },
  errorText: { fontSize: 16, lineHeight: 24, color: '#222222' },
});
