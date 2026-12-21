import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';
import type { Recommendation } from '@/types/recommend';

import { RecommendationCard } from './RecommendationCard';
import type { Tone } from './recommendationTone';
import { StatusText } from './StatusText';
import { SwipeCard, type SwipeCardHandle, type SwipeDirection, THRESHOLD } from './SwipeCard';

type Props = {
  recs: Recommendation[];
  tones: Tone[]; // recs と同じ並び
  deckId: number; // 束を出し直すと変わる番号。同じ曲がまた先頭に来てもカードを作り直すため
  position: number; // 何枚目か。recs.length なら次の束を作っている途中
  enterFrom?: SwipeDirection; // 取り消しで戻したカードが入ってくる側
  canUndo: boolean;
  sungByTrack: ReadonlyMap<string, { timesSung: number; usualKey: number }>; // 歌ったことのある曲の記録のまとめ
  showHint: boolean; // 初めて開いたときだけ、操作の説明を出す
  onSwiped: (rec: Recommendation, direction: SwipeDirection) => void;
  onUndo: () => void;
};

// 後ろに重ねて見せるカード（手前から順に）。手前のカードを動かすと、1段ずつ前へ出てくる
const LAYERS = [
  { scale: 0.94, y: 12 },
  { scale: 0.88, y: 24 },
];

// 矢印キーなどを自分で使う操作要素。ここにフォーカスがあるときはカードをめくらない
// （場面の選択〈radiogroup〉の矢印キーでの切り替えや、入力欄の文字消しを横取りしないため）
const OWN_KEYS =
  'input, textarea, select, [contenteditable="true"], [role="radiogroup"], [role="radio"], [role="tablist"], [role="tab"], [role="slider"], [role="listbox"], [role="option"], [role="menu"], [role="menuitem"]';

/** おすすめを1枚ずつ出す。左へスワイプで次の曲、右へで「歌った」。見終わったら次の束は呼ぶ側が続けて出す */
export function RecommendationDeck({ recs, tones, deckId, position, enterFrom, canUndo, sungByTrack, showHint, onSwiped, onUndo }: Props) {
  const card = useRef<SwipeCardHandle>(null);
  const x = useSharedValue(0); // 手前のカードの横の位置（SwipeCard が動かす）

  // PC のブラウザでは矢印キーでもめくれる（← 次へ、→ 歌った、Backspace で取り消し）。
  // タブを切り替えてもこの画面は残っているので、見えている間だけ受け付ける（useFocusEffect）
  const undoRef = useRef({ canUndo, onUndo });
  useEffect(() => {
    undoRef.current = { canUndo, onUndo }; // 最新の値を、受け付け直さずに使うため
  });
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web') return;
      const onKey = (e: KeyboardEvent) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement | null)?.closest?.(OWN_KEYS)) return;
        if (e.key === 'ArrowLeft') card.current?.swipe('left');
        else if (e.key === 'ArrowRight') card.current?.swipe('right');
        else if (e.key === 'Backspace' && undoRef.current.canUndo) undoRef.current.onUndo();
        else return;
        e.preventDefault();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, []),
  );

  if (position >= recs.length) return <ActivityIndicator style={styles.loading} accessibilityLabel="次の曲を読み込み中" />;

  const rec = recs[position];
  // 次の曲の色で後ろのカードの縁を塗る（束の最後なら、次の束の色は分からないので今の色）
  const nextAccent = (tones[position + 1] ?? tones[position]).accent;
  return (
    <View style={styles.deck}>
      {/* ヒントを押してめくるとフォーカスはヒントに残るので、カードが変わったことを読み上げだけで知らせる（画面には出さない） */}
      <StatusText text={`次の曲：${rec.track.title}`} style={styles.srOnly} />
      <View>
        {/* 奥のカードから描く（あとに描いたものが手前に来る） */}
        {LAYERS.map((layer, i) => ({ layer, front: LAYERS[i - 1], i }))
          .reverse()
          .map(({ layer, front, i }) => (
            <BehindCard key={i} x={x} layer={layer} front={front} accent={nextAccent} />
          ))}
        <SwipeCard
          key={`${deckId}:${position}:${rec.track.id}`}
          ref={card}
          x={x}
          enterFrom={enterFrom}
          wiggle={showHint}
          leftLabel="次へ"
          rightLabel="歌った！"
          onSwiped={(direction) => onSwiped(rec, direction)}
        >
          <RecommendationCard rec={rec} accent={tones[position].accent} sung={sungByTrack.get(rec.track.id)} />
        </SwipeCard>
        {showHint && (
          <View style={styles.coach}>
            <Text style={styles.coachSide}>← 次へ</Text>
            <Text style={styles.coachText}>カードを左右に{'\n'}動かして選べます</Text>
            <Text style={styles.coachSide}>歌った →</Text>
          </View>
        )}
      </View>
      {/* スワイプの向きのヒント。見た目は文字だけだが、押しても同じ動きになる（画面読み上げ・キーボード用） */}
      <View style={styles.hints}>
        <Pressable accessibilityRole="button" style={styles.hint} onPress={() => card.current?.swipe('left')}>
          <Text style={styles.hintText}>← 次へ</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="1枚戻す"
          disabled={!canUndo}
          style={[styles.hint, !canUndo && styles.disabled]}
          onPress={onUndo}
        >
          <Text style={styles.hintText}>↶ 戻す</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.hint} onPress={() => card.current?.swipe('right')}>
          <Text style={[styles.hintText, styles.sung]}>歌った →</Text>
        </Pressable>
      </View>
    </View>
  );
}

type Layer = (typeof LAYERS)[number];

/** 後ろに重ねた飾りのカード。手前のカードを動かすほど、1つ手前の段の大きさ・位置に近づく */
function BehindCard({ x, layer, front, accent }: { x: SharedValue<number>; layer: Layer; front?: Layer; accent: string }) {
  const { width } = useWindowDimensions();
  const to = front ?? { scale: 1, y: 0 };
  const style = useAnimatedStyle(() => {
    const t = interpolate(Math.abs(x.get()), [0, width * THRESHOLD], [0, 1], Extrapolation.CLAMP);
    return {
      transform: [{ translateY: layer.y + (to.y - layer.y) * t }, { scale: layer.scale + (to.scale - layer.scale) * t }],
    };
  });
  return <Animated.View style={[styles.behind, { borderColor: accent }, style]} aria-hidden />;
}

const styles = StyleSheet.create({
  deck: { gap: spacing.xl }, // 後ろのカードが下にはみ出すぶん、ヒントとの間を広めに
  loading: { minHeight: 200 },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  behind: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.lg,
    borderWidth: 2,
    backgroundColor: colors.surface,
    opacity: 0.7,
  },
  // 初めてのときの説明。カードの下の端に重ねる
  coach: {
    position: 'absolute',
    pointerEvents: 'none', // 下のカードの操作を邪魔しない
    left: spacing.lg,
    right: spacing.lg,
    bottom: -spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.text,
  },
  coachSide: { fontSize: fontSize.md, fontWeight: 'bold', color: colors.onPrimary },
  coachText: { fontSize: fontSize.xs, lineHeight: 18, textAlign: 'center', color: colors.onPrimary },
  hints: { flexDirection: 'row', justifyContent: 'space-between' },
  hint: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: spacing.sm },
  hintText: { fontSize: fontSize.md, color: colors.textMuted },
  sung: { color: colors.primary, fontWeight: 'bold' },
  disabled: { opacity: 0.35 },
});
