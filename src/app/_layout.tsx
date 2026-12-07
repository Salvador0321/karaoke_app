import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';

import { migrate } from '@/db/migrations';

export default function RootLayout() {
  // SQLiteProvider は DB を開き、onInit（マイグレーション）が終わってから子の画面を表示する
  return (
    <SQLiteProvider databaseName="karaoke.db" onInit={migrate}>
      <Stack />
    </SQLiteProvider>
  );
}
