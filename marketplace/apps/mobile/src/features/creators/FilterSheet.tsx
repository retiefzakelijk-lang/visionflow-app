import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { PLATFORMS, PLATFORM_LABELS, UAE_EMIRATES, type Platform } from '@cm/shared';
import { Button, Checkbox, FieldLabel, OptionGroup, Sheet } from '@/components';
import type { CreatorFilters } from '@/api/queries';
import { screenPadding, space } from '@/theme';

type Sort = NonNullable<CreatorFilters['sort']>;

const FOLLOWER_OPTIONS = [
  { value: '0', label: 'Any' },
  { value: '5000', label: '5K+' },
  { value: '10000', label: '10K+' },
  { value: '25000', label: '25K+' },
  { value: '50000', label: '50K+' },
  { value: '100000', label: '100K+' },
] as const;

// Prices are fils (AED × 100).
const PRICE_OPTIONS = [
  { value: '0', label: 'Any' },
  { value: '50000', label: 'Up to AED 500' },
  { value: '100000', label: 'Up to AED 1,000' },
  { value: '200000', label: 'Up to AED 2,000' },
  { value: '500000', label: 'Up to AED 5,000' },
] as const;

const SORTS: { value: Sort; label: string }[] = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'followers', label: 'Followers' },
  { value: 'engagement', label: 'Engagement' },
];

export function activeFilterCount(f: CreatorFilters): number {
  return [f.platform, f.emirate, f.minFollowers, f.maxPrice, f.permitVerified, f.availableOnly, f.sort && f.sort !== 'recommended' ? f.sort : undefined].filter(
    (v) => v !== undefined && v !== null && v !== false && v !== 0,
  ).length;
}

export function FilterSheet({
  visible,
  value,
  onClose,
  onApply,
}: {
  visible: boolean;
  value: CreatorFilters;
  onClose: () => void;
  onApply: (f: CreatorFilters) => void;
}) {
  const [draft, setDraft] = useState<CreatorFilters>(value);
  useEffect(() => {
    if (visible) setDraft(value);
  }, [visible, value]);
  const set = (patch: Partial<CreatorFilters>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Filter creators"
      footer={
        <>
          <Button
            label="Clear"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => setDraft({ q: value.q, category: value.category, sort: 'recommended' })}
          />
          <Button label="Show results" style={{ flex: 2 }} onPress={() => onApply(draft)} />
        </>
      }
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: screenPadding, gap: space.lg, paddingBottom: space.lg }}>
        <View style={{ gap: space.xs }}>
          <FieldLabel label="Platform" />
          <OptionGroup
            options={[{ value: 'any', label: 'Any' }, ...PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))]}
            value={draft.platform ?? 'any'}
            onChange={(v) => set({ platform: v === 'any' ? undefined : (v as Platform) })}
          />
        </View>
        <View style={{ gap: space.xs }}>
          <FieldLabel label="Emirate" />
          <OptionGroup
            options={[{ value: 'any', label: 'Any' }, ...UAE_EMIRATES.map((e) => ({ value: e, label: e }))]}
            value={draft.emirate ?? 'any'}
            onChange={(v) => set({ emirate: v === 'any' ? undefined : (v as (typeof UAE_EMIRATES)[number]) })}
          />
        </View>
        <View style={{ gap: space.xs }}>
          <FieldLabel label="Followers" />
          <OptionGroup
            options={FOLLOWER_OPTIONS}
            value={String(draft.minFollowers ?? 0) as (typeof FOLLOWER_OPTIONS)[number]['value']}
            onChange={(v) => set({ minFollowers: Number(v) || undefined })}
          />
        </View>
        <View style={{ gap: space.xs }}>
          <FieldLabel label="Package price" />
          <OptionGroup
            options={PRICE_OPTIONS}
            value={String(draft.maxPrice ?? 0) as (typeof PRICE_OPTIONS)[number]['value']}
            onChange={(v) => set({ maxPrice: Number(v) || undefined })}
          />
        </View>
        <View style={{ gap: space.xs }}>
          <FieldLabel label="Sort by" />
          <OptionGroup options={SORTS} value={draft.sort ?? 'recommended'} onChange={(v) => set({ sort: v as Sort })} />
        </View>
        <Checkbox checked={!!draft.availableOnly} onChange={(v) => set({ availableOnly: v || undefined })} label="Available for work" />
        <Checkbox
          checked={!!draft.permitVerified}
          onChange={(v) => set({ permitVerified: v || undefined })}
          label="Verified advertiser permit only"
          description="Shows creators whose permit was checked by our team."
        />
      </ScrollView>
    </Sheet>
  );
}
