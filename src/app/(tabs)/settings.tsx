import { useRouter } from 'expo-router';

import { Card } from '@/components/Card';
import { ListRow } from '@/components/ListRow';
import { Screen } from '@/components/Screen';

/** 設定。データの取り込みや保存など、ときどき使う画面への入り口 */
export default function SettingsScreen() {
  const router = useRouter();
  return (
    <Screen>
      <Card>
        <ListRow title="聴いている曲" subtitle="Spotify などの再生履歴" divider onPress={() => router.push('/history')} />
        <ListRow title="データの保存と復元" divider onPress={() => router.push('/backup')} />
        <ListRow title="最初の設定をやり直す" subtitle="ジャンル・アーティスト・曲カード" onPress={() => router.push('/onboarding/genres')} />
      </Card>
    </Screen>
  );
}
