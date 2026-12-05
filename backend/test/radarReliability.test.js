import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextCycleDelayMs, quotaPauseMs } from '../services/autoRadarService.js';
import { broaderSearchQuery, simplifySearchQuery } from '../services/freeSearchService.js';
import { DEFAULT_SEMANTIC_DUP_THRESHOLD, selectSemanticallyUnique } from '../services/ideaDedupeService.js';
import {
  createCircuitBreaker,
  isOutageError,
  listingToPosts,
  redditTimeFilter,
} from '../services/redditSourceService.js';

describe('search query building', () => {
  it('drops filler words so the query keeps the meaningful terms', () => {
    assert.equal(simplifySearchQuery('Inventory reconciliation for bike shops'), 'Inventory reconciliation bike');
    assert.equal(simplifySearchQuery('invoice follow up'), 'invoice follow up');
    assert.equal(simplifySearchQuery('the'), 'the');
  });

  it('offers a broader two-word fallback only for long niches', () => {
    assert.equal(broaderSearchQuery('studio instructor payroll'), 'instructor payroll');
    assert.equal(broaderSearchQuery('Inventory reconciliation for bike shops'), 'bike shops');
    assert.equal(broaderSearchQuery('bank reconciliation'), null);
    assert.equal(broaderSearchQuery(''), null);
  });
});

describe('semantic duplicate threshold', () => {
  it('keeps unrelated ideas that share the same sentence shape (~0.9 similar)', () => {
    // Two unit vectors with cosine 0.9 — typical for unrelated ideas in the vault.
    const a = [1, 0];
    const b = [0.9, Math.sqrt(1 - 0.81)];
    const { keepIndexes } = selectSemanticallyUnique([a], [b], DEFAULT_SEMANTIC_DUP_THRESHOLD);
    assert.deepEqual(keepIndexes, [0]);
  });

  it('still drops a near-rewrite (~0.97 similar)', () => {
    const a = [1, 0];
    const b = [0.97, Math.sqrt(1 - 0.97 ** 2)];
    const { duplicateIndexes } = selectSemanticallyUnique([a], [b], DEFAULT_SEMANTIC_DUP_THRESHOLD);
    assert.deepEqual(duplicateIndexes, [0]);
  });
});

describe('continuous Auto-Radar pacing', () => {
  it('uses the cooldown when the last cycle did not fail', () => {
    assert.equal(nextCycleDelayMs(0, 60_000), 60_000);
    assert.equal(nextCycleDelayMs(0, 0), 0);
  });

  it('backs off exponentially after errors, capped at 15 minutes', () => {
    assert.equal(nextCycleDelayMs(1, 60_000), 120_000);
    assert.equal(nextCycleDelayMs(2, 60_000), 240_000);
    assert.equal(nextCycleDelayMs(10, 60_000), 15 * 60 * 1000);
    // A zero cooldown still waits at least 30s × 2^n after errors.
    assert.equal(nextCycleDelayMs(1, 0), 60_000);
  });
});

describe('Reddit source helpers', () => {
  it('opens the circuit breaker for the cooldown, then closes it', () => {
    let now = 1000;
    const breaker = createCircuitBreaker({ cooldownMs: 500, now: () => now });
    assert.equal(breaker.isOpen(), false);
    breaker.trip('timed out');
    assert.equal(breaker.isOpen(), true);
    assert.equal(breaker.reason(), 'timed out');
    now = 1499;
    assert.equal(breaker.isOpen(), true);
    now = 1500;
    assert.equal(breaker.isOpen(), false);
  });

  it('treats timeouts, 5xx and 429 as outages but not 4xx or aborts', () => {
    assert.equal(isOutageError(Object.assign(new Error('x'), { name: 'TimeoutError' })), true);
    assert.equal(isOutageError(Object.assign(new Error('HTTP 503'), { status: 503 })), true);
    assert.equal(isOutageError(Object.assign(new Error('HTTP 429'), { status: 429 })), true);
    assert.equal(isOutageError(Object.assign(new Error('HTTP 404'), { status: 404 })), false);
    assert.equal(isOutageError(Object.assign(new Error('stop'), { name: 'AbortError' })), false);
  });

  it('maps the recency window to a Reddit time filter', () => {
    const now = Date.UTC(2026, 11, 4);
    const daysAgo = (d) => Math.floor((now - d * 86400_000) / 1000);
    assert.equal(redditTimeFilter(daysAgo(20), now), 'month');
    assert.equal(redditTimeFilter(daysAgo(300), now), 'year');
    assert.equal(redditTimeFilter(daysAgo(730), now), 'all');
    assert.equal(redditTimeFilter(0, now), 'all');
  });

  it('flattens a Reddit listing into posts and ignores non-posts', () => {
    const listing = {
      data: {
        children: [
          { kind: 't3', data: { id: 'a1', title: 'Is there a tool for this?' } },
          { kind: 't1', data: { id: 'c1', body: 'a comment' } },
          { kind: 't3' },
        ],
      },
    };
    assert.deepEqual(
      listingToPosts(listing).map((p) => p.id),
      ['a1']
    );
    assert.deepEqual(listingToPosts(null), []);
  });
});

describe('AI quota pause', () => {
  const quotaErr = (message) => Object.assign(new Error(message), { status: 429 });

  it('waits for the reset time the provider reports', () => {
    assert.equal(quotaPauseMs(quotaErr('Quota exceeded... Please retry in 21m8.867561637s.')), 1268868);
    assert.equal(quotaPauseMs(new Error('Individual quota reached. Resets in 2h30m0s.')), 9_000_000);
  });

  it('clamps to 5 minutes – 6 hours and defaults to 1 hour', () => {
    assert.equal(quotaPauseMs(quotaErr('retry in 10s')), 5 * 60 * 1000);
    assert.equal(quotaPauseMs(new Error('Individual quota reached. Resets in 70h26m18s.')), 6 * 60 * 60 * 1000);
    assert.equal(quotaPauseMs(quotaErr('RESOURCE_EXHAUSTED')), 60 * 60 * 1000);
  });

  it('ignores errors that are not about quota', () => {
    assert.equal(quotaPauseMs(new Error('fetch failed')), null);
    assert.equal(quotaPauseMs(Object.assign(new Error('HTTP 503'), { status: 503 })), null);
    assert.equal(quotaPauseMs(null), null);
  });
});
