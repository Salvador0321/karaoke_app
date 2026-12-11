import { type Href, usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// メニューに出す画面。Href は Expo Router が「実在する画面のパス」だけを受け付けるようにする型
const ITEMS: { label: string; href: Href }[] = [
  { label: 'ホーム（今日のおすすめ）', href: '/' },
  { label: '聴いている曲（Spotify など）', href: '/history' },
  { label: 'グループ（友達と）', href: '/group' },
  { label: 'おすすめの履歴', href: '/recommendations' },
  { label: '十八番リスト', href: '/repertoire' },
  { label: 'データの保存と復元', href: '/backup' },
  { label: '最初の設定をやり直す', href: '/onboarding/genres' },
];

/** ヘッダー右上の「☰」。押すと画面の一覧が開き、そこから移動する */
export function HeaderMenu() {
  const router = useRouter();
  const pathname = usePathname(); // 今いる画面のパス（'/history' など）
  const insets = useSafeAreaInsets(); // ノッチなどで隠れない位置にメニューを出すため
  const [open, setOpen] = useState(false);

  const go = (href: Href) => {
    setOpen(false);
    if (href === pathname) return;
    if (href === '/') {
      if (router.canDismiss()) router.dismissAll(); // 積み重なった画面を閉じてから
      router.replace('/');
    } else {
      router.navigate(href); // すでに開いた画面なら戻り、なければ開く
    }
  };

  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="メニュー" hitSlop={8} style={styles.button}>
        <Text style={styles.icon}>☰</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        {/* 背景を押しても閉じる */}
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="メニューを閉じる">
          <View style={[styles.menu, { marginTop: insets.top + 48 }]}>
            {ITEMS.map((item) => {
              const current = item.href === pathname;
              return (
                <Pressable
                  key={String(item.href)}
                  onPress={() => go(item.href)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: current }}
                  style={({ pressed }) => [styles.item, pressed && styles.pressed]}
                >
                  <Text style={[styles.label, current && styles.current]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: { paddingHorizontal: 8, paddingVertical: 4 },
  icon: { fontSize: 24, color: '#3D3AD8' },
  backdrop: { flex: 1, alignItems: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.2)' },
  menu: { minWidth: 240, marginRight: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#FFFFFF' },
  item: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 18 },
  pressed: { backgroundColor: '#F0F0F4' },
  label: { fontSize: 16, color: '#222222' },
  current: { fontWeight: 'bold', color: '#3D3AD8' },
});
