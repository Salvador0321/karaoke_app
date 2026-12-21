import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text } from 'react-native';

import { artistNames, catalog } from '@/catalog';
import { Card } from '@/components/Card';
import { ConfirmRow } from '@/components/ConfirmRow';
import { EmptyState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { PrimaryButton } from '@/components/PrimaryButton';
import { screenStyles } from '@/components/Screen';
import { StatusText, useStatus } from '@/components/StatusText';
import { listRepertoire, type RepertoireItem, undoLastSung } from '@/db/sungLog';
import { colors, fontSize, spacing, textStyles } from '@/theme';
import { formatKeyShift } from '@/vocal/notes';

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

export default function RepertoireScreen() {
  const db = useSQLiteContext();
  const [items, setItems] = useState<RepertoireItem[] | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null); // 取り消してよいか確かめている曲
  const [status, setMessage] = useStatus();
  const trackById = new Map(catalog.tracks.map((t) => [t.id, t])); // 自動追加で曲が増えるので画面を開くたびに作る

  useFocusEffect(
    useCallback(() => {
      // タブは切り替えても画面が残るので、前の知らせと確認を消す
      setConfirming(null);
      setMessage(null);
      listRepertoire(db).then(setItems);
    }, [db, setMessage]),
  );

  async function undo(trackId: string, title: string) {
    setConfirming(null);
    try {
      await undoLastSung(db, trackId);
      setItems(await listRepertoire(db));
      setMessage(`「${title}」の最後の記録を取り消しました`, 'success');
    } catch (e) {
      setMessage(`取り消せませんでした：${(e as Error).message}`, 'error');
    }
  }

  return (
    <>
      <StatusText {...status} style={styles.message} />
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
            const title = track?.title ?? item.trackId;
            return (
              <Card>
                <ListRow
                  leading={<Text style={styles.rank}>{index + 1}</Text>}
                  title={title}
                  subtitle={track ? artistNames(track.artist_ids) : undefined}
                  meta={`いつものキー：${formatKeyShift(item.usualKey)} ・ ${item.timesSung}回（うまく歌えた ${item.greatCount}回） ・ 最後 ${formatDate(item.lastSungAt)}`}
                  trailing={
                    confirming !== item.trackId && (
                      <PrimaryButton
                        label="取り消す"
                        variant="text"
                        size="small"
                        accessibilityLabel={`${title}の最後の記録を取り消す`}
                        onPress={() => setConfirming(item.trackId)}
                      />
                    )
                  }
                />
                {confirming === item.trackId && (
                  <ConfirmRow
                    message={`${formatDate(item.lastSungAt)} の記録を取り消しますか？${item.timesSung === 1 ? 'この曲はリストから消えます。' : ''}`}
                    confirmLabel="取り消す"
                    accessibilityLabel={`${title}の最後の記録を取り消す`}
                    onConfirm={() => undo(item.trackId, title)}
                    onCancel={() => setConfirming(null)}
                  />
                )}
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
  message: { ...textStyles.note, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  rank: { fontSize: fontSize.xl, fontWeight: 'bold', color: colors.primary, minWidth: 24 },
});
