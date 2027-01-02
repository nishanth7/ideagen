import { setMaxListeners } from 'node:events';
import { Router } from 'express';
import mongoose from 'mongoose';
import { Idea } from '../models/Idea.js';
import { OneLinerIdea } from '../models/OneLinerIdea.js';
import { TavilyResult } from '../models/TavilyResult.js';
import { UsageStat } from '../models/UsageStat.js';
import { getTavilyAccountUsage } from '../services/tavilyService.js';
import {
  getSearchEngineCapabilities,
  saveSearchResults,
  searchPainPointsWithEngine,
} from '../services/searchProviderService.js';
import {
  distillOneLinerIdeasWithProvider,
  extractIdeasWithProvider,
  getProviderCapabilities,
  researchCompetitorsWithProvider,
} from '../services/aiProviderService.js';
import { findMoreEvidence } from '../services/evidenceSearchService.js';
import { gatherLiveCompetitorSignals, verifyCompetitorProducts } from '../services/competitorResearchService.js';
import {
  combineUsage,
  describeFilterStats,
  enrichIdeasWithCompetitors,
  finalizeExtractedIdeas,
  loadRecentIdeasForDedupe,
} from '../services/ideaPipelineService.js';
import {
  buildPreferenceGuidance,
  getPreferenceSummary,
  loadPreferenceProfile,
  recomputeAllPersonalFit,
  recordFeedback,
  rememberRejectedIdeas,
  resetLearning,
} from '../services/preferenceService.js';
import { broadMarketFilter } from '../services/marketReachService.js';
import { withNicheScore } from '../services/nicheScoreService.js';
import { DELETE_REASONS } from '../models/FeedbackEvent.js';
import {
  getAutoRadarHistory,
  getAutoRadarStatus,
  runAutoRadarCycle,
  updateAutoRadarConfig,
} from '../services/autoRadarService.js';

const router = Router();

async function recordUsage({ tavilyCredits = 0, geminiUsage = null, completedScan = false }) {
  const inc = {};
  if (tavilyCredits > 0) {
    inc.tavilyCreditsTotal = tavilyCredits;
  }
  if (geminiUsage) {
    inc.geminiPromptTokensTotal = geminiUsage.promptTokens || 0;
    inc.geminiOutputTokensTotal = geminiUsage.outputTokens || 0;
    inc.geminiTotalTokensTotal = geminiUsage.totalTokens || 0;
  }
  if (completedScan) {
    inc.totalScans = 1;
  }

  if (Object.keys(inc).length === 0) {
    return getOrCreateUsageStat();
  }

  return UsageStat.findOneAndUpdate(
    { key: 'global' },
    {
      $inc: inc,
      $set: { updatedAt: new Date() },
      $setOnInsert: { key: 'global' },
    },
    { new: true, upsert: true }
  ).lean();
}

async function getOrCreateUsageStat() {
  return UsageStat.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global' } },
    { new: true, upsert: true }
  ).lean();
}

async function buildUsageSummary() {
  const [tracked, tavilyAccount] = await Promise.all([getOrCreateUsageStat(), getTavilyAccountUsage()]);

  return {
    tracked: {
      tavilyCreditsTotal: tracked?.tavilyCreditsTotal ?? 0,
      geminiPromptTokensTotal: tracked?.geminiPromptTokensTotal ?? 0,
      geminiOutputTokensTotal: tracked?.geminiOutputTokensTotal ?? 0,
      geminiTotalTokensTotal: tracked?.geminiTotalTokensTotal ?? 0,
      totalScans: tracked?.totalScans ?? 0,
    },
    tavilyAccount,
    providers: getProviderCapabilities(),
    searchEngines: getSearchEngineCapabilities(),
  };
}

