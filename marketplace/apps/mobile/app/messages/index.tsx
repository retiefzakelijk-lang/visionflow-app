import { initialsOf } from '@/features/TabHeader';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { MessageSquare } from 'lucide-react-native';
import { useConversations } from '@/api/queries';
import { Avatar, EmptyState, ErrorState, LoadingState, Text } from '@/components';
import { relativeTime } from '@/lib/format';
import { colors, screenPadding, space } from '@/theme';

export default function Messages() {
  const router = useRouter();
  const q = useConversations();
  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <Stack.Screen options={{ title: 'Messages' }} />
      {q.isLoading ? (
        <View style={{ padding: screenPadding }}>
          <LoadingState rows={4} />
        </View>
      ) : q.isError ? (
        <View style={{ padding: screenPadding }}>
          <ErrorState
            error={q.error}
            title="Messages couldn't load"
            onRetry={() => q.refetch()}
          />
          <Text variant="small" muted align="center" style={{ marginTop: space.md }}>
            You can still message from any deal: open the deal and tap Message.
          </Text>
        </View>
      ) : (
        <FlatList
          data={q.data?.items ?? []}
          keyExtractor={(c) => c.id}
          onRefresh={() => q.refetch()}
          refreshing={q.isRefetching}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.counterpart.name}${item.unreadCount ? `, ${item.unreadCount} unread` : ''}`}
              onPress={() => router.push(`/messages/${item.id}`)}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.navy50 }]}
            >
              <Avatar uri={item.counterpart.avatarUrl} initials={initialsOf(item.counterpart.name)} size={48} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                  <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                    {item.counterpart.name}
                  </Text>
                  {item.lastMessage ? (
                    <Text variant="caption" muted>
                      {relativeTime(item.lastMessage.createdAt)}
                    </Text>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Text variant="small" muted={!item.unreadCount} numberOfLines={1} style={{ flex: 1 }}>
                    {item.lastMessage?.body ?? 'No messages yet'}
                  </Text>
                  {item.unreadCount ? (
                    <View style={styles.badge}>
                      <Text variant="caption" color={colors.textInverse}>
                        {item.unreadCount}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={{ padding: screenPadding }}>
              <EmptyState icon={MessageSquare} title="No conversations yet" body="A conversation starts when an offer is sent." />
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: screenPadding, paddingVertical: space.md, minHeight: 72, backgroundColor: colors.surface },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginStart: screenPadding + 48 + space.md },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.coral500, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
