import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Send } from 'lucide-react-native';
import type { MessageDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { qk, useMessages } from '@/api/queries';
import { EmptyState, ErrorState, LoadingState, Text, useToast } from '@/components';
import { formatDateTime } from '@/lib/format';
import { colors, radius, screenPadding, space, type } from '@/theme';

function Bubble({ m, onOffer }: { m: MessageDTO; onOffer?: () => void }) {
  if (m.kind === 'system') {
    return (
      <View style={styles.system} accessible accessibilityLabel={`Update: ${m.body}`}>
        <Text variant="caption" muted align="center">
          {m.body}
        </Text>
      </View>
    );
  }
  const mine = m.isMine;
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 2 }}>
      <View
        style={[styles.bubble, mine ? styles.mine : styles.theirs, m.kind === 'offer' && styles.offer]}
        accessible
        accessibilityLabel={`${mine ? 'You' : m.senderName ?? 'They'}: ${m.body}`}
      >
        {m.kind === 'offer' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <FileText size={14} color={mine ? colors.textInverse : colors.navy800} />
            <Text variant="caption" color={mine ? colors.textInverse : colors.navy800}>
              Offer update
            </Text>
          </View>
        ) : null}
        <Text color={mine ? colors.textInverse : colors.textPrimary}>{m.body}</Text>
        {m.attachments.map((a) => (
          <Text key={a.id} variant="caption" color={mine ? colors.textInverse : colors.textSecondary}>
            Attachment: {a.fileName}
          </Text>
        ))}
        {m.kind === 'offer' && onOffer ? (
          <Text variant="smallStrong" color={mine ? colors.textInverse : colors.navy800} onPress={onOffer} accessibilityRole="link" style={{ marginTop: 4 }}>
            View deal
          </Text>
        ) : null}
      </View>
      <Text variant="caption" muted>
        {formatDateTime(m.createdAt)}
      </Text>
    </View>
  );
}

export default function Thread() {
  const { id, title, dealId } = useLocalSearchParams<{ id: string; title?: string; dealId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useMessages(id);
  const [text, setText] = useState('');
  const listRef = useRef<FlatList<MessageDTO>>(null);

  useEffect(() => {
    if (!id) return;
    api
      .post(`/v1/conversations/${id}/read`)
      .then(() => qc.invalidateQueries({ queryKey: qk.conversations }))
      .catch(() => undefined);
  }, [id, qc, q.data?.items.length]);

  const send = useMutation({
    mutationFn: (body: string) => api.post(`/v1/conversations/${id}/messages`, { body, attachmentUploadIds: [] }),
    onSuccess: () => {
      setText('');
      void qc.invalidateQueries({ queryKey: qk.messages(id) });
      void qc.invalidateQueries({ queryKey: qk.conversations });
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  // API returns newest first or oldest first; normalise to oldest first and render inverted.
  const items = (q.data?.items ?? []).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const counterpart = title ?? items.find((m) => !m.isMine && m.senderName)?.senderName ?? 'Conversation';

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.cream50 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen options={{ title: counterpart }} />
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
          ref={listRef}
          inverted={items.length > 0}
          data={items}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: screenPadding, gap: space.md, flexGrow: 1 }}
          renderItem={({ item }) => <Bubble m={item} onOffer={dealId ? () => router.push(`/deal/${dealId}`) : undefined} />}
          ListEmptyComponent={<EmptyState title="No messages yet" body="Keep discussion about the deal here so it stays on record." />}
        />
      )}
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, space.sm) }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Write a message"
          placeholderTextColor={colors.textSecondary}
          multiline
          maxLength={4000}
          accessibilityLabel="Message"
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: !text.trim() || send.isPending }}
          disabled={!text.trim() || send.isPending}
          onPress={() => send.mutate(text.trim())}
          style={[styles.send, (!text.trim() || send.isPending) && { opacity: 0.4 }]}
        >
          {send.isPending ? <ActivityIndicator color={colors.textInverse} /> : <Send size={20} color={colors.textInverse} />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '82%', paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.lg },
  mine: { backgroundColor: colors.navy900, borderBottomEndRadius: 4 },
  theirs: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderBottomStartRadius: 4 },
  offer: { borderWidth: 1, borderColor: colors.coral500 },
  system: { alignSelf: 'center', backgroundColor: colors.surfaceMuted, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6, maxWidth: '90%' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: screenPadding, paddingTop: space.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.navy900, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10, color: colors.textPrimary, ...type.body },
});
