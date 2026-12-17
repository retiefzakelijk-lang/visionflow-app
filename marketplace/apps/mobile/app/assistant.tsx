import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, LifeBuoy, SendHorizontal, Trash2 } from 'lucide-react-native';
import type { AssistantConversationDTO, AssistantMessageDTO } from '@cm/shared';
import { api } from '@/api';
import { Button, ErrorState, IconButton, LoadingState, Screen, Text } from '@/components';
import { colors, radius, screenPadding, space, touchTarget } from '@/theme';

const KEY = ['assistant'] as const;

function Bubble({ m, onArticle, onPerson }: { m: AssistantMessageDTO; onArticle: (slug: string) => void; onPerson: () => void }) {
  const mine = m.role === 'user';
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: space.xs }} testID={mine ? 'assistant-question' : 'assistant-reply'}>
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs]} accessible accessibilityLabel={`${mine ? 'You' : 'Assistant'}: ${m.content}`}>
        <Text color={mine ? colors.textInverse : colors.textPrimary}>{m.content}</Text>
      </View>
      {!mine && m.sources.length ? (
        <View style={{ gap: space.xs, alignSelf: 'stretch' }}>
          {m.sources.map((s) => (
            <Pressable key={s.slug} accessibilityRole="link" accessibilityLabel={`Read: ${s.title}`} onPress={() => onArticle(s.slug)} style={styles.source}>
              <BookOpen size={14} color={colors.navy800} />
              <Text variant="small" color={colors.navy800} style={{ flex: 1 }} numberOfLines={1}>
                {s.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {!mine && m.needsHuman ? <Button label="Talk to a person" icon={LifeBuoy} variant="secondary" size="sm" onPress={onPerson} testID="assistant-handover" /> : null}
    </View>
  );
}

/** Help assistant: answers questions from the help articles and the person's own account. */
export default function Assistant() {
  const router = useRouter();
  const qc = useQueryClient();
  const scroll = useRef<ScrollView>(null);
  const [text, setText] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const q = useQuery({ queryKey: KEY, queryFn: () => api.get<AssistantConversationDTO>('/v1/assistant/messages') });
  const send = useMutation({
    mutationFn: (message: string) => api.post<{ question: AssistantMessageDTO; reply: AssistantMessageDTO }>('/v1/assistant/messages', { message }),
    onSuccess: (r) => {
      qc.setQueryData<AssistantConversationDTO>(KEY, (old) => (old ? { ...old, messages: [...old.messages, r.question, r.reply] } : old));
      setPending(null);
    },
  });
  const clear = useMutation({ mutationFn: () => api.del('/v1/assistant/messages'), onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) });

  const submit = (value: string) => {
    const message = value.trim();
    if (message.length < 2 || send.isPending) return;
    setText('');
    setPending(message);
    send.mutate(message);
  };
  const messages = q.data?.messages ?? [];
  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [messages.length, pending, send.isError]);

  const composer = (
    <View style={{ gap: space.xs }}>
      <View style={styles.composer}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Ask a question"
          placeholderTextColor="#9AA3AC"
          accessibilityLabel="Ask a question"
          style={styles.input}
          maxLength={1000}
          multiline
          onSubmitEditing={() => submit(text)}
          blurOnSubmit
          returnKeyType="send"
          testID="assistant-input"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          onPress={() => submit(text)}
          disabled={text.trim().length < 2 || send.isPending}
          style={[styles.send, (text.trim().length < 2 || send.isPending) && { opacity: 0.4 }]}
          testID="assistant-send"
        >
          <SendHorizontal size={20} color={colors.textInverse} />
        </Pressable>
      </View>
      <Text variant="caption" muted>
        {q.data?.aiAnswers ? 'Answers are written by an AI model from our help articles and your account.' : 'Answers come from our help articles and your account.'} It cannot approve refunds,
        payouts or disputes; our team does that.
      </Text>
    </View>
  );

  return (
    <Screen scroll={false} padded={false} footer={composer} testID="assistant-screen">
      <Stack.Screen
        options={{
          title: 'Help assistant',
          headerRight: () => (messages.length ? <IconButton icon={Trash2} label="Clear this conversation" onPress={() => clear.mutate()} /> : null),
        }}
      />
      {q.isLoading ? (
        <View style={{ padding: screenPadding }}>
          <LoadingState rows={2} />
        </View>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <ScrollView ref={scroll} contentContainerStyle={{ padding: screenPadding, gap: space.md }} keyboardShouldPersistTaps="handled">
          <View style={[styles.bubble, styles.theirs]}>
            <Text>Hello. Ask me anything about the app: finding influencers, offers, payments, your wallet, verification or your deals.</Text>
          </View>
          {!messages.length && !pending ? (
            <View style={{ gap: space.sm }}>
              <Text variant="smallStrong" muted>
                People often ask
              </Text>
              {(q.data?.suggestions ?? []).map((s) => (
                <Pressable key={s} accessibilityRole="button" accessibilityLabel={s} onPress={() => submit(s)} style={styles.suggestion} testID="assistant-suggestion">
                  <Text variant="small" color={colors.navy900}>
                    {s}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {messages.map((m) => (
            <Bubble key={m.id} m={m} onArticle={(slug) => router.push(`/article/${slug}`)} onPerson={() => router.push('/support/new')} />
          ))}
          {pending ? (
            <>
              <View style={{ alignItems: 'flex-end' }}>
                <View style={[styles.bubble, styles.mine]}>
                  <Text color={colors.textInverse}>{pending}</Text>
                </View>
              </View>
              {send.isError ? (
                <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
                  <Text variant="small" color={colors.danger}>
                    That did not send. Check your connection and try again.
                  </Text>
                  <Button label="Try again" variant="secondary" size="sm" onPress={() => send.mutate(pending)} />
                </View>
              ) : (
                <View style={[styles.bubble, styles.theirs]} accessibilityLabel="The assistant is writing">
                  <Text muted>Looking that up…</Text>
                </View>
              )}
            </>
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '88%', paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: radius.lg },
  mine: { backgroundColor: colors.navy900, borderBottomEndRadius: 4 },
  theirs: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderBottomStartRadius: 4, alignSelf: 'flex-start' },
  source: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 32, maxWidth: '88%' },
  suggestion: { alignSelf: 'flex-start', minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: { flex: 1, minHeight: touchTarget + 4, maxHeight: 120, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.md, fontSize: 16, color: colors.textPrimary },
  send: { width: touchTarget + 4, height: touchTarget + 4, borderRadius: radius.md, backgroundColor: colors.navy900, alignItems: 'center', justifyContent: 'center' },
});
