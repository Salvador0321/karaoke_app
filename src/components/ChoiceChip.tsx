import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, fontSize, spacing, touchTarget } from '@/theme';

// Props の型。コンポーネントが受け取る値を宣言する
type Props = {
  label: string;
  selected: boolean;
  onPress: () => void; // 引数なし・戻り値なしの関数
  single?: boolean; // 1つだけ選ぶ（読み上げではラジオボタン）
};

/** 選択用のチップ。読み上げ機能ではチェックボックス（single ならラジオボタン）として扱われる */
export function ChoiceChip({ label, selected, onPress, single = false }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={single ? 'radio' : 'checkbox'}
      accessibilityState={{ checked: selected }}
      style={[styles.chip, selected && styles.selected]}
    >
      <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: touchTarget / 2, // 両端を半円にする
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  label: { fontSize: fontSize.md, color: colors.text },
  selectedLabel: { color: colors.onPrimary, fontWeight: 'bold' },
});
