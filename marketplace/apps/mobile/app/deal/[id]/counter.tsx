import { useMemo, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { formatAED, type DealDetailDTO } from '@cm/shared';
import { api, ApiError } from '@/api';
import { useDeal, useInvalidateDeal } from '@/api/queries';
import { Banner, Button, Card, ErrorState, LoadingState, Screen, Section, Text, useToast } from '@/components';
import { applyApiErrors } from '@/features/forms';
import { OfferTermsForm } from '@/features/deals/OfferTermsForm';
import { offerResolver } from '@/features/deals/offerResolver';
import { QuotePreview } from '@/features/deals/QuoteBreakdown';
import { TermsSummary } from '@/features/deals/TermsSummary';
import { OFFER_FORM_FIELDS, offerFormFromTerms, termsFromOfferForm, type OfferFormValues } from '@/lib/offerForm';

/** Counter-offer: creates a new immutable offer version (spec §7.5). */
export default function Counter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useDeal(id);
  if (q.isLoading) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Counter-offer' }} />
        <LoadingState variant="detail" rows={1} />
      </Screen>
    );
  }
  if (q.isError || !q.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Counter-offer' }} />
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );
  }
  if (!q.data.activeOffer || q.data.activeOffer.senderRole === q.data.viewerRole) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Counter-offer' }} />
        <Banner tone="info" title="Nothing to counter" body="There is no offer waiting for your response on this deal." />
      </Screen>
    );
  }
  return <CounterForm deal={q.data} />;
}

function CounterForm({ deal }: { deal: DealDetailDTO }) {
  const router = useRouter();
  const toast = useToast();
  const invalidate = useInvalidateDeal();
  const offer = deal.activeOffer!;
  const role = deal.viewerRole === 'creator' ? 'creator' : 'business';
  const form = useForm<OfferFormValues>({ resolver: offerResolver, defaultValues: offerFormFromTerms(offer.terms) });
  const [step, setStep] = useState<'edit' | 'review'>('edit');
  const [formError, setFormError] = useState<string | null>(null);
  const values = form.watch();
  const reviewed = useMemo(() => (step === 'review' ? termsFromOfferForm(values) : null), [step, values]);

  const send = useMutation({
    mutationFn: () => {
      const r = termsFromOfferForm(form.getValues());
      if (!r.ok) throw new Error('Check the offer details');
      return api.post<DealDetailDTO>(`/v1/deals/${deal.id}/counter`, { offerVersionId: offer.id, terms: r.terms, message: r.message });
    },
    onSuccess: (fresh) => {
      invalidate(deal.id, fresh);
      toast(`Counter-offer sent to ${deal.counterpart.name}.`);
      router.back();
    },
    onError: (err) => {
      if (err instanceof ApiError && (err.code === 'STALE_VERSION' || err.status === 409)) invalidate(deal.id);
      setFormError(applyApiErrors(err, form.setError, OFFER_FORM_FIELDS));
      if (Object.keys(form.formState.errors).length) setStep('edit');
    },
  });

  if (step === 'review' && reviewed?.ok) {
    return (
      <Screen
        footer={
          <>
            <Button label="Send counter-offer" onPress={() => send.mutate()} loading={send.isPending} />
            <Button label="Edit" variant="ghost" onPress={() => setStep('edit')} />
          </>
        }
      >
        <Stack.Screen options={{ title: 'Review counter-offer' }} />
        {formError ? <Banner tone="danger" body={formError} /> : null}
        <Section title="Your new terms" subtitle={`This becomes version ${offer.version + 1}. Earlier versions stay on record.`}>
          <Card>
            <TermsSummary terms={reviewed.terms} />
          </Card>
        </Section>
        <Section title={role === 'creator' ? 'What you receive' : 'Cost'}>
          <Card>
            <QuotePreview dealId={deal.id} price={reviewed.terms.price} viewer={role} />
          </Card>
        </Section>
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button
          label="Review counter-offer"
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
      <Stack.Screen options={{ title: 'Counter-offer' }} />
      <Text muted>Change any terms below. {deal.counterpart.name} can then accept, decline or counter again.</Text>
      {formError ? <Banner tone="danger" body={formError} /> : null}
      <OfferTermsForm form={form} role={role} priceHint={`Current offer: ${formatAED(offer.terms.price)}`} />
    </Screen>
  );
}
