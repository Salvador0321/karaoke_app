import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { artistNames, catalog, genreNamesOf } from '@/catalog';
import { pickCardTracks } from '@/catalog/pickCardTracks';
import { PrimaryButton } from '@/components/PrimaryButton';
import {
  type Answer,
  completeOnboarding,
  loadArtistSelection,
  loadGenreSelection,
  saveTrackAnswer,
} from '@/db/preferences';
import type { Track } from '@/types/catalog';

const ANSWERS: { answer: Answer; label: string }[] = [
  { answer: 'canSing', label: '歌える' },
  { answer: 'know', label: '知ってる' },
  { answer: 'unknown', label: '知らない' },
];

export default function CardsStep() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [tracks, setTracks] = useState<Track[] | null>(null); // null = 読み込み中
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      // Promise.all で2つの読み込みを同時に待つ
      const [artistIds, genreIds] = await Promise.all([loadArtistSelection(db), loadGenreSelection(db)]);
      setTracks(pickCardTracks(catalog, artistIds, genreIds));
    })().catch(() => setTracks([])); // 読めなければ曲カードなしで（どのボタンでも）設定を終えられるようにする
  }, [db]);

  if (tracks === null) {
    return <ActivityIndicator style={styles.loading} size="large" accessibilityLabel="読み込み中" />;
  }

  const track = tracks[index];

  async function answer(a: Answer) {
    if (saving) return; // 連打で二重に保存しない
    setSaving(true);
    try {
      if (track) await saveTrackAnswer(db, track.id, a);
      if (track && index + 1 < tracks!.length) {
        setIndex(index + 1);
      } else {
        await completeOnboarding(db);
        // 設定画面の履歴をすべて閉じ、残った最初の画面をホームに置き換える（戻るボタンで設定に戻らないように）
        if (router.canDismiss()) router.dismissAll();
        router.replace('/');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* 文字を大きくしている人でもボタンが画面の外に出ないよう、スクロールできるようにする */}
      <ScrollView contentContainerStyle={styles.content}>
        <Stack.Screen options={{ title: `3/3 曲カード（${index + 1}/${tracks.length}）` }} />
        {track && (
          <View style={styles.card} accessible accessibilityLabel={`${track.title}、${artistNames(track.artist_ids)}`}>
            <Text style={styles.title}>{track.title}</Text>
            <Text style={styles.artist}>{artistNames(track.artist_ids)}</Text>
            <Text style={styles.meta}>
              {[track.release_year, ...genreNamesOf(track.id)].filter(Boolean).join(' ・ ')}
            </Text>
          </View>
        )}
        <Text style={styles.question}>この曲、どのくらい知ってる？</Text>
        <View style={styles.buttons}>
          {ANSWERS.map(({ answer: a, label }) => (
            <PrimaryButton
              key={a}
              label={label}
              onPress={() => answer(a)}
              disabled={saving}
              variant={a === 'unknown' ? 'secondary' : 'primary'}
            />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  container: { flex: 1, backgroundColor: '#F6F6F9' },
  content: { flexGrow: 1, padding: 20, gap: 16 },
  card: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    padding: 24,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  title: { fontSize: 28, fontWeight: 'bold', color: '#222222', textAlign: 'center' },
  artist: { fontSize: 18, color: '#444444' },
  meta: { fontSize: 14, color: '#666666' },
  question: { fontSize: 16, color: '#333333', textAlign: 'center' },
  buttons: { gap: 10 },
});
