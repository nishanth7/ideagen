import { AutoRadarConfig, DEFAULT_NICHES } from '../models/AutoRadarConfig.js';
import { AutoRadarRunLog } from '../models/AutoRadarRunLog.js';
import { Idea } from '../models/Idea.js';
import { UsageStat } from '../models/UsageStat.js';
import { fetchIndustryPainSignals } from './freeSearchService.js';
import {
  combineUsage,
  describeFilterStats,
  enrichIdeasWithCompetitors,
  finalizeExtractedIdeas,
  hasSufficientFreshSignal,
  loadRecentIdeasForDedupe,
} from './ideaPipelineService.js';
import { pickNextIndustryVertical } from './industryCatalog.js';
import { buildPreferenceGuidance, loadPreferenceProfile, pickVerticalWithPreferences } from './preferenceService.js';
import { enrichIdeasWithoutAi, extractIdeasWithoutAi, pickRuleBasedNiche } from './ruleBasedExtractor.js';
import { saveSearchResults, searchPainPointsWithEngine, VALID_SEARCH_ENGINES } from './searchProviderService.js';
import { extractIdeasWithProvider, suggestDynamicNicheWithProvider, VALID_PROVIDERS } from './aiProviderService.js';

const MAX_EXCLUDED_NICHES = 15;
const VALID_DISCOVERY_MODES = new Set(['ai-dynamic', 'watchlist']);

let scheduledTimer = null;
let activeAbortController = null;
let userStopped = false;
let isRunningNow = false;
let currentRunningNiche = null;
let consecutiveErrors = 0;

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
        useAi: true,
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

