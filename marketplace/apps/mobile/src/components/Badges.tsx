import { BadgeCheck, FlaskConical } from 'lucide-react-native';
import { METRIC_SOURCE_LABELS, type MetricSource } from '@cm/shared';
import { StatusChip } from './Chip';

/** Records with isDemo: true are seeded samples (spec §20, §28). */
export function SampleBadge() {
  return <StatusChip label="Sample" tone="accent" icon={FlaskConical} />;
}

/** Only rendered when the API says the profile is verified. Never inferred client-side. */
export function VerifiedBadge({ label = 'Verified' }: { label?: string }) {
  return <StatusChip label={label} tone="success" icon={BadgeCheck} />;
}

/** Provenance label for any metric (spec §8.8, §13.2). */
export function SourceBadge({ source }: { source: MetricSource | null | undefined }) {
  if (!source) return <StatusChip label="No data yet" tone="neutral" />;
  const tone = source === 'creator_submitted' ? 'neutral' : 'success';
  return <StatusChip label={METRIC_SOURCE_LABELS[source]} tone={tone} />;
}
