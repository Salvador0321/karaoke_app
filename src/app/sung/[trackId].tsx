import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { artistNames, catalog } from '@/catalog';
import { NoteStepper } from '@/components/NoteStepper';
import { PrimaryButton } from '@/components/PrimaryButton';
import { MAX_SHIFT, recordSung } from '@/db/sungLog';
import type { SungResult } from '@/recommend/feedback';
import { SCENES } from '@/recommend/scenes';
import { formatKeyShift } from '@/vocal/notes';

const RESULTS: { result: SungResult; label: string }[] = [
  { result: 'great', label: 'うまく歌えた' },
  { result: 'ok', label: 'まあまあ' },
  { result: 'hard', label: '難しかった' },
];

export default function SungScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  // URL のパラメータは文字列で届く。[trackId] はファイル名の部分
  const { trackId, scene } = useLocalSearchParams<{ trackId: string; scene?: string }>(); // scene はホームで選んでいた場面
  const track = catalog.tracks.find((t) => t.id === trackId);
  const [keyShift, setKeyShift] = useState(0); // 原キーから始める
  const [saving, setSaving] = useState(false);

  if (!track) {
    return <Text style={styles.error}>曲が見つかりませんでした。</Text>;
  }

  async function save(result: SungResult) {
    if (saving) return;
    setSaving(true);
    try {
      await recordSung(db, { trackId: track!.id, keyShift, result, scene: SCENES.some((s) => s.id === scene) ? scene : null, now: new Date() });
      router.back();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: '歌った記録' }} />
      <View>
        <Text style={styles.title}>{track.title}</Text>
        <Text style={styles.artist}>{artistNames(track.artist_ids)}</Text>
      </View>

      <View style={styles.card}>
        <NoteStepper
          label="歌ったキー"
          value={keyShift}
          min={-MAX_SHIFT}
          max={MAX_SHIFT}
          onChange={setKeyShift}
          format={formatKeyShift}
        />
      </View>

      <Text style={styles.question}>どうだった？</Text>
      <View style={styles.buttons}>
        {RESULTS.map(({ result, label }) => (
          <PrimaryButton
            key={result}
            label={label}
            onPress={() => save(result)}
            disabled={saving}
            variant={result === 'hard' ? 'secondary' : 'primary'}
          />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#F6F6F9' },
  content: { padding: 20, gap: 16 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#222222' },
  artist: { fontSize: 16, color: '#444444' },
  card: { padding: 16, borderRadius: 16, backgroundColor: '#FFFFFF' },
  question: { fontSize: 16, color: '#333333' },
  buttons: { gap: 10 },
  error: { padding: 24, fontSize: 16 },
});
