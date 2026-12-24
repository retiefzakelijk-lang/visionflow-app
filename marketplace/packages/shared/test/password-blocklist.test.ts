import { describe, expect, it } from 'vitest';
import { isCommonPassword, passwordSchema } from '../src';

describe('password blocklist', () => {
  it.each(['Password1234', 'P@ssw0rd2026', 'qwerty123456', '123456789012', 'Zinfluence2027', 'aaaaaaaaaa1', 'abcabcabcabc1', 'abcdefghijk1', '1q2w3e4r5t'])(
    'blocks %s',
    (p) => expect(isCommonPassword(p)).toBe(true),
  );
  it.each(['correct-horse-42', 'orange-lantern-77-river', 'Tulip9 harbour mango', 'kv7-Delta-sandstone'])('allows %s', (p) =>
    expect(isCommonPassword(p)).toBe(false),
  );
  it('is enforced by the schema with a clear message', () => {
    const bad = passwordSchema.safeParse('Password1234');
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toMatch(/too common/);
    expect(passwordSchema.safeParse('orange-lantern-77-river').success).toBe(true);
  });
});
