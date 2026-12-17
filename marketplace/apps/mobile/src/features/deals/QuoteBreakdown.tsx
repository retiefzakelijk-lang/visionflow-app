import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { FEE_MODE_EXPLANATIONS, formatBps, type FeeQuote } from '@cm/shared';
import { api } from '@/api';
import { Banner, Button, MoneyRow, Skeleton, Text } from '@/components';
import { errorMessage } from '@/api/errors';
import { space } from '@/theme';

/**
 * Displays a server-computed FeeQuote. Never calculates fees on the client.
 * Three lines at most in the common case: the price, the fee inside it, and what the creator gets.
 */
export function QuoteBreakdown({ quote, viewer, context }: { quote: FeeQuote; viewer: 'business' | 'creator'; context: 'offer' | 'checkout' }) {
  const pct = formatBps(quote.commissionBps);
  const feeWaived = quote.creatorFeeDiscount > 0 && quote.creatorFee === 0;
  const feeNote = feeWaived ? 'Waived by a promotion' : 'Included in the price';
  if (viewer === 'creator') {
    return (
      <View>
        <MoneyRow label="Agreed price" amount={quote.dealPrice} note="What the business pays" />
        {quote.creatorFeeGross > 0 ? (
          <MoneyRow label={`Platform fee (${pct})`} amount={quote.creatorFee} deduction note={feeNote} />
        ) : null}
        <MoneyRow label="You receive" amount={quote.creatorPayout} emphasis />
        <Text variant="small" muted style={{ marginTop: space.xs }}>
          {FEE_MODE_EXPLANATIONS[quote.feeMode].creator} Bank or payment-provider charges, if any, are shown before you cash out.
        </Text>
      </View>
    );
  }
  const added = quote.businessFee + (quote.tax?.amount ?? 0) > 0;
  return (
    <View>
      {added ? (
        <>
          <MoneyRow label="Agreed price" amount={quote.dealPrice} />
          {quote.businessFeeGross > 0 ? <MoneyRow label={`Platform fee (${pct})`} amount={quote.businessFeeGross} /> : null}
          {quote.businessFeeDiscount > 0 ? <MoneyRow label="Promotion: fee waived" amount={quote.businessFeeDiscount} negative /> : null}
          {quote.tax ? <MoneyRow label={`${quote.tax.label} (${formatBps(quote.tax.rateBps)})`} amount={quote.tax.amount} /> : null}
        </>
      ) : null}
      <MoneyRow
        label={context === 'checkout' ? 'You pay now' : 'You pay if accepted'}
        amount={quote.businessTotal}
        emphasis={added}
        strong
        note={added ? undefined : 'The agreed price. Nothing is added.'}
      />
      {quote.creatorFeeGross > 0 ? (
        <>
          <MoneyRow label={`Platform fee (${pct})`} amount={quote.creatorFee} muted note={feeNote} />
          <MoneyRow label="Creator receives" amount={quote.creatorPayout} muted />
        </>
      ) : null}
      <Text variant="small" muted style={{ marginTop: space.xs }}>
        {FEE_MODE_EXPLANATIONS[quote.feeMode].business}
      </Text>
    </View>
  );
}

/** Fetches a quote preview from POST /v1/offers/quote. */
export function useOfferQuote(args: { creatorId?: string; dealId?: string; price: number | null }) {
  return useQuery({
    queryKey: ['offer-quote', args.creatorId ?? '', args.dealId ?? '', args.price],
    queryFn: () => api.post<FeeQuote>('/v1/offers/quote', { creatorId: args.creatorId, dealId: args.dealId, price: args.price }),
    enabled: !!args.price && args.price > 0,
    staleTime: 60_000,
  });
}

export function QuotePreview({ creatorId, dealId, price, viewer }: { creatorId?: string; dealId?: string; price: number; viewer: 'business' | 'creator' }) {
  const q = useOfferQuote({ creatorId, dealId, price });
  if (q.isLoading) {
    return (
      <View style={{ gap: space.sm }} accessibilityLabel="Loading price breakdown">
        <Skeleton height={16} />
        <Skeleton height={16} width="80%" />
        <Skeleton height={22} width="60%" />
      </View>
    );
  }
  if (q.isError || !q.data) {
    return (
      <Banner tone="danger" title="We couldn't load the price breakdown" body={errorMessage(q.error)}>
        <Button label="Try again" size="sm" variant="secondary" onPress={() => q.refetch()} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
      </Banner>
    );
  }
  return <QuoteBreakdown quote={q.data} viewer={viewer} context="offer" />;
}
