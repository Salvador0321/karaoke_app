import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { colors } from '@/theme';

// 選んでいるタブだけ色を変える。文字の色は screenOptions の tabBarActiveTintColor などで決める
const tabIcon = (name: IconName) =>
  function TabIcon({ focused, size }: { focused: boolean; size: number }) {
    return <Icon name={name} size={size} color={focused ? colors.primary : colors.textMuted} />;
  };

const TAB_BAR_HEIGHT = 56; // 標準の 49 だと、日本語の文字の下が切れる

/** 下部タブ。title はヘッダーの文字、tabBarLabel はタブの文字 */
export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets(); // iPhone の下の横棒のぶん。高さを指定すると自動では足されない
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { height: TAB_BAR_HEIGHT + bottom, backgroundColor: colors.surface, borderTopColor: colors.border },
      }}
    >
      <Tabs.Screen name="index" options={{ title: '今日のおすすめ', tabBarLabel: 'おすすめ', tabBarIcon: tabIcon('recommend') }} />
      <Tabs.Screen name="group" options={{ title: 'グループ', tabBarLabel: 'グループ', tabBarIcon: tabIcon('group') }} />
      <Tabs.Screen name="repertoire" options={{ title: '十八番リスト', tabBarLabel: '十八番', tabBarIcon: tabIcon('repertoire') }} />
      <Tabs.Screen name="settings" options={{ title: '設定', tabBarLabel: '設定', tabBarIcon: tabIcon('settings') }} />
    </Tabs>
  );
}
