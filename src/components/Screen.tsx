import type { ReactNode } from 'react';
import { ScrollView, type ScrollViewProps, StyleSheet, View, type ViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme';

type Props = ScrollViewProps & {
  safeBottom?: boolean; // 画面の下端（ホームバー）を避ける
  footer?: ReactNode; // スクロールしても下に残る部分（渡すと safeBottom も効く）
};

/** 画面の外枠。背景色と余白をそろえ、中身はスクロールできる */
export function Screen({ safeBottom = false, footer, style, contentContainerStyle, ...props }: Props) {
  const scroll = (
    <ScrollView {...props} style={[screenStyles.screen, style]} contentContainerStyle={[screenStyles.content, contentContainerStyle]} />
  );
  if (!safeBottom && !footer) return scroll;
  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      {scroll}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

/** エラーなど、短い中身を真ん中に置く画面 */
export function CenteredScreen({ style, ...props }: ViewProps) {
  return <View {...props} style={[styles.centered, style]} />;
}

/** FlatList の画面で Screen と同じ見た目にするためのスタイル */
export const screenStyles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg },
});

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  footer: { padding: spacing.lg },
  centered: { flex: 1, justifyContent: 'center', gap: spacing.lg, padding: spacing.xl, backgroundColor: colors.background },
});
