import { useEffect, useRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Platform, StyleSheet, Text, View } from 'react-native';

import { spacing, textStyles } from '@/theme';

import { type ButtonRef, PrimaryButton } from './PrimaryButton';

type Props = {
  message: string;
  confirmLabel: string;
  accessibilityLabel: string; // 「外す」だけでは何のことか分からないので、「たろうを外す」のように渡す
  onConfirm: () => void;
  onCancel: () => void;
};

/** 押し間違いで消えないよう、消す前に確かめる行 */
export function ConfirmRow({ message, confirmLabel, accessibilityLabel, onConfirm, onCancel }: Props) {
  // 出たときに、確かめるボタンへフォーカスを移す（押したボタンが消えて、フォーカスが迷子にならないように）
  const button = useRef<ButtonRef>(null);
  useEffect(() => {
    const target = button.current;
    if (!target) return;
    if (Platform.OS === 'web') (target as unknown as HTMLElement).focus(); // Web では中身は HTML の要素
    else {
      const node = findNodeHandle(target);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }
  }, []);

  return (
    <View style={styles.row}>
      <Text style={textStyles.note}>{message}</Text>
      <PrimaryButton ref={button} label={confirmLabel} variant="destructive" size="small" accessibilityLabel={accessibilityLabel} onPress={onConfirm} />
      <PrimaryButton label="やめる" variant="text" size="small" onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
});
