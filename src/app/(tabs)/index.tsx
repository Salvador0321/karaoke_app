import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { SPOTIFY_CLIENT_ID } from '@/adapters/spotify';
import { ChoiceChip } from '@/components/ChoiceChip';
import { EmptyState } from '@/components/EmptyState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { RecommendationDeck } from '@/components/RecommendationDeck';
import { recommendationTones } from '@/components/recommendationTone';
import { CenteredScreen, Screen } from '@/components/Screen';
import { StatusText } from '@/components/StatusText';
import type { SwipeDirection } from '@/components/SwipeCard';
import { ToneBackground } from '@/components/ToneBackground';
import { useBookmarks } from '@/components/useBookmarks';
import { getSetting, setSetting } from '@/db/history';
import { isOnboarded } from '@/db/preferences';
import { saveRecommendations } from '@/db/recommendationHistory';
import { listRepertoire, type RepertoireItem } from '@/db/sungLog';
import { runAutoAdd, staleSimilarReferences } from '@/import/autoAdd';
import { loadRecommendUser } from '@/import/userSignals';
import { syncHistory } from '@/import/sync';
import { recommend } from '@/recommend/recommend';
import { type SceneId, SCENES } from '@/recommend/scenes';
import { type ThemeId, THEMES } from '@/recommend/themes';
import { colors, fontSize, lineHeight, spacing } from '@/theme';
import type { Recommendation } from '@/types/recommend';

// 'loading' か、未設定か、推薦結果のどれか（| でつないだ型を「判別可能な共用体」と呼ぶ）
type State = { kind: 'loading' } | { kind: 'notOnboarded' } | { kind: 'error' } | ReadyState;
// deckId はカードの束の番号（曲を出し直すと変わる）。position は何枚目を見ているか（recs.length なら全曲見終わった）
// enterFrom は「1枚戻す」で戻したカードが入ってくる側（? を付けた項目は、なくてもよい）
type ReadyState = { kind: 'ready'; recs: Recommendation[]; deckId: number; position: number; enterFrom?: SwipeDirection };
type UserData = Awaited<ReturnType<typeof loadRecommendUser>> | null; // null は最初の設定がまだ

const MAX_UNDO = 20; // 何枚まで戻せるか

const sameTracks = (a: Recommendation[], b: Recommendation[]) =>
  a.length === b.length && a.every((r, i) => r.track.id === b[i].track.id);

