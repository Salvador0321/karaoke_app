import { useEffect } from 'react';
import { AccessibilityInfo, Platform, type StyleProp, Text, type TextStyle } from 'react-native';

/**
 * 「保存しました」などの知らせ。画面読み上げ（VoiceOver など）でも、出たときに読み上げる。
 * Android は accessibilityLiveRegion、Web は role="status"、iOS は announceForAccessibility で伝える
 */
export function StatusText({ text, style }: { text: string | null; style?: StyleProp<TextStyle> }) {
  useEffect(() => {
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  if (!text) return null;
  return (
    <Text style={style} accessibilityLiveRegion="polite" role="status">
      {text}
    </Text>
  );
}
