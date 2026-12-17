import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Search, SlidersHorizontal, Sparkles, Target, X } from 'lucide-react-native';
import { useAuth } from '@/auth/AuthProvider';
import { useConfig, useCreatorSearch, useInterestedCreators, usePromotion, type CreatorFilters } from '@/api/queries';
import { Avatar, Banner, ChevronForward, Chip, EmptyState, ErrorState, LoadingState, Row, Text } from '@/components';
import { CreatorCardView } from '@/features/creators/CreatorCard';
import { activeFilterCount, FilterSheet } from '@/features/creators/FilterSheet';
import { TabHeader } from '@/features/TabHeader';
import { useDebounced } from '@/lib/useDebounced';
import { colors, radius, screenPadding, space, touchTarget } from '@/theme';

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Discover() {
  const router = useRouter();
  const { user } = useAuth();
  const config = useConfig();
  const promo = usePromotion();
  const interested = useInterestedCreators(user?.role === 'business');
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 350);
  const [filters, setFilters] = useState<CreatorFilters>({ sort: 'recommended' });
  const [sheet, setSheet] = useState(false);
  const effective = useMemo(() => ({ ...filters, q: q || undefined }), [filters, q]);
  const search = useCreatorSearch(effective);
  const items = search.data?.pages.flatMap((p) => p.items) ?? [];
  const total = search.data?.pages[0]?.total;
  const nFilters = activeFilterCount(filters);
  const categories = config.data?.categories ?? [];

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Find my match. Describe your post and budget and get your top ten influencers." onPress={() => router.push('/match')} style={({ pressed }) => [styles.matchCard, pressed && { opacity: 0.9 }]} testID="find-my-match">
        <View style={styles.matchIcon}>
          <Target size={22} color={colors.navy900} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" color={colors.textInverse}>
            Find my match
          </Text>
          <Text variant="small" color="#C9D3DD">
            Describe your post, budget and target market. Get your top 10 influencers.
          </Text>
        </View>
        <ChevronForward color={colors.textInverse} />
      </Pressable>
      {interested.data?.items.length ? (
        <View style={{ gap: space.sm }}>
          <Text variant="smallStrong">Interested in working with you</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            {interested.data.items.map((c) => (
              <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`${c.displayName}, interested in working with you`} onPress={() => router.push(`/creator/${c.id}`)} style={styles.interested}>
                <Avatar uri={c.avatarUrl} initials={c.initials} size={36} />
                <View style={{ gap: 2 }}>
                  <Text variant="smallStrong" numberOfLines={1}>
                    {c.displayName}
                  </Text>
                  <Row gap={space.xs}>
                    <Text variant="caption" muted numberOfLines={1}>
                      {c.primaryCategory?.name ?? 'Creator'}
                      {c.isDemo ? ' · Sample' : ''}
                    </Text>
                  </Row>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
      {promo.data?.eligible && promo.data.promotion ? (
        <Banner tone="accent" icon={Sparkles} title={promo.data.promotion.headline} body={promo.data.promotion.detail} />
      ) : null}
      {!search.isLoading && !search.isError ? (
        <Text variant="small" muted>
          {total != null ? `${total} creator${total === 1 ? '' : 's'}` : `${items.length} creators`}
          {nFilters || q || filters.category ? ' match your search' : ' available'}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <TabHeader title="Discover" subtitle={`${greeting()}${user?.business?.name ? `, ${user.business.name}` : ''}`}>
        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Search size={18} color={colors.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search creators, niches or locations"
              placeholderTextColor="#9AA3AC"
              accessibilityLabel="Search creators, niches or locations"
              returnKeyType="search"
              autoCorrect={false}
              style={styles.searchInput}
              maxFontSizeMultiplier={1.5}
              testID="discover-search"
            />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={10}>
                <X size={18} color={colors.textSecondary} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={nFilters ? `Filters, ${nFilters} active` : 'Filters'}
            onPress={() => setSheet(true)}
            style={[styles.filterBtn, nFilters > 0 && { backgroundColor: colors.navy900, borderColor: colors.navy900 }]}
          >
            <SlidersHorizontal size={20} color={nFilters ? colors.textInverse : colors.navy900} />
            {nFilters ? (
              <View style={styles.filterCount}>
                <Text variant="caption" color={colors.navy900} style={{ fontSize: 10, lineHeight: 12 }}>
                  {nFilters}
                </Text>
              </View>
            ) : null}
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} style={{ marginHorizontal: -screenPadding }}>
          <View style={{ width: screenPadding - space.sm }} />
          <Chip label="All" selected={!filters.category} onPress={() => setFilters((f) => ({ ...f, category: undefined }))} />
          {categories.map((c) => (
            <Chip
              key={c.slug}
              label={c.name}
              selected={filters.category === c.slug}
              onPress={() => setFilters((f) => ({ ...f, category: f.category === c.slug ? undefined : c.slug }))}
            />
          ))}
          <View style={{ width: screenPadding - space.sm }} />
        </ScrollView>
      </TabHeader>
      {search.isLoading ? (
        <View style={{ paddingHorizontal: screenPadding }}>
          <LoadingState rows={3} />
        </View>
      ) : search.isError ? (
        <ErrorState error={search.error} onRetry={() => search.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ paddingHorizontal: screenPadding, paddingBottom: space.xxxl, gap: space.md }}
          ListHeaderComponent={header}
          renderItem={({ item }) => <CreatorCardView creator={item} onPress={() => router.push(`/creator/${item.id}`)} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (search.hasNextPage && !search.isFetchingNextPage) void search.fetchNextPage();
          }}
          refreshing={search.isRefetching && !search.isFetchingNextPage}
          onRefresh={() => search.refetch()}
          ListFooterComponent={search.isFetchingNextPage ? <LoadingState rows={1} /> : null}
          ListEmptyComponent={
            <EmptyState
              icon={Search}
              title="No creators match these filters"
              body="Try widening your search or removing a filter."
              actionLabel={nFilters || q || filters.category ? 'Clear filters' : undefined}
              onAction={() => {
                setQuery('');
                setFilters({ sort: 'recommended' });
              }}
            />
          }
        />
      )}
      <FilterSheet
        visible={sheet}
        value={filters}
        onClose={() => setSheet(false)}
        onApply={(f) => {
          setFilters(f);
          setSheet(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  matchCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.navy900, borderRadius: radius.lg, padding: space.lg },
  matchIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.coral500, alignItems: 'center', justifyContent: 'center' },
  interested: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingVertical: space.sm, paddingHorizontal: space.md, minHeight: touchTarget },
  searchRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    minHeight: touchTarget + 4,
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.textPrimary, paddingVertical: space.sm },
  filterBtn: {
    width: touchTarget + 4,
    height: touchTarget + 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCount: {
    position: 'absolute',
    top: 6,
    end: 6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.coral500,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
