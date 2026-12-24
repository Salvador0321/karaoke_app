import { Pressable, StyleSheet } from 'react-native';

import { colors, fontSize, touchTarget } from '@/theme';

import { Icon } from './Icon';

type Props = {
  title: string; // 読み上げ用の曲名
  bookmarked: boolean;
  onToggle: () => void;
  size?: number;
};

/** 歌いたい曲のブックマークを付け外しするアイコンのボタン（おすすめのカード・履歴・十八番タブで共通） */
export function BookmarkButton({ title, bookmarked, onToggle, size = fontSize.xl }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={bookmarked ? `${title}を歌いたい曲から外す` : `${title}を歌いたい曲に保存`}
      accessibilityState={{ selected: bookmarked }}
      hitSlop={8}
      onPress={onToggle}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Icon name={bookmarked ? 'bookmarked' : 'bookmark'} size={size} color={bookmarked ? colors.primary : colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minWidth: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.5 },
});
