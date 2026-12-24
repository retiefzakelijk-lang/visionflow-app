import { describe, expect, it } from 'vitest';
import { isCommonPassword, passwordSchema } from '../src';

describe('password blocklist', () => {
  it.each(['Password1234', 'P@ssw0rd2026', 'qwerty123456', '123456789012', 'Zinfluence2027', 'aaaaaaaaaa1', 'abcabcabcabc1', 'abcdefghijk1', '1q2w3e4r5t', 'Password1234567', 'P@ssw0rd2026!!!!'])(
    'blocks %s',
    (p) => expect(isCommonPassword(p)).toBe(true),
  );
  it.each(['correct-horse-42', 'orange-lantern-77-river', 'Tulip9 harbour mango', 'kv7-Delta-sandstone'])('allows %s', (p) =>
    expect(isCommonPassword(p)).toBe(false),
  );
  it('is enforced by the schema with a clear message', () => {
    const bad = passwordSchema.safeParse('Password1234567890');
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.some((i) => /too common/.test(i.message))).toBe(true);
    // Shorter than 15 characters is refused for length first.
    expect(passwordSchema.safeParse('Password1234').success).toBe(false);
    expect(passwordSchema.safeParse('orange-lantern-77-river').success).toBe(true);
  });
  it('follows NIST length rules: 15 or more, no letter-and-number rule, spaces allowed', () => {
    expect(passwordSchema.safeParse('orange lantern river').success).toBe(true);
    expect(passwordSchema.safeParse('onlylettersinhere').success).toBe(true);
    expect(passwordSchema.safeParse('Tulip9-harbour').success).toBe(false); // 14 characters
    expect(passwordSchema.safeParse('x'.repeat(129)).success).toBe(false);
  });
});
