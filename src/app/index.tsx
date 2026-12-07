import { Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

// shortcut: ステップ2の動作確認用の仮画面。ステップ3で設定画面に置き換える
export default function Home() {
  const db = useSQLiteContext();
  const [version, setVersion] = useState<number | null>(null);
  const [tables, setTables] = useState<string[]>([]);

  useEffect(() => {
    (async () => {
      const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      const rows = await db.getAllAsync<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      );
      setVersion(v?.user_version ?? 0);
      setTables(rows.map((r) => r.name));
    })();
  }, [db]);

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'カラオケおすすめ' }} />
      <Text style={styles.heading}>DB バージョン: {version ?? '…'}</Text>
      {tables.map((t) => (
        <Text key={t}>・{t}</Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 4 },
  heading: { fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
});
