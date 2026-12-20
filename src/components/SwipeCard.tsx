import { type ReactNode, type Ref, useImperativeHandle, useRef } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { colors, fontSize, radius, spacing } from '@/theme';

export type SwipeDirection = 'left' | 'right';
export type SwipeCardHandle = { swipe: (direction: SwipeDirection) => void };

const THRESHOLD = 0.25; // 画面の幅のこの割合より動かして離したら、めくる
const FLICK_VELOCITY = 800; // 距離が短くても、この速さ（1秒あたり）ではじいたらめくる
const MAX_ROTATION = 10; // 度
const LEAVE_DURATION = 220; // ミリ秒

type Props = {
  onSwiped: (direction: SwipeDirection) => void; // 画面の外へ出たあとに1回だけ呼ぶ
  leftLabel: string; // 左へ動かしている間に出す文字
  rightLabel: string;
  children: ReactNode;
  ref?: Ref<SwipeCardHandle>; // ボタンから同じ動きでめくるため
};

/** 左右にスワイプできる1枚。次の1枚を出すときは key を変えて作り直す（位置も最初に戻る） */
export function SwipeCard({ onSwiped, leftLabel, rightLabel, children, ref }: Props) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0); // 横にどれだけ動いたか
  const leaving = useSharedValue(false); // 画面の外へ出ている途中か（UI スレッドから見る用）
  const hasLeft = useRef(false); // 同じく JS から見る用。ボタンの連打で2回めくらないため

  function leave(direction: SwipeDirection) {
    if (hasLeft.current) return;
    hasLeft.current = true;
    leaving.set(true);
    x.set(
      withTiming((direction === 'right' ? 1 : -1) * width * 1.3, { duration: LEAVE_DURATION }, (finished) => {
        'worklet';
        if (finished) scheduleOnRN(onSwiped, direction);
      }),
    );
  }

  useImperativeHandle(ref, () => ({ swipe: leave }));

  const pan = usePanGesture({
    // 横に動いたときだけ反応し、縦の動きは画面のスクロールに任せる
    activeOffsetX: [-15, 15],
    failOffsetY: [-12, 12],
    onUpdate: (e) => {
      'worklet';
      if (!leaving.get()) x.set(e.translationX);
    },
    onDeactivate: (e) => {
      'worklet';
      if (leaving.get()) return;
      const far = Math.abs(e.translationX) > width * THRESHOLD;
      const flicked = Math.abs(e.velocityX) > FLICK_VELOCITY;
      const sameWay = e.velocityX * e.translationX > 0; // 最後に逆向きへはじいたら「やめる」とみなす
      if (!e.canceled && (flicked ? sameWay : far)) {
        leaving.set(true);
        scheduleOnRN(leave, e.translationX > 0 ? 'right' : 'left');
      } else {
        x.set(withSpring(0));
      }
    },
  });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { rotate: `${interpolate(x.get(), [-width, width], [-MAX_ROTATION, MAX_ROTATION], Extrapolation.CLAMP)}deg` },
    ],
  }));
  const leftStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.get(), [-width * THRESHOLD, 0], [1, 0], Extrapolation.CLAMP),
  }));
  const rightStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.get(), [0, width * THRESHOLD], [0, 1], Extrapolation.CLAMP),
  }));

  // entering（出てくるときの動き）と transform がぶつからないよう、View を分ける
  return (
    <Animated.View entering={FadeIn}>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={cardStyle}>
          {children}
          {/* 飾り。同じ意味のボタンがあるので読み上げない。動かす向きと反対側の角に出す（先に画面の外へ隠れないように） */}
          <Animated.View style={[styles.stamp, styles.atRight, leftStyle]} aria-hidden>
            <Text style={styles.stampText}>{leftLabel}</Text>
          </Animated.View>
          <Animated.View style={[styles.stamp, styles.atLeft, rightStyle]} aria-hidden>
            <Text style={[styles.stampText, styles.rightText]}>{rightLabel}</Text>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stamp: { position: 'absolute', top: spacing.lg, pointerEvents: 'none' },
  atLeft: { left: spacing.lg },
  atRight: { right: spacing.lg },
  stampText: {
    overflow: 'hidden', // iOS で角丸を効かせる
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    fontSize: fontSize.lg,
    fontWeight: 'bold',
    color: colors.surface,
    backgroundColor: colors.textMuted,
  },
  rightText: { color: colors.onPrimary, backgroundColor: colors.primary },
});
