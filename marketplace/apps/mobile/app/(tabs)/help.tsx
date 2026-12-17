import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BookOpen, LifeBuoy, MessageCircleQuestion, MessagesSquare, Search } from 'lucide-react-native';
import { useHelpArticles, useTickets } from '@/api/queries';
import { Button, Card, ChevronForward, Chip, EmptyState, ErrorState, Field, ListRow, LoadingState, Section, StatusChip, Text } from '@/components';
import { TabHeader } from '@/features/TabHeader';
import { HELP_CATEGORIES, TICKET_STATUS } from '@/lib/help';
import { relativeTime } from '@/lib/format';
import { useDebounced } from '@/lib/useDebounced';
import { colors, screenPadding, space } from '@/theme';

export default function Help() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const q = useDebounced(search.trim(), 300);
  const articles = useHelpArticles(q, category);
  const tickets = useTickets();
  const openTickets = (tickets.data?.items ?? []).filter((t) => t.status !== 'closed');

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <TabHeader title="Help" subtitle="Answers and support" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: screenPadding, paddingBottom: space.xxxl, gap: space.lg }} keyboardShouldPersistTaps="handled">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ask the help assistant. Get an answer to any question about the app."
          onPress={() => router.push('/assistant')}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.navy900, borderRadius: 16, padding: space.lg }, pressed && { opacity: 0.9 }]}
          testID="open-assistant"
        >
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.coral500, alignItems: 'center', justifyContent: 'center' }}>
            <MessagesSquare size={22} color={colors.navy900} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong" color={colors.textInverse}>
              Ask the assistant
            </Text>
            <Text variant="small" color="#C9D3DD">
              Answers about payments, offers, your wallet and your deals, any time.
            </Text>
          </View>
          <ChevronForward color={colors.textInverse} />
        </Pressable>
        <Field
          label="Search help articles"
          value={search}
          onChangeText={setSearch}
          placeholder="Payments, revisions, payouts…"
          trailing={<Search size={18} color={colors.textSecondary} />}
          returnKeyType="search"
          autoCorrect={false}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          <Chip label="All" selected={!category} onPress={() => setCategory('')} />
          {HELP_CATEGORIES.map((c) => (
            <Chip key={c.value} label={c.label} selected={category === c.value} onPress={() => setCategory(category === c.value ? '' : c.value)} />
          ))}
        </ScrollView>

        <Section title={q || category ? 'Results' : 'Popular articles'}>
          {articles.isLoading ? (
            <LoadingState rows={2} />
          ) : articles.isError ? (
            <ErrorState error={articles.error} onRetry={() => articles.refetch()} />
          ) : articles.data?.items.length ? (
            <Card padded={false}>
              {articles.data.items.slice(0, q || category ? 50 : 8).map((a) => (
                <ListRow key={a.id} icon={BookOpen} label={a.title} detail={HELP_CATEGORIES.find((c) => c.value === a.category)?.label} onPress={() => router.push(`/article/${a.slug}`)} />
              ))}
            </Card>
          ) : (
            <EmptyState icon={BookOpen} title="No matching articles" body="Try a different word, or contact support below." />
          )}
        </Section>

        <Card tone="navy">
          <View style={{ gap: space.sm }}>
            <MessageCircleQuestion size={22} color={colors.textInverse} />
            <Text variant="heading" color={colors.textInverse}>
              Still need help?
            </Text>
            <Text color="#C9D3DD">Our team replies within one business day. Include a deal reference so we can find it quickly.</Text>
            <Button label="Contact support" variant="accent" onPress={() => router.push('/support/new')} style={{ marginTop: space.sm }} />
          </View>
        </Card>

        <Section title="My tickets" action={tickets.data?.items.length ? <Button label="See all" variant="ghost" size="sm" onPress={() => router.push('/support')} /> : undefined}>
          {tickets.isLoading ? (
            <LoadingState rows={1} />
          ) : tickets.isError ? (
            <ErrorState error={tickets.error} onRetry={() => tickets.refetch()} />
          ) : openTickets.length ? (
            <Card padded={false}>
              {openTickets.slice(0, 3).map((t) => (
                <ListRow
                  key={t.id}
                  icon={LifeBuoy}
                  label={t.subject}
                  detail={`${t.reference} · ${relativeTime(t.updatedAt)}`}
                  trailing={<StatusChip label={TICKET_STATUS[t.status]?.label ?? t.status} tone={TICKET_STATUS[t.status]?.tone ?? 'neutral'} />}
                  onPress={() => router.push(`/support/${t.id}`)}
                />
              ))}
            </Card>
          ) : (
            <Text variant="small" muted>
              No open tickets.
            </Text>
          )}
        </Section>
      </ScrollView>
    </View>
  );
}
