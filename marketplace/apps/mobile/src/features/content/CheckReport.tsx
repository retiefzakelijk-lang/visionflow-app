import { View } from 'react-native';
import { CircleAlert, CircleCheck, CircleDot, CircleX, type LucideIcon } from 'lucide-react-native';
import type { AutomatedCheckItem, AutomatedCheckReport, ContentSubmissionDTO } from '@cm/shared';
import { Card, Row, Text } from '@/components';
import { colors, space } from '@/theme';

const ICONS: Record<AutomatedCheckItem['status'], { icon: LucideIcon; color: string; label: string }> = {
  fail: { icon: CircleX, color: colors.danger, label: 'Needs a change' },
  pass: { icon: CircleCheck, color: colors.success, label: 'Passed' },
  manual: { icon: CircleDot, color: colors.textSecondary, label: 'Checked by the business' },
  not_checked: { icon: CircleDot, color: colors.textSecondary, label: 'Not checked automatically' },
};

function ItemRow({ item }: { item: AutomatedCheckItem }) {
  const advisory = item.status === 'fail' && !item.blocking;
  const s = advisory ? { icon: CircleAlert, color: colors.warning, label: 'Worth checking' } : ICONS[item.status];
  const Icon = s.icon;
  return (
    <Row gap={space.sm} style={{ alignItems: 'flex-start' }} accessibilityLabel={`${item.label}: ${s.label}${item.detail ? `. ${item.detail}` : ''}`}>
      <Icon size={18} color={s.color} strokeWidth={2.25} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallStrong">{item.label}</Text>
        {item.detail ? <Text variant="small" color={colors.textSecondary}>{item.detail}</Text> : null}
      </View>
    </Row>
  );
}

/**
 * The automatic check report on a submission or a pre-check.
 * `audience` changes the wording: the creator sees what to fix; the business sees what passed.
 */
export function CheckReport({ report, audience, compact }: { report: AutomatedCheckReport; audience: 'creator' | 'business'; compact?: boolean }) {
  const fails = report.items.filter((i) => i.status === 'fail' && i.blocking);
  const advisories = report.items.filter((i) => i.status === 'fail' && !i.blocking);
  const passes = report.items.filter((i) => i.status === 'pass');
  const others = report.items.filter((i) => i.status === 'manual' || i.status === 'not_checked');
  const declined = report.outcome === 'declined';
  return (
    <View style={{ gap: space.md }}>
      <View
        style={{
          backgroundColor: declined ? colors.dangerBg : colors.successBg,
          borderRadius: 10,
          padding: space.md,
          gap: 2,
        }}
      >
        <Text variant="smallStrong" color={declined ? colors.danger : colors.success}>
          {declined
            ? audience === 'creator'
              ? `${fails.length + (report.spelling.blocking ? 1 : 0)} thing${fails.length + (report.spelling.blocking ? 1 : 0) === 1 ? '' : 's'} to change before the business sees it`
              : 'Did not pass the automatic checks'
            : 'Passed the automatic checks'}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {declined && audience === 'creator'
            ? 'This does not use one of your revisions.'
            : 'Automatic checks cover tags, hashtags, codes, disclosure, platform and length. The business still checks the rest.'}
        </Text>
      </View>
      {fails.map((i) => (
        <ItemRow key={i.key} item={i} />
      ))}
      {advisories.map((i) => (
        <ItemRow key={i.key} item={i} />
      ))}
      {report.spelling.issues.length ? (
        <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
          <CircleAlert size={18} color={report.spelling.blocking ? colors.danger : colors.warning} strokeWidth={2.25} style={{ marginTop: 1 }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="smallStrong">Spelling</Text>
            {report.spelling.issues.map((s) => (
              <Text key={s.word} variant="small" color={colors.textSecondary}>
                “{s.word}”{s.suggestions.length ? ` – did you mean ${s.suggestions.map((x) => `“${x}”`).join(' or ')}?` : ''}
              </Text>
            ))}
          </View>
        </Row>
      ) : null}
      {!compact ? passes.map((i) => <ItemRow key={i.key} item={i} />) : null}
      {!compact && others.length ? (
        <View style={{ gap: space.sm }}>
          <Text variant="caption" muted>
            Checked by the business
          </Text>
          {others.map((i) => (
            <ItemRow key={i.key} item={i} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Optional AI notes, shown to the business only. Never a decision. */
export function AdvisoryNotes({ advisory }: { advisory: ContentSubmissionDTO['aiAdvisory'] }) {
  if (!advisory || advisory.status === 'not_requested') return null;
  return (
    <Card tone="muted">
      <View style={{ gap: space.sm }}>
        <Text variant="smallStrong">AI notes (advisory)</Text>
        {advisory.status === 'pending' ? <Text variant="small" muted>Preparing notes…</Text> : null}
        {advisory.status === 'not_configured' ? <Text variant="small" muted>AI notes are not set up on this platform.</Text> : null}
        {advisory.status === 'failed' ? <Text variant="small" muted>AI notes are not available for this version.</Text> : null}
        {advisory.summary ? <Text variant="small">{advisory.summary}</Text> : null}
        {advisory.notes.map((n, i) => (
          <Text key={i} variant="small" color={colors.textSecondary}>
            • {n.note}
          </Text>
        ))}
        <Text variant="caption" muted>
          These notes can be wrong. You decide whether to approve.
        </Text>
      </View>
    </Card>
  );
}
