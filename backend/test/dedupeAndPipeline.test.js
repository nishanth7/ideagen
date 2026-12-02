import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cosineSimilarity,
  filterDuplicateIdeas,
  filterSoloQualityIdeas,
  selectSemanticallyUnique,
} from '../services/ideaDedupeService.js';
import { applyVerificationVerdicts, combineUsage } from '../services/ideaPipelineService.js';

const idea = (problemSummary, proposedMicroSaaS, sourceUrls = ['https://a.com/1'], scorecard = {}) => ({
  problemSummary,
  proposedMicroSaaS,
  sourceUrls,
  validationScorecard: { soloBuildability: 7, totalScore: 35, ...scorecard },
});

describe('filterDuplicateIdeas', () => {
  it('drops near-identical wording against existing ideas', () => {
    const existing = [idea('Landlords chase tenants for rent reminders manually', 'Rent reminder SMS app')];
    const { uniqueIdeas, skippedCount } = filterDuplicateIdeas(
      [
        idea('Landlords chase tenants for rent reminders manually every month', 'Rent reminder SMS app', [
          'https://b.com',
        ]),
      ],
      existing
    );
    assert.equal(uniqueIdeas.length, 0);
    assert.equal(skippedCount, 1);
  });

  it('keeps clearly different ideas', () => {
    const { uniqueIdeas } = filterDuplicateIdeas(
      [idea('Bakeries lose catering quote requests in Instagram DMs', 'Catering quote form', ['https://c.com'])],
      [idea('Landlords chase tenants for rent reminders', 'Rent reminder SMS app')]
    );
    assert.equal(uniqueIdeas.length, 1);
  });
});

describe('semantic dedupe helpers', () => {
  it('cosineSimilarity basics', () => {
    assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
    assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
    assert.equal(cosineSimilarity([], [1]), 0);
  });

  it('rejects candidates close to existing ideas or to earlier candidates', () => {
    const { keepIndexes, duplicateIndexes } = selectSemanticallyUnique(
      [
        [1, 0, 0],
        [0.99, 0.05, 0],
        [0, 1, 0],
        [0, 0.02, 1],
      ],
      [[0, 0, 1]],
      0.9
    );
    assert.deepEqual(keepIndexes, [0, 2]);
    assert.deepEqual(duplicateIndexes, [1, 3]);
  });
});

describe('filterSoloQualityIdeas', () => {
  it('filters low buildability and low totals', () => {
    const { qualityIdeas, filteredLowQuality } = filterSoloQualityIdeas(
      [
        idea('a', 'b', [], { soloBuildability: 3, totalScore: 40 }),
        idea('c', 'd', [], { soloBuildability: 8, totalScore: 20 }),
        idea('e', 'f', [], { soloBuildability: 8, totalScore: 34 }),
      ],
      { minSoloBuildability: 5, minTotalScore: 26 }
    );
    assert.equal(qualityIdeas.length, 1);
    assert.equal(filteredLowQuality, 2);
  });
});

describe('applyVerificationVerdicts', () => {
  it('drops unsupported, marks supported, keeps missing as unchecked', () => {
    const ideas = [idea('a', 'b'), idea('c', 'd'), idea('e', 'f')];
    const { ideas: kept, rejected } = applyVerificationVerdicts(ideas, [
      { supported: true, confidence: 8, reason: 'ok' },
      { supported: false, confidence: 9, reason: 'marketing post' },
      null,
    ]);
    assert.equal(rejected, 1);
    assert.equal(kept.length, 2);
    assert.equal(kept[0].verification.status, 'supported');
    assert.equal(kept[1].verification.status, 'unchecked');
  });
});

describe('combineUsage', () => {
  it('sums token counts and tolerates nulls', () => {
    const total = combineUsage({ provider: 'gemini', promptTokens: 10, outputTokens: 5, totalTokens: 15 }, null, {
      provider: 'gemini',
      promptTokens: 1,
      outputTokens: 2,
      totalTokens: 3,
    });
    assert.equal(total.totalTokens, 18);
    assert.equal(total.promptTokens, 11);
    assert.equal(combineUsage(null, undefined), null);
  });
});
