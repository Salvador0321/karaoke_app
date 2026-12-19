import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text } from 'react-native';

import { artistNames, catalog } from '@/catalog';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { PrimaryButton } from '@/components/PrimaryButton';
import { screenStyles } from '@/components/Screen';
import { type HistoryBatch, listRecommendationHistory } from '@/db/recommendationHistory';
import { SCENES } from '@/recommend/scenes';
import { colors, fontSize } from '@/theme';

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
          style={screenStyles.screen}
          contentContainerStyle={screenStyles.content}
          data={batches}
          keyExtractor={(b) => b.createdAt}
          ListEmptyComponent={<EmptyState text="まだ履歴がありません。「おすすめ」タブで曲を出すとここに残ります。" />}
          renderItem={({ item: batch }) => (
            <Card>
              <Text style={styles.when}>
                {formatDateTime(batch.createdAt)} ・ {SCENES.find((s) => s.id === batch.scene)?.label ?? 'いつもの'}
              </Text>
              {batch.items.map((item) => {
                const track = trackById.get(item.trackId);
                if (!track) return null; // 自動追加の曲がカタログから消えた場合
                return (
                  <ListRow
                    key={item.trackId}
                    title={track.title}
                    subtitle={`${artistNames(track.artist_ids)} ・ ${ROLE_LABEL[item.role]}`}
                    trailing={
                      <PrimaryButton
                        label="歌った！"
                        variant="outline"
                        size="small"
                        onPress={() => router.push({ pathname: '/sung', params: { trackId: track.id } })}
                      />
                    }
                  />
                );
              })}
            </Card>
          )}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  when: { fontSize: fontSize.sm, fontWeight: 'bold', color: colors.primary },
});
