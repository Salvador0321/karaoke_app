import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, spacing, textStyles } from '@/theme';

import { ChoiceChip } from './ChoiceChip';
import { EmptyState } from './EmptyState';
import { PrimaryButton } from './PrimaryButton';
import { Screen } from './Screen';
import { TextField } from './TextField';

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
    <Screen
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      footer={
        <PrimaryButton
          label={selected.size === 0 ? '1つ以上選んでください' : `次へ（${selected.size}件）`}
          onPress={onNext}
          disabled={selected.size === 0 || saving}
        />
      }
    >
      <Text style={styles.heading} accessibilityRole="header">
        {heading}
      </Text>
      <Text style={styles.hint}>{hint}</Text>
      {search && (
        <TextField
          value={search.value}
          onChangeText={search.onChange}
          placeholder={search.placeholder}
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
      {options.length === 0 && emptyText && <EmptyState text={emptyText} />}
      {children}
    </Screen>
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
  content: { gap: spacing.sm },
  heading: { fontSize: fontSize.xl, fontWeight: 'bold', color: colors.text },
  hint: { ...textStyles.note, marginBottom: spacing.sm },
  search: { backgroundColor: colors.surface, marginBottom: spacing.sm }, // 背景が灰色なので、カードの中の入力欄と違って白にする
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
