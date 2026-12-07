import { Redirect, Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { countAnswers, isOnboarded } from '@/db/preferences';

type HomeState = { onboarded: boolean; canSing: number; know: number };

// shortcut: 推薦結果はまだ出さない仮のホーム。ステップ4で結果画面に置き換える
export default function Home() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [state, setState] = useState<HomeState | null>(null);

  // 設定画面から戻ってきたときにも読み直す
  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [onboarded, counts] = await Promise.all([isOnboarded(db), countAnswers(db)]);
        setState({ onboarded, ...counts }); // ...counts は counts のキーをここに展開する
      })();
    }, [db]),
  );

  if (state === null) return <ActivityIndicator style={styles.container} size="large" />;
  if (!state.onboarded) return <Redirect href="/onboarding/artists" />;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'カラオケおすすめ' }} />
      <Text style={styles.heading}>設定が完了しました</Text>
      <Text style={styles.body}>歌える曲：{state.canSing}曲</Text>
      <Text style={styles.body}>知ってる曲：{state.know}曲</Text>
      <Text style={styles.note}>おすすめの表示は次のステップで作ります。</Text>
      <PrimaryButton label="設定をやり直す" variant="secondary" onPress={() => router.push('/onboarding/artists')} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 8, backgroundColor: '#F6F6F9' },
  heading: { fontSize: 22, fontWeight: 'bold', color: '#222222', marginBottom: 8 },
  body: { fontSize: 16, color: '#333333' },
  note: { fontSize: 14, color: '#666666', marginVertical: 16 },
});
