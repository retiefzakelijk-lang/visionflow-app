import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { formatAED, type DealDetailDTO, type OfferTerms } from '@cm/shared';
import { api } from '@/api';
import { useCreator, useInvalidateDeal } from '@/api/queries';
import { Avatar, Banner, Button, Card, ErrorState, LoadingState, Row, Screen, Section, Text, useToast } from '@/components';
import { applyApiErrors } from '@/features/forms';
import { OfferTermsForm } from '@/features/deals/OfferTermsForm';
import { offerResolver } from '@/features/deals/offerResolver';
import { QuotePreview } from '@/features/deals/QuoteBreakdown';
import { TermsSummary } from '@/features/deals/TermsSummary';
import { emptyOfferForm, OFFER_FORM_FIELDS, offerFormFromPackage, termsFromOfferForm, type OfferFormValues } from '@/lib/offerForm';
import { space } from '@/theme';

/** Offer builder (spec §7.3) with a review step (spec §7.4). Sending does not charge the business. */
export default function NewOffer() {
  const { creatorId = '', packageId = '' } = useLocalSearchParams<{ creatorId?: string; packageId?: string }>();
  const router = useRouter();
  const toast = useToast();
  const invalidate = useInvalidateDeal();
  const creator = useCreator(creatorId);
  const pkg = creator.data?.packages.find((p) => p.id === packageId) ?? null;

  if (creator.isLoading) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'New offer' }} />
        <LoadingState variant="detail" rows={1} />
      </Screen>
    );
  }
  if (creator.isError || !creator.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'New offer' }} />
        <ErrorState error={creator.error} onRetry={() => creator.refetch()} />
      </Screen>
    );
  }
  return (
    <OfferBuilder
      key={pkg?.id ?? 'custom'}
      creatorName={creator.data.displayName}
      creatorId={creator.data.id}
      avatarUrl={creator.data.avatarUrl}
      initials={creator.data.initials}
      packageTitle={pkg?.title ?? null}
      askingPrice={pkg?.price ?? creator.data.startingPrice}
      defaults={pkg ? offerFormFromPackage(pkg) : emptyOfferForm()}
      onSent={(deal) => {
        invalidate(deal.id, deal);
        toast('Offer sent. The creator can accept, decline or counter.');
        router.replace(`/deal/${deal.id}`);
      }}
    />
  );
}

function OfferBuilder(props: {
  creatorName: string;
  creatorId: string;
  avatarUrl: string | null;
  initials: string;
  packageTitle: string | null;
  askingPrice: number | null;
  defaults: OfferFormValues;
  onSent: (deal: DealDetailDTO) => void;
}) {
  const form = useForm<OfferFormValues>({ resolver: offerResolver, defaultValues: props.defaults, mode: 'onSubmit' });
  const [step, setStep] = useState<'edit' | 'review'>('edit');
  const [formError, setFormError] = useState<string | null>(null);
  const values = form.watch();
  const reviewed = useMemo(() => (step === 'review' ? termsFromOfferForm(values) : null), [step, values]);
  const terms: OfferTerms | null = reviewed?.ok ? reviewed.terms : null;

  const send = useMutation({
    mutationFn: () => {
      const r = termsFromOfferForm(form.getValues());
      if (!r.ok) throw new Error('Check the offer details');
      return api.post<DealDetailDTO>('/v1/offers', { creatorId: props.creatorId, terms: r.terms, message: r.message });
    },
    onSuccess: props.onSent,
    onError: (err) => {
      const msg = applyApiErrors(err, form.setError, OFFER_FORM_FIELDS);
      setFormError(msg);
      if (Object.keys(form.formState.errors).length) setStep('edit');
    },
  });

  const header = (
    <Card>
      <Row gap={space.md}>
        <Avatar uri={props.avatarUrl} initials={props.initials} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading">{props.creatorName}</Text>
          <Text variant="small" muted>
            {props.packageTitle ? `Package: ${props.packageTitle}` : 'Custom offer'}
            {props.askingPrice != null ? ` · ${formatAED(props.askingPrice, { compact: true })}` : ''}
          </Text>
        </View>
      </Row>
    </Card>
  );

  if (step === 'review' && terms) {
    return (
      <Screen
        footer={
          <>
            <Button label="Send offer" onPress={() => send.mutate()} loading={send.isPending} testID="send-offer" />
            <Button label="Edit offer" variant="ghost" onPress={() => setStep('edit')} disabled={send.isPending} />
          </>
        }
      >
        <Stack.Screen options={{ title: 'Review offer' }} />
        {header}
        {formError ? <Banner tone="danger" body={formError} /> : null}
        <Section title="Terms">
          <Card>
            <TermsSummary terms={terms} />
          </Card>
        </Section>
        <Section title="Cost" subtitle="Calculated by our server from the current fee settings.">
          <Card>
            <QuotePreview creatorId={props.creatorId} price={terms.price} viewer="business" />
          </Card>
        </Section>
        <Banner
          tone="info"
          title="Sending an offer does not charge you"
          body={`${props.creatorName} can accept, decline or counter. You pay through our payment partner only after you both agree on the same terms.`}
        />
        {reviewed?.ok && reviewed.message ? (
          <Card tone="muted">
            <Text variant="small" muted>
              Your message
            </Text>
            <Text>{reviewed.message}</Text>
          </Card>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button
          label="Review offer"
          testID="review-offer"
          onPress={form.handleSubmit(
            () => {
              setFormError(null);
              setStep('review');
            },
            () => setFormError('Some details need attention. Check the highlighted fields.'),
          )}
        />
      }
    >
      <Stack.Screen options={{ title: `Offer to ${props.creatorName}` }} />
      {header}
      {formError ? <Banner tone="danger" body={formError} /> : null}
      <OfferTermsForm
        form={form}
        role="business"
        priceHint={props.askingPrice != null ? `Creator's package price: ${formatAED(props.askingPrice, { compact: true })}` : undefined}
      />
    </Screen>
  );
}
