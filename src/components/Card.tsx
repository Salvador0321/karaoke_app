import { StyleSheet, View, type ViewProps } from 'react-native';

import { colors, radius, spacing } from '@/theme';

type Props = ViewProps & {
  emphasized?: boolean; // 目立たせる（太い色つきの枠）
};

/** 白い角丸の箱。中身は縦に並ぶ */
export function Card({ emphasized = false, style, ...props }: Props) {
  return <View {...props} style={[styles.card, emphasized && styles.emphasized, style]} />;
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emphasized: { borderWidth: 2, borderColor: colors.primary },
});
