import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isRelevantToNiche,
  nicheTokens,
  scorePainSignal,
  selectBalancedSnippets,
} from '../services/freeSearchService.js';
import { extractIdeasFromCliPayload, extractStructuredFromCliPayload } from '../services/antigravityCliService.js';
import { isRetryableError, withRetry } from '../services/webFetchUtils.js';

describe('relevance filter', () => {
  it('builds tokens without stop words and with naive singulars', () => {
    assert.deepEqual(nicheTokens('Dental billing software'), ['dental', 'billing']);
    assert.deepEqual(nicheTokens('HVAC estimates'), ['hvac', 'estimate']);
  });

  it('requires the niche to be mentioned with word-start boundaries', () => {
    assert.equal(isRelevantToNiche('Our dental office billing is a mess', 'dental billing'), true);
    assert.equal(isRelevantToNiche('My cat ate my homework', 'dental billing'), false);
    assert.equal(isRelevantToNiche('HVAC estimates take too long', 'HVAC estimate'), true);
    assert.equal(isRelevantToNiche('I hit a JavaScript syntax error', 'tax'), false);
    assert.equal(isRelevantToNiche('anything', 'the app'), true);
  });
});

describe('scorePainSignal', () => {
  it('scores complaints above marketing copy', () => {
    const complaint = scorePainSignal(
      'I hate doing this manually in a spreadsheet, wasting 5 hours a week. Is there a tool?'
    );
    const marketing = scorePainSignal('Our software has great pricing and solves every pain.');
    assert.ok(complaint > marketing);
  });
});

describe('selectBalancedSnippets', () => {
  it('keeps platform diversity before filling by score', () => {
    const items = [
      ...Array.from({ length: 10 }, (_, i) => ({
        url: `https://reddit.com/${i}`,
        platform: 'Reddit',
        painScore: 20 - i,
      })),
      { url: 'https://news.ycombinator.com/item?id=1', platform: 'Hacker News', painScore: 1 },
    ];
    const { selected, platformCounts } = selectBalancedSnippets(items, 4);
    assert.equal(selected.length, 4);
    assert.equal(platformCounts['Hacker News'], 1);
  });
});

describe('CLI payload parsing', () => {
  it('reads structured_output', () => {
    assert.deepEqual(extractIdeasFromCliPayload({ structured_output: { ideas: [{ a: 1 }] } }), [{ a: 1 }]);
  });

  it('reads fenced JSON from response text', () => {
    const payload = { response: '```json\n{"ideas":[{"a":2}]}\n```' };
    assert.deepEqual(extractIdeasFromCliPayload(payload), [{ a: 2 }]);
  });

  it('reads the last JSON line after chatter', () => {
    const payload = { response: 'Thinking...\n{"ideas":[{"a":3}]}' };
    assert.deepEqual(extractIdeasFromCliPayload(payload), [{ a: 3 }]);
  });

  it('returns null when nothing matches', () => {
    assert.equal(extractIdeasFromCliPayload({ response: 'no json here' }), null);
    assert.equal(
      extractStructuredFromCliPayload({ response: '{"x":1}' }, (c) => (c?.niche ? c : null)),
      null
    );
  });
});

describe('withRetry', () => {
  it('retries transient errors then succeeds', async () => {
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls += 1;
        if (calls < 3) {
          const e = new Error('HTTP 503');
          e.status = 503;
          throw e;
        }
        return 'ok';
      },
      { retries: 3, baseDelayMs: 1 }
    );
    assert.equal(result, 'ok');
    assert.equal(calls, 3);
  });

  it('does not retry client errors', async () => {
    let calls = 0;
    await assert.rejects(
      withRetry(
        async () => {
          calls += 1;
          const e = new Error('HTTP 400');
          e.status = 400;
          throw e;
        },
        { retries: 3, baseDelayMs: 1 }
      )
    );
    assert.equal(calls, 1);
  });

  it('classifies errors', () => {
    assert.equal(isRetryableError({ status: 429 }), true);
    assert.equal(isRetryableError({ status: 404 }), false);
    assert.equal(isRetryableError({ name: 'AbortError', status: 503 }), false);
  });
});
