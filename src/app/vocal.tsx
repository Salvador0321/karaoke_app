import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { NoteStepper } from '@/components/NoteStepper';
import { PrimaryButton } from '@/components/PrimaryButton';
import { loadVocalProfile, saveVocalProfile } from '@/db/vocal';
import type { ComfortRange } from '@/vocal/keySuggestion';

const MIN_MIDI = 36; // C2
const MAX_MIDI = 84; // C6

// 目安の快適音域（一般的な地声の範囲）
const PRESETS: { label: string; range: ComfortRange }[] = [
  { label: '男性の目安', range: { low: 48, high: 67 } }, // C3〜G4
  { label: '女性の目安', range: { low: 57, high: 74 } }, // A3〜D5
];

export default function VocalScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [range, setRange] = useState<ComfortRange>(PRESETS[0].range);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadVocalProfile(db).then((saved) => saved && setRange(saved)); // 保存済みなら表示する
  }, [db]);

  async function save() {
    setSaving(true);
    try {
      await saveVocalProfile(db, range);
      router.back();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: '音域の設定' }} />
      <Text style={styles.heading}>無理なく出せる音域は？</Text>
      <Text style={styles.hint}>
        地声で楽に歌える一番低い音と一番高い音を選んでください。わからなければ目安から始めて、歌いながら調整できます。
        {'\n'}（C4 = ピアノの真ん中のド）
      </Text>

      <View style={styles.presets}>
        {PRESETS.map((p) => (
          <View key={p.label} style={styles.preset}>
            <PrimaryButton label={p.label} variant="secondary" onPress={() => setRange(p.range)} />
          </View>
        ))}
      </View>

      <View style={styles.card}>
        {/* 下限は上限を超えず、上限は下限を下回らないように min / max を相手の値にする */}
        <NoteStepper
          label="一番低い音"
          value={range.low}
          min={MIN_MIDI}
          max={range.high}
          onChange={(low) => setRange({ ...range, low })}
        />
        <NoteStepper
          label="一番高い音"
          value={range.high}
          min={range.low}
          max={MAX_MIDI}
          onChange={(high) => setRange({ ...range, high })}
        />
      </View>

      <PrimaryButton label="保存する" onPress={save} disabled={saving} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#F6F6F9' },
  content: { padding: 20, gap: 16 },
  heading: { fontSize: 22, fontWeight: 'bold', color: '#222222' },
  hint: { fontSize: 14, lineHeight: 21, color: '#555555' },
  presets: { flexDirection: 'row', gap: 10 },
  preset: { flex: 1 },
  card: { padding: 16, borderRadius: 16, backgroundColor: '#FFFFFF' },
});
