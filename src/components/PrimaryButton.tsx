import { Pressable, StyleSheet, Text } from 'react-native';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean; // ? は省略できる引数
  variant?: 'primary' | 'secondary';
  accessibilityLabel?: string; // 見た目の文字だけでは何のボタンか分からないとき（「外す」→「たろうを外す」）
};

export function PrimaryButton({ label, onPress, disabled = false, variant = 'primary', accessibilityLabel }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        variant === 'secondary' && styles.secondary,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <Text style={[styles.label, variant === 'secondary' && styles.secondaryLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingHorizontal: 20,
    backgroundColor: '#3D3AD8',
  },
  secondary: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#3D3AD8' },
  dimmed: { opacity: 0.5 },
  label: { fontSize: 17, fontWeight: 'bold', color: '#FFFFFF' },
  secondaryLabel: { color: '#3D3AD8' },
});
