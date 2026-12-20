import { useRouter } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { lyricsSearchUrl } from '@/adapters/lyricsSearch';
import { artistNames } from '@/catalog';
import type { SceneId } from '@/recommend/scenes';
import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';
import type { Recommendation, Role } from '@/types/recommend';

import { Card } from './Card';
import { Icon } from './Icon';
import { PrimaryButton } from './PrimaryButton';

// 枠の名前（使う人向けの言葉）。Record<キーの型, 値の型> は「すべての Role にラベルがある」ことを TypeScript に確認させる書き方
export const ROLE_LABEL: Record<Role, string> = {
  main: '迷ったらこれ',
  safe: '外さない',
  discovery: '新しく挑戦',
};

export function RecommendationCard({ rec, scene }: { rec: Recommendation; scene: SceneId | null }) {
  const router = useRouter();
  const artist = artistNames(rec.track.artist_ids);
  const isMain = rec.role === 'main';

  return (
    <Card emphasized={isMain}>
      <Text style={[styles.role, isMain && styles.mainRole]}>{ROLE_LABEL[rec.role]}</Text>
      <Text style={[styles.title, isMain && styles.mainTitle]}>{rec.track.title}</Text>
      <Text style={styles.artist}>{artist}</Text>

      <View style={styles.tags}>
        {rec.reasons.map((r) => (
          <Text key={r} style={styles.reason}>
            {r}
          </Text>
        ))}
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="link"
          accessibilityHint="ブラウザで歌詞の検索結果を開きます"
          onPress={() => Linking.openURL(lyricsSearchUrl(rec.track.title, artist))}
          style={styles.link}
        >
          <Text style={styles.linkText}>歌詞を検索</Text>
          <Icon name="external" size={fontSize.md} />
        </Pressable>
        <PrimaryButton
          label="歌った！"
          variant={isMain ? 'filled' : 'outline'}
          onPress={() =>
            router.push({ pathname: '/sung', params: scene ? { trackId: rec.track.id, scene } : { trackId: rec.track.id } })
          }
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  role: { fontSize: fontSize.xs, fontWeight: 'bold', color: colors.textMuted },
  mainRole: { color: colors.primary },
  title: { fontSize: fontSize.xl, fontWeight: 'bold', color: colors.text },
  mainTitle: { fontSize: fontSize.xxl },
  artist: { fontSize: fontSize.sm, color: colors.textMuted },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reason: {
    fontSize: fontSize.xs,
    color: colors.onPrimarySoft,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs },
  link: { minHeight: touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  linkText: { fontSize: fontSize.sm, color: colors.primary, textDecorationLine: 'underline' },
});
