import { AutoRadarConfig, DEFAULT_NICHES } from '../models/AutoRadarConfig.js';
import { AutoRadarRunLog } from '../models/AutoRadarRunLog.js';
import { Idea } from '../models/Idea.js';
import { UsageStat } from '../models/UsageStat.js';
import { fetchIndustryPainSignals } from './freeSearchService.js';
import {
  combineUsage,
  describeFilterStats,
  finalizeExtractedIdeas,
  loadRecentIdeasForDedupe,
} from './ideaPipelineService.js';
import { pickNextIndustryVertical } from './industryCatalog.js';
import {
  buildPreferenceGuidance,
  loadPreferenceProfile,
  pickVerticalWithPreferences,
} from './preferenceService.js';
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
let userStopped = false;
let isRunningNow = false;
let currentRunningNiche = null;

function getMaxRunMs() {
  const raw = Number(process.env.AUTO_RADAR_MAX_RUN_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : 15 * 60 * 1000;
}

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
        recentIndustries: [],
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

function mergeUniqueSnippets(primarySnippets = [], fallbackSnippets = []) {
  const merged = [];
  const seenUrls = new Set();

  for (const item of [...primarySnippets, ...fallbackSnippets]) {
    if (!item?.url || seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    merged.push(item);
  }

  return merged.slice(0, 30);
}

async function resolveNextTargetNiche(config, existingIdeas, signal, profile = null) {
  const mode = config.discoveryMode || 'ai-dynamic';
  const niches =
    Array.isArray(config.niches) && config.niches.length > 0
      ? config.niches
      : DEFAULT_NICHES;

  if (mode === 'watchlist') {
    const index = config.nextNicheIndex % niches.length;
    return {
      targetNiche: niches[index],
      targetIndustry: 'Custom Watchlist',
      subreddits: [],
      industrySnippets: [],
      nextIndex: (index + 1) % niches.length,
      rationale: 'From your custom watchlist queue.',
      suggestionUsage: null,
      isAiDynamic: false,
    };
  }

  const vertical = pickNextIndustryVertical(config.recentIndustries || [], (pool) =>
    pickVerticalWithPreferences(pool, profile)
  );

  await AutoRadarConfig.updateOne(
    { key: 'global' },
    {
      $set: {
        lastStatus: `Inspecting live threads in "${vertical.industry}"...`,
        lastError: null,
        updatedAt: new Date(),
      },
    }
  );

  const industrySignals = await fetchIndustryPainSignals(vertical, signal).catch(() => ({
    headlines: [],
    snippets: [],
  }));

  const excludedNiches = [
    ...new Set([
      ...(config.recentAutoNiches || []),
      ...existingIdeas.map((i) => i.niche).filter(Boolean),
    ]),
  ].slice(0, 35);

  const suggestion = await suggestDynamicNicheWithProvider({
    provider: config.provider || 'auto',
    targetIndustry: vertical.industry,
    excludedNiches,
    topIdeas: existingIdeas.slice(0, 8),
    trendingTitles: industrySignals.headlines,
    preferenceGuidance: buildPreferenceGuidance(profile),
    signal,
  });

  return {
    targetNiche: suggestion.niche,
    targetIndustry: vertical.industry,
    subreddits: vertical.subreddits,
    industrySnippets: industrySignals.snippets,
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
      ? 'Picking fresh industry...'
      : null;
  activeAbortController = new AbortController();
  const signal = activeAbortController.signal;
  // Watchdog: no single cycle may hold the "running" lock forever.
  const watchdog = setTimeout(() => activeAbortController?.abort(), getMaxRunMs());
  let timedOut = false;
  signal.addEventListener('abort', () => {
    timedOut = !userStopped;
  }, { once: true });

  let tavilyCreditsSpent = 0;
  let targetNiche = null;
  let targetIndustry = null;
  let nextIndex = config.nextNicheIndex;

  try {
    const existingIdeas = await loadRecentIdeasForDedupe();
    const profile = await loadPreferenceProfile().catch(() => null);

    const resolved = await resolveNextTargetNiche(config, existingIdeas, signal, profile);
    targetNiche = resolved.targetNiche;
    targetIndustry = resolved.targetIndustry;
    nextIndex = resolved.nextIndex;
    currentRunningNiche = `${targetIndustry}: ${targetNiche}`;

    if (resolved.suggestionUsage) {
      await recordAutoUsage({ geminiUsage: resolved.suggestionUsage });
    }

    await AutoRadarConfig.updateOne(
      { key: 'global' },
      {
        $set: {
          lastStatus: `Scanning "${targetNiche}" (${targetIndustry})...`,
          lastAiRationale: resolved.rationale,
          lastError: null,
          updatedAt: new Date(),
        },
      }
    );

    const activeSearchEngine = config.searchEngine || 'free';
    const searchResult = await searchPainPointsWithEngine(targetNiche, {
      searchEngine: activeSearchEngine,
      researchDepth: 'deep',
      subreddits: resolved.subreddits,
      signal,
    });
    tavilyCreditsSpent = searchResult.creditsUsed;

    const combinedSnippets = mergeUniqueSnippets(
      searchResult.snippets,
      resolved.industrySnippets
    );

    if (combinedSnippets.length > 0) {
      await saveSearchResults(
        targetNiche,
        combinedSnippets,
        searchResult.sourceEngine || activeSearchEngine
      );
    }

    if (signal.aborted) {
      await recordAutoUsage({ tavilyCredits: tavilyCreditsSpent });
      throw new Error('Auto-Radar scan cancelled.');
    }

    if (combinedSnippets.length < 2) {
      await recordAutoUsage({ tavilyCredits: tavilyCreditsSpent });
      throw new Error(
        `Too few distinct pain-point threads found for "${targetNiche}" (${combinedSnippets.length}).`
      );
    }

    const aiResult = await extractIdeasWithProvider(targetNiche, combinedSnippets, {
      provider: config.provider || 'auto',
      industry: targetIndustry || '',
      researchDepth: 'deep',
      existingIdeas,
      preferenceGuidance: buildPreferenceGuidance(profile),
      signal,
    });

    if (signal.aborted) {
      await recordAutoUsage({
        tavilyCredits: tavilyCreditsSpent,
        geminiUsage: aiResult.usage,
      });
      throw new Error('Auto-Radar scan cancelled.');
    }

    const finalized = await finalizeExtractedIdeas({
      ideas: aiResult.ideas,
      existingIdeas,
      rejectedNoEvidence: aiResult.rejectedNoEvidence || 0,
      provider: aiResult.fallbackUsed ? 'antigravity-cli' : config.provider || 'auto',
      profile,
      signal,
    });
    const uniqueIdeas = finalized.ideas;
    const s = finalized.stats;
    const totalFiltered =
      s.rejectedNoEvidence + s.rejectedLowQuality + s.duplicates + s.similarToRejected + s.rejectedUnsupported;
    const filterNote = describeFilterStats(s);
    const aiUsage = combineUsage(aiResult.usage, finalized.usage);

    if (uniqueIdeas.length > 0) {
      await Idea.insertMany(uniqueIdeas);
    }

    await recordAutoUsage({
      tavilyCredits: tavilyCreditsSpent,
      geminiUsage: aiUsage,
      completedScan: true,
    });

    const latest = await getOrCreateConfig();
    const nextRunAt = latest.enabled
      ? new Date(Date.now() + latest.intervalMinutes * 60 * 1000)
      : null;

    const updatedRecentNiches = resolved.isAiDynamic
      ? [targetNiche, ...(latest.recentAutoNiches || []).filter((n) => n !== targetNiche)].slice(0, 35)
      : latest.recentAutoNiches || [];

    const updatedRecentIndustries = resolved.isAiDynamic && targetIndustry
      ? [targetIndustry, ...(latest.recentIndustries || []).filter((i) => i !== targetIndustry)].slice(0, 12)
      : latest.recentIndustries || [];

    const skipSuffix = filterNote ? ` (filtered: ${filterNote})` : '';
    const statusText =
      uniqueIdeas.length > 0
        ? `Saved ${uniqueIdeas.length} solo-friendly ideas in ${targetIndustry}${skipSuffix}`
        : `No evidence-backed solo ideas in "${targetNiche}"${skipSuffix}`;

    await AutoRadarConfig.updateOne(
      { key: 'global' },
      {
        $set: {
          nextNicheIndex: nextIndex,
          recentAutoNiches: updatedRecentNiches,
          recentIndustries: updatedRecentIndustries,
          lastRunAt: new Date(),
          nextRunAt,
          lastNiche: targetNiche,
          lastIndustry: targetIndustry,
          lastAiRationale: resolved.rationale,
          lastStatus: statusText,
          lastError: null,
          updatedAt: new Date(),
        },
        $inc: { runsCompleted: 1 },
      }
    );

    const totalTokens =
      (resolved.suggestionUsage?.totalTokens || 0) + (aiUsage?.totalTokens || 0);

    await AutoRadarRunLog.create({
      industry: targetIndustry || '',
      niche: targetNiche,
      searchEngine: searchResult.sourceEngine || activeSearchEngine,
      provider: aiResult.usage?.provider || config.provider || 'auto',
      snippetsFound: combinedSnippets.length,
      ideasSaved: uniqueIdeas.length,
      duplicatesFiltered: totalFiltered,
      tokensUsed: totalTokens,
      tavilyCredits: tavilyCreditsSpent,
      status: uniqueIdeas.length > 0 ? 'success' : 'skipped',
      rationale: resolved.rationale || null,
    }).catch(() => {});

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

    const updatedRecentIndustries =
      targetIndustry && targetIndustry !== 'Custom Watchlist'
        ? [targetIndustry, ...(latest.recentIndustries || []).filter((i) => i !== targetIndustry)].slice(0, 12)
        : latest.recentIndustries || [];

    const isStopped =
      !timedOut && (err?.name === 'AbortError' || err?.message === 'Auto-Radar scan cancelled.');
    if (timedOut) {
      err = new Error(`Auto-Radar cycle exceeded ${Math.round(getMaxRunMs() / 60000)} min and was stopped.`);
    }

    await AutoRadarConfig.updateOne(
      { key: 'global' },
      {
        $set: {
          nextNicheIndex: nextIndex,
          recentIndustries: updatedRecentIndustries,
          lastRunAt: new Date(),
          nextRunAt,
          ...(targetNiche ? { lastNiche: targetNiche } : {}),
          ...(targetIndustry ? { lastIndustry: targetIndustry } : {}),
          lastStatus: isStopped ? 'Stopped' : 'Error on last run',
          lastError: err?.message || 'Auto-Radar cycle failed.',
          updatedAt: new Date(),
        },
      }
    );

    await AutoRadarRunLog.create({
      industry: targetIndustry || '',
      niche: targetNiche || '',
      searchEngine: config.searchEngine || 'free',
      provider: config.provider || 'auto',
      snippetsFound: 0,
      ideasSaved: 0,
      duplicatesFiltered: 0,
      tokensUsed: 0,
      tavilyCredits: tavilyCreditsSpent,
      status: isStopped ? 'stopped' : 'error',
      error: err?.message || 'Auto-Radar cycle failed.',
    }).catch(() => {});

    if (latest.enabled) {
      scheduleNextTick(latest.intervalMinutes);
    }
  } finally {
    clearTimeout(watchdog);
    userStopped = false;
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
      ? 'Next Distinct Industry (AI)'
      : niches[doc.nextNicheIndex % niches.length];

  return {
    enabled: doc.enabled,
    discoveryMode,
    intervalMinutes: doc.intervalMinutes,
    niches,
    recentAutoNiches: doc.recentAutoNiches || [],
    recentIndustries: doc.recentIndustries || [],
    nextNiche,
    provider: doc.provider,
    searchEngine: doc.searchEngine || 'free',
    isRunningNow,
    currentRunningNiche,
    lastRunAt: doc.lastRunAt,
    nextRunAt: doc.nextRunAt,
    lastNiche: doc.lastNiche,
    lastIndustry: doc.lastIndustry || null,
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
      userStopped = true;
      activeAbortController.abort();
    }
    patch.nextRunAt = null;
    patch.lastStatus = 'Paused';
  } else {
    patch.nextRunAt = new Date(Date.now() + effectiveInterval * 60 * 1000);
    if (!current.enabled) {
      patch.lastStatus =
        (patch.discoveryMode ?? current.discoveryMode) === 'ai-dynamic'
          ? 'Active — Multi-Industry AI Discovery'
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

export async function getAutoRadarHistory(limit = 20) {
  return AutoRadarRunLog.find()
    .sort({ createdAt: -1 })
    .limit(Math.min(50, Math.max(1, Number(limit) || 20)))
    .lean();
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
