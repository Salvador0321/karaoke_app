import { enableLegacyHeaderAppearance, Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';

import { HomeButton } from '@/components/HomeButton';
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

export default function RootLayout() {
  // SQLiteProvider は DB を開き、onInit（マイグレーション）が終わってから子の画面を表示する
  return (
    <SQLiteProvider databaseName="karaoke.db" onInit={init}>
      <Stack
        // ホームと最初の設定以外の画面には、右上に「ホーム」を出す（route.name は 'index' や 'onboarding/genres' のような画面の名前）
        screenOptions={({ route }) => ({
          headerRight: route.name === 'index' || route.name.startsWith('onboarding/') ? undefined : () => <HomeButton />,
        })}
      />
    </SQLiteProvider>
  );
}
