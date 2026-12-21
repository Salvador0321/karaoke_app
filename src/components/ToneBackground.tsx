import { LinearGradient } from 'expo-linear-gradient';
import { type ReactNode, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { colors } from '@/theme';

const DURATION = 450; // 色が変わるのにかける時間（ミリ秒）

// ステージの照明のような、ぼけた光の玉。位置は画面に対する割合、drift はゆっくり漂う幅（px）と1往復の半分の時間
const LIGHTS = [
  { size: 260, top: '-8%', left: '-20%', drift: 24, ms: 9000, opacity: 0.45 },
  { size: 180, top: '18%', left: '62%', drift: 18, ms: 11000, opacity: 0.35 },
  { size: 120, top: '48%', left: '-6%', drift: 14, ms: 8000, opacity: 0.3 },
  { size: 220, top: '66%', left: '58%', drift: 22, ms: 12000, opacity: 0.4 },
  { size: 70, top: '8%', left: '40%', drift: 10, ms: 7000, opacity: 0.5 },
] as const;

// 光に混ぜて漂わせる音符（size は文字の大きさ）
const NOTES = [
  { glyph: '♪', size: 34, top: '12%', left: '76%', drift: 12, ms: 10000, opacity: 0.7 },
  { glyph: '♫', size: 26, top: '78%', left: '8%', drift: 10, ms: 9000, opacity: 0.6 },
  { glyph: '♪', size: 20, top: '40%', left: '88%', drift: 8, ms: 7500, opacity: 0.5 },
] as const;

/**
 * 画面いっぱいの背景。color が変わると前の色からなめらかに変わる。
 * 上は曲の色、下に行くほど白っぽくなるグラデーションを重ね、白い光の玉をゆっくり漂わせる
 */
export function ToneBackground({ color, children }: { color: string; children: ReactNode }) {
  const animated = useAnimatedStyle(() => ({ backgroundColor: withTiming(color, { duration: DURATION }) }), [color]);
  return (
    <Animated.View style={[styles.fill, animated]}>
      {/* 飾りなので、押せない・読み上げない */}
      <View style={styles.decor} aria-hidden>
        <LinearGradient colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.75)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} />
        {LIGHTS.map((light, i) => (
          <Light key={i} {...light} />
        ))}
        {NOTES.map((note, i) => (
          <Light key={`note${i}`} {...note} />
        ))}
      </View>
      {children}
    </Animated.View>
  );
}

// glyph があれば丸の代わりに音符。`${number}%` は「数字のあとに % が付いた文字列」という型
type LightProps = { size: number; top: `${number}%`; left: `${number}%`; drift: number; ms: number; opacity: number; glyph?: string };

function Light({ size, top, left, drift, ms, opacity, glyph }: LightProps) {
  const reduceMotion = useReducedMotion(); // 端末の「視差効果を減らす」がオンなら動かさない
  const t = useSharedValue(0);
  useEffect(() => {
    // withRepeat(…, -1, true) は「ずっと、行って戻ってを繰り返す」
    if (!reduceMotion) t.set(withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [ms, reduceMotion, t]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: (t.get() - 0.5) * drift * 2 }, { translateY: (0.5 - t.get()) * drift }],
  }));
  if (glyph) {
    return (
      <Animated.View style={[styles.note, { top, left, opacity }, style]}>
        <Text style={[styles.noteText, { fontSize: size, lineHeight: size * 1.2 }]}>{glyph}</Text>
      </Animated.View>
    );
  }
  return (
    <Animated.View
      style={[styles.light, { width: size, height: size, borderRadius: size / 2, top, left, opacity }, style]}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  decor: { ...StyleSheet.absoluteFill, overflow: 'hidden', pointerEvents: 'none' },
  // ぼかしは端末によって重いので使わず、薄い白の丸を重ねて照明のボケに見せる
  light: { position: 'absolute', backgroundColor: colors.surface },
  note: { position: 'absolute' },
  noteText: { color: colors.surface },
});
