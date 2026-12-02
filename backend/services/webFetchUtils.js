export function createAbortError(message = 'Scan stopped by user.') {
  const error = new Error(message);
  error.name = 'AbortError';
  error.statusCode = 499;
  return error;
}

export function stripHtml(input) {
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

export async function fetchJsonSafe(
  url,
  { signal, timeoutMs = 8500, headers = {} } = {}
) {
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
        ...headers,
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } catch (err) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

export function inferPlatformFromUrl(url, fallbackQuery = '') {
  const lower = String(url || '').toLowerCase();
  const qLower = String(fallbackQuery || '').toLowerCase();

  if (lower.includes('reddit.com') || qLower.includes('reddit') || qLower.startsWith('r/')) {
    return 'Reddit';
  }
  if (lower.includes('news.ycombinator.com') || qLower.includes('hacker news')) {
    return 'Hacker News';
  }
  if (lower.includes('apps.apple.com') || qLower.includes('app store')) {
    return 'App Store';
  }
  if (lower.includes('wordpress.org') || qLower.includes('wordpress')) {
    return 'WordPress';
  }
  if (lower.includes('softwarerecs.stackexchange.com') || qLower.includes('softwarerecs')) {
    return 'SoftwareRecs SE';
  }
  if (lower.includes('webapps.stackexchange.com') || qLower.includes('webapps')) {
    return 'WebApps SE';
  }
  if (lower.includes('freelancing.stackexchange.com') || qLower.includes('freelancing')) {
    return 'Freelancing SE';
  }
  if (lower.includes('workplace.stackexchange.com') || qLower.includes('workplace')) {
    return 'Workplace SE';
  }
  if (lower.includes('stackoverflow.com') || lower.includes('stackexchange.com')) {
    return 'StackExchange';
  }
  if (lower.includes('github.com') || qLower.includes('github')) {
    return 'GitHub';
  }
  if (lower.includes('dev.to') || qLower.includes('dev.to')) {
    return 'Dev.to';
  }
  if (lower.includes('npmjs.com') || qLower.includes('npm')) {
    return 'npm Registry';
  }
  if (lower.includes('g2.com')) return 'G2 Reviews';
  if (lower.includes('capterra.com')) return 'Capterra';
  return 'Web Search';
}
