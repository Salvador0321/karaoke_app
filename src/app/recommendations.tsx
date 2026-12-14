import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';

import { artistNames, catalog } from '@/catalog';
import { PrimaryButton } from '@/components/PrimaryButton';
import { type HistoryBatch, listRecommendationHistory } from '@/db/recommendationHistory';
import { SCENES } from '@/recommend/scenes';

const ROLE_LABEL = { main: '本命', safe: '安全枠', discovery: '発見枠' } as const;

const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** これまでに出したおすすめ。あとから「歌った！」を記録できる */
export default function RecommendationsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [batches, setBatches] = useState<HistoryBatch[] | null>(null);
  const trackById = new Map(catalog.tracks.map((t) => [t.id, t])); // 自動追加で曲が増えるので画面を開くたびに作る

  useFocusEffect(
    useCallback(() => {
      listRecommendationHistory(db).then(setBatches);
    }, [db]),
  );

  return (
    <>
      <Stack.Screen options={{ title: 'おすすめの履歴' }} />
      {batches === null ? (
        <ActivityIndicator style={styles.loading} size="large" accessibilityLabel="読み込み中" />
      ) : (
        <FlatList
          style={styles.screen}
          contentContainerStyle={styles.content}
          data={batches}
          keyExtractor={(b) => b.createdAt}
          ListEmptyComponent={<Text style={styles.empty}>まだ履歴がありません。ホームでおすすめを出すとここに残ります。</Text>}
          renderItem={({ item: batch }) => (
            <View style={styles.batch}>
              <Text style={styles.when}>
                {formatDateTime(batch.createdAt)} ・ {SCENES.find((s) => s.id === batch.scene)?.label ?? 'いつもの'}
              </Text>
              {batch.items.map((item) => {
                const track = trackById.get(item.trackId);
                if (!track) return null; // 自動追加の曲がカタログから消えた場合
                return (
                  <View key={item.trackId} style={styles.row}>
                    <View style={styles.body}>
                      <Text style={styles.title}>{track.title}</Text>
                      <Text style={styles.meta}>
                        {artistNames(track.artist_ids)} ・ {ROLE_LABEL[item.role]}
                      </Text>
                    </View>
                    <PrimaryButton
                      label="歌った！"
                      variant="secondary"
                      onPress={() => router.push({ pathname: '/sung/[trackId]', params: { trackId: track.id } })}
                    />
                  </View>
                );
              })}
            </View>
          )}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  screen: { backgroundColor: '#F6F6F9' },
  content: { padding: 16, gap: 14 },
  empty: { fontSize: 15, color: '#444444', textAlign: 'center', marginTop: 32, lineHeight: 22 },
  batch: { gap: 6, padding: 14, borderRadius: 14, backgroundColor: '#FFFFFF' },
  when: { fontSize: 14, fontWeight: 'bold', color: '#3D3AD8' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: 'bold', color: '#222222' },
  meta: { fontSize: 13, color: '#555555' },
});
