import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react-native';
import type { NotificationDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { qk, useNotifications } from '@/api/queries';
import { Button, EmptyState, ErrorState, LoadingState, Text, useToast } from '@/components';
import { relativeTime } from '@/lib/format';
import { colors, screenPadding, space } from '@/theme';

export default function Notifications() {
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useNotifications();
  const markRead = useMutation({
    mutationFn: (ids?: string[]) => api.post('/v1/notifications/read', ids ? { ids } : {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.notifications }),
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const open = (n: NotificationDTO) => {
    if (!n.readAt) markRead.mutate([n.id]);
    if (n.dealId) router.push(`/deal/${n.dealId}`);
  };
  const unread = q.data?.unreadCount ?? 0;
  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <Stack.Screen
        options={{
          title: 'Notifications',
          headerRight: unread
            ? () => <Button label="Mark all read" variant="ghost" size="sm" onPress={() => markRead.mutate(undefined)} loading={markRead.isPending} />
            : undefined,
        }}
      />
      {q.isLoading ? (
        <View style={{ padding: screenPadding }}>
          <LoadingState rows={4} />
        </View>
      ) : q.isError ? (
        <View style={{ padding: screenPadding }}>
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </View>
      ) : (
        <FlatList
          data={q.data?.items ?? []}
          keyExtractor={(n) => n.id}
          onRefresh={() => q.refetch()}
          refreshing={q.isRefetching}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.readAt ? '' : 'Unread. '}${item.title}. ${item.body}`}
              onPress={() => open(item)}
              style={({ pressed }) => [styles.row, !item.readAt && { backgroundColor: colors.navy50 }, pressed && { opacity: 0.7 }]}
            >
              <View style={[styles.dot, { backgroundColor: item.readAt ? 'transparent' : colors.coral500 }]} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{item.title}</Text>
                <Text variant="small" muted>
                  {item.body}
                </Text>
                <Text variant="caption" muted>
                  {relativeTime(item.createdAt)}
                </Text>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={{ padding: screenPadding }}>
              <EmptyState icon={Bell} title="You're all caught up" body="Updates about offers, payments and content will show here." />
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, paddingHorizontal: screenPadding, paddingVertical: space.md, backgroundColor: colors.surface, minHeight: 64 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
});
