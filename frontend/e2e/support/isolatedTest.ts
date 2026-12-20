import { test as base } from '@playwright/test';
import { nextSyntheticClientIp } from './e2eHelpers';

// Independent journeys must not consume one another's per-client auth quota.
// Give the page and its API fixture the same default client identity.
export const test = base.extend({
  extraHTTPHeaders: async ({ baseURL }, provideHeaders) => {
    if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') {
      throw new Error('Run with the local Phase 2 test harness.');
    }
    await provideHeaders({ 'x-forwarded-for': nextSyntheticClientIp() });
  },
});

export { expect } from '@playwright/test';
