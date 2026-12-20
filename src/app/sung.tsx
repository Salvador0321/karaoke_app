import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { artistNames, catalog } from '@/catalog';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { NoteStepper } from '@/components/NoteStepper';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { StatusText, useStatus } from '@/components/StatusText';
import { MAX_SHIFT, recordSung, type SungUndo, undoSung } from '@/db/sungLog';
import type { SungResult } from '@/recommend/feedback';
import { SCENES } from '@/recommend/scenes';
import { colors, fontSize, spacing, textStyles } from '@/theme';
import { formatKeyShift } from '@/vocal/notes';

const RESULTS: { result: SungResult; label: string }[] = [
  { result: 'great', label: 'うまく歌えた' },
  { result: 'ok', label: 'まあまあ' },
  { result: 'hard', label: '難しかった' },
];

export default function SungScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  // URL のパラメータ（/sung?trackId=…）は文字列で届く
  const { trackId, scene } = useLocalSearchParams<{ trackId: string; scene?: string }>(); // scene はホームで選んでいた場面
  const track = catalog.tracks.find((t) => t.id === trackId);
  const [keyShift, setKeyShift] = useState(0); // 原キーから始める
  const [saving, setSaving] = useState(false); // 保存中・取り消し中
  const [saved, setSaved] = useState<SungUndo | null>(null); // 保存できたら、取り消し用の情報が入る
  const [status, setMessage] = useStatus();

  if (!track) {
    return <EmptyState text="曲が見つかりませんでした。" />;
  }

  async function save(result: SungResult) {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    try {
      setSaved(await recordSung(db, { trackId: track!.id, keyShift, result, scene: SCENES.some((s) => s.id === scene) ? scene : null, now: new Date() }));
      setMessage('記録しました', 'success');
    } catch (e) {
      setMessage(`保存できませんでした：${(e as Error).message}`, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function undo() {
    if (saving || !saved) return;
    setSaving(true);
    try {
      await undoSung(db, saved);
      setSaved(null);
      setMessage('取り消しました。選び直せます');
    } catch (e) {
      setMessage(`取り消せませんでした：${(e as Error).message}`, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: '歌った記録' }} />
      <View>
        <Text style={styles.title}>{track.title}</Text>
        <Text style={styles.artist}>{artistNames(track.artist_ids)}</Text>
      </View>

      <StatusText {...status} style={styles.message} />

      {saved ? (
        <View style={styles.buttons}>
          <PrimaryButton label="戻る" onPress={() => router.back()} disabled={saving} />
          <PrimaryButton label="取り消す" variant="outline" onPress={undo} disabled={saving} />
        </View>
      ) : (
        <>
          <Card>
            <NoteStepper
              label="歌ったキー"
              value={keyShift}
              min={-MAX_SHIFT}
              max={MAX_SHIFT}
              onChange={setKeyShift}
              format={formatKeyShift}
            />
          </Card>

          <Text style={styles.question}>どうだった？</Text>
          <View style={styles.buttons}>
            {RESULTS.map(({ result, label }) => (
              <PrimaryButton
                key={result}
                label={label}
                onPress={() => save(result)}
                disabled={saving}
                variant={result === 'hard' ? 'outline' : 'filled'}
              />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.xl, fontWeight: 'bold', color: colors.text },
  artist: { fontSize: fontSize.md, color: colors.textMuted },
  question: { fontSize: fontSize.md, color: colors.text },
  buttons: { gap: spacing.md },
  message: textStyles.note,
});
