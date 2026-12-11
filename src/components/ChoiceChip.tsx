import { Pressable, StyleSheet, Text } from 'react-native';

// Props の型。コンポーネントが受け取る値を宣言する
type Props = {
  label: string;
  selected: boolean;
  onPress: () => void; // 引数なし・戻り値なしの関数
  single?: boolean; // 1つだけ選ぶ（読み上げではラジオボタン）
};

/** 選択用のチップ。読み上げ機能ではチェックボックス（single ならラジオボタン）として扱われる */
export function ChoiceChip({ label, selected, onPress, single = false }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={single ? 'radio' : 'checkbox'}
      accessibilityState={{ checked: selected }}
      style={[styles.chip, selected && styles.selected]}
    >
      <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 44, // タップしやすい最小サイズ
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#B0B0B8',
    backgroundColor: '#FFFFFF',
  },
  selected: { backgroundColor: '#3D3AD8', borderColor: '#3D3AD8' },
  label: { fontSize: 16, color: '#222222' },
  selectedLabel: { color: '#FFFFFF', fontWeight: 'bold' },
});