function sendSse(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * Run a long task as an SSE stream: `emit` sends progress, the returned value is sent as
 * "complete", failures as "error". The task is aborted when the client disconnects.
 */
async function streamSse(res, fallbackError, task) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const controller = new AbortController();
  // Many searches listen to this one signal; that is not a leak.
  setMaxListeners(0, controller.signal);
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  // Keep proxies from closing the stream during long AI calls.
  const heartbeat = setInterval(() => {
    if (!res.writableEnded && !res.destroyed) res.write(': keep-alive\n\n');
  }, 15000);

  try {
    const payload = await task({ emit: (event, data) => sendSse(res, event, data), signal: controller.signal });
    if (!controller.signal.aborted) sendSse(res, 'complete', payload);
  } catch (err) {
    if (err?.name !== 'AbortError' && !controller.signal.aborted) {
      console.error('[PainPoint Radar Stream Error]', err?.message || err);
      sendSse(res, 'error', { error: err?.message || fallbackError, sourceStatus: err?.sourceStatus });
    }
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) res.end();
  }
}

/** Never send stored embeddings to clients. Starred ideas carry their Gate 0 score. */
function toClientIdea(doc) {
  const obj = typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.embedding;
  return withNicheScore(obj);
}

function parseScanRequest(body = {}) {
  return {
    niche: typeof body.niche === 'string' ? body.niche.trim().slice(0, 120) : '',
    provider: typeof body.provider === 'string' ? body.provider.trim() : 'auto',
    searchEngine:
      typeof body.searchEngine === 'string' ? body.searchEngine.trim() : process.env.SEARCH_ENGINE || 'free',
    researchDepth: body.researchDepth === 'standard' ? 'standard' : 'deep',
  };
}

function searchEngineLabel(searchEngine, researchDepth) {
  if (searchEngine === 'hybrid') return 'Hybrid Deep (Free + VC + Tavily Web)';
  if (searchEngine === 'vc') return 'VC & Angel Radar (YC · Launch HN · TC · Crunchbase · 0 credits)';
  if (searchEngine === 'tavily') return 'Tavily Deep Search';
  return researchDepth === 'deep' ? 'Free Web Deep Radar (6 platforms · 0 credits)' : 'Free Web Radar (0 credits)';
}

/**
 * Full scan: search → extract → quality gate → dedupe → verify → save.
 * `emit(event, data)` receives progress; the returned object is the final payload.
 * Usage is always recorded, including on failure/abort.
 */
