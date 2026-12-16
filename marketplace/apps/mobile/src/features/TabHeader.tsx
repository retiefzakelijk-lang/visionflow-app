import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, MessageSquare } from 'lucide-react-native';
import { useAuth } from '@/auth/AuthProvider';
import { useConversations, useNotifications } from '@/api/queries';
import { Avatar, IconButton, Text } from '@/components';
import { colors, screenPadding, space } from '@/theme';

/** Header for top-level tabs: title, messages, notifications and the account avatar. */
export function TabHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const notifications = useNotifications();
  const conversations = useConversations();
  const name = user?.business?.name ?? user?.creator?.displayName ?? user?.fullName ?? '';
  const avatar = user?.business?.logoUrl ?? user?.creator?.avatarUrl ?? null;
  return (
    <View style={[styles.wrap, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 2 }}>
          {subtitle ? (
            <Text variant="small" muted numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
          <Text variant="display" accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
        </View>
        <IconButton icon={MessageSquare} label="Messages" badge={conversations.data?.totalUnread} onPress={() => router.push('/messages')} />
        <IconButton icon={Bell} label="Notifications" badge={notifications.data?.unreadCount} onPress={() => router.push('/notifications')} />
        {user?.role === 'business' ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Account and settings" onPress={() => router.push('/account')} hitSlop={6} style={{ marginStart: space.xs }}>
            <Avatar uri={avatar} initials={initialsOf(name)} size={36} />
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function initialsOf(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.cream50, paddingHorizontal: screenPadding, paddingBottom: space.md, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xxs },
});
