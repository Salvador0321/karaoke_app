import { Tabs } from 'expo-router';

import { Icon, type IconName } from '@/components/Icon';
import { colors } from '@/theme';

// 選んでいるタブだけ色を変える。文字の色は screenOptions の tabBarActiveTintColor などで決める
const tabIcon = (name: IconName) =>
  function TabIcon({ focused, size }: { focused: boolean; size: number }) {
    return <Icon name={name} size={size} color={focused ? colors.primary : colors.textMuted} />;
  };

/** 下部タブ。title はヘッダーの文字、tabBarLabel はタブの文字 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
      }}
    >
      <Tabs.Screen name="index" options={{ title: '今日のおすすめ', tabBarLabel: 'おすすめ', tabBarIcon: tabIcon('recommend') }} />
      <Tabs.Screen name="group" options={{ title: 'グループ', tabBarLabel: 'グループ', tabBarIcon: tabIcon('group') }} />
      <Tabs.Screen name="repertoire" options={{ title: '十八番リスト', tabBarLabel: '十八番', tabBarIcon: tabIcon('repertoire') }} />
      <Tabs.Screen name="settings" options={{ title: '設定', tabBarLabel: '設定', tabBarIcon: tabIcon('settings') }} />
    </Tabs>
  );
}
