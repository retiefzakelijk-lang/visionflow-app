import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Search, SlidersHorizontal, Sparkles, X } from 'lucide-react-native';
import { useAuth } from '@/auth/AuthProvider';
import { useConfig, useCreatorSearch, usePromotion, type CreatorFilters } from '@/api/queries';
import { Banner, Chip, EmptyState, ErrorState, LoadingState, Text } from '@/components';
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
