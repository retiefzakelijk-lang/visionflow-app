import { describe, expect, it } from 'vitest';
import { emptyOfferForm, splitTags, termsFromOfferForm } from './offerForm';

describe('splitTags', () => {
  it('normalises handles and hashtags', () => {
    expect(splitTags('@palmandbean, @@dubai  food', '@')).toEqual(['palmandbean', 'dubai', 'food']);
    expect(splitTags('#ad #dxb,brunch', '#')).toEqual(['ad', 'dxb', 'brunch']);
  });
});

describe('termsFromOfferForm', () => {
  it('converts AED input into integer fils', () => {
    const r = termsFromOfferForm({ ...emptyOfferForm(), price: '1,250.50', usageRights: 'Organic reposts on business channels' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.terms.price).toBe(125050);
  });

  it('reports field errors instead of guessing', () => {
    const r = termsFromOfferForm({ ...emptyOfferForm(), price: '12.345', quantity: 'two' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.price).toBeTruthy();
      expect(r.errors.quantity).toBe('Enter a whole number');
    }
  });
});