async function runResearchScan({ niche, provider, searchEngine, researchDepth, signal, emit = () => {} }) {
  void recordFeedback({ type: 'scan', niche });
  let tavilyCreditsSpent = 0;
  let aiUsage = null;
  let completed = false;

  try {
    emit('progress', {
      stage: 'preparing',
      percent: 8,
      message: `Preparing ${searchEngineLabel(searchEngine, researchDepth)} queries for "${niche}"...`,
      tavilyCreditsUsed: 0,
      snippetsFound: 0,
    });

    const searchResult = await searchPainPointsWithEngine(niche, {
      searchEngine,
      researchDepth,
      signal,
      onQueryComplete: ({ completed: done, total, query, creditsUsed, snippetsFound }) => {
        tavilyCreditsSpent = creditsUsed;
        emit('progress', {
          stage: 'searching',
          percent: 12 + Math.round((done / total) * 38),
          message: `Stage ${done}/${total}: ${query} · ${snippetsFound} relevant signals so far...`,
          tavilyCreditsUsed: creditsUsed,
          snippetsFound,
          queriesCompleted: done,
          totalQueries: total,
        });
      },
    });
    tavilyCreditsSpent = searchResult.creditsUsed || 0;
    const sourceStatus = searchResult.sourceStatus || [];
    const failedSources = sourceStatus.filter((s) => !s.ok);

    if (failedSources.length > 0) {
      emit('progress', {
        stage: 'searching',
        percent: 50,
        message: `Warning: ${failedSources.map((s) => s.source).join(', ')} unavailable — results may be thinner than usual.`,
        tavilyCreditsUsed: tavilyCreditsSpent,
        snippetsFound: searchResult.snippets.length,
        sourceStatus,
      });
    }

    if (searchResult.snippets.length === 0) {
      const error = new Error(
        `No relevant pain-point discussions were found for "${niche}". Try a broader or more common niche term.`
      );
      error.statusCode = 404;
      error.sourceStatus = sourceStatus;
      throw error;
    }

    const savedSearchResults = await saveSearchResults(
      niche,
      searchResult.snippets,
      searchResult.sourceEngine || searchEngine
    );
    emit('tavily_results', { niche, results: savedSearchResults });

    const caps = getProviderCapabilities();
    const providerLabel =
      provider === 'antigravity-cli' || (provider === 'auto' && !caps.gemini.available && caps.antigravityCli.available)
        ? 'Antigravity CLI (agy)'
        : `Gemini (${caps.gemini.model})`;

    emit('progress', {
      stage: 'analyzing',
      percent: 58,
      message: `Synthesizing ideas from ${searchResult.snippets.length} signals using ${providerLabel}...`,
      tavilyCreditsUsed: tavilyCreditsSpent,
      snippetsFound: searchResult.snippets.length,
    });

    const existingIdeas = await loadRecentIdeasForDedupe();
    const profile = await loadPreferenceProfile().catch(() => null);

    const aiResult = await extractIdeasWithProvider(niche, searchResult.snippets, {
      provider,
      researchDepth,
      searchEngine,
      existingIdeas,
      preferenceGuidance: buildPreferenceGuidance(profile),
      signal,
      onFallback: () => {
        emit('progress', {
          stage: 'analyzing',
          percent: 66,
          message: 'Gemini API failed — switching to Antigravity CLI (agy) for synthesis...',
          tavilyCreditsUsed: tavilyCreditsSpent,
          snippetsFound: searchResult.snippets.length,
        });
      },
    });
    aiUsage = aiResult.usage;

    const finalized = await finalizeExtractedIdeas({
      ideas: aiResult.ideas,
      existingIdeas,
      sourceSnippets: searchResult.snippets,
      rejectedNoEvidence: aiResult.rejectedNoEvidence || 0,
      provider: aiResult.fallbackUsed ? 'antigravity-cli' : provider,
      profile,
      signal,
      onStage: (stage, message) =>
        emit('progress', {
          stage: 'analyzing',
          percent: stage === 'verifying' ? 80 : 74,
          message,
          tavilyCreditsUsed: tavilyCreditsSpent,
          snippetsFound: searchResult.snippets.length,
        }),
    });
    aiUsage = combineUsage(aiUsage, finalized.usage);

    let enrichedIdeas = finalized.ideas;
    if (enrichedIdeas.length > 0 && !signal?.aborted) {
      emit('progress', {
        stage: 'analyzing',
        percent: 85,
        message: `Checking live competitors, pricing & revenue for ${enrichedIdeas.length} surviving idea(s)...`,
        tavilyCreditsUsed: tavilyCreditsSpent,
        snippetsFound: searchResult.snippets.length,
      });
      const enriched = await enrichIdeasWithCompetitors(enrichedIdeas, {
        provider: aiResult.fallbackUsed ? 'antigravity-cli' : provider,
        searchEngine,
        signal,
      });
      enrichedIdeas = enriched.ideas;
      tavilyCreditsSpent += enriched.tavilyCreditsUsed || 0;
      aiUsage = combineUsage(aiUsage, enriched.usage);
    }

    const filterNote = describeFilterStats(finalized.stats);
    emit('progress', {
      stage: 'saving',
      percent: 90,
      message: `Saving ${enrichedIdeas.length} verified opportunities${filterNote ? ` (filtered: ${filterNote})` : ''}...`,
      tavilyCreditsUsed: tavilyCreditsSpent,
      snippetsFound: searchResult.snippets.length,
      geminiUsage: aiUsage,
    });

    const savedIdeas = enrichedIdeas.length > 0 ? await Idea.insertMany(enrichedIdeas) : [];
    completed = true;

    await recordUsage({ tavilyCredits: tavilyCreditsSpent, geminiUsage: aiUsage, completedScan: true });
    const usageSummary = await buildUsageSummary();

    return {
      niche,
      snippetsAnalyzed: searchResult.snippets.length,
      researchDepth,
      platformsSearched: searchResult.platformsSearched || [],
      platformCounts: searchResult.platformCounts || {},
      sourceStatus,
      ideas: savedIdeas.map(toClientIdea),
      tavilyResults: savedSearchResults,
      filterStats: finalized.stats,
      warnings: [...failedSources.map((s) => `${s.source} failed: ${s.error}`), ...finalized.stats.warnings],
      providerUsed: aiResult.usage?.provider,
      fallbackUsed: Boolean(aiResult.fallbackUsed),
      scanUsage: { tavilyCredits: tavilyCreditsSpent, gemini: aiUsage },
      usageSummary,
    };
  } finally {
    if (!completed && (tavilyCreditsSpent > 0 || aiUsage)) {
      await recordUsage({ tavilyCredits: tavilyCreditsSpent, geminiUsage: aiUsage }).catch(() => {});
    }
  }
}

