import { AutoRadarConfig, DEFAULT_NICHES } from '../models/AutoRadarConfig.js';
import { Idea } from '../models/Idea.js';
import { UsageStat } from '../models/UsageStat.js';
import { fetchTrendingPainSignals } from './freeSearchService.js';
import {
  saveSearchResults,
  searchPainPointsWithEngine,
  VALID_SEARCH_ENGINES,
} from './searchProviderService.js';
import {
  extractIdeasWithProvider,
  suggestDynamicNicheWithProvider,
  VALID_PROVIDERS,
} from './aiProviderService.js';

const VALID_DISCOVERY_MODES = new Set(['ai-dynamic', 'watchlist']);

let scheduledTimer = null;
let activeAbortController = null;
let isRunningNow = false;
let currentRunningNiche = null;

async function getOrCreateConfig() {
  return AutoRadarConfig.findOneAndUpdate(
    { key: 'global' },
    {
      $setOnInsert: {
        key: 'global',
        enabled: false,
        discoveryMode: 'ai-dynamic',
        intervalMinutes: 60,
        niches: DEFAULT_NICHES,
        recentAutoNiches: [],
        nextNicheIndex: 0,
        provider: 'auto',
        searchEngine: 'free',
      },
    },
    { new: true, upsert: true }
  );
}

async function recordAutoUsage({ tavilyCredits = 0, geminiUsage = null, completedScan = false }) {
  const inc = {};
  if (tavilyCredits > 0) inc.tavilyCreditsTotal = tavilyCredits;
  if (geminiUsage) {
    inc.geminiPromptTokensTotal = geminiUsage.promptTokens || 0;
    inc.geminiOutputTokensTotal = geminiUsage.outputTokens || 0;
    inc.geminiTotalTokensTotal = geminiUsage.totalTokens || 0;
  }
  if (completedScan) inc.totalScans = 1;
  if (Object.keys(inc).length === 0) return;

  await UsageStat.findOneAndUpdate(
    { key: 'global' },
    {
      $inc: inc,
      $set: { updatedAt: new Date() },
      $setOnInsert: { key: 'global' },
    },
    { new: true, upsert: true }
  );
}

function clearScheduledTimer() {
  if (scheduledTimer) {
    clearTimeout(scheduledTimer);
    scheduledTimer = null;
  }
}

function scheduleNextTick(intervalMinutes) {
  clearScheduledTimer();
  const delayMs = Math.max(5, Number(intervalMinutes) || 60) * 60 * 1000;
  scheduledTimer = setTimeout(() => {
    void runAutoRadarCycle({ fromTimer: true });
  }, delayMs);
}

async function resolveNextTargetNiche(config, signal) {
  const mode = config.discoveryMode || 'ai-dynamic';
  const niches =
    Array.isArray(config.niches) && config.niches.length > 0
      ? config.niches
      : DEFAULT_NICHES;

  if (mode === 'watchlist') {
    const index = config.nextNicheIndex % niches.length;
    return {
      targetNiche: niches[index],
      nextIndex: (index + 1) % niches.length,
      rationale: 'From your custom watchlist queue.',
      suggestionUsage: null,
      isAiDynamic: false,
    };
  }

  await AutoRadarConfig.updateOne(
    { key: 'global' },
    {
      $set: {
        lastStatus: 'Discovering live pain-point trends & picking next niche with AI...',
        lastError: null,
        updatedAt: new Date(),
      },
    }
  );

  const [existingIdeaNiches, topIdeas, trendingTitles] = await Promise.all([
    Idea.distinct('niche'),
    Idea.find({ willingnessToPayScore: { $gte: 7 } })
      .sort({ createdAt: -1 })
      .limit(6)
      .select('niche problemSummary willingnessToPayScore')
      .lean(),
    fetchTrendingPainSignals(signal).catch(() => []),
  ]);

  const excludedNiches = [
    ...new Set([
      ...(config.recentAutoNiches || []),
      ...existingIdeaNiches,
    ]),
  ].slice(0, 30);

  const suggestion = await suggestDynamicNicheWithProvider({
    provider: config.provider || 'auto',
    excludedNiches,
    topIdeas,
    trendingTitles,
    signal,
  });

  return {
    targetNiche: suggestion.niche,
    nextIndex: config.nextNicheIndex,
    rationale: suggestion.rationale,
    suggestionUsage: suggestion.usage,
    isAiDynamic: true,
  };
}

/**
 * Execute one autonomous market-scan cycle (AI Dynamic Discovery or Watchlist).
 */
