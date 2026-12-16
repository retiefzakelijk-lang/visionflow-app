import { FlatList, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { LifeBuoy } from 'lucide-react-native';
import { useTickets } from '@/api/queries';
import { Button, Card, EmptyState, ErrorState, LoadingState, Row, StatusChip, Text } from '@/components';
import { TICKET_STATUS, categoryLabel } from '@/lib/help';
import { relativeTime } from '@/lib/format';
import { colors, screenPadding, space } from '@/theme';

export default function Tickets() {
  const router = useRouter();
  const q = useTickets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <Stack.Screen options={{ title: 'Support tickets' }} />
      {q.isLoading ? (
        <View style={{ padding: screenPadding }}>
          <LoadingState />
        </View>
      ) : q.isError ? (
        <View style={{ padding: screenPadding }}>
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </View>
      ) : (
        <FlatList
          data={q.data?.items ?? []}
          keyExtractor={(t) => t.id}
          onRefresh={() => q.refetch()}
          refreshing={q.isRefetching}
          contentContainerStyle={{ padding: screenPadding, gap: space.md }}
          ListHeaderComponent={<Button label="New ticket" variant="secondary" onPress={() => router.push('/support/new')} />}
          renderItem={({ item }) => {
            const st = TICKET_STATUS[item.status] ?? { label: item.status, tone: 'neutral' as const };
            return (
              <Card onPress={() => router.push(`/support/${item.id}`)} accessibilityLabel={`${item.subject}, ${st.label}`}>
                <View style={{ gap: space.xs }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text variant="caption" muted>
                      {item.reference} · {categoryLabel(item.category)}
                    </Text>
                    <StatusChip label={st.label} tone={st.tone} />
                  </Row>
                  <Text variant="bodyStrong">{item.subject}</Text>
                  <Text variant="caption" muted>
                    Updated {relativeTime(item.updatedAt)}
                  </Text>
                </View>
              </Card>
            );
          }}
          ListEmptyComponent={<EmptyState icon={LifeBuoy} title="No tickets" body="If something goes wrong with a deal or your account, contact support here." />}
        />
      )}
    </View>
  );
}
