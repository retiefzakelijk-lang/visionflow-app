import type { ReactNode } from 'react';
import type { FeeMode, FeeQuote } from '@cm/shared';
import { bps, humanize, money } from '@/lib/format';

/** Staff-facing description of each fee mode (the shared explanations address end users). */
export const FEE_MODE_ADMIN_COPY: Record<FeeMode, string> = {
  business_pays_fee: 'The fee is added on top of the deal price. The creator receives the full price.',
  creator_pays_fee: 'The business pays the deal price. The fee is deducted from the creator payout.',
  split_fee: 'The fee is shared between business and creator using the business share below.',
  platform_absorbs_fee: 'No fee is charged to either side.',
};

export function QuoteBreakdown({ quote }: { quote: FeeQuote }) {
  const rows: [string, ReactNode, string?][] = [
    ['Deal price', money(quote.dealPrice)],
    [`Business fee (${bps(quote.commissionBps)} commission)`, money(quote.businessFeeGross)],
  ];
  if (quote.businessFeeDiscount) rows.push(['Business fee waived (promotion)', `− ${money(quote.businessFeeDiscount)}`]);
  if (quote.tax) rows.push([`${quote.tax.label} (${bps(quote.tax.rateBps)}) on platform fee`, money(quote.tax.amount)]);
  rows.push(['Business pays', money(quote.businessTotal), 'strong']);
  rows.push(['Creator fee', money(quote.creatorFeeGross)]);
  if (quote.creatorFeeDiscount) rows.push(['Creator fee waived (promotion)', `− ${money(quote.creatorFeeDiscount)}`]);
  rows.push(['Creator receives', money(quote.creatorPayout), 'strong']);
  rows.push(['Platform revenue', money(quote.platformRevenue)]);
  return (
    <div>
      <table className="w-full text-[13px]">
        <tbody>
          {rows.map(([k, v, s]) => (
            <tr key={k} className={s ? 'border-t border-line font-semibold text-navy-900' : ''}>
              <td className="py-1 pe-3 text-muted">{s ? <span className="text-navy-900">{k}</span> : k}</td>
              <td className="py-1 text-end tabular-nums">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[12px] text-muted">
        Fee mode: {humanize(quote.feeMode)}. {FEE_MODE_ADMIN_COPY[quote.feeMode]}
      </p>
    </div>
  );
}
