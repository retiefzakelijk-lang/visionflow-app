import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/api';
import { qk, useTicket } from '@/api/queries';
import { Button, Card, ErrorState, Field, ListRow, LoadingState, Row, Screen, StatusChip, Text, useToast } from '@/components';
import { TICKET_STATUS, categoryLabel } from '@/lib/help';
import { formatDateTime, humanize } from '@/lib/format';
import { colors, space } from '@/theme';

export default function Ticket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useTicket(id);
  const [reply, setReply] = useState('');
  const send = useMutation({
    mutationFn: () => api.post(`/v1/support/tickets/${id}/messages`, { body: reply.trim() }),
    onSuccess: () => {
      setReply('');
      void qc.invalidateQueries({ queryKey: qk.ticket(id) });
      void qc.invalidateQueries({ queryKey: qk.tickets });
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const t = q.data;
  const st = t ? TICKET_STATUS[t.status] ?? { label: t.status, tone: 'neutral' as const } : null;
  return (
    <Screen
      refreshing={q.isRefetching}
      onRefresh={() => q.refetch()}
      footer={
        t && t.status !== 'closed' ? (
          <View style={{ gap: space.sm }}>
            <Field label="Reply" multiline value={reply} onChangeText={setReply} maxLength={4000} />
            <Button label="Send reply" onPress={() => send.mutate()} loading={send.isPending} disabled={!reply.trim()} />
          </View>
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: t?.reference ?? 'Ticket' }} />
      {q.isLoading ? (
        <LoadingState variant="detail" />
      ) : q.isError || !t || !st ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <View style={{ gap: space.lg }}>
          <View style={{ gap: space.xs }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="caption" muted>
                {t.reference} · {categoryLabel(t.category)}
              </Text>
              <StatusChip label={st.label} tone={st.tone} />
            </Row>
            <Text variant="title">{t.subject}</Text>
          </View>
          {t.dealId ? (
            <Card padded={false}>
              <ListRow label="Linked deal" detail="Open deal" onPress={() => router.push(`/deal/${t.dealId}`)} />
            </Card>
          ) : null}
          {(t.messages ?? []).map((m) => {
            const fromUser = m.authorRole === 'business' || m.authorRole === 'creator';
            return (
              <Card key={m.id} tone={fromUser ? 'default' : 'muted'}>
                <View style={{ gap: space.xs }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text variant="smallStrong">{fromUser ? 'You' : `${m.authorName} · ${humanize(m.authorRole)}`}</Text>
                    <Text variant="caption" muted>
                      {formatDateTime(m.createdAt)}
                    </Text>
                  </Row>
                  <Text>{m.body}</Text>
                </View>
              </Card>
            );
          })}
          {t.status === 'closed' ? (
            <Text variant="small" style={{ color: colors.textSecondary }}>
              This ticket is closed. Open a new one if you still need help.
            </Text>
          ) : null}
        </View>
      )}
    </Screen>
  );
}
