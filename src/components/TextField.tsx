import { useId } from 'react';
import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';

type Props = TextInputProps & {
  label?: string; // 上に見える見出し。付けないときは accessibilityLabel を渡す
};

/** 1行の入力欄。label を渡すと、見出しと入力欄を読み上げ用に結びつける */
export function TextField({ label, style, ...props }: Props) {
  const labelId = useId();
  if (!label) return <TextInput placeholderTextColor={colors.textMuted} {...props} style={[styles.input, style]} />;
  return (
    <View style={styles.field}>
      <Text style={styles.label} nativeID={labelId}>
        {label}
      </Text>
      <TextInput
        placeholderTextColor={colors.textMuted}
        accessibilityLabelledBy={labelId}
        accessibilityLabel={label} // iOS 用（labelledBy は Web と Android だけ）
        {...props}
        style={[styles.input, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  label: { fontSize: fontSize.sm, fontWeight: 'bold', color: colors.text },
  input: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceMuted,
    fontSize: fontSize.md,
    color: colors.text,
  },
});
