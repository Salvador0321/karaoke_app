import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, spacing, touchTarget } from '@/theme';

import { Icon } from './Icon';

/** 押すと開く説明。長い説明は最初は閉じておき、知りたい人だけが開く */
export function Details({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        aria-expanded={open} // 読み上げで「開いている／閉じている」を伝える
        style={styles.toggle}
      >
        <Icon name={open ? 'collapse' : 'expand'} />
        <Text style={styles.label}>{label}</Text>
      </Pressable>
      {open && <View style={styles.body}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { minHeight: touchTarget, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs },
  label: { fontSize: fontSize.sm, fontWeight: 'bold', color: colors.primary },
  body: { gap: spacing.sm },
});
