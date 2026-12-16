import { useMemo, useState } from 'react';
import { FlatList, ScrollView, SectionList, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Briefcase } from 'lucide-react-native';
import type { DealListGroup, DealSummaryDTO } from '@cm/shared';
import { useAuth } from '@/auth/AuthProvider';
import { useDeals } from '@/api/queries';
import { Chip, EmptyState, ErrorState, LoadingState, Text } from '@/components';
import { DealCard } from '@/features/deals/DealCard';
import { TabHeader } from '@/features/TabHeader';
import { filterTabs, groupDeals } from '@/lib/deals';
import { colors, screenPadding, space } from '@/theme';

export default function Deals() {
  const router = useRouter();
  const { user } = useAuth();
  const [group, setGroup] = useState<DealListGroup | 'all'>('all');
  const all = useDeals('all');
  const filtered = useDeals(group);
  const q = group === 'all' ? all : filtered;
  const tabs = filterTabs(all.data?.counts);
  const sections = useMemo(() => groupDeals(q.data?.items ?? []), [q.data]);
  const open = (d: DealSummaryDTO) => router.push(`/deal/${d.id}`);

  const empty = (
    <EmptyState
      icon={Briefcase}
      title={group === 'all' ? 'No deals yet' : 'Nothing here right now'}
      body={
        group === 'all'
          ? 'Your collaborations will appear here once you send or accept an offer.'
          : 'No deals are in this stage. Choose another filter to see the rest.'
      }
      actionLabel={group === 'all' && user?.role === 'business' ? 'Discover creators' : group !== 'all' ? 'Show all deals' : undefined}
      onAction={() => (group !== 'all' ? setGroup('all') : router.push('/discover'))}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <TabHeader title="Deals" subtitle={user?.role === 'creator' ? 'Your collaborations with businesses' : 'Your collaborations with creators'}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -screenPadding }} contentContainerStyle={{ gap: space.sm }}>
          <View style={{ width: screenPadding - space.sm }} />
          {tabs.map((t) => (
            <Chip key={t.key} label={t.count ? `${t.label} ${t.count}` : t.label} selected={group === t.key} onPress={() => setGroup(t.key)} />
          ))}
          <View style={{ width: screenPadding - space.sm }} />
        </ScrollView>
      </TabHeader>
      {q.isLoading ? (
        <View style={{ paddingHorizontal: screenPadding }}>
          <LoadingState rows={3} />
        </View>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : group === 'all' ? (
        <SectionList
          sections={sections}
          keyExtractor={(d) => d.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingHorizontal: screenPadding, paddingBottom: space.xxxl }}
          renderSectionHeader={({ section }) => (
            <Text variant="smallStrong" muted style={{ marginTop: space.lg, marginBottom: space.sm, textTransform: 'uppercase', letterSpacing: 0.6 }} accessibilityRole="header">
              {section.title} · {section.data.length}
            </Text>
          )}
          ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
          renderItem={({ item }) => <DealCard deal={item} onPress={() => open(item)} />}
          refreshing={all.isRefetching}
          onRefresh={() => all.refetch()}
          ListEmptyComponent={empty}
        />
      ) : (
        <FlatList
          data={q.data?.items ?? []}
          keyExtractor={(d) => d.id}
          contentContainerStyle={{ paddingHorizontal: screenPadding, paddingTop: space.md, paddingBottom: space.xxxl, gap: space.md }}
          renderItem={({ item }) => <DealCard deal={item} onPress={() => open(item)} />}
          refreshing={q.isRefetching}
          onRefresh={() => q.refetch()}
          ListEmptyComponent={empty}
        />
      )}
    </View>
  );
}
