import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChoiceChip } from './ChoiceChip';
import { PrimaryButton } from './PrimaryButton';

type Props = {
  heading: string;
  options: { id: string; label: string }[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onNext: () => void;
  saving: boolean;
};

/** アーティスト選択・ジャンル選択で共通の「チップを選んで次へ」画面 */
export function SelectionScreen({ heading, options, selected, onToggle, onNext, saving }: Props) {
  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.heading}>{heading}</Text>
        <Text style={styles.hint}>いくつでも選べます</Text>
        <View style={styles.chips}>
          {options.map((o) => (
            <ChoiceChip key={o.id} label={o.label} selected={selected.has(o.id)} onPress={() => onToggle(o.id)} />
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton
          label={selected.size === 0 ? '1つ以上選んでください' : `次へ（${selected.size}件）`}
          onPress={onNext}
          disabled={selected.size === 0 || saving}
        />
      </View>
    </SafeAreaView>
  );
}

/** Set に入っていれば取り除き、なければ足した新しい Set を返す（state は直接書き換えない） */
export function toggle(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F6F6F9' },
  content: { padding: 20, gap: 8 },
  heading: { fontSize: 22, fontWeight: 'bold', color: '#222222' },
  hint: { fontSize: 14, color: '#555555', marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  footer: { padding: 16 },
});
