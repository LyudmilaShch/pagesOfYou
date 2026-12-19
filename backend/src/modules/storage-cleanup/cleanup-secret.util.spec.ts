import { cleanupSecretMatches } from './cleanup-secret.util';

describe('cleanup secret', () => {
  it('accepts only an exact match and stays closed when the env secret is missing', () => {
    expect(cleanupSecretMatches('same-secret', 'same-secret')).toBe(true);
    expect(cleanupSecretMatches('same-secret', 'other-secret')).toBe(false);
    expect(cleanupSecretMatches('short', 'longer-secret')).toBe(false);
    expect(cleanupSecretMatches(undefined, 'same-secret')).toBe(false);
    expect(cleanupSecretMatches('same-secret', undefined)).toBe(false);
    expect(cleanupSecretMatches('', 'same-secret')).toBe(false);
  });
});
