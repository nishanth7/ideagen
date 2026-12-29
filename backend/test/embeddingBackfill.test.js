import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backfillEmbeddings } from '../services/embeddingBackfillService.js';

function fakeModel(count) {
  const docs = Array.from({ length: count }, (_, i) => ({ _id: i, problemSummary: `p${i}`, proposedMicroSaaS: 's' }));
  const saved = [];
  let max = Infinity;
  const query = {
    sort: () => query,
    limit: (n) => ((max = n), query),
    select: () => query,
    lean: async () => docs.slice(0, max),
  };
  return { saved, find: () => query, bulkWrite: async (ops) => saved.push(...ops.map((o) => o.updateOne.filter._id)) };
}
const vectorsFor = (texts) => texts.map(() => [1, 0]);

describe('backfillEmbeddings', () => {
  it('stops at the limit and works in small batches', async () => {
    const model = fakeModel(171);
    const sizes = [];
    const embed = async (texts) => (sizes.push(texts.length), vectorsFor(texts));
    assert.equal(await backfillEmbeddings(model, { limit: 60, embed }), 60);
    assert.equal(model.saved.length, 60);
    assert.ok(Math.max(...sizes) <= 25);
  });

  it('keeps finished batches when the quota runs out, without throwing', async () => {
    const model = fakeModel(60);
    let calls = 0;
    const embed = async (texts) => {
      if (++calls === 2) throw new Error('429 RESOURCE_EXHAUSTED');
      return vectorsFor(texts);
    };
    assert.equal(await backfillEmbeddings(model, { limit: 60, embed }), 25);
    assert.equal(model.saved.length, 25);
  });

  it('passes a cancelled scan on', async () => {
    const embed = async () => {
      throw Object.assign(new Error('stopped'), { name: 'AbortError' });
    };
    await assert.rejects(backfillEmbeddings(fakeModel(5), { embed }), { name: 'AbortError' });
  });
});
