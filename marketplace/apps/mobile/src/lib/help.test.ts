import { describe, expect, it } from 'vitest';
import { articleBlocks, categoryLabel } from './help';

describe('articleBlocks', () => {
  it('splits paragraphs, headings and lists', () => {
    const blocks = articleBlocks('## When you pay\n\nPayment is held until\nthe post is live.\n\n- Approve content\n- Confirm the post');
    expect(blocks).toEqual([
      { kind: 'h', text: 'When you pay' },
      { kind: 'p', text: 'Payment is held until the post is live.' },
      { kind: 'list', items: ['Approve content', 'Confirm the post'] },
    ]);
  });
});

describe('categoryLabel', () => {
  it('labels known categories and passes through unknown ones', () => {
    expect(categoryLabel('payouts')).toBe('Payouts');
    expect(categoryLabel('privacy')).toBe('My personal data');
    expect(categoryLabel('mystery')).toBe('mystery');
  });
});
