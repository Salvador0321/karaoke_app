import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { lyricsSearchUrl } from '@/adapters/lyricsSearch';
import { artistNames } from '@/catalog';
import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';
import type { Recommendation, Role } from '@/types/recommend';

import { Card } from './Card';
import { Icon } from './Icon';

// 枠の名前（使う人向けの言葉）。Record<キーの型, 値の型> は「すべての Role にラベルがある」ことを TypeScript に確認させる書き方
export const ROLE_LABEL: Record<Role, string> = {
  main: '迷ったらこれ',
  safe: '外さない',
  discovery: '新しく挑戦',
};

const HEIGHT_RATIO = 0.42; // 画面の高さに対するカードの高さ

/** おすすめ1曲の大きなカード。「次へ」「歌う！」の操作は RecommendationDeck が持つ */
export function RecommendationCard({ rec, accent }: { rec: Recommendation; accent: string }) {
  const { height } = useWindowDimensions();
  const artist = artistNames(rec.track.artist_ids);

  return (
    <Card style={[styles.card, { minHeight: height * HEIGHT_RATIO, borderColor: accent }]}>
      <Text style={[styles.role, { color: accent }]}>{ROLE_LABEL[rec.role]}</Text>

      <View style={styles.song}>
        <Text style={styles.title}>{rec.track.title}</Text>
        <Text style={styles.artist}>{artist}</Text>
      </View>

      <View style={styles.tags}>
        {rec.reasons.map((r) => (
          <Text key={r} style={styles.reason}>
            {r}
          </Text>
        ))}
      </View>

      <Pressable
        accessibilityRole="link"
        accessibilityHint="ブラウザで歌詞の検索結果を開きます"
        onPress={() => Linking.openURL(lyricsSearchUrl(rec.track.title, artist))}
        style={styles.link}
      >
        <Text style={styles.linkText}>歌詞を検索</Text>
        <Icon name="external" size={fontSize.md} />
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.xl, gap: spacing.lg, borderWidth: 2 },
  role: { fontSize: fontSize.md, fontWeight: 'bold', textAlign: 'center' },
  song: { flexGrow: 1, justifyContent: 'center', gap: spacing.sm },
  title: { fontSize: fontSize.xxl, fontWeight: 'bold', color: colors.text, textAlign: 'center' },
  artist: { fontSize: fontSize.md, color: colors.textMuted, textAlign: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm },
  reason: {
    fontSize: fontSize.xs,
    color: colors.onPrimarySoft,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  link: { minHeight: touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  linkText: { fontSize: fontSize.sm, color: colors.primary, textDecorationLine: 'underline' },
});
