import { Redirect, Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SPOTIFY_CLIENT_ID } from '@/adapters/spotify';
import { artistAliases } from '@/catalog';
import { getCatalogIndex } from '@/catalog/catalogIndex';
import { PrimaryButton } from '@/components/PrimaryButton';
import { RecommendationCard } from '@/components/RecommendationCard';
import { loadEvidence } from '@/db/history';
import { isOnboarded } from '@/db/preferences';
import { loadUserSignals } from '@/db/recommendInputs';
import { runAutoAdd } from '@/import/autoAdd';
import { deriveHistory, withHistory } from '@/import/history';
import { syncHistory } from '@/import/sync';
import { recommend } from '@/recommend/recommend';
import type { Recommendation } from '@/types/recommend';

// 'loading' か、未設定か、推薦結果のどれか（| でつないだ型を「判別可能な共用体」と呼ぶ）
type State = { kind: 'loading' } | { kind: 'notOnboarded' } | { kind: 'ready'; recs: Recommendation[]; hasVocal: boolean };

export default function Home() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });

  // 設定画面から戻ってきたときにも計算し直す。
  // あわせて、つないであるサービスから再生履歴を取り込み（1時間に1回まで）、取り込めたらもう一度計算する
  useFocusEffect(
    useCallback(() => {
      const load = async () => {
        if (!(await isOnboarded(db))) return setState({ kind: 'notOnboarded' });
        const index = getCatalogIndex();
        const history = deriveHistory(index, await loadEvidence(db), artistAliases);
        const user = withHistory(await loadUserSignals(db), history);
        setState({
          kind: 'ready',
          recs: recommend(index, user, { sceneTagId: null, now: new Date() }),
          hasVocal: user.vocal !== null,
        });
      };
      load();
      syncHistory(db, { spotifyClientId: SPOTIFY_CLIENT_ID, now: new Date() })
        .then(async (r) => {
          if (!r.synced) return;
          await runAutoAdd(db); // カタログにいないアーティストと、聴いた曲を足す
          await load();
        })
        .catch((e) => console.warn('再生履歴の取り込みに失敗', e)); // 失敗しても今ある履歴で推薦は出す
    }, [db]),
  );

  if (state.kind === 'loading') return <ActivityIndicator style={styles.loading} size="large" />;
  if (state.kind === 'notOnboarded') return <Redirect href="/onboarding/genres" />;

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
      <PrimaryButton label="聴いている曲を読み込む（Spotify など）" variant="secondary" onPress={() => router.push('/history')} />
      <PrimaryButton label="十八番リスト" variant="secondary" onPress={() => router.push('/repertoire')} />
      {state.hasVocal && <PrimaryButton label="音域を変更する" variant="secondary" onPress={() => router.push('/vocal')} />}
      <PrimaryButton label="設定をやり直す" variant="secondary" onPress={() => router.push('/onboarding/genres')} />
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
