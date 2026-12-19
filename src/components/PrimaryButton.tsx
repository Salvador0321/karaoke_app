import type { ComponentRef, Ref } from 'react';
import { Pressable, StyleSheet, Text, type View } from 'react-native';

import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';

import { Icon, type IconName } from './Icon';

export type ButtonRef = ComponentRef<typeof View>; // ボタンの実体の型（ComponentRef は「その部品の ref に入るものの型」）

type Variant = 'filled' | 'outline' | 'text' | 'destructive'; // 塗り・枠線・文字のみ・破壊的（元に戻せない操作）

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean; // ? は省略できる引数
  variant?: Variant;
  size?: 'medium' | 'small';
  icon?: IconName; // 文字の左に置くアイコン
  accessibilityLabel?: string; // 見た目の文字だけでは何のボタンか分からないとき（「外す」→「たろうを外す」）
  ref?: Ref<ButtonRef>; // フォーカスを移したいときに使う（React 19 では ref を普通の引数として受け取れる）
};

// 文字とアイコンの色
const CONTENT_COLOR: Record<Variant, string> = {
  filled: colors.onPrimary,
  outline: colors.primary,
  text: colors.primary,
  destructive: colors.onPrimary,
};

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  variant = 'filled',
  size = 'medium',
  icon,
  accessibilityLabel = label,
  ref,
}: Props) {
  const color = CONTENT_COLOR[variant];
  const small = size === 'small';
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.button, styles[variant], small && styles.small, (pressed || disabled) && styles.dimmed]}
    >
      {icon && <Icon name={icon} size={small ? fontSize.md : fontSize.lg} color={color} />}
      <Text style={[styles.label, small && styles.smallLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
  },
  small: { minHeight: touchTarget, paddingHorizontal: spacing.md },
  filled: { backgroundColor: colors.primary },
  outline: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary },
  text: { backgroundColor: 'transparent' },
  destructive: { backgroundColor: colors.error },
  dimmed: { opacity: 0.5 },
  label: { flexShrink: 1, fontSize: fontSize.md, fontWeight: 'bold', textAlign: 'center' },
  smallLabel: { fontSize: fontSize.sm },
});
