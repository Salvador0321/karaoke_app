import { useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, spacing, touchTarget } from '@/theme';
import type { Recommendation } from '@/types/recommend';

import { RecommendationCard } from './RecommendationCard';
import type { Tone } from './recommendationTone';
import { StatusText } from './StatusText';
import { SwipeCard, type SwipeCardHandle, type SwipeDirection } from './SwipeCard';

type Props = {
  recs: Recommendation[];
  tones: Tone[]; // recs と同じ並び
  deckId: number; // 束を出し直すと変わる番号。同じ曲がまた先頭に来てもカードを作り直すため
  position: number; // 何枚目か。recs.length なら次の束を作っている途中
  onSwiped: (rec: Recommendation, direction: SwipeDirection) => void;
};

/** おすすめを1枚ずつ出す。右へスワイプで次の曲、左へで「歌った」。見終わったら次の束は呼ぶ側が続けて出す */
export function RecommendationDeck({ recs, tones, deckId, position, onSwiped }: Props) {
  const card = useRef<SwipeCardHandle>(null);

  if (position >= recs.length) return <ActivityIndicator style={styles.loading} accessibilityLabel="次の曲を読み込み中" />;

  const rec = recs[position];
  return (
    <View style={styles.deck}>
      {/* ヒントを押してめくるとフォーカスはヒントに残るので、カードが変わったことを読み上げだけで知らせる（画面には出さない） */}
      <StatusText text={`次の曲：${rec.track.title}`} style={styles.srOnly} />
      <SwipeCard
        key={`${deckId}:${rec.track.id}`}
        ref={card}
        leftLabel="歌った！"
        rightLabel="次へ"
        onSwiped={(direction) => onSwiped(rec, direction)}
      >
        <RecommendationCard rec={rec} accent={tones[position].accent} />
      </SwipeCard>
      {/* スワイプの向きのヒント。見た目は文字だけだが、押しても同じ動きでめくれる（画面読み上げ・キーボード用） */}
      <View style={styles.hints}>
        <Pressable accessibilityRole="button" style={styles.hint} onPress={() => card.current?.swipe('left')}>
          <Text style={styles.hintText}>← 歌った</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.hint} onPress={() => card.current?.swipe('right')}>
          <Text style={styles.hintText}>次へ →</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  deck: { gap: spacing.lg },
  loading: { minHeight: 200 },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  hints: { flexDirection: 'row', justifyContent: 'space-between' },
  hint: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: spacing.sm },
  hintText: { fontSize: fontSize.md, color: colors.textMuted },
});
