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
import { gatherLiveCompetitorSignals } from '../services/competitorResearchService.js';
import { filterDuplicateIdeas } from '../services/ideaDedupeService.js';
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
  const [tracked, tavilyAccount] = await Promise.all([
    getOrCreateUsageStat(),
    getTavilyAccountUsage(),
  ]);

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
  const niche = typeof req.body?.niche === 'string' ? req.body.niche.trim() : '';
  const requestedProvider =
    typeof req.body?.provider === 'string' ? req.body.provider.trim() : 'auto';
  const requestedSearchEngine =
    typeof req.body?.searchEngine === 'string'
      ? req.body.searchEngine.trim()
      : process.env.SEARCH_ENGINE || 'free';
  const researchDepth =
    req.body?.researchDepth === 'standard' ? 'standard' : 'deep';

  if (!niche || niche.length < 2) {
    return res.status(400).json({
      error: 'Please provide a valid niche (at least 2 characters).',
    });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const controller = new AbortController();
  let streamClosed = false;

  res.on('close', () => {
    if (!res.writableEnded) {
      streamClosed = true;
      controller.abort();
    }
  });

  let tavilyCreditsSpent = 0;
  const searchEngineLabel =
    requestedSearchEngine === 'hybrid'
      ? 'Hybrid Deep (8 Platforms + Tavily Web)'
      : requestedSearchEngine === 'tavily'
        ? 'Tavily Deep Search'
        : researchDepth === 'deep'
          ? 'Free Web Deep Radar (7+ Platforms · 0 credits)'
          : 'Free Web Radar (0 credits)';

  try {
    sendSse(res, 'progress', {
      stage: 'preparing',
      percent: 10,
      message: `Preparing ${searchEngineLabel} queries for "${niche}"...`,
      tavilyCreditsUsed: 0,
      snippetsFound: 0,
    });

    const tavilyResult = await searchPainPointsWithEngine(niche, {
      searchEngine: requestedSearchEngine,
      researchDepth,
      signal: controller.signal,
      onQueryComplete: ({ completed, total, query, creditsUsed, snippetsFound }) => {
        tavilyCreditsSpent = creditsUsed;
        const percent = 15 + Math.round((completed / total) * 40);
        sendSse(res, 'progress', {
          stage: 'searching',
          percent,
          message: `Stage ${completed}/${total}: ${query} · ${snippetsFound} raw signals found...`,
          tavilyCreditsUsed: creditsUsed,
          snippetsFound,
          queriesCompleted: completed,
          totalQueries: total,
        });
      },
    });

    tavilyCreditsSpent = tavilyResult.creditsUsed;

    if (controller.signal.aborted || streamClosed) {
      await recordUsage({ tavilyCredits: tavilyCreditsSpent });
      return;
    }

    if (tavilyResult.snippets.length === 0) {
      await recordUsage({ tavilyCredits: tavilyCreditsSpent });
      sendSse(res, 'error', {
        error: `No relevant pain-point discussions were found for "${niche}". Try broadening the niche term.`,
      });
      return res.end();
    }

    const savedTavilyResults = await saveSearchResults(
      niche,
      tavilyResult.snippets,
      tavilyResult.sourceEngine || requestedSearchEngine
    );
    sendSse(res, 'tavily_results', {
      niche,
      results: savedTavilyResults,
    });

    const caps = getProviderCapabilities();
    const initialProviderLabel =
      requestedProvider === 'antigravity-cli' ||
      (requestedProvider === 'auto' && !caps.gemini.available && caps.antigravityCli.available)
        ? 'Antigravity CLI (agy)'
        : `Gemini (${caps.gemini.model})`;

    sendSse(res, 'progress', {
      stage: 'analyzing',
      percent: 65,
      message: `Synthesizing Micro-SaaS ideas from ${tavilyResult.snippets.length} threads using ${initialProviderLabel}...`,
      tavilyCreditsUsed: tavilyCreditsSpent,
      snippetsFound: tavilyResult.snippets.length,
    });

    const existingIdeas = await Idea.find()
      .sort({ createdAt: -1 })
      .limit(40)
      .select('niche problemSummary proposedMicroSaaS sourceUrls')
      .lean();

    const aiResult = await extractIdeasWithProvider(niche, tavilyResult.snippets, {
      provider: requestedProvider,
      researchDepth,
      existingIdeas,
      signal: controller.signal,
      onFallback: () => {
        sendSse(res, 'progress', {
          stage: 'analyzing',
          percent: 72,
          message: `Gemini API failed — switching to Antigravity CLI (agy) for synthesis...`,
          tavilyCreditsUsed: tavilyCreditsSpent,
          snippetsFound: tavilyResult.snippets.length,
        });
      },
    });

    if (controller.signal.aborted || streamClosed) {
      await recordUsage({
        tavilyCredits: tavilyCreditsSpent,
        geminiUsage: aiResult.usage,
      });
      return;
    }

    const { uniqueIdeas, skippedCount } = filterDuplicateIdeas(
      aiResult.ideas,
      existingIdeas
    );

    sendSse(res, 'progress', {
      stage: 'saving',
      percent: 88,
      message: `Saving ${uniqueIdeas.length} unique opportunities to MongoDB${skippedCount ? ` (filtered ${skippedCount} duplicate)` : ''}...`,
      tavilyCreditsUsed: tavilyCreditsSpent,
      snippetsFound: tavilyResult.snippets.length,
      geminiUsage: aiResult.usage,
    });

    const savedIdeas =
      uniqueIdeas.length > 0 ? await Idea.insertMany(uniqueIdeas) : [];

    await recordUsage({
      tavilyCredits: tavilyCreditsSpent,
      geminiUsage: aiResult.usage,
      completedScan: true,
    });

    const usageSummary = await buildUsageSummary();

    sendSse(res, 'complete', {
      niche,
      snippetsAnalyzed: tavilyResult.snippets.length,
      researchDepth,
      platformsSearched: tavilyResult.platformsSearched || [],
      platformCounts: tavilyResult.platformCounts || {},
      ideas: savedIdeas,
      providerUsed: aiResult.usage.provider,
      fallbackUsed: Boolean(aiResult.fallbackUsed),
      scanUsage: {
        tavilyCredits: tavilyCreditsSpent,
        gemini: aiResult.usage,
      },
      usageSummary,
    });

    return res.end();
  } catch (err) {
    if (tavilyCreditsSpent > 0) {
      await recordUsage({ tavilyCredits: tavilyCreditsSpent }).catch(() => {});
    }

    if (err?.name === 'AbortError' || controller.signal.aborted || streamClosed) {
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    console.error('[PainPoint Radar Stream Error]', err?.message || err);
    sendSse(res, 'error', {
      error: err?.message || 'Market scan failed.',
    });
    if (!res.writableEnded) {
      res.end();
    }
  }
});

