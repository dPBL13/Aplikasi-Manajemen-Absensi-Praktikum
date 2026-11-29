import { Tabs, router } from 'expo-router';
import { Pressable, useWindowDimensions } from 'react-native';

import { TabBarIcon } from '@/components/tab-bar-icon';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Tab modul Asisten Laboratorium / Aslab (LL-01, SRS-01).
 * - Dashboard: ringkasan keberlangsungan lab, jadwal, & riwayat keuangan denda.
 * - Lab: master lab, radius/grace period, 3 bulk insert, & transfer anggota.
 */
export default function AslabTabsLayout() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  return (
    <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: theme.background,
          borderBottomColor: theme.border,
          borderBottomWidth: 1,
        },
        headerTintColor: theme.text,
        headerTitleStyle: { fontFamily: Fonts.display, fontSize: 20 },
        tabBarActiveTintColor: theme.text,
        tabBarInactiveTintColor: theme.textSecondary,
        tabBarStyle: {
          backgroundColor: theme.backgroundSelected,
          borderTopColor: theme.highlight,
          borderRightColor: theme.highlight,
        },
        tabBarLabelStyle: { fontFamily: Fonts.bodySemiBold, fontSize: 11 },
        tabBarPosition: isWide ? 'left' : 'bottom',
        headerRight: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ganti peran"
            onPress={() => router.replace('/')}
            hitSlop={8}
            style={{
              backgroundColor: theme.highlight,
              borderColor: theme.border,
              borderWidth: 1,
              borderRadius: Radius.full,
              paddingVertical: Spacing.one,
              paddingHorizontal: Spacing.md,
              marginRight: Spacing.three,
            }}>
            <ThemedText type="labelSm" themeColor="text">
              Ganti peran
            </ThemedText>
          </Pressable>
        ),
      }}>
      <Tabs.Screen
        name="index"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name="recap" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="lab"
        options={{
          title: 'Lab',
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name="lab" color={color} focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
