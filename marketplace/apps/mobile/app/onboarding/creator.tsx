import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Redirect, Stack, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Clock } from 'lucide-react-native';
import type { MeUser } from '@cm/shared';
import { ApiError, api, errorMessage } from '@/api';
import { qk, useLegal, useMyCreatorProfile } from '@/api/queries';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Card, ChevronForward, ErrorState, LoadingState, Screen, Text, useConfirm } from '@/components';
import { colors, space } from '@/theme';

interface Step {
  key: string;
  title: string;
  detail: string;
  done: boolean;
  optional?: boolean;
  href: string;
}

function StepRow({ step, onPress }: { step: Step; onPress: () => void }) {
  const Icon = step.done ? CheckCircle2 : Circle;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${step.title}, ${step.done ? 'done' : step.optional ? 'optional' : 'to do'}. ${step.detail}`}
      onPress={onPress}
      style={({ pressed }) => [styles.step, pressed && { backgroundColor: colors.navy50 }]}
    >
      <Icon size={24} color={step.done ? colors.success : colors.borderStrong} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">
          {step.title}
          {step.optional ? <Text variant="small" muted>{'  '}Optional</Text> : null}
        </Text>
        <Text variant="small" muted>
          {step.detail}
        </Text>
      </View>
      <ChevronForward />
    </Pressable>
  );
}

/** Creator onboarding hub: checklist, submit for review, and the under-review state. */
export default function CreatorHub() {
  const router = useRouter();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { user, setUser } = useAuth();
  const q = useMyCreatorProfile(!!user?.creator);
  const legal = useLegal(!!user?.creator);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (!user?.creator) return <Redirect href="/onboarding/creator-profile" />;

  const p = q.data;
  const status = user.creator.status;
  const activePackages = p ? p.packages.filter((x) => !x.archived).length : 0;
  const editable = status === 'draft' || status === 'needs_changes';
  const steps: Step[] = p
    ? [
        { key: 'profile', title: 'Profile details', detail: `${p.displayName} · ${p.city}`, done: true, href: '/onboarding/creator-profile?edit=1' },
        {
          key: 'socials',
          title: 'Social accounts',
          detail: p.socialAccounts.length ? p.socialAccounts.map((s) => `@${s.handle}`).join(', ') : 'Add at least one account with your numbers',
          done: p.socialAccounts.length > 0,
          href: '/onboarding/creator-socials',
        },
        { key: 'portfolio', title: 'Portfolio', detail: `${p.portfolio.length} of 3 examples added`, done: p.portfolio.length >= 3, href: '/onboarding/creator-portfolio' },
        {
          key: 'packages',
          title: 'Packages',
          detail: activePackages ? `${activePackages} ${activePackages === 1 ? 'package' : 'packages'}` : 'Create at least one package with a price',
          done: activePackages > 0,
          href: '/onboarding/creator-packages',
        },
        {
          key: 'legal',
          title: 'Identity and licences',
          detail: 'Your ID, age and advertiser permit. Needed before you can cash out.',
          done: legal.data ? legal.data.status === 'pending' || legal.data.status === 'verified' : false,
          optional: true,
          href: '/legal',
        },
        {
          key: 'payout',
          title: 'Payout setup',
          detail: p.payoutStatus === 'enabled' ? 'Ready' : 'Needed before you can be paid. You can do this later.',
          done: p.payoutStatus === 'enabled',
          optional: true,
          href: '/onboarding/payout',
        },
      ]
    : [];
  const required = steps.filter((s) => !s.optional);
  const ready = required.every((s) => s.done);

  const submit = async () => {
    const ok = await confirm({
      title: 'Submit profile for review?',
      body: 'Our team checks your profile before businesses can send you offers. You can still edit packages while you wait.',
      confirmLabel: 'Submit',
    });
    if (!ok) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const me = await api.post<MeUser>('/v1/creator/submit');
      setUser(me);
      void qc.invalidateQueries({ queryKey: qk.myCreator });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'PROFILE_INCOMPLETE' && e.fields) setSubmitError(Object.values(e.fields).join('. '));
      else setSubmitError(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen
      refreshing={q.isRefetching}
      onRefresh={() => q.refetch()}
      footer={
        editable ? (
          <Button label="Submit profile for review" onPress={submit} loading={submitting} disabled={!ready || !p} testID="creator-submit" />
        ) : status === 'pending_review' || status === 'active' ? (
          <Button label="Go to opportunities" variant={status === 'active' ? 'primary' : 'secondary'} onPress={() => router.replace('/opportunities')} />
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: 'Creator profile', headerBackVisible: !editable }} />
      <View style={{ gap: space.lg }}>
        {status === 'pending_review' ? (
          <Card tone="navy">
            <View style={{ gap: space.sm }}>
              <Clock size={24} color={colors.textInverse} />
              <Text variant="heading" color={colors.textInverse}>
                Your profile is under review
              </Text>
              <Text color="#C9D3DD">We check every profile before businesses can send offers. Most reviews finish within two business days, and we'll notify you.</Text>
            </View>
          </Card>
        ) : (
          <View style={{ gap: space.xs }}>
            <Text variant="title">{status === 'active' ? 'Your profile is live' : 'Get ready for your first offer'}</Text>
            <Text muted>
              {status === 'active' ? 'Businesses can find you and send offers.' : 'Complete each step, then submit your profile for review.'}
            </Text>
          </View>
        )}
        {status === 'needs_changes' ? <Banner tone="danger" title="Changes requested" body={p?.reviewNote ?? 'Update your profile and submit it again.'} /> : null}
        {submitError ? <Banner tone="danger" body={submitError} /> : null}
        {q.isLoading ? (
          <LoadingState rows={3} />
        ) : q.isError || !p ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <Card padded={false}>
            {steps.map((s, i) => (
              <View key={s.key} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : undefined}>
                <StepRow step={s} onPress={() => router.push(s.href as never)} />
              </View>
            ))}
          </Card>
        )}
        {p && editable && !ready ? (
          <Text variant="small" muted>
            You need at least one social account, three portfolio examples and one package before submitting.
          </Text>
        ) : null}
        {p ? <Button label="Preview public profile" variant="ghost" onPress={() => router.push(`/creator/${p.id}`)} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, minHeight: 64 },
});
