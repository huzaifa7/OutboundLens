import { expect, it } from 'vitest';

// T041 G4 probe: fails on purpose so ci-required fails. This PR is closed without merging.
it('fails on purpose (T041 G4)', () => {
  expect(1).toBe(2);
});
