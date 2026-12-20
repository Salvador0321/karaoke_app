import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { SPOTIFY_CLIENT_ID } from '@/adapters/spotify';
import { ChoiceChip } from '@/components/ChoiceChip';
import { EmptyState } from '@/components/EmptyState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { RecommendationCard } from '@/components/RecommendationCard';
import { CenteredScreen, Screen } from '@/components/Screen';
import { StatusText } from '@/components/StatusText';
import { isOnboarded } from '@/db/preferences';
import { saveRecommendations } from '@/db/recommendationHistory';
import { runAutoAdd, staleSimilarReferences } from '@/import/autoAdd';
import { loadRecommendUser } from '@/import/userSignals';
import { syncHistory } from '@/import/sync';
import { recommend } from '@/recommend/recommend';
import { type SceneId, SCENES } from '@/recommend/scenes';
import { fontSize, lineHeight, spacing } from '@/theme';
import type { Recommendation } from '@/types/recommend';

// 'loading' か、未設定か、推薦結果のどれか（| でつないだ型を「判別可能な共用体」と呼ぶ）
type State = { kind: 'loading' } | { kind: 'notOnboarded' } | { kind: 'error' } | { kind: 'ready'; recs: Recommendation[] };
type UserData = Awaited<ReturnType<typeof loadRecommendUser>> | null; // null は最初の設定がまだ

export default function Home() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });
  // これまでに出した曲（「ほかの曲を出す」で同じ曲を出さないため）。useRef は再描画しても中身が消えない入れ物
  const seen = useRef(new Set<string>());
  // 選んでいる場面。画面の表示用の state と、load の中から読む用の ref を両方持つ（load を作り直さずに済む）
  const [scene, setScene] = useState<SceneId | null>(null);
  const sceneRef = useRef<SceneId | null>(null);

  // DB から読んだ自分のデータ。場面を変えたり「ほかの曲を出す」を押したりするたびには読み直さない
  const userData = useRef<Promise<UserData> | null>(null);
  const generation = useRef(0); // 何回目の load か。古い load の結果で新しい結果を上書きしないため

  // exclude の曲を除いて推薦を作り直す。reload なら DB から読み直す
  const load = useCallback(
    async (exclude: ReadonlySet<string> = new Set(), reload = false) => {
      const gen = ++generation.current;
      if (reload || !userData.current) {
        userData.current = (async () => ((await isOnboarded(db)) ? loadRecommendUser(db) : null))();
      }
      const pending = userData.current;
      let recs: Recommendation[];
      try {
        const data = await pending;
        if (gen !== generation.current) return; // あとから始まった load がある
        if (!data) return setState({ kind: 'notOnboarded' });
        recs = recommend(data.index, data.user, { scene: sceneRef.current, now: new Date(), exclude });
      } catch (e) {
        if (userData.current === pending) userData.current = null; // 次は読み直す（あとから読み始めたものは捨てない）
        console.warn('おすすめを作れませんでした', e);
        if (gen === generation.current) setState({ kind: 'error' });
        return;
      }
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
      load(new Set(), true);
      syncHistory(db, { spotifyClientId: SPOTIFY_CLIENT_ID, now: new Date() })
        .then(async (r) => {
          // 履歴をつないでいない人も、最初の設定で選んだ人の似たアーティストは取る（取り直しは30日ごと）
          // 自分のデータは上の load で読んだものを使う（同期で履歴が変わったときは読み直す）
          const base = r.synced ? undefined : (await userData.current)?.base;
          if (!r.synced && (await staleSimilarReferences(db, new Date(), base)).length === 0) return;
          await runAutoAdd(db, base); // 似たアーティスト・カタログにいないアーティスト・聴いた曲を足す
          await load(new Set(), true);
        })
        .catch((e) => console.warn('再生履歴の取り込みに失敗', e)); // 失敗しても今ある履歴で推薦は出す
    }, [db, load]),
  );

  if (state.kind === 'loading') return <ActivityIndicator style={styles.loading} size="large" accessibilityLabel="読み込み中" />;
  if (state.kind === 'notOnboarded') return <Redirect href="/onboarding/genres" />;
  if (state.kind === 'error') {
    return (
      <CenteredScreen>
        <StatusText text="おすすめを作れませんでした。もう一度試すか、アプリを開き直してください" kind="error" style={styles.error} />
        <PrimaryButton label="もう一度" onPress={() => load(new Set(), true)} />
      </CenteredScreen>
    );
  }

  return (
    <Screen>
      {/* 1行で横に流す。左右は Screen の余白を打ち消して、画面の端まで流れるようにする */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sceneScroll}>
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
      </ScrollView>
      <PrimaryButton label="ほかの曲を出す" icon="refresh" variant="text" onPress={() => load(new Set(seen.current))} />
      {state.recs.length === 0 ? (
        <EmptyState text="おすすめできる曲が見つかりませんでした。" />
      ) : (
        state.recs.map((rec) => <RecommendationCard key={rec.track.id} rec={rec} scene={scene} />)
      )}
      <PrimaryButton label="おすすめの履歴を見る" variant="text" onPress={() => router.push('/recommendations')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  sceneScroll: { flexGrow: 0, marginHorizontal: -spacing.lg },
  scenes: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  error: { fontSize: fontSize.md, lineHeight: lineHeight.md, textAlign: 'center' },
});
