import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text } from 'react-native';

import { artistNames, catalog } from '@/catalog';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { screenStyles } from '@/components/Screen';
import { listRepertoire, type RepertoireItem } from '@/db/sungLog';
import { colors, fontSize } from '@/theme';
import { formatKeyShift } from '@/vocal/notes';

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

export default function RepertoireScreen() {
  const db = useSQLiteContext();
  const [items, setItems] = useState<RepertoireItem[] | null>(null);
  const trackById = new Map(catalog.tracks.map((t) => [t.id, t])); // 自動追加で曲が増えるので画面を開くたびに作る

  useFocusEffect(
    useCallback(() => {
      listRepertoire(db).then(setItems);
    }, [db]),
  );

  return (
    <>
      {items === null ? (
        <ActivityIndicator style={styles.loading} size="large" accessibilityLabel="読み込み中" />
      ) : (
        <FlatList
          style={screenStyles.screen}
          contentContainerStyle={screenStyles.content}
          data={items}
          keyExtractor={(item) => item.trackId}
          ListEmptyComponent={<EmptyState text="まだ記録がありません。おすすめの曲を歌ったら「歌った！」で記録しましょう。" />}
          renderItem={({ item, index }) => {
            const track = trackById.get(item.trackId);
            return (
              <Card>
                <ListRow
                  leading={<Text style={styles.rank}>{index + 1}</Text>}
                  title={track?.title ?? item.trackId}
                  subtitle={track ? artistNames(track.artist_ids) : undefined}
                  meta={`いつものキー：${formatKeyShift(item.usualKey)} ・ ${item.timesSung}回（うまく歌えた ${item.greatCount}回） ・ 最後 ${formatDate(item.lastSungAt)}`}
                />
              </Card>
            );
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  rank: { fontSize: fontSize.xl, fontWeight: 'bold', color: colors.primary, minWidth: 24 },
});
