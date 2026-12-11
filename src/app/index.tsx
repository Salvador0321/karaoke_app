import { Redirect, Stack, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SPOTIFY_CLIENT_ID } from '@/adapters/spotify';
import { ChoiceChip } from '@/components/ChoiceChip';
import { PrimaryButton } from '@/components/PrimaryButton';
import { RecommendationCard } from '@/components/RecommendationCard';
import { isOnboarded } from '@/db/preferences';
import { saveRecommendations } from '@/db/recommendationHistory';
import { runAutoAdd, staleSimilarReferences } from '@/import/autoAdd';
import { loadRecommendUser } from '@/import/userSignals';
import { syncHistory } from '@/import/sync';
import { recommend } from '@/recommend/recommend';
import { type SceneId, SCENES } from '@/recommend/scenes';
import type { Recommendation } from '@/types/recommend';

// 'loading' か、未設定か、推薦結果のどれか（| でつないだ型を「判別可能な共用体」と呼ぶ）
type State = { kind: 'loading' } | { kind: 'notOnboarded' } | { kind: 'ready'; recs: Recommendation[] };

export default function Home() {
  const db = useSQLiteContext();
  const [state, setState] = useState<State>({ kind: 'loading' });
  // これまでに出した曲（「ほかの曲を出す」で同じ曲を出さないため）。useRef は再描画しても中身が消えない入れ物
  const seen = useRef(new Set<string>());
  // 選んでいる場面。画面の表示用の state と、load の中から読む用の ref を両方持つ（load を作り直さずに済む）
  const [scene, setScene] = useState<SceneId | null>(null);
  const sceneRef = useRef<SceneId | null>(null);

  // exclude の曲を除いて推薦を作り直す
  const load = useCallback(
    async (exclude: ReadonlySet<string> = new Set()) => {
      if (!(await isOnboarded(db))) return setState({ kind: 'notOnboarded' });
      const { index, user } = await loadRecommendUser(db);
      const recs = recommend(index, user, { scene: sceneRef.current, now: new Date(), exclude });
      // 除いたはずの曲が出た ＝ 候補を一周した。出した曲の記録を最初からにする
      if (recs.some((r) => exclude.has(r.track.id))) seen.current = new Set();
      for (const r of recs) seen.current.add(r.track.id);
      setState({ kind: 'ready', recs });
      saveRecommendations(db, recs, sceneRef.current, new Date()).catch((e) => console.warn('おすすめの履歴を保存できませんでした', e));
    },
    [db],
  );

  // 設定画面から戻ってきたときにも計算し直す。
  // あわせて、つないであるサービスから再生履歴を取り込み（1時間に1回まで）、取り込めたらもう一度計算する
  useFocusEffect(
    useCallback(() => {
      seen.current = new Set();
      load();
      syncHistory(db, { spotifyClientId: SPOTIFY_CLIENT_ID, now: new Date() })
        .then(async (r) => {
          // 履歴をつないでいない人も、最初の設定で選んだ人の似たアーティストは取る（取り直しは30日ごと）
          if (!r.synced && (await staleSimilarReferences(db, new Date())).length === 0) return;
          await runAutoAdd(db); // 似たアーティスト・カタログにいないアーティスト・聴いた曲を足す
          await load();
        })
        .catch((e) => console.warn('再生履歴の取り込みに失敗', e)); // 失敗しても今ある履歴で推薦は出す
    }, [db, load]),
  );

  if (state.kind === 'loading') return <ActivityIndicator style={styles.loading} size="large" />;
  if (state.kind === 'notOnboarded') return <Redirect href="/onboarding/genres" />;

  return (
    <ScrollView contentContainerStyle={styles.content} style={styles.screen}>
      <Stack.Screen options={{ title: '今日のおすすめ' }} />
      <View style={styles.scenes} accessibilityRole="radiogroup" accessibilityLabel="場面">
        {[{ id: null, label: 'いつもの' }, ...SCENES].map((s) => (
          <ChoiceChip
            key={s.label}
            label={s.label}
            single
            selected={scene === s.id}
            onPress={() => {
              sceneRef.current = s.id;
              setScene(s.id);
              seen.current = new Set();
              load();
            }}
          />
        ))}
      </View>
      <PrimaryButton label="↻ ほかの曲を出す" variant="secondary" onPress={() => load(new Set(seen.current))} />
      {state.recs.length === 0 ? (
        <Text style={styles.empty}>おすすめできる曲が見つかりませんでした。</Text>
      ) : (
        state.recs.map((rec) => <RecommendationCard key={rec.track.id} rec={rec} />)
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  screen: { backgroundColor: '#F6F6F9' },
  content: { padding: 16, gap: 12 },
  scenes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { fontSize: 16, color: '#333333', textAlign: 'center', marginVertical: 24 },
});
