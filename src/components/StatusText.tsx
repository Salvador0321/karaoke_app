import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, type StyleProp, Text, type TextStyle } from 'react-native';

import { colors } from '@/theme';

export type StatusKind = 'success' | 'error' | 'warning' | 'info';

const KIND_COLOR: Record<StatusKind, string> = {
  success: colors.success,
  error: colors.error,
  warning: colors.warning,
  info: colors.text,
};

/**
 * 「保存しました」などの知らせ。画面読み上げ（VoiceOver など）でも、出たときに読み上げる。
 * Web は role="status" の箱を最初から置いて中身だけ変える（箱ごと後から足すと Safari が読まないことがある）。
 * Android は accessibilityLiveRegion、iOS は announceForAccessibility で伝える。
 * 文字の色は kind で決まる（style はサイズなどの上書き用）。
 * 同じ文をもう一度出したときも読ませたいなら、呼ぶ側で count（何回目か）を変える
 */
export function StatusText({
  text,
  kind = 'info',
  style,
  count,
}: {
  text: string | null;
  kind?: StatusKind;
  style?: StyleProp<TextStyle>;
  count?: number;
}) {
  useEffect(() => {
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [text, count]);
  return (
    <Text style={text ? [style, { color: KIND_COLOR[kind] }] : HIDDEN} accessibilityLiveRegion="polite" role="status">
      {text ?? ''}
    </Text>
  );
}

// 空のときは場所を取らない（display: none にすると Web の読み上げの箱としても消えるので、見えない大きさで重ねて置く。gap の間隔にも入らない）
const HIDDEN = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 } as const;

/**
 * 知らせの文・種類と「何回目か」を持つ。同じ文を続けて出しても読み上げられるように、出すたびに count を増やす。
 * 使い方：const [status, setMessage] = useStatus(); … <StatusText {...status} />
 */
export function useStatus() {
  const [status, setStatus] = useState<{ text: string | null; kind: StatusKind; count: number }>({ text: null, kind: 'info', count: 0 });
  const setMessage = useCallback(
    (text: string | null, kind: StatusKind = 'info') => setStatus((s) => ({ text, kind, count: s.count + 1 })),
    [],
  );
  return [status, setMessage] as const; // as const で「2つ組」の型にする
}
