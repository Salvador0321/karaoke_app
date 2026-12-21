import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, spacing, touchTarget } from '@/theme';

import { Icon } from './Icon';

type Props = {
  title: string;
  subtitle?: string;
  meta?: string; // subtitle より小さい補足
  leading?: ReactNode; // 左に置くもの（順位など）
  trailing?: ReactNode; // 右に置くもの（ボタンなど）
  divider?: boolean; // 下に区切り線を引く
  children?: ReactNode; // 文字の下に置くもの（タグなど）
  onPress?: () => void; // 渡すと行全体が押せるようになり、trailing がなければ右に「›」が出る
};

/** 一覧の1行。カードの中に並べて使う */
export function ListRow({ title, subtitle, meta, leading, trailing, divider = false, children, onPress }: Props) {
  const content = (
    <>
      {leading}
      <View style={styles.body}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        {children}
      </View>
      {trailing ?? (onPress ? <Icon name="next" color={colors.textMuted} /> : null)}
    </>
  );
  if (!onPress) return <View style={[styles.row, divider && styles.divider]}>{content}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button" // link にすると Web で Enter が効かない（href のない link になるため）
      style={({ pressed }) => [styles.row, styles.pressable, divider && styles.divider, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pressable: { minHeight: touchTarget, paddingVertical: spacing.sm },
  pressed: { backgroundColor: colors.surfaceMuted },
  divider: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  body: { flex: 1, gap: spacing.xs },
  title: { fontSize: fontSize.md, fontWeight: 'bold', color: colors.text },
  subtitle: { fontSize: fontSize.sm, color: colors.textMuted },
  meta: { fontSize: fontSize.xs, color: colors.textMuted },
});
