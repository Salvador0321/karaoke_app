import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { colors, fontSize, spacing, touchTarget } from '@/theme';

const ICON_SIZE = 22;
const TAB_HEIGHT = touchTarget + spacing.md; // アイコンと文字を縦に並べても窮屈にならない高さ
const STITCH_INSET = 3; // ピルの縁から縫い目までの距離
const SPRING = { duration: 350, dampingRatio: 0.8 }; // 少しだけ行き過ぎて戻る
// ホーム画面に追加した Web アプリでは、iPhone の下の横棒のぶんの余白（insets.bottom）が 0 で届くことがあるので、Web では最低これだけ空ける
const WEB_MIN_BOTTOM = 24;

/** 下部タブバー。選んでいるタブの後ろを、縫い目の付いたフェルト風のピルがすべって移動する */
export function PillTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const [rowWidth, setRowWidth] = useState(0);
  const tabWidth = rowWidth / state.routes.length;
  // 位置は px ではなく「何番目か」で持つ。画面の回転で幅が変わっても、ピルがずれたり動いたりしない
  const position = useSharedValue(state.index);

  // タップ以外（戻る操作や URL）で切り替わったときも動くよう、押したときではなく state を見て動かす。
  // 端末の「視差効果を減らす」がオンなら、Reanimated が動きを省いてすぐ移動させる
  useEffect(() => {
    position.set(withSpring(state.index, SPRING));
  }, [position, state.index]);

  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: position.get() * tabWidth }] }));

  return (
    <View
      style={[
        styles.bar,
        {
          paddingBottom: (Platform.OS === 'web' ? Math.max(insets.bottom, WEB_MIN_BOTTOM) : insets.bottom) + spacing.xs,
          paddingLeft: insets.left + spacing.sm,
          paddingRight: insets.right + spacing.sm,
        },
      ]}
    >
      <View style={styles.row} accessibilityRole="tablist" onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
        {/* 幅が分かるまでは出さない（左端に一瞬出るのを防ぐ） */}
        {rowWidth > 0 && (
          <Animated.View style={[styles.pillSlot, { width: tabWidth }, pillStyle]} aria-hidden>
            <View style={styles.pill}>
              <View style={styles.stitch} />
            </View>
          </Animated.View>
        )}
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = index === state.index;
          const color = focused ? colors.primary : colors.textMuted;
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : (options.title ?? route.name);

          const onPress = () => {
            // 標準のタブバーと同じく tabPress を知らせ、画面側で止められなければ移動する
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }} // iOS / Android
              aria-selected={focused} // Web（react-native-web は accessibilityState を見ない）
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              testID={options.tabBarButtonTestID}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            >
              {options.tabBarIcon?.({ focused, color, size: ICON_SIZE })}
              <Text style={[styles.label, { color }, focused && styles.focusedLabel]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row' },
  pillSlot: { position: 'absolute', top: 0, bottom: 0, left: 0, paddingHorizontal: spacing.xs, pointerEvents: 'none' },
  pill: { flex: 1, padding: STITCH_INSET, borderRadius: TAB_HEIGHT / 2, backgroundColor: colors.primarySoft },
  // 破線は、4辺の太さと色がそろっていないと角丸と一緒に描けない
  stitch: {
    flex: 1,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    borderRadius: TAB_HEIGHT / 2 - STITCH_INSET,
  },
  tab: {
    flex: 1, // 4等分した幅いっぱいを押せるようにする
    minHeight: TAB_HEIGHT, // 文字を大きくする設定では、これより高くなる
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs / 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  pressed: { opacity: 0.6 },
  label: { fontSize: fontSize.xs },
  focusedLabel: { fontWeight: 'bold' },
});
