import { FlatList, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Heart } from 'lucide-react-native';
import { useSavedCreators } from '@/api/queries';
import { EmptyState, ErrorState, LoadingState } from '@/components';
import { CreatorCardView } from '@/features/creators/CreatorCard';
import { colors, screenPadding, space } from '@/theme';

export default function SavedCreators() {
  const router = useRouter();
  const q = useSavedCreators();
  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <Stack.Screen options={{ title: 'Saved creators' }} />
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
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ padding: screenPadding, gap: space.md }}
          onRefresh={() => q.refetch()}
          refreshing={q.isRefetching}
          renderItem={({ item }) => <CreatorCardView creator={item} onPress={() => router.push(`/creator/${item.id}`)} />}
          ListEmptyComponent={<EmptyState icon={Heart} title="No saved creators" body="Tap the heart on a creator profile to keep them here." actionLabel="Discover creators" onAction={() => router.push('/discover')} />}
        />
      )}
    </View>
  );
}