function getCooldownMs() {
  const raw = Number(process.env.AUTO_RADAR_COOLDOWN_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 60 * 1000;
}

const MAX_ERROR_BACKOFF_MS = 15 * 60 * 1000;

/**
 * Auto-Radar runs continuously while enabled: the next cycle starts a short
 * cooldown after the previous one ends. After consecutive failures (rate
 * limits, provider outages) the pause doubles, capped at 15 minutes.
 */
export function nextCycleDelayMs(errorsInARow = 0, cooldownMs = getCooldownMs()) {
  if (errorsInARow <= 0) return cooldownMs;
  const base = Math.max(cooldownMs, 30 * 1000);
  return Math.min(MAX_ERROR_BACKOFF_MS, base * 2 ** Math.min(errorsInARow, 10));
}

const MIN_QUOTA_PAUSE_MS = 5 * 60 * 1000;
const MAX_QUOTA_PAUSE_MS = 6 * 60 * 60 * 1000;

/**
 * When an AI provider says its quota is used up (HTTP 429 / RESOURCE_EXHAUSTED /
 * "quota"), return how long to pause: the provider's own "retry in 21m8s" or
 * "resets in 3h2m" hint, clamped to 5 min–6 h, or 1 h when it gives none.
 * Returns null for any other error.
 */
export function quotaPauseMs(err) {
  const msg = String(err?.message || '');
  const status = Number(err?.status ?? err?.statusCode);
  const isQuota = status === 429 || /resource_exhausted|quota/i.test(msg);
  if (!isQuota) return null;

  const m = msg.match(/(?:retry in|resets in)\s+(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:([\d.]+)s)?/i);
  let ms = 0;
  if (m) ms = ((Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0)) * 1000;
  if (!ms) ms = 60 * 60 * 1000;
  return Math.min(MAX_QUOTA_PAUSE_MS, Math.max(MIN_QUOTA_PAUSE_MS, Math.ceil(ms)));
}

function scheduleNextTick(delayMs = nextCycleDelayMs(consecutiveErrors)) {
  clearScheduledTimer();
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
  const niches = Array.isArray(config.niches) && config.niches.length > 0 ? config.niches : DEFAULT_NICHES;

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

  // Only the latest topics are off limits. Excluding every topic ever used pushed
  // the AI into ever smaller niches; repeats are caught by the duplicate checks.
  const excludedNiches = [...new Set(config.recentAutoNiches || [])].slice(0, MAX_EXCLUDED_NICHES);

  const useAi = config.useAi !== false;
  const suggestion = useAi
    ? await suggestDynamicNicheWithProvider({
        provider: config.provider || 'auto',
        targetIndustry: vertical.industry,
        excludedNiches,
        topIdeas: existingIdeas.slice(0, 8),
        trendingTitles: industrySignals.headlines,
        preferenceGuidance: buildPreferenceGuidance(profile),
        signal,
      })
    : {
        ...pickRuleBasedNiche({ vertical, recentAutoNiches: excludedNiches }),
        usage: null,
      };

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
  currentRunningNiche = (config.discoveryMode || 'ai-dynamic') === 'ai-dynamic' ? 'Picking fresh industry...' : null;
  activeAbortController = new AbortController();
  const signal = activeAbortController.signal;
  // Watchdog: no single cycle may hold the "running" lock forever.
  const watchdog = setTimeout(() => activeAbortController?.abort(), getMaxRunMs());
  let timedOut = false;
  signal.addEventListener(
    'abort',
    () => {
      timedOut = !userStopped;
    },
    { once: true }
  );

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

    const combinedSnippets = mergeUniqueSnippets(searchResult.snippets, resolved.industrySnippets);

    if (combinedSnippets.length > 0) {
      await saveSearchResults(targetNiche, combinedSnippets, searchResult.sourceEngine || activeSearchEngine);
    }

    if (signal.aborted) {
      await recordAutoUsage({ tavilyCredits: tavilyCreditsSpent });
      throw new Error('Auto-Radar scan cancelled.');
    }

    if (combinedSnippets.length < 2) {
      await recordAutoUsage({ tavilyCredits: tavilyCreditsSpent });
      throw new Error(`Too few distinct pain-point threads found for "${targetNiche}" (${combinedSnippets.length}).`);
    }

    const freshness = hasSufficientFreshSignal(combinedSnippets, existingIdeas);
    if (!freshness.ok) {
      await recordAutoUsage({ tavilyCredits: tavilyCreditsSpent });
      const latestSkipped = await getOrCreateConfig();
      const updatedRecentNiches = resolved.isAiDynamic
        ? [targetNiche, ...(latestSkipped.recentAutoNiches || []).filter((n) => n !== targetNiche)].slice(0, 35)
        : latestSkipped.recentAutoNiches || [];
      const updatedRecentIndustries =
        resolved.isAiDynamic && targetIndustry
          ? [targetIndustry, ...(latestSkipped.recentIndustries || []).filter((i) => i !== targetIndustry)].slice(0, 12)
          : latestSkipped.recentIndustries || [];
      await AutoRadarConfig.updateOne(
        { key: 'global' },
        {
          $set: {
            nextNicheIndex: nextIndex,
            recentAutoNiches: updatedRecentNiches,
            recentIndustries: updatedRecentIndustries,
            lastRunAt: new Date(),
            nextRunAt: latestSkipped.enabled ? new Date(Date.now() + nextCycleDelayMs(0)) : null,
            lastNiche: targetNiche,
            lastIndustry: targetIndustry,
            lastAiRationale: resolved.rationale,
            lastStatus: `Skipped "${targetNiche}" pre-AI (${freshness.reason})`,
            lastError: null,
            updatedAt: new Date(),
          },
          $inc: { runsCompleted: 1 },
        }
      );
      await AutoRadarRunLog.create({
        industry: targetIndustry || '',
        niche: targetNiche,
        searchEngine: searchResult.sourceEngine || activeSearchEngine,
        provider: config.provider || 'auto',
        snippetsFound: combinedSnippets.length,
        ideasSaved: 0,
        duplicatesFiltered: 0,
        tokensUsed: resolved.suggestionUsage?.totalTokens || 0,
        tavilyCredits: tavilyCreditsSpent,
        status: 'skipped',
        rationale: resolved.rationale || null,
        filterNote: freshness.reason,
      }).catch(() => {});
      if (latestSkipped.enabled) scheduleNextTick();
      return getAutoRadarStatus();
    }

    const useAi = config.useAi !== false;
    let extractedIdeas = [];
    let rejectedNoEvidence = 0;
    let extractUsage = null;
    let fallbackUsed = false;

    if (useAi) {
      const aiResult = await extractIdeasWithProvider(targetNiche, combinedSnippets, {
        provider: config.provider || 'auto',
        industry: targetIndustry || '',
        researchDepth: 'deep',
        searchEngine: activeSearchEngine,
        existingIdeas,
        preferenceGuidance: buildPreferenceGuidance(profile),
        signal,
      });
      extractedIdeas = aiResult.ideas;
      rejectedNoEvidence = aiResult.rejectedNoEvidence || 0;
      extractUsage = aiResult.usage;
      fallbackUsed = Boolean(aiResult.fallbackUsed);
    } else {
      const ruleResult = extractIdeasWithoutAi(targetNiche, combinedSnippets, {
        industry: targetIndustry || '',
      });
      extractedIdeas = ruleResult.ideas;
      rejectedNoEvidence = ruleResult.rejectedNoEvidence || 0;
    }

    if (signal.aborted) {
      await recordAutoUsage({
        tavilyCredits: tavilyCreditsSpent,
        geminiUsage: extractUsage,
      });
      throw new Error('Auto-Radar scan cancelled.');
    }

    const activeProvider = useAi ? (fallbackUsed ? 'antigravity-cli' : config.provider || 'auto') : 'no-ai';
    const finalized = await finalizeExtractedIdeas({
      ideas: extractedIdeas,
      existingIdeas,
      sourceSnippets: combinedSnippets,
      rejectedNoEvidence,
      provider: activeProvider,
      profile,
      useAi,
      signal,
    });
    const enriched = useAi
      ? await enrichIdeasWithCompetitors(finalized.ideas, {
          provider: activeProvider,
          searchEngine: activeSearchEngine,
          signal,
        })
      : await enrichIdeasWithoutAi(finalized.ideas, {
          searchEngine: activeSearchEngine,
          signal,
        });
    tavilyCreditsSpent += enriched.tavilyCreditsUsed || 0;
    const uniqueIdeas = enriched.ideas;
    const s = finalized.stats;
    const totalFiltered =
      s.rejectedNoEvidence +
      s.rejectedLowQuality +
      (s.rejectedNotSellable || 0) +
      s.duplicates +
      s.similarToRejected +
      s.rejectedUnsupported +
      (s.rejectedTooNarrow || 0) +
      (s.rejectedNoDemand || 0) +
      (s.rejectedNoChannel || 0);
    const redditDown = (searchResult.sourceStatus || []).some((x) => !x.ok && /^Reddit/.test(x.source));
    const filterNote = [describeFilterStats(s), redditDown ? 'Reddit unavailable, so results are thinner' : '']
      .filter(Boolean)
      .join(', ');
    const aiUsage = combineUsage(extractUsage, finalized.usage, enriched.usage);

    if (uniqueIdeas.length > 0) {
      await Idea.insertMany(uniqueIdeas);
    }

    await recordAutoUsage({
      tavilyCredits: tavilyCreditsSpent,
      geminiUsage: aiUsage,
      completedScan: true,
    });

    consecutiveErrors = 0;
    const latest = await getOrCreateConfig();
    const nextRunAt = latest.enabled ? new Date(Date.now() + nextCycleDelayMs(0)) : null;

    const updatedRecentNiches = resolved.isAiDynamic
      ? [targetNiche, ...(latest.recentAutoNiches || []).filter((n) => n !== targetNiche)].slice(0, 35)
      : latest.recentAutoNiches || [];

    const updatedRecentIndustries =
      resolved.isAiDynamic && targetIndustry
        ? [targetIndustry, ...(latest.recentIndustries || []).filter((i) => i !== targetIndustry)].slice(0, 12)
        : latest.recentIndustries || [];

    const skipSuffix = filterNote ? ` (${filterNote})` : '';
    const modeTag = useAi ? '' : ' [No-AI]';
    const statusText =
      uniqueIdeas.length > 0
        ? `Saved ${uniqueIdeas.length} broad-market ideas in ${targetIndustry}${modeTag}${skipSuffix}`
        : `No broad, paid-for ideas in "${targetNiche}"${modeTag}${skipSuffix}`;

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

    const totalTokens = (resolved.suggestionUsage?.totalTokens || 0) + (aiUsage?.totalTokens || 0);

    await AutoRadarRunLog.create({
      industry: targetIndustry || '',
      niche: targetNiche,
      searchEngine: searchResult.sourceEngine || activeSearchEngine,
      provider: useAi ? extractUsage?.provider || config.provider || 'auto' : 'no-ai',
      snippetsFound: combinedSnippets.length,
      ideasSaved: uniqueIdeas.length,
      duplicatesFiltered: totalFiltered,
      tokensUsed: totalTokens,
      tavilyCredits: tavilyCreditsSpent,
      status: uniqueIdeas.length > 0 ? 'success' : 'skipped',
      rationale: resolved.rationale || null,
      filterNote: filterNote || null,
    }).catch(() => {});

    if (latest.enabled) {
      scheduleNextTick();
    }
  } catch (caught) {
    let err = caught;
    if (tavilyCreditsSpent > 0 && err?.message !== 'Auto-Radar scan cancelled.') {
      await recordAutoUsage({ tavilyCredits: tavilyCreditsSpent }).catch(() => {});
    }

    const isStopped = !timedOut && (err?.name === 'AbortError' || err?.message === 'Auto-Radar scan cancelled.');
    // "Too few threads" just means a thin niche: move on at the normal pace.
    const isThinNiche = /^Too few distinct pain-point threads/.test(err?.message || '');
    // A used-up AI quota will not recover by retrying: wait until it resets.
    const quotaMs = isStopped ? null : quotaPauseMs(err);
    if (!isStopped && !isThinNiche && quotaMs === null) consecutiveErrors += 1;

    const latest = await getOrCreateConfig();
    const nextDelayMs = quotaMs ?? nextCycleDelayMs(consecutiveErrors);
    const nextRunAt = latest.enabled ? new Date(Date.now() + nextDelayMs) : null;
    if (quotaMs !== null) {
      err = new Error(
        `AI provider quota used up (the Gemini free tier allows only a few cycles a day). Pausing ${Math.round(quotaMs / 60000)} min.`
      );
    }

    const updatedRecentIndustries =
      targetIndustry && targetIndustry !== 'Custom Watchlist'
        ? [targetIndustry, ...(latest.recentIndustries || []).filter((i) => i !== targetIndustry)].slice(0, 12)
        : latest.recentIndustries || [];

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
          lastStatus: isStopped
            ? 'Stopped'
            : isThinNiche
              ? 'Too little evidence, moving to the next niche'
              : quotaMs !== null
                ? 'Waiting for AI quota to reset'
                : 'Error on last run',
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
      status: isStopped ? 'stopped' : isThinNiche ? 'skipped' : 'error',
      error: err?.message || 'Auto-Radar cycle failed.',
    }).catch(() => {});

    if (latest.enabled) {
      scheduleNextTick(nextDelayMs);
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
  const niches = Array.isArray(doc.niches) && doc.niches.length > 0 ? doc.niches : DEFAULT_NICHES;
  const discoveryMode = doc.discoveryMode || 'ai-dynamic';
  const useAi = doc.useAi !== false;
  const nextNiche =
    discoveryMode === 'ai-dynamic'
      ? useAi
        ? 'Next Distinct Industry (AI)'
        : 'Next Distinct Industry (No-AI)'
      : niches[doc.nextNicheIndex % niches.length];

  return {
    enabled: doc.enabled,
    discoveryMode,
    useAi,
    continuous: true,
    cooldownSeconds: Math.round(getCooldownMs() / 1000),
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

  if (typeof updates.discoveryMode === 'string' && VALID_DISCOVERY_MODES.has(updates.discoveryMode.trim())) {
    patch.discoveryMode = updates.discoveryMode.trim();
  }

  if (typeof updates.useAi === 'boolean') {
    patch.useAi = updates.useAi;
  }

  if (Array.isArray(updates.niches)) {
    const cleaned = updates.niches.map((n) => (typeof n === 'string' ? n.trim() : '')).filter((n) => n.length >= 2);
    const unique = [...new Set(cleaned)];
    if (unique.length > 0) {
      patch.niches = unique;
      patch.nextNicheIndex = 0;
    }
  }

  if (typeof updates.provider === 'string' && VALID_PROVIDERS.has(updates.provider.trim())) {
    patch.provider = updates.provider.trim();
  }

  if (typeof updates.searchEngine === 'string' && VALID_SEARCH_ENGINES.has(updates.searchEngine.trim())) {
    patch.searchEngine = updates.searchEngine.trim();
  }

  const nextEnabled = typeof updates.enabled === 'boolean' ? updates.enabled : current.enabled;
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
    patch.nextRunAt = isRunningNow ? null : new Date(Date.now() + nextCycleDelayMs(0));
    if (!current.enabled) {
      consecutiveErrors = 0;
      patch.lastStatus =
        (patch.discoveryMode ?? current.discoveryMode) === 'ai-dynamic'
          ? 'Active — continuous multi-industry AI discovery'
          : 'Active — continuous watchlist rotation';
      patch.lastError = null;
    }
  }

  await AutoRadarConfig.updateOne({ key: 'global' }, { $set: patch });

  if (nextEnabled) {
    const justEnabled = !current.enabled;
    const runImmediately = updates.runImmediately ?? justEnabled;
    if (runImmediately && !isRunningNow) {
      void runAutoRadarCycle();
    } else if (!isRunningNow && !scheduledTimer) {
      // A running cycle schedules the next one itself when it finishes.
      scheduleNextTick();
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

  // Continuous mode: resume right away (after a short pause so the server
  // finishes booting), whatever the old schedule said.
  scheduleNextTick(Math.min(nextCycleDelayMs(0), 10 * 1000));
}
