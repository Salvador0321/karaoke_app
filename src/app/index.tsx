import { Redirect, Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { catalog } from '@/catalog';
import { PrimaryButton } from '@/components/PrimaryButton';
import { RecommendationCard } from '@/components/RecommendationCard';
import { isOnboarded } from '@/db/preferences';
import { loadUserSignals } from '@/db/recommendInputs';
import { recommend } from '@/recommend/recommend';
import { indexCatalog } from '@/recommend/score';
import type { Recommendation } from '@/types/recommend';

const INDEX = indexCatalog(catalog); // カタログは変わらないので起動時に1回だけ作る

// 'loading' か、未設定か、推薦結果のどれか（| でつないだ型を「判別可能な共用体」と呼ぶ）
type State = { kind: 'loading' } | { kind: 'notOnboarded' } | { kind: 'ready'; recs: Recommendation[]; hasVocal: boolean };

export default function Home() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });

  // 設定画面から戻ってきたときにも計算し直す
  useFocusEffect(
    useCallback(() => {
      (async () => {
        if (!(await isOnboarded(db))) return setState({ kind: 'notOnboarded' });
        const user = await loadUserSignals(db);
        setState({
          kind: 'ready',
          recs: recommend(INDEX, user, { sceneTagId: null, now: new Date() }),
          hasVocal: user.vocal !== null,
        });
      })();
    }, [db]),
  );

  if (state.kind === 'loading') return <ActivityIndicator style={styles.loading} size="large" />;
  if (state.kind === 'notOnboarded') return <Redirect href="/onboarding/artists" />;

  return (
    <ScrollView contentContainerStyle={styles.content} style={styles.screen}>
      <Stack.Screen options={{ title: '今日の1曲' }} />
      {!state.hasVocal && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>音域を入れると、曲ごとに歌いやすいキーを提案します。</Text>
          <PrimaryButton label="音域を設定する" onPress={() => router.push('/vocal')} />
        </View>
      )}
      {state.recs.length === 0 ? (
        <Text style={styles.empty}>おすすめできる曲が見つかりませんでした。</Text>
      ) : (
        state.recs.map((rec) => <RecommendationCard key={rec.track.id} rec={rec} />)
      )}
      <PrimaryButton label="十八番リスト" variant="secondary" onPress={() => router.push('/repertoire')} />
      {state.hasVocal && <PrimaryButton label="音域を変更する" variant="secondary" onPress={() => router.push('/vocal')} />}
      <PrimaryButton label="設定をやり直す" variant="secondary" onPress={() => router.push('/onboarding/artists')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  screen: { backgroundColor: '#F6F6F9' },
  content: { padding: 16, gap: 12 },
  empty: { fontSize: 16, color: '#333333', textAlign: 'center', marginVertical: 24 },
  banner: { gap: 10, padding: 16, borderRadius: 16, backgroundColor: '#E8F4EC' },
  bannerText: { fontSize: 15, color: '#1F3B2A' },
});
