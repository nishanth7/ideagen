import { fetchJsonSafe, stripHtml } from './webFetchUtils.js';

/**
 * Mine 1-star to 3-star complaints from Apple App Store software reviews for B2B/prosumer apps.
 * Zero API keys and zero external credits.
 * @param {string} niche
 * @param {AbortSignal} [signal]
 * @param {{ deep?: boolean }} [options]
 */
export async function mineAppStoreLowStarReviews(niche, signal, { deep = true } = {}) {
  const clean = String(niche || '')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
  if (!clean) return [];

  const searchLimit = deep ? 6 : 4;
  const searchData = await fetchJsonSafe(
    `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&entity=software&limit=${searchLimit}`,
    { signal }
  );

  const apps = Array.isArray(searchData?.results) ? searchData.results : [];
  if (apps.length === 0) return [];

  const appsToInspect = deep ? 4 : 3;
  const maxComplaintsPerApp = deep ? 3 : 2;

  const reviewResults = await Promise.allSettled(
    apps.slice(0, appsToInspect).map(async (app) => {
      const appId = app.trackId;
      const appName = app.trackName || 'App';
      const appPrice = app.formattedPrice || 'Free';
      const ratingCount = Number(app.userRatingCount) || 0;
      const appUrl = app.trackViewUrl || `https://apps.apple.com/us/app/id${appId}`;
      if (!appId) return [];

      const feed = await fetchJsonSafe(
        `https://itunes.apple.com/us/rss/customerreviews/id=${appId}/sortBy=mostRecent/json`,
        { signal }
      );

      const entries = Array.isArray(feed?.feed?.entry) ? feed.feed.entry : [];
      const complaints = [];

      for (const entry of entries) {
        const rating = Number(entry?.['im:rating']?.label);
        if (!Number.isFinite(rating) || rating > 3) continue;

        const reviewTitle = stripHtml(entry?.title?.label || '');
        const reviewBody = stripHtml(entry?.content?.label || '');
        const combined = reviewTitle ? `${reviewTitle} — ${reviewBody}` : reviewBody;
        if (combined.length < 55) continue;

        // Each review needs its own URL, otherwise URL-based dedupe keeps only one per app
        // and the AI cannot cite individual complaints.
        const reviewId = entry?.id?.label ? String(entry.id.label) : String(complaints.length + 1);
        const updated = entry?.updated?.label ? new Date(entry.updated.label) : null;

        complaints.push({
          title: `[App Store ${rating}★ · ${appName}] ${reviewTitle || 'User complaint'}`,
          url: `${appUrl}#review-${encodeURIComponent(reviewId)}`,
          postedAt: updated && !Number.isNaN(updated.getTime()) ? updated.toISOString() : null,
          engagement: { score: Number(entry?.['im:voteSum']?.label) || 0, comments: 0 },
          platform: 'App Store',
          content:
            `[Competitor App: ${appName} | Price: ${appPrice} | ${ratingCount.toLocaleString()} reviews] ${combined}`.slice(
              0,
              950
            ),
          query: `App Store 1–3★ Reviews: ${appName}`,
          painScore: rating === 1 ? 8 : 6,
        });

        if (complaints.length >= maxComplaintsPerApp) break;
      }

      return complaints;
    })
  );

  const items = [];
  for (const outcome of reviewResults) {
    if (outcome.status === 'fulfilled') {
      items.push(...outcome.value);
    }
  }
  return items;
}

/**
 * Mine WordPress.org Plugin Directory for high-install, low-rated or problem-prone SMB plugins.
 * @param {string} niche
 * @param {AbortSignal} [signal]
 * @param {{ deep?: boolean }} [options]
 */
export async function mineWordPressPluginGaps(niche, signal, { deep = true } = {}) {
  const clean = String(niche || '')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
  if (!clean) return [];

  const perPage = deep ? 8 : 5;
  const data = await fetchJsonSafe(
    `https://api.wordpress.org/plugins/info/1.2/?action=query_plugins&request[search]=${encodeURIComponent(clean)}&request[per_page]=${perPage}`,
    { signal }
  );

  const plugins = Array.isArray(data?.plugins) ? data.plugins : [];
  const items = [];

  for (const plugin of plugins) {
    const installs = Number(plugin.active_installs) || 0;
    const ratingPct = Number(plugin.rating) || 0; // 0-100
    const numRatings = Number(plugin.num_ratings) || 0;
    const supportThreads = Number(plugin.support_threads) || 0;
    const resolvedThreads = Number(plugin.support_threads_resolved) || 0;

    if (installs < 500 || numRatings < 5) continue;
    const unresolvedRatio = supportThreads > 0 ? (supportThreads - resolvedThreads) / supportThreads : 0;

    if (ratingPct >= 88 && unresolvedRatio < 0.45) continue;

    const name = stripHtml(plugin.name || plugin.slug || 'WordPress Plugin');
    const desc = stripHtml(plugin.short_description || '');
    const url = `https://wordpress.org/plugins/${plugin.slug}/`;

    items.push({
      title: `[WordPress Gap · ${(ratingPct / 20).toFixed(1)}★, ${installs.toLocaleString()}+ installs] ${name}`,
      url,
      platform: 'WordPress',
      content:
        `${name} (${installs.toLocaleString()}+ active installs, ${(ratingPct / 20).toFixed(1)}/5★ across ${numRatings} reviews, ${supportThreads - resolvedThreads} unresolved support threads): ${desc}`.slice(
          0,
          950
        ),
      query: `WordPress Plugin Gaps: ${clean}`,
      painScore: ratingPct < 75 ? 7 : 5,
      engagement: { score: numRatings, comments: supportThreads },
    });
  }

  return items.slice(0, deep ? 5 : 3);
}

/**
 * Combined zero-credit review & software-gap miner.
 */
export async function mineSoftwareReviewGaps(niche, signal, options = {}) {
  const [appStore, wpPlugins] = await Promise.allSettled([
    mineAppStoreLowStarReviews(niche, signal, options),
    mineWordPressPluginGaps(niche, signal, options),
  ]);

  const results = [];
  if (appStore.status === 'fulfilled') results.push(...appStore.value);
  if (wpPlugins.status === 'fulfilled') results.push(...wpPlugins.value);
  return results;
}
