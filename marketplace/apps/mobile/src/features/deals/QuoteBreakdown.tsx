import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { FEE_MODE_EXPLANATIONS, formatBps, type FeeQuote } from '@cm/shared';
import { api } from '@/api';
import { Banner, Button, MoneyRow, Skeleton, Text } from '@/components';
import { errorMessage } from '@/api/errors';
import { space } from '@/theme';

/** Displays a server-computed FeeQuote. Never calculates fees on the client. */
export function QuoteBreakdown({ quote, viewer, context }: { quote: FeeQuote; viewer: 'business' | 'creator'; context: 'offer' | 'checkout' }) {
  const pct = formatBps(quote.commissionBps);
  if (viewer === 'creator') {
    return (
      <View>
        <MoneyRow label="Agreed price" amount={quote.dealPrice} />
        {quote.creatorFeeGross > 0 ? <MoneyRow label={`Platform fee (${pct})`} amount={quote.creatorFeeGross} deduction note="Deducted from your payout" /> : null}
        {quote.creatorFeeDiscount > 0 ? <MoneyRow label="Promotion: fee waived" amount={quote.creatorFeeDiscount} negative /> : null}
        <MoneyRow label="You receive" amount={quote.creatorPayout} emphasis note="Before any payment-provider or bank charges" />
        <Text variant="small" muted style={{ marginTop: space.xs }}>
          {FEE_MODE_EXPLANATIONS[quote.feeMode].creator}
        </Text>
      </View>
    );
  }
  return (
    <View>
      <MoneyRow label="Creator deal price" amount={quote.dealPrice} />
      {quote.businessFeeGross > 0 ? <MoneyRow label={`Platform fee (${pct})`} amount={quote.businessFeeGross} /> : null}
      {quote.businessFeeDiscount > 0 ? <MoneyRow label="Promotion: fee waived" amount={quote.businessFeeDiscount} negative /> : null}
      {quote.tax ? <MoneyRow label={`${quote.tax.label} (${formatBps(quote.tax.rateBps)})`} amount={quote.tax.amount} /> : null}
      <MoneyRow
        label={context === 'checkout' ? 'Total to pay now' : 'Total you pay if accepted'}
        amount={quote.businessTotal}
        emphasis
      />
      {quote.creatorFee > 0 ? (
        <MoneyRow label="Creator's platform fee" amount={quote.creatorFee} muted note="Deducted from the creator's payout, not added to your total" />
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
