import { StyleSheet, Text } from 'react-native';

import { colors, fontSize, lineHeight, spacing } from '@/theme';

/** 一覧などに出すものがないときの文 */
export function EmptyState({ text }: { text: string }) {
  return <Text style={styles.text}>{text}</Text>;
}

const styles = StyleSheet.create({
  text: {
    padding: spacing.xl,
    fontSize: fontSize.md,
    lineHeight: lineHeight.md,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
