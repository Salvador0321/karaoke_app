import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

const DURATION = 450; // ミリ秒

/** 画面いっぱいの背景。color が変わると、前の色からなめらかに変わる */
export function ToneBackground({ color, children }: { color: string; children: ReactNode }) {
  const animated = useAnimatedStyle(() => ({ backgroundColor: withTiming(color, { duration: DURATION }) }), [color]);
  return <Animated.View style={[styles.fill, animated]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
