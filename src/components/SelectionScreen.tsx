import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChoiceChip } from './ChoiceChip';
import { PrimaryButton } from './PrimaryButton';

type Props = {
  heading: string;
  hint?: string;
  options: { id: string; label: string }[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onNext: () => void;
  saving: boolean;
  // 検索欄。search を渡したときだけ表示する
  search?: { value: string; onChange: (text: string) => void; placeholder: string };
  emptyText?: string; // 選択肢が0件のときの文
  children?: ReactNode; // チップの下に置く追加の部品（ReactNode は「画面に出せるもの何でも」の型）
};

/** ジャンル選択・アーティスト選択で共通の「チップを選んで次へ」画面 */
export function SelectionScreen({ heading, hint = 'いくつでも選べます', options, selected, onToggle, onNext, saving, search, emptyText, children }: Props) {
  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.heading} accessibilityRole="header">
          {heading}
        </Text>
        <Text style={styles.hint}>{hint}</Text>
        {search && (
          <TextInput
            value={search.value}
            onChangeText={search.onChange}
            placeholder={search.placeholder}
            placeholderTextColor="#5E5E68"
            accessibilityLabel={search.placeholder}
            clearButtonMode="while-editing"
            autoCorrect={false}
            returnKeyType="search"
            style={styles.search}
          />
        )}
        <View style={styles.chips}>
          {options.map((o) => (
            <ChoiceChip key={o.id} label={o.label} selected={selected.has(o.id)} onPress={() => onToggle(o.id)} />
          ))}
        </View>
        {options.length === 0 && emptyText && <Text style={styles.empty}>{emptyText}</Text>}
        {children}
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
  search: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#8A8A94',
    backgroundColor: '#FFFFFF',
    fontSize: 16,
    color: '#222222',
    marginBottom: 8,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  empty: { fontSize: 15, color: '#555555', marginTop: 8 },
  footer: { padding: 16 },
});
