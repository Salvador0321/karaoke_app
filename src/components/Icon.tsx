import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

// iOS は SF Symbols、Android と Web は Material Symbols の名前。text は、アイコンを出せない環境で代わりに出す文字
const ICONS = {
  refresh: { symbol: { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }, text: '↻' },
  external: { symbol: { ios: 'arrow.up.right', android: 'open_in_new', web: 'open_in_new' }, text: '↗' },
  minus: { symbol: { ios: 'minus', android: 'remove', web: 'remove' }, text: '−' },
  plus: { symbol: { ios: 'plus', android: 'add', web: 'add' }, text: '＋' },
  next: { symbol: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }, text: '›' },
  expand: { symbol: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }, text: '▾' },
  collapse: { symbol: { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }, text: '▴' },
  // 歌いたい曲のブックマーク（していない / している）。Material は塗りの有無が字体で変わるので、形の違うものを使う
  bookmark: { symbol: { ios: 'bookmark', android: 'bookmark_add', web: 'bookmark_add' }, text: '☐' },
  bookmarked: { symbol: { ios: 'bookmark.fill', android: 'bookmark_added', web: 'bookmark_added' }, text: '☑' },
  // 下部タブ
  recommend: { symbol: { ios: 'music.note', android: 'music_note', web: 'music_note' }, text: '♪' },
  group: { symbol: { ios: 'person.2', android: 'group', web: 'group' }, text: '人' },
  repertoire: { symbol: { ios: 'star', android: 'star', web: 'star' }, text: '★' },
  settings: { symbol: { ios: 'gearshape', android: 'settings', web: 'settings' }, text: '⚙' },
} as const satisfies Record<string, { symbol: SymbolViewProps['name']; text: string }>;

export type IconName = keyof typeof ICONS;

type Props = { name: IconName; size?: number; color?: string };

/** 飾りのアイコン。読み上げの対象から外すので、意味は隣の文字か、押せる部品の accessibilityLabel で伝える */
export function Icon({ name, size = 20, color = colors.primary }: Props) {
  const { symbol, text } = ICONS[name];
  return (
    <View
      style={[styles.box, { width: size, height: size }]} // 大きさを決めておき、読み込み中も周りがずれないようにする
      accessibilityElementsHidden // iOS
      importantForAccessibility="no-hide-descendants" // Android
      aria-hidden // Web
    >
      <SymbolView
        name={symbol}
        size={size}
        tintColor={color}
        fallback={<Text style={{ fontSize: size, lineHeight: size, color }}>{text}</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
});
