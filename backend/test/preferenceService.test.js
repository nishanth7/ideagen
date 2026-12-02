import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPreferenceGuidance,
  buildProfileFromData,
  centroid,
  computePersonalFit,
  pickVerticalWithPreferences,
} from '../services/preferenceService.js';

const NOW = Date.parse('2026-06-01T00:00:00Z');

const idea = (industry, scores = {}, extra = {}) => ({
  industry,
  niche: industry,
  problemSummary: `${industry} problem`,
  proposedMicroSaaS: `${industry} tool`,
  validationScorecard: {
    painFrequency: 6,
    workaroundProof: 6,
    competitorWeakness: 6,
    soloBuildability: 6,
    evidenceScore: 6,
    ...scores,
  },
  willingnessToPayScore: 6,
  ...extra,
});

const rejected = (industry, reason, extra = {}) => ({
  ...idea(industry),
  reason,
  createdAt: new Date(NOW).toISOString(),
  ...extra,
});

describe('centroid', () => {
  it('returns null for no vectors and a unit vector otherwise', () => {
    assert.equal(centroid([]), null);
    assert.equal(centroid([null, []]), null);
    const c = centroid([
      [2, 0],
      [0, 3],
    ]);
    assert.ok(Math.abs(Math.hypot(...c) - 1) < 1e-9);
    assert.ok(Math.abs(c[0] - c[1]) < 1e-9);
  });

  it('skips vectors with a different dimension', () => {
    const c = centroid([
      [1, 0],
      [1, 0, 0],
    ]);
    assert.deepEqual(c, [1, 0]);
  });
});

describe('buildProfileFromData', () => {
  it('stays inactive until enough labels exist', () => {
    const p = buildProfileFromData({ starred: [idea('Legal')], rejected: [], events: [], now: NOW });
    assert.equal(p.active, false);
    assert.equal(p.labels.positives, 1);
    assert.equal(p.labels.minNeeded, 3);
  });

  it('learns liked and disliked markets from stars and deletes', () => {
    const p = buildProfileFromData({
      starred: [idea('Legal'), idea('Legal')],
      rejected: [rejected('Gaming', 'not_my_market')],
      events: [],
      now: NOW,
    });
    assert.equal(p.active, true);
    assert.deepEqual(
      p.likedMarkets.map((m) => m.label),
      ['Legal']
    );
    assert.deepEqual(
      p.dislikedMarkets.map((m) => m.label),
      ['Gaming']
    );
    assert.ok(p.rules.some((r) => r.includes('Gaming')));
  });

  it('counts delete reasons and adapts the quality gate', () => {
    const p = buildProfileFromData({
      starred: [],
      rejected: [
        rejected('A', 'too_complex'),
        rejected('B', 'too_complex'),
        rejected('C', 'weak_evidence'),
        rejected('D', 'weak_evidence'),
      ],
      events: [],
      now: NOW,
    });
    assert.equal(p.reasonCounts.too_complex, 2);
    assert.equal(p.adapt.minSolo, 6);
    assert.equal(p.adapt.minEvidence, 4);
    assert.ok(p.rules.some((r) => r.includes('very simple')));
  });

  it('decays old events and tracks custom searches', () => {
    const old = new Date(NOW - 365 * 86_400_000).toISOString();
    const fresh = new Date(NOW).toISOString();
    const p = buildProfileFromData({
      starred: [],
      rejected: [],
      events: [
        { type: 'scan', niche: 'Dental clinics', createdAt: fresh },
        { type: 'scan', niche: 'dental clinics', createdAt: fresh },
        { type: 'scan', niche: 'Florists', createdAt: old },
      ],
      now: NOW,
    });
    assert.equal(p.recentSearches[0].count, 2);
    const dental = p.markets.find((m) => m.label.toLowerCase() === 'dental clinics');
    const florists = p.markets.find((m) => m.label === 'Florists');
    assert.equal(dental.score, 2);
    assert.ok(florists.score < 0.1);
  });

  it('finds score dimensions that separate liked from disliked ideas', () => {
    const p = buildProfileFromData({
      starred: [idea('A', { soloBuildability: 9 }), idea('B', { soloBuildability: 9 })],
      rejected: [
        { ...rejected('C', 'too_complex'), validationScorecard: { soloBuildability: 3 } },
        { ...rejected('D', 'too_complex'), validationScorecard: { soloBuildability: 3 } },
      ],
      events: [],
      now: NOW,
    });
    assert.equal(p.dimensionPreferences.soloBuildability, 6);
    assert.ok(p.rules.some((r) => r.includes('easy solo builds')));
  });
});

