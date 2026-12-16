import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Package, Plus } from 'lucide-react-native';
import type { MyCreatorProfileDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { qk, useMyCreatorProfile } from '@/api/queries';
import { Button, EmptyState, ErrorState, LoadingState, Screen, Text, useConfirm, useToast } from '@/components';
import { PackageCard } from '@/features/creators/PackageCard';
import { space } from '@/theme';

export default function CreatorPackages() {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const q = useMyCreatorProfile();
  const pkgs = (q.data?.packages ?? []).filter((p) => !p.archived);

  const archive = async (id: string, title: string) => {
    if (!(await confirm({ title: `Remove “${title}”?`, body: 'Existing deals keep their agreed terms.', confirmLabel: 'Remove', destructive: true }))) return;
    try {
      const profile = await api.del<MyCreatorProfileDTO>(`/v1/creator/packages/${id}`);
      if (profile) qc.setQueryData(qk.myCreator, profile);
      else void q.refetch();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()} footer={<Button label="New package" icon={Plus} onPress={() => router.push('/onboarding/creator-package')} />}>
      <Stack.Screen options={{ title: 'Packages' }} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <View style={{ gap: space.lg }}>
          <Text muted>Packages are fixed-price offers businesses can request. They can still send a custom offer or counter.</Text>
          {pkgs.length ? (
            pkgs.map((p) => (
              <View key={p.id} style={{ gap: space.sm }}>
                <PackageCard pkg={p} onEdit={() => router.push({ pathname: '/onboarding/creator-package', params: { id: p.id } })} />
                <Button label="Remove package" variant="ghost" size="sm" onPress={() => archive(p.id, p.title)} style={{ alignSelf: 'flex-start' }} />
              </View>
            ))
          ) : (
            <EmptyState icon={Package} title="No packages yet" body="For example: 1 Instagram Reel, 3-day delivery, 1 revision, AED 1,500." />
          )}
        </View>
      )}
    </Screen>
  );
}
