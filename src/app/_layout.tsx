import { enableLegacyHeaderAppearance, Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';

import { migrate } from '@/db/migrations';

// iOS 26 以降の標準は「半透明ヘッダーの下に画面が潜り込む」形で、画面の上が隠れてしまう。
// 不透明なヘッダーの下に中身を置く従来の見た目に戻す（他の iOS / Android は元からこの見た目）
enableLegacyHeaderAppearance();

export default function RootLayout() {
  // SQLiteProvider は DB を開き、onInit（マイグレーション）が終わってから子の画面を表示する
  return (
    <SQLiteProvider databaseName="karaoke.db" onInit={migrate}>
      <Stack />
    </SQLiteProvider>
  );
}