export async function runAutoRadarCycle({ fromTimer = false } = {}) {
  const config = await getOrCreateConfig();

  if (fromTimer && !config.enabled) {
    return getAutoRadarStatus();
  }

  if (isRunningNow) {
    return getAutoRadarStatus();
  }

  isRunningNow = true;
  currentRunningNiche =
    (config.discoveryMode || 'ai-dynamic') === 'ai-dynamic'
      ? 'AI Trend Discovery'
      : null;
  activeAbortController = new AbortController();
  const signal = activeAbortController.signal;

  let tavilyCreditsSpent = 0;
  let targetNiche = null;
  let nextIndex = config.nextNicheIndex;

  try {
    const resolved = await resolveNextTargetNiche(config, signal);
    targetNiche = resolved.targetNiche;
    nextIndex = resolved.nextIndex;
    currentRunningNiche = targetNiche;

    if (resolved.suggestionUsage) {
      await recordAutoUsage({ geminiUsage: resolved.suggestionUsage });
    }

    await AutoRadarConfig.updateOne(
      { key: 'global' },
      {
        $set: {
          lastStatus: `Scanning "${targetNiche}"...`,
          lastAiRationale: resolved.rationale,
          lastError: null,
          updatedAt: new Date(),
        },
      }
    );

    const activeSearchEngine = config.searchEngine || 'free';
    const tavilyResult = await searchPainPointsWithEngine(targetNiche, {
      searchEngine: activeSearchEngine,
      signal,
    });
    tavilyCreditsSpent = tavilyResult.creditsUsed;

    if (tavilyResult.snippets.length > 0) {
      await saveSearchResults(
        targetNiche,
        tavilyResult.snippets,
        tavilyResult.sourceEngine || activeSearchEngine
      );
    }

    if (signal.aborted) {
      await recordAutoUsage({ tavilyCredits: tavilyCreditsSpent });
      throw new Error('Auto-Radar scan cancelled.');
    }

    if (tavilyResult.snippets.length === 0) {
      await recordAutoUsage({ tavilyCredits: tavilyCreditsSpent });
      throw new Error(`No pain-point threads found for "${targetNiche}".`);
    }

    const aiResult = await extractIdeasWithProvider(targetNiche, tavilyResult.snippets, {
      provider: config.provider || 'auto',
      signal,
    });

    if (signal.aborted) {
      await recordAutoUsage({
        tavilyCredits: tavilyCreditsSpent,
        geminiUsage: aiResult.usage,
      });
      throw new Error('Auto-Radar scan cancelled.');
    }

    await Idea.insertMany(aiResult.ideas);
    await recordAutoUsage({
      tavilyCredits: tavilyCreditsSpent,
      geminiUsage: aiResult.usage,
      completedScan: true,
    });

    const latest = await getOrCreateConfig();
    const nextRunAt = latest.enabled
      ? new Date(Date.now() + latest.intervalMinutes * 60 * 1000)
      : null;

    const updatedRecent = resolved.isAiDynamic
      ? [targetNiche, ...(latest.recentAutoNiches || []).filter((n) => n !== targetNiche)].slice(0, 30)
      : latest.recentAutoNiches || [];

    await AutoRadarConfig.updateOne(
      { key: 'global' },
      {
        $set: {
          nextNicheIndex: nextIndex,
          recentAutoNiches: updatedRecent,
          lastRunAt: new Date(),
          nextRunAt,
          lastNiche: targetNiche,
          lastAiRationale: resolved.rationale,
          lastStatus: `Saved ${aiResult.ideas.length} ideas for "${targetNiche}"`,
          lastError: null,
          updatedAt: new Date(),
        },
        $inc: { runsCompleted: 1 },
      }
    );

    if (latest.enabled) {
      scheduleNextTick(latest.intervalMinutes);
    }
  } catch (err) {
    if (tavilyCreditsSpent > 0 && err?.message !== 'Auto-Radar scan cancelled.') {
      await recordAutoUsage({ tavilyCredits: tavilyCreditsSpent }).catch(() => {});
    }

    const latest = await getOrCreateConfig();
    const nextRunAt = latest.enabled
      ? new Date(Date.now() + latest.intervalMinutes * 60 * 1000)
      : null;

    await AutoRadarConfig.updateOne(
      { key: 'global' },
      {
        $set: {
          nextNicheIndex: nextIndex,
          lastRunAt: new Date(),
          nextRunAt,
          ...(targetNiche ? { lastNiche: targetNiche } : {}),
          lastStatus: err?.name === 'AbortError' ? 'Stopped' : 'Error on last run',
          lastError: err?.message || 'Auto-Radar cycle failed.',
          updatedAt: new Date(),
        },
      }
    );

    if (latest.enabled) {
      scheduleNextTick(latest.intervalMinutes);
    }
  } finally {
    isRunningNow = false;
    currentRunningNiche = null;
    activeAbortController = null;
  }

  return getAutoRadarStatus();
}

