import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, CreditCard, Lock, ShieldCheck, XCircle } from 'lucide-react-native';
import { DELIVERABLE_LABELS, formatAED, type CheckoutSessionDTO } from '@cm/shared';
import { api, ApiError, errorMessage } from '@/api';
import { CHECKOUT_RETURN_URL } from '@/api/config';
import { qk, useCheckoutQuote, useDeal } from '@/api/queries';
import { Avatar, Banner, Button, Card, Checkbox, ErrorState, KeyValue, LoadingState, Row, SandboxBanner, Screen, Section, Text } from '@/components';
import { usePaymentConfirmation } from '@/features/checkout/usePaymentConfirmation';
import { QuoteBreakdown } from '@/features/deals/QuoteBreakdown';
import { LegalLinks } from '@/features/LegalLinks';
import { isFundedOrLater } from '@/lib/dealActions';
import { newIdempotencyKey } from '@/lib/payment';
import { colors, space } from '@/theme';

const METHOD_LABELS = { card: 'Card', apple_pay: 'Apple Pay', google_pay: 'Google Pay' } as const;

/** Checkout — "Review and pay" (spec §7.8). Displays the server quote; never computes totals. */
export default function Checkout() {
  const { id, paymentId: returnedPaymentId } = useLocalSearchParams<{ id: string; paymentId?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const quoteQ = useCheckoutQuote(id);
  const dealQ = useDeal(id);
  const { state, confirm, reset } = usePaymentConfirmation(id);
  const [agreed, setAgreed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsLegal, setNeedsLegal] = useState(false);
  const keyRef = useRef(newIdempotencyKey());
  const lastPaymentId = useRef<string | null>(returnedPaymentId ?? null);

  // Arrived via the deep-link return route: confirm immediately.
  useEffect(() => {
    if (returnedPaymentId) void confirm(returnedPaymentId);
  }, [returnedPaymentId, confirm]);

  const pay = useMutation({
    mutationFn: async () => {
      const quote = quoteQ.data!.quote;
      return api.post<CheckoutSessionDTO>(`/v1/deals/${id}/checkout`, {
        expectedTotal: quote.businessTotal,
        agreeToTerms: true,
        idempotencyKey: keyRef.current,
      });
    },
    onSuccess: async (session) => {
      lastPaymentId.current = session.paymentId;
      void qc.invalidateQueries({ queryKey: qk.deal(id) });
      let dismissed = false;
      try {
        if (Platform.OS === 'web') {
          await WebBrowser.openBrowserAsync(session.checkoutUrl);
        } else {
          const result = await WebBrowser.openAuthSessionAsync(session.checkoutUrl, session.returnUrlScheme || CHECKOUT_RETURN_URL);
          dismissed = result.type !== 'success';
        }
      } catch {
        setNotice('We could not open the payment page. Check your connection and try again.');
        return;
      }
      void confirm(session.paymentId, { userDismissed: dismissed });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'QUOTE_CHANGED') {
        void quoteQ.refetch();
        setAgreed(false);
      }
      if (err instanceof ApiError && (err.code === 'ALREADY_PAID' || err.code === 'DEAL_NOT_PAYABLE')) void dealQ.refetch();
      keyRef.current = newIdempotencyKey();
      setNeedsLegal(err instanceof ApiError && ['BUSINESS_VERIFICATION_REQUIRED', 'BUSINESS_VERIFICATION_PENDING', 'TRADE_LICENCE_EXPIRED'].includes(err.code));
      setNotice(errorMessage(err));
    },
  });

  const title = <Stack.Screen options={{ title: 'Review and pay' }} />;

  if (quoteQ.isLoading || dealQ.isLoading) {
    return (
      <Screen>
        {title}
        <LoadingState variant="detail" rows={1} />
      </Screen>
    );
  }
  if (quoteQ.isError || dealQ.isError || !quoteQ.data || !dealQ.data) {
    return (
      <Screen>
        {title}
        <ErrorState
          error={quoteQ.error ?? dealQ.error}
          onRetry={() => {
            void quoteQ.refetch();
            void dealQ.refetch();
          }}
        />
      </Screen>
    );
  }

  const data = quoteQ.data;
  const deal = dealQ.data;
  const quote = data.quote;
  const sandbox = data.paymentMode === 'sandbox';
  const backToDeal = () => router.replace(`/deal/${id}`);

  // ---------- Post-checkout states ----------
  if (state.phase === 'confirming') {
    return (
      <Screen>
        {title}
        {sandbox ? <SandboxBanner compact /> : null}
        <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.huge }} accessibilityLiveRegion="polite">
          <ActivityIndicator size="large" color={colors.navy900} />
          <Text variant="title" align="center">
            Confirming your payment…
          </Text>
          <Text muted align="center">
            We're waiting for our payment partner to confirm. Your deal will update automatically. You can safely leave this screen.
          </Text>
          {Platform.OS === 'web' ? (
            <Text variant="small" muted align="center">
              Complete the payment in the tab that opened, then return here.
            </Text>
          ) : null}
        </View>
        <Button label="Back to deal" variant="secondary" onPress={backToDeal} />
      </Screen>
    );
  }
  if (state.phase === 'done' && state.outcome === 'funded') {
    return (
      <Screen footer={<Button label="View deal" onPress={backToDeal} testID="view-deal" />}>
        {title}
        <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxxl }}>
          <CheckCircle2 size={56} color={colors.success} strokeWidth={1.6} />
          <Text variant="title" align="center">
            Payment confirmed
          </Text>
          <Text muted align="center">
            Our payment partner confirmed {formatAED(quote.businessTotal)}. {deal.counterpart.name} has been told they can start work.
          </Text>
          {sandbox ? <SandboxBanner compact /> : null}
        </View>
      </Screen>
    );
  }
  if (state.phase === 'done' || state.phase === 'incomplete' || state.phase === 'timeout') {
    const failed = state.phase === 'done' && state.outcome === 'failed';
    const action = state.phase === 'done' && state.outcome === 'requires_action';
    const timeout = state.phase === 'timeout';
    const titleText = timeout
      ? 'Still confirming'
      : failed
        ? 'Payment not completed'
        : action
          ? 'Your bank needs one more step'
          : state.phase === 'incomplete'
            ? 'Payment not finished'
            : 'Payment cancelled';
    const body = timeout
      ? "We're still confirming your payment. You can safely leave this screen; we'll update your deal when confirmation arrives."
      : failed
        ? 'Your payment could not be completed. No new payment has been confirmed. Please try another method.'
        : action
          ? 'Return to the payment page to complete verification. Your deal has not been marked as paid yet.'
          : 'You left the payment page before paying. Your deal has not been marked as paid.';
    return (
      <Screen
        footer={
          <>
            {timeout ? (
              <Button label="Check again" onPress={() => lastPaymentId.current && confirm(lastPaymentId.current)} />
            ) : (
              <Button
                label="Try again"
                onPress={() => {
                  keyRef.current = newIdempotencyKey();
                  setAgreed(false);
                  void quoteQ.refetch();
                  reset();
                }}
              />
            )}
            <Button label="Back to deal" variant="ghost" onPress={backToDeal} />
          </>
        }
      >
        {title}
        <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxxl }} accessibilityRole="alert">
          {timeout ? <Clock size={52} color={colors.warning} strokeWidth={1.6} /> : <XCircle size={52} color={failed ? colors.danger : colors.warning} strokeWidth={1.6} />}
          <Text variant="title" align="center">
            {titleText}
          </Text>
          <Text muted align="center">
            {body}
          </Text>
        </View>
      </Screen>
    );
  }

  // ---------- Already paid / not payable ----------
  if (isFundedOrLater(deal.status) || data.existingPayment?.status === 'succeeded') {
    return (
      <Screen footer={<Button label="View deal" onPress={backToDeal} />}>
        {title}
        <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxxl }}>
          <CheckCircle2 size={52} color={colors.success} strokeWidth={1.6} />
          <Text variant="title" align="center">
            Payment already completed
          </Text>
          <Text muted align="center">
            Our payment partner confirmed this payment. Nothing else to pay for this deal.
          </Text>
        </View>
      </Screen>
    );
  }

  const unavailable = data.paymentMode === 'unavailable';
  const openSession = data.existingPayment && ['checkout_created', 'processing', 'requires_action'].includes(data.existingPayment.status);
  const terms = deal.agreedTerms;

  return (
    <Screen
      footer={
        <>
          <Button
            label={openSession ? `Continue payment · ${formatAED(quote.businessTotal)}` : `Pay ${formatAED(quote.businessTotal)}`}
            icon={Lock}
            onPress={() => {
              setNotice(null);
              pay.mutate();
            }}
            loading={pay.isPending}
            disabled={!agreed || !data.payable || unavailable}
            accessibilityHint={!agreed ? 'Confirm you agree to the deal terms first' : 'Opens our payment partner'}
            testID="pay-button"
          />
          {!agreed && data.payable && !unavailable ? (
            <Text variant="caption" muted align="center">
              Tick the box above to confirm the deal terms.
            </Text>
          ) : null}
        </>
      }
    >
      {title}
      <View style={{ gap: space.xs }}>
        <Text variant="display" accessibilityRole="header">
          Review and pay
        </Text>
        <Row gap={space.xs}>
          <ShieldCheck size={16} color={colors.success} />
          <Text variant="small" muted style={{ flex: 1 }}>
            Your payment is processed securely by our payment partner.
          </Text>
        </Row>
      </View>
      {sandbox ? <SandboxBanner /> : null}
      {unavailable ? <Banner tone="danger" title="Payment is temporarily unavailable" body="Your deal has not been marked as paid. Please try again later." /> : null}
      {!data.payable && data.reason ? <Banner tone="warning" title="This deal can't be paid right now" body={data.reason} /> : null}
      {notice ? (
        <Banner tone={needsLegal ? 'warning' : 'danger'} title={needsLegal ? 'Verify your business first' : undefined} body={notice}>
          {needsLegal ? <Button label="Open business verification" size="sm" variant="secondary" onPress={() => router.push('/legal')} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
        </Banner>
      ) : null}
      {openSession ? (
        <Banner tone="info" title="A checkout is already open" body="Continue to the same payment page, or check whether your payment went through.">
          <Button
            label="Check payment status"
            size="sm"
            variant="secondary"
            style={{ alignSelf: 'flex-start', marginTop: space.sm }}
            onPress={() => {
              lastPaymentId.current = data.existingPayment!.id;
              void confirm(data.existingPayment!.id);
            }}
          />
        </Banner>
      ) : null}

      <Card>
        <View style={{ gap: space.md }}>
          <Row gap={space.md}>
            <Avatar uri={deal.creator.avatarUrl} initials={deal.creator.initials} size={48} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="heading">{deal.creator.name}</Text>
              <Text variant="small" muted>
                Deal {deal.reference}
              </Text>
            </View>
          </Row>
          {terms ? (
            <View>
              <KeyValue label="Deliverable" value={DELIVERABLE_LABELS[terms.deliverableType]} />
              <KeyValue label="Quantity" value={String(terms.quantity)} />
              <KeyValue label="Deadline" value={`${terms.deadlineDays} days after payment is confirmed`} />
              <KeyValue label="Agreed price" value={formatAED(terms.price)} last />
            </View>
          ) : (
            <Text muted>{deal.deliverableSummary}</Text>
          )}
        </View>
      </Card>

      <Section title="Price breakdown">
        <Card>
          <QuoteBreakdown quote={quote} viewer="business" context="checkout" />
        </Card>
      </Section>

      <Section title="Payment method">
        <Card>
          <View style={{ gap: space.sm }}>
            <Row gap={space.sm}>
              <CreditCard size={18} color={colors.navy800} />
              <Text variant="bodyStrong">{data.supportedMethods.map((m) => METHOD_LABELS[m]).join(', ') || 'Card'}</Text>
            </Row>
            <Text variant="small" muted>
              You'll enter your details on our payment partner's secure page. We never see or store your card number.
            </Text>
          </View>
        </Card>
      </Section>

      <Section title="When the creator gets paid">
        <Text variant="small" muted>
          {data.releaseExplanation}
        </Text>
      </Section>

      <Card tone="muted">
        <Checkbox
          checked={agreed}
          onChange={setAgreed}
          label={`I agree to the Payment Terms and the deal terms with ${deal.creator.name}`}
          description="Including the deliverables, deadline, revisions, usage rights and the cancellation and refund rules in this deal."
        />
        <LegalLinks kinds={['payment_terms', 'terms', 'privacy']} />
      </Card>
    </Screen>
  );
}
