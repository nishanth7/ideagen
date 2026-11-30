function stripHtml(input) {
  return String(input || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&#x200B;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJsonSafe(url, signal) {
  const response = await fetch(url, {
    signal,
    headers: {
      'User-Agent': 'PainPointRadar/1.0 (personal market research app)',
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

/**
 * Mine 1-star to 3-star complaints from Apple App Store software reviews for B2B/prosumer apps.
 * Zero API keys and zero external credits.
 * @param {string} niche
 * @param {AbortSignal} [signal]
 */
export async function mineAppStoreLowStarReviews(niche, signal) {
  const clean = String(niche || '')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
  if (!clean) return [];

  const searchData = await fetchJsonSafe(
    `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&entity=software&limit=4`,
    signal
  );

  const apps = Array.isArray(searchData?.results) ? searchData.results : [];
  if (apps.length === 0) return [];

  const reviewResults = await Promise.allSettled(
    apps.slice(0, 3).map(async (app) => {
      const appId = app.trackId;
      const appName = app.trackName || 'App';
      const appUrl = app.trackViewUrl || `https://apps.apple.com/us/app/id${appId}`;
      if (!appId) return [];

      const feed = await fetchJsonSafe(
        `https://itunes.apple.com/us/rss/customerreviews/id=${appId}/sortBy=mostRecent/json`,
        signal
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

        complaints.push({
          title: `[${appName} · ${rating}★ App Store Review] ${reviewTitle || 'User complaint'}`,
          url: appUrl,
          content: `[Competitor App: ${appName}] ${combined}`.slice(0, 750),
          query: `App Store 1–3★ Reviews: ${appName}`,
          painScore: rating === 1 ? 7 : 5,
        });

        if (complaints.length >= 2) break;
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
 */
export async function mineWordPressPluginGaps(niche, signal) {
  const clean = String(niche || '')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
  if (!clean) return [];

  const data = await fetchJsonSafe(
    `https://api.wordpress.org/plugins/info/1.2/?action=query_plugins&request[search]=${encodeURIComponent(clean)}&request[per_page]=5`,
    signal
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
    const unresolvedRatio =
      supportThreads > 0 ? (supportThreads - resolvedThreads) / supportThreads : 0;

    if (ratingPct >= 86 && unresolvedRatio < 0.5) continue;

    const name = stripHtml(plugin.name || plugin.slug || 'WordPress Plugin');
    const desc = stripHtml(plugin.short_description || '');
    const url = `https://wordpress.org/plugins/${plugin.slug}/`;

    items.push({
      title: `[WordPress Gap · ${(ratingPct / 20).toFixed(1)}★, ${installs.toLocaleString()}+ installs] ${name}`,
      url,
      content: `${name} (${installs.toLocaleString()}+ active installs, ${(ratingPct / 20).toFixed(1)}/5★ across ${numRatings} reviews, ${supportThreads - resolvedThreads} unresolved support threads): ${desc}`.slice(0, 750),
      query: `WordPress Plugin Gaps: ${clean}`,
      painScore: ratingPct < 75 ? 6 : 4,
    });
  }

  return items.slice(0, 3);
}

/**
 * Combined zero-credit review & software-gap miner.
 */
export async function mineSoftwareReviewGaps(niche, signal) {
  const [appStore, wpPlugins] = await Promise.allSettled([
    mineAppStoreLowStarReviews(niche, signal),
    mineWordPressPluginGaps(niche, signal),
  ]);

  const items = [];
  if (appStore.status === 'fulfilled') items.push(...appStore.value);
  if (wpPlugins.status === 'fulfilled') items.push(...wpPlugins.value);
  return items;
}
