import * as Haptics from 'expo-haptics';
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { colors, fontSize, radius, spacing } from '@/theme';

export type SwipeDirection = 'left' | 'right';
export type SwipeCardHandle = { swipe: (direction: SwipeDirection) => void };

export const THRESHOLD = 0.25; // 画面の幅のこの割合より動かして離したら、めくる
const FLICK_VELOCITY = 800; // 距離が短くても、この速さ（1秒あたり）ではじいたらめくる
const MAX_ROTATION = 10; // 度
const LEAVE_DURATION = 220; // ミリ秒
export const OFFSCREEN = 1.3; // 画面の外に出たときの位置（画面の幅の何倍か）

type Props = {
  x: SharedValue<number>; // 横にどれだけ動いたか。後ろに重ねたカードも、これを見て動く
  onSwiped: (direction: SwipeDirection) => void; // 画面の外へ出たあとに1回だけ呼ぶ
  leftLabel: string; // 左へ動かしている間に出す文字
  rightLabel: string;
  enterFrom?: SwipeDirection; // 取り消しで戻ってきたカードは、出ていった側から入ってくる
  wiggle?: boolean; // 初めて開いたとき、左右に少し揺れて「動かせる」ことを見せる
  children: ReactNode;
  ref?: Ref<SwipeCardHandle>; // ボタンやキーボードから同じ動きでめくるため
};

const NATIVE = Platform.OS !== 'web'; // 振動は iPhone などだけ（Web では何もしない）
const tick = () => Haptics.selectionAsync().catch(() => {});

/** 左右にスワイプできる1枚。次の1枚を出すときは key を変えて作り直す */
export function SwipeCard({ x, onSwiped, leftLabel, rightLabel, enterFrom, wiggle, children, ref }: Props) {
  const { width } = useWindowDimensions();
  const leaving = useSharedValue(false); // 画面の外へ出ている途中か（UI スレッドから見る用）
  const hasLeft = useRef(false); // 同じく JS から見る用。連打で2回めくらないため

  // 0 → 1 で、後ろに重ねたカードの位置から手前にせり上がってくる（取り消しで戻るときは最初から 1）
  const appear = useSharedValue(enterFrom ? 1 : 0);

  // 作られたときに位置を戻す。取り消しなら画面の外から真ん中へ戻ってくる
  useEffect(() => {
    if (enterFrom) {
      x.set((enterFrom === 'right' ? 1 : -1) * width * OFFSCREEN);
      x.set(withSpring(0, { duration: 400, dampingRatio: 0.85 }));
    } else {
      x.set(0);
      appear.set(withSpring(1, { duration: 350, dampingRatio: 0.8 }));
    }
    // 作られたときの1回だけ動かす（幅が変わっても動かし直さない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // wiggle が true になったら（カードが出たあとに true になっても）、左へ・右へ少し動かして戻す。はんこも少し見える。
  // 「視差効果を減らす」がオンなら Reanimated が動きを省く
  useEffect(() => {
    if (!wiggle || hasLeft.current) return;
    const nudge = width * 0.1;
    const swing = withSequence(withTiming(-nudge, { duration: 300 }), withTiming(nudge, { duration: 450 }), withTiming(0, { duration: 300 }));
    x.set(withDelay(500, withSequence(swing, withDelay(250, swing))));
    // 揺らすのは wiggle が変わったときだけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wiggle]);

  function leave(direction: SwipeDirection) {
    if (hasLeft.current) return;
    hasLeft.current = true;
    leaving.set(true);
    if (NATIVE) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); // 振動しなくてもめくる
    x.set(
      withTiming((direction === 'right' ? 1 : -1) * width * OFFSCREEN, { duration: LEAVE_DURATION }, (finished) => {
        'worklet';
        if (finished) scheduleOnRN(onSwiped, direction);
      }),
    );
  }

  useImperativeHandle(ref, () => ({ swipe: leave }));

  // めくれる位置を越えた瞬間に、ごく軽く振動して知らせる（戻したらもう一度）
  useAnimatedReaction(
    () => Math.abs(x.get()) > width * THRESHOLD,
    (over, wasOver) => {
      if (NATIVE && over && wasOver === false && !leaving.get()) scheduleOnRN(tick);
    },
  );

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

  const appearStyle = useAnimatedStyle(() => ({
    opacity: interpolate(appear.get(), [0, 1], [0.45, 1]), // 後ろのカードと同じ薄さから始める
    transform: [{ translateY: (1 - appear.get()) * 12 }, { scale: 0.94 + appear.get() * 0.06 }],
  }));
  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { rotate: `${interpolate(x.get(), [-width, width], [-MAX_ROTATION, MAX_ROTATION], Extrapolation.CLAMP)}deg` },
    ],
  }));
  // はんこは、動かすほど濃く、少し大きい状態から押し付けるように縮む
  const leftStyle = useAnimatedStyle(() => {
    const t = interpolate(x.get(), [-width * THRESHOLD, 0], [1, 0], Extrapolation.CLAMP);
    return { opacity: t, transform: [{ rotate: '12deg' }, { scale: 1.4 - t * 0.4 }] };
  });
  const rightStyle = useAnimatedStyle(() => {
    const t = interpolate(x.get(), [0, width * THRESHOLD], [0, 1], Extrapolation.CLAMP);
    return { opacity: t, transform: [{ rotate: '-12deg' }, { scale: 1.4 - t * 0.4 }] };
  });

  // せり上がる動きと、指で動かす動きがぶつからないよう、View を分ける
  return (
    <Animated.View style={appearStyle}>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={[styles.card, cardStyle]}>
          {children}
          {/* はんこ風の飾り。同じ意味のボタンがあるので読み上げない。動かす向きと反対側の角に出す（先に画面の外へ隠れないように） */}
          <Animated.View style={[styles.stamp, styles.atRight, leftStyle]} aria-hidden>
            <Text style={[styles.stampText, styles.leftText]}>{leftLabel}</Text>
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
  // 色つきの背景から浮いて見えるよう、影を付ける
  card: {
    borderRadius: radius.lg,
    shadowColor: colors.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  stamp: { position: 'absolute', top: spacing.xl, pointerEvents: 'none' },
  atLeft: { left: spacing.lg },
  atRight: { right: spacing.lg },
  stampText: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderWidth: 3,
    borderRadius: radius.sm,
    fontSize: fontSize.xl,
    fontWeight: 'bold',
    backgroundColor: colors.surface, // 下の曲名と重なっても読めるように
  },
  leftText: { color: colors.textMuted, borderColor: colors.textMuted }, // 次へ
  // 歌った！は山吹のはんこ。山吹の上は濃い文字で読めるようにする
  rightText: { color: colors.onPositive, borderColor: colors.onPositive, backgroundColor: colors.positive },
});
