import { describe, expect, it } from 'vitest';
import { formatIsoTyping, validateIsoDate } from './dates';

const now = new Date('2026-12-17T10:00:00Z');

describe('formatIsoTyping', () => {
  it('adds dashes as digits are typed and drops other characters', () => {
    expect(formatIsoTyping('2027')).toBe('2027');
    expect(formatIsoTyping('202706')).toBe('2027-06');
    expect(formatIsoTyping('2027/06/30')).toBe('2027-06-30');
    expect(formatIsoTyping('20270630999')).toBe('2027-06-30');
  });
});

describe('validateIsoDate', () => {
  it('accepts empty and incomplete input while typing', () => {
    expect(validateIsoDate('', 'future', true, now)).toBe('');
    expect(validateIsoDate('2027-0', 'future', false, now)).toBe('');
  });
  it('rejects impossible dates and wrong format at the end', () => {
    expect(validateIsoDate('2027-02-31', 'any', true, now)).toBe('This date does not exist');
    expect(validateIsoDate('2027-6-3', 'any', true, now)).toContain('year, month, day');
  });
  it('checks expiry dates are in the future', () => {
    expect(validateIsoDate('2026-12-16', 'future', true, now)).toContain('in the past');
    expect(validateIsoDate('2026-12-17', 'future', true, now)).toBe('');
  });
  it('checks the minimum age', () => {
    expect(validateIsoDate('2010-01-01', { minAge: 18 }, true, now)).toBe('You must be 18 or older');
    expect(validateIsoDate('2008-12-17', { minAge: 18 }, true, now)).toBe('');
    expect(validateIsoDate('1800-01-01', { minAge: 18 }, true, now)).toBe('Check the year of birth');
  });
});
