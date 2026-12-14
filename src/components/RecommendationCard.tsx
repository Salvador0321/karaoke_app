import { useRouter } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { lyricsSearchUrl } from '@/adapters/lyricsSearch';
import { artistNames } from '@/catalog';
import type { SceneId } from '@/recommend/scenes';
import type { Recommendation, Role } from '@/types/recommend';

import { PrimaryButton } from './PrimaryButton';

// Record<キーの型, 値の型> は「すべての Role にラベルがある」ことを TypeScript に確認させる書き方
const ROLE_LABEL: Record<Role, string> = {
  main: '本命',
  safe: '安全枠',
  discovery: '発見枠',
};

export function RecommendationCard({ rec, scene }: { rec: Recommendation; scene: SceneId | null }) {
  const router = useRouter();
  const artist = artistNames(rec.track.artist_ids);
  const isMain = rec.role === 'main';

  return (
    <View style={[styles.card, isMain && styles.mainCard]}>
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
          <Text style={styles.linkText}>歌詞を検索 ↗</Text>
        </Pressable>
        <PrimaryButton
          label="歌った！"
          onPress={() =>
            router.push({ pathname: '/sung/[trackId]', params: scene ? { trackId: rec.track.id, scene } : { trackId: rec.track.id } })
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 6, padding: 16, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E2EA' },
  mainCard: { padding: 20, borderColor: '#3D3AD8', borderWidth: 2 },
  role: { fontSize: 13, fontWeight: 'bold', color: '#555555' },
  mainRole: { color: '#3D3AD8' },
  title: { fontSize: 20, fontWeight: 'bold', color: '#222222' },
  mainTitle: { fontSize: 26 },
  artist: { fontSize: 15, color: '#444444' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  reason: { fontSize: 13, color: '#2B2A99', backgroundColor: '#ECECFC', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: 15, color: '#3D3AD8', textDecorationLine: 'underline' },
});
