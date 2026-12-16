import type { ReactNode } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import type { DealDetailDTO } from '@cm/shared';
import { useDeal } from '@/api/queries';
import { ErrorState, LoadingState, Screen } from '@/components';

/** Loads the deal for sub-screens and handles loading / error states. */
export function WithDeal({ title, children }: { title: string; children: (deal: DealDetailDTO) => ReactNode }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useDeal(id);
  if (q.isLoading || q.isError || !q.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        {q.isLoading ? <LoadingState variant="detail" rows={1} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      </Screen>
    );
  }
  return <>{children(q.data)}</>;
}
