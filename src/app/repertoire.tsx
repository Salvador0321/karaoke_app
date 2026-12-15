import { Stack, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';

import { artistNames, catalog } from '@/catalog';
import { listRepertoire, type RepertoireItem } from '@/db/sungLog';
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
      <Stack.Screen options={{ title: '十八番リスト' }} />
      {items === null ? (
        <ActivityIndicator style={styles.loading} size="large" accessibilityLabel="読み込み中" />
      ) : (
        <FlatList
          style={styles.screen}
          contentContainerStyle={styles.content}
          data={items}
          keyExtractor={(item) => item.trackId}
          ListEmptyComponent={<Text style={styles.empty}>まだ記録がありません。おすすめの曲を歌ったら「歌った！」で記録しましょう。</Text>}
          renderItem={({ item, index }) => {
            const track = trackById.get(item.trackId);
            return (
              <View style={styles.row}>
                <Text style={styles.rank}>{index + 1}</Text>
                <View style={styles.body}>
                  <Text style={styles.title}>{track?.title ?? item.trackId}</Text>
                  <Text style={styles.artist}>{track ? artistNames(track.artist_ids) : ''}</Text>
                  <Text style={styles.meta}>
                    いつものキー：{formatKeyShift(item.usualKey)} ・ {item.timesSung}回（うまく歌えた {item.greatCount}回） ・ 最後{' '}
                    {formatDate(item.lastSungAt)}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  screen: { backgroundColor: '#F6F6F9' },
  content: { padding: 16, gap: 10 },
  empty: { fontSize: 15, color: '#444444', textAlign: 'center', marginTop: 32, lineHeight: 22 },
  row: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 14, backgroundColor: '#FFFFFF' },
  rank: { fontSize: 20, fontWeight: 'bold', color: '#3D3AD8', minWidth: 24 },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: 'bold', color: '#222222' },
  artist: { fontSize: 14, color: '#444444' },
  meta: { fontSize: 13, color: '#555555', marginTop: 4 },
});
