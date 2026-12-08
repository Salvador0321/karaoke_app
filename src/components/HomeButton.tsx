import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

/** ヘッダー右上の「ホーム」。Web で Spotify のログインから戻ると画面の履歴が消えて「戻る」が効かないので、どの画面からでも帰れるようにする */
export function HomeButton() {
  const router = useRouter();
  const goHome = () => {
    if (router.canDismiss()) router.dismissAll(); // 積み重なった画面を閉じてから
    router.replace('/');
  };
  return (
    <Pressable onPress={goHome} accessibilityRole="button" hitSlop={8} style={styles.button}>
      <Text style={styles.label}>ホーム</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { paddingHorizontal: 8, paddingVertical: 4 },
  label: { fontSize: 16, color: '#3D3AD8' },
});