/**
 * POST /api/research
 * Non-streaming endpoint kept for direct API calls.
 */
router.post('/research', async (req, res, next) => {
  try {
    const niche = typeof req.body?.niche === 'string' ? req.body.niche.trim() : '';
    const requestedProvider =
      typeof req.body?.provider === 'string' ? req.body.provider.trim() : 'auto';
    const requestedSearchEngine =
      typeof req.body?.searchEngine === 'string'
        ? req.body.searchEngine.trim()
        : process.env.SEARCH_ENGINE || 'free';
    const researchDepth =
      req.body?.researchDepth === 'standard' ? 'standard' : 'deep';

    if (!niche || niche.length < 2) {
      return res.status(400).json({
        error: 'Please provide a valid niche (at least 2 characters).',
      });
    }

    const tavilyResult = await searchPainPointsWithEngine(niche, {
      searchEngine: requestedSearchEngine,
      researchDepth,
    });
    if (tavilyResult.snippets.length === 0) {
      await recordUsage({ tavilyCredits: tavilyResult.creditsUsed });
      return res.status(404).json({
        error: `No relevant pain-point discussions were found for "${niche}". Try broadening the niche term.`,
      });
    }

    const savedTavilyResults = await saveSearchResults(
      niche,
      tavilyResult.snippets,
      tavilyResult.sourceEngine || requestedSearchEngine
    );

    const existingIdeas = await Idea.find()
      .sort({ createdAt: -1 })
      .limit(40)
      .select('niche problemSummary proposedMicroSaaS sourceUrls')
      .lean();

    const aiResult = await extractIdeasWithProvider(niche, tavilyResult.snippets, {
      provider: requestedProvider,
      researchDepth,
      existingIdeas,
    });
    const { uniqueIdeas } = filterDuplicateIdeas(aiResult.ideas, existingIdeas);
    const savedIdeas =
      uniqueIdeas.length > 0 ? await Idea.insertMany(uniqueIdeas) : [];

    await recordUsage({
      tavilyCredits: tavilyResult.creditsUsed,
      geminiUsage: aiResult.usage,
      completedScan: true,
    });

    const usageSummary = await buildUsageSummary();

    return res.status(201).json({
      niche,
      snippetsAnalyzed: tavilyResult.snippets.length,
      researchDepth,
      platformsSearched: tavilyResult.platformsSearched || [],
      platformCounts: tavilyResult.platformCounts || {},
      ideas: savedIdeas,
      tavilyResults: savedTavilyResults,
      providerUsed: aiResult.usage.provider,
      fallbackUsed: Boolean(aiResult.fallbackUsed),
      scanUsage: {
        tavilyCredits: tavilyResult.creditsUsed,
        gemini: aiResult.usage,
      },
      usageSummary,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/ideas
 * Lists saved ideas with optional ?q=, ?niche=, ?bookmarked=true, ?minScore=, ?sort=newest|score, ?page=, ?limit=.
 */
router.get('/ideas', async (req, res, next) => {
  try {
    const filter = {};
    const { niche, bookmarked, q, minScore, sort, page, limit } = req.query;

    if (typeof niche === 'string' && niche.trim()) {
      const escaped = niche.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.niche = { $regex: escaped, $options: 'i' };
    }

    if (bookmarked === 'true') {
      filter.isBookmarked = true;
    }

    const parsedMinScore = Number(minScore);
    if (Number.isFinite(parsedMinScore) && parsedMinScore >= 1) {
      filter.willingnessToPayScore = { $gte: parsedMinScore };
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
      ideas,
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
    const result = await Idea.deleteMany({
      isBookmarked: false,
      willingnessToPayScore: { $lte: maxScore },
    });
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
    const result = await Idea.deleteMany({ isBookmarked: false });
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

    return res.json({ idea });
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

    const requestedProvider =
      typeof req.body?.provider === 'string' ? req.body.provider.trim() : 'auto';
    const includeTavily =
      req.body?.includeTavily === true ||
      req.body?.searchEngine === 'tavily' ||
      req.body?.searchEngine === 'hybrid';

    const { searchTerm, snippets, platformsSearched, tavilyCreditsUsed } =
      await gatherLiveCompetitorSignals(idea.toObject(), { includeTavily });
    const aiResult = await researchCompetitorsWithProvider({
      idea: idea.toObject(),
      competitorSnippets: snippets,
      provider: requestedProvider,
    });

    idea.similarProducts = aiResult.similarProducts;
    if (aiResult.ourAdvantageSummary) {
      idea.ourAdvantageSummary = aiResult.ourAdvantageSummary;
    }
    if (aiResult.revenuePotential) {
      idea.revenuePotential = aiResult.revenuePotential;
    }
    if (aiResult.similarProducts.length > 0 && (!idea.incumbentTools || idea.incumbentTools.length === 0)) {
      idea.incumbentTools = aiResult.similarProducts.map((p) => p.name).slice(0, 4);
    }
    idea.competitorsResearchedAt = new Date();
    await idea.save();

    await recordUsage({
      tavilyCredits: tavilyCreditsUsed || 0,
      geminiUsage: aiResult.usage,
    });
    const usageSummary = await buildUsageSummary();

    return res.json({
      idea,
      searchTerm,
      liveSignalsCount: snippets.length,
      platformsSearched,
      providerUsed: aiResult.usage?.provider,
      fallbackUsed: Boolean(aiResult.fallbackUsed),
      usage: aiResult.usage,
      usageSummary,
    });
  } catch (err) {
    return next(err);
  }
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

    const deleted = await Idea.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Idea not found.' });
    }

    return res.json({ deletedId: id });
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
    const results = await TavilyResult.find(filter)
      .sort({ createdAt: -1 })
      .limit(limitNum)
      .lean();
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
 * Enables/disables Auto-Radar or updates interval, watchlist niches, and AI provider.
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

    const oneLiners = await OneLinerIdea.find(filter)
      .sort({ viabilityScore: -1, createdAt: -1 })
      .limit(100)
      .lean();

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
    const requestedProvider =
      typeof req.body?.provider === 'string' ? req.body.provider.trim() : 'auto';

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

    const existingOneLiners = await OneLinerIdea.find()
      .sort({ createdAt: -1 })
      .limit(40)
      .select('oneLiner')
      .lean();

    const result = await distillOneLinerIdeasWithProvider({
      provider: requestedProvider,
      ideas,
      existingOneLiners,
      focus,
    });

    const saved =
      result.oneLiners.length > 0
        ? await OneLinerIdea.insertMany(result.oneLiners)
        : [];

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

    return res.json({ deletedId: id });
  } catch (err) {
    return next(err);
  }
});

export default router;