export default function Home() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });
  // これまでに出した曲（「ほかの曲を出す」で同じ曲を出さないため）。useRef は再描画しても中身が消えない入れ物
  const seen = useRef(new Set<string>());
  // 選んでいる場面。画面の表示用の state と、load の中から読む用の ref を両方持つ（load を作り直さずに済む）
  const [scene, setScene] = useState<SceneId | null>(null);
  const sceneRef = useRef<SceneId | null>(null);
  // 選んでいるテーマ（クリスマスなど）。場面と同じく state と ref を両方持つ。アプリを開き直したら「テーマなし」に戻る（保存しない）
  const [theme, setTheme] = useState<ThemeId | null>(null);
  const themeRef = useRef<ThemeId | null>(null);

  // DB から読んだ自分のデータ。場面を変えたり「ほかの曲を出す」を押したりするたびには読み直さない
  const userData = useRef<Promise<UserData> | null>(null);
  const generation = useRef(0); // 何回目の load か。古い load の結果で新しい結果を上書きしないため
  // めくる前の状態（「1枚戻す」で戻る先）。束をまたいでも戻れるよう、束ごと覚えておく
  const past = useRef<{ state: ReadyState; direction: SwipeDirection }[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [sungByTrack, setSungByTrack] = useState<ReadonlyMap<string, RepertoireItem>>(new Map());
  const [showHint, setShowHint] = useState(false); // 初めて開いたときだけ操作の説明を出す
  const bookmarks = useBookmarks(); // 歌いたい曲（カードの右上のアイコン）。歌った記録から戻ると消えた分を読み直す
  const backFromSung = useRef(false); // 「歌った」で記録の画面を開いた。戻ってきたら続きから出す
  const resetPast = () => {
    past.current = [];
    setCanUndo(false);
  };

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
        recs = recommend(data.index, data.user, { scene: sceneRef.current, theme: themeRef.current, now: new Date(), exclude });
      } catch (e) {
        if (userData.current === pending) userData.current = null; // 次は読み直す（あとから読み始めたものは捨てない）
        console.warn('おすすめを作れませんでした', e);
        if (gen === generation.current) setState({ kind: 'error' });
        return;
      }
      // 除いたはずの曲が出た ＝ 候補を一周した。出した曲の記録を最初からにする
      if (recs.some((r) => exclude.has(r.track.id))) seen.current = new Set();
      for (const r of recs) seen.current.add(r.track.id);
      setState((prev) => {
        // 画面に戻ったときや同期後の読み直しで同じ曲が出たなら、見ていた位置を保つ
        const keep = reload && prev.kind === 'ready' && sameTracks(prev.recs, recs);
        return { kind: 'ready', recs, deckId: keep ? prev.deckId : gen, position: keep ? prev.position : 0 };
      });
      saveRecommendations(db, recs, sceneRef.current, new Date()).catch((e) => console.warn('おすすめの履歴を保存できませんでした', e));
    },
    [db],
  );

  // 設定画面から戻ってきたときにも計算し直す。
  // あわせて、つないであるサービスから再生履歴を取り込み（1時間に1回まで）、取り込めたらもう一度計算する
  useFocusEffect(
    useCallback(() => {
      if (backFromSung.current) {
        // 歌った記録から戻ったら、見ていた続きのカードをそのまま出す。次の束は記録を反映して作る（DB から読み直す）
        backFromSung.current = false;
        userData.current = null;
      } else {
        seen.current = new Set();
        resetPast(); // 設定などから戻ったら、出し直すので戻れなくする
        load(new Set(), true);
      }
      // カードに出す「いつものキー・歌った回数」と、説明を見たことがあるか。読めなくてもおすすめは出す
      listRepertoire(db)
        .then((items) => setSungByTrack(new Map(items.map((r) => [r.trackId, r]))))
        .catch((e) => console.warn('歌った記録を読めませんでした', e));
      getSetting(db, 'swipe_hint_seen')
        .then((v) => setShowHint(v === null))
        .catch(() => {});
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
  // 初回は、まず Spotify とつなぐかを聞く（つながないときは、そこから従来の最初の設定へ進む）
  if (state.kind === 'notOnboarded') return <Redirect href="/onboarding/spotify" />;
  if (state.kind === 'error') {
    return (
      <CenteredScreen>
        <StatusText text="おすすめを作れませんでした。もう一度試すか、アプリを開き直してください" kind="error" style={styles.error} />
        <PrimaryButton label="もう一度" onPress={() => load(new Set(), true)} />
      </CenteredScreen>
    );
  }

  const { recs, deckId, position, enterFrom } = state;
  const tones = recommendationTones(recs);
  const showMore = () => load(new Set(seen.current));

  // カードが画面の外へ出たあとに呼ばれる。どちら向きでも次のカードへ進め、右（歌った）なら記録画面も開く
  function handleSwiped(rec: Recommendation, direction: SwipeDirection) {
    if (showHint) {
      setShowHint(false); // 1回めくれたら、もう説明は要らない
      setSetting(db, 'swipe_hint_seen', '1').catch((e) => console.warn('説明を見たことを保存できませんでした', e));
    }
    if (state.kind === 'ready') {
      past.current = [...past.current.slice(-(MAX_UNDO - 1)), { state: { ...state, enterFrom: undefined }, direction }];
      setCanUndo(true);
    }
    // めくっている間に曲が出し直されていたら、新しい束は進めない
    setState((s) => (s.kind === 'ready' && s.deckId === deckId && s.position === position ? { ...s, position: position + 1, enterFrom: undefined } : s)); // 次のカードは横からではなく、後ろからせり上がる
    // 束の最後の1枚なら、出した曲を除いて次の束を続けて出す（候補を一周したら最初から）
    if (position + 1 >= recs.length) showMore();
    if (direction === 'right') {
      backFromSung.current = true;
      router.push({ pathname: '/sung', params: scene ? { trackId: rec.track.id, scene } : { trackId: rec.track.id } });
    }
  }

  // 直前にめくったカードを、出ていった側から戻す
  function undo() {
    const last = past.current.pop();
    if (!last) return;
    generation.current++; // 作っている途中の次の束があれば、それは捨てる
    setCanUndo(past.current.length > 0);
    setState({ ...last.state, enterFrom: last.direction });
  }

  return (
    <ToneBackground color={tones.at(position)?.background ?? colors.background}>
      <Screen style={styles.screen}>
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
                  resetPast();
                  load();
                }}
              />
            ))}
          </View>
        </ScrollView>
        {/* テーマ（クリスマスなど）。場面とは別に選べる。選び方は場面のチップと同じ */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sceneScroll}>
          <View style={styles.scenes} accessibilityRole="radiogroup" accessibilityLabel="テーマ">
            {[{ id: null, label: 'テーマなし' }, ...THEMES].map((t) => (
              <ChoiceChip
                key={t.label}
                label={t.label}
                single
                selected={theme === t.id}
                onPress={() => {
                  themeRef.current = t.id;
                  setTheme(t.id);
                  seen.current = new Set();
                  resetPast();
                  load();
                }}
              />
            ))}
          </View>
        </ScrollView>
        <PrimaryButton label="ほかの曲を出す" icon="refresh" variant="text" onPress={showMore} />
        {recs.length === 0 ? (
          <EmptyState text="おすすめできる曲が見つかりませんでした。" />
        ) : (
          <RecommendationDeck
            recs={recs}
            tones={tones}
            deckId={deckId}
            position={position}
            enterFrom={enterFrom}
            canUndo={canUndo}
            sungByTrack={sungByTrack}
            showHint={showHint}
            bookmarked={bookmarks.bookmarked}
            onToggleBookmark={(rec) => bookmarks.toggle(rec.track.id)}
            onSwiped={handleSwiped}
            onUndo={undo}
          />
        )}
        <PrimaryButton label="おすすめの履歴を見る" variant="text" onPress={() => router.push('/recommendations')} />
      </Screen>
    </ToneBackground>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  screen: { backgroundColor: 'transparent' }, // 後ろの ToneBackground の色を見せる
  sceneScroll: { flexGrow: 0, marginHorizontal: -spacing.lg },
  scenes: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  error: { fontSize: fontSize.md, lineHeight: lineHeight.md, textAlign: 'center' },
});
