import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, spacing } from '@/theme';

import { Icon, type IconName } from './Icon';

const BUTTON_SIZE = 48;

// Web には「調整可能（上下スワイプ）」がないので、Web では −/＋ を普通のボタンとして読ませる
const WEB = Platform.OS === 'web';

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  format: (value: number) => string; // 表示の書式
};

/** 値を半音ずつ上げ下げする入力欄。読み上げ機能では「調整可能」として上下にスワイプで操作できる */
export function NoteStepper({ label, value, min, max, onChange, format }: Props) {
  const name = format(value);
  return (
    <View
      style={styles.row}
      accessible={!WEB}
      accessibilityRole={WEB ? undefined : 'adjustable'}
      accessibilityLabel={WEB ? undefined : label} // Web では親は役割のない箱なので、名前はボタンの側に付ける
      accessibilityValue={{ text: name }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment' && value < max) onChange(value + 1);
        if (e.nativeEvent.actionName === 'decrement' && value > min) onChange(value - 1);
      }}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.controls}>
        <StepButton icon="minus" a11yLabel={`${label}を下げる`} disabled={value <= min} onPress={() => onChange(value - 1)} />
        <Text style={styles.value} accessibilityLiveRegion="polite">
          {name}
        </Text>
        <StepButton icon="plus" a11yLabel={`${label}を上げる`} disabled={value >= max} onPress={() => onChange(value + 1)} />
      </View>
    </View>
  );
}

function StepButton({ icon, a11yLabel, disabled, onPress }: { icon: IconName;a11yLabel: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      // アプリの読み上げでは親の adjustable で操作するので、ボタン単体は読ませない。Web ではボタンとして読ませる
      {...(WEB
        ? { accessibilityRole: 'button' as const, accessibilityLabel: a11yLabel, accessibilityState: { disabled } }
        : { importantForAccessibility: 'no' as const })}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dimmed]}
    >
      <Icon name={icon} size={fontSize.xl} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
  label: { fontSize: fontSize.md, color: colors.text },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  value: { fontSize: fontSize.xl, fontWeight: 'bold', minWidth: 56, textAlign: 'center', color: colors.text },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2, // 円にする
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  dimmed: { opacity: 0.4 },
});
