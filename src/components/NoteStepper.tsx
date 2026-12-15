import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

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
        <StepButton text="−" a11yLabel={`${label}を下げる`} disabled={value <= min} onPress={() => onChange(value - 1)} />
        <Text style={styles.value} accessibilityLiveRegion="polite">
          {name}
        </Text>
        <StepButton text="＋" a11yLabel={`${label}を上げる`} disabled={value >= max} onPress={() => onChange(value + 1)} />
      </View>
    </View>
  );
}

function StepButton({ text, a11yLabel, disabled, onPress }: { text: string; a11yLabel: string; disabled: boolean; onPress: () => void }) {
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
      <Text style={styles.buttonText}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  label: { fontSize: 16, color: '#222222' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  value: { fontSize: 22, fontWeight: 'bold', minWidth: 56, textAlign: 'center', color: '#222222' },
  button: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ECECFC',
  },
  buttonText: { fontSize: 22, color: '#3D3AD8', fontWeight: 'bold' },
  dimmed: { opacity: 0.4 },
});
