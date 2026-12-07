import { useRouter } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { lyricsSearchUrl } from '@/adapters/lyricsSearch';
import { artistNames } from '@/catalog';
import type { Recommendation, Role } from '@/types/recommend';
import { formatKeyShift } from '@/vocal/notes';

import { PrimaryButton } from './PrimaryButton';

// Record<キーの型, 値の型> は「すべての Role にラベルがある」ことを TypeScript に確認させる書き方
const ROLE_LABEL: Record<Role, string> = {
  main: '本命',
  safe: '予備1・安全枠',
  discovery: '予備2・発見枠',
};

export function RecommendationCard({ rec }: { rec: Recommendation }) {
  const router = useRouter();
  const artist = artistNames(rec.track.artist_ids);
  const isMain = rec.role === 'main';

  return (
    <View style={[styles.card, isMain && styles.mainCard]}>
      <Text style={[styles.role, isMain && styles.mainRole]}>{ROLE_LABEL[rec.role]}</Text>
      <Text style={[styles.title, isMain && styles.mainTitle]}>{rec.track.title}</Text>
      <Text style={styles.artist}>{artist}</Text>
      {rec.key && (
        <Text style={styles.key}>
          おすすめ：{formatKeyShift(rec.key.shift)}
          {rec.key.outOfRange > 0 && `（それでも${rec.key.outOfRange}半音はみ出します）`}
        </Text>
      )}

      <View style={styles.tags}>
        {rec.reasons.map((r) => (
          <Text key={r} style={styles.reason}>
            {r}
          </Text>
        ))}
        {rec.rangeEstimated && <Text style={styles.estimated}>音域は推定</Text>}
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
            router.push({ pathname: '/sung/[trackId]', params: { trackId: rec.track.id, shift: String(rec.key?.shift ?? 0) } })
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
  key: { fontSize: 16, fontWeight: 'bold', color: '#1F6B3A' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  reason: { fontSize: 13, color: '#2B2A99', backgroundColor: '#ECECFC', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  estimated: { fontSize: 13, color: '#7A4B00', backgroundColor: '#FFF1D6', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: 15, color: '#3D3AD8', textDecorationLine: 'underline' },
});
