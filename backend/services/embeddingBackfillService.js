import { embedTexts } from './aiProviderService.js';
import { EMBEDDING_TEXT_VERSION, ideaEmbeddingText } from './ideaDedupeService.js';

/** Small batches, each saved on its own, so hitting the provider's quota never loses finished work. */
const BATCH_SIZE = 25;

/**
 * Embed saved or deleted ideas whose vector is missing or was built from an older
 * text format, newest first, at most `limit` per call. The free Gemini tier allows
 * 100 embeddings a minute, so callers keep `limit` well under that and the rest is
 * picked up next time. A provider failure stops the run but is not thrown.
 * @returns {Promise<number>} how many ideas were refreshed
 */
export async function backfillEmbeddings(Model, { limit = BATCH_SIZE, signal, embed = embedTexts } = {}) {
  const missing = await Model.find({
    embeddingVersion: { $ne: EMBEDDING_TEXT_VERSION },
    problemSummary: { $nin: ['', null] },
  })
    .sort({ createdAt: -1 })
    .limit(limit)
    .select('problemSummary proposedMicroSaaS')
    .lean();

  let refreshed = 0;
  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const batch = missing.slice(i, i + BATCH_SIZE);
    try {
      const vectors = await embed(batch.map(ideaEmbeddingText), { signal });
      await Model.bulkWrite(
        batch.map((idea, j) => ({
          updateOne: {
            filter: { _id: idea._id },
            update: { $set: { embedding: vectors[j], embeddingVersion: EMBEDDING_TEXT_VERSION } },
          },
        }))
      );
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      const reason = /429|RESOURCE_EXHAUSTED/.test(String(err?.message)) ? 'quota reached' : err?.message || err;
      console.warn(`[embeddings] refreshed ${refreshed} of ${missing.length}, rest will be retried later: ${reason}`);
      break;
    }
    refreshed += batch.length;
  }
  return refreshed;
}