export async function getAutoRadarStatus() {
  const doc = await getOrCreateConfig();
  const niches =
    Array.isArray(doc.niches) && doc.niches.length > 0 ? doc.niches : DEFAULT_NICHES;
  const discoveryMode = doc.discoveryMode || 'ai-dynamic';
  const nextNiche =
    discoveryMode === 'ai-dynamic'
      ? 'AI Dynamic Niche'
      : niches[doc.nextNicheIndex % niches.length];

  return {
    enabled: doc.enabled,
    discoveryMode,
    intervalMinutes: doc.intervalMinutes,
    niches,
    recentAutoNiches: doc.recentAutoNiches || [],
    nextNiche,
    provider: doc.provider,
    searchEngine: doc.searchEngine || 'free',
    isRunningNow,
    currentRunningNiche,
    lastRunAt: doc.lastRunAt,
    nextRunAt: doc.nextRunAt,
    lastNiche: doc.lastNiche,
    lastAiRationale: doc.lastAiRationale || null,
    lastStatus: doc.lastStatus,
    lastError: doc.lastError,
    runsCompleted: doc.runsCompleted,
  };
}

export async function updateAutoRadarConfig(updates = {}) {
  const current = await getOrCreateConfig();
  const patch = { updatedAt: new Date() };

  if (
    typeof updates.discoveryMode === 'string' &&
    VALID_DISCOVERY_MODES.has(updates.discoveryMode.trim())
  ) {
    patch.discoveryMode = updates.discoveryMode.trim();
  }

  if (typeof updates.intervalMinutes === 'number' && Number.isFinite(updates.intervalMinutes)) {
    patch.intervalMinutes = Math.min(10080, Math.max(5, Math.round(updates.intervalMinutes)));
  }

  if (Array.isArray(updates.niches)) {
    const cleaned = updates.niches
      .map((n) => (typeof n === 'string' ? n.trim() : ''))
      .filter((n) => n.length >= 2);
    const unique = [...new Set(cleaned)];
    if (unique.length > 0) {
      patch.niches = unique;
      patch.nextNicheIndex = 0;
    }
  }

  if (typeof updates.provider === 'string' && VALID_PROVIDERS.has(updates.provider.trim())) {
    patch.provider = updates.provider.trim();
  }

  if (
    typeof updates.searchEngine === 'string' &&
    VALID_SEARCH_ENGINES.has(updates.searchEngine.trim())
  ) {
    patch.searchEngine = updates.searchEngine.trim();
  }

  const nextEnabled =
    typeof updates.enabled === 'boolean' ? updates.enabled : current.enabled;
  const effectiveInterval = patch.intervalMinutes ?? current.intervalMinutes;
  patch.enabled = nextEnabled;

  if (!nextEnabled) {
    clearScheduledTimer();
    if (activeAbortController) {
      activeAbortController.abort();
    }
    patch.nextRunAt = null;
    patch.lastStatus = 'Paused';
  } else {
    patch.nextRunAt = new Date(Date.now() + effectiveInterval * 60 * 1000);
    if (!current.enabled) {
      patch.lastStatus =
        (patch.discoveryMode ?? current.discoveryMode) === 'ai-dynamic'
          ? 'Active — AI Dynamic Discovery'
          : 'Active — Watchlist Rotation';
      patch.lastError = null;
    }
  }

  await AutoRadarConfig.updateOne({ key: 'global' }, { $set: patch });

  if (nextEnabled) {
    const justEnabled = !current.enabled;
    const runImmediately = updates.runImmediately ?? justEnabled;
    if (runImmediately && !isRunningNow) {
      void runAutoRadarCycle();
    } else {
      scheduleNextTick(effectiveInterval);
    }
  }

  return getAutoRadarStatus();
}

export async function initAutoRadarScheduler() {
  const config = await getOrCreateConfig();
  if (!config.enabled) return;

  const now = Date.now();
  const dueMs = config.nextRunAt ? config.nextRunAt.getTime() - now : 0;
  if (dueMs <= 0) {
    void runAutoRadarCycle({ fromTimer: true });
  } else {
    clearScheduledTimer();
    scheduledTimer = setTimeout(() => {
      void runAutoRadarCycle({ fromTimer: true });
    }, dueMs);
  }
}
