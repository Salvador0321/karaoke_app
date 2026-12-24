import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';

import { artistNames, catalog } from '@/catalog';
import { Card } from '@/components/Card';
import { ConfirmRow } from '@/components/ConfirmRow';
import { EmptyState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { PrimaryButton } from '@/components/PrimaryButton';
import { screenStyles } from '@/components/Screen';
import { StatusText, useStatus } from '@/components/StatusText';
import { type BookmarkItem, listBookmarks, removeBookmark } from '@/db/bookmarks';
import { listRepertoire, type RepertoireItem, undoLastSung } from '@/db/sungLog';
import { colors, fontSize, spacing, textStyles } from '@/theme';
import { formatKeyShift } from '@/vocal/notes';

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

export default function RepertoireScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [items, setItems] = useState<RepertoireItem[] | null>(null);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]); // 歌いたい曲（上に別の枠で出す）
  const [confirming, setConfirming] = useState<string | null>(null); // 取り消してよいか確かめている曲
  const [status, setMessage] = useStatus();
  const trackById = new Map(catalog.tracks.map((t) => [t.id, t])); // 自動追加で曲が増えるので画面を開くたびに作る

  useFocusEffect(
    useCallback(() => {
      // タブは切り替えても画面が残るので、前の知らせと確認を消す
      setConfirming(null);
      setMessage(null);
      listRepertoire(db).then(setItems);
      // 歌った記録を付けた曲は消えているので、開くたびに読み直す
      listBookmarks(db)
        .then(setBookmarks)
        .catch((e) => console.warn('歌いたい曲を読めませんでした', e));
    }, [db, setMessage]),
  );

  async function undo(trackId: string, title: string) {
    setConfirming(null);
    try {
      await undoLastSung(db, trackId);
      setItems(await listRepertoire(db));
      setBookmarks(await listBookmarks(db)); // 取り消しで、その記録で消えたブックマークが戻ることがある
      setMessage(`「${title}」の最後の記録を取り消しました`, 'success');
    } catch (e) {
      setMessage(`取り消せませんでした：${(e as Error).message}`, 'error');
    }
  }

  // ブックマークは軽い保存なので、確認なしで外す
  async function unbookmark(trackId: string, title: string) {
    try {
      await removeBookmark(db, trackId);
      setBookmarks(await listBookmarks(db));
      setMessage(`「${title}」を歌いたい曲から外しました`, 'success');
    } catch (e) {
      setMessage(`外せませんでした：${(e as Error).message}`, 'error');
    }
  }

  const bookmarkSection = (
    <Card>
      <Text style={styles.heading} accessibilityRole="header">
        歌いたい曲
      </Text>
      {bookmarks.length === 0 ? (
        <Text style={styles.note}>おすすめのカードのしおりのアイコンで保存できます。歌った記録を付けると、ここから消えます。</Text>
      ) : (
        bookmarks.map((b, i) => {
          const track = trackById.get(b.trackId);
          const title = track?.title ?? b.trackId;
          return (
            <ListRow
              key={b.trackId}
              title={title}
              subtitle={track ? artistNames(track.artist_ids) : undefined}
              divider={i < bookmarks.length - 1}
              trailing={
                <View style={styles.actions}>
                  <PrimaryButton
                    label="外す"
                    variant="text"
                    size="small"
                    accessibilityLabel={`${title}を歌いたい曲から外す`}
                    onPress={() => unbookmark(b.trackId, title)}
                  />
                  {track && (
                    <PrimaryButton
                      label="歌った！"
                      variant="positive"
                      size="small"
                      accessibilityLabel={`${title}を歌った`}
                      onPress={() => router.push({ pathname: '/sung', params: { trackId: track.id } })}
                    />
                  )}
                </View>
              }
            />
          );
        })
      )}
    </Card>
  );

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
          ListHeaderComponent={
            <View style={styles.header}>
              {bookmarkSection}
              <Text style={styles.heading} accessibilityRole="header">
                十八番
              </Text>
            </View>
          }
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
  header: { gap: spacing.lg },
  heading: textStyles.heading,
  note: textStyles.note,
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  rank: { fontSize: fontSize.xl, fontWeight: 'bold', color: colors.primary, minWidth: 24 },
});