describe('computePersonalFit', () => {
  const profile = buildProfileFromData({
    starred: [idea('Legal', {}, { embedding: [1, 0, 0] }), idea('Legal', {}, { embedding: [0.9, 0.1, 0] })],
    rejected: [rejected('Gaming', 'not_my_market', { embedding: [0, 0, 1] })],
    events: [],
    now: NOW,
  });

  it('returns null fit when the profile is inactive', () => {
    const inactive = buildProfileFromData({ starred: [], rejected: [], events: [], now: NOW });
    assert.deepEqual(computePersonalFit(idea('Legal'), [1, 0, 0], inactive), { fit: null, reasons: [] });
  });

  it('ranks ideas like starred ones above ideas like deleted ones', () => {
    const liked = computePersonalFit(idea('Legal'), [1, 0, 0], profile);
    const disliked = computePersonalFit(idea('Gaming'), [0, 0, 1], profile);
    assert.ok(liked.fit > 50, `liked fit ${liked.fit}`);
    assert.ok(disliked.fit < 50, `disliked fit ${disliked.fit}`);
    assert.ok(liked.reasons.some((r) => r.includes('Legal')));
    assert.ok(disliked.reasons.some((r) => r.includes('Gaming')));
  });

  it('stays within 0..100 and works without embeddings', () => {
    const r = computePersonalFit(idea('Legal'), null, profile);
    assert.ok(r.fit >= 0 && r.fit <= 100);
  });
});

describe('buildPreferenceGuidance', () => {
  it('is empty with no feedback at all', () => {
    const p = buildProfileFromData({ starred: [], rejected: [], events: [], now: NOW });
    assert.equal(buildPreferenceGuidance(p), '');
  });

  it('lists liked examples, deleted examples with reasons, and rules', () => {
    const p = buildProfileFromData({
      starred: [idea('Legal')],
      rejected: [rejected('Gaming', 'not_my_market'), rejected('Gaming', 'not_my_market')],
      events: [],
      now: NOW,
    });
    const text = buildPreferenceGuidance(p);
    assert.match(text, /starred/);
    assert.match(text, /Legal problem/);
    assert.match(text, /reason: Not my market/);
    assert.match(text, /Avoid markets/);
  });
});

describe('pickVerticalWithPreferences', () => {
  const candidates = [{ industry: 'Legal' }, { industry: 'Gaming' }, { industry: 'Retail' }];
  const profile = buildProfileFromData({
    starred: [idea('Legal'), idea('Legal')],
    rejected: [rejected('Gaming', 'not_my_market')],
    events: [],
    now: NOW,
  });

  it('returns null for an empty list', () => {
    assert.equal(pickVerticalWithPreferences([], profile), null);
  });

  it('never picks a disliked market outside exploration', () => {
    for (let i = 0; i < 50; i++) {
      const seq = [0.9, i / 50];
      let k = 0;
      const pick = pickVerticalWithPreferences(candidates, profile, () => seq[k++ % seq.length]);
      assert.notEqual(pick.industry, 'Gaming');
    }
  });

  it('favours liked markets', () => {
    let legal = 0;
    let seed = 1;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 400; i++) {
      if (pickVerticalWithPreferences(candidates, profile, rand).industry === 'Legal') legal += 1;
    }
    assert.ok(legal > 200, `Legal picked ${legal}/400`);
  });
});
