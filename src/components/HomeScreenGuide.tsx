import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/Card';
import { PrimaryButton } from '@/components/PrimaryButton';
import { colors, spacing, textStyles, touchTarget } from '@/theme';

/** 案内の出し分け。line は LINE の中のブラウザ（そこではホーム画面に追加できない） */
export type GuidePlatform = 'ios' | 'android' | 'line';

/**
 * 「ホーム画面に追加」の案内を出す端末か。出さないなら null（PC・すでにホーム画面から開いている）。
 * iPadOS の Safari は Mac のふりをするので、タッチできる Mac は iPad とみなす
 */
export function homeScreenGuidePlatform(userAgent: string, maxTouchPoints: number, standalone: boolean): GuidePlatform | null {
  if (standalone) return null;
  if (/ Line\//i.test(userAgent)) return 'line';
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  return null;
}

/** 今開いているブラウザについて判定する（Web 以外は null） */
export function currentGuidePlatform(): GuidePlatform | null {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return null;
  // navigator.standalone は iPhone の Safari だけにある（型にないので、ある形として読む）
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return homeScreenGuidePlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0, standalone);
}

const HOW_TO: Record<GuidePlatform, string> = {
  ios: 'Safari の共有ボタン（□に↑。見当たらなければ「…」の中）→「ホーム画面に追加」',
  android: 'Chrome の右上のメニュー（⋮）→「ホーム画面に追加」',
  line: 'LINE の中では追加できません。下のボタンでブラウザ（Safari など）で開き直してから追加してください',
};

/** LINE の中のブラウザから、いつものブラウザで同じページを開く（LINE が用意している openExternalBrowser=1 を付ける） */
function openInBrowser() {
  const url = new URL(window.location.href);
  url.searchParams.set('openExternalBrowser', '1');
  window.location.assign(url.toString());
}

type Props = { platform: GuidePlatform; onClose: () => void };

/** ホームの上に出す「ホーム画面に追加」の案内。閉じたらもう出さない（閉じたことは呼び出し側で保存する） */
export function HomeScreenGuide({ platform, onClose }: Props) {
  return (
    <Card style={styles.card} accessibilityRole="summary">
      <View style={styles.header}>
        <Text style={styles.title}>ホーム画面に追加しておくと安心</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="案内を閉じる" hitSlop={8} style={styles.close}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
      <Text style={styles.body}>
        アプリのように開けて、歌った記録などのデータも消えにくくなります。
        {platform !== 'android' && '（ブラウザのままだと、7日使わないと消えることがあります）'}
      </Text>
      <Text style={styles.how}>{HOW_TO[platform]}</Text>
      {platform === 'line' && <PrimaryButton label="ブラウザで開き直す" variant="outline" size="small" onPress={openInBrowser} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs, paddingVertical: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...textStyles.heading, flexShrink: 1 },
  close: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center', marginVertical: -spacing.md, marginRight: -spacing.md },
  closeText: { fontSize: 18, color: colors.textMuted },
  body: textStyles.note,
  how: { ...textStyles.note, color: colors.text, fontWeight: 'bold' },
});
