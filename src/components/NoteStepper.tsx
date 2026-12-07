import { Pressable, StyleSheet, Text, View } from 'react-native';

import { midiToNoteName } from '@/vocal/notes';

type Props = {
  label: string;
  value: number; // MIDI ノート番号
  min: number;
  max: number;
  onChange: (value: number) => void;
  format?: (value: number) => string; // 表示の書式。省略すると音名（A4 など）
};

/** 値を半音ずつ上げ下げする入力欄。読み上げ機能では「調整可能」として上下にスワイプで操作できる */
export function NoteStepper({ label, value, min, max, onChange, format = midiToNoteName }: Props) {
  const name = format(value);
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: name }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment' && value < max) onChange(value + 1);
        if (e.nativeEvent.actionName === 'decrement' && value > min) onChange(value - 1);
      }}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.controls}>
        <StepButton text="−" disabled={value <= min} onPress={() => onChange(value - 1)} />
        <Text style={styles.value}>{name}</Text>
        <StepButton text="＋" disabled={value >= max} onPress={() => onChange(value + 1)} />
      </View>
    </View>
  );
}

function StepButton({ text, disabled, onPress }: { text: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      importantForAccessibility="no" // 読み上げでは親の adjustable で操作するので、ボタン単体は読ませない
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
