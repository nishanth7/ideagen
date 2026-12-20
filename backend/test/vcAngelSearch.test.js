import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildIdeaExtractionPrompt } from '../services/ideaNormalizer.js';
import { hasSufficientFreshSignal } from '../services/ideaPipelineService.js';
import { parseRssItems } from '../services/vcAngelSearchService.js';
import { inferPlatformFromUrl } from '../services/webFetchUtils.js';

describe('VC & Angel search helpers', () => {
  it('parses RSS and Atom feed items cleanly', () => {
    const rss = `
      <rss><channel>
        <item>
          <title><![CDATA[Acme Seed Startup Raises $4M for Bookkeeping]]></title>
          <link>https://techcrunch.com/2026/12/01/acme-seed/</link>
          <description>&lt;p&gt;Automates reconciliation for small teams.&lt;/p&gt;</description>
          <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
        </item>
      </channel></rss>`;
    const items = parseRssItems(rss);
    assert.equal(items.length, 1);
    assert.equal(items[0].title, 'Acme Seed Startup Raises $4M for Bookkeeping');
    assert.equal(items[0].url, 'https://techcrunch.com/2026/12/01/acme-seed/');
    assert.equal(items[0].description, 'Automates reconciliation for small teams.');
    assert.ok(items[0].postedAt);
  });

  it('infers VC and Angel platforms from URLs', () => {
    assert.equal(inferPlatformFromUrl('https://www.ycombinator.com/companies/stripe'), 'YC Startups');
    assert.equal(inferPlatformFromUrl('https://www.ycombinator.com/rfs'), 'YC RFS');
    assert.equal(inferPlatformFromUrl('https://techcrunch.com/2026/12/01/a/'), 'TechCrunch Venture');
    assert.equal(inferPlatformFromUrl('https://news.crunchbase.com/seed/x/'), 'Crunchbase News');
    assert.equal(inferPlatformFromUrl('https://www.sec.gov/Archives/edgar/data/1/d.xml'), 'SEC Form D');
  });

  it('injects the VC translation lens when searchEngine is vc or snippets are VC-sourced', () => {
    const prompt = buildIdeaExtractionPrompt({
      niche: 'invoice factoring',
      searchEngine: 'vc',
      snippets: [
        {
          title: 'YC startup',
          url: 'https://www.ycombinator.com/companies/example',
          content: 'Venture-backed platform',
          platform: 'YC Startups',
        },
      ],
    });
    assert.match(prompt, /VC & ANGEL TRANSLATION LENS/);
    assert.match(prompt, /SMB Unbundle/);
  });
});

describe('hasSufficientFreshSignal pre-AI quota guard', () => {
  it('skips when only app reviews/issues are present', () => {
    const res = hasSufficientFreshSignal(
      [{ url: 'https://apps.apple.com/us/app/a/id123' }, { url: 'https://github.com/org/repo/issues/1' }],
      []
    );
    assert.equal(res.ok, false);
  });

  it('skips when open discussions are already covered in saved ideas', () => {
    const res = hasSufficientFreshSignal(
      [
        { url: 'https://www.reddit.com/r/smallbusiness/comments/1/a/' },
        { url: 'https://news.ycombinator.com/item?id=99' },
      ],
      [
        {
          sourceUrls: ['https://reddit.com/r/smallbusiness/comments/1/a', 'https://news.ycombinator.com/item?id=99'],
        },
      ]
    );
    assert.equal(res.ok, false);
  });

  it('passes when at least 2 fresh open workflow threads exist', () => {
    const res = hasSufficientFreshSignal(
      [
        { url: 'https://www.reddit.com/r/Bookkeeping/comments/2/b/' },
        { url: 'https://news.ycombinator.com/item?id=100' },
      ],
      [{ sourceUrls: ['https://news.ycombinator.com/item?id=99'] }]
    );
    assert.equal(res.ok, true);
  });
});