/**
 * GET /api/usage
 * Returns tracked Tavily credits, AI token usage, live Tavily account balance, and provider capabilities.
 */
router.get('/usage', async (_req, res, next) => {
  try {
    const usage = await buildUsageSummary();
    return res.json(usage);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/providers
 * Returns availability of Gemini API and Antigravity CLI (`agy`) providers.
 */
router.get('/providers', (_req, res) => {
  return res.json(getProviderCapabilities());
});

/**
 * POST /api/research/stream
 * Streams real-time scan progress via SSE and supports client-side abort/stop.
 */
router.post('/research/stream', async (req, res) => {
  const scan = parseScanRequest(req.body);

  if (!scan.niche || scan.niche.length < 2) {
    return res.status(400).json({
      error: 'Please provide a valid niche (at least 2 characters).',
    });
  }

  return streamSse(res, 'Market scan failed.', async ({ emit, signal }) => {
    const { tavilyResults: _omit, ...completePayload } = await runResearchScan({ ...scan, signal, emit });
    return completePayload;
  });
});

/**
 * POST /api/research
 * Non-streaming endpoint kept for direct API calls.
 */
router.post('/research', async (req, res, next) => {
  const scan = parseScanRequest(req.body);
  if (!scan.niche || scan.niche.length < 2) {
    return res.status(400).json({
      error: 'Please provide a valid niche (at least 2 characters).',
    });
  }

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const payload = await runResearchScan({ ...scan, signal: controller.signal });
    return res.status(201).json(payload);
  } catch (err) {
    if (err?.name === 'AbortError') return undefined;
    return next(err);
  }
});

/**
 * GET /api/ideas
 * Lists saved ideas with optional ?q=, ?niche=, ?bookmarked=true, ?minScore=, ?minReach=, ?sort=newest|score, ?page=, ?limit=.
 */
router.get('/ideas', async (req, res, next) => {
  try {
    const filter = {};
    const {
      niche,
      bookmarked,
      q,
      minScore,
      minTotalScore,
      minReach,
      verified,
      hasPaymentProof,
      minSources,
      sort,
      page,
      limit,
    } = req.query;

    if (typeof niche === 'string' && niche.trim()) {
      const escaped = niche.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.niche = { $regex: escaped, $options: 'i' };
    }

    if (bookmarked === 'true') {
      filter.isBookmarked = true;
    }

    if (verified === 'true') {
      filter['verification.status'] = 'supported';
    }

    if (hasPaymentProof === 'true') {
      filter.paymentEvidence = { $exists: true, $ne: '' };
    }

    const parsedMinSources = Number(minSources);
    if (Number.isFinite(parsedMinSources) && parsedMinSources >= 2) {
      filter.$expr = {
        $gte: [{ $size: { $ifNull: ['$sourceUrls', []] } }, Math.min(10, Math.floor(parsedMinSources))],
      };
    }

    const parsedMinScore = Number(minScore);
    if (Number.isFinite(parsedMinScore) && parsedMinScore >= 1) {
      filter.willingnessToPayScore = { $gte: parsedMinScore };
    }

    const parsedMinReach = Number(minReach);
    if (Number.isFinite(parsedMinReach) && parsedMinReach >= 1) {
      Object.assign(filter, broadMarketFilter(parsedMinReach));
    }

    const parsedMinTotalScore = Number(minTotalScore);
    if (Number.isFinite(parsedMinTotalScore) && parsedMinTotalScore >= 5) {
      filter['validationScorecard.totalScore'] = { $gte: Math.min(50, Math.floor(parsedMinTotalScore)) };
    }

    if (typeof q === 'string' && q.trim()) {
      const escapedQ = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escapedQ, $options: 'i' };
      filter.$or = [
        { niche: regex },
        { industry: regex },
        { problemSummary: regex },
        { targetCustomer: regex },
        { proposedMicroSaaS: regex },
      ];
    }

    const sortSpec =
      sort === 'score'
        ? { 'validationScorecard.totalScore': -1, willingnessToPayScore: -1, createdAt: -1 }
        : sort === 'forYou'
          ? { personalFit: -1, 'validationScorecard.totalScore': -1, createdAt: -1 }
          : { createdAt: -1 };

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 24));
    const skip = (pageNum - 1) * limitNum;

    const [ideas, total, starredTotal] = await Promise.all([
      Idea.find(filter).sort(sortSpec).skip(skip).limit(limitNum).lean(),
      Idea.countDocuments(filter),
      Idea.countDocuments({ isBookmarked: true }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limitNum));

    return res.json({
      ideas: ideas.map(withNicheScore),
      total,
      starredTotal,
      page: pageNum,
      limit: limitNum,
      totalPages,
      hasMore: pageNum < totalPages,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/ideas/bulk/low-score
 * Deletes unstarred ideas at or below maxScore (default 6) to clean up vault clutter.
 */
router.delete('/ideas/bulk/low-score', async (req, res, next) => {
  try {
    const maxScore = Math.min(9, Math.max(1, Number(req.query.maxScore) || 6));
    const filter = { isBookmarked: false, willingnessToPayScore: { $lte: maxScore } };
    // Bulk clean-ups are remembered for dedupe only (not as "dislikes").
    const doomed = await Idea.find(filter).select('+embedding').lean();
    await rememberRejectedIdeas(doomed, { reason: 'bulk_cleanup', weight: 0 });
    const result = await Idea.deleteMany({ _id: { $in: doomed.map((d) => d._id) } });
    return res.json({ deletedCount: result.deletedCount || 0 });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/ideas/bulk/unstarred
 * Deletes all unstarred ideas so the user can reset noisy/legacy scans while preserving starred gems.
 */
router.delete('/ideas/bulk/unstarred', async (_req, res, next) => {
  try {
    const doomed = await Idea.find({ isBookmarked: false }).select('+embedding').lean();
    await rememberRejectedIdeas(doomed, { reason: 'bulk_cleanup', weight: 0 });
    const result = await Idea.deleteMany({ _id: { $in: doomed.map((d) => d._id) } });
    return res.json({ deletedCount: result.deletedCount || 0 });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/ideas/:id/bookmark
 * Toggles isBookmarked for a saved idea.
 */
router.patch('/ideas/:id/bookmark', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid idea ID.' });
    }

    const idea = await Idea.findById(id);
    if (!idea) {
      return res.status(404).json({ error: 'Idea not found.' });
    }

    idea.isBookmarked = !idea.isBookmarked;
    await idea.save();
    void recordFeedback({ type: idea.isBookmarked ? 'star' : 'unstar', idea });

    return res.json({ idea: toClientIdea(idea) });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/ideas/:id/competitors
 * Runs live competitor discovery (App Store, WordPress, HN, Reddit) + AI synthesis
 * to populate similarProducts (pricing + revenue), ourAdvantageSummary, and revenuePotential.
 */
router.post('/ideas/:id/competitors', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid idea ID.' });
    }

    const idea = await Idea.findById(id);
    if (!idea) {
      return res.status(404).json({ error: 'Idea not found.' });
    }

    const requestedProvider = typeof req.body?.provider === 'string' ? req.body.provider.trim() : 'auto';
    const includeTavily =
      req.body?.includeTavily === true || req.body?.searchEngine === 'tavily' || req.body?.searchEngine === 'hybrid';

    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    const signal = controller.signal;

    const { searchTerm, snippets, platformsSearched, tavilyCreditsUsed } = await gatherLiveCompetitorSignals(
      idea.toObject(),
      { includeTavily, signal }
    );
    const aiResult = await researchCompetitorsWithProvider({
      idea: idea.toObject(),
      competitorSnippets: snippets,
      provider: requestedProvider,
      signal,
    });

    // Products named in the idea's own evidence also count as live signals.
    const evidenceAsSignals = (idea.evidenceQuotes || []).map((q) => ({
      source: 'Idea evidence',
      name: '',
      url: q.url,
      summary: q.quote,
    }));
    const { products: verifiedProducts, dropped } = await verifyCompetitorProducts(
      aiResult.similarProducts,
      [...snippets, ...evidenceAsSignals],
      { signal }
    );

    idea.similarProducts = verifiedProducts;
    if (aiResult.ourAdvantageSummary) {
      idea.ourAdvantageSummary = aiResult.ourAdvantageSummary;
    }
    if (aiResult.revenuePotential) {
      idea.revenuePotential = aiResult.revenuePotential;
    }
    if (verifiedProducts.length > 0 && (!idea.incumbentTools || idea.incumbentTools.length === 0)) {
      idea.incumbentTools = verifiedProducts.map((p) => p.name).slice(0, 4);
    }
    idea.competitorsResearchedAt = new Date();
    await idea.save();
    void recordFeedback({ type: 'competitor_research', idea });

    await recordUsage({
      tavilyCredits: tavilyCreditsUsed || 0,
      geminiUsage: aiResult.usage,
    });
    const usageSummary = await buildUsageSummary();

    return res.json({
      idea: toClientIdea(idea),
      searchTerm,
      liveSignalsCount: snippets.length,
      unverifiedDropped: dropped,
      platformsSearched,
      providerUsed: aiResult.usage?.provider,
      fallbackUsed: Boolean(aiResult.fallbackUsed),
      usage: aiResult.usage,
      usageSummary,
    });
  } catch (err) {
    if (err?.name === 'AbortError') return undefined;
    return next(err);
  }
});

/**
 * POST /api/ideas/:id/evidence
 * Searches discussion sites for more people with a starred idea's problem, saves the posts the
 * AI confirmed and checks the idea again. Streams progress via SSE: a run can take minutes.
 */
router.post('/ideas/:id/evidence', async (req, res, next) => {
  let idea;
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ error: 'Invalid idea ID.' });
    idea = await Idea.findById(id);
    if (!idea) return res.status(404).json({ error: 'Idea not found.' });
    if (!idea.isBookmarked) return res.status(400).json({ error: 'Star the idea first to search for more evidence.' });
  } catch (err) {
    return next(err);
  }

  return streamSse(res, 'Evidence search failed.', async ({ emit, signal }) => {
    const { updates, usage, ...result } = await findMoreEvidence(idea.toObject(), {
      provider: typeof req.body?.provider === 'string' ? req.body.provider.trim() : 'auto',
      signal,
      onProgress: (message) => emit('progress', { message }),
    });
    idea.set(updates);
    await idea.save();
    await recordUsage({ geminiUsage: usage });
    return { ...result, idea: toClientIdea(idea), usageSummary: await buildUsageSummary() };
  });
});

/**
 * DELETE /api/ideas/:id
 * Deletes a saved idea from MongoDB.
 */
router.delete('/ideas/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid idea ID.' });
    }

    const reasonParam = typeof req.query.reason === 'string' ? req.query.reason : '';
    const reason = DELETE_REASONS.includes(reasonParam) ? reasonParam : null;

    const idea = await Idea.findById(id).select('+embedding').lean();
    if (!idea) {
      return res.status(404).json({ error: 'Idea not found.' });
    }
    // Remember it (never regenerate it) and learn from it, then delete.
    await rememberRejectedIdeas([idea], { reason, weight: 1 });
    await Idea.deleteOne({ _id: id });
    void recordFeedback({ type: 'delete', idea, reason });

    return res.json({ deletedId: id, reason });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/tavily-results
 * Lists persisted Tavily search snippets sorted newest-first, with optional ?niche=... filter.
 */
router.get('/tavily-results', async (req, res, next) => {
  try {
    const filter = {};
    const { niche, q, limit } = req.query;

    if (typeof niche === 'string' && niche.trim()) {
      const escaped = niche.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.niche = { $regex: escaped, $options: 'i' };
    }

    if (typeof q === 'string' && q.trim()) {
      const escapedQ = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escapedQ, $options: 'i' };
      filter.$or = [{ niche: regex }, { title: regex }, { content: regex }];
    }

    const limitNum = Math.min(120, Math.max(1, Number(limit) || 60));
    const results = await TavilyResult.find(filter).sort({ createdAt: -1 }).limit(limitNum).lean();
    return res.json({ results });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/tavily-results/:id
 * Deletes a saved Tavily snippet.
 */
router.delete('/tavily-results/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid Tavily result ID.' });
    }

    const deleted = await TavilyResult.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Tavily result not found.' });
    }

    return res.json({ deletedId: id });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auto-radar
 * Returns autonomous scheduler configuration and live status.
 */
router.get('/auto-radar', async (_req, res, next) => {
  try {
    const status = await getAutoRadarStatus();
    return res.json(status);
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/auto-radar
 * Enables/disables Auto-Radar (runs continuously while on) or updates mode, watchlist niches, provider and engine.
 */
router.patch('/auto-radar', async (req, res, next) => {
  try {
    const status = await updateAutoRadarConfig(req.body || {});
    return res.json(status);
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auto-radar/run-now
 * Triggers the next Auto-Radar watchlist niche immediately in the background.
 */
router.post('/auto-radar/run-now', async (_req, res, next) => {
  try {
    void runAutoRadarCycle();
    const status = await getAutoRadarStatus();
    return res.status(202).json(status);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auto-radar/history
 * Returns recent Auto-Radar run logs.
 */
router.get('/auto-radar/history', async (req, res, next) => {
  try {
    const history = await getAutoRadarHistory(req.query.limit);
    return res.json({ history });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/one-liners
 * Lists persisted AI-distilled single-line ideas with optional ?q= and ?bookmarked=true.
 */
router.get('/one-liners', async (req, res, next) => {
  try {
    const filter = {};
    const { q, bookmarked } = req.query;

    if (bookmarked === 'true') {
      filter.isBookmarked = true;
    }

    if (typeof q === 'string' && q.trim()) {
      const escaped = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      filter.$or = [
        { oneLiner: regex },
        { niche: regex },
        { industry: regex },
        { targetBuyer: regex },
        { whyNow: regex },
      ];
    }

    const oneLiners = await OneLinerIdea.find(filter).sort({ viabilityScore: -1, createdAt: -1 }).limit(100).lean();

    return res.json({ oneLiners });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/one-liners/generate
 * Synthesizes all generated vault ideas into crisp single-line Micro-SaaS ideas via AI.
 */
router.post('/one-liners/generate', async (req, res, next) => {
  try {
    const focus = typeof req.body?.focus === 'string' ? req.body.focus.trim() : '';
    const starredOnly = req.body?.starredOnly === true;
    const requestedProvider = typeof req.body?.provider === 'string' ? req.body.provider.trim() : 'auto';

    const ideaFilter = starredOnly ? { isBookmarked: true } : {};
    const ideas = await Idea.find(ideaFilter)
      .sort({ 'validationScorecard.totalScore': -1, willingnessToPayScore: -1, createdAt: -1 })
      .limit(80)
      .lean();

    if (ideas.length === 0) {
      return res.status(400).json({
        error: starredOnly
          ? 'No starred ideas found to distill. Star some ideas or switch to All Ideas.'
          : 'No generated ideas in the vault yet. Run a scan first.',
      });
    }

    const existingOneLiners = await OneLinerIdea.find().sort({ createdAt: -1 }).limit(40).select('oneLiner').lean();

    const profile = await loadPreferenceProfile().catch(() => null);
    const result = await distillOneLinerIdeasWithProvider({
      provider: requestedProvider,
      ideas,
      existingOneLiners,
      focus,
      preferenceGuidance: buildPreferenceGuidance(profile),
    });

    const saved = result.oneLiners.length > 0 ? await OneLinerIdea.insertMany(result.oneLiners) : [];

    await recordUsage({ geminiUsage: result.usage });
    const usageSummary = await buildUsageSummary();

    return res.status(201).json({
      sourceIdeasAnalyzed: ideas.length,
      generatedCount: saved.length,
      oneLiners: saved,
      providerUsed: result.usage?.provider || requestedProvider,
      fallbackUsed: Boolean(result.fallbackUsed),
      usage: result.usage,
      usageSummary,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/one-liners/:id/bookmark
 * Toggles isBookmarked on a single-line idea.
 */
router.patch('/one-liners/:id/bookmark', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid one-liner ID.' });
    }

    const item = await OneLinerIdea.findById(id);
    if (!item) {
      return res.status(404).json({ error: 'Single-line idea not found.' });
    }

    item.isBookmarked = !item.isBookmarked;
    await item.save();
    void recordFeedback({
      type: item.isBookmarked ? 'oneliner_star' : 'oneliner_unstar',
      oneLinerId: item._id,
      niche: item.niche,
      industry: item.industry,
      idea: {
        niche: item.niche,
        industry: item.industry,
        problemSummary: item.oneLiner,
        targetCustomer: item.targetBuyer,
      },
    });
    return res.json({ oneLiner: item });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/one-liners/:id
 * Deletes a single-line idea.
 */
router.delete('/one-liners/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid one-liner ID.' });
    }

    const deleted = await OneLinerIdea.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Single-line idea not found.' });
    }
    void recordFeedback({
      type: 'oneliner_delete',
      oneLinerId: deleted._id,
      niche: deleted.niche,
      industry: deleted.industry,
      idea: {
        niche: deleted.niche,
        industry: deleted.industry,
        problemSummary: deleted.oneLiner,
        targetCustomer: deleted.targetBuyer,
      },
    });

    return res.json({ deletedId: id });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/feedback
 * Lightweight UI signals: { type: 'details_open' | 'source_click', ideaId, url? }.
 */
const CLIENT_FEEDBACK_TYPES = new Set(['details_open', 'source_click']);
router.post('/feedback', async (req, res, next) => {
  try {
    const type = typeof req.body?.type === 'string' ? req.body.type : '';
    const ideaId = typeof req.body?.ideaId === 'string' ? req.body.ideaId : '';
    if (!CLIENT_FEEDBACK_TYPES.has(type) || !mongoose.Types.ObjectId.isValid(ideaId)) {
      return res.status(400).json({ error: 'Unsupported feedback event.' });
    }
    const idea = await Idea.findById(ideaId).lean();
    if (!idea) return res.status(404).json({ error: 'Idea not found.' });
    const url = typeof req.body?.url === 'string' && /^https?:/; //i.test(req.body.url) ? req.body.url : '';
    await recordFeedback({ type, idea, url });
    return res.status(202).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/preferences
 * What the app has learned from your stars, deletes, searches and clicks.
 */
router.get('/preferences', async (_req, res, next) => {
  try {
    return res.json(await getPreferenceSummary());
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/preferences/recompute
 * Re-scores every vault idea against the current profile.
 */
router.post('/preferences/recompute', async (_req, res, next) => {
  try {
    await recomputeAllPersonalFit();
    return res.json(await getPreferenceSummary());
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/preferences
 * Forget learned taste (stars and the "don't regenerate deleted ideas" memory are kept).
 */
router.delete('/preferences', async (_req, res, next) => {
  try {
    await resetLearning();
    return res.json(await getPreferenceSummary());
  } catch (err) {
    return next(err);
  }
});

export default router;
