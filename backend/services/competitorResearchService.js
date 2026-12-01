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

async function fetchJsonSafe(url, signal, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'PainPointRadar/1.0 (personal market research app)',
        Accept: 'application/json',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

function buildSearchTermFromIdea(idea) {
  const raw = String(idea?.niche || '').trim();
  const words = raw
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (words.length >= 2) {
    return words.slice(0, 3).join(' ');
  }
  const pitchWords = String(idea?.proposedMicroSaaS || idea?.problemSummary || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  return pitchWords.slice(0, 3).join(' ') || raw || 'small business software';
}

async function searchAppStoreCompetitors(query, signal) {
  const data = await fetchJsonSafe(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=software&limit=5`,
    signal
  );
  const results = Array.isArray(data?.results) ? data.results : [];
  return results.map((app) => {
    const ratings = Number(app.userRatingCount) || 0;
    const avg = Number(app.averageUserRating) || 0;
    const price = app.formattedPrice || 'Free';
    const desc = stripHtml(app.description || '').slice(0, 260);
    return {
      source: 'App Store',
      name: app.trackName || 'App',
      url: app.trackViewUrl || '',
      summary: `App Store (${app.sellerName || 'Vendor'}) | Price: ${price} | Rating: ${avg.toFixed(1)}★ (${ratings.toLocaleString()} reviews) | ${desc}`,
    };
  });
}

async function searchWordPressCompetitors(query, signal) {
  const data = await fetchJsonSafe(
    `https://api.wordpress.org/plugins/info/1.2/?action=query_plugins&request[search]=${encodeURIComponent(query)}&request[per_page]=5`,
    signal
  );
  const plugins = Array.isArray(data?.plugins) ? data.plugins : [];
  return plugins
    .filter((p) => (Number(p.active_installs) || 0) >= 100)
    .slice(0, 4)
    .map((plugin) => {
      const name = stripHtml(plugin.name || plugin.slug || 'Plugin');
      const installs = Number(plugin.active_installs) || 0;
      const ratingPct = Number(plugin.rating) || 0;
      const numRatings = Number(plugin.num_ratings) || 0;
      const desc = stripHtml(plugin.short_description || '').slice(0, 220);
      return {
        source: 'WordPress Plugins',
        name,
        url: plugin.homepage || `https://wordpress.org/plugins/${plugin.slug}/`,
        summary: `WordPress Plugin | Active installs: ${installs.toLocaleString()}+ | Rating: ${(ratingPct / 20).toFixed(1)}★ (${numRatings} reviews) | ${desc}`,
      };
    });
}

async function searchHackerNewsCompetitors(query, signal) {
  const data = await fetchJsonSafe(
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(`${query} Show HN OR pricing OR MRR`)}&tags=story&hitsPerPage=6`,
    signal
  );
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  return hits.slice(0, 5).map((hit) => ({
    source: 'Hacker News',
    name: stripHtml(hit.title || 'HN Discussion'),
    url: hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : ''),
    summary: `Hacker News (${hit.points || 0} pts, ${hit.num_comments || 0} comments): ${stripHtml(hit.story_text || hit.title || '').slice(0, 280)}`,
  }));
}

async function searchRedditAlternatives(query, signal) {
  const data = await fetchJsonSafe(
    `https://api.pullpush.io/reddit/search/submission/?q=${encodeURIComponent(`${query} software alternative`)}&size=8`,
    signal
  );
  const posts = Array.isArray(data?.data) ? data.data : [];
  return posts
    .map((p) => {
      const title = stripHtml(p.title || '');
      const body = stripHtml(p.selftext || '');
      if (!title || body === '[removed]' || body === '[deleted]') return null;
      return {
        source: `r/${p.subreddit || 'reddit'}`,
        name: title.slice(0, 90),
        url: p.permalink ? `https://www.reddit.com${p.permalink}` : '',
        summary: `Reddit thread in r/${p.subreddit || 'reddit'}: ${title} — ${body.slice(0, 320)}`,
      };
    })
    .filter(Boolean)
    .slice(0, 5);
}

/**
 * Gather zero-credit live market & competitor intelligence for a specific Idea.
 * Combines App Store traction, WordPress active installs, Hacker News Show HN/MRR,
 * and Reddit "alternative to" practitioner discussions.
 */
export async function gatherLiveCompetitorSignals(idea, { signal } = {}) {
  const searchTerm = buildSearchTermFromIdea(idea);
  const toolQueries = Array.isArray(idea?.incumbentTools)
    ? idea.incumbentTools
        .filter((t) => t && !/excel|google sheets|spreadsheet|manual/i.test(t))
        .slice(0, 2)
    : [];

  const tasks = [
    searchAppStoreCompetitors(searchTerm, signal),
    searchWordPressCompetitors(searchTerm, signal),
    searchHackerNewsCompetitors(searchTerm, signal),
    searchRedditAlternatives(searchTerm, signal),
    ...toolQueries.map((tool) => searchRedditAlternatives(tool, signal)),
  ];

  const settled = await Promise.allSettled(tasks);
  const snippets = [];
  const seenUrls = new Set();

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled' || !Array.isArray(outcome.value)) continue;
    for (const item of outcome.value) {
      const key = `${item.source}:${item.url || item.name}`;
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      snippets.push(item);
    }
  }

  return {
    searchTerm,
    snippets: snippets.slice(0, 18),
  };
}
