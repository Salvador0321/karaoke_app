import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing, textStyles } from '@/theme';
import type { Recommendation } from '@/types/recommend';

import { Card } from './Card';
import { EmptyState } from './EmptyState';
import { PrimaryButton } from './PrimaryButton';
import { RecommendationCard } from './RecommendationCard';
import type { Tone } from './recommendationTone';
import { StatusText } from './StatusText';
import { SwipeCard, type SwipeCardHandle, type SwipeDirection } from './SwipeCard';

type Props = {
  recs: Recommendation[];
  tones: Tone[]; // recs と同じ並び
  deckId: number; // 束を出し直すと変わる番号。同じ曲がまた先頭に来てもカードを作り直すため
  position: number; // 何枚目か。recs.length なら全曲見終わった
  onSwiped: (rec: Recommendation, direction: SwipeDirection) => void;
  onMore: () => void;
};

/** おすすめを1枚ずつ出す。スワイプでもボタンでもめくれ、全曲見終わったら「ほかの曲を出す」を出す */
export function RecommendationDeck({ recs, tones, deckId, position, onSwiped, onMore }: Props) {
  const card = useRef<SwipeCardHandle>(null);

  if (position >= recs.length) {
    return (
      <Card>
        <EmptyState text="おすすめを全部見終わりました。" />
        <PrimaryButton label="ほかの曲を出す" icon="refresh" onPress={onMore} />
      </Card>
    );
  }

  const rec = recs[position];
  return (
    <View style={styles.deck}>
      {/* ボタンでめくるとフォーカスはボタンに残るので、カードが変わったことを読み上げで知らせる */}
      <StatusText text={`${recs.length}曲中 ${position + 1}曲目`} style={styles.count} />
      <SwipeCard
        key={`${deckId}:${rec.track.id}`}
        ref={card}
        leftLabel="次へ"
        rightLabel="歌う！"
        onSwiped={(direction) => onSwiped(rec, direction)}
      >
        <RecommendationCard rec={rec} accent={tones[position].accent} />
      </SwipeCard>
      {/* 並びはスワイプの向きに合わせる（左＝次へ、右＝歌う） */}
      <View style={styles.actions}>
        <View style={styles.action}>
          <PrimaryButton label="次へ" variant="outline" onPress={() => card.current?.swipe('left')} />
        </View>
        <View style={styles.action}>
          <PrimaryButton label="歌う！" onPress={() => card.current?.swipe('right')} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  deck: { gap: spacing.lg },
  count: { ...textStyles.note, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
});
