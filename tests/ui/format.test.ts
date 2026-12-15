import { describe, expect, it } from 'vitest';
import { formatCoins } from '../../src/ui/dom';

describe('formatCoins', () => {
  it('rounds fractional run coins down and groups thousands the Indonesian way', () => {
    expect(formatCoins(0.875)).toBe('0');
    expect(formatCoins(12.5)).toBe('12');
    expect(formatCoins(1234)).toBe('1.234');
    expect(formatCoins(1_000_000)).toBe('1.000.000');
  });
});
